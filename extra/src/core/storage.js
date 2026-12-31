/**
 * Ultra-fast columnar persistence engine for linuxsb-extra:
 * - O(1) in-memory cache (zero main-thread JSON.parse/stringify on hot reads/writes)
 * - Debounced idle flushing + automatic flush on pagehide/visibilitychange/dispose
 * - Compact binary columnar packing (delta-varint + integer fast-path + exact Float64 fallback)
 * - Append-only delta journaling with automatic compaction for O(1) amortized tick persistence
 * - Full read/migration compatibility with legacy `lsb_base:*` plugin keys
 */

import {
  EXTRA_PLUGIN_ID,
  RARITY_COUNT,
  STORAGE_KEYS,
  TitleInterner,
  createPointsSeriesBuffer,
  createQuoteSeriesBuffer,
  createTitleInterner,
  encodeRarity,
  ensurePointsSeriesCapacity,
  ensureQuoteRowCapacity,
  ensureQuoteSnapCapacity,
  finiteNumber,
  splitKey,
} from '../contracts.js'

const MAGIC_QUOTES_FULL = 'LSBQ1:'
const MAGIC_QUOTES_DELTA = 'LSBD1:'
const MAGIC_POINTS_FULL = 'LSBP1:'

const COMPACT_DELTA_THRESHOLD = 32
const MAX_VARUINT32 = 0x7fffffff

const textEncoder = typeof TextEncoder === 'function' ? new TextEncoder() : null
const textDecoder = typeof TextDecoder === 'function' ? new TextDecoder() : null

function encodeUtf8(str) {
  const s = String(str ?? '')
  if (textEncoder) return textEncoder.encode(s)
  const out = []
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i)
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const c2 = s.charCodeAt(++i)
      c = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff))
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    }
  }
  return new Uint8Array(out)
}

function decodeUtf8(bytes, offset, length) {
  const view = bytes.subarray(offset, offset + length)
  if (textDecoder) return textDecoder.decode(view)
  let out = ''
  let i = 0
  while (i < view.length) {
    const c = view[i++]
    if (c < 0x80) out += String.fromCharCode(c)
    else if (c < 0xe0) out += String.fromCharCode(((c & 0x1f) << 6) | (view[i++] & 0x3f))
    else if (c < 0xf0) out += String.fromCharCode(((c & 0x0f) << 12) | ((view[i++] & 0x3f) << 6) | (view[i++] & 0x3f))
    else {
      const cp = (((c & 0x07) << 18) | ((view[i++] & 0x3f) << 12) | ((view[i++] & 0x3f) << 6) | (view[i++] & 0x3f)) - 0x10000
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
    }
  }
  return out
}

export function bytesToBase64(bytes) {
  if (!bytes || !bytes.length) return ''
  if (typeof Buffer === 'function') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
  }
  const CHUNK = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length))
    binary += String.fromCharCode.apply(null, slice)
  }
  return btoa(binary)
}

export function base64ToBytes(b64) {
  if (!b64 || typeof b64 !== 'string') return new Uint8Array(0)
  if (typeof Buffer === 'function') {
    const buf = Buffer.from(b64, 'base64')
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  }
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

/* ── Fast Growable Binary Writer / Reader ────────────────────────────────── */

class ByteWriter {
  constructor(initialCap = 1024) {
    this.buf = new Uint8Array(Math.max(64, initialCap | 0))
    this.view = new DataView(this.buf.buffer)
    this.pos = 0
  }

  _ensure(extra) {
    const needed = this.pos + extra
    if (needed <= this.buf.length) return
    let nextCap = this.buf.length * 2
    while (nextCap < needed) nextCap *= 2
    const next = new Uint8Array(nextCap)
    next.set(this.buf.subarray(0, this.pos))
    this.buf = next
    this.view = new DataView(this.buf.buffer)
  }

  writeU8(v) {
    this._ensure(1)
    this.buf[this.pos++] = v & 0xff
  }

  writeVarUint(v) {
    let n = v >>> 0
    this._ensure(5)
    while (n >= 0x80) {
      this.buf[this.pos++] = (n & 0x7f) | 0x80
      n >>>= 7
    }
    this.buf[this.pos++] = n
  }

  writeF64(v) {
    this._ensure(8)
    this.view.setFloat64(this.pos, v, true)
    this.pos += 8
  }

  writeString(str) {
    const encoded = encodeUtf8(str)
    this.writeVarUint(encoded.length)
    this._ensure(encoded.length)
    this.buf.set(encoded, this.pos)
    this.pos += encoded.length
  }

  /**
   * Compact timestamp delta:
   * - If delta is a non-negative integer < 2^31: tag=0 + varuint(delta) (1–5 bytes)
   * - Otherwise: tag=1 + raw Float64 absolute timestamp (9 bytes)
   */
  writeTimestamp(ts, prevTs, hasPrev) {
    if (hasPrev && Number.isFinite(ts) && Number.isFinite(prevTs)) {
      const diff = ts - prevTs
      if (diff >= 0 && diff <= MAX_VARUINT32 && Math.floor(diff) === diff) {
        this.writeU8(0)
        this.writeVarUint(diff)
        return
      }
    }
    this.writeU8(1)
    this.writeF64(ts)
  }

  toUint8Array() {
    return this.buf.subarray(0, this.pos)
  }
}

class ByteReader {
  constructor(bytes) {
    this.buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(0)
    this.view = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength)
    this.pos = 0
    this.len = this.buf.length
  }

  has(n) {
    return this.pos + n <= this.len
  }

  readU8() {
    if (this.pos >= this.len) throw new Error('Unexpected EOF')
    return this.buf[this.pos++]
  }

  readVarUint() {
    let result = 0
    let shift = 0
    while (this.pos < this.len) {
      const b = this.buf[this.pos++]
      result |= (b & 0x7f) << shift
      if ((b & 0x80) === 0) return result >>> 0
      shift += 7
      if (shift > 35) throw new Error('Invalid varuint')
    }
    throw new Error('Unexpected EOF in varuint')
  }

  readF64() {
    if (this.pos + 8 > this.len) throw new Error('Unexpected EOF in f64')
    const v = this.view.getFloat64(this.pos, true)
    this.pos += 8
    return v
  }

  readString() {
    const byteLen = this.readVarUint()
    if (this.pos + byteLen > this.len) throw new Error('Unexpected EOF in string')
    const str = decodeUtf8(this.buf, this.pos, byteLen)
    this.pos += byteLen
    return str
  }

  readTimestamp(prevTs) {
    const tag = this.readU8()
    if (tag === 0) return prevTs + this.readVarUint()
    return this.readF64()
  }
}

