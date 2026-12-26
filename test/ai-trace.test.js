import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TRACE_STAGES, TRACE_STATES, sanitizeTraceEvent, validateTraceEvent, } from '../src/ai/trace.js'
test('trace.v1：只保留白名单字段并清理敏感值', () => {
  const event = sanitizeTraceEvent({
    id: '1',
    flowId: 'turn-1',
    stage: 'read',
    state: 'active',
    title: '读取',
    summary: 'x'.repeat(400),
    evidence: 'verified',
    reasonCode: 'plan-unsupported',
    counts: { selected: 1, read: 2, matched: 3, citations: 4, secret: 99 },
    citations: ['floor-1', 'floor-1', 'x'.repeat(300)],
    csrf: 'secret-token',
    html: '<body>private</body>',
    rawResponse: 'raw response',
  })
  assert.equal(event.summary.length, 200); assert.deepEqual(event.counts, { selected: 1, read: 2, matched: 3, citations: 4 })
  assert.deepEqual(event.citations, ['floor-1', 'x'.repeat(120)]); assert.equal('csrf' in event, false); assert.equal('html' in event, false)
  assert.equal('rawResponse' in event, false); assert.equal('reasonCode' in event, false, 'Copilot-only reasons are discarded')
  assert.deepEqual([...TRACE_STAGES], ['scope', 'read', 'answer'])
  assert.deepEqual([...TRACE_STATES], ['pending', 'active', 'complete', 'failed', 'unknown', 'skipped'])
})
test('trace.v1：只接受 Summary 阶段和合法事件字段', () => {
  const pending = sanitizeTraceEvent({
    id: '1', flowId: 'turn-1', stage: 'scope', state: 'pending',
    title: '计划', summary: '等待', evidence: 'unverified',
  })
  assert.equal(validateTraceEvent(pending).ok, true); assert.equal(validateTraceEvent({ ...pending, stage: 'plan' }).ok, false)
  assert.equal(validateTraceEvent({ ...pending, stage: 'unknown-stage' }).ok, false)
  assert.equal(validateTraceEvent({ ...pending, state: 'cancelled' }).ok, false)
  assert.equal(validateTraceEvent({ ...pending, counts: { read: -1 } }).ok, false)
})
test('trace.v1：保留 Summary 使用的失败原因', () => {
  const event = sanitizeTraceEvent({
    id: '1',
    flowId: 'turn-1',
    stage: 'read',
    state: 'failed',
    title: '读取',
    summary: '读取失败',
    evidence: 'unverified',
    reasonCode: 'read-failed',
  })
  assert.equal(validateTraceEvent(event).ok, true); assert.equal(event.reasonCode, 'read-failed')
})
