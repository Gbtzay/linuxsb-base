/**
 * Public entry point for the 100x Market Quotes, Candles & Float Engine (`extra/src/quotes/`).
 *
 * Exports:
 * 1. `createQuotesEngine(runtime, opts)` — unified stateful engine with columnar TypedArray
 *    time-series, incremental OHLCV candles, pre-sorted CSR order book, float metrics,
 *    market board query/sort/filter, collector/watch heartbeat, preferences, and legacy RPCs.
 * 2. All pure computational primitives from `parser.js`, `timeseries.js`, `candles.js`,
 *    `indicators.js`, and `collector.js` for direct use in benchmarks, tests, planner, and UI.
 */

import {
  EVENTS,
  QUOTES_CONSTANTS,
  RPC,
  STORAGE_KEYS,
  createTitleInterner,
} from '../contracts.js'
import {
  IncrementalCandleBuilder,
  appendCandleTick,
  candleBufferToBars,
  foldCandles,
  foldIndexCandles,
  foldIndexCandlesColumnar,
  foldTitleCandlesColumnar,
  indexPoints,
  periodMs,
  rangeCutoff,
  snapshotIndex,
} from './candles.js'
import {
  createMarketCollector,
  isMarketPage,
  isPageVisible,
} from './collector.js'
import { WATCH_KEY, WATCH_STATE_KEY, normalizeWatches, evaluateWatchAlerts } from './watches.js'
import { marketSource, SERVER_CACHE_KEY, serverStale, validateServerCache, sameServerSnapshot } from './server-source.js'
import { createRemoteQuoteStore, compactRemoteTitles, REMOTE_HISTORY_DAYS, REMOTE_HISTORY_ROWS, REMOTE_HISTORY_SNAPSHOTS } from './remote-history.js'
import {
  ROLES,
  TITLE_LINES,
  boardPair,
  boardPairIndices,
  bollinger,
  compareZh,
  computeBollingerF64,
  computeCandleOverlaysInPlace,
  computeFloatMetrics,
  computeSmaF64,
  computeSpreadMetrics,
  computeVolatilityF64,
  computeVwap,
  fmtBarTip,
  fmtPct,
  fmtPrice,
  fmtTime,
  mean,
  movers,
  moversColumnar,
  niceTicks,
  overlays,
  pickAnchors,
  pickAnchorsFromSnapshot,
  sma,
  stdevPop,
  timeWindow,
  updateTailOverlays,
} from './indicators.js'
import {
  buildOrderBook,
  foldTitles,
  isChallengePage,
  median,
  medianSortedF64,
  mergeListings,
  parseCards,
  parseMarketPage,
  parsePageCount,
} from './parser.js'
import {
  BOOK_STALE_MS,
  QuoteTimeSeries,
  bookFromListings,
  createQuoteTimeSeries,
  diffBook,
  estimateFlow,
  flowTraded,
  normalizeCoverage,
  sumFlow,
} from './timeseries.js'

const {
  VALID_BAR_MINS,
  DEFAULT_BAR_MIN,
  DEFAULT_CHART_H,
  MIN_CHART_H,
  MAX_CHART_H,
} = QUOTES_CONSTANTS

function clampBarMin(val) {
  const n = Number(val)
  return VALID_BAR_MINS.includes(n) ? n : DEFAULT_BAR_MIN
}

function clampChartH(val) {
  const n = Number(val)
  return Math.min(MAX_CHART_H, Math.max(MIN_CHART_H, Number.isFinite(n) && n > 0 ? Math.round(n) : DEFAULT_CHART_H))
}

function clampRangeDays(val) {
  const n = Number(val)
  return n === 0 || n === 7 || n === 30 || n === 90 ? n : 7
}

/**
 * Create the complete, stateful 100x Market Quotes, Candles & Float Engine.
 */
