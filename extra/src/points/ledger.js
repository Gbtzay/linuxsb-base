/**
 * Points Ledger & Coexistence Engine for linuxsb-extra.
 *
 * Responsibilities:
 * - Seamless coexistence with `plugins/points-ledger.user.js`:
 *   - When `points-ledger` is active: adopts its `points-ledger:series` RPC as authoritative
 *     source of truth, skips duplicate polling timers, and never collides on RPC names.
 *   - When `points-ledger` is absent/disabled: runs a lightweight binary-persisted auto-snapshotter
 *     (matching 12h same-value merge + `keepDays` retention) and safely exposes `points-ledger:series`
 *     so other plugins (e.g. `annual-report`) continue working transparently.
 * - Optional read-only `/user/:uid?tab=points_rewards` ledger page fetch & single-pass parsing
 *   into columnar `LedgerEventBuffer` for O(log N + 8) category cashflow analytics.
 * - Exposes integrated net-worth, portfolio valuation, Forge-ROI, and Days-to-UR-Target ETA APIs.
 */

import {
  EVENTS,
  PLANNER_CONSTANTS,
  RPC,
  SOURCE_STATUS,
  finiteNumber,
  readCurrentPoints,
} from '../contracts.js'
import {
  DAY_MS,
  MERGE_WINDOW_MS,
  PointsAnalyticsIndex,
  computeForgeRoi,
  computeNetWorth,
  computeNetWorthSeries,
  computeTargetEta,
  evaluatePortfolio,
  queryLedgerCategoryBreakdown,
  timeframeToDays,
} from './analytics.js'
import {
  createLedgerEventBuffer,
  ledgerBufferToEntries,
  parseLedgerPage,
} from './parser.js'

const AUTOSNAP_INTERVAL_KEY = 'points:autosnap'
const DEFAULT_INTERVAL_HOURS = 6
const DEFAULT_KEEP_DAYS = 365

