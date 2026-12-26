/**
 * 100x-optimized OHLCV Candle Engine with O(1) amortized incremental bar updates,
 * O(log N) binary-search window slicing, and columnar `CandleBuffer` output.
 *
 * Parity guarantees with legacy `title-quotes.user.js`:
 * - `o = prevC == null ? mids[0] : prevC`, `h = max(o, ...mids)`, `l = min(o, ...mids)`, `c = mids[last]`.
 * - Empty time buckets are never emitted (no phantom flat bars).
 * - `rangeDays === 0` (today) never falls back to yesterday.
 * - Index candles (`overall` + per-rarity equal-weight mean) fold directly from precomputed
 *   `QuoteSeriesBuffer` sums/counts with zero intermediate object arrays.
 */

import {
  RARITY_COUNT,
  createCandleBuffer,
  encodeRarity,
  ensureCandleCapacity,
  growTypedArray,
  lowerBoundF64,
} from '../contracts.js'
import {
  computeCandleOverlaysInPlace,
  mean,
  periodMs,
  rangeCutoff,
  updateTailOverlays,
} from './indicators.js'

export { periodMs, rangeCutoff }

/* ── O(1) Amortized Incremental Candle Builder ───────────────────────────── */

/**
 * Append or update a single tick `(ts, mid, sold, fills, supply)` into a columnar `CandleBuffer`
 * in O(1) amortized time (zero heap allocations on in-place tail updates).
 *
 * Returns `1` if a new bar was appended, `0` if tail bar was updated in-place, or `-1` if skipped/out-of-order.
 */
export function appendCandleTick(buf, ts, mid, sold = 0, fills = 0, supply = 0, { withOverlays = false } = {}) {
  if (!buf || !Number.isFinite(ts) || !Number.isFinite(mid)) return -1
  const period = buf.periodMs
  if (!(period > 0)) return -1
  const bucket = Math.floor(ts / period) * period
  const len = buf.length

  if (len > 0) {
    const last = len - 1
    const lastBucket = buf.ts[last]
    if (bucket === lastBucket) {
      if (mid > buf.high[last]) buf.high[last] = mid
      if (mid < buf.low[last]) buf.low[last] = mid
      buf.close[last] = mid
      if (sold > 0) buf.volume[last] += sold
      if (fills > 0) buf.fills[last] += fills
      buf.supply[last] = supply >>> 0
      if (withOverlays) updateTailOverlays(buf, last)
      return 0
    }
    if (bucket < lastBucket) {
      // Out-of-order historical tick: caller should use full fold or IncrementalCandleBuilder
      return -1
    }
    ensureCandleCapacity(buf, len + 1)
    const o = buf.close[last]
    buf.ts[len] = bucket
    buf.open[len] = o
    buf.high[len] = mid > o ? mid : o
    buf.low[len] = mid < o ? mid : o
    buf.close[len] = mid
    buf.volume[len] = sold > 0 ? sold : 0
    buf.fills[len] = fills > 0 ? fills : 0
    buf.supply[len] = supply >>> 0
    buf.sma5[len] = NaN
    buf.sma20[len] = NaN
    buf.bbUpper[len] = NaN
    buf.bbLower[len] = NaN
    buf.length = len + 1
    if (withOverlays) updateTailOverlays(buf, len)
    return 1
  }

  ensureCandleCapacity(buf, 1)
  buf.ts[0] = bucket
  buf.open[0] = mid
  buf.high[0] = mid
  buf.low[0] = mid
  buf.close[0] = mid
  buf.volume[0] = sold > 0 ? sold : 0
  buf.fills[0] = fills > 0 ? fills : 0
  buf.supply[0] = supply >>> 0
  buf.sma5[0] = NaN
  buf.sma20[0] = NaN
  buf.bbUpper[0] = NaN
  buf.bbLower[0] = NaN
  buf.length = 1
  if (withOverlays) updateTailOverlays(buf, 0)
  return 1
}

