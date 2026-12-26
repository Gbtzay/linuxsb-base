import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'

const bundle = await build({ entryPoints: ['src/entry.js'], bundle: true, write: false, format: 'iife', define: { __LSB_BUILD_PROFILE__: '"dev"' } })
const code = bundle.outputFiles[0].text
const html = readFileSync(new URL('./fixtures/topic1.html', import.meta.url), 'utf8')
const settle = () => new Promise((resolve) => setTimeout(resolve, 190))
const plain = (value) => JSON.parse(JSON.stringify(value))

function site(t) {
  const dom = new JSDOM(html, { url: 'https://linux.sb/topic/1?token=route-private', runScripts: 'outside-only' })
  const w = dom.window
  w.unsafeWindow = w
  w.TextEncoder = TextEncoder
  w.TextDecoder = TextDecoder
  w.Blob = Blob
  w.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0)
  w.fetch = async (url) => ({ ok: true, status: 200, url: String(url), text: async () => '' })
  w.localStorage.setItem('lsb_base:__core:rate', '0')
  w.localStorage.setItem('lsb_base:__core:urlPoll', '0')
  w.eval(code)
  const core = w.LSB.__core
  core.logger.clear()
  const downloads = new Map()
  const revoked = []
  let clicked = ''
  w.URL.createObjectURL = (blob) => {
    const url = `blob:download-${downloads.size}`
    downloads.set(url, blob)
    return url
  }
  w.URL.revokeObjectURL = (url) => revoked.push(url)
  w.HTMLAnchorElement.prototype.click = function () { clicked = this.href }
  t.after(() => { core.shutdown(); dom.window.close() })
  const open = () => { w.LSB.open('__core_logs'); return w.document.querySelector('[data-log-panel]') }
  const change = (root, selector, value, event = 'change') => {
    const input = root.querySelector(selector)
    assert.ok(input, `missing control ${selector}`)
    input.value = value
    input.dispatchEvent(new w.Event(event, { bubbles: true }))
    return input
  }
  const messages = (root) => [...root.querySelectorAll('[data-log-message]')].map((node) => node.textContent)
  return { w, core, open, change, messages, downloads, revoked, downloaded: () => downloads.get(clicked) }
}

function history(w, core, { sessionId = 'history-session', age = 0 } = {}) {
  const prefix = 'lsb_base:__core:'
  const store = {
    get: (key, fallback) => { const raw = w.localStorage.getItem(prefix + key); return raw === null ? fallback : JSON.parse(raw) },
    set: (key, value) => w.localStorage.setItem(prefix + key, JSON.stringify(value)),
    del: (key) => w.localStorage.removeItem(prefix + key),
    keys: () => Object.keys(w.localStorage).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)),
  }
  return new core.logger.constructor({ store, sessionId, clock: () => Date.now() - age })
}

test('structured filters combine level, exact module, time, session and sanitized search without duplicate error rows', (t) => {
  const { w, core, open, change, messages } = site(t)
  const old = history(w, core, { age: 2 * 60 * 60 * 1000 })
  old.write('warn', 'alpha', 'old warning')
  old.dispose()
  const remote = history(w, core, { sessionId: 'other-session' })
  remote.write('info', 'beta', 'remote info')
  remote.dispose()
  core.logger.write('info', 'alpha', 'first info', { marker: 'searchable-value' })
  core.logger.write('error', 'alpha', 'current failure')
  core.logger.write('warn', 'beta', 'current warning')
  const root = open()
  assert.ok(root, 'structured log panel must mount')
  assert.equal(messages(root).length, 5)
  assert.equal(messages(root).filter((message) => message === 'current failure').length, 1)
  change(root, '[data-log-level]', 'warn')
  assert.deepEqual(messages(root).sort(), ['current warning', 'old warning'])
  change(root, '[data-log-scope]', 'alpha')
  assert.deepEqual(messages(root), ['old warning'])
  change(root, '[data-log-time]', 'hour')
  assert.deepEqual(messages(root), [])
  change(root, '[data-log-level]', '')
  change(root, '[data-log-session]', core.logger.sessionId)
  assert.deepEqual(messages(root).sort(), ['current failure', 'first info'])
  change(root, '[data-q]', 'SEARCHABLE-VALUE', 'input')
  assert.deepEqual(messages(root), ['first info'])
  change(root, '[data-q]', '', 'input')
  change(root, '[data-log-scope]', '')
  change(root, '[data-log-session]', 'other-session')
  assert.deepEqual(messages(root), ['remote info'])
})

