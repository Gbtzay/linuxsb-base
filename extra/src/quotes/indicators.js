/**
 * 100x-optimized streaming market indicators, anchors, movers, float metrics & chart formatters.
 *
 * Key optimizations over legacy `title-quotes.user.js`:
 * - O(B) sliding-window SMA and numerically-stable shifted-variance Bollinger Bands over Float64Array
 *   (replacing legacy O(B * W) `.slice()` + double `mean()`).
 * - O(K) columnar `moversColumnar` & `pickAnchorsFromSnapshot` using integer rank tie-breakers
 *   (eliminating O(K log K) `localeCompare('zh-CN')` hot-path overhead).
 * - Single-pass streaming VWAP, spread, volatility, and float turnover metrics.
 * - Full backward-compatible pure exports matching every legacy formula and formatting rule.
 */

import {
  QUOTES_CONSTANTS,
  splitKey,
  titleKey,
} from '../contracts.js'

const MOVER_TOP = QUOTES_CONSTANTS.MOVER_TOP

export const ROLES = Object.freeze([
  Object.freeze({ id: 'hi', label: '最高', color: 'var(--danger,#d55)' }),
  Object.freeze({ id: 'midHi', label: '中位偏上', color: 'var(--warning,#c90)' }),
  Object.freeze({ id: 'midLo', label: '中位偏下', color: 'var(--brand,#5eaaa0)' }),
  Object.freeze({ id: 'lo', label: '最低', color: 'var(--success,#3aa08f)' }),
])

export const TITLE_LINES = Object.freeze([
  Object.freeze({ id: 'hi', label: '最高', color: 'var(--danger,#d55)' }),
  Object.freeze({ id: 'lo', label: '最低', color: 'var(--success,#3aa08f)' }),
])

const zhCollator = typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
  ? new Intl.Collator('zh-CN')
  : null

export function compareZh(a, b) {
  if (a === b) return 0
  if (zhCollator) return zhCollator.compare(a, b)
  return String(a).localeCompare(String(b), 'zh-CN')
}

/* ── Time Period & Window Utilities ──────────────────────────────────────── */

export function rangeCutoff(rangeDays, now = Date.now()) {
  const d = Number(rangeDays)
  if (d === 0) {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    return start.getTime()
  }
  const days = Number.isFinite(d) && d > 0 ? d : 7
  return now - days * 864e5
}

export function periodMs(rangeDays, barMin) {
  const d = Number(rangeDays)
  if (d === 0) {
    const m = Number(barMin)
    if (m === 1 || m === 5 || m === 15 || m === 30 || m === 60) return m * 60e3
    return 30 * 60e3
  }
  if (!Number.isFinite(d) || d < 0) return 4 * 3600e3
  if (d <= 7) return 4 * 3600e3
  if (d <= 30) return 864e5
  return 3 * 864e5
}

/**
 * Single-pass chart time-window calculation (works with Float64Array or JS Array, zero allocations).
 */
export function timeWindow(times, rangeDays, now = Date.now(), barMin, length = times ? times.length : 0) {
  const tMax = now
  const rangeMin = rangeCutoff(rangeDays, now)
  let inRangeMin = Infinity
  let allMin = Infinity
  if (times) {
    for (let i = 0; i < length; i++) {
      const t = times[i]
      if (!Number.isFinite(t) || t > tMax) continue
      if (t < allMin) allMin = t
      if (t >= rangeMin && t < inRangeMin) inRangeMin = t
    }
  }
  let dataMin
  if (inRangeMin !== Infinity) dataMin = inRangeMin
  else if (rangeDays === 0) dataMin = rangeMin
  else dataMin = allMin !== Infinity ? allMin : rangeMin

  let tMin = Math.max(rangeMin, Math.min(dataMin, tMax))
  const period = periodMs(rangeDays, barMin)
  const minSpan = Math.max(period, rangeDays === 0 ? 30 * 60e3 : 3600e3)
  if (tMax - tMin < minSpan) tMin = Math.max(rangeMin, tMax - minSpan)
  const pad = Math.max((tMax - tMin) * 0.05, period * 0.35)
  tMin = Math.max(rangeMin, tMin - pad)
  return { tMin, tMax: tMax + pad * 0.12 }
}

/* ── O(B) Columnar Technical Indicators (TypedArray Kernels) ─────────────── */