export function createQuotesEngine(runtime = null, options = {}) {
  const storage = runtime?.storage || null
  const interner = options.interner || runtime?.interner || createTitleInterner(128)
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now()

  // Hydrate columnar series + legacy migrations cleanly
  let initialSeriesBuffer = null
  if (storage && typeof storage.loadQuotesSeries === 'function') {
    const loaded = storage.loadQuotesSeries(interner)
    initialSeriesBuffer = loaded.seriesBuffer
  }

  const localStore = createQuoteTimeSeries({
    interner,
    seriesBuffer: initialSeriesBuffer,
    maxSnaps: options.maxSnaps || 0,
  })

  // Hydrate book & market snapshot (extra storage first, then non-destructive legacy fallback)
  const legacyMig = typeof runtime?.legacyMigration === 'function' ? runtime.legacyMigration().quotes : null
  const savedBook = storage?.get(STORAGE_KEYS.QUOTES_BOOK, null) || legacyMig?.book || null
  if (savedBook && savedBook.rows && Number.isFinite(Number(savedBook.t))) {
    localStore.prevBook = savedBook
  }

  const savedMarket = storage?.get(STORAGE_KEYS.QUOTES_MARKET, null) || legacyMig?.market || null
  if (savedMarket && Array.isArray(savedMarket.listings)) {
    localStore.marketData = savedMarket
    localStore.orderBook = buildOrderBook(savedMarket.listings, interner, Number(savedMarket.fetchedAt) || 0)
    // Populate VWAP from persisted order book if available
    const ob = localStore.orderBook
    localStore._ensureTitleCapacity(Math.max(16, interner.size))
    for (let tid = 0; tid < ob.titleCount; tid++) {
      const s = ob.titleOffsets[tid]
      const e = ob.titleOffsets[tid + 1]
      if (s < e) {
        localStore.latestVwap[tid] = computeVwap(ob.price, ob.qty, s, e)
      }
    }
  }

  // The server store has separate observations and never writes the local time series/book.
  let remoteStore = null, remoteCache = null
  const ensureRemoteStore = () => remoteStore || (remoteStore = createRemoteQuoteStore())
  const source = () => marketSource(typeof options.getConfig === 'function' ? options.getConfig() : runtime?.config?.())
  const getStore = (mode = source()) => mode === 'server' ? ensureRemoteStore() : localStore
  const sharedGet = (key) => runtime?.api?.store?.get ? runtime.api.store.get(key, null) : storage?.get(key, null)
  const sharedSet = (key, value) => runtime?.api?.store?.set ? runtime.api.store.set(key, value) : storage?.set(key, value, { immediate: true })
  const getWatches = () => normalizeWatches(sharedGet(WATCH_KEY))
  function setWatch(key, value) {
    const list = getWatches().filter(r => r.key !== key)
    if (value) list.unshift({ key, ...value })
    const next = normalizeWatches(list)
    sharedSet(WATCH_KEY,next)
    return next
  }
  function checkWatches(market, mode) {
    const watches = getWatches()
    if (!watches.some(r => r.enabled)) return
    const key = WATCH_STATE_KEY + ':' + mode
    const result = evaluateWatchAlerts(watches,sharedGet(key),market,mode,nowFn())
    if (!result) return
    sharedSet(key,{at:result.at,rules:result.rules})
    for (const hit of result.hits) {
      try { runtime?.api?.ui?.toast?.(hit.key + ' | ' + (hit.direction === 'below' ? '低于或等于' : '高于或等于') + ' ' + hit.threshold + ' | 最低挂单 ' + hit.price, {type:'info'}) } catch { /* optional */ }
    }
  }
  const readSharedCache = () => sharedGet(SERVER_CACHE_KEY)
  const SERVER_STATE_KEY = 'quotes-server-poll-state:v1'
  const readServerState = () => sharedGet(SERVER_STATE_KEY) || {}
  function acceptServerCache(cache, persist = false) {
    if (!cache?.snapshot) return null
    const snap = cache.snapshot
    if (remoteCache && (snap.fetchedAt < remoteCache.snapshot.fetchedAt || (snap.fetchedAt === remoteCache.snapshot.fetchedAt && snap.snapshotId !== remoteCache.snapshot.snapshotId))) return null
    const same = remoteCache?.snapshot.snapshotId === snap.snapshotId
    if (same && !sameServerSnapshot(remoteCache.snapshot, snap)) return null
    let result = null
    if (!same) {
      const active = ensureRemoteStore()
      remoteStore = compactRemoteTitles(active, snap.listings)
      result = remoteStore.ingestListings(snap.listings, snap.fetchedAt, snap.coverage, { keepDays: REMOTE_HISTORY_DAYS, estimateTrades: false })
      result.market.coverage = snap.coverage
      Object.assign(result.market, { source: 'server', snapshotId: snap.snapshotId, priceBasis: 'asking_price', estimatedTrades: false })
    }
    // Keep the already accepted immutable snapshot on metadata-only updates.
    if (!same) remoteCache = cache
    else if (remoteCache.etag !== cache.etag) remoteCache = validateServerCache({ snapshot: remoteCache.snapshot, etag: cache.etag }, nowFn())
    // A conditional 304 with identical trusted cache is not a storage write.
    if (persist && readSharedCache() !== remoteCache) sharedSet(SERVER_CACHE_KEY, remoteCache)
    return result
  }
  function adoptShared(emit = false) {
    const raw = readSharedCache()
    if (raw === remoteCache && remoteCache) return false // same canonical deep-frozen identity
    const candidate = validateServerCache(raw, nowFn())
    if (!candidate || (remoteCache && (candidate.snapshot.fetchedAt < remoteCache.snapshot.fetchedAt || (candidate.snapshot.fetchedAt === remoteCache.snapshot.fetchedAt && candidate.snapshot.snapshotId !== remoteCache.snapshot.snapshotId)))) return false
    if (remoteCache && candidate.snapshot.snapshotId === remoteCache.snapshot.snapshotId) {
      if (!sameServerSnapshot(remoteCache.snapshot, candidate.snapshot)) return false
      if (candidate.etag === remoteCache.etag) return false
    }
    const result = acceptServerCache(candidate)
    if (result && emit && source() === 'server') runtime?.emit?.(EVENTS.QUOTES_UPDATED, { fetchedAt: candidate.snapshot.fetchedAt, appended: result.appended, market: result.market, orderBook: result.orderBook, source: 'server' })
    return !!result
  }
  if (source() === 'server') adoptShared()

  // Hydrate persisted chart/view preferences (migrating legacy title-quotes prefs cleanly)
  const savedPrefs = storage?.get(STORAGE_KEYS.QUOTES_PREFS, null)
  const prefs = {
    chartKind: (savedPrefs?.chartKind ?? legacyMig?.chartKind) === 'line' ? 'line' : 'candle',
    barMin: clampBarMin(savedPrefs?.barMin ?? legacyMig?.barMin ?? DEFAULT_BAR_MIN),
    chartH: clampChartH(savedPrefs?.chartH ?? legacyMig?.chartH ?? DEFAULT_CHART_H),
    rangeDays: clampRangeDays(savedPrefs?.rangeDays ?? 7),
    historyInterval: ['5m','15m','1h','4h','1d'].includes(savedPrefs?.historyInterval) ? savedPrefs.historyInterval : null,
  }

  function persistPrefs(immediate = false) {
    if (!storage) return
    storage.set(STORAGE_KEYS.QUOTES_PREFS, { ...prefs }, { immediate })
  }

  function persistSeriesAndMarket({ full = false, immediate = false, market = null, book = null } = {}) {
    if (!storage) return
    if (book !== null) storage.set(STORAGE_KEYS.QUOTES_BOOK, book, { immediate })
    if (market !== null) storage.set(STORAGE_KEYS.QUOTES_MARKET, market, { immediate })
    storage.saveQuotesSeries(localStore.seriesBuffer, interner, { full, immediate })
  }

  function getKeepDays() {
    const cfg = typeof runtime?.config === 'function' ? runtime.config() : null
    const k = Number(cfg?.keepDays)
    return Number.isFinite(k) && k > 0 ? k : 90
  }

  const collector = createMarketCollector({
    runtime,
    store: localStore,
    getStore,
    server: { cache: () => remoteCache, accept: acceptServerCache, adoptShared, fetcher: options.serverFetcher,
      getNextAt: () => Math.max(0, Number(readServerState().nextAt) || 0),
      setState: (state) => sharedSet(SERVER_STATE_KEY, state),
      reserve: (nextAt) => sharedSet(SERVER_STATE_KEY, { ...readServerState(), nextAt }),
      getError: () => typeof readServerState().lastError === 'string' ? readServerState().lastError : null,
    },
    onSourceChange: (mode) => {
      // Switching off releases all remote session history, retaining only its persisted latest validated snapshot.
      if (mode === 'local') { remoteStore = null; remoteCache = null }
      const active = getStore(mode)
      runtime?.emit?.(EVENTS.QUOTES_UPDATED, { market: active.marketData, orderBook: active.orderBook, fetchedAt: active.marketData?.fetchedAt || null, source: mode, sourceChanged: true })
    },
    now: nowFn,
    tabId: options.tabId,
    getConfig: options.getConfig,
    enableElection: options.enableElection !== false,
    enableAutoStart: options.enableAutoStart === true,
    onMarketAccepted: checkWatches,
    onIngest: (ingested) => {
      persistSeriesAndMarket({
        full: !ingested.appended,
        market: ingested.market,
        book: ingested.book,
      })
    },
  })

  function ingestListings(listings, now = nowFn(), coverage = {}) {
    if (source() === 'server') return false
    const res = localStore.ingestListings(listings, now, coverage, { keepDays: getKeepDays() })
    persistSeriesAndMarket({
      full: !res.appended,
      market: res.market,
      book: res.book,
    })
    runtime?.emit?.(EVENTS.QUOTES_UPDATED, {
      fetchedAt: now,
      appended: res.appended,
      listingCount: listings?.length || 0,
      market: res.market,
    })
    return res.appended
  }

  function pushSnap(snap, now = nowFn()) {
    if (source() === 'server') return false
    const appended = localStore.pushSnap(snap, now, { keepDays: getKeepDays() })
    persistSeriesAndMarket({ full: !appended })
    return appended
  }

  function reset() {
    if (source() === 'server') {
      remoteStore = null; remoteCache = null; collector.resetError()
      if (runtime?.api?.store?.set) runtime.api.store.set(SERVER_CACHE_KEY, null)
      else storage?.set(SERVER_CACHE_KEY, null, { immediate: true })
      return
    }
    localStore.reset()
    collector.resetError()
    if (storage) {
      storage.set(STORAGE_KEYS.QUOTES_BOOK, null)
      storage.set(STORAGE_KEYS.QUOTES_MARKET, null)
      storage.saveQuotesSeries(localStore.seriesBuffer, interner, { full: true })
    }
  }

  function getPriceByKey(keyOrTid) {
    const store = getStore()
    const activeInterner = store.interner
    const tid = store.resolveTid(keyOrTid)
    if (tid < 0) {
      // Keep compatibility for a known local key that is absent in the server source, without exposing local prices.
      if (store !== localStore && typeof keyOrTid === 'string' && interner.has(keyOrTid)) {
        const localTid = interner.idOf(keyOrTid)
        return { titleId: -1, key: keyOrTid, name: interner.nameOf(localTid), rarity: interner.rarityOf(localTid), listed: false, lo: null, hi: null, mid: null, vwap: null, supply: 0, changePct: null }
      }
      return null
    }
    const listed = store.latestListed[tid] === 1
    return {
      titleId: tid,
      key: activeInterner.keyOf(tid),
      name: activeInterner.nameOf(tid),
      rarity: activeInterner.rarityOf(tid),
      listed,
      lo: listed ? store.latestLo[tid] : null,
      hi: listed ? store.latestHi[tid] : null,
      mid: listed ? store.latestMid[tid] : null,
      vwap: Number.isFinite(store.latestVwap[tid]) ? store.latestVwap[tid] : null,
      supply: listed ? store.latestSupply[tid] : 0,
      changePct: Number.isFinite(store.latestChangePct[tid]) ? store.latestChangePct[tid] : null,
    }
  }

  function status() {
    const store = getStore()
    const remote = source() === 'server'
    const lastError = collector.lastErr()
    return {
      source: remote ? 'server' : 'local',
      stale: remote && !!store.marketData && (serverStale(store.marketData.fetchedAt, nowFn()) || !!lastError),
      priceBasis: remote ? 'asking_price' : null,
      lastAt: collector.lastAt() ?? store.marketData?.fetchedAt ?? null,
      lastErr: lastError,
      snapCount: store.seriesBuffer.snapCount,
      rowCount: store.seriesBuffer.rowCount,
      titleCount: store.interner.size,
      remoteHistory: remote ? { days: REMOTE_HISTORY_DAYS, maxSnapshots: REMOTE_HISTORY_SNAPSHOTS, maxRows: REMOTE_HISTORY_ROWS } : null,
      listingCount: store.orderBook.count,
      coverage: store.marketData?.coverage || null,
      fetchedAt: store.marketData?.fetchedAt || null,
      watching: collector.watching(),
      intervalMs: collector.pollMs(),
      isLeader: collector.isLeader(),
      armed: collector.armed(),
      election: collector.electionState(),
    }
  }

  function debugApi(uiHooks = {}) {
    return {
      // Pure legacy functions
      parseCards,
      parsePageCount,
      isChallengePage,
      parseMarketPage,
      mergeListings,
      foldTitles,
      median,
      pickAnchors,
      bookFromListings,
      diffBook,
      estimateFlow,
      sumFlow,
      flowTraded,
      BOOK_STALE_MS,
      periodMs,
      rangeCutoff,
      fmtBarTip,
      fmtPct,
      fmtPrice,
      fmtTime,
      movers,
      boardPair,
      foldCandles,
      mean,
      snapshotIndex,
      indexPoints,
      foldIndexCandles,
      sma,
      stdevPop,
      bollinger,
      overlays,
      // Stateful engine actions
      pushSnap,
      ingestListings,
      series: () => getStore().toLegacySeries(),
      seriesBuffer: () => getStore().seriesBuffer,
      orderBook: () => getStore().orderBook,
      priceVectors: () => getStore().getPriceVectors(),
      interner: () => getStore().interner,
      reset,
      snap: () => collector.cycle(true),
      refresh: (opts) => collector.refreshMarket(opts),
      intervalMs: () => collector.pollMs(),
      watching: () => collector.watching(),
      watchBeat: () => collector.readWatchBeat(),
      setWatchBeat: (v) => { collector.writeWatchBeatValue(v); collector.maybeReschedule() },
      writeWatchBeat: () => collector.writeWatchBeat(),
      barMin: () => prefs.barMin,
      setBarMin: (m) => { prefs.barMin = clampBarMin(m); persistPrefs() },
      chartKind: () => prefs.chartKind,
      setChartKind: (k) => { prefs.chartKind = k === 'line' ? 'line' : 'candle'; persistPrefs() },
      chartH: () => prefs.chartH,
      setChartH: (h) => { prefs.chartH = clampChartH(h); persistPrefs() },
      tabId: () => collector.tabId(),
      armed: () => collector.armed(),
      lastErr: () => collector.lastErr(),
      lastAt: () => collector.lastAt(),
      status,
      election: () => collector.electionState(),
      openFloat: uiHooks.openFloat || (() => {}),
      closeFloat: uiHooks.closeFloat || (() => {}),
    }
  }

  function registerRpcs(uiHooks = {}) {
    if (!runtime || typeof runtime.safeHandle !== 'function') return []
    const disposers = []
    disposers.push(runtime.safeHandle(RPC.QUOTES_MARKET_DATA, () => getStore().marketData))
    disposers.push(runtime.safeHandle(RPC.QUOTES_REFRESH, () => collector.refreshMarket()))
    disposers.push(runtime.safeHandle(RPC.QUOTES_DEBUG, () => debugApi(uiHooks)))
    if (typeof uiHooks.openFloat === 'function') {
      disposers.push(runtime.safeHandle(RPC.QUOTES_OPEN_FLOAT, () => uiHooks.openFloat()))
    }
    return disposers
  }

  function dispose() {
    collector.dispose()
    remoteStore = null; remoteCache = null
  }

  return {
    get interner() { return getStore().interner },
    get store() { return getStore() },
    collector,
    get seriesBuffer() { return getStore().seriesBuffer },
    get orderBook() { return getStore().orderBook },
    // Data & Price RPCs
    getOrderBook: () => getStore().orderBook,
    getPriceVectors: () => getStore().getPriceVectors(),
    getPriceByKey,
    getMarketData: () => getStore().marketData,
    getWatches, setWatch,
    getSeriesLegacy: () => getStore().toLegacySeries(),
    // Columnar Chart & Board Queries
    getTitleCandles: (keyOrTid, opts) => getStore().getTitleCandles(keyOrTid, opts),
    getIndexCandles: (rarity, opts) => getStore().getIndexCandles(rarity, opts),
    getTitleLineSeries: (keyOrTid, opts) => getStore().getTitleLineSeries(keyOrTid, opts),
    getAnchorLineSeries: (opts) => getStore().getAnchorLineSeries(opts),
    getLatestAnchors: () => getStore().latestAnchors,
    getAvailableRarities: (opts) => getStore().getAvailableRarities(opts),
    getMovers: (opts) => getStore().getMovers(opts),
    queryMarketBoard: (opts) => getStore().queryMarketBoard(opts),
    getBoardRow: (tid, opts) => getStore().getBoardRow(tid, opts),
    sumFlow: (keyOrTid, opts) => getStore().sumFlowByKey(keyOrTid, opts),
    getFloatMetrics: (keyOrTid, opts) => getStore().getFloatMetrics(keyOrTid, opts),
    // Preferences
    getPrefs: () => ({ ...prefs }),
    setChartKind: (k) => { prefs.chartKind = k === 'line' ? 'line' : 'candle'; persistPrefs(); return prefs.chartKind },
    setBarMin: (m) => { prefs.barMin = clampBarMin(m); persistPrefs(); return prefs.barMin },
    setChartHeight: (h) => { prefs.chartH = clampChartH(h); persistPrefs(); return prefs.chartH },
    setHistoryInterval: (v) => { prefs.historyInterval = ['5m','15m','1h','4h','1d'].includes(v) ? v : null; persistPrefs(); return prefs.historyInterval },
    setRangeDays: (d) => { prefs.rangeDays = clampRangeDays(d); persistPrefs(); return prefs.rangeDays },
    // Collection, Ingestion & Lifecycle
    ingestListings,
    pushSnap,
    refresh: (opts) => collector.refreshMarket(opts),
    snap: (force = true, opts) => collector.cycle(force, opts),
    reset,
    setFloatWatching: (active) => collector.setWatching(active),
    watching: () => collector.watching(),
    writeWatchBeat: () => collector.writeWatchBeat(),
    setWatchBeat: (v) => { collector.writeWatchBeatValue(v); collector.maybeReschedule() },
    watchBeat: () => collector.readWatchBeat(),
    pollMs: () => collector.pollMs(),
    status,
    start: () => collector.start(),
    stop: () => collector.stop(),
    registerRpcs,
    debugApi,
    dispose,
  }
}

