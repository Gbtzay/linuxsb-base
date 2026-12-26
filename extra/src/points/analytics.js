/**
 * 100x Columnar Points Analytics Engine for linuxsb-extra.
 *
 * Performance architecture:
 * - Backed by columnar TypedArrays (`PointsSeriesBuffer`, `LedgerEventBuffer`).
 * - Strict O(1) amortized incremental appends (rolling EMA7/EMA30, SMA7/SMA30,
 *   7d/30d/90d sliding time-windows via advancing two-pointer heads + prefix sums,
 *   running peak/min/drawdown).
 * - O(log N) timeframe slicing + O(1) prefix-sum range queries guaranteeing the exact
 *   telescoping identity: `inflow - outflow === endPoints - startPoints`.
 * - Lazy bottom-up TypedArray Segment Tree for O(log N) exact arbitrary-range
 *   min / max / maxDrawdown / maxDrawdownPct queries.
 * - O(K) single-pass daily OHLC/cashflow bucketing & O(log N + 8) category cashflow.
 * - Title-portfolio valuation (`inventory × live quotes`), net worth time-series,
 *   Days-to-UR-Target ETA, and Forge-ROI analytics.
 */

import {
  RARITY_BY_CODE,
  RARITY_COUNT,
  RARITY_LABEL,
  createPointsSeriesBuffer,
  encodeRarity,
  ensurePointsSeriesCapacity,
  finiteNumber,
  growTypedArray,
  lowerBoundF64,
  nextPow2,
  splitKey,
  upperBoundF64,
} from '../contracts.js'
import {
  POINTS_CATEGORY_COUNT,
  POINTS_CATEGORY_LABELS,
  POINTS_CATEGORY_NAMES,
} from './parser.js'

export const DAY_MS = 86400e3
export const MERGE_WINDOW_MS = 12 * 3600e3

export const TIMEFRAME_PRESETS = Object.freeze(['7d', '30d', '90d', '365d', 'all'])

export function timeframeToDays(timeframe) {
  if (timeframe === '90d') return 90
  if (timeframe === '30d') return 30
  if (timeframe === '7d') return 7
  if (timeframe === '365d') return 365
  if (timeframe === 'all' || timeframe === 'ALL' || timeframe == null || timeframe === '' || timeframe === 0) {
    return Infinity
  }
  if (typeof timeframe === 'number') {
    if (!Number.isFinite(timeframe) || timeframe <= 0) return Infinity
    return timeframe
  }
  const s = String(timeframe).trim().toLowerCase()
  if (s === 'all' || s === 'max') return Infinity
  const m = /^(\d+(?:\.\d+)?)\s*d?$/.exec(s)
  if (m) {
    const d = Number(m[1])
    return Number.isFinite(d) && d > 0 ? d : Infinity
  }
  return 90
}

/* ── Raw PointsSeriesBuffer Operations ───────────────────────────────────── */

export function rebuildPointsPrefixes(buf) {
  const n = buf.length
  let inflow = 0
  let outflow = 0
  let peak = -Infinity
  for (let i = 0; i < n; i++) {
    const p = buf.points[i]
    const d = i === 0 ? 0 : p - buf.points[i - 1]
    buf.delta[i] = d
    if (d > 0) inflow += d
    else if (d < 0) outflow += -d
    if (p > peak) peak = p
    buf.prefixInflow[i] = inflow
    buf.prefixOutflow[i] = outflow
    buf.runningPeak[i] = peak
  }
  return buf
}

/**
 * Append a point `(ts, points)` into a raw `PointsSeriesBuffer` with optional 12h same-value merge
 * and `keepDays` retention pruning (exact parity with `plugins/points-ledger.user.js`).
 */
export function appendPointsSample(buf, ts, points, { mergeMs = MERGE_WINDOW_MS, keepDays = 0, now = null } = {}) {
  const t = finiteNumber(ts)
  const p = finiteNumber(points)
  if (t === null || p === null) return { added: false, merged: false, index: -1, pruned: 0 }

  const n = buf.length
  if (n > 0) {
    const lastIdx = n - 1
    const lastTs = buf.ts[lastIdx]
    const lastP = buf.points[lastIdx]

    // Fast in-order path (O(1))
    if (t >= lastTs) {
      if (mergeMs > 0 && lastP === p && (t - lastTs) < mergeMs) {
        buf.ts[lastIdx] = t > lastTs ? t : lastTs
        const pruned = keepDays > 0 ? prunePointsBefore(buf, (now ?? t) - keepDays * DAY_MS) : 0
        return { added: false, merged: true, index: buf.length - 1, pruned }
      }
      ensurePointsSeriesCapacity(buf, n + 1)
      const d = p - lastP
      buf.ts[n] = t
      buf.points[n] = p
      buf.delta[n] = d
      buf.prefixInflow[n] = buf.prefixInflow[lastIdx] + (d > 0 ? d : 0)
      buf.prefixOutflow[n] = buf.prefixOutflow[lastIdx] + (d < 0 ? -d : 0)
      const prevPeak = buf.runningPeak[lastIdx]
      buf.runningPeak[n] = p > prevPeak ? p : prevPeak
      buf.length = n + 1
      const pruned = keepDays > 0 ? prunePointsBefore(buf, (now ?? t) - keepDays * DAY_MS) : 0
      return { added: true, merged: false, index: buf.length - 1, pruned }
    }

    // Rare out-of-order insert
    const pos = upperBoundF64(buf.ts, n, t)
    ensurePointsSeriesCapacity(buf, n + 1)
    buf.ts.copyWithin(pos + 1, pos, n)
    buf.points.copyWithin(pos + 1, pos, n)
    buf.ts[pos] = t
    buf.points[pos] = p
    buf.length = n + 1
    rebuildPointsPrefixes(buf)
    const pruned = keepDays > 0 ? prunePointsBefore(buf, (now ?? buf.ts[buf.length - 1]) - keepDays * DAY_MS) : 0
    return { added: true, merged: false, index: Math.max(0, pos - pruned), pruned }
  }

  // First point
  ensurePointsSeriesCapacity(buf, 1)
  buf.ts[0] = t
  buf.points[0] = p
  buf.delta[0] = 0
  buf.prefixInflow[0] = 0
  buf.prefixOutflow[0] = 0
  buf.runningPeak[0] = p
  buf.length = 1
  return { added: true, merged: false, index: 0, pruned: 0 }
}

/** Drop entries with `ts < cutoffTs` in-place and rebase prefix sums. */
export function prunePointsBefore(buf, cutoffTs) {
  const n = buf.length
  if (n === 0 || !Number.isFinite(cutoffTs)) return 0
  const cut = lowerBoundF64(buf.ts, n, cutoffTs)
  if (cut <= 0) return 0
  if (cut >= n) {
    buf.length = 0
    return n
  }
  const keep = n - cut
  buf.ts.copyWithin(0, cut, n)
  buf.points.copyWithin(0, cut, n)
  buf.length = keep
  rebuildPointsPrefixes(buf)
  return cut
}

/* ── Pure Columnar Rolling Indicators & Prefix Range Queries ─────────────── */

/**
 * O(1) prefix-sum range query on any raw `PointsSeriesBuffer` over `[startIdx, endIdx)`.
 * Exact telescoping identity: `inflow - outflow === endPoints - startPoints`.
 */
export function queryPointsPrefixRange(buf, startIdx = 0, endIdx = buf?.length ?? 0) {
  const len = buf ? buf.length : 0
  const lo = Math.max(0, startIdx | 0)
  const hiExcl = Math.min(len, endIdx | 0)
  const count = hiExcl - lo
  if (count <= 0) {
    return {
      startIdx: lo,
      endIdx: lo,
      count: 0,
      startTs: null,
      endTs: null,
      spanMs: 0,
      spanDays: 0,
      startPoints: null,
      endPoints: null,
      netDelta: 0,
      netChangePct: null,
      inflow: 0,
      outflow: 0,
      turnover: 0,
      savingsRate: null,
      earnRatePerDay: 0,
      burnRatePerDay: 0,
      netRatePerDay: 0,
    }
  }
  const hi = hiExcl - 1
  const startTs = buf.ts[lo]
  const endTs = buf.ts[hi]
  const spanMs = endTs > startTs ? endTs - startTs : 0
  const spanDays = spanMs / DAY_MS
  const startPoints = buf.points[lo]
  const endPoints = buf.points[hi]
  const netDelta = endPoints - startPoints
  const inflow = buf.prefixInflow[hi] - buf.prefixInflow[lo]
  const outflow = buf.prefixOutflow[hi] - buf.prefixOutflow[lo]
  const turnover = inflow + outflow
  return {
    startIdx: lo,
    endIdx: hiExcl,
    count,
    startTs,
    endTs,
    spanMs,
    spanDays,
    startPoints,
    endPoints,
    netDelta,
    netChangePct: startPoints > 0 ? (netDelta / startPoints) * 100 : (endPoints === startPoints ? 0 : null),
    inflow,
    outflow,
    turnover,
    savingsRate: inflow > 0 ? (inflow - outflow) / inflow : null,
    earnRatePerDay: spanDays > 0 ? inflow / spanDays : 0,
    burnRatePerDay: spanDays > 0 ? outflow / spanDays : 0,
    netRatePerDay: spanDays > 0 ? netDelta / spanDays : 0,
  }
}

/**
 * O(N) sliding-sum rolling Simple Moving Average into `Float64Array` (zero `.slice()` allocations).
 * `partial=true` averages available samples during warmup `[0..window-1]`; `false` emits `NaN`.
 */
export function computeRollingSMA(values, length, window = 7, out = null, { partial = true } = {}) {
  const n = Math.max(0, Math.min(length | 0, values?.length ?? 0))
  const w = Math.max(1, window | 0)
  const dst = out && out.length >= n ? out : new Float64Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    sum += values[i]
    if (i >= w) {
      sum -= values[i - w]
      dst[i] = sum / w
    } else if (i === w - 1) {
      dst[i] = sum / w
    } else {
      dst[i] = partial ? sum / (i + 1) : NaN
    }
  }
  return dst
}

/** O(N) Exponential Moving Average into `Float64Array` (zero allocations). */
export function computeRollingEMA(values, length, window = 7, out = null) {
  const n = Math.max(0, Math.min(length | 0, values?.length ?? 0))
  const w = Math.max(1, window | 0)
  const dst = out && out.length >= n ? out : new Float64Array(n)
  if (n === 0) return dst
  const alpha = 2 / (w + 1)
  const oneMinus = 1 - alpha
  let ema = values[0]
  dst[0] = ema
  for (let i = 1; i < n; i++) {
    ema = values[i] * alpha + ema * oneMinus
    dst[i] = ema
  }
  return dst
}

