/**
 * Paginated /gacha_market collector, leader-election poll coordinator,
 * and cross-tab watch-boost heartbeat controller.
 *
 * Key optimizations over legacy `title-quotes.user.js`:
 * - Fetches raw HTML via `api.net.raw` and parses via single-pass string scanner (zero `DOMParser`).
 * - Falls back cleanly to `api.net.doc` + single-pass DOM walker if `raw` is unavailable.
 * - Bounded-concurrency pagination (`mapConcurrent`) with single-flight `inflight` deduplication.
 * - Full leader-election + cross-tab watch-boost (`WATCH_MS = 10s`, `WATCH_TTL_MS = 15s`, `WATCH_BEAT_MS = 5s`)
 *   with visibility pause, tabId-scoped cleanup, and zero timer/listener leakage on `dispose()`.
 */

import {
  EVENTS,
  QUOTES_CONSTANTS,
  SITE_URLS,
  STORAGE_KEYS,
} from '../contracts.js'
import {
  isAbortError,
  mapConcurrent,
  throwIfAborted,
} from '../core/scheduler.js'
import {
  mergeListings,
  parseCards,
  parseMarketPage,
} from './parser.js'
import { marketSource, requestServerSnapshot, SERVER_POLL_MS } from './server-source.js'

const {
  FORCE_DEBOUNCE_MS,
  WATCH_MS,
  WATCH_TTL_MS,
  WATCH_BEAT_MS,
  MAX_PAGES,
} = QUOTES_CONSTANTS

export function isMarketPage(win = typeof globalThis.window !== 'undefined' ? globalThis.window : null) {
  try {
    const pathname = win?.location?.pathname || ''
    return pathname.replace(/\/+$/, '') === SITE_URLS.GACHA_MARKET
  } catch {
    return false
  }
}

export function isPageVisible(doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null) {
  if (!doc) return true
  return doc.visibilityState === 'visible' && !doc.hidden
}

