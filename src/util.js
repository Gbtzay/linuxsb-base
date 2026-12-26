export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const CLONE_FALLBACK = Symbol('clone-fallback')
const CLONE_DEEP = Symbol('clone-deep')
const isCrossRealmPlainProto = (proto) => proto !== null && Object.getPrototypeOf(proto) === null && typeof proto.constructor === 'function'

function cloneFast(v, depth) {
  if (depth > 16) throw CLONE_DEEP
  if (Array.isArray(v)) {
    const out = new Array(v.length)
    for (let i = 0; i < v.length; i++) {
      const item = v[i]
      if (item === null || typeof item !== 'object') { if (typeof item === 'function' || typeof item === 'symbol') throw CLONE_FALLBACK; out[i] = item }
      else out[i] = cloneFast(item, depth + 1)
    }
    return out
  }
  const proto = Object.getPrototypeOf(v)
  if (proto === Object.prototype) {
    const out = { ...v }
    for (const k in out) {
      const val = out[k]
      if (val !== null && typeof val === 'object') out[k] = cloneFast(val, depth + 1)
      else if (typeof val === 'function' || typeof val === 'symbol') throw CLONE_FALLBACK
    }
    return out
  }
  if (proto === null || isCrossRealmPlainProto(proto)) {
    const out = proto === null ? Object.create(null) : {}
    for (const k in v) {
      if (proto !== null && !Object.prototype.hasOwnProperty.call(v, k)) continue
      const val = v[k]
      if (val === null || typeof val !== 'object') { if (typeof val === 'function' || typeof val === 'symbol') throw CLONE_FALLBACK; out[k] = val }
      else out[k] = cloneFast(val, depth + 1)
    }
    return out
  }
  if (proto === Date.prototype) return new Date(v.getTime())
  if (proto === RegExp.prototype) return new RegExp(v.source, v.flags)
  throw CLONE_FALLBACK
}

function cloneCyclic(v, seen) {
  if (v === null || typeof v !== 'object') { if (typeof v === 'function' || typeof v === 'symbol') throw CLONE_FALLBACK; return v }
  const hit = seen.get(v)
  if (hit !== undefined) return hit
  if (Array.isArray(v)) {
    const out = new Array(v.length)
    seen.set(v, out)
    for (let i = 0; i < v.length; i++) out[i] = cloneCyclic(v[i], seen)
    return out
  }
  const proto = Object.getPrototypeOf(v)
  if (proto === Object.prototype || proto === null || isCrossRealmPlainProto(proto)) {
    const out = proto === null ? Object.create(null) : {}
    seen.set(v, out)
    for (const k in v) if (proto === null || Object.prototype.hasOwnProperty.call(v, k)) out[k] = cloneCyclic(v[k], seen)
    return out
  }
  if (proto === Date.prototype) return new Date(v.getTime())
  if (proto === RegExp.prototype) return new RegExp(v.source, v.flags)
  throw CLONE_FALLBACK
}

export function clone(v) {
  if (v === null || typeof v !== 'object') return v
  try { return cloneFast(v, 0) } catch (e) {
    if (e === CLONE_DEEP) {
      try { return cloneCyclic(v, new Map()) } catch (e2) { if (e2 !== CLONE_FALLBACK) return v }
    } else if (e !== CLONE_FALLBACK) return v
  }
  if (typeof structuredClone === 'function') { try { return structuredClone(v) } catch { return v } }
  try { return JSON.parse(JSON.stringify(v)) } catch { return v }
}

export function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v)
    if (Array.isArray(v)) { for (const item of v) if (item && typeof item === 'object') deepFreeze(item) }
    else for (const k of Object.getOwnPropertyNames(v)) if (v[k] && typeof v[k] === 'object') deepFreeze(v[k])
  }
  return v
}

export function parseVersion(v) {
  const m = String(v || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

const cmpArr = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0 }
export const compareVersion = (a, b) => cmpArr(parseVersion(a) || [0, 0, 0], parseVersion(b) || [0, 0, 0])

const SATISFIES_CACHE = new Map()
function satisfiesOne(v, comparator) {
  const m = comparator.match(/^(\^|~|>=|<=|>|<|=)?\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+][0-9A-Za-z.-]+)?$/)
  if (!m) return false
  const op = m[1] || '=', t = [Number(m[2]), m[3] === undefined ? 0 : Number(m[3]), m[4] === undefined ? 0 : Number(m[4])]
  const cmp = cmpArr(v, t)
  if (op === '=') return cmp === 0
  if (op === '>') return cmp > 0
  if (op === '>=') return cmp >= 0
  if (op === '<') return cmp < 0
  if (op === '<=') return cmp <= 0
  if (op === '^') return cmp >= 0 && (t[0] === 0 ? (t[1] === 0 ? v[0] === 0 && v[1] === 0 && v[2] === t[2] : v[0] === 0 && v[1] === t[1]) : v[0] === t[0])
  return op === '~' && cmp >= 0 && v[0] === t[0] && v[1] === t[1]
}

