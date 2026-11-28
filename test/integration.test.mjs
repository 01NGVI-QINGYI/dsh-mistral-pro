import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import * as plugin from '../index.js'

function sse(chunks) {
  return chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n'
}

async function withServer(handler, run) {
  const server = http.createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    return await run(port)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('the llm service routes a real request through the registered provider', async () => {
  await withServer(
    (req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(
        sse([
          { choices: [{ delta: { content: 'Hi ' } }] },
          { choices: [{ delta: { content: 'there' } }] },
          { choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } },
        ]),
      )
    },
    async (port) => {
      process.env.MISTRAL_TEST_KEY = 'sk-test'
      const ctx = new Context()
      ctx.plugin(LlmRuntime)
      ctx.plugin(plugin, {
        accounts: [{ name: 'test', apiKeyEnv: 'MISTRAL_TEST_KEY', baseURL: `http://127.0.0.1:${port}/v1` }],
        advanced: { failover: true, cooldownSeconds: 0 },
      })
      await new Promise((resolve) => setTimeout(resolve, 150))

      assert.ok(ctx.llm.listProviders().some((provider) => provider.id === 'mistral-pro'))
      const models = await ctx.llm.listModels('mistral-pro')
      assert.ok(models.some((model) => model.id === 'mistral-small-2603'))
      const info = await ctx.llm.resolveModelInfo('mistral-pro', 'mistral-large-4')
      assert.equal(info.context.contextWindow, 1000000)

      const chunks = []
      for await (const chunk of ctx.llm.stream({
        provider: 'mistral-pro',
        model: 'mistral-small-2603',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      })) {
        chunks.push(chunk)
      }
      const text = chunks.filter((chunk) => chunk.type === 'text-delta').map((chunk) => chunk.text).join('')
      assert.equal(text, 'Hi there')
      assert.deepEqual(chunks.at(-1), { type: 'finish', reason: { kind: 'stop' } })
      await ctx.dispose?.()
    },
  )
})
