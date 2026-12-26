import { sanitizeDiagnostic } from './redaction.js'
import { routeFingerprint, snapshotValue } from './route-utils.js'
import { withAbort } from '../abort.js'

const METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'])
const IDEMPOTENT = new Set(['GET', 'HEAD', 'OPTIONS'])

function errorWith(code, message, fields = {}) {
  const error = Object.assign(new Error(message || code), { code }, fields)
  if (code === 'request.aborted') error.name = 'AbortError'
  return error
}

function nowOrigin(value) {
  if (value) try { return new URL(String(value)).origin } catch { /* fallback */ }
  try { return location.origin } catch { return 'https://linux.sb' }
}

const headersObject = (h) => !h ? {} : typeof h.entries === 'function' ? Object.fromEntries(h.entries()) : { ...h }
const isFormData = (v) => typeof FormData !== 'undefined' && v instanceof FormData
const isUrlSearchParams = (v) => typeof URLSearchParams !== 'undefined' && v instanceof URLSearchParams

function hasFormToken(body) {
  if (isFormData(body) || isUrlSearchParams(body)) return body.has('_csrf') && !!body.get('_csrf')
  if (body && typeof body === 'object' && !Array.isArray(body)) return body._csrf != null && String(body._csrf) !== ''
  return typeof body === 'string' && /(?:^|&)\s*_csrf=/.test(body)
}

function addCsrf(body, token, headers) {
  if (hasFormToken(body)) return body
  if (isFormData(body)) { const next = new FormData(); for (const [k, v] of body.entries()) next.append(k, v); next.append('_csrf', token); return next }
  if (isUrlSearchParams(body)) { const next = new URLSearchParams(body); next.set('_csrf', token); return next }
  if (body == null) return { _csrf: token }
  if (typeof body === 'object' && !Array.isArray(body)) return { ...body, _csrf: token }
  const ct = String(headers?.['content-type'] || headers?.['Content-Type'] || '').toLowerCase()
  if (ct.includes('application/x-www-form-urlencoded') || typeof body === 'string') { const next = new URLSearchParams(String(body)); next.set('_csrf', token); return next }
  throw errorWith('csrf.body-unsupported', '当前请求正文不支持安全的 CSRF 注入')
}

const REP_TEXT = new Set(['text'])
const REP_JSON_TEXT = new Set(['json', 'text'])
const REP_JSON = new Set(['json'])
const REP_DOC = new Set(['document'])

function normalizeRepresentations(v) {
  if (v == null || v === 'text') return REP_TEXT
  if (v === 'json') return REP_JSON
  if (v === 'document') return REP_DOC
  if (Array.isArray(v)) {
    if (v.length === 1) {
      if (v[0] === 'text') return REP_TEXT
      if (v[0] === 'json') return REP_JSON
      if (v[0] === 'document') return REP_DOC
    } else if (v.length === 2 && ((v[0] === 'json' && v[1] === 'text') || (v[0] === 'text' && v[1] === 'json'))) {
      return REP_JSON_TEXT
    }
    const set = new Set()
    for (let i = 0; i < v.length; i++) {
      const s = String(v[i])
      if (s === 'text' || s === 'json' || s === 'document') set.add(s)
    }
    return set
  }
  const s = String(v)
  return s === 'text' ? REP_TEXT : s === 'json' ? REP_JSON : s === 'document' ? REP_DOC : new Set()
}

function readKey(url, options, route) {
  if (options.method !== 'GET' || options.external || options.body != null || options.onChunk != null || options.redirect === 'error') return null
  const h = options.headers
  const bo = options.backoff
  const queueFlag = options.queue == null ? 1 : options.queue ? 1 : 0
  if ((!h || Object.keys(h).length === 0) && !bo) {
    return `${url}\x1f${route ?? ''}\x1f${options.timeout}\x1f${options.retry}\x1f${queueFlag}`
  }
  const entries = h ? Object.entries(h) : []
  let headers = []
  if (entries.length === 1) headers = [[entries[0][0].toLowerCase(), String(entries[0][1])]]
  else if (entries.length > 1) {
    headers = entries.map(([k, v]) => [k.toLowerCase(), String(v)])
    const seen = new Set()
    for (const [k] of headers) { if (seen.has(k)) return null; seen.add(k) }
    headers.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  }
  const rate = bo && Object.prototype.hasOwnProperty.call(bo, 'rate') ? bo.rate : 1500
  const err = bo && Object.prototype.hasOwnProperty.call(bo, 'err') ? bo.err : 800
  if (typeof rate !== 'number' || !Number.isFinite(rate) || typeof err !== 'number' || !Number.isFinite(err)) return null
  return JSON.stringify([url, route, headers, options.timeout, options.retry, [rate, err], !!queueFlag])
}