export function satisfies(version, range) {
  const vStr = String(version ?? '')
  const key = `${vStr.length}:${vStr}\0${range}`, cached = SATISFIES_CACHE.get(key)
  if (cached !== undefined) return cached
  const r = String(range || '*').trim()
  let ok = !r || r === '*' || r === 'latest'
  if (!ok) {
    const v = parseVersion(version)
    if (v) ok = r.split('||').some((part) => part.split(/\s+/).filter(Boolean).every((c) => satisfiesOne(v, c)))
  }
  if (SATISFIES_CACHE.size >= 256) SATISFIES_CACHE.clear()
  SATISFIES_CACHE.set(key, ok)
  return ok
}

const ID_FROM_WORD = /^[a-zA-Z0-9_-]+$/
const ID_FROM_NEEDLES = new Map(), ID_FROM_REGEXES = new Map()
const UID_SALT = Math.random().toString(36).slice(2, 6)
let uidSeq = 0
const ESC_TEST = /[&<>"'`]/
const WS_RE = /\s/
const WS_RUN_RE = /\s+/g

export function num(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? Math.trunc(s) : 0
  if (s == null) return 0
  const str = typeof s === 'string' ? s : String(s)
  const len = str.length
  let neg = false, seenSign = false, found = false, acc = 0, digits = 0
  for (let i = 0; i < len; i++) {
    const c = str.charCodeAt(i)
    if (c >= 48 && c <= 57) {
      if (!found) { found = true; neg = seenSign }
      digits++
      if (digits <= 15) acc = acc * 10 + (c - 48)
      else {
        const m = str.replace(/[,\s]/g, '').match(/-?\d+/)
        return m ? Number(m[0]) : 0
      }
    } else if (c === 44 || c === 32 || (c >= 9 && c <= 13) || c === 160 || c === 0xfeff || (c > 127 && WS_RE.test(str[i]))) {
      continue
    } else if (found) {
      break
    } else {
      seenSign = c === 45
    }
  }
  if (!found) return 0
  return neg ? (acc === 0 ? -0 : -acc) : acc
}

export function text(el) {
  const raw = el?.textContent
  if (!raw) return ''
  const str = typeof raw === 'string' ? raw : String(raw)
  const len = str.length
  if (len === 0) return ''
  const c0 = str.charCodeAt(0)
  const cLast = str.charCodeAt(len - 1)
  if (c0 <= 32 || cLast <= 32 || c0 === 160 || cLast === 160 || c0 === 0xfeff || cLast === 0xfeff || c0 === 0x3000 || cLast === 0x3000) {
    return str.replace(WS_RUN_RE, ' ').trim()
  }
  let prevSpace = false
  for (let i = 0; i < len; i++) {
    const c = str.charCodeAt(i)
    if (c === 32) {
      if (prevSpace) return str.replace(WS_RUN_RE, ' ').trim()
      prevSpace = true
    } else {
      prevSpace = false
      if (c < 32 || c === 160 || c === 0xfeff || c === 0x3000 || (c >= 0x1680 && c <= 0x205f && WS_RE.test(str[i]))) {
        return str.replace(WS_RUN_RE, ' ').trim()
      }
    }
  }
  return str
}

export function idFrom(href, prefix) {
  if (!href) return null
  const str = String(href)
  let needle = ID_FROM_NEEDLES.get(prefix)
  if (needle === undefined && ID_FROM_WORD.test(prefix)) {
    needle = `/${prefix}/`
    if (ID_FROM_NEEDLES.size < 64) ID_FROM_NEEDLES.set(prefix, needle)
  }
  if (needle !== undefined) {
    for (let pos = 0; (pos = str.indexOf(needle, pos)) !== -1;) {
      let start = pos + needle.length, end = start, acc = 0
      while (end < str.length) {
        const d = str.charCodeAt(end) - 48
        if (d < 0 || d > 9) break
        acc = acc * 10 + d
        end++
      }
      if (end > start) return end - start <= 15 ? acc : Number(str.slice(start, end))
      pos = start
    }
    return null
  }
  let re = ID_FROM_REGEXES.get(prefix)
  if (!re) { re = new RegExp(`/${prefix}/(\\d+)`); if (ID_FROM_REGEXES.size < 64) ID_FROM_REGEXES.set(prefix, re) }
  const m = str.match(re)
  return m ? Number(m[1]) : null
}

export const uid = (prefix = 'lsb') => `${prefix}-${UID_SALT}${(++uidSeq).toString(36)}`

export function throttle(fn, wait) {
  let last = 0, timer = null, pending = null
  return function throttled(...args) {
    pending = args
    const now = Date.now(), rest = wait - (now - last)
    if (rest <= 0) { last = now; fn.apply(this, pending) }
    else if (!timer) timer = setTimeout(() => { timer = null; last = Date.now(); fn.apply(this, pending) }, rest)
  }
}

export function esc(s) {
  if (s == null) return ''
  const str = typeof s === 'string' ? s : String(s)
  if (!ESC_TEST.test(str)) return str
  let out = '', last = 0
  for (let i = 0; i < str.length; i++) {
    let rep
    switch (str.charCodeAt(i)) {
      case 38: rep = '&amp;'; break
      case 60: rep = '&lt;'; break
      case 62: rep = '&gt;'; break
      case 34: rep = '&quot;'; break
      case 39: rep = '&#39;'; break
      case 96: rep = '&#96;'; break
      default: continue
    }
    if (i > last) out += str.slice(last, i)
    out += rep
    last = i + 1
  }
  return last < str.length ? out + str.slice(last) : out
}