/** Zero-allocation tight-loop extrema & drawdown over `[startIdx, endIdx)`. */
export function computeRangeDrawdown(pointsArr, startIdx = 0, endIdx = pointsArr?.length ?? 0) {
  const lo = Math.max(0, startIdx | 0)
  const hi = Math.min(pointsArr?.length ?? 0, endIdx | 0)
  if (hi <= lo) {
    return {
      min: null,
      max: null,
      maxDrawdown: 0,
      maxDrawdownPct: 0,
      currentDrawdown: 0,
      currentDrawdownPct: 0,
      peakIdx: -1,
      troughIdx: -1,
    }
  }
  let min = pointsArr[lo]
  let max = pointsArr[lo]
  let peak = pointsArr[lo]
  let peakIdx = lo
  let troughIdx = lo
  let maxDD = 0
  let maxDDPct = 0

  for (let i = lo + 1; i < hi; i++) {
    const v = pointsArr[i]
    if (v < min) {
      min = v
      troughIdx = i
    }
    if (v > max) {
      max = v
      peakIdx = i
    }
    if (v > peak) {
      peak = v
    } else {
      const dd = peak - v
      if (dd > maxDD) maxDD = dd
      if (peak > 0) {
        const ddPct = dd / peak
        if (ddPct > maxDDPct) maxDDPct = ddPct
      }
    }
  }

  const last = pointsArr[hi - 1]
  const currentDrawdown = peak > last ? peak - last : 0
  const currentDrawdownPct = peak > 0 ? currentDrawdown / peak : 0
  return {
    min,
    max,
    maxDrawdown: maxDD,
    maxDrawdownPct: maxDDPct,
    currentDrawdown,
    currentDrawdownPct,
    peakIdx,
    troughIdx,
  }
}

/**
 * Single-pass O(K) daily OHLC + netDelta + inflow/outflow columnar aggregation.
 */
export function aggregateDailyBuckets(buf, startIdx = 0, endIdx = buf?.length ?? 0, { utc = false } = {}) {
  const lo = Math.max(0, startIdx | 0)
  const hi = Math.min(buf?.length ?? 0, endIdx | 0)
  const count = hi - lo
  if (count <= 0) {
    return {
      length: 0,
      dayTs: new Float64Array(0),
      open: new Float64Array(0),
      high: new Float64Array(0),
      low: new Float64Array(0),
      close: new Float64Array(0),
      netDelta: new Float64Array(0),
      inflow: new Float64Array(0),
      outflow: new Float64Array(0),
      samples: new Uint32Array(0),
    }
  }

  const tzOffsetMs = utc ? 0 : new Date(buf.ts[lo]).getTimezoneOffset() * 60e3
  const dayFloor = (ts) => Math.floor((ts - tzOffsetMs) / DAY_MS) * DAY_MS + tzOffsetMs

  // Upper bound on unique days is min(count, daySpan + 2)
  const spanDaysEst = Math.floor((buf.ts[hi - 1] - buf.ts[lo]) / DAY_MS) + 2
  const initCap = Math.max(16, Math.min(count, Math.max(16, spanDaysEst)))

  let dayTs = new Float64Array(initCap)
  let open = new Float64Array(initCap)
  let high = new Float64Array(initCap)
  let low = new Float64Array(initCap)
  let close = new Float64Array(initCap)
  let netDelta = new Float64Array(initCap)
  let inflow = new Float64Array(initCap)
  let outflow = new Float64Array(initCap)
  let samples = new Uint32Array(initCap)

  let cap = initCap
  let dLen = 0
  let curDay = -Infinity
  let curIdx = -1
  let prevP = buf.points[lo]

  for (let i = lo; i < hi; i++) {
    const t = buf.ts[i]
    const p = buf.points[i]
    const dKey = dayFloor(t)
    const stepDelta = i === lo ? 0 : p - prevP
    prevP = p

    if (dKey !== curDay) {
      if (dLen >= cap) {
        cap *= 2
        dayTs = growTypedArray(dayTs, cap)
        open = growTypedArray(open, cap)
        high = growTypedArray(high, cap)
        low = growTypedArray(low, cap)
        close = growTypedArray(close, cap)
        netDelta = growTypedArray(netDelta, cap)
        inflow = growTypedArray(inflow, cap)
        outflow = growTypedArray(outflow, cap)
        samples = growTypedArray(samples, cap)
      }
      curIdx = dLen++
      curDay = dKey
      dayTs[curIdx] = dKey
      open[curIdx] = p
      high[curIdx] = p
      low[curIdx] = p
      close[curIdx] = p
      inflow[curIdx] = stepDelta > 0 ? stepDelta : 0
      outflow[curIdx] = stepDelta < 0 ? -stepDelta : 0
      samples[curIdx] = 1
    } else {
      if (p > high[curIdx]) high[curIdx] = p
      if (p < low[curIdx]) low[curIdx] = p
      close[curIdx] = p
      if (stepDelta > 0) inflow[curIdx] += stepDelta
      else if (stepDelta < 0) outflow[curIdx] += -stepDelta
      samples[curIdx] += 1
    }
  }

  for (let k = 0; k < dLen; k++) {
    netDelta[k] = k === 0 ? close[0] - open[0] : close[k] - close[k - 1]
  }

  return {
    length: dLen,
    dayTs: dayTs.subarray(0, dLen),
    open: open.subarray(0, dLen),
    high: high.subarray(0, dLen),
    low: low.subarray(0, dLen),
    close: close.subarray(0, dLen),
    netDelta: netDelta.subarray(0, dLen),
    inflow: inflow.subarray(0, dLen),
    outflow: outflow.subarray(0, dLen),
    samples: samples.subarray(0, dLen),
  }
}

/** O(limit) reverse scan for recent non-zero balance deltas (legacy parity). */
export function getRecentChanges(buf, limit = 5, startIdx = 0, endIdx = buf?.length ?? 0) {
  if (!buf || buf.length < 2) return []
  const lo = Math.max(0, startIdx | 0)
  const hi = Math.min(buf.length, endIdx | 0)
  const maxOut = Math.max(0, limit | 0)
  if (hi - lo < 2 || maxOut === 0) return []
  const out = []
  for (let i = hi - 1; i > lo && out.length < maxOut; i--) {
    const d = buf.points[i] - buf.points[i - 1]
    if (d !== 0) {
      out.push({
        t: buf.ts[i],
        delta: d,
        d,
        prev: buf.points[i - 1],
        next: buf.points[i],
      })
    }
  }
  return out
}

/** Binary search in ascending Float64Array slice `[lo, hi)` for first index `>= target`. */
function lowerBoundRangeF64(arr, lo, hi, target) {
  let l = lo
  let r = hi
  while (l < r) {
    const mid = (l + r) >>> 1
    if (arr[mid] < target) l = mid + 1
    else r = mid
  }
  return l
}

/** Binary search in ascending Float64Array slice `[lo, hi)` for first index `> target`. */
function upperBoundRangeF64(arr, lo, hi, target) {
  let l = lo
  let r = hi
  while (l < r) {
    const mid = (l + r) >>> 1
    if (arr[mid] <= target) l = mid + 1
    else r = mid
  }
  return l
}

/* ── Indexed Columnar Points Analytics Engine (O(1) Incremental & O(log N) Range) */

export class PointsAnalyticsIndex {
  constructor(initialBuffer = null) {
    this._buf = initialBuffer || createPointsSeriesBuffer(256)
    this._head = 0
    const cap = this._buf.capacity
    this.prefixPoints = new Float64Array(cap)
    this.prefixShiftedSq = new Float64Array(cap)
    this.prefixPosCount = new Uint32Array(cap)
    this.prefixNegCount = new Uint32Array(cap)
    this.runningMin = new Float64Array(cap)
    this.runningMaxDrawdown = new Float64Array(cap)
    this.runningMaxDrawdownPct = new Float64Array(cap)
    this.ema7 = new Float64Array(cap)
    this.ema30 = new Float64Array(cap)

    this._basePoint = 0
    this._allNonNeg = true
    this._head7d = 0
    this._head30d = 0
    this._head90d = 0
    this._version = 0

    // Lazy TypedArray segment tree for O(log N) arbitrary-range min/max/drawdown
    this._segBuiltVersion = -1
    this._segBase = 0
    this._segSize = 0
    this._segMin = null
    this._segMax = null
    this._segDD = null
    this._segDDPct = null
    // Zero-alloc scratch outputs for _querySegRange
    this._qMin = null
    this._qMax = null
    this._qDD = 0
    this._qDDPct = 0
    this._qCurDD = 0
    this._qCurDDPct = 0

    // Tiny timeframe query cache
    this._tfCacheVersion = -1
    this._tfCache = new Map()

    if (this._buf.length > 0) {
      this.rebuild()
    }
  }

  /**
   * Compacted contiguous `PointsSeriesBuffer` starting at index 0.
   * Lazily compacts dead retention prefix only when external code reads `.buffer`.
   */
  get buffer() {
    if (this._head > 0) this.compact()
    return this._buf
  }

  set buffer(v) {
    this._buf = v || createPointsSeriesBuffer(256)
    this._head = 0
  }

  /** Zero-copy backing buffer (active slice is `[headOffset, rawBuffer.length)`). */
  get rawBuffer() {
    return this._buf
  }

  get headOffset() {
    return this._head
  }

  get length() {
    return this._buf.length - this._head
  }

  get lastTs() {
    const n = this._buf.length
    return n > this._head ? this._buf.ts[n - 1] : null
  }

  get lastPoints() {
    const n = this._buf.length
    return n > this._head ? this._buf.points[n - 1] : null
  }

  get version() {
    return this._version
  }

  _ensureAuxCapacity(needed) {
    if (needed <= this.prefixPoints.length) return
    const nextCap = Math.max(needed, this.prefixPoints.length * 2, this._buf.capacity)
    this.prefixPoints = growTypedArray(this.prefixPoints, nextCap)
    this.prefixShiftedSq = growTypedArray(this.prefixShiftedSq, nextCap)
    this.prefixPosCount = growTypedArray(this.prefixPosCount, nextCap)
    this.prefixNegCount = growTypedArray(this.prefixNegCount, nextCap)
    this.runningMin = growTypedArray(this.runningMin, nextCap)
    this.runningMaxDrawdown = growTypedArray(this.runningMaxDrawdown, nextCap)
    this.runningMaxDrawdownPct = growTypedArray(this.runningMaxDrawdownPct, nextCap)
    this.ema7 = growTypedArray(this.ema7, nextCap)
    this.ema30 = growTypedArray(this.ema30, nextCap)
  }