/**
 * Stateful O(1) incremental candle aggregator for a specific `periodMs`.
 * Tracks per-bar `firstMid`, `rawHigh`, `rawLow` alongside chained OHLCV so any time window
 * `[cutoff, end)` can be sliced in O(log B + B_out) with bit-exact first-bar open semantics.
 */
export class IncrementalCandleBuilder {
  constructor(period, initialCap = 128) {
    this.periodMs = period
    this.buffer = createCandleBuffer(initialCap, period)
    const cap = this.buffer.capacity
    this.firstMid = new Float64Array(cap)
    this.rawHigh = new Float64Array(cap)
    this.rawLow = new Float64Array(cap)
    this.firstTs = new Float64Array(cap)
    this.sourceLen = 0
    this.lastSourceTs = -Infinity
    this.dirty = false
  }

  _ensureAuxCapacity(needed) {
    if (needed <= this.firstMid.length) return
    const nextCap = Math.max(needed, this.buffer.capacity)
    this.firstMid = growTypedArray(this.firstMid, nextCap)
    this.rawHigh = growTypedArray(this.rawHigh, nextCap)
    this.rawLow = growTypedArray(this.rawLow, nextCap)
    this.firstTs = growTypedArray(this.firstTs, nextCap)
  }

  reset() {
    this.buffer.length = 0
    this.sourceLen = 0
    this.lastSourceTs = -Infinity
    this.dirty = false
  }

  /**
   * Append a single tick `(ts, mid, sold, fills, supply)` in O(1) amortized time.
   * For flow-only ticks (`!Number.isFinite(mid)`), accumulates volume/fills onto matching bucket if present.
   */
  pushTick(ts, mid, sold = 0, fills = 0, supply = 0, { withOverlays = false } = {}) {
    if (!Number.isFinite(ts)) return -1
    const period = this.periodMs
    const bucket = Math.floor(ts / period) * period
    const buf = this.buffer
    const len = buf.length

    if (!Number.isFinite(mid)) {
      if (len > 0 && buf.ts[len - 1] === bucket) {
        if (sold > 0) buf.volume[len - 1] += sold
        if (fills > 0) buf.fills[len - 1] += fills
      }
      return -1
    }

    if (len > 0) {
      const last = len - 1
      const lastBucket = buf.ts[last]
      if (bucket === lastBucket) {
        if (mid > buf.high[last]) buf.high[last] = mid
        if (mid < buf.low[last]) buf.low[last] = mid
        if (mid > this.rawHigh[last]) this.rawHigh[last] = mid
        if (mid < this.rawLow[last]) this.rawLow[last] = mid
        buf.close[last] = mid
        if (sold > 0) buf.volume[last] += sold
        if (fills > 0) buf.fills[last] += fills
        buf.supply[last] = supply >>> 0
        if (withOverlays) updateTailOverlays(buf, last)
        return 0
      }
      if (bucket < lastBucket) {
        this.dirty = true
        return -1
      }
      ensureCandleCapacity(buf, len + 1)
      this._ensureAuxCapacity(buf.capacity)
      const o = buf.close[last]
      buf.ts[len] = bucket
      buf.open[len] = o
      buf.high[len] = mid > o ? mid : o
      buf.low[len] = mid < o ? mid : o
      buf.close[len] = mid
      buf.volume[len] = sold > 0 ? sold : 0
      buf.fills[len] = fills > 0 ? fills : 0
      buf.supply[len] = supply >>> 0
      buf.sma5[len] = NaN
      buf.sma20[len] = NaN
      buf.bbUpper[len] = NaN
      buf.bbLower[len] = NaN
      this.firstMid[len] = mid
      this.rawHigh[len] = mid
      this.rawLow[len] = mid
      this.firstTs[len] = ts
      buf.length = len + 1
      if (withOverlays) updateTailOverlays(buf, len)
      return 1
    }

    ensureCandleCapacity(buf, 1)
    this._ensureAuxCapacity(buf.capacity)
    buf.ts[0] = bucket
    buf.open[0] = mid
    buf.high[0] = mid
    buf.low[0] = mid
    buf.close[0] = mid
    buf.volume[0] = sold > 0 ? sold : 0
    buf.fills[0] = fills > 0 ? fills : 0
    buf.supply[0] = supply >>> 0
    buf.sma5[0] = NaN
    buf.sma20[0] = NaN
    buf.bbUpper[0] = NaN
    buf.bbLower[0] = NaN
    this.firstMid[0] = mid
    this.rawHigh[0] = mid
    this.rawLow[0] = mid
    this.firstTs[0] = ts
    buf.length = 1
    if (withOverlays) updateTailOverlays(buf, 0)
    return 1
  }