test('live refresh batches notifications while preserving controls, focus, selection, expanded details and scroll', async (t) => {
  const { w, core, open, change } = site(t)
  const row = core.logger.write('info', 'alpha', 'keep this record', { elapsed: 42 }, { correlationId: 'work-1', where: '/topic/1', stack: 'safe-stack' })
  const root = open()
  assert.ok(root)
  const search = change(root, '[data-q]', 'keep', 'input')
  search.focus()
  search.setSelectionRange(1, 3)
  const details = root.querySelector('[data-log-row]')
  assert.ok(details instanceof w.HTMLDetailsElement)
  details.open = true
  details.dispatchEvent(new w.Event('toggle'))
  assert.match(details.textContent, /work-1/)
  assert.match(details.textContent, /42/)
  assert.match(details.querySelector('time').textContent, /\d{4}/)
  const rows = root.querySelector('[data-log-rows]')
  rows.scrollTop = 73
  let refreshes = 0
  const observer = new w.MutationObserver(() => refreshes++)
  observer.observe(rows, { childList: true })
  t.after(() => observer.disconnect())
  for (let i = 0; i < 8; i++) core.logger.write('info', 'alpha', `keep live ${i}`)
  await settle()
  assert.equal(root.querySelector('[data-q]'), search)
  assert.equal(w.document.activeElement, search)
  assert.equal(search.value, 'keep')
  assert.equal(search.selectionStart, 1)
  assert.equal(search.selectionEnd, 3)
  assert.equal(root.querySelector(`[data-log-row="${row.id}"]`).open, true)
  assert.equal(rows.scrollTop, 73)
  assert.equal(refreshes, 1, 'a notification burst should render rows once')
  assert.equal(root.querySelectorAll('[data-log-row]').length, 9)
})