/* ── Quotes Binary Columnar Codec (Full + Delta) ─────────────────────────── */

function isCompactIntPrice(v) {
  return Number.isFinite(v) && v >= 0 && v <= MAX_VARUINT32 && Math.floor(v) === v
}

function writeSnapshotsSlice(writer, seriesBuffer, fromSnap, toSnap) {
  const snapCount = Math.max(0, toSnap - fromSnap)
  writer.writeVarUint(snapCount)
  let prevTs = 0
  for (let s = fromSnap; s < toSnap; s++) {
    const ts = seriesBuffer.snapTs[s]
    writer.writeTimestamp(ts, prevTs, s > fromSnap)
    prevTs = ts
    const start = seriesBuffer.snapOffsets[s]
    const end = seriesBuffer.snapOffsets[s + 1]
    const count = Math.max(0, end - start)
    writer.writeVarUint(count)
    for (let r = start; r < end; r++) {
      const tid = seriesBuffer.titleId[r]
      const lo = seriesBuffer.lo[r]
      const hi = seriesBuffer.hi[r]
      const mid = seriesBuffer.mid[r]
      const qty = seriesBuffer.qty[r]
      const sold = seriesBuffer.sold[r]
      const fills = seriesBuffer.fills[r]

      const intPrices = isCompactIntPrice(lo) && isCompactIntPrice(hi) && isCompactIntPrice(mid) && hi >= lo && mid >= lo
      // Flags byte:
      // bit 0: compact integer prices (lo, hi-lo, mid-lo as varuint)
      // bit 1: has sold > 0
      // bit 2: has fills > 0
      // bit 3: qty !== 1
      let flags = 0
      if (intPrices) flags |= 1
      if (sold > 0) flags |= 2
      if (fills > 0) flags |= 4
      if (qty !== 1) flags |= 8

      writer.writeU8(flags)
      writer.writeVarUint(tid)
      if (intPrices) {
        writer.writeVarUint(lo)
        writer.writeVarUint(hi - lo)
        writer.writeVarUint(mid - lo)
      } else {
        writer.writeF64(lo)
        writer.writeF64(hi)
        writer.writeF64(mid)
      }
      if (flags & 8) writer.writeVarUint(qty)
      if (flags & 2) writer.writeVarUint(sold)
      if (flags & 4) writer.writeVarUint(fills)
    }
  }
}

function readSnapshotsInto(reader, interner, seriesBuffer, idRemap) {
  const snapCount = reader.readVarUint()
  if (snapCount === 0) return 0
  ensureQuoteSnapCapacity(seriesBuffer, seriesBuffer.snapCount + snapCount)

  let prevTs = 0
  for (let i = 0; i < snapCount; i++) {
    const sIdx = seriesBuffer.snapCount
    const ts = reader.readTimestamp(prevTs)
    prevTs = ts
    const rowCount = reader.readVarUint()
    ensureQuoteRowCapacity(seriesBuffer, seriesBuffer.rowCount + rowCount)

    const rowStart = seriesBuffer.rowCount
    seriesBuffer.snapTs[sIdx] = ts
    seriesBuffer.snapOffsets[sIdx] = rowStart

    const rBase = sIdx * RARITY_COUNT
    for (let rc = 0; rc < RARITY_COUNT; rc++) {
      seriesBuffer.snapRaritySum[rBase + rc] = 0
      seriesBuffer.snapRarityCount[rBase + rc] = 0
    }

    let overallSum = 0
    let overallCnt = 0
    let curRow = rowStart

    for (let j = 0; j < rowCount; j++) {
      const flags = reader.readU8()
      const rawTid = reader.readVarUint()
      const tid = idRemap ? idRemap[rawTid] : rawTid
      let lo
      let hi
      let mid
      if (flags & 1) {
        lo = reader.readVarUint()
        hi = lo + reader.readVarUint()
        mid = lo + reader.readVarUint()
      } else {
        lo = reader.readF64()
        hi = reader.readF64()
        mid = reader.readF64()
      }
      const qty = (flags & 8) ? reader.readVarUint() : 1
      const sold = (flags & 2) ? reader.readVarUint() : 0
      const fills = (flags & 4) ? reader.readVarUint() : 0

      seriesBuffer.titleId[curRow] = tid
      seriesBuffer.lo[curRow] = lo
      seriesBuffer.hi[curRow] = hi
      seriesBuffer.mid[curRow] = mid
      seriesBuffer.qty[curRow] = qty
      seriesBuffer.sold[curRow] = sold
      seriesBuffer.fills[curRow] = fills
      curRow++

      if (Number.isFinite(mid)) {
        overallSum += mid
        overallCnt++
        const rc = interner.rarityCodeOf(tid)
        seriesBuffer.snapRaritySum[rBase + rc] += mid
        seriesBuffer.snapRarityCount[rBase + rc] += 1
      }
    }

    seriesBuffer.rowCount = curRow
    seriesBuffer.snapOffsets[sIdx + 1] = curRow
    seriesBuffer.snapOverallMid[sIdx] = overallCnt > 0 ? overallSum / overallCnt : NaN
    seriesBuffer.snapCount = sIdx + 1
  }
  return snapCount
}

