import test from 'node:test'
import assert from 'node:assert/strict'
import { Logger } from '../src/logging/logger.js'
import { sanitizeLogValue } from '../src/logging/sanitize.js'

test('unchanged persisted history is not repeatedly serialized per row during query and flush', (t) => {
  const values = new Map()
  let now = 1_800_000_000_000
  for (let s = 0; s < 8; s++) {
    const sessionId = `history-${s}`
    const records = Array.from({ length: 200 }, (_, i) => ({ id: `${sessionId}:${i}`, sessionId,
      ts: now - 200 + i, firstTs: now - 200 + i, count: 1, level: 'info', scope: 'runtime',
      event: 'request.finish', page: 'topic', message: `row ${i}`, data: { detail: 'sample '.repeat(20) } }))
    values.set(`logs:v1:session:${sessionId}`, { schemaVersion: 1, sessionId, updatedAt: now,
      clearGeneration: '', errorsClearGeneration: '', records })
  }
  const store = { get: (k, fallback = null) => values.has(k) ? structuredClone(values.get(k)) : fallback,
    set: (k, v) => values.set(k, structuredClone(v)), del: k => values.delete(k), keys: () => [...values.keys()] }
  const log = new Logger({ store, clock: () => now, sessionId: 'current' })
  t.after(() => log.dispose())
  log.query()
  const stringify = JSON.stringify
  let serializedRows = 0
  JSON.stringify = function (value, ...args) {
    if (value?.id && value?.sessionId && value?.firstTs) serializedRows++
    return stringify(value, ...args)
  }
  let rows
  try { rows = log.query({ limit: 0 }); log.flush() } finally { JSON.stringify = stringify }
  assert.deepEqual(rows, [])
  assert.ok(serializedRows < 100, `unchanged history serialized ${serializedRows} individual rows`)
  const shard = values.get('logs:v1:session:history-7')
  shard.records[199].message = 'token=changed-private'
  assert.match(log.query().find(r => r.id === 'history-7:199').message, /redacted/)
  assert.doesNotMatch(stringify(log.query()), /changed-private/)
  assert.doesNotMatch(stringify([...log._shardCache.values()]), /changed-private/)
  values.set('logs:v1:errors-clear', 'errors-next')
  shard.records[199].level = 'error'
  assert.equal(log.query().some(r => r.id === 'history-7:199'), false)
  now += 7 * 86400_000 + 1
  assert.deepEqual(log.query(), [])
})

test('cache cannot skip revalidation of changed non-enumerable stored fields', (t) => {
  const now = 1_800_000_000_000
  const row = { id: 'peer:1', sessionId: 'peer', ts: now, firstTs: now, level: 'info', scope: 'test', event: '', message: 'Safe', page: '' }
  Object.defineProperty(row, 'count', { value: 1, writable: true })
  const values = new Map([['logs:v1:session:peer', { schemaVersion: 1, sessionId: 'peer', updatedAt: now, clearGeneration: '', errorsClearGeneration: '', records: [row] }]])
  const log = new Logger({ sessionId: 'current', clock: () => now, store: {
    get: (k, fallback = null) => values.has(k) ? values.get(k) : fallback,
    set: (k, v) => values.set(k, v), del: (k) => values.delete(k), keys: () => [...values.keys()],
  } })
  t.after(() => log.dispose())
  assert.equal(log.query().length, 1)
  row.count = -1
  assert.deepEqual(log.query(), [])
})

for (const mutation of ['shared-reference', 'error-prototype', 'data-key-order']) test(`cache revalidates ${mutation} changes`, (t) => {
  const now = 1_800_000_000_000
  const data = mutation === 'data-key-order'
    ? sanitizeLogValue(Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`group${i}`, Object.fromEntries(Array.from({ length: 30 }, (_, j) => [`f${j}`, 'safe']))])))
    : { a: { label: 'safe' }, b: { label: 'safe' } }
  const row = { id: 'peer:1', sessionId: 'peer', ts: now, firstTs: now, count: 1, level: 'info', scope: 'test', event: '', message: 'Safe', page: '', data }
  const values = new Map([['logs:v1:session:peer', { schemaVersion: 1, sessionId: 'peer', updatedAt: now, clearGeneration: '', errorsClearGeneration: '', records: [row] }]])
  const log = new Logger({ sessionId: 'current', clock: () => now, store: {
    get: (k, fallback = null) => values.has(k) ? values.get(k) : fallback,
    set: (k, v) => values.set(k, v), del: (k) => values.delete(k), keys: () => [...values.keys()],
  } })
  t.after(() => log.dispose())
  assert.deepEqual(log.query()[0].data, data)
  if (mutation === 'shared-reference') {
    data.b = data.a
    assert.equal(log.query()[0].data.b, '[circular]')
  } else if (mutation === 'error-prototype') {
    Object.setPrototypeOf(data, Object.assign(Object.create(null), { constructor: Object, name: 'Error' }))
    assert.equal(log.query()[0].data.name, 'Error')
  } else {
    row.data = Object.fromEntries(Object.entries(data).reverse())
    assert.notDeepEqual(sanitizeLogValue(row.data), data)
    assert.deepEqual(log.query()[0].data, sanitizeLogValue(row.data))
  }
})
