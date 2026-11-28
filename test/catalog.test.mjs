import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Config, readConfig } from '../lib/config.js'
import { listModels, resolveModelInfo, resolveCatalog, isVisible, requestModelId } from '../lib/catalog.js'
import { collectAllowances, collectCredits, collectSpend } from '../lib/usage.js'

test('built-in catalog exposes the Mistral subscription lineup', () => {
  const config = readConfig(Config({}))
  const models = listModels(config, [])
  const ids = models.map((model) => model.id)
  assert.ok(ids.includes('mistral-large-4'))
  assert.ok(ids.includes('mistral-small-2603'))
  assert.ok(ids.includes('zai-glm-5-3'))
  assert.ok(!ids.includes('mistral-large-2512'), 'deprecated models stay hidden by default')
})

test('model overrides hide models and reshape capacity', () => {
  const config = readConfig(
    Config({
      advanced: { maxTokensCap: 4096 },
      models: {
        'mistral-small-2603': { visible: false, contextWindow: 64000, maxTokens: 4096 },
        'mistral-large-2512': { visible: true },
      },
    }),
  )
  const ids = listModels(config, []).map((model) => model.id)
  assert.ok(!ids.includes('mistral-small-2603'))
  assert.ok(ids.includes('mistral-large-2512'))
  const info = resolveModelInfo('mistral-small-2603', config, [])
  assert.equal(info.context.contextWindow, 64000)
  assert.equal(info.defaultMaxTokens, 4096)

  // F-9: with no global cap the adapter omits max_tokens entirely.
  const uncapped = readConfig(Config({ models: { 'mistral-small-2603': { maxTokens: 4096 } } }))
  assert.equal(resolveModelInfo('mistral-small-2603', uncapped, []).defaultMaxTokens, undefined)
})

test('live discovery adds unknown ids and keeps built-in metadata', () => {
  const config = readConfig(Config({}))
  const entries = resolveCatalog(config, [
    { id: 'mistral-large-4', name: 'Mistral Large 4', aliases: ['mistral-large-4-0'], contextWindow: 1000000, vision: true, reasoning: true },
    { id: 'brand-new-model', name: 'brand-new-model', aliases: [], contextWindow: 131072, vision: false, reasoning: false },
  ])
  const discovered = entries.find((model) => model.id === 'brand-new-model')
  assert.ok(discovered !== undefined)
  assert.equal(discovered.contextWindow, 131072)
  assert.ok(isVisible(discovered, config))
})

test('reasoning ladders follow each model family', () => {
  const config = readConfig(Config({}))
  const large = resolveModelInfo('mistral-large-4', config, [])
  assert.deepEqual(large.reasoning.efforts.map((effort) => effort.id), ['low', 'medium', 'high'])
  const glm = resolveModelInfo('zai-glm-5-3', config, [])
  assert.deepEqual(glm.reasoning.efforts.map((effort) => effort.id), ['low', 'high', 'max'])
  const ministral = resolveModelInfo('ministral-3-8b-25-12', config, [])
  assert.equal(ministral.reasoning, undefined)
})

test('allowance extraction recognizes nested used/total and percentage shapes', () => {
  const subscription = {
    plan: 'Pro',
    allowances: [
      { name: 'Included API', used: 12.5, total: 100, currency: 'USD', reset_at: '2026-12-01T00:00:00Z' },
      { label: 'Vibe monthly plan', percentage: 42, unit: 'USD' },
    ],
  }
  const windows = collectAllowances(subscription)
  assert.equal(windows.length, 2)
  assert.equal(windows[0].label, 'Included API')
  assert.equal(windows[0].percent, 12.5)
  assert.equal(windows[1].percent, 42)
})

test('credit and spend extraction tolerate alternate field names', () => {
  assert.deepEqual(collectCredits({ data: { balance: 20.5, currency: 'USD' } }), { balance: 20.5, currency: 'USD' })
  assert.deepEqual(collectSpend({ total_spent: 3.25, currency: 'USD' }), { amount: 3.25, currency: 'USD' })
})

test('live listing aliases collapse to one entry per model', () => {
  const config = readConfig(Config({}))
  const listing = [
    { id: 'mistral-medium-latest', name: 'mistral-medium-latest', aliases: ['mistral-medium-3.5', 'mistral-medium-3-5'], contextWindow: 262144, vision: true, reasoning: true },
    { id: 'mistral-medium-3.5', name: 'mistral-medium-latest', aliases: ['mistral-medium-latest'], contextWindow: 262144, vision: true, reasoning: true },
    { id: 'deepseek-v4-1-flash-1017', name: 'deepseek-v4-1-flash-1017', aliases: [], contextWindow: 1048576, vision: true, reasoning: true },
  ]
  const entries = resolveCatalog(config, listing)
  assert.equal(entries.length, 2)
  assert.ok(entries.some((model) => model.id === 'mistral-medium-latest'))
  assert.ok(!entries.some((model) => model.id === 'mistral-medium-3.5'))
  assert.ok(entries.some((model) => model.id === 'deepseek-v4-1-flash-1017'))
})


test('stale selected ids map to the live model id', () => {
  const discovered = [{ id: 'deepseek-v4-1-flash-1017', name: 'deepseek-v4-1-flash-1017', aliases: [], contextWindow: 1048576, vision: true, reasoning: true }]
  assert.equal(requestModelId('deepseek-v4-flash-1017', discovered), 'deepseek-v4-1-flash-1017')
  assert.equal(requestModelId('deepseek-v4-1-flash-1017', discovered), 'deepseek-v4-1-flash-1017')
  assert.equal(requestModelId('unknown-model', discovered), 'unknown-model')
  assert.equal(requestModelId('codestral-25-08', []), 'codestral-2508')
})