export function encodeQuotesPack({ interner, seriesBuffer }) {
  const keyCount = interner ? interner.size : 0
  const rowCount = seriesBuffer ? seriesBuffer.rowCount : 0
  const writer = new ByteWriter(64 + keyCount * 24 + rowCount * 8)
  writer.writeVarUint(keyCount)
  for (let i = 0; i < keyCount; i++) writer.writeString(interner.keys[i])
  if (seriesBuffer && seriesBuffer.snapCount > 0) {
    writeSnapshotsSlice(writer, seriesBuffer, 0, seriesBuffer.snapCount)
  } else {
    writer.writeVarUint(0)
  }
  return MAGIC_QUOTES_FULL + bytesToBase64(writer.toUint8Array())
}

export function decodeQuotesPack(encoded, targetInterner = null) {
  if (typeof encoded !== 'string' || !encoded.startsWith(MAGIC_QUOTES_FULL)) return null
  try {
    const bytes = base64ToBytes(encoded.slice(MAGIC_QUOTES_FULL.length))
    const reader = new ByteReader(bytes)
    const interner = targetInterner instanceof TitleInterner ? targetInterner : createTitleInterner()
    const keyCount = reader.readVarUint()
    let idRemap = null
    const freshInterner = interner.size === 0
    if (!freshInterner) idRemap = new Uint32Array(keyCount)
    for (let i = 0; i < keyCount; i++) {
      const k = reader.readString()
      const assigned = interner.intern(k)
      if (idRemap) idRemap[i] = assigned
    }
    const seriesBuffer = createQuoteSeriesBuffer(64, Math.max(256, keyCount * 4))
    readSnapshotsInto(reader, interner, seriesBuffer, idRemap)
    return { interner, seriesBuffer }
  } catch {
    return null
  }
}

export function encodeQuotesDelta({ interner, seriesBuffer, fromSnap, fromKeyId = 0 }) {
  const toSnap = seriesBuffer ? seriesBuffer.snapCount : 0
  if (fromSnap >= toSnap) return ''
  const keyCount = interner ? interner.size : 0
  const newKeyStart = Math.min(fromKeyId, keyCount)
  const newKeyCount = keyCount - newKeyStart
  const estRows = Math.max(0, seriesBuffer.snapOffsets[toSnap] - seriesBuffer.snapOffsets[fromSnap])
  const writer = new ByteWriter(32 + newKeyCount * 24 + estRows * 8)
  writer.writeVarUint(newKeyStart)
  writer.writeVarUint(newKeyCount)
  for (let i = newKeyStart; i < keyCount; i++) writer.writeString(interner.keys[i])
  writeSnapshotsSlice(writer, seriesBuffer, fromSnap, toSnap)
  return MAGIC_QUOTES_DELTA + bytesToBase64(writer.toUint8Array())
}

export function appendQuotesDelta(encoded, { interner, seriesBuffer }) {
  if (typeof encoded !== 'string' || !encoded.startsWith(MAGIC_QUOTES_DELTA)) return 0
  try {
    const bytes = base64ToBytes(encoded.slice(MAGIC_QUOTES_DELTA.length))
    const reader = new ByteReader(bytes)
    const newKeyStart = reader.readVarUint()
    const newKeyCount = reader.readVarUint()
    let idRemap = null
    if (newKeyStart !== interner.size && newKeyCount > 0) {
      idRemap = new Uint32Array(newKeyStart + newKeyCount)
      for (let i = 0; i < newKeyStart; i++) idRemap[i] = i
    }
    for (let i = 0; i < newKeyCount; i++) {
      const k = reader.readString()
      const assigned = interner.intern(k)
      if (idRemap) idRemap[newKeyStart + i] = assigned
    }
    return readSnapshotsInto(reader, interner, seriesBuffer, idRemap)
  } catch {
    return 0
  }
}

/* ── Points Series Binary Columnar Codec ─────────────────────────────────── */