  _invalidateCache() {
    this._version++
    if (this._tfCache.size > 0) this._tfCache.clear()
    this._tfCacheVersion = this._version
  }

  _advanceHeads(latestTs) {
    const n = this._buf.length
    const ts = this._buf.ts
    const cut7 = latestTs - 7 * DAY_MS
    const cut30 = latestTs - 30 * DAY_MS
    const cut90 = latestTs - 90 * DAY_MS
    let h7 = this._head7d < this._head ? this._head : this._head7d
    let h30 = this._head30d < this._head ? this._head : this._head30d
    let h90 = this._head90d < this._head ? this._head : this._head90d
    while (h7 + 1 < n && ts[h7] < cut7) h7++
    while (h30 + 1 < n && ts[h30] < cut30) h30++
    while (h90 + 1 < n && ts[h90] < cut90) h90++
    this._head7d = h7
    this._head30d = h30
    this._head90d = h90
  }

  /** Physically compact dead retention prefix `[0, _head)` in-place and re-index. */
  compact() {
    const head = this._head
    if (head <= 0) return 0
    const buf = this._buf
    const len = buf.length
    const keep = len - head
    if (keep <= 0) {
      buf.length = 0
      this._head = 0
      this.rebuild()
      return head
    }
    buf.ts.copyWithin(0, head, len)
    buf.points.copyWithin(0, head, len)
    buf.length = keep
    this._head = 0
    this.rebuild()
    return head
  }

  /** Rebuild all auxiliary O(1) prefix, EMA, drawdown, and window-head columns in one tight pass. */
  rebuild() {
    const buf = this._buf
    if (this._head > 0) {
      const keep = buf.length - this._head
      if (keep > 0) {
        buf.ts.copyWithin(0, this._head, buf.length)
        buf.points.copyWithin(0, this._head, buf.length)
        buf.length = keep
      } else {
        buf.length = 0
      }
      this._head = 0
    }
    const n = buf.length
    this._ensureAuxCapacity(Math.max(16, buf.capacity))
    this._head7d = 0
    this._head30d = 0
    this._head90d = 0
    this._allNonNeg = true

    if (n === 0) {
      this._basePoint = 0
      this._invalidateCache()
      return this
    }

    const alpha7 = 2 / 8
    const oneMinus7 = 1 - alpha7
    const alpha30 = 2 / 31
    const oneMinus30 = 1 - alpha30

    const base = buf.points[0]
    this._basePoint = base
    let inflow = 0
    let outflow = 0
    let sumP = 0
    let sumSq = 0
    let posCnt = 0
    let negCnt = 0
    let peak = -Infinity
    let minVal = Infinity
    let maxDD = 0
    let maxDDPct = 0
    let e7 = base
    let e30 = base

    for (let i = 0; i < n; i++) {
      const p = buf.points[i]
      if (p < 0) this._allNonNeg = false
      const d = i === 0 ? 0 : p - buf.points[i - 1]
      buf.delta[i] = d
      if (d > 0) {
        inflow += d
        posCnt++
      } else if (d < 0) {
        outflow += -d
        negCnt++
      }
      if (p > peak) peak = p
      if (p < minVal) minVal = p
      const dd = peak - p
      if (dd > maxDD) maxDD = dd
      if (peak > 0) {
        const ddPct = dd / peak
        if (ddPct > maxDDPct) maxDDPct = ddPct
      }

      sumP += p
      const shifted = p - base
      sumSq += shifted * shifted

      if (i > 0) {
        e7 = p * alpha7 + e7 * oneMinus7
        e30 = p * alpha30 + e30 * oneMinus30
      }

      buf.prefixInflow[i] = inflow
      buf.prefixOutflow[i] = outflow
      buf.runningPeak[i] = peak
      this.prefixPoints[i] = sumP
      this.prefixShiftedSq[i] = sumSq
      this.prefixPosCount[i] = posCnt
      this.prefixNegCount[i] = negCnt
      this.runningMin[i] = minVal
      this.runningMaxDrawdown[i] = maxDD
      this.runningMaxDrawdownPct[i] = maxDDPct
      this.ema7[i] = e7
      this.ema30[i] = e30
    }

    this._advanceHeads(buf.ts[n - 1])
    this._invalidateCache()
    return this
  }

  /** Replace underlying buffer and re-index in one pass. */
  loadBuffer(pointsBuffer) {
    this._buf = pointsBuffer || createPointsSeriesBuffer(256)
    this._head = 0
    return this.rebuild()
  }

  /** Load or replace from legacy `[{ t, p }]` array. */
  loadLegacySeries(series) {
    const arr = Array.isArray(series) ? series : []
    const clean = []
    for (let i = 0; i < arr.length; i++) {
      const row = arr[i]
      const t = finiteNumber(row?.t)
      const p = finiteNumber(row?.p)
      if (t !== null && p !== null) clean.push({ t, p })
    }
    clean.sort((a, b) => a.t - b.t)
    const buf = this._buf
    this._head = 0
    ensurePointsSeriesCapacity(buf, Math.max(16, clean.length))
    for (let i = 0; i < clean.length; i++) {
      buf.ts[i] = clean[i].t
      buf.points[i] = clean[i].p
    }
    buf.length = clean.length
    return this.rebuild()
  }

  /**
   * Merge an external series (e.g. sibling `points-ledger:series`) into current buffer
   * without losing newer local points or duplicating timestamps.
   */
  mergeLegacySeries(series, { mergeMs = MERGE_WINDOW_MS } = {}) {
    if (!Array.isArray(series) || series.length === 0) return false
    const buf = this._buf
    const start = this._head
    const end = buf.length
    // Fast path: if empty, direct load
    if (end <= start) {
      this.loadLegacySeries(series)
      return this.length > 0
    }

    // Fast path: check if external series is strictly newer tail
    let allNewer = true
    const lastTs = buf.ts[end - 1]
    for (let i = 0; i < series.length; i++) {
      const t = finiteNumber(series[i]?.t)
      if (t !== null && t < lastTs) { allNewer = false; break }
    }
    if (allNewer) {
      let changed = false
      for (let i = 0; i < series.length; i++) {
        const res = this.append(series[i]?.t, series[i]?.p, { mergeMs })
        if (res.added || res.merged) changed = true
      }
      return changed
    }

    // General two-way merge by timestamp (dedupe exact timestamp, prefer incoming on tie)
    const combined = new Map()
    for (let i = start; i < end; i++) {
      combined.set(buf.ts[i], buf.points[i])
    }
    let changed = false
    for (let i = 0; i < series.length; i++) {
      const t = finiteNumber(series[i]?.t)
      const p = finiteNumber(series[i]?.p)
      if (t === null || p === null) continue
      if (combined.get(t) !== p) changed = true
      combined.set(t, p)
    }
    if (!changed && combined.size === end - start) return false

    const entries = Array.from(combined.entries()).sort((a, b) => a[0] - b[0])
    this._head = 0
    ensurePointsSeriesCapacity(buf, Math.max(16, entries.length))
    for (let i = 0; i < entries.length; i++) {
      buf.ts[i] = entries[i][0]
      buf.points[i] = entries[i][1]
    }
    buf.length = entries.length
    this.rebuild()
    return true
  }

  /**
   * Amortized-O(1) logical retention pruning: advances `_head` without shifting arrays
   * on every tick, and physically compacts only when dead prefix >= 2x live length.
   */
  _pruneLogical(cutoffTs) {
    const buf = this._buf
    const len = buf.length
    const h = this._head
    if (h >= len || !Number.isFinite(cutoffTs)) return 0
    const ts = buf.ts
    if (ts[h] >= cutoffTs) return 0

    let cut = h
    if (h + 4 < len && ts[h + 4] >= cutoffTs) {
      while (cut < len && ts[cut] < cutoffTs) cut++
    } else {
      cut = lowerBoundRangeF64(ts, h, len, cutoffTs)
    }
    const pruned = cut - h
    if (pruned <= 0) return 0

    if (cut >= len) {
      buf.length = 0
      this._head = 0
      this._head7d = 0
      this._head30d = 0
      this._head90d = 0
      return pruned
    }

    this._head = cut
    if (this._head7d < cut) this._head7d = cut
    if (this._head30d < cut) this._head30d = cut
    if (this._head90d < cut) this._head90d = cut

    const live = len - cut
    if (cut >= 1024 && cut >= (live << 1)) {
      this.compact()
    }
    return pruned
  }

