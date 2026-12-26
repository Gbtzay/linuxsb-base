import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'

const bundled = await build({ entryPoints: ['src/entry.js'], bundle: true, write: false, format: 'iife', define: { __LSB_BUILD_PROFILE__: '"dev"' } })
const baseCode = bundled.outputFiles[0].text
const html = readFileSync(new URL('./fixtures/topic1.html', import.meta.url), 'utf8')
const plain = (value) => JSON.parse(JSON.stringify(value))
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function site(t, queued = []) {
  const dom = new JSDOM(html, { url: 'https://linux.sb/topic/1?private=route-secret', runScripts: 'outside-only' })
  const w = dom.window
  w.unsafeWindow = w
  w.TextEncoder = TextEncoder
  w.TextDecoder = TextDecoder
  w.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0)
  w.fetch = async (url) => ({ status: 200, ok: true, url: String(url), text: async () => '' })
  w.localStorage.setItem('lsb_base:__core:rate', '0')
  w.localStorage.setItem('lsb_base:__core:urlPoll', '0')
  w.LSB_PLUGINS = queued
  w.eval(baseCode)
  const core = w.LSB.__core
  t.after(() => { core.shutdown(); dom.window.close() })
  return { w, core, logging: w.LSB.logging }
}

function plugin(core, id = 'probe', permissions = ['read', 'events'], setup = () => {}) {
  let api
  core.register({ id, version: '1.0.0', permissions }, (value) => { api = value; return setup(value) })
  return api
}

test('legacy snapshots stay chronological, detached and sanitized; track does not become an error', async (t) => {
  const { core, w } = site(t)
  const api = plugin(core)
  api.log('first', { token: 'value-secret', nested: { count: 1 } })
  await tick()
  api.log('second')
  api.error(new w.Error('password=error-secret'))
  api.track('loaded', { content: 'page-content-secret', rows: 3 })
  const logs = core.logs().filter((row) => row.scope === 'probe' && ['first', 'second'].includes(row.args[0]))
  assert.equal(logs[0].args[0], 'first')
  assert.equal(logs[1].args[0], 'second')
  assert.ok(logs.every((row, index) => !index || row.ts >= logs[index - 1].ts))
  const errors = core.errors().filter((row) => row.id === 'probe')
  assert.equal(errors.length, 1)
  assert.equal(errors[0].kind, 'module-error')
  assert.match(errors[0].msg, /\[redacted\]/)
  const tracked = w.LSB.logging.query({ scope: 'probe' }).find((row) => row.event === 'loaded')
  assert.equal(tracked.level, 'info')
  assert.equal(tracked.data.rows, 3)
  logs[0].args[0] = 'mutated'
  errors[0].msg = 'mutated'
  tracked.data.rows = 999
  assert.ok(core.logs().some((row) => row.scope === 'probe' && row.args[0] === 'first'))
  assert.notEqual(core.errors()[0].msg, 'mutated')
  assert.equal(w.LSB.logging.query({ scope: 'probe' }).find((row) => row.event === 'loaded').data.rows, 3)
  assert.equal(Object.getOwnPropertyDescriptor(core, '_logs').set, undefined)
  assert.doesNotMatch(JSON.stringify(core._logs), /value-secret|error-secret|page-content-secret/)
})

test('duplicate errors publish the updated count to both compatibility events', (t) => {
  const { core } = site(t)
  const logged = []; const errors = []; const changed = []
  core.bus.on('core:error-logged', (row) => logged.push(row))
  core.bus.on('plugin:error', (row) => errors.push(row))
  core.bus.on('core:log-changed', (row) => { if (row) changed.push(row); if (row?.data) row.data.mutated = true })
  const api = plugin(core)
  api.error('same-error')
  api.error('same-error')
  assert.deepEqual(logged.map((row) => row.n), [1, 2])
  assert.deepEqual(errors.map((row) => row.n), [1, 2])
  assert.equal(core.errors().filter((row) => row.id === 'probe').length, 1)
  assert.equal(core.errors()[0].n, 2)
  assert.ok(changed.some((row) => row.count === 2))
  assert.equal(core.logger.query().some((row) => row.data?.mutated), false)
})

test('sync and async logging subscriber failures cannot recurse into error reporting', async (t) => {
  const { core } = site(t)
  const api = plugin(core)
  for (const event of ['core:log-changed', 'core:error-logged', 'plugin:error', 'core:errors-cleared']) {
    let attempts = 0
    core.bus.on(event, () => { throw new Error(`sync subscriber ${event}`) }, { owner: 'sync-listener' })
    core.bus.on(event, async () => { if (++attempts <= 3) throw new Error(`async subscriber ${event}`) }, { owner: 'async-listener' })
  }
  api.error('original-error')
  await tick()
  await tick()
  assert.deepEqual(plain(core.errors().map((row) => row.msg)), ['original-error'])
  core.clearErrors()
  await tick()
  assert.equal(core.errors().length, 0)
  core.bus.emit('regular:event')
  core.bus.on('regular:event', async () => { throw new Error('regular subscriber') }, { owner: 'regular-listener' })
  core.bus.emit('regular:event')
  await tick()
  assert.equal(core.errors()[0].id, 'regular-listener')
})

