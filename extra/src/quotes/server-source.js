/** Opt-in, anonymous, fixed-endpoint public market snapshot transport. */
import { createAbortError, throwIfAborted } from '../core/scheduler.js'

export const SERVER_MARKET_URL = 'https://linuxsb-wiki.ccwu.cc/api/v1/market/snapshot'
export const SERVER_POLL_MS = 300_000
export const SERVER_STALE_MS = 10 * 60_000
export const SERVER_CACHE_KEY = 'quotes-server-snapshot:v1'
const MAX_ROWS = 20_000, MAX_BODY = 8 * 1024 * 1024
const UINT32_MAX = 0xffffffff
// Only objects produced and deeply frozen by this module are trusted by identity.
const trustedSnapshots = new WeakSet(), trustedCaches = new WeakSet()
const RARITIES = new Set(['N', 'R', 'SR', 'SSR', 'UR'])
const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max
const validText = (v, max) => typeof v === 'string' && v === v.trim() && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v)
const invalid = () => new Error('服务器行情快照无效或不完整')
export const marketSource = (cfg) => cfg?.marketSource === 'server' ? 'server' : 'local'
export const serverStale = (fetchedAt, at = Date.now()) => !Number.isFinite(fetchedAt) || at - fetchedAt > SERVER_STALE_MS

export function validateServerSnapshot(payload, at = Date.now()) {
  if (payload && trustedSnapshots.has(payload) && int(payload.fetchedAt, 1, at + 300_000)) return payload
  const p = payload, c = p?.coverage, list = p?.listings
  if (!p || p.schemaVersion !== 1 || p.priceBasis !== 'asking_price' || !validText(p.snapshotId, 100)
    || !int(p.fetchedAt, 1, at + 300_000) || !c || c.complete !== true
    || !int(c.expectedPages, 1, MAX_ROWS) || c.expectedPages !== c.fetchedPages || c.failedPages !== 0 || c.challengePages !== 0
    || !Array.isArray(list) || list.length > MAX_ROWS || c.observedListings !== list.length || c.declaredTotal !== list.length) throw invalid()
  const ids = new Set(), listings = []
  let totalQty = 0
  for (const row of list) {
    if (!row || typeof row.id !== 'string' || !/^\d{1,32}$/.test(row.id) || ids.has(row.id)
      || !validText(row.name, 120) || !RARITIES.has(row.rarity)
      || !Number.isFinite(row.price) || row.price <= 0 || row.price > Number.MAX_SAFE_INTEGER
      || !int(row.qty, 1, UINT32_MAX) || (row.serial !== undefined && (row.rarity !== 'UR' || !validText(row.serial, 64)))) throw invalid()
    totalQty += row.qty
    if (totalQty > UINT32_MAX) throw invalid()
    ids.add(row.id)
    listings.push(Object.freeze({ id: row.id, name: row.name, rarity: row.rarity, price: row.price, qty: row.qty, ...(row.serial === undefined ? {} : { serial: row.serial }) }))
  }
  const snapshot = Object.freeze({ schemaVersion: 1, snapshotId: p.snapshotId, fetchedAt: p.fetchedAt, priceBasis: p.priceBasis,
    coverage: Object.freeze({ expectedPages: c.expectedPages, fetchedPages: c.fetchedPages, failedPages: 0, challengePages: 0, declaredTotal: list.length, observedListings: list.length, complete: true }), listings: Object.freeze(listings) })
  trustedSnapshots.add(snapshot)
  return snapshot
}

function validEtag(etag) { return typeof etag === 'string' && /^(?:W\/)?"[\x21\x23-\x7e]{0,256}"$/.test(etag) ? etag : null }
function makeCache(snapshot, etag) {
  const cache = Object.freeze({ snapshot, etag: validEtag(etag) })
  trustedCaches.add(cache)
  return cache
}
export function sameServerSnapshot(a, b) {
  if (a === b) return true
  if (!a || !b || a.snapshotId !== b.snapshotId || a.fetchedAt !== b.fetchedAt || a.coverage.expectedPages !== b.coverage.expectedPages || a.listings.length !== b.listings.length) return false
  const l = a.listings, r = b.listings
  for (let i = 0; i < l.length; i++) {
    const x = l[i], y = r[i]
    if (x.id !== y.id || x.name !== y.name || x.rarity !== y.rarity || x.price !== y.price || x.qty !== y.qty || x.serial !== y.serial) return false
  }
  return true
}
export function parseRetryAfter(value, at = Date.now()) {
  if (typeof value !== 'string') return 0
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - at
  return Number.isFinite(ms) ? Math.max(0, ms) : 0
}