  /**
   * Strict O(1) amortized incremental append (updates all prefix sums, EMAs,
   * running drawdown, sliding 7d/30d/90d heads, and sliding keepDays retention in O(1) amortized).
   */
  append(ts, points, opts = null) {
    const t = typeof ts === 'number' ? (Number.isFinite(ts) ? ts : null) : finiteNumber(ts)
    const p = typeof points === 'number' ? (Number.isFinite(points) ? points : null) : finiteNumber(points)
    if (t === null || p === null) return { added: false, merged: false, index: -1, pruned: 0 }

    const mergeMs = opts && opts.mergeMs !== undefined ? opts.mergeMs : MERGE_WINDOW_MS
    const keepDays = opts && opts.keepDays !== undefined ? opts.keepDays : 0
    const now = opts && opts.now !== undefined ? opts.now : null

    const buf = this._buf
    let n = buf.length
    const liveLen = n - this._head

    if (liveLen <= 0) {
      this._head = 0
      buf.length = 0
      ensurePointsSeriesCapacity(buf, 1)
      this._ensureAuxCapacity(buf.capacity)
      buf.ts[0] = t
      buf.points[0] = p
      buf.delta[0] = 0
      buf.prefixInflow[0] = 0
      buf.prefixOutflow[0] = 0
      buf.runningPeak[0] = p
      buf.length = 1

      this._basePoint = p
      this._allNonNeg = p >= 0
      this.prefixPoints[0] = p
      this.prefixShiftedSq[0] = 0
      this.prefixPosCount[0] = 0
      this.prefixNegCount[0] = 0
      this.runningMin[0] = p
      this.runningMaxDrawdown[0] = 0
      this.runningMaxDrawdownPct[0] = 0
      this.ema7[0] = p
      this.ema30[0] = p
      this._head7d = 0
      this._head30d = 0
      this._head90d = 0
      this._version++
      return { added: true, merged: false, index: 0, pruned: 0 }
    }

    let lastIdx = n - 1
    const lastTs = buf.ts[lastIdx]
    const lastP = buf.points[lastIdx]

    if (t >= lastTs) {
      if (mergeMs > 0 && lastP === p && (t - lastTs) < mergeMs) {
        buf.ts[lastIdx] = t > lastTs ? t : lastTs
        this._advanceHeads(buf.ts[lastIdx])
        const pruned = keepDays > 0 ? this._pruneLogical((now ?? t) - keepDays * DAY_MS) : 0
        this._version++
        return { added: false, merged: true, index: (buf.length - this._head) - 1, pruned }
      }

      if (n >= buf.capacity) {
        if (this._head >= 512 && this._head >= (buf.capacity >>> 1)) {
          this.compact()
          n = buf.length
          lastIdx = n - 1
        } else {
          ensurePointsSeriesCapacity(buf, n + 1)
          this._ensureAuxCapacity(buf.capacity)
        }
      }

      const d = p - lastP
      if (p < 0) this._allNonNeg = false
      buf.ts[n] = t
      buf.points[n] = p
      buf.delta[n] = d
      buf.prefixInflow[n] = buf.prefixInflow[lastIdx] + (d > 0 ? d : 0)
      buf.prefixOutflow[n] = buf.prefixOutflow[lastIdx] + (d < 0 ? -d : 0)
      const prevPeak = buf.runningPeak[lastIdx]
      const peak = p > prevPeak ? p : prevPeak
      buf.runningPeak[n] = peak
      buf.length = n + 1

      const shifted = p - this._basePoint
      this.prefixPoints[n] = this.prefixPoints[lastIdx] + p
      this.prefixShiftedSq[n] = this.prefixShiftedSq[lastIdx] + shifted * shifted
      this.prefixPosCount[n] = this.prefixPosCount[lastIdx] + (d > 0 ? 1 : 0)
      this.prefixNegCount[n] = this.prefixNegCount[lastIdx] + (d < 0 ? 1 : 0)
      const prevMin = this.runningMin[lastIdx]
      this.runningMin[n] = p < prevMin ? p : prevMin

      const dd = peak - p
      const prevMaxDD = this.runningMaxDrawdown[lastIdx]
      this.runningMaxDrawdown[n] = dd > prevMaxDD ? dd : prevMaxDD
      const prevMaxDDPct = this.runningMaxDrawdownPct[lastIdx]
      const ddPct = peak > 0 ? dd / peak : 0
      this.runningMaxDrawdownPct[n] = ddPct > prevMaxDDPct ? ddPct : prevMaxDDPct

      this.ema7[n] = p * 0.25 + this.ema7[lastIdx] * 0.75
      this.ema30[n] = p * (2 / 31) + this.ema30[lastIdx] * (29 / 31)

      this._advanceHeads(t)
      const pruned = keepDays > 0 ? this._pruneLogical((now ?? t) - keepDays * DAY_MS) : 0
      this._version++
      return { added: true, merged: false, index: (buf.length - this._head) - 1, pruned }
    }

    // Rare out-of-order insertion
    if (this._head > 0) this.compact()
    const res = appendPointsSample(buf, t, p, { mergeMs: 0, keepDays: 0 })
    this.rebuild()
    const pruned = keepDays > 0 ? this.pruneBefore((now ?? buf.ts[buf.length - 1]) - keepDays * DAY_MS) : 0
    return { added: res.added, merged: false, index: Math.max(0, res.index - pruned), pruned }
  }

  pruneBefore(cutoffTs) {
    const pruned = this._pruneLogical(cutoffTs)
    if (pruned > 0) this._version++
    return pruned
  }

  /**
   * Lazy bottom-up TypedArray segment tree covering live `[this._head, this._buf.length)`
   * for O(log N) exact arbitrary-range min/max/drawdown.
   */
  _ensureSegTree() {
    if (this._segBuiltVersion === this._version) return
    const base = this._head
    const live = this._buf.length - base
    const size = nextPow2(Math.max(2, live))
    if (!this._segMin || this._segSize < size) {
      this._segMin = new Float64Array(size * 2)
      this._segMax = new Float64Array(size * 2)
      this._segDD = new Float64Array(size * 2)
      this._segDDPct = new Float64Array(size * 2)
    }
    this._segBase = base
    this._segSize = size
    const tMin = this._segMin
    const tMax = this._segMax
    const tDD = this._segDD
    const tDDPct = this._segDDPct
    const pts = this._buf.points

    for (let i = 0; i < live; i++) {
      const v = pts[base + i]
      const leaf = size + i
      tMin[leaf] = v
      tMax[leaf] = v
      tDD[leaf] = 0
      tDDPct[leaf] = 0
    }
    for (let i = live; i < size; i++) {
      const leaf = size + i
      tMin[leaf] = Infinity
      tMax[leaf] = -Infinity
      tDD[leaf] = 0
      tDDPct[leaf] = 0
    }
    for (let i = size - 1; i >= 1; i--) {
      const lc = i << 1
      const rc = lc | 1
      const lMin = tMin[lc]
      const lMax = tMax[lc]
      const rMin = tMin[rc]
      const rMax = tMax[rc]
      tMin[i] = lMin < rMin ? lMin : rMin
      tMax[i] = lMax > rMax ? lMax : rMax

      let dd = tDD[lc] > tDD[rc] ? tDD[lc] : tDD[rc]
      let ddPct = tDDPct[lc] > tDDPct[rc] ? tDDPct[lc] : tDDPct[rc]
      if (lMax > -Infinity && rMin < Infinity) {
        const cross = lMax - rMin
        if (cross > dd) dd = cross
        if (lMax > 0) {
          const crossPct = cross / lMax
          if (crossPct > ddPct) ddPct = crossPct
        }
      }
      tDD[i] = dd
      tDDPct[i] = ddPct
    }
    this._segBuiltVersion = this._version
  }

  /** Query physical range `[pStart, pEnd)` where `this._head <= pStart < pEnd <= this._buf.length`. */
  _querySegRange(pStart, pEnd) {
    this._ensureSegTree()
    const base = this._segBase
    const size = this._segSize
    const tMin = this._segMin
    const tMax = this._segMax
    const tDD = this._segDD
    const tDDPct = this._segDDPct

    let l = (pStart - base) + size
    let r = (pEnd - base) + size
    let hasL = false
    let lMin = Infinity
    let lMax = -Infinity
    let lDD = 0
    let lDDPct = 0
    let hasR = false
    let rMin = Infinity
    let rMax = -Infinity
    let rDD = 0
    let rDDPct = 0

    while (l < r) {
      if (l & 1) {
        const nMin = tMin[l]
        const nMax = tMax[l]
        const nDD = tDD[l]
        const nDDPct = tDDPct[l]
        if (!hasL) {
          hasL = true
          lMin = nMin
          lMax = nMax
          lDD = nDD
          lDDPct = nDDPct
        } else {
          const cross = lMax - nMin
          if (cross > lDD) lDD = cross
          if (nDD > lDD) lDD = nDD
          if (lMax > 0) {
            const crossPct = cross / lMax
            if (crossPct > lDDPct) lDDPct = crossPct
          }
          if (nDDPct > lDDPct) lDDPct = nDDPct
          if (nMin < lMin) lMin = nMin
          if (nMax > lMax) lMax = nMax
        }
        l++
      }
      if (r & 1) {
        --r
        const nMin = tMin[r]
        const nMax = tMax[r]
        const nDD = tDD[r]
        const nDDPct = tDDPct[r]
        if (!hasR) {
          hasR = true
          rMin = nMin
          rMax = nMax
          rDD = nDD
          rDDPct = nDDPct
        } else {
          const cross = nMax - rMin
          let dd = nDD > rDD ? nDD : rDD
          if (cross > dd) dd = cross
          let ddPct = nDDPct > rDDPct ? nDDPct : rDDPct
          if (nMax > 0) {
            const crossPct = cross / nMax
            if (crossPct > ddPct) ddPct = crossPct
          }
          rMin = nMin < rMin ? nMin : rMin
          rMax = nMax > rMax ? nMax : rMax
          rDD = dd
          rDDPct = ddPct
        }
      }
      l >>>= 1
      r >>>= 1
    }

    let min
    let max
    let maxDrawdown
    let maxDrawdownPct
    if (!hasL) {
      min = rMin; max = rMax; maxDrawdown = rDD; maxDrawdownPct = rDDPct
    } else if (!hasR) {
      min = lMin; max = lMax; maxDrawdown = lDD; maxDrawdownPct = lDDPct
    } else {
      min = lMin < rMin ? lMin : rMin
      max = lMax > rMax ? lMax : rMax
      maxDrawdown = lDD > rDD ? lDD : rDD
      const cross = lMax - rMin
      if (cross > maxDrawdown) maxDrawdown = cross
      maxDrawdownPct = lDDPct > rDDPct ? lDDPct : rDDPct
      if (lMax > 0) {
        const crossPct = cross / lMax
        if (crossPct > maxDrawdownPct) maxDrawdownPct = crossPct
      }
    }

    const last = this._buf.points[pEnd - 1]
    const currentDrawdown = max > last ? max - last : 0
    const currentDrawdownPct = max > 0 ? currentDrawdown / max : 0
    this._qMin = min
    this._qMax = max
    this._qDD = maxDrawdown
    this._qDDPct = maxDrawdownPct
    this._qCurDD = currentDrawdown
    this._qCurDDPct = currentDrawdownPct
  }

