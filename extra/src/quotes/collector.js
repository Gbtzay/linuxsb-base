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
  onIngest = null,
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
    armedMs = pollMs()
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
    if (disposed) return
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
    if (inflight) return inflight
    if (election && election.role === 'follower' && !force) return null

    const scope = scheduler ? scheduler.createScope(signal) : null
    const effSignal = scope ? scope.signal : signal

    const job = (async () => {
      const coverage = { expectedPages: 1, fetchedPages: 0, failedPages: 0, challengePages: 0 }
      try {
        throwIfAborted(effSignal)
        const cfg = readCfg()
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

        const ts = now()
        const keepDays = Number(cfg.keepDays) > 0 ? Number(cfg.keepDays) : 90
        const ingested = store.ingestListings(listings, ts, coverage, { keepDays })

        lastErr = null
        lastAt = ts
        toasted = false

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
        if (isAbortError(e) || disposed) return null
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
        inflight = null
        if (!disposed && started && isLeader()) scheduleNext()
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

    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', onVisChange)
      cleanups.push(() => doc.removeEventListener('visibilitychange', onVisChange))
    }

    if (api?.tabs?.on) {
      try {
        const off = api.tabs.on('watch', () => maybeReschedule())
        if (typeof off === 'function') cleanups.push(off)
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
          if (isLeader()) scheduleNext()
        })
        if (typeof offCfg === 'function') cleanups.push(offCfg)
      } catch { /* optional */ }
    }

    if (enableElection && typeof api?.election === 'function') {
      election = api.election({
        onPromote: () => { if (!disposed) void cycle(false) },
        onDemote: () => clearPollTimer(),
        jitter: 800,
      })
    } else if (enableAutoStart) {
      scheduleNext()
    }

    if (isMarketPage(win)) scheduleForceSnap()
  }

  function stop() {
    started = false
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
    lastErr: () => lastErr,
    lastAt: () => lastAt,
    resetError: () => { lastErr = null; toasted = false },
  }
}
