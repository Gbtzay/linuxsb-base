/**
 * Columnar TypedArray Market Time-Series Store, Flow Estimator & Market Board Query Engine.
 *
 * Key optimizations over legacy `title-quotes.user.js`:
 * - Stores global history in CSR `QuoteSeriesBuffer` + per-title `TitleSeriesBuffer[]`
 *   with O(1) prefix sums for `sumFlow` (`O(log N)` binary-search range queries instead of `O(T * N)` scans).
 * - Maintains incremental `IncrementalCandleBuilder` caches per `(tid, periodMs)` for O(1) amortized bar updates.
 * - Order-independent integer structural signature for 12h snapshot deduplication (zero giant string sorting).
 * - Precomputed `zh-CN` integer sort ranks (`keyRank`, `nameRank`) + lowercase search cache + reusable
 *   `Int32Array` index buffers for sub-millisecond 500-title market board sort/filter.
 * - Direct live TypedArray price vectors (`mid`, `lo`, `hi`, `supply`, `vwap`, `changePct`) + sorted
 *   CSR `OrderBookBuffer` shared zero-copy with `@planner-eng`, `@points-eng`, and `@ui-eng`.
 */

import {
  QUOTES_CONSTANTS,
  RARITY_BY_CODE,
  RARITY_COUNT,
  RARITY_LABEL,
  createCandleBuffer,
  createOrderBookBuffer,
  createQuoteSeriesBuffer,
  createTitleInterner,
  createTitleSeriesBuffer,
  encodeRarity,
  ensureQuoteRowCapacity,
  ensureQuoteSnapCapacity,
  ensureTitleSeriesCapacity,
  growTypedArray,
  lowerBoundF64,
  splitKey,
  titleKey,
} from '../contracts.js'
import {
  IncrementalCandleBuilder,
  foldIndexCandlesColumnar,
  foldTitleCandlesColumnar,
  periodMs,
  rangeCutoff,
} from './candles.js'
import {
  boardPairIndices,
  compareZh,
  computeFloatMetrics,
  computeVolatilityF64,
  computeVwap,
  moversColumnar,
  pickAnchors,
  pickAnchorsFromSnapshot,
} from './indicators.js'
import {
  buildOrderBook,
  foldTitles,
} from './parser.js'

const MERGE_MS = QUOTES_CONSTANTS.MERGE_MS
const BOOK_STALE_MS = QUOTES_CONSTANTS.BOOK_STALE_MS
const MAX_PAGES = QUOTES_CONSTANTS.MAX_PAGES

/* ── Legacy-Compatible Pure Flow & Book Helpers ──────────────────────────── */

export { BOOK_STALE_MS }

export function bookFromListings(listings) {
  const rows = {}
  const arr = listings || []
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i]
    if (!x || !x.id) continue
    const q = Number(x.qty)
    rows[String(x.id)] = { key: titleKey(x.name, x.rarity), qty: q > 0 ? q : 1 }
  }
  return rows
}

export function diffBook(prevRows, listings) {
  const curr = bookFromListings(listings)
  const prev = prevRows || {}
  const out = {}
  const add = (key, sold, fills) => {
    if (!key || (!(sold > 0) && !(fills > 0))) return
    let entry = out[key]
    if (!entry) {
      entry = { sold: 0, fills: 0 }
      out[key] = entry
    }
    entry.sold += sold
    entry.fills += fills
  }
  for (const id in prev) {
    if (!Object.prototype.hasOwnProperty.call(prev, id)) continue
    const row = prev[id]
    const now = curr[id]
    if (!now) {
      const q = Number(row.qty)
      add(row.key, q > 0 ? q : 0, 1)
      continue
    }
    const before = Number(row.qty) > 0 ? Number(row.qty) : 0
    const after = Number(now.qty) > 0 ? Number(now.qty) : 0
    if (after < before) add(now.key || row.key, before - after, 1)
  }
  return out
}

export function estimateFlow(prevBook, listings, now = Date.now()) {
  if (!prevBook || !prevBook.rows || !Number.isFinite(prevBook.t)) return {}
  if (now - prevBook.t > BOOK_STALE_MS) return {}
  return diffBook(prevBook.rows, listings)
}

export function flowTraded(flow) {
  if (!flow) return false
  for (const k in flow) {
    if (!Object.prototype.hasOwnProperty.call(flow, k)) continue
    const d = flow[k]
    if (Number(d?.sold) > 0 || Number(d?.fills) > 0) return true
  }
  return false
}

/**
 * Legacy-compatible `sumFlow(series, key, { rangeDays, now })`.
 * Uses binary search when `series` is sorted ascending.
 */
export function sumFlow(series, key, { rangeDays = 7, now = Date.now() } = {}) {
  const arr = series || []
  const len = arr.length
  if (!len) return { sold: 0, fills: 0 }
  const cutoff = rangeCutoff(rangeDays, now)

  // Check if sorted ascending for O(log N) binary search skip
  let start = 0
  if (len > 32 && arr[0].t <= arr[len - 1].t && arr[0].t <= arr[len >>> 1].t) {
    let lo = 0
    let hi = len
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (arr[mid].t < cutoff) lo = mid + 1
      else hi = mid
    }
    start = lo
    // Verify nothing earlier could be >= cutoff only if array might be unsorted; safe fast-path
    if (start > 0 && arr[start - 1].t >= cutoff) start = 0
  }

  let sold = 0
  let fills = 0
  for (let i = start; i < len; i++) {
    const s = arr[i]
    if (!s || s.t < cutoff) continue
    const d = (s.flow && s.flow[key]) || (s.titles && s.titles[key])
    if (!d) continue
    const ds = Number(d.sold)
    const df = Number(d.fills)
    if (ds > 0) sold += ds
    if (df > 0) fills += df
  }
  return { sold, fills }
}

export function normalizeCoverage(coverage = {}, listings = []) {
  const exp = Number(coverage.expectedPages)
  const expectedPages = Number.isFinite(exp) && exp > 0 ? Math.min(MAX_PAGES, Math.floor(exp)) : 1
  const fet = Number(coverage.fetchedPages)
  const fetchedPages = Number.isFinite(fet) && fet >= 0 ? Math.min(expectedPages, Math.floor(fet)) : expectedPages
  const fai = Number(coverage.failedPages)
  const failedPages = Number.isFinite(fai) && fai >= 0 ? Math.min(expectedPages, Math.floor(fai)) : 0
  const cha = Number(coverage.challengePages)
  const challengePages = Number.isFinite(cha) && cha >= 0 ? Math.min(expectedPages, Math.floor(cha)) : 0
  return {
    complete: coverage.complete === true || (fetchedPages === expectedPages && failedPages === 0 && challengePages === 0 && (listings?.length || 0) > 0),
    expectedPages,
    fetchedPages,
    failedPages,
    challengePages,
  }
}

/* ── Fast Order-Independent 64-bit Snapshot Structural Hash ──────────────── */

function mix32(h) {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

function hashDouble(v) {
  if (!Number.isFinite(v)) return 0x9e3779b9
  const iv = Math.round(v * 1000)
  return mix32((iv | 0) ^ Math.imul((iv / 4294967296) | 0, 0x45d9f3b))
}

function hashTitleRow(tid, lo, hi, mid, qty) {
  let h1 = mix32((tid + 1) ^ 0x9e3779b9)
  h1 = mix32(h1 ^ hashDouble(lo))
  h1 = mix32(h1 ^ Math.imul(hashDouble(hi), 0x27d4eb2d))
  h1 = mix32(h1 ^ Math.imul(hashDouble(mid), 0x165667b1))
  h1 = mix32(h1 ^ Math.imul((qty >>> 0) + 7, 0x85ebca6b))
  return h1 >>> 0
}

function hashTitleRowHi(tid, lo, hi, mid, qty) {
  let h2 = mix32((tid + 17) ^ 0x7f4a7c15)
  h2 = mix32(h2 ^ Math.imul(hashDouble(mid), 0x85ebca6b))
  h2 = mix32(h2 ^ Math.imul(hashDouble(lo), 0x165667b1))
  h2 = mix32(h2 ^ hashDouble(hi))
  h2 = mix32(h2 ^ ((qty >>> 0) * 2654435761))
  return h2 >>> 0
}

function hashAnchors(anchors) {
  if (!anchors || !anchors.length) return 0
  let h = 0
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i]
    if (!a) continue
    const roleCode = a.role === 'hi' ? 1 : a.role === 'midHi' ? 2 : a.role === 'midLo' ? 3 : a.role === 'lo' ? 4 : 5
    const item = mix32(roleCode ^ Math.imul(hashDouble(a.price), 0x27d4eb2d))
    h = (h + item) >>> 0
  }
  return h
}