test('pause freezes rows, explicit filtering still works, and resume reveals pending records', async (t) => {
  const { core, open, change, messages } = site(t)
  core.logger.write('info', 'alpha', 'before pause')
  const root = open()
  assert.ok(root)
  const pause = root.querySelector('[data-log-pause]')
  assert.ok(pause)
  pause.click()
  assert.equal(pause.getAttribute('aria-pressed'), 'true')
  core.logger.write('error', 'beta', 'during pause')
  await settle()
  assert.deepEqual(messages(root), ['before pause'])
  change(root, '[data-log-level]', 'error')
  assert.deepEqual(messages(root), ['during pause'])
  core.logger.write('error', 'beta', 'second paused error')
  await settle()
  assert.deepEqual(messages(root), ['during pause'])
  pause.click()
  assert.equal(pause.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(messages(root).sort(), ['during pause', 'second paused error'])
})

test('clear error and all-history commands confirm separately and retain ordinary records on error-only clear', async (t) => {
  const { w, core, open, messages } = site(t)
  core.logger.write('info', 'alpha', 'ordinary record')
  core.logger.write('error', 'alpha', 'error record')
  const root = open()
  assert.ok(root)
  root.querySelector('[data-clear]').click()
  w.document.querySelector('[data-no]').click()
  await Promise.resolve()
  assert.equal(messages(root).length, 2)
  root.querySelector('[data-clear]').click()
  w.document.querySelector('[data-yes]').click()
  await Promise.resolve()
  assert.deepEqual(messages(root), ['ordinary record'])
  root.querySelector('[data-log-clear-all]').click()
  const confirm = [...w.document.querySelectorAll('.lsb-panel')].at(-1)
  assert.match(confirm.textContent, /全部/)
  confirm.querySelector('[data-yes]').click()
  await Promise.resolve()
  assert.deepEqual(messages(root), [])
  assert.equal(core.errors().length, 0)
})

test('downloaded filtered and diagnostic Blobs contain real safe JSON and revoke their object URLs on teardown', async (t) => {
  const { core, open, change, downloaded, downloads, revoked } = site(t)
  core.register({ id: 'download-probe', version: '1.2.3', config: { token: { default: 'config-private' } } }, () => {})
  core.logger.clear()
  core.logger.write('error', 'download-probe', 'password=message-private', { token: 'token-private', body: 'body-private', rows: 7 })
  core.logger.write('info', 'other', 'not in the filter')
  const root = open()
  assert.ok(root)
  change(root, '[data-log-level]', 'error')
  root.querySelector('[data-export]').click()
  assert.ok(downloaded() instanceof Blob)
  assert.equal(downloaded().type, 'application/json')
  const filtered = JSON.parse(await downloaded().text())
  assert.equal(filtered.schemaVersion, 1)
  assert.equal(filtered.records.length, 1)
  assert.equal(filtered.records[0].data.rows, 7)
  assert.equal(filtered.environment, undefined)
  root.querySelector('[data-log-diagnostic]').click()
  const diagnostic = JSON.parse(await downloaded().text())
  assert.equal(diagnostic.records.length, 1, 'diagnostic export uses the displayed filters')
  assert.equal(diagnostic.environment.baseVersion, core.version)
  assert.ok(diagnostic.environment.plugins.some((plugin) => plugin.id === 'download-probe' && plugin.version === '1.2.3'))
  assert.doesNotMatch(JSON.stringify({ filtered, diagnostic }), /message-private|token-private|body-private|config-private|route-private/)
  core.ui.closePanel()
  assert.deepEqual(revoked.sort(), [...downloads.keys()].sort())
})

test('log renders own distinct subscriptions and disposal cancels pending updates on tab/settings/close/shutdown', async (t) => {
  const { core, open, w } = site(t)
  const listenerCount = () => core.bus._map.get('core:log-changed')?.size || 0
  const baseline = listenerCount()
  const root = open()
  assert.ok(root)
  assert.equal(listenerCount(), baseline + 1)
  const owner = [...core.bus._map.get('core:log-changed')][0].owner
  core.logger.write('info', 'alpha', 'queued before switch')
  const rows = root.querySelector('[data-log-rows]')
  const content = rows.innerHTML
  core.ui.showTab('__core_settings')
  assert.equal(listenerCount(), baseline)
  await settle()
  assert.equal(rows.innerHTML, content)
  const next = open()
  assert.ok(next)
  assert.notEqual([...core.bus._map.get('core:log-changed')][0].owner, owner)
  core.ui.openSettingsPanel({ id: 'probe', name: 'Probe', render() {} })
  assert.equal(listenerCount(), baseline)
  open()
  core.ui.closePanel()
  core.ui.closePanel()
  assert.equal(listenerCount(), baseline)
  open()
  core.shutdown()
  assert.equal(listenerCount(), baseline)
  assert.equal(w.document.querySelector('[data-log-panel]'), null)
})

test('UI renderer disposers run once for switches, active unregister, replacement, settings and repeated close', (t) => {
  const { core } = site(t)
  const ui = core.ui
  const counts = { first: 0, replacement: 0, second: 0, settings: 0 }
  const off = ui.registerTab({ id: 'first', name: 'First', render: () => () => { counts.first++ } })
  ui.registerTab({ id: 'second', name: 'Second', render: () => () => { counts.second++ } })
  ui.openPanel('first')
  ui.showTab('second')
  assert.equal(counts.first, 1)
  ui.showTab('first')
  assert.equal(counts.second, 1)
  ui.registerTab({ id: 'first', name: 'First', render: () => () => { counts.replacement++ } })
  assert.equal(counts.first, 2)
  off()
  assert.equal(counts.replacement, 1)
  ui.openSettingsPanel({ id: 'settings', render: () => () => { counts.settings++; throw new Error('cleanup failure') } })
  assert.doesNotThrow(() => ui.closePanel())
  ui.closePanel()
  assert.equal(counts.settings, 1)
  assert.equal(ui._panel, null)
})

test('storage failure and storm drops are visible without adding synthetic rows', (t) => {
  const { core, open } = site(t)
  const old = core.logger
  const store = { get: (_, fallback) => fallback, keys: () => [], set() { throw new Error('storage unavailable') }, del() {} }
  core.logger = new old.constructor({ store, onChange: (row) => core.bus.emit('core:log-changed', row) })
  t.after(() => { core.logger.dispose(); core.logger = old })
  for (let i = 0; i < 105; i++) core.logger.write('error', 'storm', `failed ${i}`)
  const root = open()
  assert.ok(root)
  assert.match(root.querySelector('[data-log-status]').textContent, /不可用/)
  assert.match(root.querySelector('[data-log-status]').textContent, /5/)
  assert.equal(root.querySelectorAll('[data-log-row]').length, 100)
  assert.equal(plain(core.logger.status()).dropped, 5)
})

test('api.ui.configTab propagates custom render cleanup through ordinary tabs and openPluginSettings', (t) => {
  const { core } = site(t)
  let api
  let renders = 0
  const disposed = []
  core.register({ id: 'settings-cleanup', permissions: ['ui'], config: { enabled: { default: true } } }, (value) => {
    api = value
    api.ui.configTab({ name: 'Settings cleanup', render(host) {
      const instance = ++renders
      const input = host.ownerDocument.createElement('input')
      host.appendChild(input)
      return () => { disposed.push(instance); input.remove() }
    } })
  })
  core.ui.openPanel('settings-cleanup')
  core.ui.showTab('__core_logs')
  assert.deepEqual(disposed, [1], 'switching a custom config tab disposes its render')
  api.ui.openPluginSettings('settings-cleanup')
  assert.equal(renders, 2)
  core.ui.closePanel()
  core.ui.closePanel()
  assert.deepEqual(disposed, [1, 2], 'the dedicated settings wrapper returns the same disposer')
  api.ui.openPluginSettings('settings-cleanup')
  core.ui.openPanel('__core_logs')
  assert.deepEqual(disposed, [1, 2, 3], 'switching from a dedicated settings render disposes it once')
})

test('review: malformed persisted dates cannot crash panel rendering or retain subscriptions after switching', (t) => {
  const { w, core, open, messages } = site(t)
  const now = Date.now()
  core.logger.write('info', 'probe', 'valid history')
  w.localStorage.setItem('lsb_base:__core:logs:v1:session:bad-time', JSON.stringify({
    schemaVersion: 1, sessionId: 'bad-time', clearGeneration: core.logger._clear,
    errorsClearGeneration: core.logger._errorsClear, updatedAt: now,
    records: [{ id: 'bad-time:1', ts: Number.MAX_VALUE, firstTs: now, level: 'info', scope: 'probe', event: '',
      message: 'out-of-range', page: 'topic', sessionId: 'bad-time', count: 1 }],
  }))
  const storageListeners = new Set()
  const add = w.addEventListener.bind(w); const remove = w.removeEventListener.bind(w)
  w.addEventListener = (event, listener, options) => { if (event === 'storage') storageListeners.add(listener); add(event, listener, options) }
  w.removeEventListener = (event, listener, options) => { if (event === 'storage') storageListeners.delete(listener); remove(event, listener, options) }
  const baseline = core.bus._map.get('core:log-changed')?.size || 0
  const root = open()
  assert.ok(root, 'invalid persisted date must leave a usable log panel')
  assert.deepEqual(messages(root), ['valid history'])
  assert.equal(storageListeners.size, 1)
  core.ui.showTab('__core_settings')
  assert.equal(core.bus._map.get('core:log-changed')?.size || 0, baseline)
  assert.equal(storageListeners.size, 0)
  open(); core.ui.closePanel()
  assert.equal(storageListeners.size, 0)
  open(); core.shutdown()
  assert.equal(core.bus._map.get('core:log-changed')?.size || 0, baseline)
  assert.equal(storageListeners.size, 0)
})

test('review: renderer tolerates Date-invalid timestamps received at its query boundary', (t) => {
  const { core, open, messages } = site(t)
  core.logger.write('info', 'probe', 'safe message')
  const query = core.logger.query.bind(core.logger)
  core.logger.query = (filters) => query(filters).map((row) => ({ ...row, ts: Number.MAX_VALUE, firstTs: Number.MAX_VALUE }))
  t.after(() => { core.logger.query = query })
  const root = open()
  assert.ok(root, 'a Date-invalid returned timestamp must not throw')
  assert.deepEqual(messages(root), ['safe message'])
  const time = root.querySelector('time')
  assert.equal(time.hasAttribute('datetime'), false)
  assert.match(time.textContent, /无效/)
  core.ui.closePanel()
  assert.equal(core.bus._map.has('core:log-changed'), false)
})

test('review: failed initial panel rendering acquires no bus or storage subscriptions', async (t) => {
  const { w, core, open } = site(t)
  const status = core.logger.status.bind(core.logger)
  const consoleError = w.console.error
  w.console.error = () => {}
  t.after(() => { core.logger.status = status; w.console.error = consoleError })
  core.logger.status = () => { throw new Error('initial status failure password="initial-render-secret"') }
  const storageListeners = new Set()
  const add = w.addEventListener.bind(w); const remove = w.removeEventListener.bind(w)
  w.addEventListener = (event, listener, options) => { if (event === 'storage') storageListeners.add(listener); add(event, listener, options) }
  w.removeEventListener = (event, listener, options) => { if (event === 'storage') storageListeners.delete(listener); remove(event, listener, options) }
  assert.equal(open(), null)
  assert.match(w.document.querySelector('.lsb-view').textContent, /面板渲染失败/)
  assert.doesNotMatch(w.document.querySelector('.lsb-view').textContent, /initial status failure|initial-render-secret/)
  const diagnostic = core.errors().find((row) => row.phase === 'ui-tab-render')
  assert.ok(diagnostic)
  assert.equal(diagnostic.id, 'core')
  assert.equal(diagnostic.kind, 'plugin-error')
  assert.match(diagnostic.msg, /initial status failure/)
  assert.match(diagnostic.msg, /\[redacted\]/)
  assert.doesNotMatch(JSON.stringify(diagnostic), /initial-render-secret/)
  assert.equal(core.bus._map.has('core:log-changed'), false)
  assert.equal(storageListeners.size, 0)
  core.logger.status = status
  core.logger.write('info', 'probe', 'after failed render')
  core.ui.showTab('__core_settings')
  await settle()
  core.shutdown()
  assert.equal(core.bus._map.has('core:log-changed'), false)
  assert.equal(storageListeners.size, 0)
})

test('review: delayed ordinary storage failure and recovery refresh live health without a new log or filter', async (t) => {
  const { core, open, messages } = site(t)
  const original = core.logger
  const values = new Map()
  let failing = true
  const events = []
  const store = {
    get: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    keys: () => [...values.keys()], del: (key) => values.delete(key),
    set: (key, value) => { if (failing) throw new Error('delayed write unavailable'); values.set(key, structuredClone(value)) },
  }
  core.logger = new original.constructor({ store, onChange: (row) => { events.push(row ? row.message : core.logger.status().persistence); core.bus.emit('core:log-changed', row) } })
  t.after(() => { core.logger.dispose(); core.logger = original })
  const root = open()
  const status = root.querySelector('[data-log-status]')
  core.logger.write('info', 'probe', 'retained delayed row')
  await settle()
  assert.match(status.textContent, /存储正常/)
  assert.deepEqual(messages(root), ['retained delayed row'])
  await new Promise((resolve) => setTimeout(resolve, 330))
  assert.equal(core.logger.status().persistence, 'unavailable')
  assert.match(status.textContent, /存储不可用/, 'health changes after the 300ms service batch and 150ms UI refresh')
  failing = false
  core.logger.flush()
  await settle()
  assert.match(status.textContent, /存储正常/)
  assert.deepEqual(events, ['retained delayed row', 'unavailable', 'ok'])
  assert.deepEqual(messages(root), ['retained delayed row'])
  core.ui.closePanel()
  const frozen = status.textContent
  failing = true
  core.logger.write('info', 'probe', 'after close')
  await new Promise((resolve) => setTimeout(resolve, 500))
  assert.equal(core.logger.status().persistence, 'unavailable')
  assert.equal(status.textContent, frozen)
  assert.equal(core.bus._map.has('core:log-changed'), false)
})

test('log panel defers detail DOM until expanded and reuses row nodes across filtering', (t) => {
  const { w, core, open, change } = site(t)
  const first = core.logger.write('info', 'alpha', 'keep row one', { elapsed: 99 }, { correlationId: 'lazy-1' })
  core.logger.write('warn', 'beta', 'drop row two', { other: 1 })
  const root = open()
  assert.ok(root)
  const firstEl = root.querySelector(`[data-log-row="${first.id}"]`)
  assert.ok(firstEl)
  assert.equal(firstEl.querySelector('.lsb-log-detail'), null, 'collapsed row should defer detail DOM creation')
  change(root, '[data-q]', 'keep', 'input')
  assert.strictEqual(root.querySelector(`[data-log-row="${first.id}"]`), firstEl, 'filtering should reuse cached row node')
  firstEl.open = true
  firstEl.dispatchEvent(new w.Event('toggle'))
  assert.ok(firstEl.querySelector('.lsb-log-detail'), 'expanding populates detail synchronously')
  assert.match(firstEl.textContent, /lazy-1/)
  assert.match(firstEl.textContent, /99/)
})