  /**
   * Synchronize incrementally from a columnar `TitleSeriesBuffer` in O(delta_ticks).
   */
  syncFromTitleSeries(titleBuf) {
    const srcLen = titleBuf ? titleBuf.length : 0
    if (srcLen === 0) {
      this.reset()
      return this.buffer
    }
    const prevLen = this.sourceLen
    if (
      this.dirty
      || srcLen < prevLen
      || (prevLen > 0 && titleBuf.ts[prevLen - 1] !== this.lastSourceTs)
    ) {
      this.reset()
    }
    const tsArr = titleBuf.ts
    const midArr = titleBuf.mid
    const soldArr = titleBuf.sold
    const fillsArr = titleBuf.fills
    const qtyArr = titleBuf.qty
    for (let i = this.sourceLen; i < srcLen; i++) {
      this.pushTick(tsArr[i], midArr[i], soldArr[i], fillsArr[i], qtyArr[i])
    }
    this.sourceLen = srcLen
    this.lastSourceTs = tsArr[srcLen - 1]
    return this.buffer
  }

  /**
   * Slice window `[cutoff, end)` into `outBuf` in O(log B + B_out) with exact legacy first-bar open
   * and boundary-split handling.
   */
  sliceWindow(titleBuf, { rangeDays = 7, now = Date.now(), hasAnyInRangeSnap = null, withOverlays = false, outBuf = null } = {}) {
    this.syncFromTitleSeries(titleBuf)
    const period = this.periodMs
    const out = outBuf || createCandleBuffer(64, period)
    out.periodMs = period
    out.length = 0

    const full = this.buffer
    const fullLen = full.length
    if (fullLen === 0) return out

    const cutoff = rangeCutoff(rangeDays, now)
    const end = Math.floor(now / period) * period + period
    const srcTs = titleBuf.ts
    const srcLen = titleBuf.length

    // Determine effective start tick index matching legacy range fallback semantics
    let tickStart = lowerBoundF64(srcTs, srcLen, cutoff)
    if (tickStart >= srcLen) {
      const anyInRange = hasAnyInRangeSnap !== null ? hasAnyInRangeSnap : false
      if (rangeDays === 0 || anyInRange) return out
      tickStart = 0
    }

    // Find first finite mid tick at or after tickStart
    while (tickStart < srcLen && !Number.isFinite(titleBuf.mid[tickStart])) tickStart++
    if (tickStart >= srcLen) return out
    const firstTickTs = srcTs[tickStart]
    const firstBucket = Math.floor(firstTickTs / period) * period
    if (firstBucket >= end) return out

    const barStart = lowerBoundF64(full.ts, fullLen, firstBucket)
    const barEnd = lowerBoundF64(full.ts, fullLen, end)
    if (barStart >= barEnd) return out

    const count = barEnd - barStart
    ensureCandleCapacity(out, count)

    // Bulk copy columnar arrays via native memmove (`TypedArray.set`)
    out.ts.set(full.ts.subarray(barStart, barEnd), 0)
    out.open.set(full.open.subarray(barStart, barEnd), 0)
    out.high.set(full.high.subarray(barStart, barEnd), 0)
    out.low.set(full.low.subarray(barStart, barEnd), 0)
    out.close.set(full.close.subarray(barStart, barEnd), 0)
    out.volume.set(full.volume.subarray(barStart, barEnd), 0)
    out.fills.set(full.fills.subarray(barStart, barEnd), 0)
    out.supply.set(full.supply.subarray(barStart, barEnd), 0)
    out.length = count

    // Fix bar 0 so `open = mids[0]` (no carry-over from before window) and handle split-bucket cutoff
    if (this.firstTs[barStart] < cutoff && tickStart > 0) {
      // Cutoff split the very first bucket: re-fold ONLY ticks inside `[firstBucket, firstBucket + period)`
      const bucketEndTs = firstBucket + period
      let o = NaN
      let h = -Infinity
      let l = Infinity
      let c = NaN
      let vol = 0
      let fl = 0
      let sup = 0
      for (let i = tickStart; i < srcLen && srcTs[i] < bucketEndTs; i++) {
        const m = titleBuf.mid[i]
        vol += titleBuf.sold[i]
        fl += titleBuf.fills[i]
        if (!Number.isFinite(m)) continue
        if (!Number.isFinite(o)) o = m
        if (m > h) h = m
        if (m < l) l = m
        c = m
        sup = titleBuf.qty[i]
      }
      out.open[0] = o
      out.high[0] = h
      out.low[0] = l
      out.close[0] = c
      out.volume[0] = vol
      out.fills[0] = fl
      out.supply[0] = sup
    } else {
      out.open[0] = this.firstMid[barStart]
      out.high[0] = this.rawHigh[barStart]
      out.low[0] = this.rawLow[barStart]
    }

    if (withOverlays) computeCandleOverlaysInPlace(out)
    else {
      out.sma5.fill(NaN, 0, count)
      out.sma20.fill(NaN, 0, count)
      out.bbUpper.fill(NaN, 0, count)
      out.bbLower.fill(NaN, 0, count)
    }

    return out
  }
}