  /** O(1) rolling window helper using advancing physical head index + exact prefix sums. */
  _windowStatsFromHead(headIdx) {
    const buf = this._buf
    const n = buf.length
    const baseHead = this._head
    if (n <= baseHead) {
      return {
        count: 0,
        netDelta: 0,
        inflow: 0,
        outflow: 0,
        mean: null,
        earnRatePerDay: 0,
        burnRatePerDay: 0,
        netRatePerDay: 0,
      }
    }
    const last = n - 1
    let lo = headIdx < baseHead ? baseHead : headIdx
    if (lo > last) lo = last
    const count = last - lo + 1
    const spanDays = (buf.ts[last] - buf.ts[lo]) / DAY_MS
    const netDelta = buf.points[last] - buf.points[lo]
    const inflow = buf.prefixInflow[last] - buf.prefixInflow[lo]
    const outflow = buf.prefixOutflow[last] - buf.prefixOutflow[lo]
    const sum = this.prefixPoints[last] - (lo > 0 ? this.prefixPoints[lo - 1] : 0)
    return {
      count,
      netDelta,
      inflow,
      outflow,
      mean: sum / count,
      earnRatePerDay: spanDays > 0 ? inflow / spanDays : 0,
      burnRatePerDay: spanDays > 0 ? outflow / spanDays : 0,
      netRatePerDay: spanDays > 0 ? netDelta / spanDays : 0,
    }
  }

  /**
   * Live snapshot of rolling SMA7/30, EMA7/30, drawdown, and 7d/30d/90d cashflow rates.
   */
  snapshotRolling() {
    const buf = this._buf
    const head = this._head
    const n = buf.length
    const liveLen = n - head
    if (liveLen <= 0) {
      return {
        length: 0,
        currentPoints: null,
        lastTs: null,
        lastDelta: 0,
        allTimePeak: null,
        allTimeMin: null,
        currentDrawdown: 0,
        currentDrawdownPct: 0,
        maxDrawdown: 0,
        maxDrawdownPct: 0,
        sma7: null,
        sma30: null,
        ema7: null,
        ema30: null,
        win7d: this._windowStatsFromHead(head),
        win30d: this._windowStatsFromHead(head),
        win90d: this._windowStatsFromHead(head),
      }
    }
    const last = n - 1
    const cur = buf.points[last]
    let peak
    let minVal
    let maxDD
    let maxDDPct
    let curDD
    let curDDPct
    if (head === 0) {
      peak = buf.runningPeak[last]
      minVal = this.runningMin[last]
      maxDD = this.runningMaxDrawdown[last]
      maxDDPct = this.runningMaxDrawdownPct[last]
      curDD = peak > cur ? peak - cur : 0
      curDDPct = peak > 0 ? curDD / peak : 0
    } else if (liveLen <= 64 || !this._allNonNeg) {
      const dd = computeRangeDrawdown(buf.points, head, n)
      peak = dd.max
      minVal = dd.min
      maxDD = dd.maxDrawdown
      maxDDPct = dd.maxDrawdownPct
      curDD = dd.currentDrawdown
      curDDPct = dd.currentDrawdownPct
    } else {
      this._querySegRange(head, n)
      peak = this._qMax
      minVal = this._qMin
      maxDD = this._qDD
      maxDDPct = this._qDDPct
      curDD = this._qCurDD
      curDDPct = this._qCurDDPct
    }

    const c7 = liveLen < 7 ? liveLen : 7
    const start7 = last - c7 + 1
    const sma7 = (this.prefixPoints[last] - (start7 > 0 ? this.prefixPoints[start7 - 1] : 0)) / c7
    const c30 = liveLen < 30 ? liveLen : 30
    const start30 = last - c30 + 1
    const sma30 = (this.prefixPoints[last] - (start30 > 0 ? this.prefixPoints[start30 - 1] : 0)) / c30

    return {
      length: liveLen,
      currentPoints: cur,
      lastTs: buf.ts[last],
      lastDelta: liveLen > 1 ? buf.delta[last] : 0,
      allTimePeak: peak,
      allTimeMin: minVal,
      currentDrawdown: curDD,
      currentDrawdownPct: curDDPct,
      maxDrawdown: maxDD,
      maxDrawdownPct: maxDDPct,
      sma7,
      sma30,
      ema7: this.ema7[last],
      ema30: this.ema30[last],
      win7d: this._windowStatsFromHead(this._head7d),
      win30d: this._windowStatsFromHead(this._head30d),
      win90d: this._windowStatsFromHead(this._head90d),
    }
  }

  /** O(log N) binary-search timeframe window slicing (returns logical indices in `[0, length]`). */
  sliceBounds(timeframe = '90d', { now = null, untilTs = null, fallbackToAll = false } = {}) {
    const buf = this._buf
    const head = this._head
    const n = buf.length
    const liveLen = n - head
    const days = timeframeToDays(timeframe)
    if (liveLen <= 0) {
      return {
        timeframe: String(timeframe ?? 'all'),
        days,
        startIdx: 0,
        endIdx: 0,
        count: 0,
        sinceTs: null,
        untilTs: null,
        fellBackToAll: false,
      }
    }
    const refEnd = untilTs != null && Number.isFinite(untilTs) ? untilTs : null
    const pEnd = refEnd !== null ? upperBoundRangeF64(buf.ts, head, n, refEnd) : n
    const anchorNow = now != null && Number.isFinite(now) ? now : (pEnd > head ? buf.ts[pEnd - 1] : buf.ts[n - 1])
    if (!Number.isFinite(days)) {
      return {
        timeframe: 'all',
        days: Infinity,
        startIdx: 0,
        endIdx: pEnd - head,
        count: pEnd - head,
        sinceTs: buf.ts[head],
        untilTs: pEnd > head ? buf.ts[pEnd - 1] : null,
        fellBackToAll: false,
      }
    }
    const sinceTs = anchorNow - days * DAY_MS
    let pStart = lowerBoundRangeF64(buf.ts, head, pEnd, sinceTs)
    let fellBackToAll = false
    if (fallbackToAll && pEnd - pStart < 2 && pEnd - head >= 2) {
      pStart = head
      fellBackToAll = true
    }
    return {
      timeframe: typeof timeframe === 'number' ? `${timeframe}d` : String(timeframe),
      days,
      startIdx: pStart - head,
      endIdx: pEnd - head,
      count: pEnd - pStart,
      sinceTs,
      untilTs: pEnd > head ? buf.ts[pEnd - 1] : null,
      fellBackToAll,
    }
  }

  /**
   * O(1) prefix-sum + O(log N) extrema/drawdown summary over physical `[pLo, pHiExcl)`.
   * Emits logical `startIdx` / `endIdx` relative to `this._head`.
   */
  _buildRangeSummary(pLo, pHiExcl, includeExtrema, extraTimeframe = null, extraDays = null, extraSinceTs = null, extraFellBack = false) {
    const buf = this._buf
    const head = this._head
    const logicalLo = pLo - head
    const logicalHi = pHiExcl - head
    const count = pHiExcl - pLo
    if (count <= 0) {
      return extraTimeframe !== null
        ? {
            timeframe: extraTimeframe,
            days: extraDays,
            sinceTs: extraSinceTs,
            fellBackToAll: extraFellBack,
            startIdx: logicalLo,
            endIdx: logicalLo,
            count: 0,
            startTs: null,
            endTs: null,
            spanMs: 0,
            spanDays: 0,
            startPoints: null,
            endPoints: null,
            netDelta: 0,
            netChangePct: null,
            inflow: 0,
            outflow: 0,
            turnover: 0,
            savingsRate: null,
            earnRatePerDay: 0,
            burnRatePerDay: 0,
            netRatePerDay: 0,
            mean: null,
            variance: 0,
            stdev: 0,
            gainCount: 0,
            lossCount: 0,
            min: null,
            max: null,
            maxDrawdown: 0,
            maxDrawdownPct: 0,
            currentDrawdown: 0,
            currentDrawdownPct: 0,
          }
        : {
            startIdx: logicalLo,
            endIdx: logicalLo,
            count: 0,
            startTs: null,
            endTs: null,
            spanMs: 0,
            spanDays: 0,
            startPoints: null,
            endPoints: null,
            netDelta: 0,
            netChangePct: null,
            inflow: 0,
            outflow: 0,
            turnover: 0,
            savingsRate: null,
            earnRatePerDay: 0,
            burnRatePerDay: 0,
            netRatePerDay: 0,
            mean: null,
            variance: 0,
            stdev: 0,
            gainCount: 0,
            lossCount: 0,
            min: null,
            max: null,
            maxDrawdown: 0,
            maxDrawdownPct: 0,
            currentDrawdown: 0,
            currentDrawdownPct: 0,
          }
    }

    const pHi = pHiExcl - 1
    const startTs = buf.ts[pLo]
    const endTs = buf.ts[pHi]
    const spanMs = endTs > startTs ? endTs - startTs : 0
    const spanDays = spanMs / DAY_MS
    const startPoints = buf.points[pLo]
    const endPoints = buf.points[pHi]
    const netDelta = endPoints - startPoints
    const inflow = buf.prefixInflow[pHi] - buf.prefixInflow[pLo]
    const outflow = buf.prefixOutflow[pHi] - buf.prefixOutflow[pLo]
    const turnover = inflow + outflow
    const invSpanDays = spanDays > 0 ? 1 / spanDays : 0

    const sum = this.prefixPoints[pHi] - (pLo > 0 ? this.prefixPoints[pLo - 1] : 0)
    const mean = sum / count
    const shiftedSum = sum - count * this._basePoint
    const shiftedSqSum = this.prefixShiftedSq[pHi] - (pLo > 0 ? this.prefixShiftedSq[pLo - 1] : 0)
    const rawVar = (shiftedSqSum - (shiftedSum * shiftedSum) / count) / count
    const variance = rawVar > 0 ? rawVar : 0
    const stdev = Math.sqrt(variance)
    const gainCount = this.prefixPosCount[pHi] - this.prefixPosCount[pLo]
    const lossCount = this.prefixNegCount[pHi] - this.prefixNegCount[pLo]

    let min = null
    let max = null
    let maxDrawdown = 0
    let maxDrawdownPct = 0
    let currentDrawdown = 0
    let currentDrawdownPct = 0

    if (includeExtrema) {
      if (pLo === 0) {
        min = this.runningMin[pHi]
        max = buf.runningPeak[pHi]
        maxDrawdown = this.runningMaxDrawdown[pHi]
        maxDrawdownPct = this.runningMaxDrawdownPct[pHi]
        currentDrawdown = max > endPoints ? max - endPoints : 0
        currentDrawdownPct = max > 0 ? currentDrawdown / max : 0
      } else if (count <= 64 || !this._allNonNeg) {
        const dd = computeRangeDrawdown(buf.points, pLo, pHiExcl)
        min = dd.min
        max = dd.max
        maxDrawdown = dd.maxDrawdown
        maxDrawdownPct = dd.maxDrawdownPct
        currentDrawdown = dd.currentDrawdown
        currentDrawdownPct = dd.currentDrawdownPct
      } else {
        this._querySegRange(pLo, pHiExcl)
        min = this._qMin
        max = this._qMax
        maxDrawdown = this._qDD
        maxDrawdownPct = this._qDDPct
        currentDrawdown = this._qCurDD
        currentDrawdownPct = this._qCurDDPct
      }
    }

    const netChangePct = startPoints > 0 ? (netDelta / startPoints) * 100 : (endPoints === startPoints ? 0 : null)
    const savingsRate = inflow > 0 ? (inflow - outflow) / inflow : null
    const earnRatePerDay = inflow * invSpanDays
    const burnRatePerDay = outflow * invSpanDays
    const netRatePerDay = netDelta * invSpanDays

    if (extraTimeframe !== null) {
      return {
        timeframe: extraTimeframe,
        days: extraDays,
        sinceTs: extraSinceTs,
        fellBackToAll: extraFellBack,
        startIdx: logicalLo,
        endIdx: logicalHi,
        count,
        startTs,
        endTs,
        spanMs,
        spanDays,
        startPoints,
        endPoints,
        netDelta,
        netChangePct,
        inflow,
        outflow,
        turnover,
        savingsRate,
        earnRatePerDay,
        burnRatePerDay,
        netRatePerDay,
        mean,
        variance,
        stdev,
        gainCount,
        lossCount,
        min,
        max,
        maxDrawdown,
        maxDrawdownPct,
        currentDrawdown,
        currentDrawdownPct,
      }
    }

    return {
      startIdx: logicalLo,
      endIdx: logicalHi,
      count,
      startTs,
      endTs,
      spanMs,
      spanDays,
      startPoints,
      endPoints,
      netDelta,
      netChangePct,
      inflow,
      outflow,
      turnover,
      savingsRate,
      earnRatePerDay,
      burnRatePerDay,
      netRatePerDay,
      mean,
      variance,
      stdev,
      gainCount,
      lossCount,
      min,
      max,
      maxDrawdown,
      maxDrawdownPct,
      currentDrawdown,
      currentDrawdownPct,
    }
  }