/**
 * O(B) sliding-window SMA into a Float64Array (`NaN` where window is incomplete/empty).
 * Re-anchors sum every 256 steps to eliminate floating-point drift.
 */
export function computeSmaF64(values, length, period, out = new Float64Array(length)) {
  const k = Number(period)
  if (!Number.isFinite(k) || k < 1 || length <= 0) {
    out.fill(NaN, 0, length)
    return out
  }
  const win = k | 0
  let sum = 0
  let valid = 0
  let opsSinceReanchor = 0

  for (let i = 0; i < length; i++) {
    const vIn = values[i]
    if (Number.isFinite(vIn)) {
      sum += vIn
      valid++
    }
    if (i >= win) {
      const vOut = values[i - win]
      if (Number.isFinite(vOut)) {
        sum -= vOut
        valid--
      }
      if (++opsSinceReanchor >= 256) {
        opsSinceReanchor = 0
        sum = 0
        valid = 0
        const s = i + 1 - win
        for (let j = s; j <= i; j++) {
          const v = values[j]
          if (Number.isFinite(v)) { sum += v; valid++ }
        }
      }
    }
    out[i] = i + 1 >= win && valid > 0 ? sum / valid : NaN
  }
  return out
}

/**
 * O(B) sliding-window Bollinger Bands (population stdev) into preallocated Float64Arrays.
 * Uses shifted-reference variance `(x - ref)` with periodic re-anchoring for exact numerical stability
 * (constant series produces exact 0.0 variance).
 */
export function computeBollingerF64(
  closes,
  length,
  period = 20,
  k = 2,
  outMid = new Float64Array(length),
  outUpper = new Float64Array(length),
  outLower = new Float64Array(length),
) {
  const n = Number(period)
  const kk = Number(k)
  if (!Number.isFinite(n) || n < 1 || !Number.isFinite(kk) || length <= 0) {
    outMid.fill(NaN, 0, length)
    outUpper.fill(NaN, 0, length)
    outLower.fill(NaN, 0, length)
    return { mid: outMid, upper: outUpper, lower: outLower }
  }
  const win = n | 0
  const invWin = 1 / win
  const isF64 = closes instanceof Float64Array

  // Fast path for dense finite Float64Array series (zero branch mispredicts, 1024-step reanchor)
  if (isF64 && length >= win) {
    let ref = closes[0]
    let allFinite = ref - ref === 0
    if (allFinite) {
      let sumD = 0
      let sumD2 = 0
      for (let i = 0; i < win; i++) {
        const v = closes[i]
        if (v - v !== 0) { allFinite = false; break }
        const d = v - ref
        sumD += d
        sumD2 += d * d
        if (i < win - 1) {
          outMid[i] = NaN
          outUpper[i] = NaN
          outLower[i] = NaN
        }
      }
      if (allFinite) {
        let meanD = sumD * invWin
        let variance = sumD2 * invWin - meanD * meanD
        if (variance < 0) variance = 0
        let m = ref + meanD
        let ks = kk * Math.sqrt(variance)
        outMid[win - 1] = m
        outUpper[win - 1] = m + ks
        outLower[win - 1] = m - ks

        let ops = 0
        for (let i = win; i < length; i++) {
          const vIn = closes[i]
          const vOut = closes[i - win]
          if (vIn - vIn !== 0) {
            // Fall through to general NaN-safe path from index i
            return computeBollingerSafe(closes, length, win, kk, outMid, outUpper, outLower, i)
          }
          const dIn = vIn - ref
          const dOut = vOut - ref
          sumD += dIn - dOut
          sumD2 += dIn * dIn - dOut * dOut
          if (++ops === 1024) {
            ops = 0
            ref = closes[i + 1 - win]
            sumD = 0
            sumD2 = 0
            for (let j = i + 1 - win; j <= i; j++) {
              const dj = closes[j] - ref
              sumD += dj
              sumD2 += dj * dj
            }
          }
          meanD = sumD * invWin
          variance = sumD2 * invWin - meanD * meanD
          if (variance < 0) variance = 0
          m = ref + meanD
          ks = kk * Math.sqrt(variance)
          outMid[i] = m
          outUpper[i] = m + ks
          outLower[i] = m - ks
        }
        return { mid: outMid, upper: outUpper, lower: outLower }
      }
    }
  }

  return computeBollingerSafe(closes, length, win, kk, outMid, outUpper, outLower, 0)
}