test('debug console, setup errors and info errors only receive sanitized values', (t) => {
  const { core, w } = site(t)
  const sink = []
  w.console.log = (...args) => sink.push(args)
  w.console.error = (...args) => sink.push(args)
  w.console.warn = (...args) => sink.push(args)
  const api = plugin(core)
  api.log('quiet')
  assert.equal(sink.length, 0)
  core.debug = true
  api.log('token=console-secret', { prompt: 'prompt-secret' })
  core.register({ id: 'failed-setup', version: '1.0.0', permissions: [] }, () => { throw new w.Error('password=setup-secret') })
  assert.doesNotMatch(JSON.stringify(sink), /console-secret|prompt-secret|setup-secret/)
  assert.doesNotMatch(JSON.stringify(core.info()), /setup-secret|route-secret/)
  const hostile = Object.create(null, { message: { get() { throw new Error('getter must not run') } }, toString: { value() { throw new Error('coercion must not run') } } })
  assert.doesNotThrow(() => api.error(hostile))
  assert.doesNotThrow(() => api.log(hostile))
  w.console.log = () => { throw new Error('sink failure') }
  assert.doesNotThrow(() => api.logger.info('still works'))
})

test('plugin logger scope is fixed, children correlate and disposed scopes suppress late logs', (t) => {
  const { core } = site(t)
  const api = plugin(core)
  assert.equal(Object.isFrozen(api.logger), true)
  api.logger.child({ correlationId: 'operation-1', scope: 'other' }).warn('bounded', { scope: 'other' })
  const row = core.logger.query({ scope: 'probe' }).find((entry) => entry.message === 'bounded')
  assert.equal(row.correlationId, 'operation-1')
  assert.equal(row.scope, 'probe')
  core.disable('probe')
  const count = core.logger.query({ scope: 'probe' }).length
  api.log('late legacy')
  api.error('late error')
  api.track('late event')
  assert.equal(api.logger.error('late facade'), null)
  assert.equal(core.logger.query({ scope: 'probe' }).length, count)
})

test('lifecycle logs attribute cleanup errors and reboot creates a live logger behind public closures', (t) => {
  const { core, w, logging } = site(t)
  let freshApi
  core.register({ id: 'lifetime', version: '1.0.0', permissions: ['events'] }, (api) => {
    freshApi = api
    api.onDispose(() => { throw new w.Error('token=cleanup-secret') })
  })
  core.register({ id: 'home-only', version: '1.0.0', pages: ['home'] }, () => {})
  w.history.pushState({}, '', '/')
  w.dispatchEvent(new w.PopStateEvent('popstate'))
  const before = core.logger
  core.shutdown()
  const lifetime = before.query({ scope: 'lifetime' })
  assert.ok(lifetime.some((row) => row.event === 'plugin.registered'))
  assert.ok(lifetime.some((row) => row.event === 'plugin.activated'))
  assert.ok(lifetime.some((row) => row.phase === 'dispose' && row.kind === 'plugin-error'))
  assert.doesNotMatch(JSON.stringify(lifetime), /cleanup-secret/)
  assert.ok(before.query().some((row) => row.event === 'route.changed' && row.data.page === 'home'))
  assert.ok(before.query().some((row) => row.event === 'core.shutdown'))
  const staleApi = freshApi
  core.boot()
  assert.notEqual(core.logger, before)
  assert.notEqual(freshApi, staleApi)
  freshApi.logger.info('after reboot')
  assert.ok(logging.query().some((row) => row.message === 'after reboot'))
  assert.equal(logging.status().sessionId, core.logger.sessionId)
  assert.equal(staleApi.logger.info('stale reboot scope'), null)
  assert.equal(before.write('info', 'core', 'disposed'), null)
  const exported = logging.export({ diagnostic: true, environment: { config: 'never-export' } })
  assert.equal(exported.environment.baseVersion, core.version)
  assert.ok(exported.environment.plugins.some((row) => row.id === 'lifetime'))
  assert.doesNotMatch(JSON.stringify(exported), /cleanup-secret|route-secret|never-export/)
  logging.clear({ errorsOnly: true })
  assert.equal(w.LSB.errors().length, 0)
  assert.ok(logging.query().some((row) => row.message === 'after reboot'))
})

test('request traces retain logical correlation for shared transport and safe duration metadata', async (t) => {
  const { core, w } = site(t)
  const api = plugin(core)
  let release
  const held = new Promise((resolve) => { release = resolve })
  let calls = 0
  w.fetch = async (url) => { calls++; await held; return { status: 200, ok: true, url: String(url), text: async () => 'response-body-secret' } }
  const requests = [api.net.raw('/same?token=query-secret', { queue: false }), api.net.raw('/same?token=query-secret', { queue: false })]
  release()
  await Promise.all(requests)
  const rows = core.logger.query({ scope: 'probe' }).filter((row) => row.event.startsWith('request.'))
  const starts = rows.filter((row) => row.event === 'request.start')
  const finishes = rows.filter((row) => row.event === 'request.finish')
  assert.equal(calls, 1)
  assert.equal(starts.length, 2)
  assert.equal(new Set(starts.map((row) => row.correlationId)).size, 2)
  assert.equal(finishes.length, 2)
  assert.ok(starts.every((row) => row.level === 'debug' && row.data.path === '/same'))
  assert.ok(finishes.every((row) => row.level === 'info' && row.data.status === 200 && Number.isFinite(row.data.durationMs) && row.data.durationMs >= 0))
  assert.deepEqual(plain(finishes.map((row) => row.correlationId).sort()), plain(starts.map((row) => row.correlationId).sort()))
  assert.doesNotMatch(JSON.stringify(rows), /query-secret|response-body-secret/)
})

