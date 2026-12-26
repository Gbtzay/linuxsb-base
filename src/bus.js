import { clone, uid } from './util.js'

const isWildcard = (ev) => ev === '*' || (ev.length >= 2 && ev.charCodeAt(ev.length - 1) === 42 && ev.charCodeAt(ev.length - 2) === 58)

class EventMeta {
  constructor(event, source, prefix, seq, ts) { this.event = event; this.source = source; this._p = prefix; this._s = seq; this._ts = ts; this._id = null }
  get ts() { return this._ts || (this._ts = Date.now()) }
  get id() { return this._id || (this._id = `${this._p}${this._s}`) }
  toJSON() { return { event: this.event, source: this.source, ts: this.ts, id: this.id } }
}

class RpcMeta {
  constructor(name) { this.name = name; this._ts = 0 }
  get ts() { return this._ts || (this._ts = Date.now()) }
  toJSON() { return { name: this.name, ts: this.ts } }
}

export class Bus {
  constructor({ onError } = {}) {
    this._map = new Map()
    this._wildcards = new Map()
    this._wildcardCache = new Map()
    this._owners = new Map()
    this._handlers = new Map()
    this._onError = onError || ((e, info) => console.error('[LSB bus]', info, e))
    this._replay = new Map()
    this._evPrefix = `${uid('ev')}-`
    this._evSeq = 0
  }

  _ownerBucket(owner) {
    let bucket = this._owners.get(owner)
    if (!bucket) { bucket = { listeners: new Set(), handlers: new Set() }; this._owners.set(owner, bucket) }
    return bucket
  }

  _deleteFromMap(rec) {
    const map = rec.wildcard ? this._wildcards : this._map
    const set = map.get(rec.event)
    if (!set || !set.delete(rec)) return false
    set._arr = null
    if (!set.size) {
      map.delete(rec.event)
      if (rec.wildcard) this._wildcardCache.clear()
    }
    return true
  }

  _removeRec(rec) {
    if (!this._deleteFromMap(rec)) return false
    const ob = this._owners.get(rec.owner)
    if (ob) { ob.listeners.delete(rec); if (!ob.listeners.size && !ob.handlers.size) this._owners.delete(rec.owner) }
    return true
  }

  on(event, fn, { owner = 'anonymous', once = false } = {}) {
    if (typeof fn !== 'function') throw new TypeError('on(event, fn): fn 必须是函数')
    const wildcard = isWildcard(event), rec = { fn, owner, once, event, wildcard }
    const map = wildcard ? this._wildcards : this._map
    let set = map.get(event)
    if (!set) {
      set = new Set(); set._arr = null; map.set(event, set)
      if (wildcard) this._wildcardCache.clear()
    }
    set.add(rec); set._arr = null
    this._ownerBucket(owner).listeners.add(rec)
    if (this._replay.has(event)) {
      const { payload, meta, raw } = this._replay.get(event)
      this._invoke(rec, raw || payload === null || typeof payload !== 'object' ? payload : clone(payload), meta)
    }
    return () => this._removeRec(rec)
  }

  once(event, fn, opts = {}) { return this.on(event, fn, { ...opts, once: true }) }

  off(event, fn) {
    const map = isWildcard(event) ? this._wildcards : this._map
    const set = map.get(event)
    if (!set) return false
    for (const rec of set) if (rec.fn === fn) return this._removeRec(rec)
    return false
  }

  offOwner(owner) {
    const ob = this._owners.get(owner)
    if (!ob) return
    for (const rec of ob.listeners) this._deleteFromMap(rec)
    for (const name of ob.handlers) if (this._handlers.get(name)?.owner === owner) this._handlers.delete(name)
    this._owners.delete(owner)
  }

  hasListeners(event) {
    if (this._map.has(event)) return true
    return this._wildcards.size > 0 && this._matchWildcards(event) !== null
  }