function normalizeResponse(response, requested, requestUrl) {
  const status = Number(response?.status), rawText = typeof response?.text === 'string' ? response.text : ''
  const output = {
    ok: response?.ok == null ? status >= 200 && status < 300 : !!response.ok,
    status: Number.isFinite(status) ? status : 0,
    headers: response?.headers ? sanitizeDiagnostic(headersObject(response.headers)) : {},
  }
  const respUrl = response?.url
  if (respUrl && respUrl !== requestUrl) {
    try {
      const reqUrl = new URL(requestUrl), finalUrl = new URL(String(respUrl), reqUrl.href)
      if ((finalUrl.protocol === 'http:' || finalUrl.protocol === 'https:') && !finalUrl.username && !finalUrl.password && finalUrl.origin === reqUrl.origin && finalUrl.href !== reqUrl.href) {
        output.finalUrl = finalUrl.href
      }
    } catch { /* ignore untrusted finalUrl */ }
  }
  if (requested.has('text')) output.text = rawText
  if (requested.has('json')) {
    if (response && Object.prototype.hasOwnProperty.call(response, 'json')) output.json = response.json
    else try { output.json = JSON.parse(rawText) } catch { output.json = null }
  }
  if (requested.has('document')) {
    try { output.document = typeof DOMParser !== 'undefined' ? new DOMParser().parseFromString(rawText, 'text/html') : null } catch { output.document = null }
  }
  return output
}

export class RequestBroker {
  constructor({ transport, snapshot = () => ({}), origin, rate = 0, timeout = 20000, trace, clock } = {}) {
    if (!transport) throw new TypeError('RequestBroker 需要 transport')
    this.transport = transport; this.snapshot = snapshot; this.origin = nowOrigin(origin)
    this.rate = Math.max(0, Number(rate) || 0); this.timeout = Math.max(1, Number(timeout) || 20000)
    this._hasTrace = typeof trace === 'function'
    this.trace = this._hasTrace ? trace : () => {}
    this.clock = typeof clock === 'function' ? clock : () => Date.now()
    this._timingClock = typeof clock === 'function' ? clock : () => globalThis.performance?.now?.() ?? Date.now()
    this._traceLastNow = 0; this._queue = Promise.resolve(); this._last = 0
    this._inflight = new WeakMap(); this._requestSequence = 0; this._traceId = Math.random().toString(36).slice(2, 12)
  }

  _emit(ev) {
    if (!this._hasTrace) return
    try { this.trace(sanitizeDiagnostic(ev)) } catch { /* isolated */ }
  }

  _require(owner, capability, purpose) {
    const ctx = owner?.require ? owner : owner?.context?.require ? owner.context : null
    if (!ctx) throw errorWith('capability.denied', '调用方没有能力上下文', { owner: String(owner || 'unknown'), capability, purpose: String(purpose || '') })
    ctx.require(capability, purpose)
    return ctx
  }

  _routeCheck(intent, snapshot) {
    if (intent.routeScope == null) return
    const expected = typeof intent.routeScope === 'object' ? intent.routeScope.fingerprint ?? intent.routeScope.routeFingerprint ?? intent.routeScope.route : intent.routeScope
    const current = routeFingerprint(snapshot)
    if (String(expected ?? '') !== String(current ?? '')) throw errorWith('route.scope-mismatch', '请求目标已离开原路由', { expected: String(expected ?? ''), current: String(current ?? '') })
  }

