/**
 * Public entrypoint for the 100x Points Analytics & Ledger Engine (`extra/src/points/`).
 *
 * Exports:
 * - `createPointsEngine(runtime, options?)` — unified engine for bundler & workbench UI
 * - All pure parser, columnar analytics, portfolio, net-worth, ETA, Forge-ROI, and ledger primitives
 */

export {
  POINTS_CATEGORY,
  POINTS_CATEGORY_COUNT,
  POINTS_CATEGORY_NAMES,
  POINTS_CATEGORY_LABELS,
  categoryName,
  categoryLabel,
  classifyPointsCategory,
  createLedgerEventBuffer,
  ensureLedgerEventCapacity,
  rebuildLedgerPrefixes,
  sortAndIndexLedgerBuffer,
  ledgerBufferToEntries,
  isChallengeHtml,
  isChallengeDoc,
  isLoginHtml,
  isLoginDoc,
  parseRankPoints,
  extractCurrentPoints,
  normalizeTimestampMs,
  parseLedgerHtml,
  parseLedgerDoc,
  parseLedgerPage,
  parseLegacySeriesInput,
} from './parser.js'

export {
  DAY_MS,
  MERGE_WINDOW_MS,
  TIMEFRAME_PRESETS,
  timeframeToDays,
  rebuildPointsPrefixes,
  appendPointsSample,
  prunePointsBefore,
  queryPointsPrefixRange,
  computeRollingSMA,
  computeRollingEMA,
  computeRangeDrawdown,
  aggregateDailyBuckets,
  getRecentChanges,
  PointsAnalyticsIndex,
  createPointsAnalyticsIndex,
  queryLedgerCategoryBreakdown,
  evaluatePortfolio,
  computeNetWorth,
  computeNetWorthSeries,
  computeTargetEta,
  computeForgeRoi,
} from './analytics.js'

export { createPointsLedger } from './ledger.js'

import {
  TIMEFRAME_PRESETS,
  aggregateDailyBuckets,
  getRecentChanges,
} from './analytics.js'
import { createPointsLedger } from './ledger.js'

/**
 * Create the complete Points Analytics & Ledger Engine attached to an `ExtraRuntime`.
 *
 * Designed for direct wiring by `@bundler` (`extra/src/entry.js`), zero-copy rendering by
 * `@ui-eng` (`points-view.js`, `chart-canvas.js`, `workbench.js`), and cross-engine links with
 * `@quotes-eng` (live orderBook/quoteSeries) and `@planner-eng` (inventory/UR plans).
 */
export function createPointsEngine(runtime, options = {}) {
  const ledger = createPointsLedger(runtime, options)
  let activeTimeframe = options.defaultTimeframe || '90d'

  function setTimeframe(tf) {
    activeTimeframe = tf ?? '90d'
    return activeTimeframe
  }

  function getTimeframe() {
    return activeTimeframe
  }

  /**
   * Build a complete, zero-copy TypedArray-backed view model for UI & Canvas charts in O(log N).
   */
  function getViewModel({
    timeframe = activeTimeframe,
    now = null,
    fallbackToAll = true,
    recentLimit = 5,
    inventory = null,
    inventoryCounts = null,
    orderBook = null,
    market = null,
    quoteSeriesBuffer = null,
    plans = null,
    selectedTargetKey = null,
    includeDaily = true,
    includeOverlays = true,
  } = {}) {
    const idx = ledger.index
    const buf = idx.buffer
    const summary = idx.queryTimeframe(timeframe, { now, includeExtrema: true, fallbackToAll })
    const lo = summary.startIdx
    const hi = summary.endIdx
    const rolling = idx.snapshotRolling()

    let sma7 = null
    let dd = null
    if (includeOverlays && summary.count > 0) {
      sma7 = idx.rollingSMA(7, lo, hi)
      dd = idx.drawdownSeries(lo, hi)
    }

    const chart = {
      buffer: buf,
      startIdx: lo,
      endIdx: hi,
      count: summary.count,
      ts: buf.ts.subarray(lo, hi),
      values: buf.points.subarray(lo, hi),
      delta: buf.delta.subarray(lo, hi),
      ema7: idx.ema7.subarray(lo, hi),
      ema30: idx.ema30.subarray(lo, hi),
      sma7: sma7 || new Float64Array(0),
      drawdownAbs: dd ? dd.abs : new Float64Array(0),
      drawdownPct: dd ? dd.pct : new Float64Array(0),
      min: summary.min,
      max: summary.max,
      fellBackToAll: summary.fellBackToAll,
    }

    const daily = includeDaily ? aggregateDailyBuckets(buf, lo, hi) : null
    const recentChanges = getRecentChanges(buf, recentLimit, lo, hi)
    const categories = ledger.categoryBreakdown(timeframe, { untilTs: now })
    const curPoints = ledger.lastPoints() ?? ledger.currentPoints()

    let portfolio = null
    let netWorth = null
    if (inventory || inventoryCounts) {
      const pf = ledger.evaluatePortfolio({ inventory, inventoryCounts, orderBook, market })
      portfolio = pf.portfolio
      netWorth = pf.netWorth
    } else {
      netWorth = {
        liquidPoints: curPoints,
        portfolioMid: 0,
        portfolioFloor: 0,
        portfolioHigh: 0,
        netWorthMid: curPoints,
        netWorthFloor: curPoints,
        netWorthHigh: curPoints,
        liquidRatio: curPoints != null && curPoints > 0 ? 1 : null,
        portfolioRatio: curPoints != null && curPoints > 0 ? 0 : null,
      }
    }

    const netWorthSeries = quoteSeriesBuffer && (inventory || inventoryCounts)
      ? ledger.computeNetWorthSeries({ quoteSeriesBuffer, inventory, inventoryCounts })
      : null

    const forgeRoi = plans
      ? ledger.computeForgeRoi({ plans, market, orderBook })
      : null

    let primaryEta = null
    if (forgeRoi && forgeRoi.targets.length > 0) {
      const picked = selectedTargetKey
        ? (forgeRoi.targets.find((t) => t.key === selectedTargetKey) || forgeRoi.fastestTarget || forgeRoi.targets[0])
        : (forgeRoi.fastestTarget || forgeRoi.targets[0])
      if (picked) {
        const eta = picked.etaWithInv.status !== 'unknown' ? picked.etaWithInv : picked.etaNoInv
        primaryEta = {
          targetKey: picked.key,
          targetName: picked.name,
          forgeCostNoInv: picked.forgeCostNoInv,
          forgeCostWithInv: picked.forgeCostWithInv,
          roiPct: picked.roiPct,
          verdict: picked.verdict,
          ...eta,
        }
      }
    }

    return {
      timeframe: summary.timeframe,
      presets: TIMEFRAME_PRESETS,
      points: curPoints,
      adoptedSibling: ledger.adoptedSibling,
      source: ledger.sourceState(),
      ledgerPage: ledger.ledgerPageState(),
      chart,
      summary,
      rolling,
      daily,
      recentChanges,
      categories,
      portfolio,
      netWorth,
      netWorthSeries,
      forgeRoi,
      primaryEta,
    }
  }

  return Object.assign(ledger, {
    setTimeframe,
    getTimeframe,
    getViewModel,
  })
}