export function encodePointsPack(pointsBuffer) {
  const len = pointsBuffer ? pointsBuffer.length : 0
  const writer = new ByteWriter(16 + len * 10)
  writer.writeVarUint(len)
  let prevTs = 0
  for (let i = 0; i < len; i++) {
    const ts = pointsBuffer.ts[i]
    const p = pointsBuffer.points[i]
    writer.writeTimestamp(ts, prevTs, i > 0)
    prevTs = ts
    if (isCompactIntPrice(p)) {
      writer.writeU8(0)
      writer.writeVarUint(p)
    } else {
      writer.writeU8(1)
      writer.writeF64(p)
    }
  }
  return MAGIC_POINTS_FULL + bytesToBase64(writer.toUint8Array())
}

export function decodePointsPack(encoded) {
  if (typeof encoded !== 'string' || !encoded.startsWith(MAGIC_POINTS_FULL)) return null
  try {
    const bytes = base64ToBytes(encoded.slice(MAGIC_POINTS_FULL.length))
    const reader = new ByteReader(bytes)
    const len = reader.readVarUint()
    const buf = createPointsSeriesBuffer(Math.max(16, len))
    ensurePointsSeriesCapacity(buf, len)
    let prevTs = 0
    let inflow = 0
    let outflow = 0
    let peak = -Infinity
    for (let i = 0; i < len; i++) {
      const ts = reader.readTimestamp(prevTs)
      prevTs = ts
      const pTag = reader.readU8()
      const p = pTag === 0 ? reader.readVarUint() : reader.readF64()
      buf.ts[i] = ts
      buf.points[i] = p
      const d = i === 0 ? 0 : p - buf.points[i - 1]
      buf.delta[i] = d
      if (d > 0) inflow += d
      else if (d < 0) outflow += -d
      if (p > peak) peak = p
      buf.prefixInflow[i] = inflow
      buf.prefixOutflow[i] = outflow
      buf.runningPeak[i] = peak
    }
    buf.length = len
    return buf
  } catch {
    return null
  }
}

/* ── Legacy Conversion Helpers ───────────────────────────────────────────── */

/** Convert legacy `lsb_base:title-quotes:series` array into columnar QuoteSeriesBuffer. */
export function convertLegacyQuotesSeries(legacySeries, interner = createTitleInterner()) {
  const arr = Array.isArray(legacySeries) ? legacySeries : []
  const sorted = arr
    .filter((s) => s && Number.isFinite(Number(s.t)))
    .slice()
    .sort((a, b) => Number(a.t) - Number(b.t))

  const buf = createQuoteSeriesBuffer(Math.max(16, sorted.length), Math.max(64, sorted.length * 16))
  ensureQuoteSnapCapacity(buf, sorted.length)

  for (let s = 0; s < sorted.length; s++) {
    const snap = sorted[s]
    const ts = Number(snap.t)
    const titles = snap.titles && typeof snap.titles === 'object' ? snap.titles : {}
    const flow = snap.flow && typeof snap.flow === 'object' ? snap.flow : null
    const keys = Object.keys(titles)
    ensureQuoteRowCapacity(buf, buf.rowCount + keys.length)

    const sIdx = buf.snapCount
    const rowStart = buf.rowCount
    buf.snapTs[sIdx] = ts
    buf.snapOffsets[sIdx] = rowStart

    const rBase = sIdx * RARITY_COUNT
    for (let rc = 0; rc < RARITY_COUNT; rc++) {
      buf.snapRaritySum[rBase + rc] = 0
      buf.snapRarityCount[rBase + rc] = 0
    }

    let overallSum = 0
    let overallCnt = 0
    let cur = rowStart

    for (let j = 0; j < keys.length; j++) {
      const k = keys[j]
      const q = titles[k]
      if (!q || typeof q !== 'object') continue
      const parsed = splitKey(k)
      const rarity = typeof q.rarity === 'string' && q.rarity ? q.rarity : parsed.rarity
      const tid = interner.intern(parsed.name, rarity)
      const lo = finiteNumber(q.lo, NaN)
      const hi = finiteNumber(q.hi, NaN)
      const mid = finiteNumber(q.mid, NaN)
      const qty = Math.max(0, finiteNumber(q.n, 0) | 0)
      const f = (flow && flow[k]) || q
      const sold = Math.max(0, finiteNumber(f?.sold, 0) | 0)
      const fills = Math.max(0, finiteNumber(f?.fills, 0) | 0)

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
        const rc = encodeRarity(rarity)
        buf.snapRaritySum[rBase + rc] += mid
        buf.snapRarityCount[rBase + rc] += 1
      }
    }

    buf.rowCount = cur
    buf.snapOffsets[sIdx + 1] = cur
    buf.snapOverallMid[sIdx] = overallCnt > 0 ? overallSum / overallCnt : NaN
    buf.snapCount = sIdx + 1
  }

  return { interner, seriesBuffer: buf }
}

/** Convert legacy `lsb_base:points-ledger:series` (`[{ t, p }]`) into columnar PointsSeriesBuffer. */
export function convertLegacyPointsSeries(legacySeries) {
  const arr = Array.isArray(legacySeries) ? legacySeries : []
  const clean = arr
    .filter((row) => row && Number.isFinite(Number(row.t)) && Number.isFinite(Number(row.p)))
    .map((row) => ({ t: Number(row.t), p: Number(row.p) }))
    .sort((a, b) => a.t - b.t)

  const buf = createPointsSeriesBuffer(Math.max(16, clean.length))
  ensurePointsSeriesCapacity(buf, clean.length)

  let inflow = 0
  let outflow = 0
  let peak = -Infinity
  for (let i = 0; i < clean.length; i++) {
    const ts = clean[i].t
    const p = clean[i].p
    buf.ts[i] = ts
    buf.points[i] = p
    const d = i === 0 ? 0 : p - buf.points[i - 1]
    buf.delta[i] = d
    if (d > 0) inflow += d
    else if (d < 0) outflow += -d
    if (p > peak) peak = p
    buf.prefixInflow[i] = inflow
    buf.prefixOutflow[i] = outflow
    buf.runningPeak[i] = peak
  }
  buf.length = clean.length
  return buf
}