  queryRange(startIdx = 0, endIdx = this.length, { includeExtrema = true } = {}) {
    const head = this._head
    const liveLen = this._buf.length - head
    const lo = Math.max(0, startIdx | 0)
    const hiExcl = Math.min(liveLen, endIdx | 0)
    return this._buildRangeSummary(head + lo, head + hiExcl, includeExtrema)
  }

  /** Instant timeframe switching (`7d`, `30d`, `90d`, `365d`, `all`, or numeric days). */
  queryTimeframe(timeframe = '90d', opts = null) {
    const now = opts ? (opts.now ?? null) : null
    const untilTs = opts ? (opts.untilTs ?? null) : null
    const includeExtrema = opts && opts.includeExtrema !== undefined ? opts.includeExtrema : true
    const fallbackToAll = opts ? !!opts.fallbackToAll : false

    const canCache = now === null && untilTs === null
    let cacheKey = ''
    if (canCache) {
      cacheKey = `${timeframe}|${includeExtrema ? 1 : 0}|${fallbackToAll ? 1 : 0}`
      if (this._tfCacheVersion === this._version) {
        const hit = this._tfCache.get(cacheKey)
        if (hit !== undefined) return hit
      }
    }

    const buf = this._buf
    const head = this._head
    const n = buf.length
    const days = timeframeToDays(timeframe)
    let pLo = head
    let pHiExcl = n
    let sinceTs = null
    let fellBackToAll = false
    let tfLabel = 'all'

    if (n > head) {
      if (untilTs != null && Number.isFinite(untilTs)) {
        pHiExcl = upperBoundRangeF64(buf.ts, head, n, untilTs)
      }
      if (!Number.isFinite(days)) {
        sinceTs = buf.ts[head]
      } else {
        tfLabel = typeof timeframe === 'number' ? `${timeframe}d` : String(timeframe)
        const anchorNow = now != null && Number.isFinite(now)
          ? now
          : (pHiExcl > head ? buf.ts[pHiExcl - 1] : buf.ts[n - 1])
        sinceTs = anchorNow - days * DAY_MS
        pLo = lowerBoundRangeF64(buf.ts, head, pHiExcl, sinceTs)
        if (fallbackToAll && pHiExcl - pLo < 2 && pHiExcl - head >= 2) {
          pLo = head
          fellBackToAll = true
        }
      }
    } else {
      tfLabel = Number.isFinite(days) ? (typeof timeframe === 'number' ? `${timeframe}d` : String(timeframe)) : 'all'
    }

    const result = this._buildRangeSummary(pLo, pHiExcl, includeExtrema, tfLabel, days, sinceTs, fellBackToAll)
    if (canCache) {
      if (this._tfCacheVersion !== this._version) {
        this._tfCache.clear()
        this._tfCacheVersion = this._version
      } else if (this._tfCache.size >= 32) {
        this._tfCache.clear()
      }
      this._tfCache.set(cacheKey, result)
    }
    return result
  }

  /** Exact O(K) rolling SMA over logical `[startIdx, endIdx)` using prefixPoints. */
  rollingSMA(window = 7, startIdx = 0, endIdx = this.length, out = null) {
    const head = this._head
    const liveLen = this._buf.length - head
    const lo = Math.max(0, startIdx | 0)
    const hi = Math.min(liveLen, endIdx | 0)
    const count = Math.max(0, hi - lo)
    const w = Math.max(1, window | 0)
    const dst = out && out.length >= count ? out : new Float64Array(count)
    const pref = this.prefixPoints
    for (let k = 0; k < count; k++) {
      const i = head + lo + k
      const winStart = i - w + 1
      const effStart = winStart > head ? winStart : head
      const denom = i - effStart + 1
      const sum = pref[i] - (effStart > 0 ? pref[effStart - 1] : 0)
      dst[k] = sum / denom
    }
    return dst
  }

  /** Exact O(K) drawdown series over logical `[startIdx, endIdx)` into reusable Float64Arrays. */
  drawdownSeries(startIdx = 0, endIdx = this.length, outAbs = null, outPct = null) {
    const head = this._head
    const liveLen = this._buf.length - head
    const lo = Math.max(0, startIdx | 0)
    const hi = Math.min(liveLen, endIdx | 0)
    const count = Math.max(0, hi - lo)
    const absArr = outAbs && outAbs.length >= count ? outAbs : new Float64Array(count)
    const pctArr = outPct && outPct.length >= count ? outPct : new Float64Array(count)
    const pts = this._buf.points
    let peak = -Infinity
    for (let k = 0; k < count; k++) {
      const p = pts[head + lo + k]
      if (p > peak) peak = p
      const dd = peak - p
      absArr[k] = dd
      pctArr[k] = peak > 0 ? dd / peak : 0
    }
    return { length: count, abs: absArr, pct: pctArr }
  }

  dailyBuckets(timeframe = 'all', opts = {}) {
    const bounds = this.sliceBounds(timeframe, opts)
    const head = this._head
    return aggregateDailyBuckets(this._buf, head + bounds.startIdx, head + bounds.endIdx, opts)
  }

  recentChanges(limit = 5, timeframe = 'all', opts = {}) {
    const bounds = this.sliceBounds(timeframe, opts)
    const head = this._head
    return getRecentChanges(this._buf, limit, head + bounds.startIdx, head + bounds.endIdx)
  }

  /** Export legacy `[{ t, p }]` slice (O(log N + K)). */
  toLegacySeries(timeframe = 'all', opts = {}) {
    const bounds = this.sliceBounds(timeframe, opts)
    const head = this._head
    const out = new Array(bounds.count)
    const ts = this._buf.ts
    const pts = this._buf.points
    for (let i = head + bounds.startIdx, j = 0; j < bounds.count; i++, j++) {
      out[j] = { t: ts[i], p: pts[i] }
    }
    return out
  }
}

export function createPointsAnalyticsIndex(initialBuffer = null) {
  return new PointsAnalyticsIndex(initialBuffer)
}

/* ── O(log N + 8) Category Cashflow Breakdown on LedgerEventBuffer ───────── */

export function queryLedgerCategoryBreakdown(ledgerBuf, { sinceTs = null, untilTs = null } = {}) {
  const n = ledgerBuf ? ledgerBuf.length : 0
  if (n === 0) {
    return {
      count: 0,
      totalInflow: 0,
      totalOutflow: 0,
      netDelta: 0,
      categories: [],
    }
  }
  const lo = sinceTs != null && Number.isFinite(sinceTs) ? lowerBoundF64(ledgerBuf.ts, n, sinceTs) : 0
  const hiExcl = untilTs != null && Number.isFinite(untilTs) ? upperBoundF64(ledgerBuf.ts, n, untilTs) : n
  const count = hiExcl - lo
  if (count <= 0) {
    return {
      count: 0,
      totalInflow: 0,
      totalOutflow: 0,
      netDelta: 0,
      categories: [],
    }
  }
  const hi = hiExcl - 1
  const hiBase = hi * POINTS_CATEGORY_COUNT
  const loBase = (lo - 1) * POINTS_CATEGORY_COUNT
  const hasPrev = lo > 0

  const totalInflow = ledgerBuf.prefixInflow[hi] - (hasPrev ? ledgerBuf.prefixInflow[lo - 1] : 0)
  const totalOutflow = ledgerBuf.prefixOutflow[hi] - (hasPrev ? ledgerBuf.prefixOutflow[lo - 1] : 0)
  const categories = []

  for (let c = 0; c < POINTS_CATEGORY_COUNT; c++) {
    const inflow = ledgerBuf.prefixCatIn[hiBase + c] - (hasPrev ? ledgerBuf.prefixCatIn[loBase + c] : 0)
    const outflow = ledgerBuf.prefixCatOut[hiBase + c] - (hasPrev ? ledgerBuf.prefixCatOut[loBase + c] : 0)
    const cnt = ledgerBuf.prefixCatCount[hiBase + c] - (hasPrev ? ledgerBuf.prefixCatCount[loBase + c] : 0)
    if (cnt === 0 && inflow === 0 && outflow === 0) continue
    categories.push({
      code: c,
      name: POINTS_CATEGORY_NAMES[c],
      label: POINTS_CATEGORY_LABELS[c],
      count: cnt,
      inflow,
      outflow,
      net: inflow - outflow,
      inflowShare: totalInflow > 0 ? inflow / totalInflow : 0,
      outflowShare: totalOutflow > 0 ? outflow / totalOutflow : 0,
    })
  }

  categories.sort((a, b) => (b.inflow + b.outflow) - (a.inflow + a.outflow))
  return {
    count,
    totalInflow,
    totalOutflow,
    netDelta: totalInflow - totalOutflow,
    categories,
  }
}