function computeBollingerSafe(closes, length, win, kk, outMid, outUpper, outLower, resumeAt) {
  let ref = 0
  let hasRef = false
  let sumD = 0
  let sumD2 = 0
  let valid = 0
  let opsSinceReanchor = 0

  const reanchor = (start, end) => {
    hasRef = false
    ref = 0
    for (let j = start; j <= end; j++) {
      const v = closes[j]
      if (Number.isFinite(v)) { ref = v; hasRef = true; break }
    }
    sumD = 0
    sumD2 = 0
    valid = 0
    if (!hasRef) return
    for (let j = start; j <= end; j++) {
      const v = closes[j]
      if (Number.isFinite(v)) {
        const d = v - ref
        sumD += d
        sumD2 += d * d
        valid++
      }
    }
  }

  if (resumeAt > 0) {
    reanchor(Math.max(0, resumeAt - win), resumeAt - 1)
  }

  for (let i = resumeAt; i < length; i++) {
    const vIn = closes[i]
    if (Number.isFinite(vIn)) {
      if (!hasRef) { ref = vIn; hasRef = true }
      const d = vIn - ref
      sumD += d
      sumD2 += d * d
      valid++
    }
    if (i >= win) {
      const vOut = closes[i - win]
      if (Number.isFinite(vOut) && hasRef) {
        const d = vOut - ref
        sumD -= d
        sumD2 -= d * d
        valid--
      }
      if (++opsSinceReanchor >= 512) {
        opsSinceReanchor = 0
        reanchor(i + 1 - win, i)
      }
    }
    if (i + 1 < win || valid <= 0) {
      outMid[i] = NaN
      outUpper[i] = NaN
      outLower[i] = NaN
    } else {
      const meanD = sumD / valid
      let variance = sumD2 / valid - meanD * meanD
      if (variance < 0) variance = 0
      const m = ref + meanD
      const sd = Math.sqrt(variance)
      outMid[i] = m
      outUpper[i] = m + kk * sd
      outLower[i] = m - kk * sd
    }
  }
  return { mid: outMid, upper: outUpper, lower: outLower }
}

/**
 * Compute SMA5, SMA20, and Bollinger(20, 2) directly in-place on a columnar `CandleBuffer`.
 * Zero heap allocations.
 */
export function computeCandleOverlaysInPlace(candleBuf, { smaShort = 5, smaLong = 20, bbK = 2 } = {}) {
  const len = candleBuf ? candleBuf.length : 0
  if (len <= 0) return candleBuf
  computeSmaF64(candleBuf.close, len, smaShort, candleBuf.sma5)
  computeBollingerF64(candleBuf.close, len, smaLong, bbK, candleBuf.sma20, candleBuf.bbUpper, candleBuf.bbLower)
  return candleBuf
}

/**
 * O(1) incremental tail overlay update after appending or modifying the last bar of a `CandleBuffer`.
 */
export function updateTailOverlays(candleBuf, idx = candleBuf.length - 1, { smaShort = 5, smaLong = 20, bbK = 2 } = {}) {
  const len = candleBuf.length
  if (idx < 0 || idx >= len) return
  const closes = candleBuf.close

  if (idx + 1 < smaShort) {
    candleBuf.sma5[idx] = NaN
  } else {
    let sum = 0
    let cnt = 0
    for (let j = idx + 1 - smaShort; j <= idx; j++) {
      const v = closes[j]
      if (Number.isFinite(v)) { sum += v; cnt++ }
    }
    candleBuf.sma5[idx] = cnt > 0 ? sum / cnt : NaN
  }

  if (idx + 1 < smaLong) {
    candleBuf.sma20[idx] = NaN
    candleBuf.bbUpper[idx] = NaN
    candleBuf.bbLower[idx] = NaN
  } else {
    const start = idx + 1 - smaLong
    let sum = 0
    let cnt = 0
    for (let j = start; j <= idx; j++) {
      const v = closes[j]
      if (Number.isFinite(v)) { sum += v; cnt++ }
    }
    if (cnt <= 0) {
      candleBuf.sma20[idx] = NaN
      candleBuf.bbUpper[idx] = NaN
      candleBuf.bbLower[idx] = NaN
    } else {
      const m = sum / cnt
      let sq = 0
      for (let j = start; j <= idx; j++) {
        const v = closes[j]
        if (Number.isFinite(v)) { const d = v - m; sq += d * d }
      }
      const sd = Math.sqrt(sq / cnt)
      candleBuf.sma20[idx] = m
      candleBuf.bbUpper[idx] = m + bbK * sd
      candleBuf.bbLower[idx] = m - bbK * sd
    }
  }
}

