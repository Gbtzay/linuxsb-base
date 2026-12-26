import { ownValue, safeArrayLength, safeJsonStringify, sanitizeLogText, sanitizeLogValue, serializedBytes, VALUE_LIMITS } from './sanitize.js'
import { clone } from '../util.js'

const PREFIX = 'logs:v1:session:', CLEAR = 'logs:v1:clear', ERRORS_CLEAR = 'logs:v1:errors-clear', LEGACY = 'legacy'
const READ_FAILED = Symbol('logging read failed'), MISSING = Symbol('missing logging value')
const LEVELS = ['debug', 'info', 'warn', 'error']
const LIMITS = Object.freeze({ memory: 500, sessionRecords: 200, sessionBytes: 128 * 1024, shards: 8, ttlMs: 7 * 86400_000, query: 1000, recordBytes: 8192, batchMs: 300, dedupMs: 2000, stormRecords: 100, stormMs: 10000, data: VALUE_LIMITS })
let fallbackSequence = 0

function identifier() {
  try { if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID() } catch { /* fallback */ }
  return `${Date.now().toString(36)}-${(++fallbackSequence).toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}
const finite = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
const timestamp = (v) => finite(v) && v <= 8_640_000_000_000_000
const generation = (v) => typeof v === 'string' && v.length <= 200 ? v : ''
const order = (a, b) => b.ts - a.ts || b.id.localeCompare(a.id)
const isArray = (v) => { try { return Array.isArray(v) } catch { return false } }

function matchesSnapshot(raw, snapshot, overrideUpdatedAt) {
  let nodes = 0
  const seen = new WeakSet()
  const matches = (value, expected, ordered, isRoot) => {
    if (++nodes > 100000) return false
    if (expected === null || typeof expected !== 'object') return value === expected
    if (!value || typeof value !== 'object' || seen.has(value)) return false
    const isArr = Array.isArray(expected)
    if (Array.isArray(value) !== isArr) return false
    seen.add(value)
    const proto = Object.getPrototypeOf(value)
    if (isArr ? proto !== Array.prototype : proto !== null && proto !== Object.prototype) return false
    if (Object.getOwnPropertySymbols(value).length) return false
    if (isArr) {
      const len = expected.length
      if (value.length !== len) return false
      const actualKeys = Object.getOwnPropertyNames(value)
      if (actualKeys.length !== len + 1) return false
      const lenDesc = Object.getOwnPropertyDescriptor(value, 'length')
      if (!lenDesc || !('value' in lenDesc) || lenDesc.enumerable) return false
      if (++nodes > 100000) return false
      for (let i = 0; i < len; i++) {
        const key = String(i)
        if (ordered && actualKeys[i] !== key) return false
        const prop = Object.getOwnPropertyDescriptor(value, key)
        if (!prop || !('value' in prop) || !prop.enumerable) return false
        const expItem = expected[i]
        if (expItem === null || typeof expItem !== 'object') {
          if (++nodes > 100000 || prop.value !== expItem) return false
        } else if (!matches(prop.value, expItem, ordered, false)) return false
      }
      return true
    }
    const keys = Object.getOwnPropertyNames(expected)
    const actualKeys = Object.getOwnPropertyNames(value)
    const kLen = keys.length
    if (actualKeys.length !== kLen) return false
    if (ordered) {
      for (let i = 0; i < kLen; i++) if (actualKeys[i] !== keys[i]) return false
    }
    for (let i = 0; i < kLen; i++) {
      const key = keys[i]
      const prop = Object.getOwnPropertyDescriptor(value, key)
      if (!prop || !('value' in prop) || !prop.enumerable) return false
      const expVal = isRoot && key === 'updatedAt' && overrideUpdatedAt !== undefined ? overrideUpdatedAt : expected[key]
      if (expVal === null || typeof expVal !== 'object') {
        if (++nodes > 100000 || prop.value !== expVal) return false
      } else if (!matches(prop.value, expVal, ordered || key === 'data', false)) return false
    }
    return true
  }
  try { return matches(raw, snapshot, false, true) } catch { return false }
}

function canonicalString(value) {
  if (value === undefined) return ''
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    let out = '['
    for (let i = 0; i < value.length; i++) {
      if (i > 0) out += ','
      const v = value[i]
      out += v === undefined ? 'null' : canonicalString(v)
    }
    return out + ']'
  }
  const keys = Object.keys(value)
  if (keys.length > 1) keys.sort()
  let out = '{', first = true
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], v = value[k]
    if (v === undefined) continue
    if (!first) out += ','
    first = false
    out += JSON.stringify(k) + ':' + canonicalString(v)
  }
  return out + '}'
}

function identity(row) {
  const base = `${row.level}\x1f${row.scope}\x1f${row.event}\x1f${row.message}\x1f${row.kind ?? ''}\x1f${row.phase ?? ''}\x1f${row.correlationId ?? ''}`
  return row.data === undefined ? base : `${base}\x1f${canonicalString(row.data)}`
}

function cloneRecord(row) {
  if (!row || typeof row !== 'object') return row
  const out = {
    id: row.id, ts: row.ts, firstTs: row.firstTs, level: row.level, scope: row.scope,
    event: row.event, message: row.message, page: row.page, sessionId: row.sessionId, count: row.count,
  }
  if (row.data !== undefined) out.data = row.data !== null && typeof row.data === 'object' ? clone(row.data) : row.data
  if (row.stack !== undefined) out.stack = row.stack
  if (row.where !== undefined) out.where = row.where
  if (row.correlationId !== undefined) out.correlationId = row.correlationId
  if (row.kind !== undefined) out.kind = row.kind
  if (row.phase !== undefined) out.phase = row.phase
  return out
}

function boundRecord(row) {
  const est = row.id.length + row.scope.length + row.event.length + row.message.length + row.page.length + row.sessionId.length
    + (row.stack?.length || 0) + (row.where?.length || 0) + (row.correlationId?.length || 0) + (row.kind?.length || 0) + (row.phase?.length || 0)
  if (est * 6 + 300 + (row.data === undefined ? 0 : VALUE_LIMITS.bytes + 16) <= LIMITS.recordBytes) return row
  let size = serializedBytes(row)
  for (const key of ['stack', 'where', 'message', 'kind', 'phase', 'correlationId', 'event', 'page', 'scope']) {
    if (size <= LIMITS.recordBytes) return row
    while (size > LIMITS.recordBytes && row[key]) { row[key] = row[key].slice(0, Math.floor(row[key].length / 2)); size = serializedBytes(row) }
  }
  if (size > LIMITS.recordBytes && row.data !== undefined) row.data = '[truncated]'
  return row
}

function normalizeRecord(raw, session, now) {
  try {
    const id = ownValue(raw, 'id'), ts = ownValue(raw, 'ts'), firstTs = ownValue(raw, 'firstTs'), level = ownValue(raw, 'level'), count = ownValue(raw, 'count')
    if (typeof id !== 'string' || !id || id.length > 240 || !timestamp(ts) || !timestamp(firstTs) || firstTs > ts || ts < now - LIMITS.ttlMs || !LEVELS.includes(level) || level === 'debug' || !Number.isSafeInteger(count) || count < 1 || ownValue(raw, 'sessionId') !== session) return null
    for (const key of ['scope', 'event', 'message', 'page']) if (typeof ownValue(raw, key) !== 'string') return null
    const row = {
      id: sanitizeLogText(id, 240), ts, firstTs, level, scope: sanitizeLogText(ownValue(raw, 'scope'), 120),
      event: sanitizeLogText(ownValue(raw, 'event'), 120), message: sanitizeLogText(ownValue(raw, 'message'), 1600),
      page: sanitizeLogText(ownValue(raw, 'page'), 120), sessionId: session, count,
    }
    const data = ownValue(raw, 'data')
    if (data !== undefined) row.data = sanitizeLogValue(data)
    for (const key of ['stack', 'where', 'correlationId', 'kind', 'phase']) {
      const value = ownValue(raw, key)
      if (value !== undefined && typeof value !== 'string') return null
      if (value !== undefined) row[key] = sanitizeLogText(value, key === 'stack' ? 2400 : key === 'where' ? 1600 : 120)
    }
    return boundRecord(row)
  } catch { return null }
}

function hash(text) {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619)
  return (value >>> 0).toString(36)
}

export class Logger {
  constructor(options = {}) {
    for (const k of ['store', 'clock', 'context', 'onChange', 'shouldNotify', 'consoleSink', 'debug']) this[`_${k}`] = ownValue(options, k)
    const supplied = ownValue(options, 'sessionId')
    Object.defineProperty(this, 'sessionId', { value: sanitizeLogText(typeof supplied === 'string' && supplied ? supplied : identifier(), 120), enumerable: true })
    this._rows = new Map(); this._recentBySig = new Map(); this._identities = new WeakMap(); this._shardCache = new Map(); this._storm = new Map()
    this._oldestTs = Infinity; this._sequence = 0; this._instanceId = identifier(); this._dropped = 0; this._persistence = 'ok'
    this._clear = this._errorsClear = ''
    this._pendingClear = this._pendingErrorsClear = this._timer = null
    this._dirty = this._legacyPending = this._disposed = this._disposing = this._notifying = this._sinking = this._flushing = false
    this._readGenerations(); this._migrate()
    for (const row of this._loadShards().flatMap((s) => s.records)) {
      if (row.sessionId !== this.sessionId) continue
      this._rows.set(row.id, row)
      if (row.ts < this._oldestTs) this._oldestTs = row.ts
      const sig = identity(row)
      this._identities.set(row, sig)
      const prev = this._recentBySig.get(sig)
      if (!prev || row.ts >= prev.ts) this._recentBySig.set(sig, row)
    }
    this._pruneMemory(); this._listen()
  }

  _now() {
    try { const v = typeof this._clock === 'function' ? this._clock() : Date.now(); if (timestamp(v)) return v } catch { /* fallback */ }
    try { const v = Date.now(); if (timestamp(v)) return v } catch { /* fallback */ }
    return 0
  }

  _readStore(key, fallback) {
    return typeof this._store.getPersisted === 'function' ? this._store.getPersisted(key, fallback) : this._store.get(key, fallback)
  }

  _get(key, fallback = null) {
    try { return this._readStore(key, fallback) } catch { this._persistence = 'unavailable'; return fallback }
  }

  _set(key, value) {
    try {
      this._store.set(key, clone(value))
      if (safeJsonStringify(this._readStore(key)) !== JSON.stringify(value)) throw new Error('Unconfirmed logging write')
      return true
    } catch { this._persistence = 'unavailable'; return false }
  }

  _delete(key) {
    try {
      this._store.del(key)
      if (this._readStore(key, MISSING) !== MISSING) throw new Error('Unconfirmed logging deletion')
      return true
    } catch { this._persistence = 'unavailable'; return false }
  }

  _pruneShard(key, snapshot) {
    if (this._pendingClear !== null || this._pendingErrorsClear !== null) return false
    const expected = safeJsonStringify(snapshot)
    if (expected === null) return false
    const current = this._get(key, READ_FAILED)
    return current !== READ_FAILED && safeJsonStringify(current) === expected && this._delete(key)
  }

  _keys() {
    try {
      const raw = this._store.keys(), keys = []
      if (!isArray(raw)) return keys
      const length = safeArrayLength(raw)
      if (length === null) { this._persistence = 'unavailable'; return keys }
      for (let i = 0; i < length; i++) { const k = ownValue(raw, String(i)); if (typeof k === 'string' && k.startsWith(PREFIX)) keys.push(k) }
      return keys
    } catch { this._persistence = 'unavailable'; return [] }
  }

  _readGenerations() {
    const all = this._pendingClear ?? generation(this._get(CLEAR, this._clear))
    const errors = this._pendingErrorsClear ?? generation(this._get(ERRORS_CLEAR, this._errorsClear))
    if (all !== this._clear) {
      this._rows.clear(); this._recentBySig.clear(); this._oldestTs = Infinity; this._storm.clear()
      this._dirty = this._legacyPending = false; this._clear = all
    }
    if (errors !== this._errorsClear) {
      for (const [id, row] of this._rows) if (row.level === 'error') this._rows.delete(id)
      for (const [sig, row] of this._recentBySig) if (row.level === 'error') this._recentBySig.delete(sig)
      this._errorsClear = errors
    }
  }

  _pruneMemory(now = this._now(), scopeOnly = null) {
    const minTs = now - LIMITS.ttlMs
    if (this._rows.size > LIMITS.memory || (this._rows.size > 0 && this._oldestTs < minTs)) {
      const rows = [...this._rows.values()].filter((r) => r.ts >= minTs).sort(order).slice(0, LIMITS.memory)
      this._rows = new Map()
      let oldest = Infinity
      for (const r of rows) { this._rows.set(r.id, r); if (r.ts < oldest) oldest = r.ts }
      this._oldestTs = oldest
      for (const [sig, row] of this._recentBySig) if (this._rows.get(row.id) !== row) this._recentBySig.delete(sig)
    }
    const cutoff = now - LIMITS.stormMs
    const trimRing = (scope, ring) => {
      while (ring.len > 0 && ring.buf[ring.head] <= cutoff) {
        ring.head = (ring.head + 1) % LIMITS.stormRecords
        ring.len--
      }
      if (ring.len === 0) this._storm.delete(scope)
    }
    if (scopeOnly !== null) {
      const ring = this._storm.get(scopeOnly)
      if (ring !== undefined && ring.len > 0 && (ring.buf[ring.head] <= cutoff || ring.len >= LIMITS.stormRecords)) trimRing(scopeOnly, ring)
      return
    }
    for (const [scope, ring] of this._storm) if (ring.len > 0 && ring.buf[ring.head] <= cutoff) trimRing(scope, ring)
  }

  _envelope(sessionId, records) {
    const envelope = {
      schemaVersion: 1, sessionId, clearGeneration: this._clear, errorsClearGeneration: this._errorsClear,
      updatedAt: records.length ? Math.max(...records.map((r) => r.ts)) : this._now(),
      records: records.filter((r) => r.level !== 'debug').sort((a, b) => -order(a, b)).slice(-LIMITS.sessionRecords),
    }
    const sizes = envelope.records.map(serializedBytes)
    let size = serializedBytes({ ...envelope, records: [] }) + sizes.reduce((sum, b) => sum + b, 0) + Math.max(0, sizes.length - 1)
    let drop = 0
    while (drop < sizes.length && size > LIMITS.sessionBytes) { size -= sizes[drop] + (drop < sizes.length - 1 ? 1 : 0); drop++ }
    if (drop) envelope.records = envelope.records.slice(drop)
    return envelope
  }

  _loadShards({ cloneRecords = true } = {}) {
    const now = this._now(), shards = [], snapshots = new Map(), cache = new Map()
    const keys = this._keys()
    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const key = keys[kIdx]
      const cached = this._shardCache.get(key)
      const rawJson = typeof this._store.getPersistedRaw === 'function' ? this._store.getPersistedRaw(key) : undefined
      if (rawJson !== undefined) {
        if (rawJson === null) continue
        if (cached && cached.rawJson === rawJson
          && cached.envelope.clearGeneration === this._clear && cached.envelope.errorsClearGeneration === this._errorsClear
          && now >= cached.validatedAt && now <= cached.expiresAt) {
          shards.push({ key, ...(cloneRecords ? clone(cached.envelope) : cached.envelope) })
          snapshots.set(key, { ...cached.envelope, updatedAt: cached.sourceUpdatedAt }); cache.set(key, cached)
          continue
        }
      }
      const raw = rawJson !== undefined ? (() => { try { return JSON.parse(rawJson) } catch { return READ_FAILED } })() : this._get(key, READ_FAILED)
      if (raw === READ_FAILED) continue
      if (cached && cached.envelope.clearGeneration === this._clear && cached.envelope.errorsClearGeneration === this._errorsClear
        && now >= cached.validatedAt && now <= cached.expiresAt
        && matchesSnapshot(raw, cached.envelope, cached.sourceUpdatedAt)) {
        shards.push({ key, ...(cloneRecords ? clone(cached.envelope) : cached.envelope) })
        snapshots.set(key, raw); cache.set(key, cached)
        continue
      }
      const session = ownValue(raw, 'sessionId'), all = ownValue(raw, 'clearGeneration'), errors = ownValue(raw, 'errorsClearGeneration')
      const rawRows = ownValue(raw, 'records'), length = isArray(rawRows) ? safeArrayLength(rawRows) : null
      if (ownValue(raw, 'schemaVersion') !== 1 || typeof session !== 'string' || !session || session.length > 120 || sanitizeLogText(session, 120) !== session
        || key !== PREFIX + session || typeof all !== 'string' || typeof errors !== 'string' || all !== this._clear || !timestamp(ownValue(raw, 'updatedAt')) || length === null) {
        this._pruneShard(key, raw); continue
      }
      let records = []
      for (let i = 0; i < Math.min(length, LIMITS.memory); i++) {
        const row = normalizeRecord(ownValue(rawRows, String(i)), session, now)
        if (row && (row.level !== 'error' || errors === this._errorsClear)) records.push(row)
      }
      records = [...new Map(records.sort((a, b) => -order(a, b)).map((r) => [r.id, r])).values()]
      if (!records.length) { this._pruneShard(key, raw); continue }
      const envelope = this._envelope(session, records)
      shards.push({ key, ...envelope }); snapshots.set(key, raw)
      const sourceUpdatedAt = ownValue(raw, 'updatedAt')
      if (matchesSnapshot(raw, envelope, sourceUpdatedAt)) {
        cache.set(key, {
          sourceUpdatedAt,
          rawJson: typeof rawJson === 'string' ? rawJson : null,
          envelope: clone(envelope),
          validatedAt: now,
          expiresAt: Math.min(...records.map((r) => r.ts)) + LIMITS.ttlMs,
        })
      }
    }
    shards.sort((a, b) => b.updatedAt - a.updatedAt || b.key.localeCompare(a.key))
    for (const shard of shards.slice(LIMITS.shards)) this._pruneShard(shard.key, snapshots.get(shard.key))
    this._shardCache = new Map(shards.slice(0, LIMITS.shards).filter((s) => cache.has(s.key)).map((s) => [s.key, cache.get(s.key)]))
    return shards.slice(0, LIMITS.shards)
  }

  _notify(row) {
    if (this._notifying || this._disposed || this._disposing || typeof this._onChange !== 'function') return
    if (typeof this._shouldNotify === 'function' && !this._shouldNotify(row)) return
    this._notifying = true
    try { this._onChange(row ? cloneRecord(row) : null) } catch { /* isolated */ }
    finally { this._notifying = false }
  }

  _sink(row) {
    if (this._sinking) return
    this._sinking = true
    try {
      if (!(typeof this._debug === 'function' ? this._debug() : this._debug)) return
      const entry = cloneRecord(row)
      if (typeof this._consoleSink === 'function') this._consoleSink(entry)
      else if (typeof globalThis.console?.log === 'function') globalThis.console.log('[LSB log]', entry)
    } catch { /* ignore */ }
    finally { this._sinking = false }
  }

  _schedule() {
    if (this._timer !== null || this._disposed) return
    try { this._timer = setTimeout(() => { this._timer = null; this.flush() }, LIMITS.batchMs); this._timer?.unref?.() } catch { /* optional */ }
  }

  write(level, scope, message, data = undefined, meta = {}) {
    if (this._disposed) return null
    try {
      this._readGenerations()
      const now = this._now()
      let page = ''
      try { page = sanitizeLogText(ownValue(typeof this._context === 'function' ? this._context() : {}, 'page'), 120) } catch { /* optional */ }
      const row = {
        id: `${this.sessionId}:${this._instanceId}:${++this._sequence}`, ts: now, firstTs: now,
        level: LEVELS.includes(level) ? level : 'info', scope: sanitizeLogText(scope, 120),
        event: sanitizeLogText(ownValue(meta, 'event'), 120), message: sanitizeLogText(message, 1600),
        page, sessionId: this.sessionId, count: 1,
      }
      if (data !== undefined) row.data = sanitizeLogValue(data)
      if (meta && typeof meta === 'object') {
        const st = ownValue(meta, 'stack'); if (st !== undefined) row.stack = sanitizeLogText(st, 2400)
        const wh = ownValue(meta, 'where'); if (wh !== undefined) row.where = sanitizeLogText(wh, 1600)
        const ci = ownValue(meta, 'correlationId'); if (ci !== undefined) row.correlationId = sanitizeLogText(ci, 120)
        const kd = ownValue(meta, 'kind'); if (kd !== undefined) row.kind = sanitizeLogText(kd, 120)
        const ph = ownValue(meta, 'phase'); if (ph !== undefined) row.phase = sanitizeLogText(ph, 120)
      }
      const signature = identity(row)
      boundRecord(row); this._identities.set(row, signature); this._pruneMemory(now, row.scope)
      const cached = this._recentBySig.get(signature)
      const dup = cached && this._rows.get(cached.id) === cached && cached.sessionId === this.sessionId && now >= cached.ts && now - cached.ts <= LIMITS.dedupMs ? cached : null
      let accepted = row
      if (dup) {
        dup.ts = now; dup.count = Math.min(Number.MAX_SAFE_INTEGER, dup.count + 1); boundRecord(dup); accepted = dup
      } else {
        let ring = this._storm.get(row.scope)
        if (ring === undefined) { ring = { buf: new Float64Array(LIMITS.stormRecords), head: 0, len: 0 }; this._storm.set(row.scope, ring) }
        if (ring.len >= LIMITS.stormRecords) { this._dropped++; this._notify(null); return null }
        ring.buf[(ring.head + ring.len) % LIMITS.stormRecords] = now
        ring.len++
        this._rows.set(row.id, row)
        if (now < this._oldestTs) this._oldestTs = now
        this._recentBySig.set(signature, row)
        if (this._recentBySig.size > 256) {
          for (const [sig, prev] of this._recentBySig) if (now - prev.ts > LIMITS.dedupMs || this._rows.get(prev.id) !== prev) this._recentBySig.delete(sig)
        }
        if (this._rows.size > LIMITS.memory) this._pruneMemory(now, row.scope)
      }
      if (row.level !== 'debug') { this._dirty = true; if (row.level === 'error' && !this._flushing) this.flush(); else this._schedule() }
      const snapshot = cloneRecord(accepted)
      this._notify(snapshot); this._sink(snapshot)
      return snapshot
    } catch { this._dropped++; return null }
  }

  forScope(scope, defaults = {}) {
    const fixed = sanitizeLogText(scope, 120), correlationId = ownValue(defaults, 'correlationId')
    const meta = correlationId === undefined ? {} : { correlationId: sanitizeLogText(correlationId, 120) }
    const facade = {}
    for (const level of LEVELS) facade[level] = (message, data) => this.write(level, fixed, message, data, meta)
    facade.child = (options = {}) => this.forScope(fixed, { correlationId: ownValue(options, 'correlationId') ?? meta.correlationId })
    return Object.freeze(facade)
  }

  query(filters = {}) {
    try {
      this._readGenerations(); this._pruneMemory()
      const merged = new Map()
      for (const shard of this._loadShards({ cloneRecords: false })) {
        const recs = shard.records
        for (let i = 0; i < recs.length; i++) merged.set(recs[i].id, recs[i])
      }
      for (const row of this._rows.values()) { const prev = merged.get(row.id); if (!prev || row.ts >= prev.ts) merged.set(row.id, row) }
      const rawLevels = ownValue(filters, 'levels'), levels = isArray(rawLevels) ? [] : null
      const levelLength = levels ? safeArrayLength(rawLevels) : 0
      if (levels && levelLength !== null) for (let i = 0; i < Math.min(levelLength, 10); i++) { const l = ownValue(rawLevels, String(i)); if (typeof l === 'string') levels.push(l) }
      const scope = ownValue(filters, 'scope'), session = ownValue(filters, 'sessionId'), since = ownValue(filters, 'since'), hasSince = finite(since)
      const q = sanitizeLogText(ownValue(filters, 'q'), 1600).toLowerCase()
      const qNeedsJson = q ? (q.indexOf('"') !== -1 || q.indexOf(',') !== -1 || q.indexOf('[') !== -1 || q.indexOf(']') !== -1 || q.indexOf('\\') !== -1) : false
      const requested = ownValue(filters, 'limit'), limit = finite(requested) ? Math.min(Math.floor(requested), LIMITS.query) : LIMITS.query
      const matched = []
      for (const row of merged.values()) {
        if ((levels && !levels.includes(row.level)) || (scope !== undefined && row.scope !== scope) || (session !== undefined && row.sessionId !== session) || (hasSince && row.ts < since)) continue
        if (q) {
          if (qNeedsJson) {
            if (!JSON.stringify([row.message, row.scope, row.event, row.data, row.stack]).toLowerCase().includes(q)) continue
          } else {
            const hit = row.message.toLowerCase().includes(q)
              || row.scope.toLowerCase().includes(q)
              || row.event.toLowerCase().includes(q)
              || (row.stack ? row.stack.toLowerCase().includes(q) : false)
              || (row.data !== undefined && JSON.stringify(row.data).toLowerCase().includes(q))
            if (!hit) continue
          }
        }
        matched.push(row)
      }
      matched.sort(order)
      const n = Math.min(matched.length, limit), out = new Array(n)
      for (let i = 0; i < n; i++) out[i] = cloneRecord(matched[i])
      return out
    } catch { return [] }
  }

  clear(options = {}) {
    try {
      this._readGenerations()
      const errorsOnly = ownValue(options, 'errorsOnly') === true, token = identifier()
      if (!this._set(errorsOnly ? ERRORS_CLEAR : CLEAR, token)) this[errorsOnly ? '_pendingErrorsClear' : '_pendingClear'] = token
      if (errorsOnly) {
        for (const [id, row] of this._rows) if (row.level === 'error') this._rows.delete(id)
        for (const [sig, row] of this._recentBySig) if (row.level === 'error') this._recentBySig.delete(sig)
        this._errorsClear = token
      } else {
        this._rows.clear(); this._recentBySig.clear(); this._oldestTs = Infinity; this._storm.clear()
        this._clear = token; this._legacyPending = false
      }
      this._dirty = true; this._loadShards(); this.flush(); this._notify(null)
    } catch { this._persistence = 'unavailable' }
  }

  flush() {
    if (this._flushing || this._disposed) return
    const persistence = this._persistence
    this._flushing = true
    try {
      if (this._timer !== null) { clearTimeout(this._timer); this._timer = null }
      this._persistence = 'ok'
      for (const [field, key] of [['_pendingClear', CLEAR], ['_pendingErrorsClear', ERRORS_CLEAR]]) {
        if (this[field] !== null && this._set(key, this[field])) this[field] = null
      }
      this._readGenerations(); this._pruneMemory()
      const shards = this._loadShards()
      if (this._clear && this._pendingClear === null && this._get('errorlog') !== null) this._delete('errorlog')
      if (this._legacyPending) {
        const imported = [...this._rows.values()].filter((r) => r.sessionId === LEGACY)
        if (this._set(PREFIX + LEGACY, this._envelope(LEGACY, imported)) && this._delete('errorlog')) this._legacyPending = false
      }
      if (this._dirty) {
        const records = new Map((shards.find((s) => s.sessionId === this.sessionId)?.records || []).map((r) => [r.id, r]))
        for (const row of this._rows.values()) if (row.sessionId === this.sessionId && row.level !== 'debug') records.set(row.id, row)
        const envelope = this._envelope(this.sessionId, [...records.values()])
        if (envelope.records.length ? this._set(PREFIX + this.sessionId, envelope) : this._delete(PREFIX + this.sessionId)) this._dirty = false
      }
      this._loadShards()
    } catch { this._persistence = 'unavailable' }
    finally { if (persistence !== this._persistence) this._notify(null); this._flushing = false }
  }

  _migrate() {
    try {
      const raw = this._get('errorlog'), length = isArray(raw) ? safeArrayLength(raw) : null
      if (length === null) return
      if (this._clear) { this._delete('errorlog'); return }
      const now = this._now(), rows = []
      for (let i = 0; i < Math.min(length, LIMITS.memory); i++) {
        const old = ownValue(raw, String(i)), ts = ownValue(old, 't'), message = ownValue(old, 'msg'), count = ownValue(old, 'n')
        if (!timestamp(ts) || ts < now - LIMITS.ttlMs || typeof message !== 'string' || (count !== undefined && (!Number.isSafeInteger(count) || count < 1))) continue
        const kind = sanitizeLogText(ownValue(old, 'kind'), 120)
        const row = {
          id: '', ts, firstTs: ts, level: kind === 'track' ? 'info' : 'error',
          scope: sanitizeLogText(ownValue(old, 'id') ?? ownValue(old, 'source'), 120) || 'core',
          event: kind, message: sanitizeLogText(message, 1600), page: sanitizeLogText(ownValue(old, 'page'), 120),
          sessionId: LEGACY, kind, count: count || 1,
        }
        for (const key of ['phase', 'where', 'stack']) if (ownValue(old, key) !== undefined) row[key] = sanitizeLogText(ownValue(old, key), key === 'stack' ? 2400 : key === 'where' ? 1600 : 120)
        row.id = `legacy:${i}:${hash(JSON.stringify(row))}`
        if (row.level !== 'error' || !this._errorsClear) rows.push(boundRecord(row))
      }
      for (const row of rows) { this._rows.set(row.id, row); if (row.ts < this._oldestTs) this._oldestTs = row.ts }
      this._legacyPending = true; this.flush()
    } catch { this._persistence = 'unavailable' }
  }

  status() { return { sessionId: this.sessionId, persistence: this._persistence, dropped: this._dropped, limits: clone(LIMITS) } }

  export(options = {}) {
    const result = { schemaVersion: 1, exportedAt: this._now(), sessionId: this.sessionId, status: this.status(), records: this.query(ownValue(options, 'filters')) }
    result.status = this.status()
    if (ownValue(options, 'diagnostic') === true) {
      const raw = ownValue(options, 'environment'), environment = {}
      for (const key of ['baseVersion', 'product']) if (ownValue(raw, key) !== undefined) environment[key] = sanitizeLogText(ownValue(raw, key), 120)
      const plugins = ownValue(raw, 'plugins')
      if (isArray(plugins)) {
        environment.plugins = []
        const length = safeArrayLength(plugins)
        for (let i = 0; length !== null && i < Math.min(length, 200); i++) {
          const plugin = ownValue(plugins, String(i)), safe = {}
          for (const key of ['id', 'version', 'state']) if (ownValue(plugin, key) !== undefined) safe[key] = sanitizeLogText(ownValue(plugin, key), 120)
          if (Object.keys(safe).length) environment.plugins.push(safe)
        }
      }
      result.environment = environment
    }
    return result
  }

  _listen() {
    this._pageTarget = globalThis; this._documentTarget = globalThis.document
    this._hide = () => this.flush()
    this._visibility = () => { try { if (this._documentTarget?.visibilityState === 'hidden') this.flush() } catch { /* optional */ } }
    try { this._pageTarget.addEventListener?.('pagehide', this._hide) } catch { /* optional */ }
    try { this._documentTarget?.addEventListener?.('visibilitychange', this._visibility) } catch { /* optional */ }
  }

  dispose() {
    if (this._disposed || this._disposing) return
    this._disposing = true; this.flush(); this._disposed = true
    if (this._timer !== null) { try { clearTimeout(this._timer) } catch { /* optional */ } this._timer = null }
    try { this._pageTarget.removeEventListener?.('pagehide', this._hide) } catch { /* optional */ }
    try { this._documentTarget?.removeEventListener?.('visibilitychange', this._visibility) } catch { /* optional */ }
  }
}
