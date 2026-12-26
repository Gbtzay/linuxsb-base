import { abortError, throwIfAborted, withAbort, abortableDelay } from './abort.js'
import { ROUTES, readCsrf } from './site.js'

const WRITE_MESSAGE_LIMIT = 240
const ALLOWED_REDIRECT = /^\/(?:(?:topic|forum|user)\/\d+\/?|index\.php|(?:topic_edit|daily_checkin)\/?)$/

function normalizeRequestUrl(path, origin) {
  const raw = String(path ?? '')
  let url
  try { url = new URL(raw, origin) } catch { throw new Error(`请求 URL 无效：${raw.slice(0, 160)}`) }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error(`请求 URL 协议不受支持：${url.protocol || 'unknown'}`)
  if (url.username || url.password) throw new Error('请求 URL 不得包含用户名或密码')
  if (url.hash) throw new Error('请求 URL 不得包含 hash fragment')
  return url.href
}

const writeMessage = (v) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, WRITE_MESSAGE_LIMIT)

function safeWriteRedirect(value, origin) {
  if (!value) return ''
  try {
    const url = new URL(String(value), origin)
    return url.origin === origin && !url.hash && ALLOWED_REDIRECT.test(url.pathname) ? url.pathname + url.search : ''
  } catch { return '' }
}

export function classifyWriteResponse(response, { actionPath = '' } = {}) {
  const status = Number(response?.status)
  const output = { outcome: 'unknown', status: Number.isFinite(status) ? status : 0 }
  if (!Number.isFinite(status) || status <= 0) return output
  let data = null
  try { data = JSON.parse(String(response?.text || '')) } catch { data = null }
  if (status >= 500) return { ...output, outcome: 'unknown', message: `HTTP ${status}` }
  if (status < 200 || status >= 300) return { ...output, outcome: 'failure', message: writeMessage(data?.message || data?.tip || `HTTP ${status}`) }
  if (status === 204 || !data || typeof data !== 'object' || Array.isArray(data)) return output
  const explicit = data.ok, message = writeMessage(data.message || data.tip)
  let origin = 'https://linux.sb'
  try { origin = new URL(String(response?.url || origin), origin).origin } catch { /* default */ }
  const redirect = safeWriteRedirect(data.redirect, origin)
  if (explicit === true || explicit === 1 || explicit === '1') return { ...output, outcome: 'success', message, ...(redirect ? { redirect } : {}) }
  if (explicit === false || explicit === 0 || explicit === '0') return { ...output, outcome: 'failure', message: message || `本站拒绝了${actionPath || '写入'}请求` }
  return { ...output, message, ...(redirect ? { redirect } : {}) }
}

export class Net {
  constructor({ origin = location.origin, rate = 900, log = () => {}, gmRequest = null } = {}) {
    Object.assign(this, { origin, rate, log, gmRequest })
    this._queue = Promise.resolve(); this._last = 0; this._csrf = null
    this._inflight = new Map(); this._signalIds = new WeakMap(); this._nextSignalId = 1
  }

  setCsrf(token) { this._csrf = token || null }
  classifyWrite(response, opts = {}) { return classifyWriteResponse(response, opts) }
  csrf() { return this._csrf || (this._csrf = readCsrf(document)) }

  _gate(task, signal) {
    const run = this._queue.then(async () => {
      throwIfAborted(signal)
      const wait = this.rate - (Date.now() - this._last)
      if (wait > 0) await abortableDelay(wait, signal)
      throwIfAborted(signal)
      this._last = Date.now()
      return task()
    })
    this._queue = run.then(() => {}, () => {})
    return withAbort(run, signal)
  }

  _url(path) { return normalizeRequestUrl(path, this.origin) }

  _inflightKey(url, signal) {
    if (!signal || (typeof signal !== 'object' && typeof signal !== 'function')) return `GET ${url}`
    let id = this._signalIds.get(signal)
    if (!id) { id = this._nextSignalId++; this._signalIds.set(signal, id) }
    return `GET ${url} signal:${id}`
  }

  _sameOrigin(url) { try { return new URL(url, this.origin).origin === this.origin } catch { return false } }
  isSameOrigin(path) { return this._sameOrigin(this._url(path)) }
  transport(path, opts = {}) { return this.raw(path, opts) }

