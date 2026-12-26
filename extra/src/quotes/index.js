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

  const store = createQuoteTimeSeries({
    interner,
    seriesBuffer: initialSeriesBuffer,
    maxSnaps: options.maxSnaps || 0,
  })

  // Hydrate book & market snapshot (extra storage first, then non-destructive legacy fallback)
  const legacyMig = typeof runtime?.legacyMigration === 'function' ? runtime.legacyMigration().quotes : null
  const savedBook = storage?.get(STORAGE_KEYS.QUOTES_BOOK, null) || legacyMig?.book || null
  if (savedBook && savedBook.rows && Number.isFinite(Number(savedBook.t))) {
    store.prevBook = savedBook
  }

  const savedMarket = storage?.get(STORAGE_KEYS.QUOTES_MARKET, null) || legacyMig?.market || null
  if (savedMarket && Array.isArray(savedMarket.listings)) {
    store.marketData = savedMarket
    store.orderBook = buildOrderBook(savedMarket.listings, interner, Number(savedMarket.fetchedAt) || 0)
    // Populate VWAP from persisted order book if available
    const ob = store.orderBook
    store._ensureTitleCapacity(Math.max(16, interner.size))
    for (let tid = 0; tid < ob.titleCount; tid++) {
      const s = ob.titleOffsets[tid]
      const e = ob.titleOffsets[tid + 1]
      if (s < e) {
        store.latestVwap[tid] = computeVwap(ob.price, ob.qty, s, e)
      }
    }
  }

  // Hydrate persisted chart/view preferences (migrating legacy title-quotes prefs cleanly)
  const savedPrefs = storage?.get(STORAGE_KEYS.QUOTES_PREFS, null)
  const prefs = {
    chartKind: (savedPrefs?.chartKind ?? legacyMig?.chartKind) === 'line' ? 'line' : 'candle',
    barMin: clampBarMin(savedPrefs?.barMin ?? legacyMig?.barMin ?? DEFAULT_BAR_MIN),
    chartH: clampChartH(savedPrefs?.chartH ?? legacyMig?.chartH ?? DEFAULT_CHART_H),
    rangeDays: clampRangeDays(savedPrefs?.rangeDays ?? 7),
  }

  function persistPrefs(immediate = false) {
    if (!storage) return
    storage.set(STORAGE_KEYS.QUOTES_PREFS, { ...prefs }, { immediate })
  }

  function persistSeriesAndMarket({ full = false, immediate = false, market = null, book = null } = {}) {
    if (!storage) return
    if (book !== null) storage.set(STORAGE_KEYS.QUOTES_BOOK, book, { immediate })
    if (market !== null) storage.set(STORAGE_KEYS.QUOTES_MARKET, market, { immediate })
    storage.saveQuotesSeries(store.seriesBuffer, interner, { full, immediate })
  }

  function getKeepDays() {
    const cfg = typeof runtime?.config === 'function' ? runtime.config() : null
    const k = Number(cfg?.keepDays)
    return Number.isFinite(k) && k > 0 ? k : 90
  }

  const collector = createMarketCollector({
    runtime,
    store,
    now: nowFn,
    tabId: options.tabId,
    getConfig: options.getConfig,
    enableElection: options.enableElection !== false,
    enableAutoStart: options.enableAutoStart === true,
    onIngest: (ingested) => {
      persistSeriesAndMarket({
        full: !ingested.appended,
        market: ingested.market,
        book: ingested.book,
      })
    },
  })

  function ingestListings(listings, now = nowFn(), coverage = {}) {
    const res = store.ingestListings(listings, now, coverage, { keepDays: getKeepDays() })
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
    const appended = store.pushSnap(snap, now, { keepDays: getKeepDays() })
    persistSeriesAndMarket({ full: !appended })
    return appended
  }

  function reset() {
    store.reset()
    collector.resetError()
    if (storage) {
      storage.set(STORAGE_KEYS.QUOTES_BOOK, null)
      storage.set(STORAGE_KEYS.QUOTES_MARKET, null)
      storage.saveQuotesSeries(store.seriesBuffer, interner, { full: true })
    }
  }

  function getPriceByKey(keyOrTid) {
    const tid = store.resolveTid(keyOrTid)
    if (tid < 0) return null
    const listed = store.latestListed[tid] === 1
    return {
      titleId: tid,
      key: interner.keyOf(tid),
      name: interner.nameOf(tid),
      rarity: interner.rarityOf(tid),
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
    return {
      lastAt: collector.lastAt(),
      lastErr: collector.lastErr(),
      snapCount: store.seriesBuffer.snapCount,
      rowCount: store.seriesBuffer.rowCount,
      titleCount: interner.size,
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
      series: () => store.toLegacySeries(),
      seriesBuffer: () => store.seriesBuffer,
      orderBook: () => store.orderBook,
      priceVectors: () => store.getPriceVectors(),
      interner: () => interner,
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
    disposers.push(runtime.safeHandle(RPC.QUOTES_MARKET_DATA, () => store.marketData))
    disposers.push(runtime.safeHandle(RPC.QUOTES_REFRESH, () => collector.refreshMarket()))
    disposers.push(runtime.safeHandle(RPC.QUOTES_DEBUG, () => debugApi(uiHooks)))
    if (typeof uiHooks.openFloat === 'function') {
      disposers.push(runtime.safeHandle(RPC.QUOTES_OPEN_FLOAT, () => uiHooks.openFloat()))
    }
    return disposers
  }

  function dispose() {
    collector.dispose()
  }

  return {
    interner,
    store,
    collector,
    get seriesBuffer() { return store.seriesBuffer },
    get orderBook() { return store.orderBook },
    // Data & Price RPCs
    getOrderBook: () => store.orderBook,
    getPriceVectors: () => store.getPriceVectors(),
    getPriceByKey,
    getMarketData: () => store.marketData,
    getSeriesLegacy: () => store.toLegacySeries(),
    // Columnar Chart & Board Queries
    getTitleCandles: (keyOrTid, opts) => store.getTitleCandles(keyOrTid, opts),
    getIndexCandles: (rarity, opts) => store.getIndexCandles(rarity, opts),
    getTitleLineSeries: (keyOrTid, opts) => store.getTitleLineSeries(keyOrTid, opts),
    getAnchorLineSeries: (opts) => store.getAnchorLineSeries(opts),
    getLatestAnchors: () => store.latestAnchors,
    getAvailableRarities: (opts) => store.getAvailableRarities(opts),
    getMovers: (opts) => store.getMovers(opts),
    queryMarketBoard: (opts) => store.queryMarketBoard(opts),
    getBoardRow: (tid, opts) => store.getBoardRow(tid, opts),
    sumFlow: (keyOrTid, opts) => store.sumFlowByKey(keyOrTid, opts),
    getFloatMetrics: (keyOrTid, opts) => store.getFloatMetrics(keyOrTid, opts),
    // Preferences
    getPrefs: () => ({ ...prefs }),
    setChartKind: (k) => { prefs.chartKind = k === 'line' ? 'line' : 'candle'; persistPrefs(); return prefs.chartKind },
    setBarMin: (m) => { prefs.barMin = clampBarMin(m); persistPrefs(); return prefs.barMin },
    setChartHeight: (h) => { prefs.chartH = clampChartH(h); persistPrefs(); return prefs.chartH },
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
