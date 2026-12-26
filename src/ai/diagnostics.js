const PROTOCOLS = new Set(['openai', 'anthropic'])
const OUTCOMES = new Set(['ok', 'error', 'cancelled', 'invalid'])
const STATUS_CLASSES = new Set(['2xx', '4xx', '5xx', 'network', 'unknown'])
const REASONS = new Set([
  'ok', 'configured-missing', 'endpoint-invalid', 'protocol-invalid',
  'http-auth', 'http-rate-limit', 'http-server', 'http-error',
  'stream-unsupported', 'timeout', 'cancelled', 'network',
])

const cleanText = (v, limit = 160) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, limit)
const clampMs = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(600000, Math.trunc(Number(v)))) : 0)
const capabilityFlags = ({ json = false, stream = false, cancel = false } = {}) => ({
  json: Boolean(json), stream: Boolean(stream), cancel: Boolean(cancel),
})

function protocolValue(v) {
  const s = cleanText(v, 40).toLocaleLowerCase('en-US')
  return PROTOCOLS.has(s) ? s : ''
}

function statusClass(status) {
  const n = Number(status)
  if (!Number.isFinite(n) || n <= 0) return 'network'
  if (n >= 200 && n < 300) return '2xx'
  if (n >= 400 && n < 500) return '4xx'
  if (n >= 500 && n < 600) return '5xx'
  return 'unknown'
}

function protocolFromUrl(url) {
  if (/(?:^|\.)anthropic\.com$/i.test(url.hostname)) return 'anthropic'
  const p = url.pathname.replace(/\/+$/, '')
  return p.endsWith('/messages') && !p.endsWith('/chat/completions') ? 'anthropic' : 'openai'
}

/** Normalize provider configuration without retaining credentials or query strings. */
export function normalizeEndpoint({ apiUrl = '', apiStyle = '', model = '' } = {}, baseHref = 'https://linux.sb/') {
  const raw = String(apiUrl || '').trim()
  const forced = protocolValue(apiStyle)
  const modelKey = cleanText(model, 120)
  const empty = { valid: false, protocol: forced || 'openai', origin: '', path: '', modelKey, key: '', reasonCode: 'endpoint-invalid' }
  if (!raw) return empty
  let url
  try { url = new URL(raw, baseHref) } catch { return empty }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname) return empty
  const path = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/'
  const proto = forced || protocolFromUrl(url)
  const protocol = PROTOCOLS.has(proto) ? proto : 'openai'
  return { valid: true, protocol, origin: url.origin, path, modelKey, key: `${protocol}|${url.origin}${path}|${modelKey}`, reasonCode: 'ok' }
}

/** Classify one explicit probe attempt; never includes response text or endpoint data. */
export function classifyProbeResponse({
  protocol = 'openai', status = 0, contentType = '', sawDelta = false, completed = false, aborted = false, elapsedMs = 0,
} = {}) {
  const safeProtocol = protocolValue(protocol) || 'openai'
  const safeStatus = Number(status)
  const statusKind = statusClass(safeStatus)
  const elapsed = clampMs(elapsedMs)
  const type = cleanText(contentType, 120).toLocaleLowerCase('en-US')
  const res = (outcome, reasonCode, caps) => ({
    protocol: safeProtocol, outcome, capabilities: capabilityFlags(caps), statusClass: statusKind, reasonCode, elapsedMs: elapsed,
  })
  if (aborted) return res('cancelled', 'cancelled', { cancel: true })
  if (statusKind === 'network') return res('error', 'network')
  if (safeStatus === 401 || safeStatus === 403) return res('error', 'http-auth')
  if (safeStatus === 429) return res('error', 'http-rate-limit')
  if (statusKind === '5xx') return res('error', 'http-server')
  if (statusKind !== '2xx') return res('error', 'http-error')
  const isStream = sawDelta || type.includes('text/event-stream')
  const isJson = !isStream && (type.includes('json') || type === '')
  if (!completed || (!isStream && !isJson)) return res('invalid', 'protocol-invalid')
  return res('ok', 'ok', { json: isJson, stream: isStream })
}

/** Keep only the stable, non-sensitive fields used by settings and workbench UI. */
export function redactDiagnostic(raw = {}) {
  const nCreated = Number(raw.createdAt)
  return {
    version: 1,
    protocol: protocolValue(raw.protocol) || 'openai',
    outcome: OUTCOMES.has(String(raw.outcome)) ? String(raw.outcome) : 'invalid',
    capabilities: capabilityFlags(raw.capabilities),
    statusClass: STATUS_CLASSES.has(String(raw.statusClass)) ? String(raw.statusClass) : 'unknown',
    elapsedMs: clampMs(raw.elapsedMs),
    reasonCode: REASONS.has(String(raw.reasonCode)) ? String(raw.reasonCode) : 'protocol-invalid',
    createdAt: Number.isFinite(nCreated) && nCreated > 0 ? Math.trunc(nCreated) : Date.now(),
  }
}