/* ── Title-Portfolio Valuation & Net Worth Analytics ─────────────────────── */

/**
 * Evaluate owned title inventory × live quotes.
 * Supports BOTH:
 * - Fast columnar TypedArray path: `inventoryCounts` (Uint32Array/Float64Array by `tid`) + `orderBook` (`OrderBookBuffer`) + `interner`
 * - Object/legacy path: `inventory` (`{ [key]: qty }`) + `market` (`{ titles: { [key]: { lo, hi, mid, n, rarity } } }`)
 */
export function evaluatePortfolio({
  inventory = null,
  inventoryCounts = null,
  orderBook = null,
  market = null,
  interner = null,
  topLimit = 10,
} = {}) {
  const rarityCount = new Uint32Array(RARITY_COUNT)
  const rarityUnique = new Uint32Array(RARITY_COUNT)
  const rarityMid = new Float64Array(RARITY_COUNT)
  const rarityFloor = new Float64Array(RARITY_COUNT)
  const rarityHigh = new Float64Array(RARITY_COUNT)

  let totalCount = 0
  let uniqueTitles = 0
  let valuedTitles = 0
  let unpricedTitles = 0
  let totalMidValue = 0
  let totalFloorValue = 0
  let totalHighValue = 0
  const holdings = []

  const hasOrderBook = orderBook && orderBook.midPriceByTitle && orderBook.loPriceByTitle
  const marketTitles = market?.titles && typeof market.titles === 'object' ? market.titles : null

  const recordHolding = (tid, key, name, rarity, rc, qty, lo, mid, hi) => {
    totalCount += qty
    uniqueTitles++
    rarityCount[rc] += qty
    rarityUnique[rc] += 1

    const hasMid = Number.isFinite(mid)
    const hasLo = Number.isFinite(lo)
    const hasHi = Number.isFinite(hi)
    const effMid = hasMid ? mid : hasLo ? lo : NaN
    const effLo = hasLo ? lo : hasMid ? mid : NaN
    const effHi = hasHi ? hi : hasMid ? mid : effLo

    let midVal = 0
    let floorVal = 0
    let highVal = 0
    if (Number.isFinite(effMid)) {
      valuedTitles++
      midVal = qty * effMid
      floorVal = qty * (Number.isFinite(effLo) ? effLo : effMid)
      highVal = qty * (Number.isFinite(effHi) ? effHi : effMid)
      totalMidValue += midVal
      totalFloorValue += floorVal
      totalHighValue += highVal
      rarityMid[rc] += midVal
      rarityFloor[rc] += floorVal
      rarityHigh[rc] += highVal
    } else {
      unpricedTitles++
    }

    holdings.push({
      tid,
      key,
      name,
      rarity,
      rarityCode: rc,
      qty,
      lo: Number.isFinite(effLo) ? effLo : null,
      mid: Number.isFinite(effMid) ? effMid : null,
      hi: Number.isFinite(effHi) ? effHi : null,
      midValue: midVal,
      floorValue: floorVal,
      highValue: highVal,
      priced: Number.isFinite(effMid),
      share: 0,
    })
  }

  // Fast TypedArray path
  if (inventoryCounts && interner) {
    const len = Math.min(inventoryCounts.length, interner.size)
    const obLen = hasOrderBook ? orderBook.midPriceByTitle.length : 0
    for (let tid = 0; tid < len; tid++) {
      const qty = inventoryCounts[tid]
      if (!(qty > 0)) continue
      const key = interner.keyOf(tid)
      const name = interner.nameOf(tid)
      const rarity = interner.rarityOf(tid)
      const rc = interner.rarityCodeOf(tid)
      let lo = NaN
      let mid = NaN
      let hi = NaN
      if (hasOrderBook && tid < obLen) {
        lo = orderBook.loPriceByTitle[tid]
        mid = orderBook.midPriceByTitle[tid]
        hi = orderBook.hiPriceByTitle[tid]
      }
      if (!Number.isFinite(mid) && marketTitles && key in marketTitles) {
        const q = marketTitles[key]
        lo = finiteNumber(q?.lo, NaN)
        mid = finiteNumber(q?.mid, NaN)
        hi = finiteNumber(q?.hi, NaN)
      }
      recordHolding(tid, key, name, rarity, rc, qty, lo, mid, hi)
    }
  } else if (inventory && typeof inventory === 'object') {
    const entries = inventory instanceof Map ? Array.from(inventory.entries()) : Object.entries(inventory)
    for (let i = 0; i < entries.length; i++) {
      const key = entries[i][0]
      const qty = finiteNumber(entries[i][1], 0)
      if (!(qty > 0)) continue
      const parsed = splitKey(key)
      const tid = interner ? interner.idOf(key) : -1
      let lo = NaN
      let mid = NaN
      let hi = NaN
      let rarity = parsed.rarity
      if (hasOrderBook && tid >= 0 && tid < orderBook.midPriceByTitle.length) {
        lo = orderBook.loPriceByTitle[tid]
        mid = orderBook.midPriceByTitle[tid]
        hi = orderBook.hiPriceByTitle[tid]
      }
      if (!Number.isFinite(mid) && marketTitles && key in marketTitles) {
        const q = marketTitles[key]
        if (!rarity && q?.rarity) rarity = q.rarity
        lo = finiteNumber(q?.lo, NaN)
        mid = finiteNumber(q?.mid, NaN)
        hi = finiteNumber(q?.hi, NaN)
      }
      recordHolding(tid, key, parsed.name, rarity, encodeRarity(rarity), qty, lo, mid, hi)
    }
  }

  holdings.sort((a, b) => (b.midValue - a.midValue) || (b.qty - a.qty))
  if (totalMidValue > 0) {
    for (let i = 0; i < holdings.length; i++) {
      holdings[i].share = holdings[i].midValue / totalMidValue
    }
  }

  const byRarity = []
  for (let rc = RARITY_COUNT - 1; rc >= 0; rc--) {
    if (rarityCount[rc] === 0 && rarityUnique[rc] === 0) continue
    byRarity.push({
      code: rc,
      rarity: RARITY_BY_CODE[rc],
      label: RARITY_LABEL[rc],
      count: rarityCount[rc],
      unique: rarityUnique[rc],
      midValue: rarityMid[rc],
      floorValue: rarityFloor[rc],
      highValue: rarityHigh[rc],
      share: totalMidValue > 0 ? rarityMid[rc] / totalMidValue : 0,
    })
  }

  return {
    totalCount,
    uniqueTitles,
    valuedTitles,
    unpricedTitles,
    coveragePct: uniqueTitles > 0 ? (valuedTitles / uniqueTitles) * 100 : 0,
    totalMidValue,
    totalFloorValue,
    totalHighValue,
    byRarity,
    topHoldings: topLimit > 0 ? holdings.slice(0, topLimit) : holdings,
    holdings,
  }
}

export function computeNetWorth({ points = null, portfolio = null } = {}) {
  const liquidPoints = finiteNumber(points, null)
  const portfolioMid = finiteNumber(portfolio?.totalMidValue, 0)
  const portfolioFloor = finiteNumber(portfolio?.totalFloorValue, 0)
  const portfolioHigh = finiteNumber(portfolio?.totalHighValue, 0)
  const netWorthMid = liquidPoints !== null ? liquidPoints + portfolioMid : null
  const netWorthFloor = liquidPoints !== null ? liquidPoints + portfolioFloor : null
  const netWorthHigh = liquidPoints !== null ? liquidPoints + portfolioHigh : null
  return {
    liquidPoints,
    portfolioMid,
    portfolioFloor,
    portfolioHigh,
    netWorthMid,
    netWorthFloor,
    netWorthHigh,
    liquidRatio: netWorthMid != null && netWorthMid > 0 ? liquidPoints / netWorthMid : null,
    portfolioRatio: netWorthMid != null && netWorthMid > 0 ? portfolioMid / netWorthMid : null,
  }
}

/**
 * O(P + Q) two-pointer columnar net-worth time-series merging PointsSeriesBuffer + QuoteSeriesBuffer
 * against a fixed inventory snapshot.
 */
export function computeNetWorthSeries({
  pointsBuffer = null,
  quoteSeriesBuffer = null,
  inventory = null,
  inventoryCounts = null,
  interner = null,
} = {}) {
  const pLen = pointsBuffer ? pointsBuffer.length : 0
  const qLen = quoteSeriesBuffer ? quoteSeriesBuffer.snapCount : 0
  if (pLen === 0) {
    return {
      length: 0,
      ts: new Float64Array(0),
      points: new Float64Array(0),
      portfolioMid: new Float64Array(0),
      portfolioFloor: new Float64Array(0),
      netWorthMid: new Float64Array(0),
      netWorthFloor: new Float64Array(0),
    }
  }

  // Build dense qty lookup indexed by titleId
  const maxTid = interner ? interner.size : 0
  const qtyByTid = new Float64Array(maxTid)
  let hasInv = false
  if (inventoryCounts && maxTid > 0) {
    const m = Math.min(inventoryCounts.length, maxTid)
    for (let i = 0; i < m; i++) {
      if (inventoryCounts[i] > 0) {
        qtyByTid[i] = inventoryCounts[i]
        hasInv = true
      }
    }
  } else if (inventory && interner && maxTid > 0) {
    const entries = inventory instanceof Map ? Array.from(inventory.entries()) : Object.entries(inventory)
    for (let i = 0; i < entries.length; i++) {
      const qty = finiteNumber(entries[i][1], 0)
      if (!(qty > 0)) continue
      const tid = interner.idOf(entries[i][0])
      if (tid >= 0 && tid < maxTid) {
        qtyByTid[tid] = qty
        hasInv = true
      }
    }
  }

  const tsOut = new Float64Array(pLen)
  const ptsOut = new Float64Array(pLen)
  const pMidOut = new Float64Array(pLen)
  const pFloorOut = new Float64Array(pLen)
  const nwMidOut = new Float64Array(pLen)
  const nwFloorOut = new Float64Array(pLen)

  // Maintain latest seen mid/lo per owned tid as we advance quote snapshot pointer
  const curMid = new Float64Array(maxTid)
  const curLo = new Float64Array(maxTid)
  let runningMid = 0
  let runningFloor = 0
  let qIdx = 0

  for (let i = 0; i < pLen; i++) {
    const t = pointsBuffer.ts[i]
    const p = pointsBuffer.points[i]
    if (hasInv && qLen > 0) {
      while (qIdx < qLen && quoteSeriesBuffer.snapTs[qIdx] <= t) {
        const rStart = quoteSeriesBuffer.snapOffsets[qIdx]
        const rEnd = quoteSeriesBuffer.snapOffsets[qIdx + 1]
        for (let r = rStart; r < rEnd; r++) {
          const tid = quoteSeriesBuffer.titleId[r]
          if (tid >= maxTid) continue
          const qty = qtyByTid[tid]
          if (qty <= 0) continue
          const m = quoteSeriesBuffer.mid[r]
          const l = quoteSeriesBuffer.lo[r]
          if (Number.isFinite(m)) {
            runningMid += (m - curMid[tid]) * qty
            curMid[tid] = m
          }
          const effLo = Number.isFinite(l) ? l : m
          if (Number.isFinite(effLo)) {
            runningFloor += (effLo - curLo[tid]) * qty
            curLo[tid] = effLo
          }
        }
        qIdx++
      }
    }
    tsOut[i] = t
    ptsOut[i] = p
    pMidOut[i] = runningMid
    pFloorOut[i] = runningFloor
    nwMidOut[i] = p + runningMid
    nwFloorOut[i] = p + runningFloor
  }

  return {
    length: pLen,
    ts: tsOut,
    points: ptsOut,
    portfolioMid: pMidOut,
    portfolioFloor: pFloorOut,
    netWorthMid: nwMidOut,
    netWorthFloor: nwFloorOut,
  }
}