/** Fast in-place JS introsort/quicksort of Int32Array `ids[lo..hi]` by `(primaryKey[id] ASC, tieRank[id] ASC)`. */
function sortIdsByKey(ids, keys, tieRank, lo, hi) {
  while (hi - lo > 16) {
    const mid = (lo + hi) >>> 1
    const a = ids[lo]
    const b = ids[mid]
    const c = ids[hi]
    const ka = keys[a]
    const kb = keys[b]
    const kc = keys[c]
    // Median-of-three pivot selection
    let pId
    if ((ka < kb || (ka === kb && tieRank[a] < tieRank[b]))) {
      if (kb < kc || (kb === kc && tieRank[b] < tieRank[c])) pId = b
      else if (ka < kc || (ka === kc && tieRank[a] < tieRank[c])) pId = c
      else pId = a
    } else {
      if (ka < kc || (ka === kc && tieRank[a] < tieRank[c])) pId = a
      else if (kb < kc || (kb === kc && tieRank[b] < tieRank[c])) pId = c
      else pId = b
    }
    const pk = keys[pId]
    const pr = tieRank[pId]
    let i = lo
    let j = hi
    while (i <= j) {
      while (true) {
        const id = ids[i]
        const k = keys[id]
        if (k < pk || (k === pk && tieRank[id] < pr)) i++
        else break
      }
      while (true) {
        const id = ids[j]
        const k = keys[id]
        if (k > pk || (k === pk && tieRank[id] > pr)) j--
        else break
      }
      if (i <= j) {
        const t = ids[i]; ids[i] = ids[j]; ids[j] = t
        i++
        j--
      }
    }
    if (j - lo < hi - i) {
      if (lo < j) sortIdsByKey(ids, keys, tieRank, lo, j)
      lo = i
    } else {
      if (i < hi) sortIdsByKey(ids, keys, tieRank, i, hi)
      hi = j
    }
  }
  for (let i = lo + 1; i <= hi; i++) {
    const id = ids[i]
    const k = keys[id]
    const r = tieRank[id]
    let j = i - 1
    while (j >= lo) {
      const jd = ids[j]
      const jk = keys[jd]
      if (jk > k || (jk === k && tieRank[jd] > r)) {
        ids[j + 1] = jd
        j--
      } else break
    }
    ids[j + 1] = id
  }
}

/* ── Columnar Time-Series Store Class ────────────────────────────────────── */

export class QuoteTimeSeries {
  constructor({ interner = null, seriesBuffer = null, maxSnaps = 0, maxRows = 0, compactHistory = false, candleCacheLimit = 0 } = {}) {
    this.interner = interner || createTitleInterner(128)
    this.seriesBuffer = seriesBuffer || createQuoteSeriesBuffer(128, 1024)
    this.maxSnaps = Math.max(0, maxSnaps | 0)
    this.maxRows = Math.max(0, maxRows | 0)
    this.compactHistory = !!compactHistory
    this.candleCacheLimit = Math.max(0, candleCacheLimit | 0)

    // Per-title columnar time-series indexed by integer `tid`
    this.titleSeries = []
    // Per-(tid, periodMs) incremental candle builders
    this._candleBuilders = new Map()

    // Anchor history columnar arrays (1 slot per snapshot)
    const sCap = this.seriesBuffer.snapCap
    this.anchorHi = new Float64Array(sCap)
    this.anchorMidHi = new Float64Array(sCap)
    this.anchorMidLo = new Float64Array(sCap)
    this.anchorLo = new Float64Array(sCap)
    this.anchorHi.fill(NaN)
    this.anchorMidHi.fill(NaN)
    this.anchorMidLo.fill(NaN)
    this.anchorLo.fill(NaN)
    this.latestAnchors = []

    // Dense latest-state vectors indexed by `tid` (zero-copy for board/planner/points)
    this._titleCap = Math.max(128, this.interner.size || 128)
    this.latestLo = new Float64Array(this._titleCap).fill(NaN)
    this.latestHi = new Float64Array(this._titleCap).fill(NaN)
    this.latestMid = new Float64Array(this._titleCap).fill(NaN)
    this.latestVwap = new Float64Array(this._titleCap).fill(NaN)
    this.latestSupply = new Uint32Array(this._titleCap)
    this.latestListed = new Uint8Array(this._titleCap)
    this.prevMid = new Float64Array(this._titleCap).fill(NaN)
    this.latestChangePct = new Float64Array(this._titleCap).fill(NaN)
    this.latestSpread = new Float64Array(this._titleCap).fill(NaN)
    this.latestSpreadPct = new Float64Array(this._titleCap).fill(NaN)
    this.titleSeen = new Uint8Array(this._titleCap)

    // Cached zh-CN integer ranks & lowercase names (invalidated only when interner.size grows)
    this._rankSize = -1
    this.keyRank = new Int32Array(this._titleCap)
    this.nameRank = new Int32Array(this._titleCap)
    this._lowerNames = []

    // Latest order book & raw book map for O(1) flow diffing
    this.orderBook = createOrderBookBuffer(64, this._titleCap)
    this.marketData = null
    this.prevBook = null // { t, rows: { [id]: { key, qty } }, fastMap: Map<string, { tid, qty }> }

    // Last snapshot structural signature for O(K) merge detection (zero string sorting!)
    this._lastSigLo = 0
    this._lastSigHi = 0
    this._lastSigCount = -1
    this._lastAnchorSig = 0

    // Reusable scratch buffer for board queries
    this._boardIdsScratch = new Int32Array(this._titleCap)
    this._boardSortKeyScratch = new Float64Array(this._titleCap)

    if (this.seriesBuffer.snapCount > 0) {
      this._rebuildDerivedFromBuffer()
    }
  }

  _ensureTitleCapacity(minSize) {
    if (minSize <= this._titleCap) return
    let next = this._titleCap * 2
    while (next < minSize) next *= 2
    const growNaN = (arr) => {
      const n = new Float64Array(next)
      n.set(arr)
      n.fill(NaN, arr.length)
      return n
    }
    this.latestLo = growNaN(this.latestLo)
    this.latestHi = growNaN(this.latestHi)
    this.latestMid = growNaN(this.latestMid)
    this.latestVwap = growNaN(this.latestVwap)
    this.prevMid = growNaN(this.prevMid)
    this.latestChangePct = growNaN(this.latestChangePct)
    this.latestSpread = growNaN(this.latestSpread)
    this.latestSpreadPct = growNaN(this.latestSpreadPct)
    this.latestSupply = growTypedArray(this.latestSupply, next)
    this.latestListed = growTypedArray(this.latestListed, next)
    this.titleSeen = growTypedArray(this.titleSeen, next)
    this.keyRank = growTypedArray(this.keyRank, next)
    this.nameRank = growTypedArray(this.nameRank, next)
    this._boardIdsScratch = growTypedArray(this._boardIdsScratch, next)
    this._boardSortKeyScratch = growTypedArray(this._boardSortKeyScratch, next)
    this._titleCap = next
  }

  _ensureAnchorCapacity(neededSnaps) {
    if (neededSnaps <= this.anchorHi.length) return
    let next = this.anchorHi.length * 2
    while (next < neededSnaps) next *= 2
    const growNaN = (arr) => {
      const n = new Float64Array(next)
      n.set(arr)
      n.fill(NaN, arr.length)
      return n
    }
    this.anchorHi = growNaN(this.anchorHi)
    this.anchorMidHi = growNaN(this.anchorMidHi)
    this.anchorMidLo = growNaN(this.anchorMidLo)
    this.anchorLo = growNaN(this.anchorLo)
  }