export function createPointsLedger(runtime, {
  now = () => Date.now(),
  autoStart = true,
} = {}) {
  const api = runtime?.api || null
  const storage = runtime?.storage || null
  const scheduler = runtime?.scheduler || null
  const coexistence = runtime?.coexistence || null
  const interner = runtime?.interner || null

  const index = new PointsAnalyticsIndex()
  let ledgerEvents = createLedgerEventBuffer(64)
  let disposed = false
  let pollingArmed = false
  let seriesRpcDispose = null
  const cleanups = []

  const sourceState = {
    status: SOURCE_STATUS.IDLE,
    fetchedAt: null,
    error: null,
    stale: false,
    issues: [],
  }

  let ledgerPageState = {
    status: SOURCE_STATUS.IDLE,
    fetchedAt: null,
    error: null,
    maxPage: 1,
    rowCount: 0,
  }

  let lastKnownPoints = null
  let adoptedSibling = false

  function readCfg() {
    const cfg = typeof runtime?.config === 'function' ? (runtime.config() || {}) : {}
    const intervalHours = finiteNumber(cfg.pointsIntervalHours, DEFAULT_INTERVAL_HOURS)
    const keepDays = Math.max(1, finiteNumber(cfg.pointsKeepDays, DEFAULT_KEEP_DAYS))
    return {
      intervalHours: intervalHours != null ? intervalHours : DEFAULT_INTERVAL_HOURS,
      keepDays,
    }
  }

  function currentPoints() {
    if (typeof runtime?.currentPoints === 'function') {
      const p = runtime.currentPoints()
      if (p !== null) return p
    }
    return readCurrentPoints(api?.me)
  }

  function shouldOwnPolling() {
    if (!coexistence || typeof coexistence.shouldOwnPointsPolling !== 'function') return true
    return coexistence.shouldOwnPointsPolling()
  }

  function isSiblingActive() {
    return !!coexistence?.isPointsLedgerActive?.()
  }

  function emitUpdated(reason = 'update') {
    if (disposed) return
    runtime?.emit?.(EVENTS.POINTS_UPDATED, {
      reason,
      points: lastKnownPoints,
      length: index.length,
      adoptedSibling,
      source: { ...sourceState },
    })
  }

  /* ── Initial Hydration (Non-Destructive) ─────────────────────────────── */

  function hydrateInitial() {
    // Load Extra's columnar pack (or auto-migrated legacy `points-ledger:series`)
    if (storage && typeof storage.loadPointsSeries === 'function') {
      const loaded = storage.loadPointsSeries()
      if (loaded?.pointsBuffer) {
        index.loadBuffer(loaded.pointsBuffer)
      }
    }
    // If sibling is active and our buffer is empty, read legacy key non-destructively for instant first paint
    if (index.length === 0 && storage && typeof storage.readLegacy === 'function') {
      const legacy = storage.readLegacy('points-ledger', 'series', null)
      if (Array.isArray(legacy) && legacy.length > 0) {
        index.loadLegacySeries(legacy)
      }
    }
    const live = currentPoints()
    if (live !== null) lastKnownPoints = live
    else if (!api?.me && index.length > 0) lastKnownPoints = index.buffer.points[index.length - 1]
    else lastKnownPoints = null
  }

  /* ── Owned Snapshotter & Coexistence Lifecycle ───────────────────────── */

  function persistOwnedSeries({ immediate = false } = {}) {
    if (!shouldOwnPolling()) return
    storage?.savePointsSeries?.(index.buffer, { immediate })
  }

  /**
   * Append a points sample into the columnar series.
   * When Extra owns polling, persists via compact binary storage.
   */
  function pushSnap(ts, points, { mergeMs = MERGE_WINDOW_MS, persist = true, immediate = false } = {}) {
    const p = finiteNumber(points, null)
    if (p === null) return false
    const t = finiteNumber(ts, now())
    const cfg = readCfg()
    const res = index.append(t, p, { mergeMs, keepDays: cfg.keepDays, now: now() })
    lastKnownPoints = p
    if (persist && (res.added || res.merged || res.pruned > 0)) {
      persistOwnedSeries({ immediate })
    }
    if (res.added || res.merged) emitUpdated('snap')
    return res.added
  }

  async function autoSnap(force = false) {
    if (disposed) return false
    if (api?.me && api.me.uid == null && !force) return false
    const p = currentPoints()
    if (p === null) return false
    const ts = now()
    const cfg = readCfg()
    const lastTs = index.lastTs
    if (!force && lastTs !== null) {
      if (ts - lastTs < cfg.intervalHours * 3600e3) {
        lastKnownPoints = p
        return false
      }
    }
    // If sibling owns polling, do not overwrite Extra storage unless force-recording locally
    if (!shouldOwnPolling() && !force) {
      lastKnownPoints = p
      return false
    }
    return pushSnap(ts, p, { persist: shouldOwnPolling() })
  }

  function disarmPolling() {
    if (pollingArmed) {
      scheduler?.clearInterval?.(AUTOSNAP_INTERVAL_KEY)
      pollingArmed = false
    }
  }

  function armPolling() {
    disarmPolling()
    if (disposed || !shouldOwnPolling()) return
    const cfg = readCfg()
    if (!(cfg.intervalHours > 0)) return
    const ms = Math.max(250, cfg.intervalHours * 3600e3)
    if (scheduler && typeof scheduler.setInterval === 'function') {
      scheduler.setInterval(AUTOSNAP_INTERVAL_KEY, () => {
        autoSnap(false).catch(() => {})
      }, ms)
      pollingArmed = true
    }
  }

  function syncSeriesRpc() {
    if (disposed) return
    if (shouldOwnPolling()) {
      if (!seriesRpcDispose && typeof runtime?.safeHandle === 'function') {
        const reg = runtime.safeHandle(
          RPC.POINTS_LEDGER_SERIES,
          ({ days = 90 } = {}) => index.toLegacySeries(days, { now: now() }),
          {
            fallback: true,
            onYield: () => {
              seriesRpcDispose = null
              disarmPolling()
              adoptedSibling = true
            },
          },
        )
        if (reg.registered) seriesRpcDispose = reg.dispose
      }
    } else if (seriesRpcDispose) {
      seriesRpcDispose()
      seriesRpcDispose = null
    }
  }

  function syncCoexistence() {
    if (disposed) return
    adoptedSibling = isSiblingActive()
    if (shouldOwnPolling()) {
      syncSeriesRpc()
      armPolling()
    } else {
      disarmPolling()
      syncSeriesRpc()
    }
  }

  /* ── Sibling Adoption & Unified Refresh ──────────────────────────────── */

  async function adoptFromSibling({ days = null, signal = null } = {}) {
    if (!isSiblingActive()) return null
    const reqDays = days ?? Math.max(readCfg().keepDays, 3650)
    const job = () => coexistence.readPointsSeriesFromSibling({ days: reqDays })
    const series = scheduler?.withTimeout
      ? await scheduler.withTimeout(job, PLANNER_CONSTANTS.SOURCE_TIMEOUT_MS, signal)
      : await job()
    if (Array.isArray(series)) {
      adoptedSibling = true
      index.loadLegacySeries(series)
      return series
    }
    return null
  }

  async function refresh({
    days = 90,
    force = false,
    signal = null,
    includeLedgerPage = false,
  } = {}) {
    if (disposed) {
      return {
        source: { ...sourceState },
        points: lastKnownPoints,
        series: [],
        buffer: index.buffer,
        rolling: index.snapshotRolling(),
        adoptedSibling,
      }
    }

    const doRefresh = async (sharedSignal) => {
      sourceState.status = SOURCE_STATUS.LOADING
      sourceState.error = null
      sourceState.stale = false
      sourceState.issues = []

      const livePts = currentPoints()
      if (livePts !== null) lastKnownPoints = livePts

      let siblingError = null
      if (isSiblingActive()) {
        try {
          const adopted = await adoptFromSibling({ days: Math.max(readCfg().keepDays, 3650), signal: sharedSignal })
          if (adopted === null) {
            // Fall back to direct read of sibling's persisted key without mutating it
            const rawLegacy = storage?.readLegacy?.('points-ledger', 'series', null)
            if (Array.isArray(rawLegacy)) {
              index.loadLegacySeries(rawLegacy)
              adoptedSibling = true
            }
          }
        } catch (err) {
          siblingError = err
        }
      } else {
        adoptedSibling = false
        if (livePts !== null) {
          await autoSnap(force)
        }
      }

      if (includeLedgerPage && api?.me?.uid != null) {
        try {
          await fetchLedgerPage({ uid: api.me.uid, page: 1, force, signal: sharedSignal })
        } catch {
          /* ledger page is optional enrichment; never fails primary points source */
        }
      }

      const finalPoints = livePts !== null ? livePts : (api?.me ? null : lastKnownPoints)
      lastKnownPoints = finalPoints
      const hasData = finalPoints !== null || index.length > 0
      const tsNow = now()

      if (siblingError && !hasData) {
        sourceState.status = SOURCE_STATUS.UNAVAILABLE
        sourceState.error = String(siblingError?.message || siblingError || '数据不足')
        sourceState.stale = false
        sourceState.issues = [{ reason: sourceState.error }]
      } else if (siblingError && hasData) {
        sourceState.status = SOURCE_STATUS.STALE
        sourceState.fetchedAt = sourceState.fetchedAt ?? tsNow
        sourceState.error = String(siblingError?.message || siblingError)
        sourceState.stale = true
        sourceState.issues = [{ reason: sourceState.error }]
      } else {
        sourceState.status = SOURCE_STATUS.OK
        sourceState.fetchedAt = tsNow
        sourceState.error = null
        sourceState.stale = false
        sourceState.issues = []
      }

      emitUpdated('refresh')
      const viewDays = timeframeToDays(days)
      return {
        source: { ...sourceState },
        points: finalPoints,
        series: index.toLegacySeries(Number.isFinite(viewDays) ? viewDays : 'all', { now: tsNow }),
        buffer: index.buffer,
        rolling: index.snapshotRolling(),
        adoptedSibling,
      }
    }

    if (scheduler && typeof scheduler.dedupe === 'function') {
      return scheduler.dedupe('points:refresh', doRefresh, {
        ttlMs: force ? 0 : 1500,
        force,
        signal,
      })
    }
    return doRefresh(signal)
  }

  /* ── Optional Read-Only Points Ledger Page Ingestion ─────────────────── */

  function ingestLedgerPage(input, { replace = true } = {}) {
    const target = replace ? createLedgerEventBuffer(128) : ledgerEvents
    const parsed = parseLedgerPage(input, { target, now: now() })
    if (parsed.challenge) {
      ledgerPageState = {
        status: ledgerEvents.length > 0 ? SOURCE_STATUS.STALE : SOURCE_STATUS.UNAVAILABLE,
        fetchedAt: ledgerPageState.fetchedAt,
        error: '页面格式无法识别',
        maxPage: ledgerPageState.maxPage,
        rowCount: ledgerEvents.length,
      }
      return parsed
    }
    if (parsed.loginRequired) {
      ledgerPageState = {
        status: ledgerEvents.length > 0 ? SOURCE_STATUS.STALE : SOURCE_STATUS.UNAVAILABLE,
        fetchedAt: ledgerPageState.fetchedAt,
        error: '需要登录后读取积分明细',
        maxPage: ledgerPageState.maxPage,
        rowCount: ledgerEvents.length,
      }
      return parsed
    }
    if (parsed.ok) {
      ledgerEvents = parsed.buffer
      if (parsed.currentPoints !== null) lastKnownPoints = parsed.currentPoints
      ledgerPageState = {
        status: SOURCE_STATUS.OK,
        fetchedAt: now(),
        error: null,
        maxPage: parsed.maxPage,
        rowCount: ledgerEvents.length,
      }
      emitUpdated('ledger-page')
    }
    return parsed
  }

  async function fetchLedgerPage({
    uid = api?.me?.uid,
    page = 1,
    force = false,
    signal = null,
  } = {}) {
    if (disposed || uid == null) {
      return { ok: false, challenge: false, loginRequired: true, rowCount: 0, buffer: ledgerEvents }
    }
    const p = Math.max(1, Number(page) | 0 || 1)
    const path = `/user/${uid}?tab=points_rewards${p > 1 ? `&p=${p}` : ''}`
    const transport = async (url, { headers, signal: sig }) => {
      if (api?.net?.raw) {
        return api.net.raw(url, { method: 'GET', headers, signal: sig, purpose: '读取积分明细页' })
      }
      if (typeof globalThis.fetch === 'function') {
        const res = await globalThis.fetch(url, { method: 'GET', headers, signal: sig, credentials: 'same-origin' })
        return { ok: res.ok, status: res.status, text: await res.text(), headers: res.headers, url: res.url }
      }
      throw new Error('无可用网络通道')
    }

    const res = scheduler?.fetchConditional
      ? await scheduler.fetchConditional(path, transport, { ttlMs: force ? 0 : 15000, force, signal })
      : await transport(path, { headers: {}, signal })

    if (!res?.ok) {
      ledgerPageState = {
        status: ledgerEvents.length > 0 ? SOURCE_STATUS.STALE : SOURCE_STATUS.UNAVAILABLE,
        fetchedAt: ledgerPageState.fetchedAt,
        error: `HTTP ${res?.status || 0}`,
        maxPage: ledgerPageState.maxPage,
        rowCount: ledgerEvents.length,
      }
      return { ok: false, challenge: false, loginRequired: false, rowCount: 0, buffer: ledgerEvents }
    }
    return ingestLedgerPage(res.text || '', { replace: p === 1 })
  }

  /* ── Integrated Analytics Helpers ────────────────────────────────────── */

  function selectActiveRate() {
    const rolling = index.snapshotRolling()
    if (rolling.win30d.count >= 2 && (rolling.win30d.earnRatePerDay > 0 || rolling.win30d.burnRatePerDay > 0)) {
      return rolling.win30d
    }
    if (rolling.win7d.count >= 2 && (rolling.win7d.earnRatePerDay > 0 || rolling.win7d.burnRatePerDay > 0)) {
      return rolling.win7d
    }
    if (rolling.win90d.count >= 2 && (rolling.win90d.earnRatePerDay > 0 || rolling.win90d.burnRatePerDay > 0)) {
      return rolling.win90d
    }
    return index.queryTimeframe('all', { includeExtrema: false })
  }

  function queryTimeframe(timeframe = '90d', opts = {}) {
    return index.queryTimeframe(timeframe, opts)
  }

  function categoryBreakdown(timeframe = '90d', { untilTs = null } = {}) {
    const days = timeframeToDays(timeframe)
    const anchor = untilTs != null && Number.isFinite(untilTs) ? untilTs : now()
    const sinceTs = Number.isFinite(days) ? anchor - days * DAY_MS : null
    return queryLedgerCategoryBreakdown(ledgerEvents, { sinceTs, untilTs: anchor })
  }

  function getPortfolioAnalytics({
    inventory = null,
    inventoryCounts = null,
    orderBook = null,
    market = null,
    topLimit = 10,
  } = {}) {
    const portfolio = evaluatePortfolio({
      inventory,
      inventoryCounts,
      orderBook,
      market,
      interner,
      topLimit,
    })
    const pts = lastKnownPoints ?? currentPoints()
    const netWorth = computeNetWorth({ points: pts, portfolio })
    return { portfolio, netWorth }
  }

  function getNetWorthSeries({ quoteSeriesBuffer = null, inventory = null, inventoryCounts = null } = {}) {
    return computeNetWorthSeries({
      pointsBuffer: index.buffer,
      quoteSeriesBuffer,
      inventory,
      inventoryCounts,
      interner,
    })
  }

  function getTargetEta({ targetCost = null, shortfall = null, currentPoints: ptsOverride = undefined, rateWindow = null } = {}) {
    const pts = ptsOverride !== undefined ? ptsOverride : (lastKnownPoints ?? currentPoints())
    const rate = rateWindow ? index.queryTimeframe(rateWindow, { includeExtrema: false }) : selectActiveRate()
    return computeTargetEta({
      currentPoints: pts,
      targetCost,
      shortfall,
      netRatePerDay: rate.netRatePerDay,
      earnRatePerDay: rate.earnRatePerDay,
      burnRatePerDay: rate.burnRatePerDay,
      now: now(),
    })
  }

  function getForgeRoi({ plans = null, market = null, orderBook = null, rateWindow = null } = {}) {
    const pts = lastKnownPoints ?? currentPoints()
    const rate = rateWindow ? index.queryTimeframe(rateWindow, { includeExtrema: false }) : selectActiveRate()
    return computeForgeRoi({
      plans,
      market,
      orderBook,
      interner,
      currentPoints: pts,
      netRatePerDay: rate.netRatePerDay,
      earnRatePerDay: rate.earnRatePerDay,
      burnRatePerDay: rate.burnRatePerDay,
      now: now(),
    })
  }

  function reset({ persist = true } = {}) {
    index.loadLegacySeries([])
    ledgerEvents = createLedgerEventBuffer(64)
    if (persist && shouldOwnPolling()) {
      persistOwnedSeries({ immediate: true })
    }
    emitUpdated('reset')
  }

  /* ── Lifecycle Wiring ────────────────────────────────────────────────── */

  hydrateInitial()

  if (autoStart) {
    syncCoexistence()
    if (shouldOwnPolling()) {
      autoSnap(false).catch(() => {})
    }
  }

  if (runtime && typeof runtime.on === 'function') {
    cleanups.push(runtime.on(EVENTS.COEXISTENCE_CHANGED, () => syncCoexistence()))
  }
  if (api && typeof api.on === 'function') {
    const pluginId = runtime?.pluginId || api?.base?.id
    if (pluginId) {
      try {
        const off = api.on(`config:changed:${pluginId}`, () => {
          if (shouldOwnPolling()) armPolling()
        })
        if (typeof off === 'function') cleanups.push(off)
      } catch { /* optional events */ }
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    disarmPolling()
    if (seriesRpcDispose) {
      try { seriesRpcDispose() } catch { /* ignore */ }
      seriesRpcDispose = null
    }
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i]() } catch { /* ignore */ }
    }
    cleanups.length = 0
  }

  return {
    // Core state accessors
    get index() { return index },
    get buffer() { return index.buffer },
    get ledgerBuffer() { return ledgerEvents },
    get disposed() { return disposed },
    get adoptedSibling() { return adoptedSibling },
    get pollingArmed() { return pollingArmed },
    sourceState: () => ({ ...sourceState }),
    ledgerPageState: () => ({ ...ledgerPageState }),
    currentPoints,
    lastPoints: () => lastKnownPoints,

    // Mutations & lifecycle
    pushSnap,
    autoSnap,
    refresh,
    ingestLedgerPage,
    fetchLedgerPage,
    reset,
    syncCoexistence,
    dispose,

    // O(1) / O(log N) analytics & views
    getSeries: (days = 90, opts = {}) => index.toLegacySeries(days, { now: now(), ...opts }),
    queryTimeframe,
    queryRange: (lo, hi, opts) => index.queryRange(lo, hi, opts),
    snapshotRolling: () => index.snapshotRolling(),
    rollingSMA: (win, lo, hi, out) => index.rollingSMA(win, lo, hi, out),
    drawdownSeries: (lo, hi, outAbs, outPct) => index.drawdownSeries(lo, hi, outAbs, outPct),
    dailyBuckets: (tf = '90d', opts = {}) => index.dailyBuckets(tf, { now: now(), ...opts }),
    recentChanges: (limit = 5, tf = 'all', opts = {}) => index.recentChanges(limit, tf, { now: now(), ...opts }),
    ledgerEntries: (lo, hi) => ledgerBufferToEntries(ledgerEvents, lo, hi),
    categoryBreakdown,
    evaluatePortfolio: getPortfolioAnalytics,
    computeNetWorthSeries: getNetWorthSeries,
    computeTargetEta: getTargetEta,
    computeForgeRoi: getForgeRoi,
  }
}
