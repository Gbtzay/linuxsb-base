const PREFIX = 'lsb_base'
const gmAvailable = () => typeof GM_getValue === 'function' && typeof GM_setValue === 'function'

class Backend {
  constructor() { this._mem = new Map(); this._gmListeners = new Map(); this._lsRef = null }

  _observeGm(key) {
    if (this._gmListeners.has(key)) return true
    if (typeof GM_addValueChangeListener !== 'function') return false
    try {
      const id = GM_addValueChangeListener(key, () => this._mem.delete(key))
      if (!Number.isInteger(id) || id < 0) return false
      this._gmListeners.set(key, id)
      return true
    } catch { return false }
  }

  _syncCacheScope() {
    if (gmAvailable()) return
    try { if (this._lsRef !== localStorage) { this._mem.clear(); this._lsRef = localStorage } }
    catch { this._mem.clear(); this._lsRef = null }
  }

  get(key, def) {
    this._syncCacheScope()
    if (gmAvailable()) {
      const cacheable = this._observeGm(key)
      if (cacheable && this._mem.has(key)) { const hit = this._mem.get(key); return hit.value === undefined ? def : hit.value }
      const v = GM_getValue(key, undefined)
      if (cacheable) this._mem.set(key, { value: v })
      return v === undefined ? def : v
    }
    try {
      const raw = localStorage.getItem(key)
      if (raw === null) { this._mem.delete(key); return def }
      const hit = this._mem.get(key)
      if (hit && hit.raw === raw) return hit.value
      const v = JSON.parse(raw)
      this._mem.set(key, { raw, value: v })
      return v
    } catch { return def }
  }

  getPersisted(key, def) {
    if (gmAvailable()) { const v = GM_getValue(key, undefined); return v === undefined ? def : v }
    this._syncCacheScope()
    const raw = localStorage.getItem(key)
    if (raw === null) return def
    const hit = this._mem.get(key)
    if (hit && hit.raw === raw && (hit.value === null || typeof hit.value !== 'object')) return hit.value
    const v = JSON.parse(raw)
    if (v === null || typeof v !== 'object') this._mem.set(key, { raw, value: v })
    return v
  }

  getPersistedRaw(key) {
    if (gmAvailable()) return undefined
    this._syncCacheScope()
    try { return localStorage.getItem(key) } catch { return undefined }
  }

  set(key, value) {
    this._syncCacheScope()
    if (gmAvailable()) {
      const cacheable = this._observeGm(key), result = GM_setValue(key, value)
      if (cacheable) this._mem.set(key, { value }); else this._mem.delete(key)
      return result
    }
    try { const raw = JSON.stringify(value); localStorage.setItem(key, raw); this._mem.set(key, { raw, value }) }
    catch (e) { console.warn('[LSB store] 写入失败', e) }
  }

  del(key) {
    this._syncCacheScope(); this._mem.delete(key)
    if (gmAvailable() && typeof GM_deleteValue === 'function') return GM_deleteValue(key)
    try { localStorage.removeItem(key) } catch { /* ignore */ }
  }

  // Migration needs write errors and must not trust the ordinary read/write cache.
  writePersisted(key, value) {
    this._mem.delete(key)
    if (gmAvailable()) {
      if (value !== undefined) GM_setValue(key, value)
      else if (typeof GM_deleteValue === 'function') GM_deleteValue(key)
      else throw new Error('GM_deleteValue unavailable')
    } else if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  }

  keys() {
    if (gmAvailable() && typeof GM_listValues === 'function') return GM_listValues()
    try { return Object.keys(localStorage) } catch { return [] }
  }
}

const backend = new Backend()
const CONFIG_SCHEMA_CACHE = new WeakMap()

function compileConfigSchema(defaults) {
  let entries = CONFIG_SCHEMA_CACHE.get(defaults)
  if (entries !== undefined) return entries
  entries = []
  for (const k in defaults) {
    if (!Object.prototype.hasOwnProperty.call(defaults, k)) continue
    const def = defaults[k]
    entries.push([k, typeof def === 'object' && def !== null && 'default' in def ? def.default : def])
  }
  CONFIG_SCHEMA_CACHE.set(defaults, entries)
  return entries
}

export class Store {
  constructor(ns) { this.ns = ns; this._prefix = `${PREFIX}:${ns}:`; this._watchers = new Set() }
  _k(key) { return this._prefix + key }
  get(key, def = null) { return backend.get(this._k(key), def) }
  getPersisted(key, def = null) { return backend.getPersisted(this._k(key), def) }
  getPersistedRaw(key) { return backend.getPersistedRaw(this._k(key)) }

  set(key, value) {
    const fullKey = this._k(key)
    if (!this._watchers.size) { backend.set(fullKey, value); return value }
    const old = backend.get(fullKey, undefined)
    backend.set(fullKey, value)
    for (const fn of this._watchers) { try { fn(key, value, old) } catch (e) { console.error('[LSB store watcher]', e) } }
    return value
  }

  del(key) { backend.del(this._k(key)) }
  update(key, fn, def = null) { return this.set(key, fn(this.get(key, def))) }
  keys() {
    const all = backend.keys(), pfx = this._prefix, pLen = pfx.length, out = []
    for (let i = 0; i < all.length; i++) {
      const k = all[i]
      if (k.startsWith(pfx)) out.push(k.slice(pLen))
    }
    return out
  }
  all() { const out = {}; for (const k of this.keys()) out[k] = this.get(k); return out }
  clear() { for (const k of this.keys()) this.del(k) }
  watch(fn) { this._watchers.add(fn); return () => this._watchers.delete(fn) }

  config(defaults = {}) {
    const saved = this.get('__config', null), out = {}
    const entries = defaults && typeof defaults === 'object' ? compileConfigSchema(defaults) : []
    if (saved && typeof saved === 'object') {
      for (let i = 0; i < entries.length; i++) {
        const [k, defVal] = entries[i]
        out[k] = k in saved ? saved[k] : defVal
      }
    } else {
      for (let i = 0; i < entries.length; i++) out[entries[i][0]] = entries[i][1]
    }
    return out
  }

  saveConfig(patch) { return this.update('__config', (cur) => ({ ...(cur || {}), ...patch }), {}) }
}

export const makeStore = (ns) => new Store(ns)
export const coreStore = new Store('__core')
export const RAW_PREFIX = PREFIX
export const rawKeys = () => backend.keys().filter((k) => k.startsWith(PREFIX))
export const rawGet = (k) => backend.get(k, undefined)
export const rawSet = (k, v) => backend.set(k, v)

export const rawMigrationRead = (k) => backend.getPersisted(k, undefined)
export const rawMigrationWrite = (k, v) => backend.writePersisted(k, v)
export const rawMigrationCanDelete = () => !gmAvailable() || typeof GM_deleteValue === 'function'