async function boundedJson(res, signal) {
  const len = Number(res.headers?.get('Content-Length') || 0)
  if (len > MAX_BODY) throw invalid()
  const reader = res.body?.getReader?.()
  if (!reader) {
    const text = await res.text()
    if (text.length > MAX_BODY) throw invalid()
    return JSON.parse(text)
  }
  const decoder = new TextDecoder(), chunks = []
  let size = 0
  try {
    for (;;) {
      throwIfAborted(signal)
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY) throw invalid()
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return JSON.parse(chunks.join(''))
  } finally { try { await reader.cancel() } catch { /* no effect */ } }
}

/** A single conditional fetch; no credentials, referrer, CSRF, redirects, or site fallback. */
export async function requestServerSnapshot({ cached = null, signal = null, now = () => Date.now(), fetcher = globalThis.fetch?.bind(globalThis), timeoutMs = 12_000 } = {}) {
  throwIfAborted(signal)
  if (typeof fetcher !== 'function') throw new Error('服务器行情网络不可用')
  const ctrl = new AbortController(), relay = () => ctrl.abort()
  signal?.addEventListener('abort', relay, { once: true })
  let timedOut = false
  const timeoutAbort = new Promise((_, reject) => ctrl.signal.addEventListener('abort', () => reject(createAbortError()), { once: true }))
  const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, timeoutMs)
  cached = validateServerCache(cached, now())
  const headers = { Accept: 'application/json' }
  const etag = cached?.etag
  if (etag) headers['If-None-Match'] = etag
  try {
    const res = await Promise.race([timeoutAbort, fetcher(SERVER_MARKET_URL, { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', referrer: '', redirect: 'error', cache: 'no-store', headers, signal: ctrl.signal })])
    throwIfAborted(ctrl.signal)
    if (res.url && res.url !== SERVER_MARKET_URL) throw invalid()
    if (res.status === 304 && cached?.snapshot && etag) return { unchanged: true, cache: cached }
    if (res.status !== 200) {
      const err = new Error(res.status === 503 ? '服务器行情尚未就绪 (503)' : `服务器行情 HTTP ${res.status}`)
      err.retryAfterMs = res.status === 429 ? parseRetryAfter(res.headers?.get('Retry-After'), now()) : 0
      throw err
    }
    if (!/^application\/json\b/i.test(res.headers?.get('Content-Type') || '')) throw invalid()
    const snapshot = validateServerSnapshot(await Promise.race([timeoutAbort, boundedJson(res, ctrl.signal)]), now())
    throwIfAborted(ctrl.signal)
    const previous = cached?.snapshot
    if (previous && (snapshot.fetchedAt < previous.fetchedAt || (snapshot.fetchedAt === previous.fetchedAt && snapshot.snapshotId !== previous.snapshotId))) throw invalid()
    if (previous && snapshot.snapshotId === previous.snapshotId && snapshot.fetchedAt !== previous.fetchedAt) throw invalid()
    const nextEtag = validEtag(res.headers?.get('ETag'))
    if (previous && snapshot.snapshotId === previous.snapshotId) {
      if (!sameServerSnapshot(previous, snapshot)) throw invalid()
      return { unchanged: true, cache: nextEtag === cached.etag ? cached : makeCache(previous, nextEtag) }
    }
    return { unchanged: false, cache: makeCache(snapshot, nextEtag) }
  } catch (error) {
    if (signal?.aborted) throw createAbortError()
    if (timedOut) throw new Error('服务器行情读取超时')
    throw error
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', relay) }
}

export function validateServerCache(cache, at = Date.now()) {
  if (!cache?.snapshot) return null
  if (trustedCaches.has(cache) && int(cache.snapshot.fetchedAt, 1, at + 300_000)) return cache
  try { return makeCache(validateServerSnapshot(cache.snapshot, at), cache.etag) } catch { return null }
}

export function serverHistoryQuery(title, rarity, rangeDays = 7, barMin = 5, selectedInterval = null) {
  if (!validText(title, 120) || !RARITIES.has(rarity)) return null
  const interval = ['5m','15m','1h','4h','1d'].includes(selectedInterval) ? selectedInterval : rangeDays === 0 ? (barMin <= 5 ? '5m' : barMin <= 30 ? '15m' : '1h') : rangeDays <= 7 ? '4h' : '1d'
  const intervalMs = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 }[interval]
  const limit = Math.min(500, Math.ceil((rangeDays || 1) * 86400000 / intervalMs))
  return { title, rarity, interval, intervalMs, limit }
}

export async function requestServerHistory(query, { signal, fetcher = globalThis.fetch?.bind(globalThis), now = () => Date.now() } = {}) {
  throwIfAborted(signal)
  if (!query || typeof fetcher !== 'function') throw invalid()
  const url = new URL('https://linuxsb-wiki.ccwu.cc/api/v1/market/history')
  const { title, rarity, interval, intervalMs, limit } = query
  if (!validText(title, 120) || !RARITIES.has(rarity) || ({ '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 })[interval] !== intervalMs || !int(limit, 1, 500)) throw invalid()
  url.search = new URLSearchParams({ title, rarity, interval, limit: String(limit) }).toString()
  const ctrl = new AbortController(), relay = () => ctrl.abort()
  signal?.addEventListener('abort', relay, { once: true })
  const aborted = new Promise((_, reject) => ctrl.signal.addEventListener('abort', () => reject(createAbortError()), { once: true }))
  const timer = setTimeout(relay, 12000)
  try {
    const res = await Promise.race([aborted, fetcher(url.href, { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', referrer: '', redirect: 'error', cache: 'no-store', headers: {Accept: 'application/json'}, signal: ctrl.signal })])
    if (res.url && res.url !== url.href) throw invalid()
    if (res.status === 404) return null
    if (res.status !== 200) {
      const err = new Error('History HTTP ' + res.status)
      err.retryAfterMs = res.status === 429 ? parseRetryAfter(res.headers?.get('Retry-After'), now()) : 0
      throw err
    }
    if (!/^application\/json\b/i.test(res.headers?.get('Content-Type') || '')) throw invalid()
    const p = await Promise.race([aborted, boundedJson(res, ctrl.signal)])
    throwIfAborted(ctrl.signal)
    if (p?.schemaVersion !== 1 || p.title !== title || p.rarity !== rarity || p.interval !== interval || p.intervalMs !== intervalMs ||
      p.priceBasis !== 'asking_floor_price' || !int(p.fetchedAt, 1, now() + 300000) || !Array.isArray(p.candles) || p.candles.length > limit) throw invalid()
    let prev = -1
    const candles = p.candles.map(b => {
      if (!b || !int(b.ts, 0, p.fetchedAt) || b.ts <= prev || b.ts % intervalMs !== 0 ||
        ![b.open,b.high,b.low,b.close].every(v => Number.isFinite(v) && v > 0 && v <= Number.MAX_SAFE_INTEGER) ||
        b.low > Math.min(b.open,b.close) || b.high < Math.max(b.open,b.close)) throw invalid()
      prev = b.ts
      if (b.totalQty !== undefined && !int(b.totalQty, 0, UINT32_MAX)) throw invalid()
      return { ts: b.ts, open: b.open, high: b.high, low: b.low, close: b.close, totalQty: b.totalQty ?? null }
    }).filter(b => b.ts >= p.fetchedAt - intervalMs * limit)
    return { candles, intervalMs, fetchedAt: p.fetchedAt }
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', relay) }
}

// Missing time buckets remain NaN, never fabricated prices.
export function historyLineSeries(entries) {
  const valid = entries.filter(e => e.data?.candles.length)
  if (!valid.length) return []
  const step = valid[0].data.intervalMs
  const end = Math.max(...valid.map(e => e.data.candles.at(-1).ts))
  const start = Math.max(end - step * 499, Math.min(...valid.map(e => e.data.candles[0].ts)))
  const ts = Float64Array.from({ length: Math.round((end - start) / step) + 1 }, (_, i) => start + i * step)
  return valid.map(e => {
    const values = new Float64Array(ts.length); values.fill(NaN)
    for (const b of e.data.candles) { const i = (b.ts - start) / step; if (i >= 0 && i < values.length) values[i] = b.close }
    return { ...e.series, ts, values, length: values.length }
  })
}