test('HTTP failures warn, explicit cancellation stays info, and transport failure and timeout are errors', async (t) => {
  const { core, w } = site(t)
  const api = plugin(core)
  w.fetch = async (url) => ({ status: 503, ok: false, url: String(url), text: async () => 'private-body' })
  await api.net.raw('/http-failure', { queue: false, retry: 0 })
  const cancelled = new w.AbortController()
  w.fetch = async () => new Promise(() => {})
  const pending = api.net.raw('/cancelled', { queue: false, signal: cancelled.signal })
  const rejection = assert.rejects(pending, { name: 'AbortError' })
  cancelled.abort()
  await rejection
  api.error(Object.assign(new w.Error('ordinary cancellation'), { name: 'AbortError' }))
  w.fetch = async () => { throw new w.Error('password=transport-secret') }
  await assert.rejects(api.net.raw('/transport-failure', { queue: false, retry: 0 }))
  w.fetch = async () => new Promise(() => {})
  await assert.rejects(api.net.raw('/timeout', { queue: false, retry: 0, timeout: 5 }))
  const requests = core.logger.query({ scope: 'probe' }).filter((row) => row.event.startsWith('request.'))
  assert.equal(requests.find((row) => row.data.path === '/http-failure' && row.event === 'request.finish').level, 'warn')
  assert.equal(requests.find((row) => row.data.path === '/cancelled' && row.event === 'request.error').level, 'info')
  assert.equal(requests.find((row) => row.data.path === '/transport-failure' && row.event === 'request.error').level, 'error')
  assert.equal(requests.find((row) => row.data.path === '/timeout' && row.event === 'request.error').level, 'error')
  assert.equal(core.errors().filter((row) => row.id === 'probe').length, 2)
  assert.doesNotMatch(JSON.stringify(requests), /transport-secret|private-body/)
})

test('action traces use the action correlation and warn on unknown outcomes without arguments', async (t) => {
  const { core } = site(t)
  plugin(core, 'actor', ['read', 'write'])
  const owner = core.plugins.get('actor').context
  core.actionBroker.register('local-probe', { execute: async () => ({ kind: 'unknown' }), check: async () => ({ kind: 'unknown' }) })
  const pending = core.actionBroker.prepare({ owner, actionId: 'local-probe', args: { body: 'action-body-secret' } })
  const confirmed = await core.actionBroker.confirm(pending, { nonce: pending.nonce, userConfirmed: true })
  const executed = await core.actionBroker.execute(confirmed)
  await core.actionBroker.check(executed.receipt)
  const rows = core.logger.query({ scope: 'actor' }).filter((row) => row.event.startsWith('action.'))
  assert.equal(rows.length, 3)
  assert.ok(rows.every((row) => row.correlationId === pending.idempotencyKey))
  assert.equal(rows.find((row) => row.event === 'action.confirm').level, 'info')
  assert.equal(rows.find((row) => row.event === 'action.execute').level, 'warn')
  assert.equal(rows.find((row) => row.event === 'action.check').level, 'warn')
  assert.doesNotMatch(JSON.stringify(rows), /action-body-secret/)
})

test('queued registration errors are recorded safely and error notifications preserve existing view nodes', (t) => {
  const { core, w } = site(t, [() => { throw new Error('token=queue-secret') }])
  assert.ok(core.errors().some((row) => row.phase === 'queue-registration'))
  assert.doesNotMatch(JSON.stringify(core.errors()), /queue-secret/)
  const api = plugin(core)
  w.LSB.open('__core_logs')
  const host = w.document.querySelector('.lsb-view')
  const marker = w.document.createElement('input')
  marker.value = 'preserve-node'
  host.append(marker)
  api.error('view update')
  assert.equal(marker.parentNode, host)
  assert.equal(marker.value, 'preserve-node')
})

test('request timing never becomes negative with an injected clock that moves backward', async () => {
  const { RequestBroker } = await import('../src/runtime/request-broker.js')
  const { createCapabilityContext } = await import('../src/runtime/capabilities.js')
  const trace = []
  let now = 100
  const broker = new RequestBroker({
    origin: 'https://linux.sb', clock: () => now, trace: (row) => trace.push(row),
    transport: async () => { now = 50; return { status: 200, text: '' } },
  })
  await broker.request({ owner: createCapabilityContext({ id: 'clock', permissions: ['read'] }), path: '/' })
  assert.equal(trace[1].durationMs, 0)
  assert.ok(trace[0].correlationId)
  assert.equal(trace[1].correlationId, trace[0].correlationId)
  assert.equal(plain(trace)[1].status, 200)
})

test('scoped logger and runtime errors retain the error kinds used by suite module badges', async (t) => {
  const { core, w } = site(t)
  const api = plugin(core)
  api.logger.error('scoped failure')
  w.fetch = async () => { throw new Error('offline') }
  await assert.rejects(api.net.raw('/failed', { queue: false, retry: 0 }))
  const errors = core.errors().filter((row) => row.id === 'probe')
  assert.equal(errors.length, 2)
  assert.ok(errors.every((row) => ['module-error', 'plugin-error'].includes(row.kind)))
})

test('mutating a structured notification cannot contaminate legacy error sinks', (t) => {
  const { core } = site(t)
  const api = plugin(core)
  let error
  core.bus.on('core:log-changed', (row) => { if (row?.level === 'error') row.message = 'token=injected-secret' })
  core.bus.on('core:error-logged', (row) => { error = row })
  api.error('safe original')
  assert.equal(error.msg, 'safe original')
  assert.equal(core.errors()[0].msg, 'safe original')
})