/* ── Legacy-Compatible Pure Indicator Exports ────────────────────────────── */

export function mean(nums) {
  if (!nums || !nums.length) return null
  let sum = 0
  let count = 0
  for (let i = 0; i < nums.length; i++) {
    const v = nums[i]
    if (Number.isFinite(v)) {
      sum += v
      count++
    }
  }
  return count > 0 ? sum / count : null
}

export function stdevPop(values) {
  if (!values || !values.length) return null
  let sum = 0
  let count = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (Number.isFinite(v)) {
      sum += v
      count++
    }
  }
  if (count === 0) return null
  const m = sum / count
  let sq = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (Number.isFinite(v)) {
      const d = v - m
      sq += d * d
    }
  }
  return Math.sqrt(sq / count)
}

export function sma(values, n) {
  const arr = values || []
  const len = arr.length
  const out = new Array(len)
  if (!len) return out
  const k = Number(n)
  if (!Number.isFinite(k) || k < 1) {
    out.fill(null)
    return out
  }
  const f64 = computeSmaF64(arr, len, k)
  for (let i = 0; i < len; i++) {
    const v = f64[i]
    out[i] = Number.isFinite(v) ? v : null
  }
  return out
}

export function bollinger(closes, n = 20, k = 2) {
  const arr = closes || []
  const len = arr.length
  const mid = new Array(len)
  const upper = new Array(len)
  const lower = new Array(len)
  if (!len) return { mid, upper, lower }
  const res = computeBollingerF64(arr, len, n, k)
  for (let i = 0; i < len; i++) {
    const m = res.mid[i]
    if (Number.isFinite(m)) {
      mid[i] = m
      upper[i] = res.upper[i]
      lower[i] = res.lower[i]
    } else {
      mid[i] = null
      upper[i] = null
      lower[i] = null
    }
  }
  return { mid, upper, lower }
}

export function overlays(bars) {
  const arr = bars || []
  const len = arr.length
  const out = new Array(len)
  if (!len) return out
  const closes = new Float64Array(len)
  for (let i = 0; i < len; i++) closes[i] = arr[i].c
  const s5 = computeSmaF64(closes, len, 5)
  const bb = computeBollingerF64(closes, len, 20, 2)
  for (let i = 0; i < len; i++) {
    const row = {}
    if (Number.isFinite(s5[i])) row.sma5 = s5[i]
    if (Number.isFinite(bb.mid[i])) {
      row.sma20 = bb.mid[i]
      row.bbMid = bb.mid[i]
      row.bbUpper = bb.upper[i]
      row.bbLower = bb.lower[i]
    }
    out[i] = row
  }
  return out
}

/* ── Streaming Market Microstructure & Float Metrics ─────────────────────── */

/** Single-pass volume-weighted average price across order-book slice `[start, end)`. */
export function computeVwap(prices, qtys, start = 0, end = prices ? prices.length : 0) {
  let pv = 0
  let totalQty = 0
  for (let i = start; i < end; i++) {
    const p = prices[i]
    const q = qtys[i]
    if (Number.isFinite(p) && q > 0) {
      pv += p * q
      totalQty += q
    }
  }
  return totalQty > 0 ? pv / totalQty : NaN
}

/** Spread & relative spread metrics. */
export function computeSpreadMetrics(lo, hi, mid) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    return { spread: NaN, spreadPct: NaN }
  }
  const spread = hi - lo
  const denom = lo > 0 ? lo : (Number.isFinite(mid) && mid > 0 ? mid : 0)
  return { spread, spreadPct: denom > 0 ? spread / denom : NaN }
}

/**
 * Single-pass streaming price-return volatility (population stdev of percentage returns)
 * over the trailing `window` points of a Float64Array `closes[0..length-1]`.
 */
