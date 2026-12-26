const DEFAULT_SENSITIVE = /(?:authorization|cookie|csrf|api[-_]?key|token|password|passwd|secret|credential|body|raw[-_]?query)/i
const URL_RE = /^https?:\/\//i
const REDACT_TRIGGER = /(?:\b(?:Bearer|Basic)\s|[?&](?:token|key|api_key|csrf|code|secret|password)=)/i
const BEARER_RE = /\b(?:Bearer|Basic)\s+[^\s]+/gi
const PARAM_RE = /([?&](?:token|key|api_key|csrf|code|secret|password)=)[^&#\s]*/gi

function redactString(value) {
  const input = typeof value === 'string' ? value : String(value)
  if (input.length >= 7 && (input.charCodeAt(0) === 104 || input.charCodeAt(0) === 72) && URL_RE.test(input)) {
    try { const u = new URL(input); return `${u.origin}${u.pathname}` } catch { /* fallback */ }
  }
  if (!REDACT_TRIGGER.test(input)) return input
  return input.replace(BEARER_RE, '[redacted]').replace(PARAM_RE, '$1[redacted]')
}

/** 递归清理诊断对象；脱敏敏感字段并截断循环引用与过深对象。 */
export function sanitizeDiagnostic(value, policy = {}) {
  const sensitive = policy.sensitiveKeys instanceof RegExp ? policy.sensitiveKeys : DEFAULT_SENSITIVE
  const maxDepth = Number.isFinite(policy.maxDepth) ? Math.max(1, policy.maxDepth) : 8
  let seen = null

  const walk = (input, key, depth) => {
    if (key != null && sensitive.test(typeof key === 'string' ? key : String(key))) return '[redacted]'
    const t = typeof input
    if (input == null || t === 'boolean' || t === 'number') return input
    if (t === 'string') return redactString(input)
    if (t === 'bigint') return `${input}n`
    if (t === 'function' || t === 'symbol') return '[redacted]'
    if (depth >= maxDepth) return '[truncated]'
    if (seen === null) seen = new WeakSet()
    else if (seen.has(input)) return '[circular]'
    seen.add(input)
    if (Array.isArray(input)) {
      const len = input.length, arr = new Array(len)
      for (let i = 0; i < len; i++) arr[i] = walk(input[i], null, depth + 1)
      return arr
    }
    const proto = Object.getPrototypeOf(input)
    if (proto !== Object.prototype && proto !== null) {
      if (input instanceof URL) return `${input.origin}${input.pathname}`
      const isErr = input instanceof Error || Object.prototype.toString.call(input) === '[object Error]'
        || (typeof input.message === 'string' && typeof input.name === 'string' && (input.name.endsWith('Error') || input.name === 'DOMException'))
      if (isErr) return { name: redactString(input.name), code: input.code == null ? undefined : redactString(input.code), message: redactString(input.message) }
    } else if (typeof input.message === 'string' && typeof input.name === 'string' && (input.name.endsWith('Error') || input.name === 'DOMException')) {
      return { name: redactString(input.name), code: input.code == null ? undefined : redactString(input.code), message: redactString(input.message) }
    }
    const out = {}
    for (const k in input) {
      if (proto === null || Object.prototype.hasOwnProperty.call(input, k)) out[k] = walk(input[k], k, depth + 1)
    }
    return out
  }
  return walk(value, null, 0)
}
