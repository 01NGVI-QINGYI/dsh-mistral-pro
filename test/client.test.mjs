import { test } from 'node:test'
import assert from 'node:assert/strict'

let captured
globalThis.window = {
  __ModuleLoader__: {
    load(registration) {
      captured = registration
    },
  },
}

await import('../client.js')

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: (value) => [value, () => {}],
  useEffect: () => {},
  useCallback: (callback) => callback,
}

function loadModule() {
  assert.ok(captured !== undefined, 'client module registered itself with the module loader')
  assert.equal(captured.id, 'dsh-mistral-pro')
  return captured.factory((specifier) => {
    if (specifier === 'react') return fakeReact
    throw new Error(`unexpected external module: ${specifier}`)
  })
}

test('client module registers locale dictionaries and both slots', () => {
  const module = loadModule()
  const locales = []
  const injected = []
  const registered = []

  const ctx = {
    effect: (callback) => {
      const disposer = callback()
      return typeof disposer === 'function' ? disposer : () => {}
    },
    locale: {
      register: (...args) => {
        locales.push(args)
        return () => {}
      },
      bind: () => (key) => key,
    },
    slots: {
      inject: (key, callback) => {
        injected.push(key)
        callback()
        return () => {}
      },
      register: (options, component) => {
        registered.push({ options, component })
        return () => {}
      },
    },
  }

  module.apply(ctx)

  assert.deepEqual(module.inject, ['slots', 'locale', 'remote', 'remote.settings', 'remote.credentials'])
  assert.deepEqual(locales.map((entry) => entry[1]).sort(), ['en', 'ja', 'zh'])
  assert.deepEqual(injected, ['settings.section', 'conversation.input.right', 'shell.overlay'])

  const settings = registered.find((entry) => entry.options.name === 'settings.section')
  assert.equal(settings.options.id, 'mistral-pro')
  assert.equal(typeof settings.options.label(), 'string')

  const pill = registered.find((entry) => entry.options.name === 'conversation.input.right')
  assert.equal(pill.options.id, 'mistral-pro-usage')
  assert.equal(typeof pill.component, 'function')

  const panel = registered.find((entry) => entry.options.name === 'shell.overlay')
  assert.equal(panel.options.id, 'mistral-pro-usage-panel')
  assert.equal(typeof panel.component, 'function')
})

test('settings and pill components are renderable functions', () => {
  const module = loadModule()
  const registered = []
  const ctx = {
    effect: (callback) => {
      callback()
      return () => {}
    },
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: { inject: (key, callback) => (callback(), () => {}), register: (options, component) => (registered.push({ options, component }), () => {}) },
  }
  module.apply(ctx)
  for (const entry of registered) {
    assert.equal(typeof entry.component, 'function')
    // A component invoked with props returns a React element tree; the fake
    // createElement keeps it inspectable without a DOM.
    const element = entry.component({})
    assert.ok(element === null || typeof element === 'object')
  }
})