  async raw(path, { method = 'GET', body = null, headers = {}, external = false, retry, timeout = 20000, backoff, queue, signal, onChunk, redirect } = {}) {
    throwIfAborted(signal)
    const url = this._url(path), isExternal = !this._sameOrigin(url)
    if (isExternal && !external) throw new Error(`跨域请求被拒绝：${url}（需 external:true 且脚本已 @connect）`)
    if (retry == null) retry = (method === 'GET' || method === 'HEAD') ? 2 : 0
    const bo = { rate: 1500, err: 800, ...(backoff || {}) }
    const useQueue = queue == null ? !isExternal : !!queue
    let delivered = false
    const notify = typeof onChunk === 'function' ? (chunk) => { throwIfAborted(signal); if (chunk) { delivered = true; onChunk(chunk) } } : null
    const attempt = async () => {
      let lastErr
      for (let i = 0; i <= retry; i++) {
        throwIfAborted(signal)
        try {
          const options = { method, body, headers, timeout, signal, onChunk: notify, redirect }
          const res = isExternal && this.gmRequest ? await this._viaGm(url, options) : await this._viaFetch(url, options)
          throwIfAborted(signal)
          if (res.status === 429 || res.status === 503) {
            if (i === retry) return res
            this.log(`限流 ${res.status}，退避重试 ${i + 1}/${retry}`)
            await abortableDelay(bo.rate * (i + 1), signal)
            lastErr = new Error(`HTTP ${res.status}`)
            continue
          }
          return res
        } catch (e) {
          throwIfAborted(signal)
          if (delivered) throw e
          lastErr = e
          if (i === retry) break
          await abortableDelay(bo.err * (i + 1), signal)
        }
      }
      throw lastErr
    }
    return useQueue ? this._gate(attempt, signal) : attempt()
  }

