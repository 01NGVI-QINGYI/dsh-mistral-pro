import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { Config, readConfig } from '../lib/config.js'
import { AccountPool } from '../lib/accounts.js'
import { MistralProAdapter, classifyHttpFailure } from '../lib/adapter.js'

function fakeContext(keys) {
  return {
    get(name) {
      if (name === 'credentials') {
        return {
          async resolve(ref) {
            return keys[ref] === undefined ? undefined : { value: keys[ref], source: 'test' }
          },
        }
      }
      return undefined
    },
  }
}

function configFor(port, overrides = {}) {
  return readConfig(
    Config({
      accounts: [
        { name: 'primary', apiKeyEnv: 'KEY_A', baseURL: `http://127.0.0.1:${port}/v1` },
        { name: 'backup', apiKeyEnv: 'KEY_B', baseURL: `http://127.0.0.1:${port}/v1` },
      ],
      advanced: { cooldownSeconds: 0, ...(overrides.advanced ?? {}) },
      ...overrides,
    }),
  )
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

function sse(chunks) {
  return chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n'
}

async function collect(adapter, options) {
  const events = []
  for await (const chunk of adapter.stream(options)) events.push(chunk)
  return events
}

const userMessage = { role: 'user', content: [{ type: 'text', text: 'hi' }] }

test('streams text, usage and a stop finish', async () => {
  await withServer(
    (req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(
        sse([
          { choices: [{ delta: { content: 'Hel' } }] },
          { choices: [{ delta: { content: 'lo' } }] },
          {
            choices: [{ delta: {}, finish_reason: 'stop' }],
            usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
          },
        ]),
      )
    },
    async (port) => {
      const adapter = new MistralProAdapter({
        ctx: fakeContext({ KEY_A: 'sk-a' }),
        readConfig: () => configFor(port),
        pool: new AccountPool(),
        discovered: { ids: [] },
      })
      const events = await collect(adapter, { provider: 'mistral-pro', model: 'mistral-small-2603', messages: [userMessage] })
      const text = events.filter((event) => event.type === 'text-delta').map((event) => event.text).join('')
      assert.equal(text, 'Hello')
      const usage = events.find((event) => event.type === 'usage')
      assert.deepEqual(usage.usage, { inputTokens: 5, outputTokens: 2, totalTokens: 7, cacheReadTokens: 0 })
      const finish = events.at(-1)
      assert.deepEqual(finish, { type: 'finish', reason: { kind: 'stop' } })
    },
  )
})

test('maps Mistral thinking chunks to reasoning deltas', async () => {
  await withServer(
    (req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(
        sse([
          { choices: [{ delta: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'plan ' }] }] } }] },
          { choices: [{ delta: { content: [{ type: 'text', text: 'answer' }] } }] },
          { choices: [{ delta: {}, finish_reason: 'stop' }] },
        ]),
      )
    },
    async (port) => {
      const adapter = new MistralProAdapter({
        ctx: fakeContext({ KEY_A: 'sk-a' }),
        readConfig: () => configFor(port),
        pool: new AccountPool(),
        discovered: { ids: [] },
      })
      const events = await collect(adapter, { provider: 'mistral-pro', model: 'mistral-large-4', messages: [userMessage] })
      const reasoning = events.filter((event) => event.type === 'reasoning-delta').map((event) => event.text).join('')
      const text = events.filter((event) => event.type === 'text-delta').map((event) => event.text).join('')
      assert.equal(reasoning, 'plan ')
      assert.equal(text, 'answer')
    },
  )
})

test('fails over to the backup account before any output', async () => {
  let calls = 0
  await withServer(
    (req, res) => {
      calls += 1
      if (calls === 1) {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ message: 'invalid api key' }))
        return
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(sse([{ choices: [{ delta: { content: 'ok' } }] }, { choices: [{ delta: {}, finish_reason: 'stop' }] }]))
    },
    async (port) => {
      const pool = new AccountPool()
      const adapter = new MistralProAdapter({
        ctx: fakeContext({ KEY_A: 'sk-a', KEY_B: 'sk-b' }),
        readConfig: () => configFor(port),
        pool,
        discovered: { ids: [] },
      })
      const events = await collect(adapter, { provider: 'mistral-pro', model: 'mistral-small-2603', messages: [userMessage] })
      const text = events.filter((event) => event.type === 'text-delta').map((event) => event.text).join('')
      assert.equal(text, 'ok')
      assert.equal(calls, 2)
      assert.equal(pool.promoted, 'backup')
    },
  )
})

test('does not fail over after visible output', async () => {
  let calls = 0
  await withServer(
    (req, res) => {
      calls += 1
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
      setTimeout(() => res.destroy(new Error('socket closed')), 10)
    },
    async (port) => {
      const adapter = new MistralProAdapter({
        ctx: fakeContext({ KEY_A: 'sk-a', KEY_B: 'sk-b' }),
        readConfig: () => configFor(port),
        pool: new AccountPool(),
        discovered: { ids: [] },
      })
      await assert.rejects(
        () => collect(adapter, { provider: 'mistral-pro', model: 'mistral-small-2603', messages: [userMessage] }),
        (error) => error.code === 'TRANSPORT',
      )
      assert.equal(calls, 1)
    },
  )
})

test('reports a missing credential when no key is stored', async () => {
  const adapter = new MistralProAdapter({
    ctx: fakeContext({}),
    readConfig: () => configFor(1),
    pool: new AccountPool(),
    discovered: { ids: [] },
  })
  await assert.rejects(
    () => collect(adapter, { provider: 'mistral-pro', model: 'mistral-small-2603', messages: [userMessage] }),
    (error) => error.code === 'MISSING_CREDENTIAL',
  )
})

test('classifies HTTP failures into provider-neutral codes', () => {
  assert.equal(classifyHttpFailure(401, 'nope').code, 'AUTH')
  assert.equal(classifyHttpFailure(429, 'rate limit').code, 'RATE_LIMIT')
  assert.equal(classifyHttpFailure(429, 'quota exceeded').code, 'QUOTA')
  assert.equal(classifyHttpFailure(500, 'boom').code, 'SERVER')
  assert.equal(classifyHttpFailure(400, 'maximum context length exceeded').code, 'CONTEXT_WINDOW_EXCEEDED')
})