/* ── Single-Pass Columnar Candle Folders ─────────────────────────────────── */

/**
 * Fold a columnar `TitleSeriesBuffer` directly into a `CandleBuffer` in O(log N + K) time.
 * Zero intermediate JS objects allocated.
 */
export function foldTitleCandlesColumnar(
  titleBuf,
  { rangeDays = 7, now = Date.now(), barMin, hasAnyInRangeSnap = false, withOverlays = false, outBuf = null } = {},
) {
  const period = periodMs(rangeDays, barMin)
  const out = outBuf || createCandleBuffer(64, period)
  out.periodMs = period
  out.length = 0

  if (!titleBuf || titleBuf.length === 0) return out
  const len = titleBuf.length
  const tsArr = titleBuf.ts
  const midArr = titleBuf.mid
  const soldArr = titleBuf.sold
  const fillsArr = titleBuf.fills
  const qtyArr = titleBuf.qty

  const cutoff = rangeCutoff(rangeDays, now)
  const end = Math.floor(now / period) * period + period

  let startIdx = lowerBoundF64(tsArr, len, cutoff)
  if (startIdx >= len) {
    if (rangeDays === 0 || hasAnyInRangeSnap) return out
    startIdx = 0
  }

  let barCount = 0
  let curBucket = -Infinity
  let prevClose = NaN
  let hasPrev = false

  for (let i = startIdx; i < len; i++) {
    const t = tsArr[i]
    if (t >= end) break
    const m = midArr[i]
    if (!Number.isFinite(m)) continue
    const bucket = Math.floor(t / period) * period
    const s = soldArr[i]
    const f = fillsArr[i]
    const q = qtyArr[i]

    if (barCount > 0 && bucket === curBucket) {
      const idx = barCount - 1
      if (m > out.high[idx]) out.high[idx] = m
      if (m < out.low[idx]) out.low[idx] = m
      out.close[idx] = m
      out.volume[idx] += s
      out.fills[idx] += f
      out.supply[idx] = q
      prevClose = m
    } else {
      ensureCandleCapacity(out, barCount + 1)
      const o = hasPrev ? prevClose : m
      out.ts[barCount] = bucket
      out.open[barCount] = o
      out.high[barCount] = m > o ? m : o
      out.low[barCount] = m < o ? m : o
      out.close[barCount] = m
      out.volume[barCount] = s
      out.fills[barCount] = f
      out.supply[barCount] = q
      curBucket = bucket
      prevClose = m
      hasPrev = true
      barCount++
    }
  }

  out.length = barCount
  if (withOverlays && barCount > 0) {
    computeCandleOverlaysInPlace(out)
  } else if (barCount > 0) {
    out.sma5.fill(NaN, 0, barCount)
    out.sma20.fill(NaN, 0, barCount)
    out.bbUpper.fill(NaN, 0, barCount)
    out.bbLower.fill(NaN, 0, barCount)
  }
  return out
}