test('default request timing measures elapsed time when wall time jumps backward', async () => {
  const { RequestBroker } = await import('../src/runtime/request-broker.js')
  const { createCapabilityContext } = await import('../src/runtime/capabilities.js')
  const originalNow = Date.now
  const trace = []
  let wallTime = originalNow()
  Date.now = () => wallTime
  try {
    const broker = new RequestBroker({
      origin: 'https://linux.sb', trace: (row) => trace.push(row),
      transport: async () => { wallTime -= 60000; await tick(); return { status: 200, text: '' } },
    })
    await broker.request({ owner: createCapabilityContext({ id: 'clock', permissions: ['read'] }), path: '/' })
    assert.ok(trace[1].durationMs > 0)
  } finally { Date.now = originalNow }
})

test('already cancelled writes keep cancellation precedence over missing CSRF', async () => {
  const { RequestBroker } = await import('../src/runtime/request-broker.js')
  const { createCapabilityContext } = await import('../src/runtime/capabilities.js')
  const trace = []
  const controller = new AbortController()
  controller.abort()
  const broker = new RequestBroker({ origin: 'https://linux.sb', transport: async () => { throw new Error('must not send') }, trace: (row) => trace.push(row) })
  await assert.rejects(broker.request({ owner: createCapabilityContext({ id: 'cancelled', permissions: ['write'] }), path: '/write', method: 'POST', signal: controller.signal }), { code: 'request.aborted' })
  assert.equal(trace[1].code, 'request.aborted')
  assert.equal(trace[1].correlationId, trace[0].correlationId)
})

test('same-page reboot retains the session and ordinary legacy history', (t) => {
  const { core, w, logging } = site(t)
  let api
  core.register({ id: 'reboot-history', permissions: [] }, (value) => { api = value })
  const sessionId = logging.status().sessionId
  api.log('before-reboot', { count: 1 })
  const oldLogger = core.logger
  const oldApi = api
  core.shutdown()
  core.boot()
  assert.notEqual(core.logger, oldLogger)
  assert.equal(logging.status().sessionId, sessionId)
  assert.equal(core.logger.sessionId, sessionId)
  assert.ok(logging.query({ sessionId }).some((row) => row.message.startsWith('before-reboot')))
  assert.ok(w.LSB.logs().some((row) => row.scope === 'reboot-history' && row.args[0] === 'before-reboot'))
  assert.ok(core._logs.some((row) => row.scope === 'reboot-history' && row.args[0] === 'before-reboot'))
  api.log('after-reboot')
  const rows = w.LSB.logs().filter((row) => ['before-reboot', 'after-reboot'].includes(row.args[0]))
  assert.deepEqual(plain(rows.map((row) => row.args[0])), ['before-reboot', 'after-reboot'])
  assert.equal(oldApi.logger.error('disposed-api'), null)
  assert.equal(oldLogger.write('info', 'core', 'disposed-logger'), null)
})

test('native and browser-realm DOMException cancellation is silent for api.error and unhandled rejection', (t) => {
  const { core, w } = site(t)
  const other = new JSDOM('', { runScripts: 'outside-only' })
  t.after(() => other.window.close())
  const api = plugin(core, 'native-abort')
  const logged = []; const pluginErrors = []
  core.bus.on('core:error-logged', (row) => logged.push(row))
  core.bus.on('plugin:error', (row) => pluginErrors.push(row))
  for (const exception of [new w.DOMException('cancelled in browser', 'AbortError'), new other.window.DOMException('cancelled in another realm', 'AbortError')]) {
    assert.equal(Object.hasOwn(exception, 'name'), false)
    assert.equal(api.error(exception), null)
    const event = new w.Event('unhandledrejection')
    Object.defineProperty(event, 'reason', { value: exception })
    w.dispatchEvent(event)
  }
  assert.equal(core.errors().length, 0)
  assert.equal(logged.length, 0)
  assert.equal(pluginErrors.length, 0)
})

test('ordinary DOMException failures remain attributed and hostile accessors are never evaluated', (t) => {
  const { core, w } = site(t)
  const api = plugin(core, 'native-failure')
  api.error(new w.DOMException('permission refused', 'SecurityError'))
  const event = new w.Event('unhandledrejection')
  Object.defineProperty(event, 'reason', { value: new w.DOMException('storage full', 'QuotaExceededError') })
  w.dispatchEvent(event)
  assert.ok(core.errors().some((row) => row.id === 'native-failure' && row.kind === 'module-error'))
  assert.ok(core.errors().some((row) => row.id === 'core' && row.kind === 'rejection'))
  const errorsBefore = core.errors().reduce((total, row) => total + row.n, 0)
  let getterReads = 0
  let propertyReads = 0
  const getter = () => { getterReads++; throw new Error('hostile property getter') }
  const fake = Object.create(w.DOMException.prototype, {
    name: { get: getter }, code: { get: getter }, message: { get: getter },
    toString: { value() { throw new Error('hostile coercion') } },
  })
  const proxy = new Proxy({}, { get() { propertyReads++; throw new Error('hostile proxy read') } })
  const revocable = Proxy.revocable({}, {})
  revocable.revoke()
  for (const reason of [fake, proxy, revocable.proxy]) {
    assert.doesNotThrow(() => api.error(reason))
    const hostileEvent = new w.Event('unhandledrejection')
    Object.defineProperty(hostileEvent, 'reason', { value: reason })
    assert.doesNotThrow(() => w.dispatchEvent(hostileEvent))
  }
  assert.equal(getterReads, 0)
  assert.equal(propertyReads, 0)
  assert.equal(core.errors().reduce((total, row) => total + row.n, 0), errorsBefore + 6)
})