export function createMarketCollector({
  runtime = null,
  store,
  getStore = () => store,
  server = null,
  onSourceChange = null,
  onIngest = null,
  onMarketAccepted = null,
  onError = null,
  now = () => Date.now(),
  tabId = Math.random().toString(36).slice(2, 10),
  getConfig = null,
  enableElection = true,
  enableAutoStart = false,
} = {}) {
  const api = runtime?.api || null
  const storage = runtime?.storage || null
  const scheduler = runtime?.scheduler || null
  const win = runtime?.win || (typeof globalThis.window !== 'undefined' ? globalThis.window : null)
  const doc = runtime?.doc || (typeof globalThis.document !== 'undefined' ? globalThis.document : null)

  let inflight = null
  let lastErr = null
  let lastAt = null
  let toasted = false
  let armedMs = null
  let pollTimer = null
  let forceTimer = null
  let beatTimer = null
  let watchActive = false
  let election = null
  let started = false
  let disposed = false
  const cleanups = []
  let source = marketSource(readCfg())
  let jobController = null
  let remoteNextAt = 0
  let remoteFailures = 0
  let offRemoteCache = null

  function syncRemoteListener() {
    if (!started || disposed || source !== 'server') { offRemoteCache?.(); offRemoteCache = null; return }
    if (offRemoteCache || !api?.tabs?.on) return
    try {
      offRemoteCache = api.tabs.on('server-market-cache', onRemoteCache) || null
    } catch { /* optional */ }
  }

  function onRemoteCache(payload) {
    syncSource()
    if (source !== 'server' || disposed) return
    lastErr = payload?.ok === false ? (server?.getError?.() || '服务器行情本轮采集失败') : null
    if (server?.adoptShared?.(true)) return
    const active = getStore('server')
    if (payload?.ok === false) runtime?.emit?.(EVENTS.QUOTES_ERROR, { error: lastErr, at: now() })
    else runtime?.emit?.(EVENTS.QUOTES_UPDATED, { market: active.marketData, fetchedAt: active.marketData?.fetchedAt || null, appended: false, source: 'server' })
  }

  function syncSource() {
    const next = marketSource(readCfg())
    if (next === source) return false
    source = next
    jobController?.abort()
    inflight = null
    lastAt = null
    lastErr = null
    toasted = false
    clearForceTimer()
    if (source === 'server') server?.adoptShared?.(false)
    syncRemoteListener()
    onSourceChange?.(source)
    return true
  }

  function readCfg() {
    if (typeof getConfig === 'function') return getConfig() || {}
    if (typeof runtime?.config === 'function') return runtime.config() || {}
    return { intervalSec: 30, keepDays: 90, concurrency: 4 }
  }

  function readWatchBeat() {
    if (storage) return storage.get(STORAGE_KEYS.QUOTES_WATCH_BEAT, null)
    if (api?.store?.get) return api.store.get(STORAGE_KEYS.QUOTES_WATCH_BEAT, null)
    return null
  }

  function writeWatchBeatValue(beat) {
    if (storage) storage.set(STORAGE_KEYS.QUOTES_WATCH_BEAT, beat, { immediate: true })
    else if (api?.store?.set) api.store.set(STORAGE_KEYS.QUOTES_WATCH_BEAT, beat)
  }

  function watching() {
    const beat = readWatchBeat()
    const t = Number(beat && beat.t)
    return Number.isFinite(t) && t > 0 && now() - t < WATCH_TTL_MS
  }

  function configMs() {
    const cfg = readCfg()
    const n = Number(cfg.intervalSec)
    return Math.max(250, (Number.isFinite(n) && n > 0 ? n : 30) * 1000)
  }

  function pollMs() {
    if (marketSource(readCfg()) === 'server') return Math.max(SERVER_POLL_MS, remoteNextAt - now())
    const ms = configMs()
    return watching() ? Math.min(WATCH_MS, ms) : ms
  }

  function clearPollTimer() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
    armedMs = null
  }

  function clearForceTimer() {
    if (forceTimer !== null) {
      clearTimeout(forceTimer)
      forceTimer = null
    }
  }

  function stopBeatTimer() {
    if (beatTimer !== null) {
      clearInterval(beatTimer)
      beatTimer = null
    }
  }

  function isLeader() {
    if (!election) return true
    return election.isLeader
  }

  function scheduleNext() {
    if (disposed) return
    clearPollTimer()
    armedMs = Math.min(0x7fffffff, pollMs())
    pollTimer = setTimeout(() => {
      pollTimer = null
      if (!disposed) void cycle(false)
    }, armedMs)
    pollTimer?.unref?.()
  }

  function maybeReschedule() {
    if (disposed) return
    if (isLeader() && pollMs() !== armedMs && (started || pollTimer !== null)) {
      scheduleNext()
    }
  }

  function scheduleForceSnap() {
    if (disposed || marketSource(readCfg()) === 'server') return
    clearForceTimer()
    forceTimer = setTimeout(() => {
      forceTimer = null
      if (!disposed) void cycle(true)
    }, FORCE_DEBOUNCE_MS)
    forceTimer?.unref?.()
  }

  function writeWatchBeat() {
    if (disposed || !watchActive) return false
    if (!isPageVisible(doc)) return false
    const beat = { t: now(), id: tabId }
    writeWatchBeatValue(beat)
    try { api?.tabs?.post?.('watch', beat) } catch { /* optional */ }
    runtime?.emit?.(EVENTS.QUOTES_WATCH, beat)
    maybeReschedule()
    return true
  }

  function startBeatTimer() {
    stopBeatTimer()
    writeWatchBeat()
    beatTimer = setInterval(writeWatchBeat, WATCH_BEAT_MS)
    beatTimer?.unref?.()
  }

  function setWatching(active) {
    const next = !!active
    watchActive = next
    if (next) {
      if (isPageVisible(doc)) startBeatTimer()
      maybeReschedule()
    } else {
      stopBeatTimer()
      const beat = readWatchBeat()
      if (beat && beat.id === tabId) {
        const off = { t: 0, id: tabId }
        writeWatchBeatValue(off)
        try { api?.tabs?.post?.('watch', off) } catch { /* optional */ }
        runtime?.emit?.(EVENTS.QUOTES_WATCH, off)
      }
      maybeReschedule()
    }
  }

  async function fetchAndParsePage(path, coverage, signal) {
    throwIfAborted(signal)
    if (!api?.net) throw new Error('网络层不可用')
    try {
      let parsed
      if (typeof api.net.raw === 'function') {
        const res = await api.net.raw(path, { method: 'GET', signal })
        throwIfAborted(signal)
        if (!res || !res.ok) throw new Error(`${path} → HTTP ${res?.status ?? 0}`)
        parsed = parseMarketPage(String(res.text || ''))
      } else if (typeof api.net.doc === 'function') {
        const d = await api.net.doc(path, { signal })
        throwIfAborted(signal)
        parsed = parseMarketPage(d)
      } else {
        throw new Error('网络层不支持页面读取')
      }
      if (parsed.isChallenge) {
        coverage.challengePages += 1
        throw new Error('挑战页未完成')
      }
      coverage.fetchedPages += 1
      return parsed
    } catch (error) {
      if (isAbortError(error)) throw error
      if (!/挑战页未完成/.test(String(error?.message || error))) {
        coverage.failedPages += 1
      }
      throw error
    }
  }

  async function cycle(force = false, { signal = null } = {}) {
    if (disposed) return null
    syncSource()
    const mode = source
    if (inflight) return inflight
    if (election && (mode === 'server' ? !election.isLeader : election.role === 'follower' && !force)) {
      if (mode === 'server') server?.adoptShared?.(true)
      const current = getStore(mode)
      return mode === 'server' && current.marketData ? { n: current.orderBook.count, market: current.marketData, orderBook: current.orderBook } : null
    }
    const controller = new AbortController()
    jobController = controller
    const relayAbort = () => controller.abort()
    signal?.addEventListener('abort', relayAbort, { once: true })
    if (signal?.aborted) controller.abort()
    const scope = scheduler ? scheduler.createScope(controller.signal) : null
    const effSignal = scope ? scope.signal : controller.signal
    const stillCurrent = () => !disposed && !effSignal.aborted && marketSource(readCfg()) === mode && jobController === controller && (mode !== 'server' || !election || election.isLeader)
    const activeStore = getStore(mode)

    const job = (async () => {
      await Promise.resolve()
      const coverage = { expectedPages: 1, fetchedPages: 0, failedPages: 0, challengePages: 0 }
      try {
        throwIfAborted(effSignal)
        const cfg = readCfg()
        if (mode === 'server') {
          if (!server) throw new Error('服务器行情未配置')
          server.adoptShared?.(false)
          remoteNextAt = Math.max(remoteNextAt, server.getNextAt?.() || 0)
          if (now() < remoteNextAt) {
            const active = getStore(mode)
            const cached = active.marketData
            return cached ? { n: active.orderBook.count, market: cached, orderBook: active.orderBook } : null
          }
          remoteNextAt = now() + SERVER_POLL_MS
          server.reserve?.(remoteNextAt)
          const result = await requestServerSnapshot({ cached: server.cache(), signal: effSignal, now, fetcher: server.fetcher })
          if (!stillCurrent()) return null
          server.adoptShared?.(false)
          remoteFailures = 0
          remoteNextAt = now() + SERVER_POLL_MS
          server.setState?.({ nextAt: remoteNextAt, lastError: null, failedAt: null })
          const ingested = server.accept(result.cache, true)
          const active = getStore(mode)
          const ts = ingested?.market?.fetchedAt ?? active.marketData?.fetchedAt
          lastErr = null; lastAt = ts; toasted = false
          if (ingested && isLeader()) { try { onMarketAccepted?.(ingested.market, mode) } catch { /* isolated */ } }
          try { api?.tabs?.post?.('server-market-cache', { snapshotId: result.cache.snapshot.snapshotId, ok: true }) } catch { /* optional */ }
          runtime?.emit?.(EVENTS.QUOTES_UPDATED, { fetchedAt: ts, appended: ingested?.appended === true, listingCount: active.orderBook.count, market: active.marketData, source: 'server' })
          return { n: active.orderBook.count, market: active.marketData, orderBook: active.orderBook }
        }
        const concurrency = Math.max(1, Math.min(8, Number(cfg.concurrency) || 4))

        const first = await fetchAndParsePage(`${SITE_URLS.GACHA_MARKET}?p=1`, coverage, effSignal)
        const pages = Math.min(MAX_PAGES, Math.max(1, first.pageCount || 1))
        coverage.expectedPages = pages

        const lists = [first.listings]
        if (pages > 1) {
          const restPages = new Array(pages - 1)
          for (let p = 2; p <= pages; p++) restPages[p - 2] = p
          const restParsed = await mapConcurrent(
            restPages,
            (p, _idx, sig) => fetchAndParsePage(`${SITE_URLS.GACHA_MARKET}?p=${p}`, coverage, sig),
            { concurrency, signal: effSignal },
          )
          for (let i = 0; i < restParsed.length; i++) {
            lists.push(restParsed[i].listings)
          }
        }

        if (isMarketPage(win) && doc) {
          lists.push(parseCards(doc))
        }

        const listings = mergeListings(lists)
        if (!listings.length) throw new Error('市场页面格式无法识别')

        if (!stillCurrent()) return null
        const ts = now()
        const keepDays = Number(cfg.keepDays) > 0 ? Number(cfg.keepDays) : 90
        const ingested = activeStore.ingestListings(listings, ts, coverage, { keepDays })

        lastErr = null
        lastAt = ts
        toasted = false

        if (isLeader()) { try { onMarketAccepted?.(ingested.market, mode) } catch { /* isolated */ } }
        if (typeof onIngest === 'function') {
          try { onIngest(ingested) } catch { /* isolated */ }
        }
        runtime?.emit?.(EVENTS.QUOTES_UPDATED, {
          fetchedAt: ts,
          appended: ingested.appended,
          listingCount: listings.length,
          market: ingested.market,
        })
        return { n: listings.length, market: ingested.market, orderBook: ingested.orderBook }
      } catch (e) {
        if (isAbortError(e) || !stillCurrent()) return null
        if (mode === 'server') {
          remoteFailures += 1
          remoteNextAt = now() + Math.max(Number(e?.retryAfterMs) || 0, Math.min(15 * 60_000, SERVER_POLL_MS * 2 ** Math.min(remoteFailures - 1, 5)))
          server?.setState?.({ nextAt: remoteNextAt, lastError: String(e?.message || '服务器行情读取失败').slice(0, 200), failedAt: now() })
          try { api?.tabs?.post?.('server-market-cache', { ok: false }) } catch { /* optional */ }
        }
        lastErr = String((e && e.message) || e)
        try { api?.log?.('采集失败', lastErr) } catch { /* ignore */ }
        if (!toasted) {
          toasted = true
          try { api?.ui?.toast?.('称号行情本轮采集失败', { type: 'error' }) } catch { /* ignore */ }
        }
        if (typeof onError === 'function') {
          try { onError(lastErr, e) } catch { /* isolated */ }
        }
        runtime?.emit?.(EVENTS.QUOTES_ERROR, { error: lastErr, at: now() })
        return undefined
      } finally {
        scope?.release?.()
        signal?.removeEventListener('abort', relayAbort)
        if (jobController === controller) {
          jobController = null
          inflight = null
          if (!disposed && started && isLeader()) scheduleNext()
        }
      }
    })()

    inflight = job
    return job
  }

  async function refreshMarket(opts = {}) {
    const result = await cycle(true, opts)
    const market = result?.market || null
    if (!result || !market?.coverage?.complete) {
      throw new Error(lastErr || '行情数据不足')
    }
    return market
  }

  const onVisChange = () => {
    if (disposed || !watchActive) return
    if (isPageVisible(doc)) startBeatTimer()
    else stopBeatTimer()
  }

  function start() {
    if (disposed || started) return
    started = true
    syncRemoteListener()

    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', onVisChange)
      cleanups.push(() => doc.removeEventListener('visibilitychange', onVisChange))
    }

    if (api?.tabs?.on) {
      try {
        const off = api.tabs.on('watch', () => maybeReschedule())
        if (typeof off === 'function') cleanups.push(off)
        const offSource = api.tabs.on('market-source', () => {
          if (syncSource() && isLeader()) void cycle(false)
        })
        if (typeof offSource === 'function') cleanups.push(offSource)
      } catch { /* optional */ }
    }

    if (api?.on) {
      try {
        const offRoute = api.on('route:changed', () => {
          if (isMarketPage(win)) scheduleForceSnap()
        })
        if (typeof offRoute === 'function') cleanups.push(offRoute)
      } catch { /* optional */ }
      try {
        const offCfg = api.on(`config:changed:${runtime?.pluginId || 'points-title-workbench-extra'}`, () => {
          if (syncSource()) {
            try { api?.tabs?.post?.('market-source', { source }) } catch { /* optional */ }
            if (isLeader()) void cycle(false)
          } else if (isLeader()) scheduleNext()
        })
        if (typeof offCfg === 'function') cleanups.push(offCfg)
      } catch { /* optional */ }
    }

    if (enableElection && typeof api?.election === 'function') {
      election = api.election({
        onPromote: () => { if (!disposed) void cycle(false) },
        onDemote: () => { clearPollTimer(); if (source === 'server') jobController?.abort() },
        jitter: 800,
      })
    } else if (enableAutoStart) {
      scheduleNext()
    }

    if (isMarketPage(win)) scheduleForceSnap()
  }

  function stop() {
    started = false
    syncRemoteListener()
    jobController?.abort()
    clearPollTimer()
    clearForceTimer()
    stopBeatTimer()
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i]() } catch { /* ignore */ }
    }
    cleanups.length = 0
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (watchActive) setWatching(false)
    stop()
    if (election && typeof election.stop === 'function') {
      try { election.stop() } catch { /* ignore */ }
    }
    election = null
    inflight = null
  }

  return {
    start,
    stop,
    syncSource,
    source: () => marketSource(readCfg()),
    dispose,
    cycle,
    refreshMarket,
    scheduleNext,
    scheduleForceSnap,
    maybeReschedule,
    setWatching,
    watching,
    writeWatchBeat,
    readWatchBeat,
    writeWatchBeatValue,
    configMs,
    pollMs,
    tabId: () => tabId,
    armed: () => pollTimer !== null,
    isLeader,
    electionState: () => election?.state?.() || null,
    lastErr: () => marketSource(readCfg()) === 'server' && server?.getError ? server.getError() : lastErr,
    lastAt: () => lastAt,
    resetError: () => { lastErr = null; toasted = false },
  }
}
