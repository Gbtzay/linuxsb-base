export const TRACE_STAGES = Object.freeze(['scope', 'read', 'answer'])
export const TRACE_STATES = Object.freeze(['pending', 'active', 'complete', 'failed', 'unknown', 'skipped'])
export const TRACE_EVIDENCE = Object.freeze(['verified', 'partial', 'unverified'])

const STAGE_SET = new Set(TRACE_STAGES)
const STATE_SET = new Set(TRACE_STATES)
const EVIDENCE_SET = new Set(TRACE_EVIDENCE)
const COUNT_KEYS = ['selected', 'read', 'matched', 'citations']
const REASON_CODES = new Set(['trace-invalid', 'read-failed'])
const EVENT_KEYS = new Set(['id', 'flowId', 'stage', 'state', 'title', 'summary', 'evidence', 'counts', 'citations', 'reasonCode', 'startedAt', 'finishedAt'])

const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const clip = (v, limit) => Array.from(String(v ?? '')).slice(0, limit).join('')
const safeCount = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(9999, Math.trunc(n))) : 0 }
const safeTs = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : undefined }
const fail = (code, message, path = '') => ({ ok: false, error: { code, path, message } })

function safeSummary(v) {
  return clip(v, 200)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/<[^>]{0,160}>/g, '')
    .replace(/https?:\/\/[^\s<]+/gi, '[链接已隐藏]')
    .replace(/\b(?:api[_ -]?key|x[_-]?csrf[_-]?token|_?csrf|cookie|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[已隐藏]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [已隐藏]')
}

function safeCitations(v) {
  if (!Array.isArray(v)) return []
  const seen = new Set(), out = []
  for (const item of v) {
    const c = clip(item, 120)
    if (!c || /https?:\/\/|javascript:|^\/\//i.test(c) || seen.has(c)) continue
    seen.add(c)
    out.push(c)
    if (out.length >= 40) break
  }
  return out
}

export function sanitizeTraceEvent(raw) {
  const src = isRecord(raw) ? raw : {}
  const ev = {}
  const id = clip(src.id, 80), flowId = clip(src.flowId, 100)
  if (id) ev.id = id
  if (flowId) ev.flowId = flowId
  if (STAGE_SET.has(String(src.stage))) ev.stage = String(src.stage)
  if (STATE_SET.has(String(src.state))) ev.state = String(src.state)
  if (src.title != null) ev.title = clip(src.title, 80)
  if (src.summary != null) ev.summary = safeSummary(src.summary)
  if (EVIDENCE_SET.has(String(src.evidence))) ev.evidence = String(src.evidence)
  const counts = {}, rawCounts = isRecord(src.counts) ? src.counts : {}
  for (const k of COUNT_KEYS) counts[k] = safeCount(rawCounts[k])
  ev.counts = counts
  ev.citations = safeCitations(src.citations)
  if (src.reasonCode != null && REASON_CODES.has(String(src.reasonCode))) ev.reasonCode = String(src.reasonCode)
  const startedAt = safeTs(src.startedAt), finishedAt = safeTs(src.finishedAt)
  if (startedAt !== undefined) ev.startedAt = startedAt
  if (finishedAt !== undefined) ev.finishedAt = finishedAt
  return ev
}

export function validateTraceEvent(raw) {
  if (!isRecord(raw)) return fail('trace.invalid', '阶段事件必须是对象', 'event')
  for (const k of Object.keys(raw)) if (!EVENT_KEYS.has(k)) return fail('trace.unknown-field', '阶段事件包含未知字段', k)
  if (typeof raw.id !== 'string' || !raw.id || raw.id.length > 80) return fail('trace.id', '阶段 ID 不合法', 'id')
  if (typeof raw.flowId !== 'string' || !raw.flowId || raw.flowId.length > 100) return fail('trace.flow-id', '流程 ID 不合法', 'flowId')
  if (!STAGE_SET.has(raw.stage)) return fail('trace.stage', '阶段类型不受支持', 'stage')
  if (!STATE_SET.has(raw.state)) return fail('trace.state', '阶段状态不受支持', 'state')
  if (typeof raw.title !== 'string' || raw.title.length > 80) return fail('trace.title', '阶段标题不合法', 'title')
  if (typeof raw.summary !== 'string' || raw.summary.length > 200) return fail('trace.summary', '阶段摘要不合法', 'summary')
  if (!EVIDENCE_SET.has(raw.evidence)) return fail('trace.evidence', '证据状态不受支持', 'evidence')
  if (!isRecord(raw.counts)) return fail('trace.counts', '阶段数量必须是对象', 'counts')
  for (const k of COUNT_KEYS) {
    if (!Number.isSafeInteger(raw.counts[k]) || raw.counts[k] < 0 || raw.counts[k] > 9999) return fail('trace.count', '阶段数量不合法', `counts.${k}`)
  }
  if (!Array.isArray(raw.citations) || raw.citations.length > 40) return fail('trace.citations', '阶段引用不合法', 'citations')
  if (raw.citations.some((x) => typeof x !== 'string' || !x || x.length > 120)) return fail('trace.citation', '阶段引用格式不合法', 'citations')
  if (new Set(raw.citations).size !== raw.citations.length) return fail('trace.citation-duplicate', '阶段引用不能重复', 'citations')
  if (raw.reasonCode !== undefined && !REASON_CODES.has(raw.reasonCode)) return fail('trace.reason', '阶段原因码不受支持', 'reasonCode')
  for (const k of ['startedAt', 'finishedAt']) {
    if (raw[k] !== undefined && (!Number.isSafeInteger(raw[k]) || raw[k] < 0)) return fail('trace.timestamp', '阶段时间戳不合法', k)
  }
  return { ok: true, event: raw }
}