test('final fix: public tab render errors are sanitized and attributed to the owner of an aliased tab', (t) => {
  const { core, w } = site(t)
  const sink = []
  for (const method of ['error', 'warn', 'log']) w.console[method] = (...args) => sink.push(args)
  const api = plugin(core, 'ui-owner', ['ui'])
  api.ui.tab({ id: 'different-tab-id', name: 'Failure', render() { throw new w.Error('password="ui-render-secret"') } })
  api.ui.openPanel('different-tab-id')
  assert.doesNotMatch(w.document.querySelector('.lsb-view').textContent, /ui-render-secret|password=/)
  assert.doesNotMatch(JSON.stringify(sink), /ui-render-secret/)
  assert.equal(sink.length, 0, 'debug-off render failure cannot send raw console arguments')
  const error = core.errors().find((row) => row.phase === 'ui-tab-render')
  assert.ok(error)
  assert.equal(error.id, 'ui-owner')
  assert.equal(error.kind, 'plugin-error')
  assert.match(error.msg, /\[redacted\]/)
  let reads = 0
  api.ui.tab({ id: 'hostile-render', name: 'Hostile', render() { throw Object.create(null, { message: { get() { reads++; throw new Error('getter must not run') } } }) } })
  assert.doesNotThrow(() => api.ui.showTab('hostile-render'))
  assert.equal(reads, 0)
  assert.doesNotThrow(() => api.ui.showTab('__core_logs'))
  assert.ok(w.document.querySelector('[data-log-panel]'))
})

test('final fix: public config and dedicated settings render failures use safe text and target attribution', (t) => {
  const { core, w } = site(t)
  const sink = []
  for (const method of ['error', 'warn', 'log']) w.console[method] = (...args) => sink.push(args)
  let api
  core.register({ id: 'settings-owner', permissions: ['ui', 'storage'], config: { enabled: { default: true } } }, (value) => {
    api = value
    api.ui.configTab({ id: 'settings-alias', name: 'Settings', render() { throw new w.Error('password="ui-settings-secret"') } })
  })
  api.ui.openPanel('settings-alias')
  assert.doesNotMatch(w.document.querySelector('.lsb-view').textContent, /ui-settings-secret|password=/)
  const caller = plugin(core, 'settings-caller', ['ui'])
  caller.ui.openPluginSettings('settings-owner')
  assert.doesNotMatch(w.document.querySelector('.lsb-view').textContent, /ui-settings-secret|password=/)
  assert.doesNotMatch(JSON.stringify(sink), /ui-settings-secret/)
  assert.equal(sink.length, 0, 'debug-off settings failure cannot send raw console arguments')
  for (const phase of ['ui-tab-render', 'ui-settings-render']) {
    const error = core.errors().find((row) => row.phase === phase)
    assert.ok(error)
    assert.equal(error.id, 'settings-owner')
    assert.match(error.msg, /\[redacted\]/)
  }
  assert.doesNotThrow(() => core.ui.closePanel())
  caller.ui.openPanel('__core_logs')
  assert.ok(w.document.querySelector('[data-log-panel]'))
})

test('final fix: renderer cleanup errors report exactly once per mount and allow switch close shutdown and reboot', (t) => {
  const { core, w } = site(t)
  const sink = []
  for (const method of ['error', 'warn', 'log']) w.console[method] = (...args) => sink.push(args)
  let cleanups = 0; let api
  core.register({ id: 'cleanup-owner', permissions: ['ui'], config: { enabled: { default: true } } }, (value) => {
    api = value
    api.ui.configTab({ id: 'cleanup-alias', name: 'Cleanup', render: () => () => { cleanups++; throw new w.Error('password="ui-cleanup-secret"') } })
  })
  api.ui.openPanel('cleanup-alias')
  assert.doesNotThrow(() => api.ui.showTab('__core_logs'))
  assert.equal(cleanups, 1)
  api.ui.openPluginSettings('cleanup-owner')
  assert.doesNotThrow(() => core.ui.closePanel())
  core.ui.closePanel()
  assert.equal(cleanups, 2)
  api.ui.openPanel('cleanup-alias')
  assert.doesNotThrow(() => core.shutdown())
  assert.equal(cleanups, 3)
  const errors = core.errors().filter((row) => row.phase === 'ui-render-dispose')
  assert.equal(errors.reduce((sum, row) => sum + row.n, 0), 3)
  assert.ok(errors.every((row) => row.id === 'cleanup-owner' && row.kind === 'plugin-error'))
  assert.ok(errors.every((row) => row.msg.includes('[redacted]')))
  assert.equal(sink.length, 0, 'debug-off cleanup failure cannot send raw console arguments')
  assert.doesNotMatch(JSON.stringify({ sink, errors }), /ui-cleanup-secret/)
  core.boot()
  api.ui.openPanel('__core_logs')
  assert.ok(w.document.querySelector('[data-log-panel]'))
})

test('final fix: generated config form failures keep the configured plugin owner', (t) => {
  const { core, w } = site(t)
  core.register({ id: 'generated-settings', permissions: [], config: { enabled: { default: true } } }, () => {})
  const buildForm = core.ui.buildForm
  core.ui.buildForm = () => { throw new w.Error('password="generated-settings-secret"') }
  try { w.LSB.open('generated-settings') } finally { core.ui.buildForm = buildForm }
  const error = core.errors().find((row) => row.phase === 'ui-tab-render')
  assert.ok(error)
  assert.equal(error.id, 'generated-settings')
  assert.match(error.msg, /\[redacted\]/)
})