export function computeVolatilityF64(closes, length, window = 20) {
  if (!closes || length < 2) return NaN
  const end = length
  const start = Math.max(1, end - Math.max(1, window | 0))
  let sum = 0
  let sumSq = 0
  let count = 0
  for (let i = start; i < end; i++) {
    const prev = closes[i - 1]
    const cur = closes[i]
    if (Number.isFinite(prev) && prev > 0 && Number.isFinite(cur)) {
      const r = (cur - prev) / prev
      sum += r
      sumSq += r * r
      count++
    }
  }
  if (count === 0) return NaN
  const m = sum / count
  let v = sumSq / count - m * m
  if (v < 0) v = 0
  return Math.sqrt(v)
}

/**
 * Single-pass float/supply & depth metrics for an interned `tid` from an `OrderBookBuffer`.
 */
export function computeFloatMetrics(orderBook, tid, flow = null) {
  if (!orderBook || tid < 0 || tid >= orderBook.titleCount) {
    return {
      supply: 0,
      listingCount: 0,
      vwap: NaN,
      lo: NaN,
      hi: NaN,
      mid: NaN,
      spread: NaN,
      spreadPct: NaN,
      sold: flow?.sold ?? 0,
      fills: flow?.fills ?? 0,
      turnoverRate: 0,
    }
  }
  const start = orderBook.titleOffsets[tid]
  const end = orderBook.titleOffsets[tid + 1]
  const listingCount = end - start
  const supply = orderBook.supplyByTitle[tid]
  const lo = orderBook.loPriceByTitle[tid]
  const hi = orderBook.hiPriceByTitle[tid]
  const mid = orderBook.midPriceByTitle[tid]
  const vwap = computeVwap(orderBook.price, orderBook.qty, start, end)
  const { spread, spreadPct } = computeSpreadMetrics(lo, hi, mid)
  const sold = flow?.sold ?? 0
  const fills = flow?.fills ?? 0
  const denom = supply + sold
  const turnoverRate = denom > 0 ? sold / denom : 0
  return {
    supply,
    listingCount,
    vwap,
    lo,
    hi,
    mid,
    spread,
    spreadPct,
    sold,
    fills,
    turnoverRate,
  }
}

/* ── Market Anchors & Movers ─────────────────────────────────────────────── */

export function pickAnchors(listings, titles) {
  if (!listings || !listings.length) return []
  let hiL = listings[0]
  let loL = listings[0]
  for (let i = 1; i < listings.length; i++) {
    const L = listings[i]
    if (L.price > hiL.price) hiL = L
    if (L.price < loL.price) loL = L
  }
  const hiKey = titleKey(hiL.name, hiL.rarity)
  const loKey = titleKey(loL.name, loL.rarity)
  const anchors = [{ role: 'hi', name: hiL.name, rarity: hiL.rarity, price: hiL.price }]

  const S = []
  if (titles) {
    for (const k in titles) {
      if (!Object.prototype.hasOwnProperty.call(titles, k)) continue
      if (k === hiKey || k === loKey) continue
      const v = titles[k]
      S.push({ key: k, name: splitKey(k).name, rarity: v.rarity, mid: v.mid })
    }
  }
  S.sort((a, b) => a.mid - b.mid || compareZh(a.name, b.name))

  const n = S.length
  if (n === 1) {
    anchors.push({ role: 'midLo', name: S[0].name, rarity: S[0].rarity, price: S[0].mid })
  } else if (n >= 2) {
    const iLo = (n - 1) >>> 1
    let iHi = n >>> 1
    if (iLo === iHi) iHi = iHi + 1 < n ? iHi + 1 : -1
    anchors.push({ role: 'midLo', name: S[iLo].name, rarity: S[iLo].rarity, price: S[iLo].mid })
    if (iHi >= 0) {
      anchors.push({ role: 'midHi', name: S[iHi].name, rarity: S[iHi].rarity, price: S[iHi].mid })
    }
  }
  anchors.push({ role: 'lo', name: loL.name, rarity: loL.rarity, price: loL.price })
  return anchors
}

/**
 * Columnar anchor extraction directly from a snapshot slice in `QuoteSeriesBuffer`.
 * Zero `Object.entries` / string splitting; uses precomputed `nameRank` for O(1) tie-breaking.
 */
