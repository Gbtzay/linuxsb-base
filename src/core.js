import { Bus } from './bus.js'
import { Net, Actions } from './net.js'
import { createCapabilityContext } from './runtime/capabilities.js'
import { RequestBroker } from './runtime/request-broker.js'
import { ActionBroker } from './runtime/action-broker.js'
import { makeStore, coreStore } from './store.js'
import { UI } from './ui.js'
import { DomWatcher } from './dom.js'
import { Channel } from './channel.js'
import * as site from './site.js'
import { satisfies, deepFreeze, clone } from './util.js'
import { createPluginApi } from './core/api-factory.js'
import { isLtsChannel, ltsDisplayVersion } from './check-update.js'
import { VERSION } from './core/core-version.js'
export { VERSION } from './core/core-version.js'
export { PERMISSIONS, DEFAULT_PERMISSIONS, isIdempotent } from './core/permissions.js'
import { DEFAULT_PERMISSIONS } from './core/permissions.js'
import { renderLogTab } from './core/panels/log-tab.js'
import { renderUpdateTab } from './core/panels/update-tab.js'
import { renderPluginList } from './core/panels/plugin-list.js'
import { renderBaseSettings } from './core/panels/base-settings.js'
import { Logger } from './logging/logger.js'
import { ownValue, sanitizeLogText, sanitizeLogValue } from './logging/sanitize.js'

const LOG_EVENTS = new Set(['core:log-changed', 'core:error-logged', 'plugin:error', 'core:errors-cleared'])
const DOM_EXCEPTION_NAME = Object.getOwnPropertyDescriptor(ownValue(ownValue(globalThis, 'DOMException'), 'prototype') || {}, 'name')?.get

class PluginRecord {
  constructor(manifest, setup) {
    Object.assign(this, {
      id: manifest.id, name: manifest.name || manifest.id, version: manifest.version || '0.0.0',
      author: manifest.author || null, description: manifest.description || '',
      requires: manifest.requires || {}, permissions: manifest.permissions || DEFAULT_PERMISSIONS,
      pages: manifest.pages || null, provides: manifest.provides || [],
      configSchema: manifest.config || null, configTabRenderer: null, setup,
      state: 'registered', error: null, disposers: [], exports: null, abortController: null, context: null,
    })
  }
}

export class Core {
  constructor() {
    this.version = VERSION
    this.ready = false
    this.debug = !!coreStore.get('debug', false)
    this.plugins = new Map()
    this._pending = new Set()
    this.snapshot = null
    this._createLogger()
    Object.defineProperty(this, '_logs', { get: () => this.logs() })

    this.bus = new Bus({ onError: (e, info) => { if (!LOG_EVENTS.has(info.event)) this._onPluginError(info.owner, e, `event ${info.event}`) } })
    this.net = new Net({
      rate: coreStore.get('rate', 900), log: (m) => this.log('net', m),
      gmRequest: typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null,
    })
    this.actions = new Actions(this.net)
    this.requestBroker = new RequestBroker({
      transport: (url, opts) => this.net.transport(url, opts), snapshot: () => this.snapshot || {},
      origin: this.net.origin, trace: (ev) => this._runtimeTrace(ev, 'request'),
    })
    this.actionBroker = new ActionBroker({
      snapshot: () => this.snapshot || {}, request: (intent) => this.requestBroker.request(intent),
      trace: (ev) => this._runtimeTrace(ev, 'action'),
    })
    this.ui = new UI({
      title: isLtsChannel() ? 'LINUX.SB · LTS' : 'LINUX.SB · 氢',
      version: isLtsChannel() ? ltsDisplayVersion() || VERSION : VERSION,
      onError: (err, { owner, phase }) => this._onPluginError(owner, err, phase),
    })
    this.dom = new DomWatcher(this.bus)
    this.site = site
    this.channel = null
    this._bootOff = []
  }

  log(scope, ...args) {
    const safeArgs = args.map((v) => sanitizeLogText(v))
    return this._writeLog('info', scope, safeArgs.join(' '), { args: safeArgs })
  }