export {
  // Parser
  parseCards,
  parsePageCount,
  isChallengePage,
  parseMarketPage,
  mergeListings,
  foldTitles,
  median,
  medianSortedF64,
  buildOrderBook,
  // Time-series & Flow
  BOOK_STALE_MS,
  bookFromListings,
  diffBook,
  estimateFlow,
  flowTraded,
  sumFlow,
  normalizeCoverage,
  QuoteTimeSeries,
  createQuoteTimeSeries,
  // Candles
  periodMs,
  rangeCutoff,
  appendCandleTick,
  IncrementalCandleBuilder,
  foldTitleCandlesColumnar,
  foldIndexCandlesColumnar,
  candleBufferToBars,
  foldCandles,
  snapshotIndex,
  indexPoints,
  foldIndexCandles,
  // Indicators, Microstructure & Formatters
  ROLES,
  TITLE_LINES,
  compareZh,
  timeWindow,
  computeSmaF64,
  computeBollingerF64,
  computeCandleOverlaysInPlace,
  updateTailOverlays,
  mean,
  stdevPop,
  sma,
  bollinger,
  overlays,
  computeVwap,
  computeSpreadMetrics,
  computeVolatilityF64,
  computeFloatMetrics,
  pickAnchors,
  pickAnchorsFromSnapshot,
  movers,
  moversColumnar,
  boardPair,
  boardPairIndices,
  niceTicks,
  fmtPrice,
  fmtTime,
  fmtPct,
  fmtBarTip,
  // Collector
  isMarketPage,
  isPageVisible,
  createMarketCollector,
}