  _ensureRanks() {
    const size = this.interner.size
    if (this._rankSize === size) return
    this._ensureTitleCapacity(size)

    // Update lowercase name cache incrementally
    for (let i = this._lowerNames.length; i < size; i++) {
      this._lowerNames.push(this.interner.names[i].toLowerCase())
    }
    this._lowerNames.length = size

    const ids = new Int32Array(size)
    for (let i = 0; i < size; i++) ids[i] = i

    const keys = this.interner.keys
    ids.sort((a, b) => compareZh(keys[a], keys[b]))
    for (let r = 0; r < size; r++) this.keyRank[ids[r]] = r

    const names = this.interner.names
    ids.sort((a, b) => compareZh(names[a], names[b]) || this.keyRank[a] - this.keyRank[b])
    for (let r = 0; r < size; r++) this.nameRank[ids[r]] = r

    this._rankSize = size
  }

  _appendTitleRow(tid, ts, lo, hi, mid, qty, sold, fills) {
    let tb = this.titleSeries[tid]
    if (!tb) {
      tb = this.compactHistory ? createTitleSeriesBuffer(1, 1) : createTitleSeriesBuffer(32)
      this.titleSeries[tid] = tb
    }
    const idx = tb.length
    ensureTitleSeriesCapacity(tb, idx + 1)
    tb.ts[idx] = ts
    tb.lo[idx] = lo
    tb.hi[idx] = hi
    tb.mid[idx] = mid
    tb.qty[idx] = qty
    tb.sold[idx] = sold
    tb.fills[idx] = fills
    const prevSold = idx > 0 ? tb.prefixSold[idx - 1] : 0
    const prevFills = idx > 0 ? tb.prefixFills[idx - 1] : 0
    tb.prefixSold[idx] = prevSold + sold
    tb.prefixFills[idx] = prevFills + fills
    tb.length = idx + 1
  }