test('final fix: a throwing UI reporter cannot interrupt render cleanup and later navigation', (t) => {
  const { core, w } = site(t)
  const api = plugin(core, 'reporter-failure', ['ui'])
  let cleanups = 0
  api.ui.tab({ id: 'reporter-tab', name: 'Reporter', render: () => () => { cleanups++; throw new w.Error('cleanup failure') } })
  const report = core._onPluginError
  core._onPluginError = () => { throw new Error('reporter unavailable') }
  try {
    api.ui.openPanel('reporter-tab')
    assert.doesNotThrow(() => api.ui.showTab('__core_logs'))
    assert.equal(cleanups, 1)
    api.ui.openPanel('reporter-tab')
    assert.doesNotThrow(() => core.ui.closePanel())
    core.ui.closePanel()
    assert.equal(cleanups, 2)
    api.ui.openPanel('__core_logs')
    assert.ok(w.document.querySelector('[data-log-panel]'))
  } finally { core._onPluginError = report }
})

test('final fix: actual public legacy favorite calls log correlated success failure and unknown results', async (t) => {
  const { core, w } = site(t)
  const api = plugin(core, 'legacy-actor', ['write'])
  let calls = 0
  for (const [text, outcome, level] of [['{"ok":1}', 'success', 'info'], ['{"ok":0}', 'failure', 'warn'], ['<html>ambiguous</html>', 'unknown', 'warn']]) {
    w.fetch = async (url) => { calls++; return { ok: true, status: 200, url: String(url), text: async () => text } }
    const result = await api.actions.toggleFavorite(1)
    assert.equal(result.outcome, outcome)
    const rows = core.logger.query({ scope: 'legacy-actor' }).filter((row) => row.event.startsWith('action.'))
    const terminal = rows.find((row) => row.data.outcome === outcome)
    assert.ok(terminal)
    assert.equal(terminal.level, level)
    assert.equal(terminal.event, 'action.legacy-result')
    assert.equal(terminal.data.status, 200)
    assert.ok(terminal.correlationId)
    assert.ok(rows.some((row) => row.event === 'action.legacy-execute' && row.level === 'info' && row.correlationId === terminal.correlationId))
  }
  assert.equal(calls, 3)
})

test('final fix: public legacy concurrent completions and rejection retain identities and distinct correlations', async (t) => {
  const { core, w } = site(t)
  const api = plugin(core, 'legacy-concurrent', ['write'])
  const sink = []
  core.debug = true
  for (const method of ['error', 'warn', 'log']) w.console[method] = (...args) => sink.push(args)
  let executions = 0; let reads = 0
  const argument = Object.create(null, { body: { get() { reads++; throw new Error('arguments must not be inspected') } } })
  const resolvers = []
  core.actions.localProbe = (arg) => {
    assert.equal(arg, argument)
    executions++
    return new Promise((resolve) => resolvers.push(resolve))
  }
  const first = api.actions.localProbe(argument)
  const second = api.actions.localProbe(argument)
  const results = [{ outcome: 'success', ok: true, status: 200, body: 'legacy-result-content-secret' }, { outcome: 'unknown', ok: false, status: 200 }]
  resolvers[1](results[1]); resolvers[0](results[0])
  assert.equal(await first, results[0])
  assert.equal(await second, results[1])
  const failure = new w.Error('password="legacy-public-rejection-secret"')
  core.actions.rejectProbe = () => { executions++; throw failure }
  let caught
  try { await api.actions.rejectProbe(argument) } catch (error) { caught = error }
  assert.equal(caught, failure)
  const rows = core.logger.query({ scope: 'legacy-concurrent' }).filter((row) => row.event.startsWith('action.'))
  const starts = rows.filter((row) => row.event === 'action.legacy-execute')
  assert.equal(starts.length, 3)
  assert.equal(new Set(starts.map((row) => row.correlationId)).size, 3)
  for (const start of starts) {
    const terminal = rows.filter((row) => row.correlationId === start.correlationId && row.event !== start.event)
    assert.equal(terminal.length, 1)
  }
  assert.equal(rows.find((row) => row.event === 'action.legacy-error').level, 'error')
  assert.equal(core.errors().find((row) => row.id === 'legacy-concurrent').phase, 'legacy-error')
  assert.doesNotMatch(JSON.stringify({ rows, sink, exported: w.LSB.logging.export() }), /legacy-result-content-secret|legacy-public-rejection-secret/)
  assert.equal(executions, 3)
  assert.equal(reads, 0)
  const reader = plugin(core, 'legacy-reader', ['read'])
  assert.throws(() => reader.actions.localProbe(argument), { code: 'capability.denied' })
  assert.equal(executions, 3)
})

function reentrantUi(t) {
  const { core, w } = site(t)
  const counts = { old: 0, settings: 0, settingsMounted: 0, stale: 0 }
  let api
  core.register({ id: 'reentrant-owner', permissions: ['ui', 'events'], config: { enabled: { default: true } } }, (value) => {
    api = value
    api.ui.tab({ id: 'reentrant-old', name: 'Old', render: () => () => {
      counts.old++
      throw new w.Error('password="reentrant-cleanup-secret"')
    } })
    api.ui.configTab({ id: 'reentrant-settings', name: 'Settings', render: () => {
      counts.settingsMounted++
      return () => { counts.settings++ }
    } })
  })
  const listeners = () => core.bus._map.get('core:log-changed')?.size || 0
  return { core, w, api, counts, listeners }
}