/* ── Days-to-UR-Target ETA & Forge-ROI Analytics ─────────────────────────── */

export function computeTargetEta({
  currentPoints = null,
  targetCost = null,
  shortfall = null,
  netRatePerDay = 0,
  earnRatePerDay = 0,
  burnRatePerDay = 0,
  now = Date.now(),
} = {}) {
  const cur = finiteNumber(currentPoints, null)
  const cost = finiteNumber(targetCost, null)
  const explicitShortfall = finiteNumber(shortfall, null)

  if (explicitShortfall === null && (cur === null || cost === null)) {
    return {
      status: 'unknown',
      currentPoints: cur,
      targetCost: cost,
      shortfall: null,
      progressPct: null,
      etaDays: null,
      etaDaysZeroBurn: null,
      estimatedDateTs: null,
      runwayDays: null,
      netRatePerDay: finiteNumber(netRatePerDay, 0),
      earnRatePerDay: finiteNumber(earnRatePerDay, 0),
      burnRatePerDay: finiteNumber(burnRatePerDay, 0),
    }
  }

  const gap = explicitShortfall !== null ? Math.max(0, explicitShortfall) : Math.max(0, cost - cur)
  const netRate = finiteNumber(netRatePerDay, 0)
  const earnRate = Math.max(0, finiteNumber(earnRatePerDay, 0))
  const burnRate = Math.max(0, finiteNumber(burnRatePerDay, 0))
  const progressPct = cost != null && cost > 0 && cur != null
    ? Math.min(100, Math.max(0, (cur / cost) * 100))
    : (gap <= 0 ? 100 : null)
  const runwayDays = netRate < 0 && cur != null && cur > 0 ? cur / (-netRate) : Infinity

  if (gap <= 0) {
    return {
      status: 'ready',
      currentPoints: cur,
      targetCost: cost,
      shortfall: 0,
      progressPct: 100,
      etaDays: 0,
      etaDaysZeroBurn: 0,
      estimatedDateTs: now,
      runwayDays,
      netRatePerDay: netRate,
      earnRatePerDay: earnRate,
      burnRatePerDay: burnRate,
    }
  }

  const etaDaysZeroBurn = earnRate > 0 ? gap / earnRate : Infinity
  if (netRate > 0) {
    const etaDays = gap / netRate
    return {
      status: 'reachable',
      currentPoints: cur,
      targetCost: cost,
      shortfall: gap,
      progressPct,
      etaDays,
      etaDaysZeroBurn,
      estimatedDateTs: now + etaDays * DAY_MS,
      runwayDays: Infinity,
      netRatePerDay: netRate,
      earnRatePerDay: earnRate,
      burnRatePerDay: burnRate,
    }
  }

  return {
    status: netRate < 0 ? 'negative' : 'stalled',
    currentPoints: cur,
    targetCost: cost,
    shortfall: gap,
    progressPct,
    etaDays: Infinity,
    etaDaysZeroBurn,
    estimatedDateTs: null,
    runwayDays,
    netRatePerDay: netRate,
    earnRatePerDay: earnRate,
    burnRatePerDay: burnRate,
  }
}

function bestRouteCost(targetEntry) {
  if (!targetEntry) return null
  if (targetEntry.best && targetEntry.best.status !== 'unavailable') {
    const c = finiteNumber(targetEntry.best.cost, null)
    if (c !== null) return c
  }
  const routes = targetEntry.routes || {}
  let best = Infinity
  for (const key of ['marketLow', 'marketMedian', 'gacha']) {
    const r = routes[key]
    if (!r || r.status === 'unavailable') continue
    const c = finiteNumber(r.cost, null)
    if (c !== null && c < best) best = c
  }
  return Number.isFinite(best) ? best : null
}

function lookupTitleQuote(key, { orderBook = null, market = null, interner = null } = {}) {
  let lo = null
  let mid = null
  let hi = null
  if (orderBook && interner) {
    const tid = interner.idOf(key)
    if (tid >= 0 && tid < orderBook.midPriceByTitle.length) {
      const obLo = orderBook.loPriceByTitle[tid]
      const obMid = orderBook.midPriceByTitle[tid]
      const obHi = orderBook.hiPriceByTitle[tid]
      if (Number.isFinite(obLo)) lo = obLo
      if (Number.isFinite(obMid)) mid = obMid
      if (Number.isFinite(obHi)) hi = obHi
    }
  }
  if (mid === null && market?.titles && key in market.titles) {
    const q = market.titles[key]
    lo = finiteNumber(q?.lo, lo)
    mid = finiteNumber(q?.mid, mid)
    hi = finiteNumber(q?.hi, hi)
  }
  return { lo, mid, hi }
}

/**
 * Compute Forge-ROI & Days-to-UR-Target ETA across all UR targets returned by `@planner-eng`.
 */
export function computeForgeRoi({
  plans = null,
  market = null,
  orderBook = null,
  interner = null,
  currentPoints = null,
  netRatePerDay = 0,
  earnRatePerDay = 0,
  burnRatePerDay = 0,
  now = Date.now(),
} = {}) {
  const noInvTargets = Array.isArray(plans?.modes?.noInventory?.targets) ? plans.modes.noInventory.targets : []
  const invTargets = Array.isArray(plans?.modes?.inventory?.targets) ? plans.modes.inventory.targets : []
  const invByKey = new Map()
  for (let i = 0; i < invTargets.length; i++) {
    const t = invTargets[i]
    const k = t?.target?.key || t?.recipeId || String(i)
    invByKey.set(k, t)
  }

  const baseList = noInvTargets.length ? noInvTargets : invTargets
  const items = []

  for (let i = 0; i < baseList.length; i++) {
    const noInv = noInvTargets.length ? baseList[i] : null
    const targetInfo = (noInv || baseList[i])?.target || {}
    const key = targetInfo.key || (noInv || baseList[i])?.recipeId || ''
    const withInv = noInvTargets.length ? (invByKey.get(key) || null) : baseList[i]

    const costNoInv = bestRouteCost(noInv)
    const costWithInv = bestRouteCost(withInv)
    const quote = lookupTitleQuote(key, { orderBook, market, interner })
    const refMarketPrice = quote.mid ?? quote.lo
    const inventoryCredit = costNoInv != null && costWithInv != null ? Math.max(0, costNoInv - costWithInv) : null

    const spreadVsMarket = refMarketPrice != null && costNoInv != null ? refMarketPrice - costNoInv : null
    const roiPct = spreadVsMarket != null && costNoInv > 0 ? (spreadVsMarket / costNoInv) * 100 : null
    const netSpreadWithInv = refMarketPrice != null && costWithInv != null ? refMarketPrice - costWithInv : null

    const etaNoInv = computeTargetEta({
      currentPoints,
      targetCost: costNoInv,
      netRatePerDay,
      earnRatePerDay,
      burnRatePerDay,
      now,
    })
    const etaWithInv = computeTargetEta({
      currentPoints,
      targetCost: costWithInv,
      netRatePerDay,
      earnRatePerDay,
      burnRatePerDay,
      now,
    })

    let verdict = 'unavailable'
    if (costNoInv != null || costWithInv != null) {
      if (refMarketPrice == null) verdict = 'craft-only'
      else if (spreadVsMarket != null && spreadVsMarket > 0) verdict = 'profitable-forge'
      else verdict = 'cheaper-to-buy'
    }

    items.push({
      key,
      name: targetInfo.name || splitKey(key).name,
      rarity: targetInfo.rarity || splitKey(key).rarity || 'UR',
      forgeCostNoInv: costNoInv,
      forgeCostWithInv: costWithInv,
      inventoryCredit,
      marketLo: quote.lo,
      marketMid: quote.mid,
      marketHi: quote.hi,
      spreadVsMarket,
      roiPct,
      netSpreadWithInv,
      etaNoInv,
      etaWithInv,
      verdict,
    })
  }

  // Pick nearest/best ETA target & highest ROI target
  let bestRoi = null
  let fastestTarget = null
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    if (it.roiPct != null && (bestRoi === null || it.roiPct > bestRoi.roiPct)) {
      bestRoi = it
    }
    const activeEta = it.etaWithInv.status !== 'unknown' ? it.etaWithInv : it.etaNoInv
    if (activeEta.status !== 'unknown') {
      if (fastestTarget === null) {
        fastestTarget = it
      } else {
        const prevEta = fastestTarget.etaWithInv.status !== 'unknown' ? fastestTarget.etaWithInv : fastestTarget.etaNoInv
        const curGap = activeEta.shortfall ?? Infinity
        const prevGap = prevEta.shortfall ?? Infinity
        if (curGap < prevGap) fastestTarget = it
      }
    }
  }

  return {
    targets: items,
    bestRoi,
    fastestTarget,
  }
}