  _enqueue(task, signal) {
    if (!this.rate) return task()
    const run = this._queue.then(async () => {
      if (signal?.aborted) throw errorWith('request.aborted', '请求已取消')
      const wait = this.rate - (this.clock() - this._last)
      if (wait > 0) await new Promise((resolve, reject) => {
        let settled = false
        const finish = (fn, v) => { if (!settled) { settled = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); fn(v) } }
        const timer = setTimeout(() => finish(resolve), wait)
        const stop = () => finish(reject, errorWith('request.aborted', '请求已取消'))
        signal?.addEventListener('abort', stop, { once: true })
      })
      if (signal?.aborted) throw errorWith('request.aborted', '请求已取消')
      this._last = this.clock()
      return task()
    })
    this._queue = run.then(() => {}, () => {})
    return run
  }

  async _transport(url, options) {
    if (typeof this.transport === 'function') return this.transport(url, options)
    if (typeof this.transport.raw === 'function') return this.transport.raw(url, options)
    if (typeof this.transport.request === 'function') return this.transport.request({ url, ...options })
    throw new TypeError('RequestBroker transport 不支持 raw/request')
  }

  _send(context, url, options, route) {
    const signal = options.signal
    if (signal.aborted) return Promise.reject(errorWith('request.aborted', '请求已取消'))
    const key = readKey(url, options, route)
    if (key === null) return withAbort(this._enqueue(() => this._transport(url, options), signal), signal)
    let entries = this._inflight.get(context)
    if (!entries) { entries = new Map(); this._inflight.set(context, entries) }
    let entry = entries.get(key)
    if (!entry) {
      entry = { controller: new AbortController(), users: 0, settled: false, promise: null }
      entries.set(key, entry)
      const shared = { ...options, signal: entry.controller.signal }
      entry.promise = this._enqueue(() => this._transport(url, shared), shared.signal).finally(() => {
        entry.settled = true
        if (entries.get(key) === entry) entries.delete(key)
      })
    }
    entry.users++
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (fn, value) => {
        if (settled) return
        settled = true; signal.removeEventListener('abort', stop); entry.users--
        if (!entry.users && !entry.settled) { if (entries.get(key) === entry) entries.delete(key); entry.controller.abort() }
        fn(value)
      }
      const stop = () => finish(reject, errorWith('request.aborted', '请求已取消'))
      signal.addEventListener('abort', stop, { once: true })
      entry.promise.then((v) => finish(resolve, v), (e) => finish(reject, e))
      if (signal.aborted) stop()
    })
  }

  async request(intent = {}) {
    const method = String(intent.method || 'GET').toUpperCase()
    if (!METHODS.has(method)) throw errorWith('request.invalid-method', `不支持的请求方法 ${method}`)
    let url
    try {
      url = new URL(String(intent.path ?? ''), this.origin)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) throw new Error('invalid')
    } catch { throw errorWith('request.invalid-url', '请求 URL 无效') }
    const external = url.origin !== this.origin
    if (external && !intent.external) throw errorWith('request.cross-origin', '跨域请求必须显式 external:true')
    const snapshot = snapshotValue(this.snapshot)
    this._routeCheck(intent, snapshot)
    const purpose = String(intent.purpose || '网络请求').slice(0, 120)
    const context = this._require(intent.owner || intent.context, external ? 'net' : IDEMPOTENT.has(method) ? 'read' : 'write', purpose)
    const signal = intent.signal || context.signal
    const start = this._now(), durationMs = () => Math.max(0, this._now() - start)
    const trace = this._hasTrace
      ? { owner: context.owner, purpose, method, path: url.pathname, correlationId: `request-${this._traceId}-${++this._requestSequence}` }
      : null
    if (signal?.aborted) {
      if (trace) {
        this._emit({ kind: 'request.start', ...trace })
        this._emit({ kind: 'request.error', ...trace, durationMs: durationMs(), code: 'request.aborted' })
      }
      throw errorWith('request.aborted', '请求已取消')
    }
    const headers = intent.headers ? { ...intent.headers } : {}
    let body = intent.body
    if (!external && !IDEMPOTENT.has(method) && intent.csrfMode !== 'none' && !hasFormToken(body)) {
      const token = snapshot?.csrf?.token ?? snapshot?.csrf
      if (token == null || String(token) === '') throw errorWith('csrf.missing', '当前页面没有可用 CSRF token')
      body = addCsrf(body, String(token), headers)
    }
    const timeout = Math.max(1, Number(intent.timeout ?? this.timeout) || this.timeout)
    const controller = new AbortController(), relay = () => controller.abort()
    signal?.addEventListener('abort', relay, { once: true })
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeout)
    if (trace) this._emit({ kind: 'request.start', ...trace })
    try {
      if (signal?.aborted) throw errorWith('request.aborted', '请求已取消')
      const result = await this._send(context, url.href, {
        method, body, headers, external, signal: controller.signal, timeout,
        ...(intent.redirect === 'error' ? { redirect: 'error' } : {}),
        retry: intent.retryPolicy?.retries ?? intent.retry ?? (IDEMPOTENT.has(method) ? 2 : 0),
        backoff: intent.backoff, queue: intent.queue, onChunk: intent.onChunk,
      }, routeFingerprint(snapshot))
      const envelope = normalizeResponse(result, normalizeRepresentations(intent.response ?? intent.representations), url.href)
      if (trace) this._emit({ kind: 'request.finish', ...trace, durationMs: durationMs(), status: envelope.status, ok: envelope.ok })
      return envelope
    } catch (cause) {
      const code = timedOut ? 'request.timeout' : signal?.aborted || cause?.code === 'request.aborted' || cause?.name === 'AbortError' ? 'request.aborted' : cause?.code || 'request.failed'
      const safeCause = sanitizeDiagnostic(cause)
      const fallback = code === 'request.timeout' ? '请求超时' : code === 'request.aborted' ? '请求已取消' : '请求失败'
      if (trace) this._emit({ kind: 'request.error', ...trace, durationMs: durationMs(), code })
      throw errorWith(code, typeof safeCause?.message === 'string' && safeCause.message ? safeCause.message : fallback)
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', relay) }
  }

  _now() {
    try { const v = this._timingClock(); if (typeof v === 'number' && Number.isFinite(v)) this._traceLastNow = Math.max(this._traceLastNow, v) } catch { /* ignore */ }
    return this._traceLastNow
  }
}