test('final UI fix: error callback closing during tab switch leaves no detached log renderer', (t) => {
  const { core, w, api, counts, listeners } = reentrantUi(t)
  api.on('plugin:error', () => w.document.querySelector('.lsb-panel-close')?.click())
  api.ui.openPanel('reentrant-old')
  api.ui.showTab('__core_logs')
  assert.equal(w.document.querySelector('.lsb-panel'), null)
  assert.equal(listeners(), 0)
  assert.equal(core.ui._renderDisposer, null)
  assert.equal(counts.old, 1)
  const error = core.errors().find((row) => row.phase === 'ui-render-dispose')
  assert.equal(error.id, 'reentrant-owner')
  assert.match(error.msg, /\[redacted\]/)
  assert.doesNotMatch(JSON.stringify(error), /reentrant-cleanup-secret/)
  api.ui.openPanel('__core_logs')
  assert.equal(listeners(), 1)
  core.ui.closePanel()
  core.ui.closePanel()
  assert.equal(listeners(), 0)
})

test('final UI fix: error callback switching during native close cannot reopen the closing panel', (t) => {
  const { core, w, api, counts, listeners } = reentrantUi(t)
  api.on('plugin:error', () => api.ui.showTab('__core_logs'))
  api.ui.openPanel('reentrant-old')
  w.document.querySelector('.lsb-panel-close').click()
  assert.equal(w.document.querySelector('.lsb-panel'), null)
  assert.equal(listeners(), 0)
  assert.equal(core.ui._renderDisposer, null)
  assert.equal(counts.old, 1)
  api.ui.openPanel('__core_logs')
  assert.ok(w.document.querySelector('[data-log-panel]'), 'normal reopening works after close returns')
  core.ui.closePanel()
  assert.equal(listeners(), 0)
  assert.equal(core.ui._renderDisposer, null)
})

for (const close of ['native', 'shutdown']) {
  test(`final UI fix: ${close} close blocks settings and panel reopening attempted by its error callback`, (t) => {
    const { core, w, api, counts, listeners } = reentrantUi(t)
    let attempts = 0
    api.on('plugin:error', () => {
      attempts++
      api.ui.openPluginSettings('reentrant-owner')
      api.ui.openPanel('__core_logs')
      api.ui.showTab('__core_logs')
    })
    api.ui.openPanel('reentrant-old')
    if (close === 'native') w.document.querySelector('.lsb-panel-close').click()
    else core.shutdown()
    assert.equal(attempts, 1)
    assert.equal(counts.old, 1)
    assert.equal(counts.settingsMounted, 0, 'settings must never mount inside an explicit close')
    assert.equal(counts.settings, 0)
    assert.equal(w.document.querySelector('.lsb-panel'), null)
    assert.equal(core.ui._panel, null)
    assert.equal(core.ui._renderDisposer, null)
    assert.equal(listeners(), 0)
    if (close === 'shutdown') core.boot()
    w.LSB.open('__core_logs')
    assert.equal(listeners(), 1)
    core.ui.closePanel()
    core.shutdown()
    assert.equal(listeners(), 0)
    assert.equal(w.document.querySelector('.lsb-panel'), null)
  })
}

test('final UI fix: error callback opening settings during tab switch preserves settings cleanup ownership', (t) => {
  const { core, w, api, counts, listeners } = reentrantUi(t)
  api.on('plugin:error', () => api.ui.openPluginSettings('reentrant-owner'))
  api.ui.openPanel('reentrant-old')
  api.ui.showTab('__core_logs')
  assert.equal(core.ui._active, '__settings__:reentrant-owner')
  assert.ok(w.document.querySelector('.lsb-tabs').hidden)
  assert.equal(listeners(), 0)
  assert.equal(counts.old, 1)
  core.ui.closePanel()
  core.shutdown()
  assert.equal(counts.settings, 1)
  assert.equal(core.ui._renderDisposer, null)
  core.boot()
  w.LSB.open('__core_logs')
  assert.equal(listeners(), 1)
  core.ui.closePanel()
  assert.equal(listeners(), 0)
})

test('final UI fix: settings open yields to a settings replacement from cleanup reporting', (t) => {
  const { core, api, counts, listeners } = reentrantUi(t)
  api.on('plugin:error', () => api.ui.openPluginSettings('reentrant-owner'))
  api.ui.openPanel('reentrant-old')
  let supersededRenders = 0
  core.ui.openSettingsPanel({ id: 'superseded', render() { supersededRenders++; return () => { counts.stale++ } } })
  assert.equal(core.ui._active, '__settings__:reentrant-owner')
  assert.equal(supersededRenders, 0)
  assert.equal(listeners(), 0)
  core.ui.closePanel()
  assert.equal(counts.settings, 1)
  assert.equal(counts.stale, 0)
})