  logs() {
    return this.logger.query({ sessionId: this.logger.sessionId, limit: 500 })
      .sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id, undefined, { numeric: true }))
      .map((row) => ({ ts: row.ts, scope: row.scope, args: Array.isArray(row.data?.args) ? row.data.args : [row.message] }))
  }

  errors() { return this.logger.query({ levels: ['error'], limit: 200 }).map((row) => this._legacyError(row)) }

  clearErrors() {
    this.logger.clear({ errorsOnly: true })
    this.bus.emit('core:errors-cleared', null, { source: 'core' })
  }

  _createLogger() {
    this.logger = new Logger({
      store: coreStore, sessionId: this.logger?.sessionId, debug: () => this.debug,
      context: () => ({ page: this.snapshot?.page?.type || '?' }),
      shouldNotify: (row) => !this._inLogEmit && !!this.bus && (
        this.bus.hasListeners('core:log-changed') || (row?.level === 'error' && (this.bus.hasListeners('core:error-logged') || this.bus.hasListeners('plugin:error')))
      ),
      onChange: (row) => this._onLogChanged(row),
    })
    this._loggerDisposed = false
  }

  _writeLog(level, scope, message, data, meta) {
    return this._inLogEmit ? null : this.logger.write(level, scope, message, data, meta)
  }

  _legacyError(row) {
    const kind = row.kind || (this.plugins.has(row.scope) ? 'module-error' : 'uncaught')
    return { t: row.ts, id: row.scope, kind, phase: row.phase || '', msg: row.message, stack: row.stack || '', where: row.where || '', page: row.page, n: row.count }
  }

  _onLogChanged(row) {
    if (this._inLogEmit || !this.bus) return
    const hasLog = this.bus.hasListeners('core:log-changed')
    const hasErr = row?.level === 'error' && (this.bus.hasListeners('core:error-logged') || this.bus.hasListeners('plugin:error'))
    if (!hasLog && !hasErr) return
    this._inLogEmit = true
    try {
      const error = hasErr ? this._legacyError(row) : null
      if (hasLog) this.bus.emit('core:log-changed', row, { source: 'core' })
      if (error) {
        this.bus.emit('core:error-logged', error, { source: 'core' })
        this.bus.emit('plugin:error', { id: error.id, phase: error.phase || error.kind, message: error.msg, n: error.n }, { source: 'core' })
      }
    } finally { this._inLogEmit = false }
  }

  _pluginLogger(rec, context, defaults = {}) {
    const scope = sanitizeLogText(rec.id, 120)
    const correlationId = ownValue(defaults, 'correlationId')
    const meta = correlationId === undefined ? {} : { correlationId: sanitizeLogText(correlationId, 120) }
    const facade = {}
    for (const level of ['debug', 'info', 'warn', 'error']) facade[level] = (message, data) => {
      if (!context || context.disposed || context.signal.aborted) return null
      return this._writeLog(level, scope, message, data, level === 'error' ? { ...meta, kind: 'module-error' } : meta)
    }
    facade.child = (options = {}) => this._pluginLogger(rec, context, { correlationId: ownValue(options, 'correlationId') ?? meta.correlationId })
    return Object.freeze(facade)
  }

  _runtimeTrace(event, origin) {
    if (!event || typeof event !== 'object') return
    const kind = ownValue(event, 'kind') || origin
    let level = 'info'
    if (origin === 'request') {
      if (kind === 'request.start') level = 'debug'
      else if (kind === 'request.finish' && ownValue(event, 'ok') === false) level = 'warn'
      else if (kind === 'request.error' && ownValue(event, 'code') !== 'request.aborted') level = 'error'
    } else if (kind === 'legacy-error') level = 'error'
    else {
      const outcome = ownValue(event, 'outcome')
      if (outcome === 'unknown' || outcome === 'failure' || outcome === 'not-confirmed') level = 'warn'
    }
    const correlationId = ownValue(event, 'correlationId') ?? ownValue(event, 'idempotencyKey')
    const eventName = origin === 'action' ? `action.${kind}` : kind
    this._writeLog(level, ownValue(event, 'owner') || 'core', eventName, event, {
      event: eventName,
      ...(correlationId === undefined ? {} : { correlationId }),
      ...(level === 'error' ? { kind: 'plugin-error', phase: kind } : {}),
    })
  }

  _pushErr(entry) {
    return this._writeLog(entry.kind === 'track' ? 'info' : 'error', entry.id || 'core', entry.msg, undefined, {
      event: entry.event || entry.kind, kind: entry.kind, phase: entry.phase, stack: entry.stack, where: entry.where,
    })
  }

  boot() {
    if (this.ready) return this
    if (this._loggerDisposed) this._createLogger()
    this.snapshot = site.snapshot(document, location)
    this._sealSnapshot()
    this.net.setCsrf(this.snapshot.csrf)
    this.channel = new Channel(this.bus, { store: coreStore })
    this.dom.start(document.body)
    this.ui.ensureBase()
    if (coreStore.get('launcher', true)) this.ui.mountLauncher()
    this._registerCoreTabs()
    this._bootOff = []
    const onErr = (ev) => {
      const msg0 = sanitizeLogText(ownValue(ev, 'message') || ev.message)
      if (/^ResizeObserver loop/i.test(msg0)) return
      this._pushErr({
        kind: 'uncaught', msg: msg0 || ownValue(ev.error, 'message') || 'unknown error',
        stack: ownValue(ev.error, 'stack'), where: sanitizeLogText(ev.filename) + ':' + sanitizeLogText(ev.lineno || 0),
      })
    }
    const onRej = (ev) => {
      const r = ev.reason
      if (!isCancellation(r)) this._pushErr({ kind: 'rejection', msg: ownValue(r, 'message') || r || 'unknown rejection', stack: ownValue(r, 'stack') })
    }
    window.addEventListener('error', onErr)
    window.addEventListener('unhandledrejection', onRej)
    this._bootOff.push(() => window.removeEventListener('error', onErr), () => window.removeEventListener('unhandledrejection', onRej))
    this.ready = true
    this._writeLog('info', 'core', `启动 v${VERSION}`, { page: this.snapshot.page.type }, { event: 'core.boot' })
    this.bus.emit('site:ready', this.snapshot, { sticky: true, source: 'core', raw: true })
    this._activateAll()
    this._watchNavigation()
    return this
  }

  _watchNavigation() {
    this.bus.on('dom:posts-added', (posts) => {
      if (!this.bus.hasListeners('topic:posts-added')) return
      const parsed = new Array(posts.length)
      for (let i = 0; i < posts.length; i++) parsed[i] = site.parsePost(posts[i])
      this.bus.emit('topic:posts-added', parsed, { source: 'core', raw: true })
    }, { owner: '__core' })
    this._watchUrl()
  }

  _refreshSnapshot() {
    try {
      this.snapshot = site.snapshot(document, location, this.snapshot)
      this._sealSnapshot()
      this.net.setCsrf(this.snapshot.csrf)
    } catch {
      try { if (this.snapshot) this.snapshot.page = site.detectPage(window.location) } catch { /* keep old */ }
    }
  }

  _sealSnapshot() {
    if (this.snapshot?.me) deepFreeze(this.snapshot.me)
    if (this.snapshot?.forums) deepFreeze(this.snapshot.forums)
  }

  _syncPagePlugins() {
    const type = this.snapshot?.page?.type
    if (!type) return
    for (const rec of this.plugins.values()) {
      if (!rec.pages) continue
      const inScope = rec.pages.includes(type)
      if (rec.state === 'active' && !inScope) {
        this._dispose(rec); rec.state = 'skipped'; rec.error = `不适用于 ${type} 页`
        this._writeLog('info', rec.id, `停用 ${rec.id}`, { page: type, state: 'skipped' }, { event: 'plugin.skipped' })
      } else if (rec.state === 'skipped' && inScope && !coreStore.get(`disabled:${rec.id}`, false)) {
        rec.state = 'registered'; rec.error = null; this._pending.add(rec)
      }
    }
    this._activateAll()
  }

  _watchUrl() {
    let lastHref = window.location.href
    const check = () => {
      if (window.location.href === lastHref) return
      lastHref = window.location.href
      this._refreshSnapshot()
      this._writeLog('info', 'core', `路由 → ${this.snapshot.page.type}`, { page: this.snapshot.page.type }, { event: 'route.changed' })
      this.bus.emit('route:changed', { href: lastHref, page: clone(this.snapshot.page) }, { source: 'core', raw: true })
      this._syncPagePlugins()
    }
    const wins = typeof unsafeWindow !== 'undefined' && unsafeWindow !== window ? [window, unsafeWindow] : [window]
    for (const w of wins) {
      w.addEventListener('popstate', check); w.addEventListener('hashchange', check)
      this._bootOff.push(() => { w.removeEventListener('popstate', check); w.removeEventListener('hashchange', check) })
    }
    const iv = Number(coreStore.get('urlPoll', 700))
    if (iv > 0) { this._urlTimer = setInterval(check, iv); this._urlTimer?.unref?.() }
  }

  shutdown() {
    this.ui.closePanel()
    if (this._urlTimer) clearInterval(this._urlTimer)
    this._urlTimer = null
    for (const off of this._bootOff || []) {
      try { off() } catch (e) { this._reportError('core', e, 'core-error', 'shutdown') }
    }
    this._bootOff = []
    this.bus.offOwner('__core'); this.dom.stop(); this.channel?.close()
    for (const rec of this.plugins.values()) {
      if (rec.state === 'active') { this._dispose(rec); rec.state = 'registered'; this._pending.add(rec) }
    }
    if (!this._loggerDisposed) {
      this._writeLog('info', 'core', 'shutdown', undefined, { event: 'core.shutdown' })
      this.logger.dispose(); this._loggerDisposed = true
    }
    this.ready = false
  }

  register(manifest, setup) {
    if (!manifest || !manifest.id) throw new Error('register: manifest.id 必填')
    if (typeof setup !== 'function') throw new Error(`register(${manifest.id}): setup 必须是函数`)
    if (!/^[a-z0-9-]+$/.test(manifest.id)) throw new Error(`register: 非法 id "${manifest.id}"（仅小写字母/数字/连字符）`)
    if (manifest.version && !/^\d+\.\d+\.\d+/.test(manifest.version)) this._writeLog('warn', manifest.id, '插件版本号不符合 semver', { version: manifest.version }, { event: 'plugin.version-invalid' })
    if (manifest.config && typeof manifest.config !== 'object') throw new Error(`register(${manifest.id}): config 必须是对象`)
    if (this.plugins.has(manifest.id)) {
      this._writeLog('info', manifest.id, `插件 ${manifest.id} 重复注册，已忽略`, undefined, { event: 'plugin.register-duplicate' })
      return this.plugins.get(manifest.id)
    }
    const rec = new PluginRecord(manifest, setup)
    this.plugins.set(rec.id, rec); this._pending.add(rec)
    const ver = sanitizeLogText(rec.version, 120)
    this._writeLog('info', rec.id, `注册插件 ${rec.id}@${ver}`, undefined, { event: 'plugin.registered' })
    this.bus.emit('plugin:registered', { id: rec.id, version: ver }, { source: 'core' })
    this._ensureConfigTab(rec)
    if (this.ready) this._activateAll()
    return rec
  }

  _renderConfigForm(rec, host) {
    if (!rec.configSchema) { host.innerHTML = '<div class="lsb-empty">该插件未声明配置项。</div>'; return }
    const store = makeStore(rec.id)
    this.ui.buildForm(host, rec.configSchema, store.config(rec.configSchema), (v) => {
      store.saveConfig(v); this.bus.emit(`config:changed:${rec.id}`, v, { source: 'core' })
    })
  }

  _ensureConfigTab(rec) {
    if (!rec.configSchema || rec._configTabReady) return
    rec._configTabReady = true
    this.ui.registerTab({ id: rec.id, name: rec.name, order: 50, owner: rec.id, render: (host) => this._renderConfigForm(rec, host) })
  }

  _activateAll() {
    if (!this._pending.size) return
    for (let progressed = true; progressed && this._pending.size;) {
      progressed = false
      for (const rec of [...this._pending]) {
        if (rec.state !== 'registered') { this._pending.delete(rec); continue }
        const verdict = this._canActivate(rec)
        if (verdict.ok) { this._pending.delete(rec); this._activate(rec); progressed = true }
        else if (verdict.fatal) {
          this._pending.delete(rec); rec.state = verdict.state; rec.error = sanitizeLogText(verdict.reason)
          this._writeLog('info', rec.id, `跳过 ${rec.id}：${rec.error}`, { state: rec.state }, { event: rec.state === 'disabled' ? 'plugin.disabled' : 'plugin.skipped' })
          progressed = true
        }
      }
    }
    if (this._pending.size) {
      const waitingIds = new Set([...this._pending].filter((r) => r.state === 'registered').map((r) => r.id))
      for (const rec of [...this._pending]) {
        if (rec.state !== 'registered') { this._pending.delete(rec); continue }
        const deps = Object.keys(rec.requires.plugins || {})
        if (deps.some((d) => waitingIds.has(d))) {
          this._pending.delete(rec); rec.state = 'error'; rec.error = sanitizeLogText(`循环依赖（${deps.join(', ')}）`)
          this._writeLog('info', rec.id, `跳过 ${rec.id}：${rec.error}`, { state: rec.state }, { event: 'plugin.skipped' })
        }
      }
    }
  }

  _canActivate(rec) {
    if (coreStore.get(`disabled:${rec.id}`, false)) return { ok: false, fatal: true, state: 'disabled', reason: '用户已停用' }
    const baseRange = rec.requires.base
    const legacyBaseBridge = /^\^0\.(?:1|2)\./.test(String(baseRange || '')) && /^2\./.test(VERSION)
    if (baseRange && !satisfies(VERSION, baseRange) && !legacyBaseBridge) return { ok: false, fatal: true, state: 'error', reason: `需要基座 ${baseRange}，当前 ${VERSION}` }
    if (rec.pages && !rec.pages.includes(this.snapshot.page.type)) return { ok: false, fatal: true, state: 'skipped', reason: `不适用于 ${this.snapshot.page.type} 页` }
    for (const [dep, range] of Object.entries(rec.requires.plugins || {})) {
      const d = this.plugins.get(dep)
      if (!d) return { ok: false, fatal: false, reason: `等待依赖 ${dep}` }
      if (['error', 'disabled', 'skipped'].includes(d.state)) return { ok: false, fatal: true, state: 'error', reason: `依赖 ${dep} 不可用（${d.state}）` }
      if (d.state !== 'active') return { ok: false, fatal: false, reason: `等待依赖 ${dep} 激活` }
      if (range && !satisfies(d.version, range)) return { ok: false, fatal: true, state: 'error', reason: `依赖 ${dep} 需要 ${range}，实际 ${d.version}` }
    }
    return { ok: true }
  }

  _activate(rec) {
    rec.abortController = new AbortController()
    rec.context = createCapabilityContext({ id: rec.id, permissions: rec.permissions }, { signal: rec.abortController.signal })
    try {
      rec.exports = rec.setup(this._makeApi(rec)) || null
      rec.state = 'active'
      this._writeLog('info', rec.id, `激活 ${rec.id}`, undefined, { event: 'plugin.activated' })
      this.bus.emit('plugin:activated', { id: rec.id, version: sanitizeLogText(rec.version, 120) }, { source: 'core' })
    } catch (e) {
      rec.state = 'error'; rec.error = sanitizeLogText(ownValue(e, 'message') || e)
      this._onPluginError(rec.id, e, 'setup'); this._dispose(rec)
    }
  }

  _dispose(rec) {
    try { rec.abortController?.abort() } catch (e) { this._onPluginError(rec.id, e, 'abort') }
    try { rec.context?.dispose() } catch (e) { this._onPluginError(rec.id, e, 'dispose') }
    rec.context = null
    for (const fn of rec.disposers.splice(0)) {
      try { fn() } catch (e) { this._onPluginError(rec.id, e, 'dispose') }
    }
    this.bus.offOwner(rec.id); this.dom.offOwner(rec.id)
  }

  disable(id) {
    const rec = this.plugins.get(id)
    if (!rec) return false
    coreStore.set(`disabled:${id}`, true)
    this._pending.delete(rec); this._dispose(rec); rec.state = 'disabled'
    this._writeLog('info', rec.id, `停用 ${rec.id}`, undefined, { event: 'plugin.disabled' })
    this.bus.emit('plugin:disabled', { id }, { source: 'core' })
    return true
  }

  enable(id) {
    coreStore.del(`disabled:${id}`)
    const rec = this.plugins.get(id)
    if (!rec) return false
    if (rec.state === 'disabled') { rec.state = 'registered'; rec.error = null; this._pending.add(rec); this._activateAll() }
    return true
  }

  _onPluginError(owner, err, phase) { return this._reportError(owner, err, 'plugin-error', phase) }

  _reportError(owner, err, kind = 'module-error', phase) {
    return isCancellation(err) ? null : this._pushErr({ kind, id: owner, phase, msg: ownValue(err, 'message') || err, stack: ownValue(err, 'stack') })
  }

  _makeApi(rec) { return createPluginApi(rec, this) }

  _registerCoreTabs() {
    for (const [id, name, order, fn] of [
      ['__core_logs', '运行日志', 2, renderLogTab],
      ['__core_plugins', '插件', 0, renderPluginList],
      ['__core_settings', '基座设置', 1, renderBaseSettings],
      ['__core_updates', '检查更新', 3, renderUpdateTab],
    ]) this.ui.registerTab({ id, name, order, render: (host) => fn(host, this) })
  }

  _renderLogTab(host) { return renderLogTab(host, this) }
  _renderUpdateTab(host) { return renderUpdateTab(host, this) }
  _renderPluginList(host) { return renderPluginList(host, this) }

  info() {
    return deepFreeze({
      version: VERSION, page: this.snapshot?.page,
      plugins: [...this.plugins.values()].map((p) => ({
        id: p.id, name: p.name, version: p.version, state: p.state,
        error: p.error === null ? null : sanitizeLogText(p.error), permissions: p.permissions,
      })),
      events: this.bus.listEvents(), handlers: this.bus.listHandlers(),
    })
  }
}

function isCancellation(error) {
  if (ownValue(error, 'code') === 'request.aborted' || ownValue(error, 'name') === 'AbortError') return true
  try { return DOM_EXCEPTION_NAME?.call(error) === 'AbortError' } catch { return false }
}