/* ── Raw Backend Adapter ─────────────────────────────────────────────────── */

function gmAvailable() {
  return typeof globalThis.GM_getValue === 'function' && typeof globalThis.GM_setValue === 'function'
}

export function createRawStorageAdapter(customBackend = null) {
  if (customBackend && typeof customBackend.get === 'function' && typeof customBackend.set === 'function') {
    return {
      get: (k, def) => customBackend.get(k, def),
      set: (k, v) => customBackend.set(k, v),
      del: (k) => (typeof customBackend.del === 'function' ? customBackend.del(k) : undefined),
      keys: () => (typeof customBackend.keys === 'function' ? customBackend.keys() : []),
    }
  }
  const fallbackMem = new Map()
  return {
    get(fullKey, def = undefined) {
      if (gmAvailable()) {
        try {
          const v = globalThis.GM_getValue(fullKey, undefined)
          return v === undefined ? def : v
        } catch {
          return def
        }
      }
      try {
        if (typeof globalThis.localStorage !== 'undefined') {
          const raw = globalThis.localStorage.getItem(fullKey)
          if (raw === null) return def
          return JSON.parse(raw)
        }
      } catch {
        return def
      }
      return fallbackMem.has(fullKey) ? fallbackMem.get(fullKey) : def
    },
    set(fullKey, value) {
      if (gmAvailable()) {
        globalThis.GM_setValue(fullKey, value)
        return true
      }
      try {
        if (typeof globalThis.localStorage !== 'undefined') {
          globalThis.localStorage.setItem(fullKey, JSON.stringify(value))
          return true
        }
      } catch (err) {
        if (err && (err.name === 'QuotaExceededError' || err.code === 22)) throw err
        return false
      }
      fallbackMem.set(fullKey, value)
      return true
    },
    del(fullKey) {
      if (gmAvailable() && typeof globalThis.GM_deleteValue === 'function') {
        try { globalThis.GM_deleteValue(fullKey) } catch { /* ignore */ }
        return
      }
      try {
        if (typeof globalThis.localStorage !== 'undefined') {
          globalThis.localStorage.removeItem(fullKey)
          return
        }
      } catch { /* ignore */ }
      fallbackMem.delete(fullKey)
    },
    keys() {
      if (gmAvailable() && typeof globalThis.GM_listValues === 'function') {
        try { return globalThis.GM_listValues() } catch { return [] }
      }
      try {
        if (typeof globalThis.localStorage !== 'undefined') return Object.keys(globalThis.localStorage)
      } catch { /* ignore */ }
      return Array.from(fallbackMem.keys())
    },
  }
}

/* ── Main Storage Engine ─────────────────────────────────────────────────── */

