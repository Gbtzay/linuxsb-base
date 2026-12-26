import { sanitizeDiagnostic } from './redaction.js'
import { routeFingerprint, snapshotValue } from './route-utils.js'
import { ownValue, sanitizeLogText } from '../logging/sanitize.js'
import { clone } from '../util.js'

const actionError = (code, message, fields = {}) => Object.assign(new Error(message || code), { code }, fields)
const contextOf = (owner) => owner?.require ? owner : owner?.context?.require ? owner.context : null
const randomPart = () => { try { return crypto.randomUUID() } catch { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` } }
const getAction = (actions, id) => actions instanceof Map ? actions.get(id) : (actions && typeof actions === 'object' ? actions[id] : null)

function assertSerializable(value, seen = new WeakSet()) {
  if (value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return
  if (typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol' || value instanceof WeakMap || value instanceof WeakSet) {
    throw actionError('action.args-invalid', '动作参数不可序列化')
  }
  if (typeof value === 'object') {
    if (seen.has(value)) throw actionError('action.args-invalid', '动作参数不能包含循环引用')
    seen.add(value)
    if (Array.isArray(value)) for (const item of value) assertSerializable(item, seen)
    else for (const [key, item] of Object.entries(value)) {
      if (!/^[\w.-]{1,80}$/.test(key)) throw actionError('action.args-invalid', '动作参数字段名不合法')
      assertSerializable(item, seen)
    }
    seen.delete(value)
  }
}

function validateSchema(schema, args) {
  if (!schema) return true
  if (typeof schema === 'function') return schema(args) !== false
  if (typeof schema.validate === 'function') return schema.validate(args) !== false
  if (schema.type && schema.type !== 'object') return false
  if (Array.isArray(schema.required) && schema.required.some((k) => args?.[k] == null || args[k] === '')) return false
  if (schema.properties && args && typeof args === 'object') {
    for (const [k, rule] of Object.entries(schema.properties)) {
      if (args[k] == null || !rule) continue
      if (rule.type === 'string' && typeof args[k] !== 'string') return false
      if (rule.type === 'number' && (typeof args[k] !== 'number' || !Number.isFinite(args[k]))) return false
      if (rule.enum && !rule.enum.includes(args[k])) return false
    }
  }
  return true
}

function targetAllowed(provider, targetScope, allowlist) {
  const rule = provider?.targetScope ?? allowlist
  if (!rule) return true
  if (typeof rule === 'function') return rule(targetScope) !== false
  if (Array.isArray(rule)) return rule.some((item) => JSON.stringify(item) === JSON.stringify(targetScope))
  return typeof rule === 'object' && !!targetScope && typeof targetScope === 'object' && Object.entries(rule).every(([k, v]) => targetScope[k] === v)
}

function classifyExecution(result) {
  if (result && ['success', 'failure', 'unknown'].includes(result.kind)) return result.kind
  const status = Number(result?.status)
  if (Number.isFinite(status) && status >= 500) return 'unknown'
  if (Number.isFinite(status) && (status < 200 || status >= 300)) return 'failure'
  const json = result?.json ?? result?.data
  if (json && (json.ok === false || json.ok === 0 || json.ok === '0')) return 'failure'
  if (json && (json.ok === true || json.ok === 1 || json.ok === '1')) return 'success'
  return result?.ok === true ? 'success' : 'unknown'
}

const classifyCheck = (r) => r && ['confirmed', 'not-confirmed', 'unknown'].includes(r.kind) ? r.kind : r?.ok === true ? 'confirmed' : r?.ok === false ? 'not-confirmed' : 'unknown'

function legacyOutcome(result) {
  const outcome = ownValue(result, 'outcome') ?? ownValue(result, 'kind')
  if (['success', 'failure', 'unknown'].includes(outcome)) return outcome
  const status = ownValue(result, 'status')
  if (typeof status === 'number' && Number.isFinite(status)) {
    if (status >= 500) return 'unknown'
    if (status < 200 || status >= 300) return 'failure'
  }
  const ok = ownValue(result, 'ok')
  return ok === true ? 'success' : ok === false ? 'failure' : 'unknown'
}

export class ActionBroker {
  constructor({ actions = new Map(), providers, snapshot = () => ({}), request = null, trace = () => {}, scopeTtlMs = 60000, clock = () => Date.now(), targetAllowlist = null, maxRecords = 256 } = {}) {
    this.actions = providers || actions
    this.snapshot = snapshot
    this.request = request
    this.trace = typeof trace === 'function' ? trace : () => {}
    this.scopeTtlMs = Math.max(1, Number(scopeTtlMs) || 60000)
    this.clock = typeof clock === 'function' ? clock : () => Date.now()
    const limit = Number(maxRecords)
    this.maxRecords = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 256
    this.targetAllowlist = targetAllowlist
    this._counter = 0
    this._pending = new Map()
    this._confirmed = new WeakMap()
    this._idempotency = new Map()
  }

  register(actionId, provider) {
    const id = String(actionId || '')
    if (!id || !provider || typeof provider.execute !== 'function') throw actionError('action.invalid-provider', '动作提供方无效')
    if (!(this.actions instanceof Map)) throw actionError('action.registry-immutable', '当前动作目录不可注册')
    if (this.actions.has(id)) throw actionError('action.duplicate', '动作已注册')
    this.actions.set(id, provider)
    return () => { if (this.actions.get(id) === provider) this.actions.delete(id) }
  }

  _emit(event) {
    try { this.trace(sanitizeDiagnostic({ ...event, ...(event.idempotencyKey ? { correlationId: event.idempotencyKey } : {}) })) } catch { /* isolated */ }
  }

  _retireRecord(record) {
    if (!record) return
    this._pending.delete(record.nonce); this._idempotency.delete(record.idempotencyKey)
    record.owner = record.provider = record.targetScope = record.args = null
  }

  _pruneRecords(now = this.clock()) {
    for (const r of this._idempotency.values()) if (now >= r.expiresAt) this._retireRecord(r)
    while (this._idempotency.size > this.maxRecords) this._retireRecord(this._idempotency.values().next().value)
  }

  _getRecord(item) {
    if (!item || typeof item !== 'object') return null
    return item.__actionBroker === this ? item : this._pending.get(item.nonce) || this._idempotency.get(item.idempotencyKey) || null
  }

  _routeCheck(record, phase) {
    if (String(routeFingerprint(snapshotValue(this.snapshot)) ?? '') !== String(record.routeFingerprint ?? '')) {
      throw actionError('action.route-mismatch', `动作在 ${phase} 阶段离开了原路由`)
    }
  }

  _targetCheck(record) {
    if (!targetAllowed(record.provider, record.targetScope, this.targetAllowlist)) throw actionError('action.target-denied', '动作目标不在本地允许范围')
  }

  prepare({ owner, actionId, summary = '', targetScope = null, routeFingerprint: requestedRoute, args = {}, schema } = {}) {
    this._pruneRecords()
    const id = String(actionId || ''), provider = getAction(this.actions, id)
    if (!provider || typeof provider.execute !== 'function') throw actionError('action.unknown', '动作不存在')
    assertSerializable(args)
    if (!validateSchema(schema || provider.schema, args)) throw actionError('action.schema-invalid', '动作参数不符合 schema')
    const currentRoute = routeFingerprint(snapshotValue(this.snapshot))
    if (requestedRoute != null && String(requestedRoute) !== String(currentRoute ?? '')) throw actionError('action.route-mismatch', '动作目标已离开原路由')
    if (!targetAllowed(provider, targetScope, this.targetAllowlist)) throw actionError('action.target-denied', '动作目标不在本地允许范围')
    const createdAt = this.clock(), nonce = `scope-${++this._counter}-${randomPart()}`, idempotencyKey = `action-${id}-${this._counter}-${randomPart()}`
    const record = {
      __actionBroker: this, owner, provider, actionId: id, summary: String(summary || '').slice(0, 240),
      targetScope: clone(targetScope), routeFingerprint: currentRoute, args: clone(args),
      nonce, idempotencyKey, createdAt, expiresAt: createdAt + this.scopeTtlMs, nonceUsed: false, confirmed: false, executed: false,
    }
    this._pending.set(nonce, record); this._idempotency.set(idempotencyKey, record); this._pruneRecords(createdAt)
    return Object.freeze({
      actionId: id, summary: record.summary, targetScope: clone(record.targetScope), routeFingerprint: record.routeFingerprint,
      args: clone(record.args), nonce, idempotencyKey, createdAt, expiresAt: record.expiresAt,
    })
  }

  async confirm(pending, { nonce, userConfirmed = false } = {}) {
    const record = this._pending.get(pending?.nonce)
    if (!record || record !== this._getRecord(pending)) throw actionError('action.pending-invalid', '动作 scope 无效')
    if (record.nonceUsed) throw actionError('action.nonce-used', '动作确认 nonce 已使用')
    if (String(nonce || '') !== record.nonce) throw actionError('action.nonce-invalid', '动作确认 nonce 无效')
    if (this.clock() > record.expiresAt) { record.nonceUsed = true; this._retireRecord(record); throw actionError('action.scope-expired', '动作确认 scope 已过期') }
    if (!userConfirmed) throw actionError('action.confirmation-required', '动作需要用户明确确认')
    const context = contextOf(record.owner)
    if (!context) throw actionError('capability.denied', '动作没有能力上下文', { capability: 'write' })
    context.require('write', `确认动作 ${record.actionId}`)
    this._routeCheck(record, 'confirm'); this._targetCheck(record)
    record.nonceUsed = record.confirmed = true
    const confirmedAt = this.clock()
    record.expiresAt = confirmedAt + this.scopeTtlMs
    const confirmed = Object.freeze({
      actionId: record.actionId, summary: record.summary, targetScope: clone(record.targetScope),
      routeFingerprint: record.routeFingerprint, args: clone(record.args), nonce: record.nonce, idempotencyKey: record.idempotencyKey, confirmedAt,
    })
    this._confirmed.set(confirmed, record)
    this._emit({ kind: 'confirm', owner: context.owner, actionId: record.actionId, idempotencyKey: record.idempotencyKey })
    return confirmed
  }

  async execute(confirmed) {
    const record = this._confirmed.get(confirmed) || this._getRecord(confirmed)
    if (!record || !record.confirmed) throw actionError('action.confirmation-required', '动作尚未确认')
    if (record.executed) throw actionError('action.duplicate', '动作幂等键已执行')
    if (this.clock() > record.expiresAt) { this._retireRecord(record); throw actionError('action.scope-expired', '动作执行 scope 已过期') }
    if (this._idempotency.get(record.idempotencyKey) !== record) throw actionError('action.pending-invalid', '动作 scope 已失效')
    const context = contextOf(record.owner)
    if (!context) throw actionError('capability.denied', '动作没有能力上下文', { capability: 'write' })
    context.require('write', `执行动作 ${record.actionId}`)
    this._routeCheck(record, 'execute'); this._targetCheck(record)
    record.executed = true
    const meta = { actionId: record.actionId, idempotencyKey: record.idempotencyKey, targetScope: clone(record.targetScope), routeFingerprint: record.routeFingerprint, owner: context.owner, request: this.request, signal: context.signal }
    let result, thrown = null
    try { result = await record.provider.execute(clone(record.args), meta) } catch (error) { thrown = error }
    const kind = thrown ? (/network|timeout|abort|unknown|fetch/i.test(String(thrown.code || '')) ? 'unknown' : 'failure') : classifyExecution(result)
    const rawStatus = Number(result?.status)
    const receipt = Object.freeze({
      actionId: record.actionId, idempotencyKey: record.idempotencyKey, owner: context.owner,
      targetScope: sanitizeDiagnostic(record.targetScope), routeFingerprint: record.routeFingerprint,
      status: Number.isFinite(rawStatus) ? rawStatus : 0, kind, at: this.clock(),
    })
    this._emit({ kind: 'execute', owner: context.owner, actionId: record.actionId, idempotencyKey: record.idempotencyKey, outcome: kind })
    this._pending.delete(record.nonce); record.args = null; record.expiresAt = this.clock() + this.scopeTtlMs
    return { kind, receipt }
  }

  async check(receipt) {
    this._pruneRecords()
    const record = this._idempotency.get(receipt?.idempotencyKey)
    if (!record || record.idempotencyKey !== receipt.idempotencyKey || !record.executed) throw actionError('action.receipt-invalid', '动作回执无效')
    const context = contextOf(record.owner)
    if (!context) throw actionError('capability.denied', '动作没有能力上下文', { capability: 'read' })
    context.require('read', `只读检查动作 ${record.actionId}`)
    if (typeof record.provider.check !== 'function') throw actionError('action.check-unavailable', '动作没有只读结果检查器')
    let result
    try {
      result = await record.provider.check({ ...receipt }, {
        actionId: record.actionId, targetScope: clone(record.targetScope), routeFingerprint: record.routeFingerprint,
        owner: context.owner, request: this.request, signal: context.signal, readOnly: true,
      })
    } catch { result = { kind: 'unknown' } }
    const kind = classifyCheck(result)
    this._emit({ kind: 'check', owner: context.owner, actionId: record.actionId, idempotencyKey: record.idempotencyKey, outcome: kind })
    if (kind !== 'unknown') this._retireRecord(record)
    return { kind }
  }

  async legacy(owner, actionId, execute) {
    const context = contextOf(owner)
    if (!context) throw actionError('capability.denied', '动作没有能力上下文', { capability: 'write' })
    context.require('write', `兼容动作 ${String(actionId || '')}`)
    if (typeof execute !== 'function') throw actionError('action.invalid-provider', '兼容动作没有执行器')
    const metadata = { owner: context.owner, actionId: String(actionId || ''), correlationId: `legacy-${++this._counter}-${randomPart()}` }
    this._emit({ kind: 'legacy-execute', ...metadata })
    try {
      const result = await execute(), status = ownValue(result, 'status')
      this._emit({ kind: 'legacy-result', ...metadata, outcome: legacyOutcome(result), ...(typeof status === 'number' && Number.isFinite(status) ? { status } : {}) })
      return result
    } catch (error) {
      this._emit({
        kind: 'legacy-error', ...metadata, outcome: 'failure',
        code: sanitizeLogText(ownValue(error, 'code'), 120),
        message: sanitizeLogText(ownValue(error, 'message') ?? (typeof error === 'string' ? error : 'Legacy action failed')),
      })
      throw error
    }
  }
}