/**
 * Fold equal-weight market index (overall or single rarity) directly from precomputed
 * `QuoteSeriesBuffer` sums/counts in O(log S + K) with ZERO per-snapshot allocations.
 *
 * - `rarity === null || rarity === undefined`: overall equal-weight index (`snapOverallMid`).
 * - `rarity === ''`: unknown rarity bucket (`RARITY_CODE.UNKNOWN = 0`, distinct from overall!).
 * - `rarity === 'SSR' | 'SR' | 'R' | 'N' | 'UR'`: specific rarity bucket.
 */
export function foldIndexCandlesColumnar(
  seriesBuffer,
  rarity = null,
  { rangeDays = 7, now = Date.now(), barMin, withOverlays = true, outBuf = null } = {},
) {
  const period = periodMs(rangeDays, barMin)
  const out = outBuf || createCandleBuffer(64, period)
  out.periodMs = period
  out.length = 0

  if (!seriesBuffer || seriesBuffer.snapCount === 0) return out
  const snapCount = seriesBuffer.snapCount
  const snapTs = seriesBuffer.snapTs
  const cutoff = rangeCutoff(rangeDays, now)
  const end = Math.floor(now / period) * period + period

  let startIdx = lowerBoundF64(snapTs, snapCount, cutoff)
  if (startIdx >= snapCount) {
    if (rangeDays === 0) return out
    startIdx = 0
  }

  const isOverall = rarity === null || rarity === undefined
  const rc = isOverall ? -1 : encodeRarity(rarity)
  const overallArr = seriesBuffer.snapOverallMid
  const rSum = seriesBuffer.snapRaritySum
  const rCnt = seriesBuffer.snapRarityCount

  let barCount = 0
  let curBucket = -Infinity
  let prevClose = NaN
  let hasPrev = false

  for (let s = startIdx; s < snapCount; s++) {
    const t = snapTs[s]
    if (t >= end) break
    let m
    let sup = 0
    if (isOverall) {
      m = overallArr[s]
      sup = seriesBuffer.snapOffsets[s + 1] - seriesBuffer.snapOffsets[s]
    } else {
      const off = s * RARITY_COUNT + rc
      const cnt = rCnt[off]
      if (cnt === 0) continue
      m = rSum[off] / cnt
      sup = cnt
    }
    if (!Number.isFinite(m)) continue

    const bucket = Math.floor(t / period) * period
    if (barCount > 0 && bucket === curBucket) {
      const idx = barCount - 1
      if (m > out.high[idx]) out.high[idx] = m
      if (m < out.low[idx]) out.low[idx] = m
      out.close[idx] = m
      out.supply[idx] = sup
      prevClose = m
    } else {
      ensureCandleCapacity(out, barCount + 1)
      const o = hasPrev ? prevClose : m
      out.ts[barCount] = bucket
      out.open[barCount] = o
      out.high[barCount] = m > o ? m : o
      out.low[barCount] = m < o ? m : o
      out.close[barCount] = m
      out.volume[barCount] = 0
      out.fills[barCount] = 0
      out.supply[barCount] = sup
      curBucket = bucket
      prevClose = m
      hasPrev = true
      barCount++
    }
  }

  out.length = barCount
  if (withOverlays && barCount > 0) {
    computeCandleOverlaysInPlace(out)
  } else if (barCount > 0) {
    out.sma5.fill(NaN, 0, barCount)
    out.sma20.fill(NaN, 0, barCount)
    out.bbUpper.fill(NaN, 0, barCount)
    out.bbLower.fill(NaN, 0, barCount)
  }
  return out
}