  async _viaFetch(url, { method, body, headers, timeout, signal, onChunk, redirect }) {
    throwIfAborted(signal)
    const ctrl = new AbortController(), stop = () => ctrl.abort()
    signal?.addEventListener('abort', stop, { once: true })
    const timer = setTimeout(stop, timeout)
    try {
      const res = await withAbort(fetch(url, { method, body, headers, credentials: 'same-origin', redirect: redirect === 'error' ? 'error' : 'follow', signal: ctrl.signal }), ctrl.signal)
      let text = ''
      if (onChunk && res.ok && res.body?.getReader && typeof TextDecoder === 'function') {
        const reader = res.body.getReader(), decoder = new TextDecoder()
        try {
          for (;;) {
            const { done, value } = await withAbort(reader.read(), ctrl.signal)
            const chunk = done ? decoder.decode() : decoder.decode(value, { stream: true })
            text += chunk
            if (text.length > 1000000) throw new Error('流式响应超过长度上限')
            throwIfAborted(ctrl.signal)
            if (chunk) onChunk(chunk)
            if (done) break
          }
        } catch (error) { void reader.cancel().catch(() => {}); throw error }
        finally { reader.releaseLock?.() }
      } else {
        text = await withAbort(res.text(), ctrl.signal)
        throwIfAborted(ctrl.signal)
        if (onChunk && res.ok) {
          if (text.length > 1000000) throw new Error('流式响应超过长度上限')
          onChunk(text)
        }
      }
      throwIfAborted(ctrl.signal)
      const type = res.headers?.get?.('content-type')
      return { status: res.status, ok: res.ok, url: res.url, text, ...(type ? { headers: { 'content-type': type } } : {}) }
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop) }
  }

  _viaGm(url, { method, body, headers, timeout, signal, onChunk, redirect }) {
    throwIfAborted(signal)
    const data = body && typeof body !== 'string' && (typeof FormData === 'undefined' || !(body instanceof FormData)) ? JSON.stringify(body) : body
    return new Promise((resolve, reject) => {
      let settled = false, handle, offset = 0
      const finish = (fn, value) => { if (!settled) { settled = true; signal?.removeEventListener('abort', stop); fn(value) } }
      const stop = () => { finish(reject, abortError()); try { handle?.abort?.() } catch { /* ignore */ } }
      const fail = (why) => finish(reject, new Error(`GM 请求失败: ${url}（${why}。氢需 @connect 该域名，请确认已更新氢脚本并允许跨域）`))
      signal?.addEventListener('abort', stop, { once: true })
      const progress = (r) => {
        if (settled || !onChunk || r?.status < 200 || r?.status >= 300) return
        const text = String(r?.responseText || '')
        if (text.length < offset) return
        try {
          if (text.length > 1000000) throw new Error('流式响应超过长度上限')
          const end = /[\uD800-\uDBFF]$/.test(text) ? text.length - 1 : text.length
          const chunk = text.slice(offset, end)
          offset = end
          if (chunk) onChunk(chunk)
        } catch (error) { finish(reject, error); try { handle?.abort?.() } catch { /* ignore */ } }
      }
      try {
        handle = this.gmRequest({
          url, method, data, headers, timeout, anonymous: true, responseType: 'text',
          ...(redirect === 'error' ? { redirect } : {}),
          ...(redirect === 'error' ? {} : { onprogress: progress, onreadystatechange: progress }),
          onload: (r) => {
            if (settled) return
            if (!r || !r.status) return fail(r?.error || 'status 0，多半是域名未放行')
            if (redirect === 'error' && ((r.status >= 300 && r.status < 400) || (r.finalUrl && r.finalUrl !== url))) {
              return finish(reject, new Error('请求目标发生重定向'))
            }
            progress(r)
            const type = /^content-type:[ \t]*([^\r\n]+)/im.exec(r.responseHeaders || '')?.[1].trim()
            finish(resolve, { status: r.status, ok: r.status >= 200 && r.status < 300, url, text: r.responseText, ...(type ? { headers: { 'content-type': type } } : {}) })
          },
          onerror: (r) => fail(r?.error || r?.status || '网络失败或被油猴拦截'),
          ontimeout: () => finish(reject, new Error(`GM 请求超时: ${url}`)),
          onabort: () => finish(reject, abortError()),
        })
      } catch (error) { finish(reject, error) }
      if (signal?.aborted) stop()
    })
  }

  async doc(path, opts = {}) {
    const key = this._inflightKey(this._url(path), opts.signal)
    if (this._inflight.has(key)) return this._inflight.get(key)
    const p = (async () => {
      const res = await this.raw(path, opts)
      if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`)
      const d = new DOMParser().parseFromString(res.text, 'text/html')
      const t = readCsrf(d)
      if (t) this._csrf = t
      return d
    })()
    this._inflight.set(key, p)
    try { return await p } finally { this._inflight.delete(key) }
  }

  async json(path, opts = {}) {
    const res = await this.raw(path, { ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) } })
    try { return JSON.parse(res.text) } catch { throw new Error(`${path} 返回非 JSON（HTTP ${res.status}）`) }
  }

  async search(query, field = 'title', opts = {}) {
    const q = String(query || '').trim()
    if (!q || q.length > 120 || /[\u0000-\u001f\u007f]/.test(q)) throw new Error('关键词长度或字符不合法')
    if (!['title', 'body', 'reply'].includes(field)) throw new Error('搜索字段不合法')
    const res = await this.form(ROUTES.post.search, { q, field }, opts)
    if (!res?.ok) throw new Error(`HTTP ${Number(res?.status) || 0}`)
    let parsed
    try { parsed = JSON.parse(res.text || '{}') } catch { throw new Error('搜索接口返回异常') }
    if (!(parsed && (parsed.ok === true || parsed.ok === 1 || parsed.ok === '1'))) throw new Error(String(parsed?.message || parsed?.tip || '搜索接口返回异常'))
    let target
    try { target = new URL(parsed.redirect || '', this.origin) } catch { throw new Error('搜索接口返回了未知 redirect') }
    const targetPath = target.pathname + target.search
    if (target.origin !== this.origin || !/^\/(?:index\.php|search)(?:\?|$)/.test(targetPath)) throw new Error('搜索接口返回了站外或未知 redirect')
    return { url: targetPath, doc: await this.doc(targetPath, opts) }
  }

  async form(path, fields = {}, opts = {}) {
    const fd = fields instanceof FormData ? fields : new FormData()
    if (!(fields instanceof FormData)) {
      for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) fd.append(k, v)
    }
    if (!fd.has('_csrf')) {
      const token = this.csrf()
      if (!token) throw new Error('缺少 _csrf：当前页面未登录或未渲染表单')
      fd.append('_csrf', token)
    }
    return this.raw(path, { method: 'POST', body: fd, headers: { 'x-requested-with': 'XMLHttpRequest', ...(opts.headers || {}) }, ...opts })
  }
}

export class Actions {
  constructor(net) { this.net = net }

  async _write(path, fields) {
    const p = classifyWriteResponse(await this.net.form(path, fields), { actionPath: path })
    return { ok: p.outcome === 'success', outcome: p.outcome, status: p.status, ...(p.message ? { message: p.message } : {}), ...(p.redirect ? { redirect: p.redirect } : {}) }
  }

  async reply(topicId, body, extra = {}) {
    if (!body || !String(body).trim()) throw new Error('回复内容不能为空')
    return this._write(ROUTES.post.reply, { topic_id: topicId, body, ...extra })
  }

  async topic(forumId, title, body, extra = {}) {
    if (!title || !String(title).trim()) throw new Error('主题标题不能为空')
    if (!body || !String(body).trim()) throw new Error('主题内容不能为空')
    return this._write(ROUTES.post.topic, { forum_id: forumId, title, body, ...extra })
  }

  toggleFavorite(topicId) { return this._write(ROUTES.post.favorite, { topic_id: topicId }) }
  likeCoin({ type = 'reply', id, coin = 0 }) { return this._write(ROUTES.post.likeCoin, { like_coin_type: type, like_coin_id: id, ...(coin ? { coin } : {}) }) }
  async preview(body) { return (await this.net.form(ROUTES.post.preview, { body })).text }

  async search(q, field = 'title') {
    const res = await this.net.form(ROUTES.post.search, { q, field })
    let j = null
    try { j = JSON.parse(res.text || '') } catch { /* non-JSON */ }
    if (!(j?.ok && j.redirect)) throw new Error('搜索接口返回异常：' + String(res.text || '').slice(0, 80))
    return this.net.doc(j.redirect)
  }

  donateFeed(topicId, lastId = 0) { return this.net.json(`${ROUTES.donateFeed}?topic_id=${topicId}&last_id=${lastId}`) }
}