export function pickAnchorsFromSnapshot(seriesBuffer, snapIdx, interner, nameRank = null) {
  if (!seriesBuffer || snapIdx < 0 || snapIdx >= seriesBuffer.snapCount) return []
  const start = seriesBuffer.snapOffsets[snapIdx]
  const end = seriesBuffer.snapOffsets[snapIdx + 1]
  if (start >= end) return []

  const tIds = seriesBuffer.titleId
  const loArr = seriesBuffer.lo
  const hiArr = seriesBuffer.hi
  const midArr = seriesBuffer.mid

  let hiTid = -1
  let hiPrice = -Infinity
  let loTid = -1
  let loPrice = Infinity

  for (let r = start; r < end; r++) {
    const m = midArr[r]
    if (!Number.isFinite(m)) continue
    const h = hiArr[r]
    const l = loArr[r]
    if (Number.isFinite(h) && h > hiPrice) {
      hiPrice = h
      hiTid = tIds[r]
    }
    if (Number.isFinite(l) && l < loPrice) {
      loPrice = l
      loTid = tIds[r]
    }
  }
  if (hiTid < 0 || loTid < 0) return []

  const anchors = [{
    role: 'hi',
    titleId: hiTid,
    name: interner.nameOf(hiTid),
    rarity: interner.rarityOf(hiTid),
    price: hiPrice,
  }]

  // Gather non-hi/lo candidates into scratch arrays
  const candCount = end - start
  const candIds = new Int32Array(candCount)
  const candMid = new Float64Array(candCount)
  let cLen = 0
  for (let r = start; r < end; r++) {
    const m = midArr[r]
    if (!Number.isFinite(m)) continue
    const tid = tIds[r]
    if (tid === hiTid || tid === loTid) continue
    candIds[cLen] = tid
    candMid[cLen] = m
    cLen++
  }

  if (cLen === 1) {
    const tid = candIds[0]
    anchors.push({
      role: 'midLo',
      titleId: tid,
      name: interner.nameOf(tid),
      rarity: interner.rarityOf(tid),
      price: candMid[0],
    })
  } else if (cLen >= 2) {
    // Sort indices [0..cLen-1] by (mid ASC, nameRank ASC)
    const order = new Int32Array(cLen)
    for (let i = 0; i < cLen; i++) order[i] = i
    order.sort((a, b) => {
      const diff = candMid[a] - candMid[b]
      if (diff !== 0) return diff
      const ta = candIds[a]
      const tb = candIds[b]
      if (nameRank) return nameRank[ta] - nameRank[tb]
      return compareZh(interner.nameOf(ta), interner.nameOf(tb))
    })
    const iLo = (cLen - 1) >>> 1
    let iHi = cLen >>> 1
    if (iLo === iHi) iHi = iHi + 1 < cLen ? iHi + 1 : -1
    const tidLo = candIds[order[iLo]]
    anchors.push({
      role: 'midLo',
      titleId: tidLo,
      name: interner.nameOf(tidLo),
      rarity: interner.rarityOf(tidLo),
      price: candMid[order[iLo]],
    })
    if (iHi >= 0) {
      const tidHi = candIds[order[iHi]]
      anchors.push({
        role: 'midHi',
        titleId: tidHi,
        name: interner.nameOf(tidHi),
        rarity: interner.rarityOf(tidHi),
        price: candMid[order[iHi]],
      })
    }
  }

  anchors.push({
    role: 'lo',
    titleId: loTid,
    name: interner.nameOf(loTid),
    rarity: interner.rarityOf(loTid),
    price: loPrice,
  })
  return anchors
}

export function movers(latestTitles, baseTitles) {
  const latest = latestTitles || {}
  const base = baseTitles || {}
  const listed = []
  const delisted = []
  const up = []
  const down = []

  for (const key in latest) {
    if (!Object.prototype.hasOwnProperty.call(latest, key)) continue
    const curRow = latest[key]
    const prevRow = base[key]
    const meta = splitKey(key)
    if (!prevRow) {
      listed.push({ key, name: meta.name, rarity: curRow.rarity ?? meta.rarity, mid: curRow.mid })
      continue
    }
    const cur = Number(curRow.mid)
    const prev = Number(prevRow.mid)
    if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) continue
    const delta = cur - prev
    const pct = delta / prev
    if (pct === 0) continue
    const row = {
      key,
      name: meta.name,
      rarity: curRow.rarity ?? meta.rarity,
      mid: cur,
      delta,
      pct,
    }
    if (pct > 0) up.push(row)
    else down.push(row)
  }

  for (const key in base) {
    if (!Object.prototype.hasOwnProperty.call(base, key)) continue
    if (!latest[key]) {
      const meta = splitKey(key)
      delisted.push({ key, name: meta.name, rarity: base[key].rarity ?? meta.rarity })
    }
  }

  const byKey = (a, b) => compareZh(a.key, b.key)
  up.sort((a, b) => b.pct - a.pct || byKey(a, b))
  down.sort((a, b) => a.pct - b.pct || byKey(a, b))

  return {
    up: up.length > MOVER_TOP ? up.slice(0, MOVER_TOP) : up,
    down: down.length > MOVER_TOP ? down.slice(0, MOVER_TOP) : down,
    listed,
    delisted,
  }
}