  emit(event, payload, opts) {
    const exact = this._map.get(event)
    const wildcards = this._wildcards.size > 0 ? this._matchWildcards(event) : null
    const sticky = opts !== undefined && opts.sticky
    if (exact === undefined && wildcards === null && !sticky) return 0

    const raw = opts !== undefined && opts.raw
    const needsClone = !raw && payload !== null && typeof payload === 'object'
    const meta = new EventMeta(event, (opts !== undefined && opts.source) || 'core', this._evPrefix, ++this._evSeq, sticky ? Date.now() : 0)
    if (sticky) this._replay.set(event, { payload: needsClone ? clone(payload) : payload, meta, raw: !!raw })

    let n = 0
    if (wildcards !== null) {
      for (let i = 0; i < wildcards.length; i++) {
        const set = wildcards[i]
        const arr = set._arr || (set._arr = [...set])
        for (let j = 0; j < arr.length; j++) { n++; this._invoke(arr[j], needsClone ? clone(payload) : payload, meta) }
      }
    }
    if (exact !== undefined) {
      const arr = exact._arr || (exact._arr = [...exact])
      for (let i = 0; i < arr.length; i++) { n++; this._invoke(arr[i], needsClone ? clone(payload) : payload, meta) }
    }
    return n
  }

  _invoke(rec, payload, meta) {
    if (rec.once) this._removeRec(rec)
    try {
      const r = rec.fn(payload, meta)
      if (r !== null && r !== undefined && typeof r.catch === 'function') r.catch((e) => this._onError(e, { event: meta.event, owner: rec.owner, async: true }))
    } catch (e) { this._onError(e, { event: meta.event, owner: rec.owner }) }
  }

  _matchWildcards(event) {
    const cached = this._wildcardCache.get(event)
    if (cached !== undefined) return cached
    const ev = typeof event === 'string' ? event : String(event)
    let matched = null
    const star = this._wildcards.get('*')
    if (star) matched = [star]
    for (let pos = -1; (pos = ev.indexOf(':', pos + 1)) !== -1;) {
      const b = this._wildcards.get(`${ev.slice(0, pos)}:*`)
      if (b) { if (matched === null) matched = [b]; else matched.push(b) }
    }
    if (this._wildcardCache.size >= 512) this._wildcardCache.clear()
    this._wildcardCache.set(event, matched)
    return matched
  }

  handle(name, fn, { owner = 'anonymous', fallback = false, onYield = null } = {}) {
    const prev = this._handlers.get(name)
    if (prev) {
      if (!prev.fallback || fallback) throw new Error(`handle('${name}') 已被 ${prev.owner} 占用`)
      const prevOb = this._owners.get(prev.owner)
      if (prevOb) { prevOb.handlers.delete(name); if (!prevOb.listeners.size && !prevOb.handlers.size) this._owners.delete(prev.owner) }
      this._handlers.delete(name)
      if (typeof prev.onYield === 'function') { try { prev.onYield(owner) } catch { /* isolated */ } }
    }
    this._handlers.set(name, { owner, fn, fallback: !!fallback, onYield })
    this._ownerBucket(owner).handlers.add(name)
    return () => {
      if (this._handlers.get(name)?.fn !== fn) return
      this._handlers.delete(name)
      const ob = this._owners.get(owner)
      if (ob) { ob.handlers.delete(name); if (!ob.listeners.size && !ob.handlers.size) this._owners.delete(owner) }
    }
  }

  hasHandler(name) { return this._handlers.has(name) }

  request(name, payload, opts) {
    const rec = this._handlers.get(name)
    if (!rec) return Promise.reject(new Error(`no handler for '${name}'`))
    const timeout = opts === undefined || opts.timeout === undefined ? 15000 : opts.timeout
    let res
    try { res = rec.fn(payload === null || typeof payload !== 'object' ? payload : clone(payload), new RpcMeta(name)) }
    catch (err) { return Promise.reject(err) }
    if (res === null || (typeof res !== 'object' && typeof res !== 'function') || typeof res.then !== 'function') return Promise.resolve(res)
    if (!timeout) return Promise.resolve(res)
    return new Promise((resolve, reject) => {
      let settled = false, timer = null
      const done = (fn, val) => { if (!settled) { settled = true; if (timer !== null) clearTimeout(timer); fn(val) } }
      const arm = () => { if (!settled) timer = setTimeout(() => done(reject, new Error(`request '${name}' 超时 ${timeout}ms`)), timeout) }
      res.then((v) => done(resolve, v), (e) => done(reject, e))
      if (typeof queueMicrotask === 'function') queueMicrotask(arm); else arm()
    })
  }

  listEvents() {
    if (!this._wildcards.size) return [...this._map.keys()].sort()
    return [...this._map.keys(), ...this._wildcards.keys()].sort()
  }
  listHandlers() { return [...this._handlers.entries()].map(([name, r]) => ({ name, owner: r.owner })) }
}