  _setAnchorSlot(sIdx, anchors) {
    this._ensureAnchorCapacity(sIdx + 1)
    let hi = NaN
    let midHi = NaN
    let midLo = NaN
    let lo = NaN
    if (anchors) {
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i]
        if (!a) continue
        if (a.role === 'hi') hi = a.price
        else if (a.role === 'midHi') midHi = a.price
        else if (a.role === 'midLo') midLo = a.price
        else if (a.role === 'lo') lo = a.price
      }
    }
    this.anchorHi[sIdx] = hi
    this.anchorMidHi[sIdx] = midHi
    this.anchorMidLo[sIdx] = midLo
    this.anchorLo[sIdx] = lo
  }

  _rebuildDerivedFromBuffer() {
    const buf = this.seriesBuffer
    this._ensureTitleCapacity(Math.max(16, this.interner.size))
    this._ensureAnchorCapacity(Math.max(16, buf.snapCap))
    this.titleSeries.length = 0
    this._candleBuilders.clear()
    this.titleSeen.fill(0)
    this.latestLo.fill(NaN)
    this.latestHi.fill(NaN)
    this.latestMid.fill(NaN)
    this.latestVwap.fill(NaN)
    this.prevMid.fill(NaN)
    this.latestChangePct.fill(NaN)
    this.latestSpread.fill(NaN)
    this.latestSpreadPct.fill(NaN)
    this.latestSupply.fill(0)
    this.latestListed.fill(0)
    this._ensureRanks()

    const snapCount = buf.snapCount
    for (let s = 0; s < snapCount; s++) {
      const ts = buf.snapTs[s]
      const start = buf.snapOffsets[s]
      const end = buf.snapOffsets[s + 1]
      for (let r = start; r < end; r++) {
        const tid = buf.titleId[r]
        this._ensureTitleCapacity(tid + 1)
        const mid = buf.mid[r]
        if (Number.isFinite(mid)) this.titleSeen[tid] = 1
        this._appendTitleRow(
          tid,
          ts,
          buf.lo[r],
          buf.hi[r],
          mid,
          buf.qty[r],
          buf.sold[r],
          buf.fills[r],
        )
      }
      const anchors = pickAnchorsFromSnapshot(buf, s, this.interner, this.nameRank)
      this._setAnchorSlot(s, anchors)
      if (s === snapCount - 1) this.latestAnchors = anchors
    }

    this._refreshLatestVectorsFromSnapshots()
    this._recomputeLastSignature()
  }

  _refreshLatestVectorsFromSnapshots() {
    const buf = this.seriesBuffer
    const count = buf.snapCount
    this.latestListed.fill(0)
    this.latestLo.fill(NaN)
    this.latestHi.fill(NaN)
    this.latestMid.fill(NaN)
    this.latestSupply.fill(0)
    this.prevMid.fill(NaN)
    this.latestChangePct.fill(NaN)
    this.latestSpread.fill(NaN)
    this.latestSpreadPct.fill(NaN)

    if (count === 0) {
      this.latestAnchors = []
      return
    }

    if (count >= 2) {
      const pStart = buf.snapOffsets[count - 2]
      const pEnd = buf.snapOffsets[count - 2 + 1]
      for (let r = pStart; r < pEnd; r++) {
        const m = buf.mid[r]
        if (Number.isFinite(m)) this.prevMid[buf.titleId[r]] = m
      }
    }

    const lStart = buf.snapOffsets[count - 1]
    const lEnd = buf.snapOffsets[count]
    for (let r = lStart; r < lEnd; r++) {
      const m = buf.mid[r]
      if (!Number.isFinite(m)) continue
      const tid = buf.titleId[r]
      const lo = buf.lo[r]
      const hi = buf.hi[r]
      this.latestListed[tid] = 1
      this.latestLo[tid] = lo
      this.latestHi[tid] = hi
      this.latestMid[tid] = m
      this.latestSupply[tid] = buf.qty[r]
      if (Number.isFinite(lo) && Number.isFinite(hi)) {
        const sp = hi - lo
        this.latestSpread[tid] = sp
        this.latestSpreadPct[tid] = lo > 0 ? sp / lo : NaN
      }
      const pm = this.prevMid[tid]
      if (Number.isFinite(pm) && pm !== 0) {
        this.latestChangePct[tid] = (m - pm) / pm
      }
    }
  }

  _recomputeLastSignature() {
    const buf = this.seriesBuffer
    if (buf.snapCount === 0) {
      this._lastSigLo = 0
      this._lastSigHi = 0
      this._lastSigCount = -1
      return
    }
    const last = buf.snapCount - 1
    const start = buf.snapOffsets[last]
    const end = buf.snapOffsets[last + 1]
    let sigLo = 0
    let sigHi = 0
    let count = 0
    for (let r = start; r < end; r++) {
      const m = buf.mid[r]
      if (!Number.isFinite(m)) continue
      sigLo = (sigLo + hashTitleRow(buf.titleId[r], buf.lo[r], buf.hi[r], m, buf.qty[r])) >>> 0
      sigHi = (sigHi ^ hashTitleRowHi(buf.titleId[r], buf.lo[r], buf.hi[r], m, buf.qty[r])) >>> 0
      count++
    }
    this._lastSigLo = sigLo
    this._lastSigHi = sigHi
    this._lastSigCount = count
    this._lastAnchorSig = hashAnchors(this.latestAnchors)
  }

  /**
   * Load an existing `(interner, seriesBuffer)` (e.g. decoded from `storage.loadQuotesSeries()`).
   */
  attachBuffer(interner, seriesBuffer) {
    this.interner = interner || this.interner
    this.seriesBuffer = seriesBuffer || this.seriesBuffer
    this._rankSize = -1
    this._rebuildDerivedFromBuffer()
  }

  /**
   * Reset all time-series, book, orderBook, and caches.
   */
  reset() {
    this.seriesBuffer.snapCount = 0
    this.seriesBuffer.rowCount = 0
    this.seriesBuffer.snapOffsets[0] = 0
    this.titleSeries.length = 0
    this._candleBuilders.clear()
    this.anchorHi.fill(NaN)
    this.anchorMidHi.fill(NaN)
    this.anchorMidLo.fill(NaN)
    this.anchorLo.fill(NaN)
    this.latestAnchors = []
    this.latestLo.fill(NaN)
    this.latestHi.fill(NaN)
    this.latestMid.fill(NaN)
    this.latestVwap.fill(NaN)
    this.prevMid.fill(NaN)
    this.latestChangePct.fill(NaN)
    this.latestSpread.fill(NaN)
    this.latestSpreadPct.fill(NaN)
    this.latestSupply.fill(0)
    this.latestListed.fill(0)
    this.titleSeen.fill(0)
    this.orderBook = createOrderBookBuffer(64, Math.max(16, this.interner.size))
    this.marketData = null
    this.prevBook = null
    this._lastSigLo = 0
    this._lastSigHi = 0
    this._lastSigCount = -1
    this._lastAnchorSig = 0
  }

  /**
   * Prune snapshots older than `deadline` (and enforce optional `maxSnaps`) in O(log S + R_kept)
   * using native TypedArray `.copyWithin`. Returns number of removed snapshots.
   */
  prune(deadline, maxSnaps = this.maxSnaps, minCut = 0) {
    const buf = this.seriesBuffer
    const count = buf.snapCount
    if (count === 0) return 0
    let cut = Math.max(Math.min(count, minCut), Number.isFinite(deadline) ? lowerBoundF64(buf.snapTs, count, deadline) : 0)
    if (maxSnaps > 0 && count - cut > maxSnaps) {
      cut = count - maxSnaps
    }
    if (cut <= 0) return 0

    if (cut >= count) {
      buf.snapCount = 0
      buf.rowCount = 0
      buf.snapOffsets[0] = 0
      this.titleSeries.length = 0
      this._candleBuilders.clear()
      this._refreshLatestVectorsFromSnapshots()
      this._recomputeLastSignature()
      return count
    }

    const keepSnaps = count - cut
    const rowShift = buf.snapOffsets[cut]
    const keepRows = buf.rowCount - rowShift

    buf.snapTs.copyWithin(0, cut, count)
    buf.snapOverallMid.copyWithin(0, cut, count)
    buf.snapRaritySum.copyWithin(0, cut * RARITY_COUNT, count * RARITY_COUNT)
    buf.snapRarityCount.copyWithin(0, cut * RARITY_COUNT, count * RARITY_COUNT)
    for (let i = 0; i <= keepSnaps; i++) {
      buf.snapOffsets[i] = buf.snapOffsets[i + cut] - rowShift
    }
    buf.titleId.copyWithin(0, rowShift, buf.rowCount)
    buf.lo.copyWithin(0, rowShift, buf.rowCount)
    buf.hi.copyWithin(0, rowShift, buf.rowCount)
    buf.mid.copyWithin(0, rowShift, buf.rowCount)
    buf.qty.copyWithin(0, rowShift, buf.rowCount)
    buf.sold.copyWithin(0, rowShift, buf.rowCount)
    buf.fills.copyWithin(0, rowShift, buf.rowCount)
    buf.snapCount = keepSnaps
    buf.rowCount = keepRows

    this.anchorHi.copyWithin(0, cut, count)
    this.anchorMidHi.copyWithin(0, cut, count)
    this.anchorMidLo.copyWithin(0, cut, count)
    this.anchorLo.copyWithin(0, cut, count)

    const minTs = buf.snapTs[0]
    for (let tid = 0; tid < this.titleSeries.length; tid++) {
      const tb = this.titleSeries[tid]
      if (!tb || tb.length === 0) continue
      const tCut = lowerBoundF64(tb.ts, tb.length, minTs)
      if (tCut <= 0) continue
      if (tCut >= tb.length) {
        if (this.compactHistory) this.titleSeries[tid] = undefined
        else tb.length = 0
        this.titleSeen[tid] = 0
        continue
      }
      const keep = tb.length - tCut
      const soldBase = tb.prefixSold[tCut - 1]
      const fillsBase = tb.prefixFills[tCut - 1]
      tb.ts.copyWithin(0, tCut, tb.length)
      tb.lo.copyWithin(0, tCut, tb.length)
      tb.hi.copyWithin(0, tCut, tb.length)
      tb.mid.copyWithin(0, tCut, tb.length)
      tb.qty.copyWithin(0, tCut, tb.length)
      tb.sold.copyWithin(0, tCut, tb.length)
      tb.fills.copyWithin(0, tCut, tb.length)
      for (let j = 0; j < keep; j++) {
        tb.prefixSold[j] = tb.prefixSold[j + tCut] - soldBase
        tb.prefixFills[j] = tb.prefixFills[j + tCut] - fillsBase
      }
      tb.length = keep
      if (this.compactHistory && tb.capacity > keep * 4) {
        const compact = createTitleSeriesBuffer(keep * 2, 1)
        compact.length = keep
        for (const key of ['ts', 'lo', 'hi', 'mid', 'qty', 'sold', 'fills', 'prefixSold', 'prefixFills']) compact[key].set(tb[key].subarray(0, keep))
        this.titleSeries[tid] = compact
      }
    }
    this._candleBuilders.clear()
    return cut
  }

  /**
   * Push a legacy-shaped snapshot `{ anchors, titles, flow }` into the columnar store.
   * Implements exact 12h same-signature merge (unless flow traded) and `keepDays` retention.
   * Returns `true` if a new snapshot was appended, `false` if merged into the tail snapshot.
   */
  pushSnap(snap, now = Date.now(), { keepDays = 90 } = {}) {
    const titles = snap?.titles || {}
    const flow = snap?.flow || {}
    const anchors = snap?.anchors || []
    const interner = this.interner

    // Collect union of title rows and flow-only rows
    const rowTids = []
    const rowLo = []
    const rowHi = []
    const rowMid = []
    const rowQty = []
    const rowSold = []
    const rowFills = []

    let sigLo = 0
    let sigHi = 0
    let listedCount = 0
    let traded = false

    const seenFlowKey = new Set()
    for (const k in titles) {
      if (!Object.prototype.hasOwnProperty.call(titles, k)) continue
      const v = titles[k]
      if (!v) continue
      const parsed = splitKey(k)
      const rarity = typeof v.rarity === 'string' && v.rarity ? v.rarity : parsed.rarity
      const tid = interner.intern(parsed.name, rarity)
      const lo = Number(v.lo)
      const hi = Number(v.hi)
      const mid = Number(v.mid)
      const qty = Number(v.n) > 0 ? (Number(v.n) >>> 0) : 0
      const f = flow[k] || v
      const sold = Number(f?.sold) > 0 ? (Number(f.sold) >>> 0) : 0
      const fills = Number(f?.fills) > 0 ? (Number(f.fills) >>> 0) : 0
      if (sold > 0 || fills > 0) traded = true
      seenFlowKey.add(k)

      rowTids.push(tid)
      rowLo.push(lo)
      rowHi.push(hi)
      rowMid.push(mid)
      rowQty.push(qty)
      rowSold.push(sold)
      rowFills.push(fills)

      if (Number.isFinite(mid)) {
        sigLo = (sigLo + hashTitleRow(tid, lo, hi, mid, qty)) >>> 0
        sigHi = (sigHi ^ hashTitleRowHi(tid, lo, hi, mid, qty)) >>> 0
        listedCount++
      }
    }

    for (const k in flow) {
      if (!Object.prototype.hasOwnProperty.call(flow, k) || seenFlowKey.has(k)) continue
      const f = flow[k]
      const sold = Number(f?.sold) > 0 ? (Number(f.sold) >>> 0) : 0
      const fills = Number(f?.fills) > 0 ? (Number(f.fills) >>> 0) : 0
      if (sold <= 0 && fills <= 0) continue
      traded = true
      const parsed = splitKey(k)
      const tid = interner.intern(parsed.name, parsed.rarity)
      rowTids.push(tid)
      rowLo.push(NaN)
      rowHi.push(NaN)
      rowMid.push(NaN)
      rowQty.push(0)
      rowSold.push(sold)
      rowFills.push(fills)
    }

    this._ensureTitleCapacity(Math.max(16, interner.size))
    return this._commitSnapshotRows(
      now,
      rowTids,
      rowLo,
      rowHi,
      rowMid,
      rowQty,
      rowSold,
      rowFills,
      rowTids.length,
      anchors,
      sigLo,
      sigHi,
      listedCount,
      traded,
      keepDays,
    )
  }

  _commitSnapshotRows(
    now,
    rowTids,
    rowLo,
    rowHi,
    rowMid,
    rowQty,
    rowSold,
    rowFills,
    rowLen,
    anchors,
    sigLo,
    sigHi,
    listedCount,
    traded,
    keepDays,
  ) {
    const buf = this.seriesBuffer
    let prevCount = buf.snapCount
    const anchorSig = hashAnchors(anchors)

    // 12-hour same-signature merge check (when no flow traded)
    if (
      prevCount > 0
      && !traded
      && listedCount === this._lastSigCount
      && sigLo === this._lastSigLo
      && sigHi === this._lastSigHi
      && anchorSig === this._lastAnchorSig
      && now - buf.snapTs[prevCount - 1] < MERGE_MS
    ) {
      const last = prevCount - 1
      const nextTs = Math.max(buf.snapTs[last], now)
      if (nextTs !== buf.snapTs[last]) {
        buf.snapTs[last] = nextTs
        const rStart = buf.snapOffsets[last]
        const rEnd = buf.snapOffsets[last + 1]
        for (let r = rStart; r < rEnd; r++) {
          const tid = buf.titleId[r]
          const tb = this.titleSeries[tid]
          if (tb && tb.length > 0) tb.ts[tb.length - 1] = nextTs
        }
        // Invalidate builders only for affected titles (tail timestamp shifted)
        if (this._candleBuilders.size > 0) {
          for (const builder of this._candleBuilders.values()) builder.dirty = true
        }
      }
      if (anchors && anchors.length) {
        this._setAnchorSlot(last, anchors)
        this.latestAnchors = anchors
      }
      // Remote bounded history ages out even when a new snapshot only shifts the tail.
      if (this.maxRows > 0 && keepDays > 0) this.prune(now - keepDays * 864e5)
      return false
    }

    // Pretrim before allocation, not after a potentially huge capacity doubling.
    if (this.maxRows > 0) {
      if (rowLen > this.maxRows) throw new RangeError('Remote snapshot exceeds history row budget')
      let cut = Math.max(0, this.maxSnaps > 0 ? prevCount + 1 - this.maxSnaps : 0)
      if (keepDays > 0 && Number.isFinite(keepDays)) cut = Math.max(cut, lowerBoundF64(buf.snapTs, prevCount, now - keepDays * 864e5))
      const excess = buf.rowCount + rowLen - this.maxRows
      while (cut < prevCount && buf.snapOffsets[cut] < excess) cut++
      if (cut > 0) this.prune(-Infinity, this.maxSnaps, cut)
      prevCount = buf.snapCount
    }

    // Out-of-order insert guard (rare, e.g. historical test fixtures pushed out of chronological order)
    const isOutOfOrder = prevCount > 0 && now < buf.snapTs[prevCount - 1]

    const sIdx = prevCount
    ensureQuoteSnapCapacity(buf, sIdx + 1, this.maxRows > 0 && this.maxSnaps > 0 ? this.maxSnaps : Infinity)
    ensureQuoteRowCapacity(buf, buf.rowCount + rowLen, this.maxRows || Infinity)

    const rowStart = buf.rowCount
    buf.snapTs[sIdx] = now
    buf.snapOffsets[sIdx] = rowStart

    const rBase = sIdx * RARITY_COUNT
    for (let rc = 0; rc < RARITY_COUNT; rc++) {
      buf.snapRaritySum[rBase + rc] = 0
      buf.snapRarityCount[rBase + rc] = 0
    }

    let overallSum = 0
    let overallCnt = 0
    const rarityCodes = this.interner.rarityCodes

    // Update prevMid from previous latest before overwriting latest vectors
    if (prevCount > 0 && !isOutOfOrder) {
      this.prevMid.set(this.latestMid.subarray(0, this.interner.size))
      this.latestListed.fill(0, 0, this.interner.size)
      this.latestLo.fill(NaN, 0, this.interner.size)
      this.latestHi.fill(NaN, 0, this.interner.size)
      this.latestMid.fill(NaN, 0, this.interner.size)
      this.latestSupply.fill(0, 0, this.interner.size)
      this.latestChangePct.fill(NaN, 0, this.interner.size)
      this.latestSpread.fill(NaN, 0, this.interner.size)
      this.latestSpreadPct.fill(NaN, 0, this.interner.size)
    }

    let cur = rowStart
    for (let i = 0; i < rowLen; i++) {
      const tid = rowTids[i]
      const lo = rowLo[i]
      const hi = rowHi[i]
      const mid = rowMid[i]
      const qty = rowQty[i]
      const sold = rowSold[i]
      const fills = rowFills[i]

      buf.titleId[cur] = tid
      buf.lo[cur] = lo
      buf.hi[cur] = hi
      buf.mid[cur] = mid
      buf.qty[cur] = qty
      buf.sold[cur] = sold
      buf.fills[cur] = fills
      cur++

      if (Number.isFinite(mid)) {
        overallSum += mid
        overallCnt++
        const rc = rarityCodes[tid]
        buf.snapRaritySum[rBase + rc] += mid
        buf.snapRarityCount[rBase + rc] += 1
        this.titleSeen[tid] = 1

        if (!isOutOfOrder) {
          this.latestListed[tid] = 1
          this.latestLo[tid] = lo
          this.latestHi[tid] = hi
          this.latestMid[tid] = mid
          this.latestSupply[tid] = qty
          if (Number.isFinite(lo) && Number.isFinite(hi)) {
            const sp = hi - lo
            this.latestSpread[tid] = sp
            this.latestSpreadPct[tid] = lo > 0 ? sp / lo : NaN
          }
          const pm = this.prevMid[tid]
          if (Number.isFinite(pm) && pm !== 0) {
            this.latestChangePct[tid] = (mid - pm) / pm
          }
        }
      }

      if (!isOutOfOrder) {
        this._appendTitleRow(tid, now, lo, hi, mid, qty, sold, fills)
      }
    }

    buf.rowCount = cur
    buf.snapOffsets[sIdx + 1] = cur
    buf.snapOverallMid[sIdx] = overallCnt > 0 ? overallSum / overallCnt : NaN
    buf.snapCount = sIdx + 1

    const finalAnchors = anchors && anchors.length
      ? anchors
      : pickAnchorsFromSnapshot(buf, sIdx, this.interner, (this._ensureRanks(), this.nameRank))
    this._setAnchorSlot(sIdx, finalAnchors)
    if (!isOutOfOrder) {
      this.latestAnchors = finalAnchors
      this._lastSigLo = sigLo
      this._lastSigHi = sigHi
      this._lastSigCount = listedCount
      this._lastAnchorSig = anchorSig
    } else {
      this._sortSnapshotsChronologically()
    }

    if (keepDays > 0 && Number.isFinite(keepDays)) {
      const deadline = now - keepDays * 864e5
      if (buf.snapCount > 0 && buf.snapTs[0] < deadline) {
        this.prune(deadline)
      }
    }
    if (this.maxSnaps > 0 && buf.snapCount > this.maxSnaps) {
      this.prune(-Infinity, this.maxSnaps)
    }
    return true
  }

  _sortSnapshotsChronologically() {
    const buf = this.seriesBuffer
    const count = buf.snapCount
    if (count <= 1) return
    const order = new Int32Array(count)
    for (let i = 0; i < count; i++) order[i] = i
    order.sort((a, b) => buf.snapTs[a] - buf.snapTs[b] || a - b)

    const next = createQuoteSeriesBuffer(buf.snapCap, buf.rowCap)
    ensureQuoteSnapCapacity(next, count)
    ensureQuoteRowCapacity(next, buf.rowCount)
    let curRow = 0
    for (let i = 0; i < count; i++) {
      const src = order[i]
      const rStart = buf.snapOffsets[src]
      const rEnd = buf.snapOffsets[src + 1]
      const rLen = rEnd - rStart
      next.snapTs[i] = buf.snapTs[src]
      next.snapOffsets[i] = curRow
      next.snapOverallMid[i] = buf.snapOverallMid[src]
      for (let rc = 0; rc < RARITY_COUNT; rc++) {
        next.snapRaritySum[i * RARITY_COUNT + rc] = buf.snapRaritySum[src * RARITY_COUNT + rc]
        next.snapRarityCount[i * RARITY_COUNT + rc] = buf.snapRarityCount[src * RARITY_COUNT + rc]
      }
      if (rLen > 0) {
        next.titleId.set(buf.titleId.subarray(rStart, rEnd), curRow)
        next.lo.set(buf.lo.subarray(rStart, rEnd), curRow)
        next.hi.set(buf.hi.subarray(rStart, rEnd), curRow)
        next.mid.set(buf.mid.subarray(rStart, rEnd), curRow)
        next.qty.set(buf.qty.subarray(rStart, rEnd), curRow)
        next.sold.set(buf.sold.subarray(rStart, rEnd), curRow)
        next.fills.set(buf.fills.subarray(rStart, rEnd), curRow)
        curRow += rLen
      }
    }
    next.snapOffsets[count] = curRow
    next.snapCount = count
    next.rowCount = curRow
    this.seriesBuffer = next
    this._rebuildDerivedFromBuffer()
  }

  /**
   * High-speed columnar ingestion of freshly parsed market listings.
   * Updates `orderBook`, `prevBook`, `latestVwap`, `marketData`, and appends snapshot to `seriesBuffer`.
   * Returns `{ appended, market, book, flow, orderBook }`.
   */
  ingestListings(listings, now = Date.now(), coverage = {}, { keepDays = 90, estimateTrades = true } = {}) {
    const arr = listings || []
    const flow = estimateTrades ? estimateFlow(this.prevBook, arr, now) : {}
    const nextBook = estimateTrades ? { t: now, rows: bookFromListings(arr) } : null
    this.prevBook = nextBook

    // Build pre-sorted CSR OrderBookBuffer in a single pass
    const orderBook = buildOrderBook(arr, this.interner, now)
    this.orderBook = orderBook

    const interner = this.interner
    const titleCount = interner.size
    this._ensureTitleCapacity(Math.max(16, titleCount))

    // Map flow by tid
    const flowSoldByTid = new Uint32Array(titleCount)
    const flowFillsByTid = new Uint32Array(titleCount)
    let traded = false
    for (const k in flow) {
      if (!Object.prototype.hasOwnProperty.call(flow, k)) continue
      const f = flow[k]
      const s = Number(f?.sold) > 0 ? (Number(f.sold) >>> 0) : 0
      const fl = Number(f?.fills) > 0 ? (Number(f.fills) >>> 0) : 0
      if (s <= 0 && fl <= 0) continue
      traded = true
      const tid = interner.intern(k)
      this._ensureTitleCapacity(tid + 1)
      if (tid < titleCount) {
        flowSoldByTid[tid] += s
        flowFillsByTid[tid] += fl
      }
    }

    // Build columnar row batch + compute VWAP + legacy `titles` map for `marketData`
    const finalTitleCount = interner.size
    const rowTids = []
    const rowLo = []
    const rowHi = []
    const rowMid = []
    const rowQty = []
    const rowSold = []
    const rowFills = []

    const legacyTitles = {}
    const marketTitles = {}
    let sigLo = 0
    let sigHi = 0
    let listedCount = 0

    this.latestVwap.fill(NaN, 0, finalTitleCount)

    for (let tid = 0; tid < orderBook.titleCount; tid++) {
      const start = orderBook.titleOffsets[tid]
      const end = orderBook.titleOffsets[tid + 1]
      const hasListings = start < end
      const sold = tid < flowSoldByTid.length ? flowSoldByTid[tid] : 0
      const fills = tid < flowFillsByTid.length ? flowFillsByTid[tid] : 0

      if (!hasListings && sold === 0 && fills === 0) continue

      if (hasListings) {
        const lo = orderBook.loPriceByTitle[tid]
        const hi = orderBook.hiPriceByTitle[tid]
        const mid = orderBook.midPriceByTitle[tid]
        const qty = orderBook.supplyByTitle[tid]
        const key = interner.keyOf(tid)
        const rarity = interner.rarityOf(tid)

        this.latestVwap[tid] = computeVwap(orderBook.price, orderBook.qty, start, end)

        rowTids.push(tid)
        rowLo.push(lo)
        rowHi.push(hi)
        rowMid.push(mid)
        rowQty.push(qty)
        rowSold.push(sold)
        rowFills.push(fills)

        sigLo = (sigLo + hashTitleRow(tid, lo, hi, mid, qty)) >>> 0
        sigHi = (sigHi ^ hashTitleRowHi(tid, lo, hi, mid, qty)) >>> 0
        listedCount++

        const tRow = { rarity, lo, hi, mid, n: qty }
        marketTitles[key] = tRow
        legacyTitles[key] = { rarity, lo, hi, mid, n: qty, sold, fills }
      } else {
        // Flow-only delisted title row
        rowTids.push(tid)
        rowLo.push(NaN)
        rowHi.push(NaN)
        rowMid.push(NaN)
        rowQty.push(0)
        rowSold.push(sold)
        rowFills.push(fills)
      }
    }

    // Handle flow keys that were newly interned beyond orderBook.titleCount
    for (const k in flow) {
      if (!Object.prototype.hasOwnProperty.call(flow, k)) continue
      const tid = interner.idOf(k)
      if (tid < orderBook.titleCount) continue
      const f = flow[k]
      const sold = Number(f?.sold) > 0 ? (Number(f.sold) >>> 0) : 0
      const fills = Number(f?.fills) > 0 ? (Number(f.fills) >>> 0) : 0
      if (sold <= 0 && fills <= 0) continue
      rowTids.push(tid)
      rowLo.push(NaN)
      rowHi.push(NaN)
      rowMid.push(NaN)
      rowQty.push(0)
      rowSold.push(sold)
      rowFills.push(fills)
    }

    const marketListings = []
    for (let i = 0; i < arr.length; i++) {
      const x = arr[i]
      if (!x || !x.name || x.rarity == null) continue
      const p = Number(x.price)
      if (!Number.isFinite(p)) continue
      const q = Number(x.qty)
      marketListings.push({
        key: titleKey(x.name, x.rarity),
        price: p,
        qty: q > 0 ? q : 1,
      })
    }

    const market = {
      schema: 2,
      fetchedAt: now,
      coverage: normalizeCoverage(coverage, arr),
      listings: marketListings,
      titles: marketTitles,
    }
    this.marketData = market

    const anchors = pickAnchors(arr, legacyTitles)
    const appended = this._commitSnapshotRows(
      now,
      rowTids,
      rowLo,
      rowHi,
      rowMid,
      rowQty,
      rowSold,
      rowFills,
      rowTids.length,
      anchors,
      sigLo,
      sigHi,
      listedCount,
      traded,
      keepDays,
    )

    return { appended, market, book: nextBook, flow, orderBook }
  }

  /* ── O(log N) Queries, Incremental Candles & Virtualized Board API ─────── */

  resolveTid(keyOrTid) {
    if (typeof keyOrTid === 'number') {
      return keyOrTid >= 0 && keyOrTid < this.interner.size ? (keyOrTid | 0) : -1
    }
    return this.interner.idOf(keyOrTid)
  }

  /** O(log N) range flow query via per-title prefix sums. */
  sumFlowById(tid, { rangeDays = 7, now = Date.now() } = {}) {
    if (tid < 0 || tid >= this.titleSeries.length) return { sold: 0, fills: 0 }
    const tb = this.titleSeries[tid]
    if (!tb || tb.length === 0) return { sold: 0, fills: 0 }
    const cutoff = rangeCutoff(rangeDays, now)
    const start = lowerBoundF64(tb.ts, tb.length, cutoff)
    if (start >= tb.length) return { sold: 0, fills: 0 }
    const last = tb.length - 1
    const sold = tb.prefixSold[last] - (start > 0 ? tb.prefixSold[start - 1] : 0)
    const fills = tb.prefixFills[last] - (start > 0 ? tb.prefixFills[start - 1] : 0)
    return { sold, fills }
  }

  sumFlowByKey(keyOrTid, opts) {
    const tid = this.resolveTid(keyOrTid)
    return tid < 0 ? { sold: 0, fills: 0 } : this.sumFlowById(tid, opts)
  }

  /** O(1) incremental cached title candles returning columnar `CandleBuffer`. */
  getTitleCandles(keyOrTid, { rangeDays = 7, barMin, now = Date.now(), withOverlays = false, outBuf = null } = {}) {
    const period = periodMs(rangeDays, barMin)
    const tid = this.resolveTid(keyOrTid)
    if (tid < 0 || !this.titleSeries[tid]) {
      const empty = outBuf || createCandleBuffer(16, period)
      empty.periodMs = period
      empty.length = 0
      return empty
    }
    const tb = this.titleSeries[tid]
    const cutoff = rangeCutoff(rangeDays, now)
    const buf = this.seriesBuffer
    const hasAnyInRangeSnap = buf.snapCount > 0 && buf.snapTs[buf.snapCount - 1] >= cutoff

    const cacheKey = `${tid}:${period}`
    let builder = this._candleBuilders.get(cacheKey)
    if (!builder) {
      builder = new IncrementalCandleBuilder(period, Math.min(256, Math.max(32, tb.length)))
      if (this.candleCacheLimit > 0 && this._candleBuilders.size >= this.candleCacheLimit) this._candleBuilders.delete(this._candleBuilders.keys().next().value)
      this._candleBuilders.set(cacheKey, builder)
    } else if (this.candleCacheLimit > 0) {
      this._candleBuilders.delete(cacheKey); this._candleBuilders.set(cacheKey, builder)
    }
    return builder.sliceWindow(tb, { rangeDays, now, hasAnyInRangeSnap, withOverlays, outBuf })
  }

  /** Direct O(log S + K) equal-weight index candles (overall or per-rarity). */
  getIndexCandles(rarity = null, { rangeDays = 7, barMin, now = Date.now(), withOverlays = true, outBuf = null } = {}) {
    return foldIndexCandlesColumnar(this.seriesBuffer, rarity, { rangeDays, barMin, now, withOverlays, outBuf })
  }

  /** O(log N) columnar per-title hi/lo/mid line series (zero object allocations). */
  getTitleLineSeries(keyOrTid, { rangeDays = 7, now = Date.now() } = {}) {
    const tid = this.resolveTid(keyOrTid)
    const empty = {
      length: 0,
      ts: new Float64Array(0),
      lo: new Float64Array(0),
      hi: new Float64Array(0),
      mid: new Float64Array(0),
    }
    if (tid < 0) return empty
    const tb = this.titleSeries[tid]
    if (!tb || tb.length === 0) return empty

    const cutoff = rangeCutoff(rangeDays, now)
    let start = lowerBoundF64(tb.ts, tb.length, cutoff)
    let validInRange = 0
    for (let i = start; i < tb.length; i++) {
      if (Number.isFinite(tb.mid[i])) validInRange++
    }
    if (validInRange < 2 && rangeDays !== 0) {
      start = 0
      validInRange = 0
      for (let i = 0; i < tb.length; i++) {
        if (Number.isFinite(tb.mid[i])) validInRange++
      }
    }
    if (validInRange === 0) return empty

    // Fast zero-copy subarray if no NaN flow-only rows exist in `[start, tb.length)`
    if (validInRange === tb.length - start) {
      return {
        length: validInRange,
        ts: tb.ts.subarray(start, tb.length),
        lo: tb.lo.subarray(start, tb.length),
        hi: tb.hi.subarray(start, tb.length),
        mid: tb.mid.subarray(start, tb.length),
      }
    }

    const ts = new Float64Array(validInRange)
    const lo = new Float64Array(validInRange)
    const hi = new Float64Array(validInRange)
    const mid = new Float64Array(validInRange)
    let k = 0
    for (let i = start; i < tb.length; i++) {
      if (!Number.isFinite(tb.mid[i])) continue
      ts[k] = tb.ts[i]
      lo[k] = tb.lo[i]
      hi[k] = tb.hi[i]
      mid[k] = tb.mid[i]
      k++
    }
    return { length: k, ts, lo, hi, mid }
  }

  /** Zero-copy anchor line series slice for market overview chart. */
  getAnchorLineSeries({ rangeDays = 7, now = Date.now() } = {}) {
    const buf = this.seriesBuffer
    const count = buf.snapCount
    if (count === 0) {
      return {
        length: 0,
        ts: new Float64Array(0),
        hi: new Float64Array(0),
        midHi: new Float64Array(0),
        midLo: new Float64Array(0),
        lo: new Float64Array(0),
      }
    }
    const cutoff = rangeCutoff(rangeDays, now)
    let start = lowerBoundF64(buf.snapTs, count, cutoff)
    if (count - start < 2 && rangeDays !== 0) start = 0
    return {
      length: count - start,
      ts: buf.snapTs.subarray(start, count),
      hi: this.anchorHi.subarray(start, count),
      midHi: this.anchorMidHi.subarray(start, count),
      midLo: this.anchorMidLo.subarray(start, count),
      lo: this.anchorLo.subarray(start, count),
    }
  }

  /** Active rarities present in the requested window, sorted by latest title count DESC then zh-CN. */
  getAvailableRarities({ rangeDays = 7, now = Date.now() } = {}) {
    const buf = this.seriesBuffer
    const count = buf.snapCount
    if (count === 0) return []
    const cutoff = rangeCutoff(rangeDays, now)
    const start = lowerBoundF64(buf.snapTs, count, cutoff)
    const seen = new Uint8Array(RARITY_COUNT)
    const rCnt = buf.snapRarityCount
    for (let s = start; s < count; s++) {
      const base = s * RARITY_COUNT
      for (let rc = 0; rc < RARITY_COUNT; rc++) {
        if (rCnt[base + rc] > 0) seen[rc] = 1
      }
    }
    const latestBase = (count - 1) * RARITY_COUNT
    const out = []
    for (let rc = 0; rc < RARITY_COUNT; rc++) {
      if (!seen[rc]) continue
      const n = rCnt[latestBase + rc]
      const meanVal = n > 0 ? buf.snapRaritySum[latestBase + rc] / n : null
      out.push({
        code: rc,
        rarity: RARITY_BY_CODE[rc],
        label: RARITY_LABEL[rc],
        count: n,
        mean: meanVal,
      })
    }
    out.sort((a, b) => b.count - a.count || compareZh(a.rarity, b.rarity))
    return out
  }

  /** Columnar Top-10 gainers/losers + newly listed/delisted. */
  getMovers({ rangeDays = 7, mode = 'short', now = Date.now() } = {}) {
    const pair = boardPairIndices(this.seriesBuffer, { rangeDays, mode, now })
    if (pair.emptyWindow || pair.latestIdx < 0) {
      return { up: [], down: [], listed: [], delisted: [], emptyWindow: pair.emptyWindow }
    }
    this._ensureRanks()
    const baseIdx = pair.baseIdx >= 0 ? pair.baseIdx : (mode === 'short' ? -1 : pair.latestIdx)
    const pack = moversColumnar(this.seriesBuffer, pair.latestIdx, baseIdx, this.interner, this.keyRank)
    // Enrich up/down rows with O(log N) range flow
    for (let i = 0; i < pack.up.length; i++) {
      const fl = this.sumFlowById(pack.up[i].titleId, { rangeDays, now })
      pack.up[i].sold = fl.sold
      pack.up[i].fills = fl.fills
    }
    for (let i = 0; i < pack.down.length; i++) {
      const fl = this.sumFlowById(pack.down[i].titleId, { rangeDays, now })
      pack.down[i].sold = fl.sold
      pack.down[i].fills = fl.fills
    }
    return { ...pack, emptyWindow: false }
  }

  /**
   * 100x-optimized 500-title Market Board filter & sort directly over integer `tid`s.
   *
   * Zero row-object allocations during filtering and sorting!
   * Returns `{ count, ids: Int32Array (subarray view), totalListed, totalTracked, materializeRows() }`.
   * Pass `materialize: true` only when caller explicitly wants plain JS row objects.
   */
  queryMarketBoard({
    query = '',
    rarity = null,
    rarityCode = -1,
    listedOnly = false,
    sortBy = 'default', // 'default' | 'lo' | 'hi' | 'mid' | 'supply' | 'sold' | 'fills' | 'changePct' | 'spread' | 'vwap' | 'name' | 'rarity'
    sortDir = 'asc',
    rangeDays = 7,
    now = Date.now(),
    limit = 0,
    materialize = false,
    outIds = null,
    zeroCopy = false,
  } = {}) {
    const size = this.interner.size
    this._ensureRanks()

    const qLower = query ? String(query).trim().toLowerCase() : ''
    const hasQuery = qLower.length > 0
    const filterCode = rarityCode >= 0
      ? rarityCode
      : (rarity !== null && rarity !== undefined && rarity !== 'all' ? encodeRarity(rarity) : -1)

    const ids = outIds && outIds.length >= size ? outIds : this._boardIdsScratch
    const sortKeys = this._boardSortKeyScratch
    const rarityCodes = this.interner.rarityCodes
    const lowerNames = this._lowerNames
    const seen = this.titleSeen
    const listed = this.latestListed

    let totalListed = 0
    let totalTracked = 0
    let matchCount = 0

    const needFlow = sortBy === 'sold' || sortBy === 'fills'
    const cutoff = needFlow ? rangeCutoff(rangeDays, now) : 0

    for (let tid = 0; tid < size; tid++) {
      const isListed = listed[tid] === 1
      if (!isListed && !seen[tid]) continue
      totalTracked++
      if (isListed) totalListed++
      if (listedOnly && !isListed) continue
      if (filterCode >= 0 && rarityCodes[tid] !== filterCode) continue
      if (hasQuery && lowerNames[tid].indexOf(qLower) === -1) continue

      ids[matchCount] = tid
      if (needFlow) {
        const tb = this.titleSeries[tid]
        let val = 0
        if (tb && tb.length > 0) {
          const sIdx = lowerBoundF64(tb.ts, tb.length, cutoff)
          if (sIdx < tb.length) {
            const last = tb.length - 1
            val = sortBy === 'sold'
              ? tb.prefixSold[last] - (sIdx > 0 ? tb.prefixSold[sIdx - 1] : 0)
              : tb.prefixFills[last] - (sIdx > 0 ? tb.prefixFills[sIdx - 1] : 0)
          }
        }
        sortKeys[tid] = val
      }
      matchCount++
    }

    if (matchCount > 1) {
      const dir = sortDir === 'desc' ? -1 : 1
      const keyRank = this.keyRank
      const nameRank = this.nameRank
      const loArr = this.latestLo
      const hiArr = this.latestHi
      const midArr = this.latestMid
      const supArr = this.latestSupply
      const chgArr = this.latestChangePct
      const spArr = this.latestSpread
      const vwapArr = this.latestVwap

      if (sortBy === 'default') {
        // Legacy default order: listed first, then lo ASC, then zh-CN key ASC
        for (let i = 0; i < matchCount; i++) {
          const tid = ids[i]
          sortKeys[tid] = listed[tid] ? loArr[tid] : 1e300
        }
        sortIdsByKey(ids, sortKeys, keyRank, 0, matchCount - 1)
      } else if (sortBy === 'name') {
        for (let i = 0; i < matchCount; i++) {
          const tid = ids[i]
          sortKeys[tid] = nameRank[tid] * dir
        }
        sortIdsByKey(ids, sortKeys, keyRank, 0, matchCount - 1)
      } else if (sortBy === 'rarity') {
        for (let i = 0; i < matchCount; i++) {
          const tid = ids[i]
          sortKeys[tid] = rarityCodes[tid] * dir
        }
        sortIdsByKey(ids, sortKeys, keyRank, 0, matchCount - 1)
      } else {
        const vec = sortBy === 'lo' ? loArr
          : sortBy === 'hi' ? hiArr
          : sortBy === 'mid' ? midArr
          : sortBy === 'supply' ? supArr
          : sortBy === 'changePct' ? chgArr
          : sortBy === 'spread' ? spArr
          : sortBy === 'vwap' ? vwapArr
          : sortKeys
        const groupListedFirst = sortBy !== 'sold' && sortBy !== 'fills'
        for (let i = 0; i < matchCount; i++) {
          const tid = ids[i]
          const v = vec[tid]
          if (groupListedFirst && !listed[tid]) {
            sortKeys[tid] = 1e305
          } else if (v - v === 0) {
            sortKeys[tid] = v * dir
          } else {
            sortKeys[tid] = 1e300
          }
        }
        sortIdsByKey(ids, sortKeys, keyRank, 0, matchCount - 1)
      }
    }

    const finalCount = limit > 0 && limit < matchCount ? limit : matchCount
    const resultIds = zeroCopy || (outIds && ids === outIds)
      ? ids.subarray(0, finalCount)
      : ids.slice(0, finalCount)

    const result = {
      count: finalCount,
      totalMatches: matchCount,
      totalListed,
      totalTracked,
      ids: resultIds,
      getRow: (idx) => this.getBoardRow(resultIds[idx], { rangeDays, now }),
    }
    if (materialize) {
      const rows = new Array(finalCount)
      for (let i = 0; i < finalCount; i++) {
        rows[i] = this.getBoardRow(resultIds[i], { rangeDays, now })
      }
      result.rows = rows
    }
    return result
  }

  /** Materialize a single virtualized market board row for `tid` on demand. */
  getBoardRow(tid, { rangeDays = 7, now = Date.now() } = {}) {
    if (tid < 0 || tid >= this.interner.size) return null
    const flow = this.sumFlowById(tid, { rangeDays, now })
    const listed = this.latestListed[tid] === 1
    return {
      titleId: tid,
      key: this.interner.keyOf(tid),
      name: this.interner.nameOf(tid),
      rarity: this.interner.rarityOf(tid),
      rarityCode: this.interner.rarityCodeOf(tid),
      listed,
      lo: listed ? this.latestLo[tid] : null,
      hi: listed ? this.latestHi[tid] : null,
      mid: listed ? this.latestMid[tid] : null,
      vwap: Number.isFinite(this.latestVwap[tid]) ? this.latestVwap[tid] : null,
      supply: listed ? this.latestSupply[tid] : 0,
      spread: Number.isFinite(this.latestSpread[tid]) ? this.latestSpread[tid] : null,
      spreadPct: Number.isFinite(this.latestSpreadPct[tid]) ? this.latestSpreadPct[tid] : null,
      changePct: Number.isFinite(this.latestChangePct[tid]) ? this.latestChangePct[tid] : null,
      sold: flow.sold,
      fills: flow.fills,
    }
  }

  /** Zero-copy live price vectors for `@planner-eng` and `@points-eng`. */
  getPriceVectors() {
    const n = this.interner.size
    return {
      titleCount: n,
      fetchedAt: this.orderBook.fetchedAt || (this.seriesBuffer.snapCount > 0 ? this.seriesBuffer.snapTs[this.seriesBuffer.snapCount - 1] : 0),
      mid: this.latestMid.subarray(0, n),
      lo: this.latestLo.subarray(0, n),
      hi: this.latestHi.subarray(0, n),
      vwap: this.latestVwap.subarray(0, n),
      supply: this.latestSupply.subarray(0, n),
      listed: this.latestListed.subarray(0, n),
      changePct: this.latestChangePct.subarray(0, n),
    }
  }

  /** O(1) price + float/volatility summary for a single title. */
  getFloatMetrics(keyOrTid, { rangeDays = 7, now = Date.now(), volWindow = 20 } = {}) {
    const tid = this.resolveTid(keyOrTid)
    if (tid < 0) return null
    const flow = this.sumFlowById(tid, { rangeDays, now })
    const metrics = computeFloatMetrics(this.orderBook, tid, flow)
    const tb = this.titleSeries[tid]
    metrics.volatility = tb ? computeVolatilityF64(tb.mid, tb.length, volWindow) : NaN
    metrics.changePct = this.latestChangePct[tid]
    metrics.titleId = tid
    metrics.key = this.interner.keyOf(tid)
    metrics.name = this.interner.nameOf(tid)
    metrics.rarity = this.interner.rarityOf(tid)
    return metrics
  }

  /** Reconstruct legacy `series` JS array (`[{ t, anchors, titles, flow }]`) on demand for debug/RPC compat. */
  toLegacySeries() {
    const buf = this.seriesBuffer
    const count = buf.snapCount
    const out = new Array(count)
    this._ensureRanks()
    const interner = this.interner
    for (let s = 0; s < count; s++) {
      const start = buf.snapOffsets[s]
      const end = buf.snapOffsets[s + 1]
      const titles = {}
      const flow = {}
      for (let r = start; r < end; r++) {
        const tid = buf.titleId[r]
        const key = interner.keyOf(tid)
        const mid = buf.mid[r]
        const sold = buf.sold[r]
        const fills = buf.fills[r]
        if (Number.isFinite(mid)) {
          titles[key] = {
            rarity: interner.rarityOf(tid),
            lo: buf.lo[r],
            hi: buf.hi[r],
            mid,
            n: buf.qty[r],
            sold,
            fills,
          }
        }
        if (sold > 0 || fills > 0) {
          flow[key] = { sold, fills }
        }
      }
      const anchors = s === count - 1 && this.latestAnchors.length
        ? this.latestAnchors.map(({ role, name, rarity, price }) => ({ role, name, rarity, price }))
        : pickAnchorsFromSnapshot(buf, s, interner, this.nameRank).map(({ role, name, rarity, price }) => ({ role, name, rarity, price }))
      out[s] = { t: buf.snapTs[s], anchors, titles, flow }
    }
    return out
  }
}

export function createQuoteTimeSeries(opts = {}) {
  return new QuoteTimeSeries(opts)
}

export { foldTitleCandlesColumnar, foldIndexCandlesColumnar, foldTitles }