/**
 * Convert a columnar `CandleBuffer` (or slice) into legacy JS bar objects.
 */
export function candleBufferToBars(buf, startIdx = 0, endIdx = buf ? buf.length : 0, includeOverlays = false) {
  if (!buf || endIdx <= startIdx) return []
  const s = Math.max(0, startIdx)
  const e = Math.min(buf.length, endIdx)
  const out = new Array(e - s)
  for (let i = s; i < e; i++) {
    const bar = {
      t: buf.ts[i],
      o: buf.open[i],
      h: buf.high[i],
      l: buf.low[i],
      c: buf.close[i],
      volume: buf.volume[i],
      fills: buf.fills[i],
      supply: buf.supply[i],
    }
    if (includeOverlays) {
      if (Number.isFinite(buf.sma5[i])) bar.sma5 = buf.sma5[i]
      if (Number.isFinite(buf.sma20[i])) {
        bar.sma20 = buf.sma20[i]
        bar.bbMid = buf.sma20[i]
        bar.bbUpper = buf.bbUpper[i]
        bar.bbLower = buf.bbLower[i]
      }
    }
    out[i - s] = bar
  }
  return out
}

/* ── Legacy-Compatible Pure Candle & Index Exports (O(N) Single-Pass) ────── */

/**
 * Legacy-compatible `foldCandles(series, key, { rangeDays, now, barMin })`.
 * Re-implemented as a single O(N) linear sweep (eliminating legacy O(B * N) nested `.filter()`).
 */
export function foldCandles(series, key, { rangeDays = 7, now = Date.now(), barMin } = {}) {
  const raw = series || []
  if (!raw.length) return []
  const period = periodMs(rangeDays, barMin)
  const cutoff = rangeCutoff(rangeDays, now)
  const end = Math.floor(now / period) * period + period

  // Check if already sorted ascending to skip O(N log N) clone+sort on sorted histories
  let isSorted = true
  let hasInRange = false
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i].t
    if (t >= cutoff) hasInRange = true
    if (i > 0 && t < raw[i - 1].t) isSorted = false
  }
  if (!hasInRange && rangeDays === 0) return []

  const ordered = isSorted ? raw : raw.slice().sort((a, b) => a.t - b.t)
  let startIdx = 0
  if (hasInRange) {
    let lo = 0
    let hi = ordered.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (ordered[mid].t < cutoff) lo = mid + 1
      else hi = mid
    }
    startIdx = lo
  }

  const bars = []
  let curBucket = -Infinity
  let curBar = null
  let prevC = null

  for (let i = startIdx; i < ordered.length; i++) {
    const s = ordered[i]
    const t = s.t
    if (t >= end) break
    const q = s.titles && s.titles[key]
    if (!q) continue
    const m = q.mid
    if (!Number.isFinite(m)) continue

    const bucket = Math.floor(t / period) * period
    if (curBar !== null && bucket === curBucket) {
      if (m > curBar.h) curBar.h = m
      if (m < curBar.l) curBar.l = m
      curBar.c = m
      prevC = m
    } else {
      const o = prevC === null ? m : prevC
      curBar = {
        t: bucket,
        o,
        h: m > o ? m : o,
        l: m < o ? m : o,
        c: m,
      }
      bars.push(curBar)
      curBucket = bucket
      prevC = m
    }
  }
  return bars
}

