import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { Config, readConfig } from '../lib/config.js'
import { createUsageService } from '../lib/usage.js'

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

function credentialContext({ apiKey = 'sk-test', cookie } = {}) {
  return {
    get(name) {
      if (name !== 'credentials') return undefined
      return {
        async resolve(ref) {
          if (ref === 'MISTRAL_API_KEY') return { value: apiKey, source: 'test' }
          return cookie === undefined ? undefined : { value: cookie, source: 'test' }
        },
      }
    },
  }
}

function configFor(port, { withAccount = true } = {}) {
  return readConfig(
    Config({
      ...(withAccount
        ? { accounts: [{ name: 'default', apiKeyEnv: 'MISTRAL_API_KEY', baseURL: `http://127.0.0.1:${port}/v1` }] }
        : {}),
      usage: { adminBaseURL: `http://127.0.0.1:${port}` },
    }),
  )
}

test('API-key billing reports the Vibe and API budgets', async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith('/v1/billing/subscription')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ plan_name: 'EDU', payg_enabled: false }))
        return
      }
      if (req.url.startsWith('/v1/billing/budget')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            vibe_budget: {
              usage_percentage: 15.83,
              initial_budget: 150,
              currency: 'USD',
              reset_at: '2026-12-01T00:00:00Z',
              payg_enabled: false,
            },
            api_budget: { usage_percentage: 0, initial_budget: 15, currency: 'USD', reset_at: '2026-12-01T00:00:00Z' },
          }),
        )
        return
      }
      res.writeHead(404)
      res.end('{}')
    },
    async (port) => {
      const service = createUsageService({ ctx: credentialContext(), readConfig: () => configFor(port) })
      const value = await service.fetchUsage(undefined, { force: true })
      assert.equal(value.ok, true)
      assert.equal(value.plan, 'EDU')
      assert.equal(value.source, 'api-key')
      assert.equal(value.windows.length, 2)
      assert.equal(value.windows[0].labelKey, 'windowVibe')
      assert.equal(value.windows[0].percent, 15.83)
      assert.equal(value.windows[0].total, 150)
      assert.ok(Math.abs(value.windows[0].used - 23.745) < 1e-9)
      assert.equal(value.windows[1].labelKey, 'windowApi')
      assert.equal(value.windows[1].percent, 0)
    },
  )
})

test('admin cookie is used when the API-key billing endpoints are unavailable', async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith('/v1/billing/')) {
        res.writeHead(404)
        res.end('{}')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      if (req.url.startsWith('/subscription')) {
        res.end(
          JSON.stringify({
            plan: 'Pro',
            allowances: [
              { name: 'Included API', used: 25, total: 100, currency: 'USD' },
              { name: 'Vibe monthly plan', percentage: 42, unit: 'USD' },
            ],
          }),
        )
        return
      }
      if (req.url.startsWith('/api/billing/v2/usage')) {
        res.end(JSON.stringify({ total_spent: 3.25, currency: 'USD' }))
        return
      }
      if (req.url.startsWith('/api/billing/credits')) {
        res.end(JSON.stringify({ balance: 20, currency: 'USD' }))
        return
      }
      res.end('{}')
    },
    async (port) => {
      const service = createUsageService({
        ctx: credentialContext({ cookie: 'ory_session_test=1; csrftoken=test' }),
        readConfig: () => configFor(port),
      })
      const value = await service.fetchUsage(undefined, { force: true })
      assert.equal(value.ok, true)
      assert.equal(value.plan, 'Pro')
      assert.equal(value.windows.length, 2)
      assert.equal(value.windows[0].label, 'Included API')
      assert.equal(value.windows[0].percent, 25)
      assert.equal(value.windows[1].percent, 42)
      assert.deepEqual(value.credits, { balance: 20, currency: 'USD' })
      assert.deepEqual(value.spend, { amount: 3.25, currency: 'USD' })
    },
  )
})

test('reports NO_USAGE when neither the key nor a cookie can read usage', async () => {
  const service = createUsageService({
    ctx: credentialContext({ apiKey: 'sk-test', cookie: undefined }),
    readConfig: () => configFor(1),
  })
  const value = await service.fetchUsage(undefined, { force: true })
  assert.equal(value.ok, false)
  assert.equal(value.error.code, 'NO_USAGE')
})

test('treats an expired admin session as an explicit failure', async () => {
  await withServer(
    (req, res) => {
      if (req.url.startsWith('/v1/billing/')) {
        res.writeHead(404)
        res.end('{}')
        return
      }
      res.writeHead(302, { location: 'https://auth.mistral.ai/self-service/login' })
      res.end()
    },
    async (port) => {
      const service = createUsageService({
        ctx: credentialContext({ cookie: 'ory_session_expired=1' }),
        readConfig: () => configFor(port),
      })
      const value = await service.fetchUsage(undefined, { force: true })
      assert.equal(value.ok, false)
      assert.equal(value.error.code, 'ADMIN_UNAVAILABLE')
      assert.match(value.error.message, /expired/i)
    },
  )
})
