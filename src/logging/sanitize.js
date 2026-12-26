const REDACTED = '[redacted]', UNAVAILABLE = '[unavailable]'
const SENSITIVE = /body|prompt|content|config|headers?|cookies?|credentials?|password|passwd|secret|key|token|authorization/i
const SCRUB_TRIGGER = /[:=?#@\\"'/]|\b(?:Bearer|Basic|Digest|Negotiate)\s|(?:sk-|gh[pousr]_|github_pat_|AKIA|AIza)/i
const AUTH_HDR_RE = /\bAuthorization\s*:/i
const AUTH_SCHEME_RE = /\b(?:Bearer|Basic|Digest|Negotiate)\s/i
const COOKIE_HDR_RE = /\b(?:Cookie|Set-Cookie)\s*:/i
const TOKEN_PREFIX_RE = /(?:sk-|gh[pousr]_|github_pat_|AKIA|AIza)/i
const AUTH_HDR_GLOBAL = /\bAuthorization\s*:\s*[^\r\n]*/gi
const JSON_KEY_GLOBAL = /"(?:\\.|[^"\\])*"(?=\s*:)/g
const AUTH_SCHEME_1 = /\b(?:Bearer|Basic|Digest|Negotiate)\s+(?:[a-z0-9_.-]+\s*=|["'])[^\r\n]*/gi
const AUTH_SCHEME_2 = /\b(?:Bearer|Basic|Digest|Negotiate)\s+[^\s,;"'<>]+/gi
const COOKIE_HDR_GLOBAL = /\b(?:Cookie|Set-Cookie)\s*:[^\r\n]*/gi
const TOKEN_PREFIX_GLOBAL = /\b(?:sk-(?:(?:proj|ant)-)?[a-z0-9_-]{8,}|gh[pousr]_[a-z0-9]{8,}|github_pat_[a-z0-9_]{8,}|AKIA[A-Z0-9]{16}|AIza[a-z0-9_-]{20,})\b/gi
const USERINFO_GLOBAL = /((?:[a-z][a-z0-9+.-]*:)?\/\/)[^\s/\?#]+@/gi
const QUERY_URL_GLOBAL = /(?:[a-z][a-z0-9+.-]*:\/\/|\/\/|\.\.?\/|\/|\b[a-z0-9_.~%-]+)[^\s<>"'`]*[?#][^\s<>"'`]*/gi
const QUERY_BARE_GLOBAL = /(^|[\s("'])([?#])[^\s<>"'`]*/g
export const VALUE_LIMITS = Object.freeze({ depth: 5, breadth: 30, nodes: 200, string: 1600, bytes: 4096 })

export function ownValue(value, key) {
  try {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return undefined
    const d = Object.getOwnPropertyDescriptor(value, key)
    return d && 'value' in d ? d.value : undefined
  } catch { return undefined }
}

export function safeArrayLength(value) {
  const len = ownValue(value, 'length')
  return typeof len === 'number' && Number.isSafeInteger(len) && len >= 0 ? len : null
}

export function serializedBytes(value) {
  try {
    const text = JSON.stringify(value)
    if (text === undefined) return 0
    let bytes = 0
    for (let i = 0; i < text.length; i++) {
      const u = text.charCodeAt(i)
      if (u < 0x80) bytes++
      else if (u < 0x800) bytes += 2
      else if (u >= 0xd800 && u <= 0xdbff && text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) { bytes += 4; i++ }
      else bytes += 3
    }
    return bytes
  } catch { return Infinity }
}

function cut(text, limit) {
  const end = text.length <= limit ? text : text.slice(0, limit)
  if (!end.length) return end
  const last = end.charCodeAt(end.length - 1)
  return last >= 0xd800 && last <= 0xdbff ? end.slice(0, -1) : end
}

const ASSIGN_LABELS_RE = /(?:\\*["'])?[a-z0-9_.-]*(?:body|prompt|content|config|headers?|cookies?|credentials?|password|passwd|secret|key|token|authorization)[a-z0-9_.-]*(?:\\*["'])?\s*[:=]\s*/gi

function scrubAssignments(text) {
  ASSIGN_LABELS_RE.lastIndex = 0
  let result = '', copied = 0, match
  while ((match = ASSIGN_LABELS_RE.exec(text))) {
    let end = ASSIGN_LABELS_RE.lastIndex
    const start = text[end]
    if (start === '{' || start === '[') {
      const closing = [start === '{' ? '}' : ']']
      let quote = null
      for (end++; end < text.length && closing.length; end++) {
        const ch = text[end]
        if (quote) { if (ch === '\\') end++; else if (ch === quote) quote = null }
        else if (ch === '"' || ch === "'") quote = ch
        else if (ch === '{' || ch === '[') closing.push(ch === '{' ? '}' : ']')
        else if (ch === closing[closing.length - 1]) closing.pop()
      }
    } else if (start === '"' || start === "'") {
      for (end++; end < text.length; end++) { if (text[end] === '\\') end++; else if (text[end] === start) { end++; break } }
    } else while (end < text.length && !/[\s,;&}\]\r\n]/.test(text[end])) end++
    result += text.slice(copied, match.index) + match[0] + REDACTED
    copied = end; ASSIGN_LABELS_RE.lastIndex = end
  }
  return copied === 0 ? text : result + text.slice(copied)
}

function scrub(text) {
  if (!text) return ''
  let out = text.length > 65536 ? text.slice(0, 65536) : text
  if (!SCRUB_TRIGGER.test(out)) return out
  const hasColon = out.indexOf(':') !== -1
  const hasEq = out.indexOf('=') !== -1
  if (hasColon && AUTH_HDR_RE.test(out)) {
    out = out.replace(AUTH_HDR_GLOBAL, `Authorization: ${REDACTED}`)
  }
  if (hasColon && out.indexOf('"') !== -1) {
    out = out.replace(JSON_KEY_GLOBAL, (k) => { try { return JSON.stringify(JSON.parse(k)) } catch { return k } })
  }
  const hasBackslash = out.indexOf('\\') !== -1
  if ((hasColon || hasEq) && SENSITIVE.test(out)) {
    out = scrubAssignments(out)
    if (hasBackslash) {
      out = out.replace(/\\+(["'])/g, '$1')
      out = scrubAssignments(out)
    }
  } else if (hasBackslash) {
    out = out.replace(/\\+(["'])/g, '$1')
  }
  if (AUTH_SCHEME_RE.test(out)) {
    out = out.replace(AUTH_SCHEME_1, REDACTED).replace(AUTH_SCHEME_2, REDACTED)
  }
  if (hasColon && COOKIE_HDR_RE.test(out)) {
    out = out.replace(COOKIE_HDR_GLOBAL, `Cookie: ${REDACTED}`)
  }
  if (TOKEN_PREFIX_RE.test(out)) {
    out = out.replace(TOKEN_PREFIX_GLOBAL, REDACTED)
  }
  if (out.indexOf('@') !== -1 && out.indexOf('//') !== -1) {
    out = out.replace(USERINFO_GLOBAL, `$1${REDACTED}@`)
  }
  if (out.indexOf('?') !== -1 || out.indexOf('#') !== -1) {
    out = out
      .replace(QUERY_URL_GLOBAL, (u) => u.split(/[?#]/, 1)[0] + REDACTED)
      .replace(QUERY_BARE_GLOBAL, `$1${REDACTED}`)
  }
  return out
}

function errorName(value) {
  for (let i = 0, proto = Object.getPrototypeOf(value); proto && i < 4; i++, proto = Object.getPrototypeOf(proto)) {
    const name = ownValue(proto, 'name')
    if (typeof name === 'string' && /^(?:Error|EvalError|RangeError|ReferenceError|SyntaxError|TypeError|URIError|AggregateError)$/.test(name)) return name
  }
  return null
}

function plain(value) {
  const proto = Object.getPrototypeOf(value)
  return proto === null || proto === Object.prototype || (Object.getPrototypeOf(proto) === null && typeof ownValue(proto, 'constructor') === 'function')
}

export function safeJsonStringify(value) {
  const seen = new WeakSet()
  let nodes = 0
  const copy = (input, depth) => {
    if (++nodes > 100000 || depth > 20) throw new Error('Oversized stored value')
    if (input === null || input === undefined || typeof input === 'string' || typeof input === 'boolean' || typeof input === 'number') return input
    if (typeof input !== 'object' || seen.has(input)) throw new Error('Unsupported stored value')
    seen.add(input)
    const array = Array.isArray(input)
    if (!array && !plain(input)) throw new Error('Unsupported stored object')
    const output = array ? [] : {}, length = array ? safeArrayLength(input) : 0
    if (array && (length === null || length > 1000)) throw new Error('Unsupported stored array length')
    if (array) {
      for (let i = 0; i < length; i++) {
        const key = String(i)
        const d = Object.getOwnPropertyDescriptor(input, key)
        if (!d || !('value' in d) || typeof d.value === 'function') throw new Error('Unsafe stored property')
        output[i] = copy(d.value, depth + 1)
      }
    } else {
      const keys = Object.keys(input)
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]
        const d = Object.getOwnPropertyDescriptor(input, key)
        if (!d || !('value' in d) || typeof d.value === 'function') throw new Error('Unsafe stored property')
        Object.defineProperty(output, key, { value: copy(d.value, depth + 1), enumerable: true, writable: true, configurable: true })
      }
    }
    return output
  }
  try { return JSON.stringify(copy(value, 0)) } catch { return null }
}

function fit(value, limit) {
  if (serializedBytes(value) <= limit) return value
  if (typeof value === 'string') {
    let low = 0, high = value.length
    while (low < high) { const mid = Math.ceil((low + high) / 2); if (serializedBytes(cut(value, mid)) <= limit) low = mid; else high = mid - 1 }
    return cut(value, low)
  }
  if (!value || typeof value !== 'object') return '[truncated]'
  const result = Array.isArray(value) ? [] : {}
  let used = 2
  const keys = Object.keys(value)
  let count = 0
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    const overhead = (count ? 1 : 0) + (Array.isArray(value) ? 0 : serializedBytes(key) + 1)
    if (limit - used - overhead < 16) break
    const part = fit(value[key], limit - used - overhead)
    Object.defineProperty(result, key, { value: part, enumerable: true, configurable: true, writable: true })
    used += overhead + serializedBytes(part)
    count++
  }
  return result
}

export function sanitizeLogValue(value) {
  let seen = null
  let nodes = 0
  let estBytes = 0
  const visit = (input, depth) => {
    if (++nodes > VALUE_LIMITS.nodes || depth > VALUE_LIMITS.depth) { estBytes += 16; return '[truncated]' }
    if (input === null || input === undefined || typeof input === 'boolean') { estBytes += 6; return input }
    if (typeof input === 'number') { estBytes += 24; return Number.isFinite(input) ? input : null }
    if (typeof input === 'bigint') { const s = cut(input.toString(), VALUE_LIMITS.string); estBytes += s.length + 4; return s }
    if (typeof input === 'string') {
      const len = input.length
      if (len > 1 && len <= 65536) {
        const c0 = input.charCodeAt(0)
        if (c0 === 123 || c0 === 91 || c0 <= 32) {
          const trimmed = input.trim()
          if (trimmed.length <= 65536 && ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
            try {
              const s = cut(JSON.stringify(visit(JSON.parse(trimmed), depth + 1)), VALUE_LIMITS.string)
              estBytes += s.length * 6 + 4
              return s
            } catch { /* text */ }
          }
        }
      }
      const s = cut(scrub(input), VALUE_LIMITS.string)
      estBytes += s.length * 6 + 4
      return s
    }
    if (typeof input !== 'object') { estBytes += 18; return '[unsupported]' }
    if (seen === null) seen = new WeakSet()
    else if (seen.has(input)) { estBytes += 14; return '[circular]' }
    seen.add(input)
    try {
      const proto = Object.getPrototypeOf(input)
      const isPlainObj = proto === Object.prototype || proto === null
      const array = !isPlainObj && Array.isArray(input)
      if (!isPlainObj && !array) {
        const name = errorName(input)
        if (name) {
          const msg = sanitizeLogText(ownValue(input, 'message'), 1600)
          const stk = sanitizeLogText(ownValue(input, 'stack'), 2400)
          estBytes += 48 + (name.length + msg.length + stk.length) * 6
          return { name, message: msg, stack: stk }
        }
        if (!plain(input)) { estBytes += 18; return '[unsupported]' }
      }
      if (array) {
        const length = safeArrayLength(input)
        if (length === null) { estBytes += 16; return UNAVAILABLE }
        const n = Math.min(length, VALUE_LIMITS.breadth)
        const result = new Array(n)
        estBytes += 2 + n
        for (let i = 0; i < n; i++) {
          const d = Object.getOwnPropertyDescriptor(input, String(i))
          const child = d && 'value' in d ? visit(d.value, depth + 1) : UNAVAILABLE
          result[i] = child === undefined ? null : child
        }
        return result
      }
      const result = {}
      const keys = Object.keys(input)
      const n = Math.min(keys.length, VALUE_LIMITS.breadth)
      estBytes += 2
      for (let i = 0; i < n; i++) {
        const key = keys[i]
        if (key === 'toJSON') continue
        const d = Object.getOwnPropertyDescriptor(input, key)
        const child = SENSITIVE.test(key) ? (estBytes += 14, REDACTED) : d && 'value' in d ? visit(d.value, depth + 1) : (estBytes += 16, UNAVAILABLE)
        if (child === undefined) continue
        const safeKey = key.length <= 120 && !SCRUB_TRIGGER.test(key) ? key : cut(scrub(key), 120)
        estBytes += safeKey.length * 6 + 6
        if (safeKey === '__proto__') Object.defineProperty(result, safeKey, { value: child, enumerable: true, writable: true, configurable: true })
        else result[safeKey] = child
      }
      return result
    } catch { estBytes += 16; return UNAVAILABLE }
  }
  try {
    const out = visit(value, 0)
    return estBytes <= VALUE_LIMITS.bytes ? out : fit(out, VALUE_LIMITS.bytes)
  } catch { return UNAVAILABLE }
}

export function sanitizeLogText(value, limit = 1600) {
  try {
    if (value === undefined || value === null || value === '') return ''
    const t = typeof value
    const text = t === 'string' ? value : (t === 'number' || t === 'boolean' || t === 'bigint') ? String(value) : JSON.stringify(sanitizeLogValue(value))
    if (!text) return ''
    const first = text.charCodeAt(0)
    if (first === 123 || first === 91 || first <= 32) {
      const trimmed = text.trim()
      if (trimmed.length <= 65536 && ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
        try { return cut(JSON.stringify(sanitizeLogValue(JSON.parse(trimmed))), limit) } catch { /* text */ }
      }
    }
    return cut(scrub(text), limit)
  } catch { return UNAVAILABLE }
}