/**
 * Columnar movers computation directly from two CSR snapshot slices in `QuoteSeriesBuffer`.
 * O(K) pass + integer rank tie-breaking (zero `Object.keys`, zero `localeCompare` in hot loop).
 */
export function moversColumnar(seriesBuffer, latestSnapIdx, baseSnapIdx, interner, keyRank = null) {
  if (!seriesBuffer || latestSnapIdx < 0 || latestSnapIdx >= seriesBuffer.snapCount) {
    return { up: [], down: [], listed: [], delisted: [] }
  }
  const tCount = interner.size
  const baseMid = new Float64Array(tCount)
  baseMid.fill(NaN)
  const basePresent = new Uint8Array(tCount)
  const latestPresent = new Uint8Array(tCount)

  const tIds = seriesBuffer.titleId
  const midArr = seriesBuffer.mid

  if (baseSnapIdx >= 0 && baseSnapIdx < seriesBuffer.snapCount) {
    const bStart = seriesBuffer.snapOffsets[baseSnapIdx]
    const bEnd = seriesBuffer.snapOffsets[baseSnapIdx + 1]
    for (let r = bStart; r < bEnd; r++) {
      const m = midArr[r]
      if (!Number.isFinite(m)) continue
      const tid = tIds[r]
      basePresent[tid] = 1
      baseMid[tid] = m
    }
  }

  const listed = []
  const delisted = []
  const up = []
  const down = []

  const lStart = seriesBuffer.snapOffsets[latestSnapIdx]
  const lEnd = seriesBuffer.snapOffsets[latestSnapIdx + 1]
  for (let r = lStart; r < lEnd; r++) {
    const cur = midArr[r]
    if (!Number.isFinite(cur)) continue
    const tid = tIds[r]
    latestPresent[tid] = 1
    if (!basePresent[tid]) {
      listed.push({
        titleId: tid,
        key: interner.keyOf(tid),
        name: interner.nameOf(tid),
        rarity: interner.rarityOf(tid),
        mid: cur,
      })
      continue
    }
    const prev = baseMid[tid]
    if (!Number.isFinite(prev) || prev === 0) continue
    const delta = cur - prev
    const pct = delta / prev
    if (pct === 0) continue
    const row = {
      titleId: tid,
      key: interner.keyOf(tid),
      name: interner.nameOf(tid),
      rarity: interner.rarityOf(tid),
      mid: cur,
      delta,
      pct,
    }
    if (pct > 0) up.push(row)
    else down.push(row)
  }

  if (baseSnapIdx >= 0 && baseSnapIdx < seriesBuffer.snapCount) {
    const bStart = seriesBuffer.snapOffsets[baseSnapIdx]
    const bEnd = seriesBuffer.snapOffsets[baseSnapIdx + 1]
    for (let r = bStart; r < bEnd; r++) {
      const m = midArr[r]
      if (!Number.isFinite(m)) continue
      const tid = tIds[r]
      if (!latestPresent[tid]) {
        delisted.push({
          titleId: tid,
          key: interner.keyOf(tid),
          name: interner.nameOf(tid),
          rarity: interner.rarityOf(tid),
        })
      }
    }
  }

  const cmpKey = keyRank
    ? (a, b) => keyRank[a.titleId] - keyRank[b.titleId]
    : (a, b) => compareZh(a.key, b.key)

  up.sort((a, b) => b.pct - a.pct || cmpKey(a, b))
  down.sort((a, b) => a.pct - b.pct || cmpKey(a, b))

  return {
    up: up.length > MOVER_TOP ? up.slice(0, MOVER_TOP) : up,
    down: down.length > MOVER_TOP ? down.slice(0, MOVER_TOP) : down,
    listed,
    delisted,
  }
}