export function snapshotIndex(titles) {
  const sums = Object.create(null)
  const counts = Object.create(null)
  let allSum = 0
  let allCnt = 0
  if (titles) {
    for (const k in titles) {
      if (!Object.prototype.hasOwnProperty.call(titles, k)) continue
      const v = titles[k]
      if (!v || !Number.isFinite(v.mid)) continue
      const r = typeof v.rarity === 'string' ? v.rarity : ''
      sums[r] = (sums[r] || 0) + v.mid
      counts[r] = (counts[r] || 0) + 1
      allSum += v.mid
      allCnt++
    }
  }
  const byRarity = {}
  for (const r in counts) {
    byRarity[r] = { mean: sums[r] / counts[r], n: counts[r] }
  }
  return { overall: allCnt > 0 ? allSum / allCnt : null, byRarity }
}

export function indexPoints(series, rarity) {
  const arr = series || []
  const out = []
  for (let i = 0; i < arr.length; i++) {
    const s = arr[i]
    if (!s) continue
    const titles = s.titles
    if (!titles) continue
    let sum = 0
    let cnt = 0
    for (const k in titles) {
      if (!Object.prototype.hasOwnProperty.call(titles, k)) continue
      const v = titles[k]
      if (!v || !Number.isFinite(v.mid)) continue
      if (rarity === null) {
        sum += v.mid
        cnt++
      } else {
        const r = typeof v.rarity === 'string' ? v.rarity : ''
        if (r === rarity) {
          sum += v.mid
          cnt++
        }
      }
    }
    if (cnt > 0) out.push({ t: s.t, mid: sum / cnt })
  }
  return out
}

export function foldIndexCandles(points, opts = {}) {
  const arr = points || []
  if (!arr.length) return []
  const { rangeDays = 7, now = Date.now(), barMin } = opts
  const period = periodMs(rangeDays, barMin)
  const cutoff = rangeCutoff(rangeDays, now)
  const end = Math.floor(now / period) * period + period

  // Filter finite points and check sort order in one pass
  const valid = []
  let isSorted = true
  let hasInRange = false
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i]
    if (!p || !Number.isFinite(p.t) || !Number.isFinite(p.mid)) continue
    if (p.t >= cutoff) hasInRange = true
    if (valid.length > 0 && p.t < valid[valid.length - 1].t) isSorted = false
    valid.push(p)
  }
  if (!valid.length || (!hasInRange && rangeDays === 0)) return []
  if (!isSorted) valid.sort((a, b) => a.t - b.t)

  let startIdx = 0
  if (hasInRange) {
    let lo = 0
    let hi = valid.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (valid[mid].t < cutoff) lo = mid + 1
      else hi = mid
    }
    startIdx = lo
  }

  const bars = []
  let curBucket = -Infinity
  let curBar = null
  let prevC = null

  for (let i = startIdx; i < valid.length; i++) {
    const p = valid[i]
    if (p.t >= end) break
    const m = p.mid
    const bucket = Math.floor(p.t / period) * period
    if (curBar !== null && bucket === curBucket) {
      if (m > curBar.h) curBar.h = m
      if (m < curBar.l) curBar.l = m
      curBar.c = m
      prevC = m
    } else {
      const o = prevC === null ? m : prevC
      curBar = {
        t: bucket,
        o,
        h: m > o ? m : o,
        l: m < o ? m : o,
        c: m,
      }
      bars.push(curBar)
      curBucket = bucket
      prevC = m
    }
  }
  return bars
}

export { mean }