for (const kind of ['tab', 'settings']) {
  test(`final UI fix: ${kind} renderer navigation disposes its late cleanup without overwriting the new render`, async (t) => {
    const { core, w, api, counts, listeners } = reentrantUi(t)
    const storageListeners = new Set()
    const add = w.addEventListener.bind(w); const remove = w.removeEventListener.bind(w)
    w.addEventListener = (event, listener, options) => { if (event === 'storage') storageListeners.add(listener); add(event, listener, options) }
    w.removeEventListener = (event, listener, options) => { if (event === 'storage') storageListeners.delete(listener); remove(event, listener, options) }
    const refreshTimers = new Set()
    const timeout = w.setTimeout.bind(w); const clear = w.clearTimeout.bind(w)
    w.setTimeout = (callback, delay, ...args) => {
      const timer = timeout(callback, delay, ...args)
      if (delay === 150) refreshTimers.add(timer)
      return timer
    }
    w.clearTimeout = (timer) => { refreshTimers.delete(timer); clear(timer) }
    const render = () => {
      api.ui.showTab('__core_logs')
      return () => { counts.stale++; throw new w.Error('password="late-render-cleanup-secret"') }
    }
    if (kind === 'tab') {
      api.ui.tab({ id: 'navigating-render', name: 'Navigating', render })
      api.ui.openPanel('navigating-render')
    } else core.ui.openSettingsPanel({ id: 'navigating-render', owner: 'reentrant-owner', render })
    assert.ok(w.document.querySelector('[data-log-panel]'))
    assert.equal(listeners(), 1)
    assert.equal(storageListeners.size, 1)
    assert.equal(counts.stale, 1, 'a superseded renderer must immediately release its returned resources')
    assert.equal(core.errors().find((row) => row.phase === 'ui-render-dispose').id, 'reentrant-owner')
    assert.doesNotMatch(JSON.stringify(core.errors()), /late-render-cleanup-secret/)
    const rows = w.document.querySelector('[data-log-rows]')
    const frozen = rows.innerHTML
    assert.equal(refreshTimers.size, 1, 'cleanup diagnostics queue a live log refresh')
    core.ui.closePanel()
    core.shutdown()
    assert.equal(listeners(), 0)
    assert.equal(storageListeners.size, 0)
    assert.equal(refreshTimers.size, 0, 'closing cancels the pending refresh timer')
    await new Promise((resolve) => setTimeout(resolve, 190))
    assert.equal(rows.innerHTML, frozen)
    assert.equal(counts.stale, 1)
  })
}

test('final UI fix: direct disposer navigation supersedes the outer switch without error reporting', (t) => {
  const { core, api, counts, listeners } = reentrantUi(t)
  api.ui.tab({ id: 'navigating-cleanup', name: 'Cleanup', render: () => () => {
    counts.old++
    api.ui.openPluginSettings('reentrant-owner')
  } })
  api.ui.openPanel('navigating-cleanup')
  api.ui.showTab('__core_logs')
  assert.equal(core.ui._active, '__settings__:reentrant-owner')
  assert.equal(listeners(), 0)
  core.shutdown()
  assert.equal(counts.old, 1)
  assert.equal(counts.settings, 1)
})

test('final UI fix: a renderer navigating before throwing cannot replace its new view with failure text', (t) => {
  const { core, w, api, listeners } = reentrantUi(t)
  api.ui.tab({ id: 'navigating-error', name: 'Error', render() {
    api.ui.showTab('__core_logs')
    throw new w.Error('password="navigating-render-secret"')
  } })
  api.ui.openPanel('navigating-error')
  assert.ok(w.document.querySelector('[data-log-panel]'))
  assert.equal(listeners(), 1)
  assert.equal(core.errors().find((row) => row.phase === 'ui-tab-render').id, 'reentrant-owner')
  assert.doesNotMatch(w.document.querySelector('.lsb-view').textContent, /navigating-render-secret/)
  core.ui.closePanel()
  assert.equal(listeners(), 0)
})

for (const failure of ['returned cleanup', 'thrown error']) {
  test(`final UI owner fix: same-ID replacement retains the original renderer owner for its ${failure}`, (t) => {
    const { core, w } = site(t)
    const original = plugin(core, 'original-owner', ['ui', 'events'])
    const replacement = plugin(core, 'replacement-owner', ['ui'])
    const errors = []
    const counts = { originalRender: 0, originalCleanup: 0, replacementRender: 0, replacementCleanup: 0 }
    original.on('plugin:error', (error) => errors.push(error))
    original.ui.tab({ id: 'shared-owner-tab', name: 'Original', render() {
      counts.originalRender++
      replacement.ui.tab({ id: 'shared-owner-tab', name: 'Replacement', render(host) {
        counts.replacementRender++
        host.textContent = 'Replacement view'
        return () => {
          counts.replacementCleanup++
          throw new w.Error('password="replacement-owner-secret"')
        }
      } })
      if (failure === 'thrown error') throw new w.Error('password="original-owner-secret"')
      return () => {
        counts.originalCleanup++
        throw new w.Error('password="original-owner-secret"')
      }
    } })
    original.ui.openPanel('shared-owner-tab')
    assert.equal(counts.originalRender, 1)
    assert.equal(counts.originalCleanup, failure === 'returned cleanup' ? 1 : 0)
    assert.equal(counts.replacementRender, 1)
    assert.equal(counts.replacementCleanup, 0, 'the replacement cleanup must stay owned while its view is open')
    assert.equal(w.document.querySelector('.lsb-view').textContent, 'Replacement view')
    assert.equal(errors.length, 1)
    assert.equal(errors[0].id, 'original-owner')
    assert.equal(errors[0].phase, failure === 'returned cleanup' ? 'ui-render-dispose' : 'ui-tab-render')
    assert.match(errors[0].message, /\[redacted\]/)
    assert.equal(core.errors()[0].id, 'original-owner')
    core.ui.closePanel()
    core.ui.closePanel()
    core.shutdown()
    assert.equal(counts.replacementCleanup, 1)
    assert.equal(counts.originalCleanup, failure === 'returned cleanup' ? 1 : 0)
    assert.equal(errors.length, 2)
    assert.equal(errors[1].id, 'replacement-owner')
    assert.equal(errors[1].phase, 'ui-render-dispose')
    assert.match(errors[1].message, /\[redacted\]/)
    assert.doesNotMatch(JSON.stringify({ errors, stored: core.errors() }), /original-owner-secret|replacement-owner-secret/)
    assert.equal(core.ui._panel, null)
    assert.equal(core.ui._renderDisposer, null)
    assert.equal(core.bus._map.has('core:log-changed'), false)
  })
}