export function boardPair(series, { rangeDays = 7, now = Date.now(), mode = 'short' } = {}) {
  const arr = series || []
  // Fast check if already sorted ascending to avoid redundant clone+sort
  let sorted = true
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].t < arr[i - 1].t) { sorted = false; break }
  }
  const all = sorted ? arr : arr.slice().sort((a, b) => a.t - b.t)

  if (mode === 'short') {
    return {
      latest: all[all.length - 1] || null,
      base: all.length >= 2 ? all[all.length - 2] : null,
      emptyWindow: false,
    }
  }
  const cutoff = rangeCutoff(rangeDays, now)
  // Binary search first snapshot with t >= cutoff
  let lo = 0
  let hi = all.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (all[mid].t < cutoff) lo = mid + 1
    else hi = mid
  }
  if (lo >= all.length) return { latest: null, base: null, emptyWindow: true }
  return { latest: all[all.length - 1], base: all[lo], emptyWindow: false }
}

/** O(log S) columnar version of `boardPair` returning snapshot indices. */
export function boardPairIndices(seriesBuffer, { rangeDays = 7, now = Date.now(), mode = 'short' } = {}) {
  const count = seriesBuffer ? seriesBuffer.snapCount : 0
  if (count === 0) {
    return { latestIdx: -1, baseIdx: -1, emptyWindow: mode !== 'short' }
  }
  if (mode === 'short') {
    return {
      latestIdx: count - 1,
      baseIdx: count >= 2 ? count - 2 : -1,
      emptyWindow: false,
    }
  }
  const cutoff = rangeCutoff(rangeDays, now)
  const ts = seriesBuffer.snapTs
  let lo = 0
  let hi = count
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (ts[mid] < cutoff) lo = mid + 1
    else hi = mid
  }
  if (lo >= count) return { latestIdx: -1, baseIdx: -1, emptyWindow: true }
  return { latestIdx: count - 1, baseIdx: lo, emptyWindow: false }
}

/* ── Axis Ticks & Formatters ─────────────────────────────────────────────── */

export function niceTicks(min, max, n = 4) {
  if (!(max > min)) return [min]
  const span = max - min
  const step0 = span / n
  const mag = Math.pow(10, Math.floor(Math.log10(step0)))
  const err = step0 / mag
  const step = err >= 7.5 ? 10 * mag : err >= 3 ? 5 * mag : err >= 1.5 ? 2 * mag : mag
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks = []
  for (let v = lo; v <= hi + step * 0.25; v += step) {
    ticks.push(Number(Number(v).toPrecision(12)))
  }
  return ticks.length ? ticks : [min, max]
}

export function fmtPrice(v) {
  if (!Number.isFinite(v)) return ''
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10)
}

export function fmtTime(t, rangeDays) {
  const d = new Date(t)
  const md = `${d.getMonth() + 1}-${d.getDate()}`
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (rangeDays === 0) return `${hh}:${mm}`
  if (rangeDays <= 7) return `${md} ${hh}:${mm}`
  return md
}

export function fmtPct(ratio) {
  if (!Number.isFinite(ratio)) return ''
  const p = ratio * 100
  const sign = p > 0 ? '+' : ''
  return `${sign}${(Math.round(p * 10) / 10).toFixed(1)}%`
}

export function fmtBarTip(bar, rangeDays, barMin) {
  const t = Number(bar.t ?? bar.ts)
  const o = Number(bar.o ?? bar.open)
  const h = Number(bar.h ?? bar.high)
  const l = Number(bar.l ?? bar.low)
  const c = Number(bar.c ?? bar.close)
  const chg = c - o
  const sign = chg > 0 ? '+' : ''
  const when = `${fmtTime(t, rangeDays)}–${fmtTime(t + periodMs(rangeDays, barMin), rangeDays)}`
  const lines = [
    when,
    `开 ${fmtPrice(o)}`,
    `高 ${fmtPrice(h)}`,
    `低 ${fmtPrice(l)}`,
    `收 ${fmtPrice(c)}  ${sign}${fmtPrice(chg)}`,
  ]
  const add = (label, raw) => {
    if (raw == null || raw === '') return
    const v = Number(raw)
    if (!Number.isFinite(v)) return
    lines.push(`${label} ${fmtPrice(v)}`)
  }
  add('均5', bar.sma5)
  add('均20', bar.sma20)
  add('上轨', bar.bbUpper)
  add('下轨', bar.bbLower)
  return lines.join('\n')
}