export function createStorageEngine({
  namespace = EXTRA_PLUGIN_ID,
  apiStore = null,
  rawBackend = null,
  scheduler = null,
  flushDelayMs = 400,
  compactThreshold = COMPACT_DELTA_THRESHOLD,
  onFlush = null,
  win = typeof globalThis.window !== 'undefined' ? globalThis.window : null,
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
} = {}) {
  const raw = createRawStorageAdapter(rawBackend)
  const prefix = `${STORAGE_KEYS.RAW_PREFIX}:${namespace}:`
  const mem = new Map()
  const dirtyKeys = new Set()
  const deletedKeys = new Set()
  const watchers = new Set()

  let quotesPackState = null // { interner, seriesBuffer, flushedSnapCount, flushedKeyCount, deltaChunks: string[], dirty: boolean, fullDirty: boolean }
  let pointsPackState = null // { pointsBuffer, dirty: boolean }
  let flushScheduled = false
  let disposed = false

  function readExtraRaw(key, def = undefined) {
    if (apiStore && typeof apiStore.get === 'function') {
      const v = apiStore.get(key, undefined)
      return v === undefined ? def : v
    }
    return raw.get(prefix + key, def)
  }

  function writeExtraRaw(key, value) {
    if (apiStore && typeof apiStore.set === 'function') {
      apiStore.set(key, value)
      return
    }
    raw.set(prefix + key, value)
  }

  function delExtraRaw(key) {
    if (apiStore && typeof apiStore.del === 'function') {
      apiStore.del(key)
      return
    }
    raw.del(prefix + key)
  }

  function notifyWatchers(key, value, oldValue) {
    if (!watchers.size) return
    for (const fn of watchers) {
      try { fn(key, value, oldValue) } catch { /* isolated */ }
    }
  }

  function scheduleFlush() {
    if (disposed || flushScheduled) return
    flushScheduled = true
    if (scheduler) {
      if (flushDelayMs > 0) {
        scheduler.debounce('storage:flush', () => {
          scheduler.scheduleIdle('storage:flush-idle', () => flush(), { timeout: 1500 })
        }, flushDelayMs)
      } else {
        scheduler.scheduleIdle('storage:flush-idle', () => flush(), { timeout: 1000 })
      }
    } else {
      const id = setTimeout(() => flush(), Math.max(0, flushDelayMs))
      id?.unref?.()
    }
  }

  /* ── Key/Value In-Memory Cached API ──────────────────────────────────── */

  function get(key, def = null) {
    if (deletedKeys.has(key)) return def
    if (mem.has(key)) {
      const v = mem.get(key)
      return v === undefined ? def : v
    }
    const v = readExtraRaw(key, undefined)
    mem.set(key, v)
    return v === undefined ? def : v
  }

  function set(key, value, { immediate = false } = {}) {
    const oldValue = mem.has(key) ? mem.get(key) : undefined
    deletedKeys.delete(key)
    mem.set(key, value)
    dirtyKeys.add(key)
    notifyWatchers(key, value, oldValue)
    if (immediate) flushKey(key)
    else scheduleFlush()
    return value
  }

  function del(key, { immediate = false } = {}) {
    const oldValue = mem.has(key) ? mem.get(key) : undefined
    mem.delete(key)
    dirtyKeys.delete(key)
    deletedKeys.add(key)
    notifyWatchers(key, undefined, oldValue)
    if (immediate) {
      deletedKeys.delete(key)
      delExtraRaw(key)
    } else {
      scheduleFlush()
    }
  }

  function flushKey(key) {
    if (deletedKeys.has(key)) {
      deletedKeys.delete(key)
      delExtraRaw(key)
      return 1
    }
    if (!dirtyKeys.has(key)) return 0
    dirtyKeys.delete(key)
    writeExtraRaw(key, mem.get(key))
    return 1
  }

  /* ── Legacy Compatibility Reader ─────────────────────────────────────── */

  function readLegacy(legacyNamespace, key, def = null) {
    const fullKey = `${STORAGE_KEYS.RAW_PREFIX}:${legacyNamespace}:${key}`
    const v = raw.get(fullKey, undefined)
    return v === undefined ? def : v
  }

  function writeLegacy(legacyNamespace, key, value) {
    const fullKey = `${STORAGE_KEYS.RAW_PREFIX}:${legacyNamespace}:${key}`
    try {
      raw.set(fullKey, value)
      return true
    } catch {
      return false
    }
  }

  /* ── Columnar Quotes Series Persistence (Zero-Jank Delta Journal) ────── */

  function loadQuotesSeries(targetInterner = null) {
    if (quotesPackState) {
      return { interner: quotesPackState.interner, seriesBuffer: quotesPackState.seriesBuffer, migrated: false }
    }
    const packed = readExtraRaw(STORAGE_KEYS.QUOTES_PACK, null)
    const deltas = readExtraRaw(STORAGE_KEYS.QUOTES_DELTA, null)
    if (typeof packed === 'string' && packed.startsWith(MAGIC_QUOTES_FULL)) {
      const decoded = decodeQuotesPack(packed, targetInterner)
      if (decoded) {
        const deltaArr = Array.isArray(deltas) ? deltas : []
        for (let i = 0; i < deltaArr.length; i++) {
          appendQuotesDelta(deltaArr[i], decoded)
        }
        quotesPackState = {
          interner: decoded.interner,
          seriesBuffer: decoded.seriesBuffer,
          flushedSnapCount: decoded.seriesBuffer.snapCount,
          flushedKeyCount: decoded.interner.size,
          deltaChunks: deltaArr.slice(),
          dirty: false,
          fullDirty: false,
        }
        return { interner: decoded.interner, seriesBuffer: decoded.seriesBuffer, migrated: false }
      }
    }

    // Fall back to migrating legacy `lsb_base:title-quotes:series`
    const legacySeries = readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'series', null)
    if (Array.isArray(legacySeries) && legacySeries.length > 0) {
      const interner = targetInterner instanceof TitleInterner ? targetInterner : createTitleInterner()
      const converted = convertLegacyQuotesSeries(legacySeries, interner)
      quotesPackState = {
        interner: converted.interner,
        seriesBuffer: converted.seriesBuffer,
        flushedSnapCount: 0,
        flushedKeyCount: 0,
        deltaChunks: [],
        dirty: true,
        fullDirty: true,
      }
      scheduleFlush()
      return { interner: converted.interner, seriesBuffer: converted.seriesBuffer, migrated: true }
    }

    const interner = targetInterner instanceof TitleInterner ? targetInterner : createTitleInterner()
    const seriesBuffer = createQuoteSeriesBuffer()
    quotesPackState = {
      interner,
      seriesBuffer,
      flushedSnapCount: 0,
      flushedKeyCount: 0,
      deltaChunks: [],
      dirty: false,
      fullDirty: false,
    }
    return { interner, seriesBuffer, migrated: false }
  }

  function saveQuotesSeries(seriesBuffer, interner, { full = false, immediate = false } = {}) {
    if (!quotesPackState || quotesPackState.seriesBuffer !== seriesBuffer || quotesPackState.interner !== interner) {
      quotesPackState = {
        interner,
        seriesBuffer,
        flushedSnapCount: 0,
        flushedKeyCount: 0,
        deltaChunks: [],
        dirty: true,
        fullDirty: true,
      }
    } else {
      quotesPackState.dirty = true
      if (full || seriesBuffer.snapCount < quotesPackState.flushedSnapCount) {
        quotesPackState.fullDirty = true
      }
    }
    if (immediate) flush()
    else scheduleFlush()
  }

  function flushQuotesPack() {
    if (!quotesPackState || !quotesPackState.dirty) return 0
    const st = quotesPackState
    const needsFull = st.fullDirty
      || st.flushedSnapCount === 0
      || st.seriesBuffer.snapCount < st.flushedSnapCount
      || st.deltaChunks.length >= compactThreshold

    if (needsFull) {
      const packed = encodeQuotesPack({ interner: st.interner, seriesBuffer: st.seriesBuffer })
      writeExtraRaw(STORAGE_KEYS.QUOTES_PACK, packed)
      if (st.deltaChunks.length) delExtraRaw(STORAGE_KEYS.QUOTES_DELTA)
      st.deltaChunks = []
      st.flushedSnapCount = st.seriesBuffer.snapCount
      st.flushedKeyCount = st.interner.size
      st.dirty = false
      st.fullDirty = false
      return packed.length
    }

    if (st.seriesBuffer.snapCount > st.flushedSnapCount) {
      const chunk = encodeQuotesDelta({
        interner: st.interner,
        seriesBuffer: st.seriesBuffer,
        fromSnap: st.flushedSnapCount,
        fromKeyId: st.flushedKeyCount,
      })
      if (chunk) {
        st.deltaChunks.push(chunk)
        writeExtraRaw(STORAGE_KEYS.QUOTES_DELTA, st.deltaChunks)
        st.flushedSnapCount = st.seriesBuffer.snapCount
        st.flushedKeyCount = st.interner.size
        st.dirty = false
        return chunk.length
      }
    }
    st.dirty = false
    return 0
  }

  /* ── Columnar Points Series Persistence ──────────────────────────────── */

  function loadPointsSeries() {
    if (pointsPackState) return { pointsBuffer: pointsPackState.pointsBuffer, migrated: false }
    const packed = readExtraRaw(STORAGE_KEYS.POINTS_PACK, null)
    if (typeof packed === 'string' && packed.startsWith(MAGIC_POINTS_FULL)) {
      const decoded = decodePointsPack(packed)
      if (decoded) {
        pointsPackState = { pointsBuffer: decoded, dirty: false }
        return { pointsBuffer: decoded, migrated: false }
      }
    }
    const legacy = readLegacy(STORAGE_KEYS.LEGACY_POINTS_NS, 'series', null)
    if (Array.isArray(legacy) && legacy.length > 0) {
      const buf = convertLegacyPointsSeries(legacy)
      pointsPackState = { pointsBuffer: buf, dirty: true }
      scheduleFlush()
      return { pointsBuffer: buf, migrated: true }
    }
    const buf = createPointsSeriesBuffer()
    pointsPackState = { pointsBuffer: buf, dirty: false }
    return { pointsBuffer: buf, migrated: false }
  }

  function savePointsSeries(pointsBuffer, { immediate = false } = {}) {
    pointsPackState = { pointsBuffer, dirty: true }
    if (immediate) flush()
    else scheduleFlush()
  }

  function flushPointsPack() {
    if (!pointsPackState || !pointsPackState.dirty) return 0
    const packed = encodePointsPack(pointsPackState.pointsBuffer)
    writeExtraRaw(STORAGE_KEYS.POINTS_PACK, packed)
    pointsPackState.dirty = false
    return packed.length
  }

  /* ── Full Legacy Migration Bundle (Non-Destructive Read) ─────────────── */

  function readLegacyMigration() {
    const qCfg = readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, '__config', null)
    let migratedIntervalSec = null
    if (qCfg && typeof qCfg === 'object') {
      if ('intervalSec' in qCfg && Number.isFinite(Number(qCfg.intervalSec))) {
        migratedIntervalSec = Math.max(1, Math.round(Number(qCfg.intervalSec)))
      } else if ('intervalMin' in qCfg) {
        const min = Number(qCfg.intervalMin)
        migratedIntervalSec = Number.isFinite(min) && min > 0 && min !== 1 && min !== 30
          ? Math.max(1, Math.round(min * 60))
          : 30
      }
    }

    const forgeSelectPrefs = readLegacy(STORAGE_KEYS.LEGACY_FORGE_SELECT_NS, 'forge-preferences', null)
    const legacyPlannerForgePrefs = readLegacy(STORAGE_KEYS.LEGACY_PLANNER_NS, 'forge-preferences', null)

    return {
      quotes: {
        config: qCfg,
        intervalSec: migratedIntervalSec,
        keepDays: finiteNumber(qCfg?.keepDays, null),
        book: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'book', null),
        market: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'market', null),
        chartKind: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'chartKind', null),
        barMin: finiteNumber(readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'barMin', null), null),
        chartH: finiteNumber(readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'chartH', null), null),
        watchBeat: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'watchBeat', null),
        floatRect: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'floatRect', null),
        floatOpen: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'floatOpen', null),
        floatCollapsed: readLegacy(STORAGE_KEYS.LEGACY_QUOTES_NS, 'floatCollapsed', null),
      },
      planner: {
        snapshot: readLegacy(STORAGE_KEYS.LEGACY_PLANNER_NS, 'snapshot', null),
        forgePreferences: forgeSelectPrefs || legacyPlannerForgePrefs || null,
      },
      workbench: {
        snapshot: readLegacy(STORAGE_KEYS.LEGACY_WORKBENCH_NS, 'snapshot', null),
        rect: readLegacy(STORAGE_KEYS.LEGACY_WORKBENCH_NS, 'rect', null),
        collapsed: readLegacy(STORAGE_KEYS.LEGACY_WORKBENCH_NS, 'collapsed', null),
      },
      points: {
        series: readLegacy(STORAGE_KEYS.LEGACY_POINTS_NS, 'series', null),
      },
    }
  }

  /* ── Unified Flush & Lifecycle ───────────────────────────────────────── */

  function flush() {
    flushScheduled = false
    let flushedCount = 0
    let bytesWritten = 0
    const errors = []

    for (const key of Array.from(deletedKeys)) {
      try {
        flushedCount += flushKey(key)
      } catch (err) {
        errors.push({ key, err })
      }
    }
    for (const key of Array.from(dirtyKeys)) {
      try {
        flushedCount += flushKey(key)
      } catch (err) {
        errors.push({ key, err })
      }
    }
    try {
      const qBytes = flushQuotesPack()
      if (qBytes > 0) {
        flushedCount++
        bytesWritten += qBytes
      }
    } catch (err) {
      // On quota error, trim oldest half of quotes snapshots and retry once
      if (quotesPackState && quotesPackState.seriesBuffer.snapCount > 4) {
        try {
          trimOldestHalfSnapshots(quotesPackState.seriesBuffer)
          quotesPackState.fullDirty = true
          const qBytes = flushQuotesPack()
          if (qBytes > 0) {
            flushedCount++
            bytesWritten += qBytes
          }
        } catch (err2) {
          errors.push({ key: STORAGE_KEYS.QUOTES_PACK, err: err2 })
        }
      } else {
        errors.push({ key: STORAGE_KEYS.QUOTES_PACK, err })
      }
    }
    try {
      const pBytes = flushPointsPack()
      if (pBytes > 0) {
        flushedCount++
        bytesWritten += pBytes
      }
    } catch (err) {
      errors.push({ key: STORAGE_KEYS.POINTS_PACK, err })
    }

    const summary = { flushedCount, bytesWritten, errors }
    if (flushedCount > 0 && typeof onFlush === 'function') {
      try { onFlush(summary) } catch { /* isolated */ }
    }
    return summary
  }

  function clearAll() {
    dirtyKeys.clear()
    deletedKeys.clear()
    mem.clear()
    quotesPackState = null
    pointsPackState = null
    const extraKeys = [
      STORAGE_KEYS.INTERNER_TABLE,
      STORAGE_KEYS.QUOTES_PACK,
      STORAGE_KEYS.QUOTES_DELTA,
      STORAGE_KEYS.QUOTES_BOOK,
      STORAGE_KEYS.QUOTES_MARKET,
      'quotes-server-snapshot:v1',
      'quotes-server-poll-state:v1',
      STORAGE_KEYS.QUOTES_PREFS,
      STORAGE_KEYS.QUOTES_WATCH_BEAT,
      STORAGE_KEYS.PLANNER_SNAPSHOT,
      STORAGE_KEYS.FORGE_PREFS,
      STORAGE_KEYS.POINTS_PACK,
      STORAGE_KEYS.WORKBENCH_UI,
    ]
    for (let i = 0; i < extraKeys.length; i++) delExtraRaw(extraKeys[i])
  }

  function watch(fn) {
    if (typeof fn !== 'function') return () => {}
    watchers.add(fn)
    return () => watchers.delete(fn)
  }

  // Automatic flush on pagehide / hidden tab to prevent data loss
  const cleanups = []
  const onPageHide = () => { if (!disposed) flush() }
  const onVisChange = () => { if (!disposed && doc?.hidden) flush() }
  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('pagehide', onPageHide)
    cleanups.push(() => win.removeEventListener('pagehide', onPageHide))
  }
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisChange)
    cleanups.push(() => doc.removeEventListener('visibilitychange', onVisChange))
  }

  function dispose() {
    if (disposed) return
    flush()
    disposed = true
    for (let i = 0; i < cleanups.length; i++) cleanups[i]()
    cleanups.length = 0
    watchers.clear()
  }

  return {
    get,
    set,
    del,
    readLegacy,
    writeLegacy,
    readLegacyMigration,
    loadQuotesSeries,
    saveQuotesSeries,
    loadPointsSeries,
    savePointsSeries,
    flush,
    clearAll,
    watch,
    dispose,
    get hasDirty() {
      return dirtyKeys.size > 0 || deletedKeys.size > 0 || !!quotesPackState?.dirty || !!pointsPackState?.dirty
    },
  }
}

function trimOldestHalfSnapshots(buf) {
  const half = buf.snapCount >>> 1
  if (half <= 0 || half >= buf.snapCount) return
  const keepSnaps = buf.snapCount - half
  const rowShift = buf.snapOffsets[half]
  const keepRows = buf.rowCount - rowShift

  buf.snapTs.copyWithin(0, half, buf.snapCount)
  buf.snapOverallMid.copyWithin(0, half, buf.snapCount)
  buf.snapRaritySum.copyWithin(0, half * RARITY_COUNT, buf.snapCount * RARITY_COUNT)
  buf.snapRarityCount.copyWithin(0, half * RARITY_COUNT, buf.snapCount * RARITY_COUNT)
  for (let i = 0; i <= keepSnaps; i++) {
    buf.snapOffsets[i] = buf.snapOffsets[i + half] - rowShift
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
}
