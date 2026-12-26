import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { spawnSync } from 'node:child_process'

import { Logger } from '../src/logging/logger.js'
import { sanitizeLogValue } from '../src/logging/sanitize.js'

class MemoryStore {
  constructor() { this.values = new Map(); this.mode = 'ok'; this.writes = 0 }
  get(key, fallback = null) {
    if (this.mode === 'throw') throw new Error('storage unavailable')
    return this.values.has(key) ? structuredClone(this.values.get(key)) : fallback
  }
  set(key, value) {
    this.writes++
    if (this.mode === 'throw') throw new Error('storage unavailable')
    if (this.mode !== 'silent') this.values.set(key, structuredClone(value))
    return value
  }
  del(key) { if (this.mode === 'throw') throw new Error('storage unavailable'); if (this.mode !== 'silent') this.values.delete(key) }
  keys() { if (this.mode === 'throw') throw new Error('storage unavailable'); return [...this.values.keys()] }
}

function setup(t, options = {}) {
  const store = options.store || new MemoryStore()
  let now = 1_800_000_000_000
  const log = new Logger({ store, sessionId: 'one', clock: () => now, ...options })
  t.after(() => log.dispose())
  return { log, store, advance(ms) { now += ms }, setNow(value) { now = value } }
}
const bytes = (value) => Buffer.byteLength(JSON.stringify(value), 'utf8')

test('write redacts credentials before query memory', (t) => {
  assert.equal(typeof Logger, 'function', 'Logger service must exist')
  const { log } = setup(t)
  log.write('error', 'probe', 'failed', { token: 'private' })
  assert.equal(log.query()[0].data.token, '[redacted]')
})

test('sanitizer redacts sensitive fields and credentials in strings without changing inputs', () => {
  assert.equal(typeof sanitizeLogValue, 'function', 'sanitizer must exist')
  const input = {
    token: 'private', apiKey: 'key-value', password: 'pw-value', headers: { x: 'header-value' },
    body: 'body-value', prompt: 'prompt-value', content: 'content-value', config: 'config-value',
    credential: 'credential-value', cookie: 'cookie-value', nested: { ok: 'visible' },
    trace: 'Bearer abcDEF123 Basic dXNlcjpwYXNz api_key=assignment-secret password="quoted-secret"',
    json: '{"token":"json-secret","password":"json-pw","body":{"text":"body-secret"}}',
    url: 'https://user:pass@example.test/path?token=url-secret#fragment-secret /relative?q=relative-secret#frag ./asset?x=asset-secret topic?x=bare-secret',
    cookieLine: 'Cookie: session=cookie-secret; other=other-secret', api: 'sk-proj-abcdefghijk123456789',
  }
  const snapshot = structuredClone(input)
  const clean = sanitizeLogValue(input)
  const text = JSON.stringify(clean)
  for (const secret of ['private', 'key-value', 'pw-value', 'header-value', 'body-value', 'prompt-value', 'content-value', 'config-value', 'credential-value', 'cookie-value', 'abcDEF123', 'dXNlcjpwYXNz', 'assignment-secret', 'quoted-secret', 'json-secret', 'json-pw', 'body-secret', 'user:pass', 'url-secret', 'fragment-secret', 'relative-secret', 'asset-secret', 'bare-secret', 'cookie-secret', 'other-secret', 'abcdefghijk123456789']) assert.ok(!text.includes(secret), secret)
  assert.equal(clean.nested.ok, 'visible')
  assert.deepEqual(input, snapshot)
})

test('hostile objects, foreign Errors and unsupported values normalize without getters or toJSON', () => {
  let calls = 0
  const input = { bigint: 12n, value: 'safe', toJSON() { calls++; throw new Error('do not call') } }
  Object.defineProperty(input, 'getter', { enumerable: true, get() { calls++; throw new Error('do not call') } })
  input.cycle = input
  input.proxy = new Proxy({}, { getPrototypeOf() { throw new Error('hostile') }, ownKeys() { throw new Error('hostile') } })
  input.custom = new (class RequestBody { constructor() { this.text = 'unsupported-secret' } })()
  const foreign = runInNewContext('new Error("Bearer foreign-secret")')
  input.error = foreign
  const clean = sanitizeLogValue(input)
  assert.equal(calls, 0)
  assert.equal(clean.bigint, '12')
  assert.doesNotThrow(() => JSON.stringify(clean))
  assert.ok(!JSON.stringify(clean).includes('unsupported-secret'))
  assert.ok(!JSON.stringify(clean).includes('foreign-secret'))
  assert.match(clean.error.message, /redacted/)
})

test('data normalization has bounded depth breadth strings and UTF8 size', () => {
  const deep = { next: { next: { next: { next: { next: { next: { leak: 'too-deep' } } } } } } }
  const huge = Object.fromEntries(Array.from({ length: 10000 }, (_, i) => [`field${i}`, '\u6c49'.repeat(3000)]))
  const clean = sanitizeLogValue({ deep, huge, array: Array(10000).fill('entry') })
  assert.ok(bytes(clean) <= 4096)
  assert.ok(!JSON.stringify(clean).includes('too-deep'))
  assert.ok(Object.keys(sanitizeLogValue(huge)).length <= 31)
  assert.ok(sanitizeLogValue('x'.repeat(10000)).length <= 1600)
})

test('all record fields and sinks are sanitized detached and fit eight KiB UTF8', (t) => {
  const seen = []; const consoleRows = []
  const { log, store } = setup(t, { debug: true, context: () => ({ page: 'topic?token=page-secret', identity: 'identity-secret' }), onChange: (row) => seen.push(row), consoleSink: (row) => consoleRows.push(row) })
  const row = log.write('error', '\u6c49'.repeat(200), '\u6c49'.repeat(3000), { safe: '\u6c49'.repeat(4000), token: 'data-secret' }, { event: 'e'.repeat(300), correlationId: 'c'.repeat(300), stack: 'Bearer stack-secret\n' + '\u6c49'.repeat(4000), where: 'https://u:p@example.test/a?token=where-secret', kind: 'module-error', phase: 'setup', id: 'spoofed', page: 'spoofed', count: 999, sessionId: 'spoofed', ts: 1 })
  assert.ok(bytes(row) <= 8192)
  assert.ok(row.scope.length <= 120 && row.event.length <= 120 && row.correlationId.length <= 120)
  assert.ok(row.message.length <= 1600 && row.stack.length <= 2400)
  assert.equal(row.sessionId, 'one'); assert.equal(row.count, 1); assert.notEqual(row.id, 'spoofed')
  assert.equal(row.ts, 1_800_000_000_000)
  row.message = 'mutated'; row.data.safe = 'mutated'; seen[0].message = 'mutated'; consoleRows[0].message = 'mutated'
  const query = log.query(); query[0].data.safe = 'mutated'
  assert.notEqual(log.query()[0].data.safe, 'mutated')
  const all = JSON.stringify({ values: [...store.values.values()], rows: log.query() })
  for (const secret of ['data-secret', 'stack-secret', 'where-secret', 'page-secret', 'identity-secret']) assert.ok(!all.includes(secret), secret)
})

test('unknown levels degrade to info and scoped facades keep immutable scope and correlation', (t) => {
  const { log } = setup(t)
  const facade = log.forScope('plugin', { correlationId: 'parent', scope: 'other' })
  assert.ok(Object.isFrozen(facade))
  facade.child({ correlationId: 'child', scope: 'other' }).warn('warning', { scope: 'spoofed' })
  log.write('unknown', 'core', 'normal')
  const rows = log.query()
  assert.equal(rows.find((r) => r.message === 'normal').level, 'info')
  assert.equal(rows.find((r) => r.message === 'warning').scope, 'plugin')
  assert.equal(rows.find((r) => r.message === 'warning').correlationId, 'child')
  assert.throws(() => { log.sessionId = 'spoofed' }, TypeError)
})

test('duplicates roll two seconds and coalesce before the per-scope storm limit', (t) => {
  const { log, advance } = setup(t)
  const first = log.write('warn', 'storm', 'same', { value: 1 }, { phase: 'setup', correlationId: 'a' })
  advance(1500)
  log.write('warn', 'storm', 'same', { value: 1 }, { phase: 'setup', correlationId: 'a' })
  advance(1500)
  const last = log.write('warn', 'storm', 'same', { value: 1 }, { phase: 'setup', correlationId: 'a' })
  assert.equal(last.id, first.id); assert.equal(last.firstTs, first.ts); assert.equal(last.ts, first.ts + 3000); assert.equal(last.count, 3)
  for (let i = 0; i < 99; i++) assert.ok(log.write('warn', 'storm', `new ${i}`))
  assert.equal(log.write('warn', 'storm', 'blocked'), null)
  assert.equal(log.write('warn', 'storm', 'same', { value: 1 }, { phase: 'setup', correlationId: 'a' }).count, 4)
  assert.equal(log.status().dropped, 1)
  assert.ok(log.write('warn', 'other', 'separate scope'))
  advance(10001)
  assert.ok(log.write('warn', 'storm', 'recovered'))
})

test('phase data correlation event and level differences do not coalesce but stacks do', (t) => {
  const { log } = setup(t)
  for (const meta of [{ phase: 'a' }, { phase: 'b' }, { correlationId: 'a' }, { correlationId: 'b' }, { event: 'a' }, { kind: 'a' }, { stack: 'first stack' }]) log.write('warn', 'scope', 'same', { value: 1 }, meta)
  log.write('warn', 'scope', 'same', { value: 1 }, { stack: 'second stack', where: '/different.js' })
  log.write('info', 'scope', 'same', { value: 1 }); log.write('warn', 'scope', 'same', { value: 2 })
  assert.equal(log.query().length, 9)
  assert.equal(log.query().find((r) => r.stack === 'first stack').count, 2)
})

test('memory retains 500 and debug never persists', (t) => {
  const { log, store } = setup(t)
  for (let i = 0; i < 550; i++) log.write('debug', `scope${i % 6}`, `debug ${i}`)
  assert.equal(log.query().length, 500)
  assert.ok(!log.query().some((r) => r.message === 'debug 0'))
  log.flush()
  assert.ok(!JSON.stringify([...store.values.values()]).includes('debug 549'))
  log.write('info', 'normal', 'persisted'); log.flush()
  assert.ok(JSON.stringify([...store.values.values()]).includes('persisted'))
})

test('session storage retains at most 200 records and 128 KiB UTF8', (t) => {
  const { log, store } = setup(t)
  for (let i = 0; i < 250; i++) log.write('info', `scope${i % 3}`, `row ${i}`)
  log.flush()
  const envelope = store.get('logs:v1:session:one')
  assert.equal(envelope.records.length, 200)
  assert.ok(!envelope.records.some((r) => r.message === 'row 0'))
  assert.ok(bytes(envelope) <= 128 * 1024)
  for (let i = 0; i < 100; i++) log.write('info', `big${i}`, '\u6c49'.repeat(1600), { value: '\u6c49'.repeat(1600) })
  log.flush()
  assert.ok(bytes(store.get('logs:v1:session:one')) <= 128 * 1024)
})

test('distinct sessions append independently and queries merge by ID', (t) => {
  const store = new MemoryStore()
  const { log: a } = setup(t, { store, sessionId: 'a' })
  const { log: b } = setup(t, { store, sessionId: 'b' })
  a.write('info', 'a', 'a1'); b.write('error', 'b', 'b1'); a.flush(); b.flush()
  assert.equal(store.get('logs:v1:session:a').records.length, 1)
  assert.equal(store.get('logs:v1:session:b').records.length, 1)
  assert.equal(a.query().length, 2); assert.equal(b.query().length, 2)
  a.write('info', 'a', 'a1'); a.flush()
  assert.equal(b.query().find((r) => r.message === 'a1').count, 2)
})

test('clear generations invalidate pending stale rows before write query and flush', (t) => {
  const store = new MemoryStore()
  const { log: a } = setup(t, { store, sessionId: 'a' })
  const { log: b } = setup(t, { store, sessionId: 'b' })
  a.write('info', 'a', 'old pending'); b.clear()
  assert.equal(a.query().length, 0)
  a.flush(); assert.equal(b.query().length, 0)
  a.write('info', 'a', 'fresh'); a.flush()
  assert.deepEqual(b.query().map((r) => r.message), ['fresh'])
  b.clear(); a.write('info', 'a', 'after second clear'); a.flush()
  assert.deepEqual(b.query().map((r) => r.message), ['after second clear'])
})

test('error-only generation clears persisted and pending errors while retaining ordinary rows', (t) => {
  const store = new MemoryStore()
  const { log: a } = setup(t, { store, sessionId: 'a' })
  const { log: b } = setup(t, { store, sessionId: 'b' })
  a.write('info', 'a', 'keep'); a.write('error', 'a', 'old error'); a.write('warn', 'a', 'pending warning')
  b.clear({ errorsOnly: true }); a.flush()
  assert.deepEqual(a.query().map((r) => r.message).sort(), ['keep', 'pending warning'])
  assert.deepEqual(b.query().map((r) => r.message).sort(), ['keep', 'pending warning'])
  a.write('error', 'a', 'new error')
  assert.ok(b.query().some((r) => r.message === 'new error'))
})

test('storage silent and thrown failures retain memory and later flush recovers', (t) => {
  for (const mode of ['silent', 'throw']) {
    const store = new MemoryStore(); store.mode = mode
    const { log } = setup(t, { store, sessionId: mode })
    assert.doesNotThrow(() => log.write('error', 'probe', 'retained', { token: 'private' }))
    assert.equal(log.query().length, 1); assert.equal(log.status().persistence, 'unavailable')
    assert.doesNotThrow(() => log.clear({ errorsOnly: true })); assert.equal(log.query().length, 0)
    log.write('info', 'probe', 'after failure')
    store.mode = 'ok'; log.flush()
    assert.equal(log.status().persistence, 'ok')
    assert.equal(store.get(`logs:v1:session:${mode}`).records[0].message, 'after failure')
  }
})

test('TTL prunes memory and persisted rows and globally retains newest eight shards', (t) => {
  const store = new MemoryStore()
  const { log, advance } = setup(t, { store })
  log.write('info', 'scope', 'old'); log.flush(); advance(7 * 86400_000 + 1)
  assert.equal(log.query().length, 0)
  for (let i = 0; i < 10; i++) {
    const { log: other } = setup(t, { store, sessionId: `tab${i}`, clock: () => 1_801_000_000_000 + i })
    other.write('info', 'scope', `tab ${i}`); other.flush()
  }
  assert.equal(store.keys().filter((k) => k.startsWith('logs:v1:session:')).length, 8)
  assert.equal(store.get('logs:v1:session:tab0'), null)
  assert.ok(store.get('logs:v1:session:tab9'))
})

test('malformed persisted envelopes and rows never reach queries', (t) => {
  const { log, store } = setup(t)
  log.write('info', 'scope', 'valid'); log.flush()
  const good = store.get('logs:v1:session:one')
  store.values.set('logs:v1:session:bad', { ...good, sessionId: 'bad', records: [{ ...good.records[0], sessionId: 'bad', id: 'bad-id', count: -1 }, { ...good.records[0], sessionId: 'bad', id: 'bad-ts', ts: 'wrong' }, null, { value: 'junk' }] })
  store.values.set('logs:v1:session:unknown', { schemaVersion: 2, records: good.records })
  assert.equal(log.query().length, 1)
})

test('query filters exact scope level session since and case-insensitive sanitized text', (t) => {
  const { log, advance } = setup(t)
  log.write('info', 'alpha', 'first', { label: 'Needle' }, { event: 'arrival' }); advance(10)
  log.write('error', 'alpha', 'second', undefined, { stack: 'TraceMarker' }); advance(10)
  log.write('warn', 'beta', 'third')
  assert.deepEqual(log.query({ levels: ['error'], scope: 'alpha', sessionId: 'one', since: 1_800_000_000_005 }).map((r) => r.message), ['second'])
  assert.equal(log.query({ q: 'needle' })[0].message, 'first')
  assert.equal(log.query({ q: 'tracemarker' })[0].message, 'second')
  assert.equal(log.query({ q: 'ARRIVAL' })[0].message, 'first')
  assert.equal(log.query({ scope: 'ALPHA' }).length, 0)
  assert.equal(log.query({ limit: 1 }).length, 1); assert.equal(log.query({ limit: 0 }).length, 0)
})

test('export allows diagnostic versions and plugin metadata only and returns detached JSON', (t) => {
  const { log } = setup(t)
  log.write('error', 'scope', 'error', { password: 'private' })
  const environment = { baseVersion: '2.4.5', product: 'Hydrogen', plugins: [{ id: 'probe', version: '1', state: 'active', settings: 'secret-settings' }], settings: 'private', identity: 'secret-identity', snapshot: 'secret-snapshot' }
  const plain = log.export({ environment })
  assert.equal(plain.schemaVersion, 1); assert.equal(plain.environment, undefined)
  const diagnostic = log.export({ diagnostic: true, environment, filters: { levels: ['error'] } })
  assert.deepEqual(diagnostic.environment, { baseVersion: '2.4.5', product: 'Hydrogen', plugins: [{ id: 'probe', version: '1', state: 'active' }] })
  assert.doesNotThrow(() => JSON.stringify(diagnostic))
  diagnostic.records[0].message = 'mutation'; assert.equal(log.query()[0].message, 'error')
})

test('legacy migration preserves stable IDs kind source timestamps count and track as info', (t) => {
  const store = new MemoryStore()
  store.values.set('errorlog', [{ t: 1_799_999_999_999, id: 'plugin-a', kind: 'module-error', phase: 'setup', msg: 'Bearer legacy-secret', stack: 'password=legacy-password', where: '/path?token=url-secret', page: 'topic', n: 3 }, { t: 1_799_999_999_999, id: 'plugin-b', kind: 'track', msg: 'event', n: 1 }, null, { msg: 'missing timestamp' }, { t: NaN, msg: 'bad timestamp' }])
  const { log: a } = setup(t, { store, sessionId: 'a' })
  const first = a.query(); assert.equal(first.length, 2)
  const error = first.find((r) => r.kind === 'module-error')
  assert.equal(error.scope, 'plugin-a'); assert.equal(error.count, 3); assert.equal(error.ts, 1_799_999_999_999); assert.equal(error.firstTs, error.ts)
  assert.equal(first.find((r) => r.kind === 'track').level, 'info')
  assert.ok(!JSON.stringify(first).includes('legacy-secret'))
  assert.equal(store.get('errorlog'), null)
  const { log: b } = setup(t, { store, sessionId: 'b' })
  assert.deepEqual(b.query().map((r) => r.id), first.map((r) => r.id))
  assert.equal(store.keys().filter((k) => k.startsWith('logs:v1:session:')).length, 1)
})

test('failed migration retains in-memory import and raw legacy until confirmed sanitized recovery', (t) => {
  const store = new MemoryStore()
  store.values.set('errorlog', [{ t: 1_799_999_999_999, id: 'probe', kind: 'uncaught', msg: 'token=legacy-secret', n: 2 }])
  store.mode = 'silent'
  const { log } = setup(t, { store })
  assert.equal(log.query().length, 1); assert.equal(log.status().persistence, 'unavailable')
  assert.ok(store.get('errorlog'))
  const id = log.query()[0].id
  store.mode = 'ok'; log.flush()
  assert.equal(store.get('errorlog'), null)
  assert.equal(log.query()[0].id, id)
  assert.ok(!JSON.stringify([...store.values.values()]).includes('legacy-secret'))
})

test('subscriber recursion and throwing sinks cannot break logging', (t) => {
  let log; let notifications = 0
  ;({ log } = setup(t, { debug: true, onChange: (row) => { notifications++; log?.write('info', 'subscriber', 'nested'); throw new Error('subscriber') }, consoleSink: () => { throw new Error('console') } }))
  assert.doesNotThrow(() => log.write('error', 'scope', 'outer'))
  assert.equal(notifications, 1)
  assert.ok(log.query().length <= 2)
  assert.doesNotThrow(() => log.write('info', new Proxy({}, { get() { throw new Error('scope') } }), new Proxy({}, { getPrototypeOf() { throw new Error('message') } }), undefined, new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('meta') } })))
})

test('writes batch at 300ms errors flush immediately and dispose flushes cancels pending work', async (t) => {
  const { log, store } = setup(t)
  log.write('info', 'scope', 'batched')
  assert.equal(store.get('logs:v1:session:one'), null)
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(store.get('logs:v1:session:one').records[0].message, 'batched')
  log.write('error', 'scope', 'immediate')
  assert.ok(store.get('logs:v1:session:one').records.some((r) => r.message === 'immediate'))
  log.write('info', 'scope', 'shutdown'); log.dispose()
  assert.ok(store.get('logs:v1:session:one').records.some((r) => r.message === 'shutdown'))
  const writes = store.writes
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(store.writes, writes)
  assert.equal(log.write('info', 'scope', 'late'), null)
})

test('queries never rewrite peer snapshots over an append interleaved after read', (t) => {
  const store = new MemoryStore()
  const { log: peer } = setup(t, { store, sessionId: 'peer' })
  peer.write('info', 'peer', 'before'); peer.flush()
  const { log: reader } = setup(t, { store, sessionId: 'reader' })
  const old = store.get('logs:v1:session:peer')
  old.records[0].data = { token: 'raw-persisted-secret' }
  store.values.set('logs:v1:session:peer', old)
  const get = store.get.bind(store)
  let interleaved = false
  store.get = (key, fallback) => {
    const snapshot = get(key, fallback)
    if (key === 'logs:v1:session:peer' && !interleaved) {
      interleaved = true
      peer.write('info', 'peer', 'after'); peer.flush()
    }
    return snapshot
  }
  assert.ok(!JSON.stringify(reader.query()).includes('raw-persisted-secret'))
  assert.ok(get('logs:v1:session:peer').records.some((r) => r.message === 'after'))
})

test('unsafe persisted session IDs are rejected before any sink', (t) => {
  const { log, store } = setup(t)
  log.write('info', 'seed', 'seed'); log.flush()
  const envelope = store.get('logs:v1:session:one')
  const sessionId = 'Bearer persisted-session-secret'
  store.values.set(`logs:v1:session:${sessionId}`, { ...envelope, sessionId, records: [{ ...envelope.records[0], id: 'unsafe', sessionId }] })
  assert.ok(!JSON.stringify(log.query()).includes('persisted-session-secret'))
})

test('equivalent data property order coalesces and keeps the first location', (t) => {
  const { log } = setup(t)
  log.write('error', 'scope', 'same', { a: 1, b: 2 }, { where: '/first.js', stack: 'first stack' })
  log.write('error', 'scope', 'same', { b: 2, a: 1 }, { where: '/second.js', stack: 'second stack' })
  assert.equal(log.query().length, 1)
  assert.equal(log.query()[0].count, 2)
  assert.equal(log.query()[0].where, '/first.js')
})

test('escaped JSON credentials query-only URLs and common API key text are scrubbed', () => {
  const value = 'request {\\"password\\":\\"escaped-password-secret\\", \\"token\\":\\"escaped-token-secret\\"} ?q=query-only-secret #fragment-only-secret Authorization: Negotiate auth-secret AIzaSyabcdefghijklmnopqrstuvwxyz1234567 xoxb-123456789-abcdefghi'
  const clean = JSON.stringify(sanitizeLogValue(value))
  for (const secret of ['escaped-password-secret', 'escaped-token-secret', 'query-only-secret', 'fragment-only-secret', 'auth-secret', 'AIzaSyabcdefghijklmnopqrstuvwxyz1234567', 'xoxb-123456789-abcdefghi']) assert.ok(!clean.includes(secret), secret)
})

test('storage read-back never invokes hostile toJSON or getters', (t) => {
  let calls = 0
  const store = new MemoryStore()
  const get = store.get.bind(store)
  store.get = (key, fallback) => {
    const value = get(key, fallback)
    if (key.startsWith('logs:v1:session:') && value) {
      value.toJSON = () => { calls++; throw new Error('unsafe serialization') }
      Object.defineProperty(value, 'getter', { enumerable: true, get() { calls++; throw new Error('unsafe getter') } })
    }
    return value
  }
  const { log } = setup(t, { store })
  assert.doesNotThrow(() => log.write('error', 'scope', 'safe'))
  assert.doesNotThrow(() => log.flush())
  assert.equal(calls, 0)
  assert.equal(log.query()[0].message, 'safe')
})

test('hostile stored arrays and export options cannot throw or run getters', (t) => {
  const store = new MemoryStore()
  const revoked = Proxy.revocable([], {}); revoked.revoke()
  store.values.set('logs:v1:session:bad', { schemaVersion: 1, sessionId: 'bad', clearGeneration: '', errorsClearGeneration: '', updatedAt: 1_800_000_000_000, records: revoked.proxy })
  // Bypass structuredClone: the adapter simulates an unsupported stored value.
  const get = store.get.bind(store)
  store.get = (key, fallback) => key === 'logs:v1:session:bad' ? store.values.get(key) : get(key, fallback)
  let log
  assert.doesNotThrow(() => { ({ log } = setup(t, { store })) })
  assert.doesNotThrow(() => log.export({ diagnostic: true, environment: { plugins: revoked.proxy } }))
  let getters = 0
  const levels = ['error']
  Object.defineProperty(levels, '0', { get() { getters++; return 'error' } })
  assert.doesNotThrow(() => log.query({ levels }))
  assert.equal(getters, 0)
})

test('visibility and pagehide flush and disposal removes listeners from original targets', (t) => {
  const oldDocument = globalThis.document
  const oldAdd = globalThis.addEventListener; const oldRemove = globalThis.removeEventListener
  const document = new EventTarget(); document.visibilityState = 'visible'
  const page = new EventTarget()
  globalThis.document = document
  globalThis.addEventListener = page.addEventListener.bind(page)
  globalThis.removeEventListener = page.removeEventListener.bind(page)
  t.after(() => { globalThis.document = oldDocument; globalThis.addEventListener = oldAdd; globalThis.removeEventListener = oldRemove })
  const { log, store } = setup(t)
  log.write('info', 'scope', 'pagehide'); page.dispatchEvent(new Event('pagehide'))
  assert.ok(store.get('logs:v1:session:one').records.some((r) => r.message === 'pagehide'))
  log.write('info', 'scope', 'hidden'); document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange'))
  assert.ok(store.get('logs:v1:session:one').records.some((r) => r.message === 'hidden'))
  let removed = 0
  const remove = document.removeEventListener.bind(document)
  document.removeEventListener = (...args) => { removed++; remove(...args) }
  globalThis.document = new EventTarget()
  log.dispose()
  assert.equal(removed, 1)
})

test('query applies the thousand-record ceiling across bounded persisted shards', (t) => {
  const { log, store } = setup(t)
  log.write('info', 'scope', 'seed'); log.flush()
  const envelope = store.get('logs:v1:session:one')
  for (let i = 0; i < 8; i++) {
    const sessionId = `tab${i}`
    const records = Array.from({ length: 200 }, (_, j) => ({ ...envelope.records[0], sessionId, id: `${sessionId}:${j}`, ts: envelope.records[0].ts + i + j, message: `row ${i} ${j}` }))
    store.values.set(`logs:v1:session:${sessionId}`, { ...envelope, sessionId, records, updatedAt: envelope.updatedAt + i + 199 })
  }
  assert.equal(log.query({ limit: 5000 }).length, 1000)
})

test('storage outages after a known generation preserve newer memory records', (t) => {
  const { log, store } = setup(t)
  log.clear()
  log.write('info', 'scope', 'new after clear')
  store.mode = 'throw'
  assert.equal(log.query().length, 1)
  assert.ok(log.write('info', 'scope', 'during outage'))
  assert.equal(log.query().length, 2)
  store.mode = 'ok'; log.flush()
  assert.equal(log.status().persistence, 'ok')
  assert.equal(store.get('logs:v1:session:one').records.length, 2)
})

test('embedded nested JSON content and quoted credential tails do not leak', () => {
  const input = 'request {"body": { "text": "nested-body-secret", "nested": { "value": "deep-body-secret" } }, "ok": 1} password="first\\"quoted-tail-secret"'
  const text = JSON.stringify(sanitizeLogValue(input))
  for (const secret of ['nested-body-secret', 'deep-body-secret', 'quoted-tail-secret']) assert.ok(!text.includes(secret), secret)
})

test('coalesced maximum-size records remain within UTF8 byte budgets as count grows', (t) => {
  const { log } = setup(t)
  let id
  for (let i = 0; i < 15; i++) {
    const row = log.write('error', 'scope', '\u6c49'.repeat(1600), { safe: '\u6c49'.repeat(1600) }, { stack: '\u6c49'.repeat(2400) })
    id ??= row.id
    assert.equal(row.id, id)
    assert.ok(bytes(row) <= 8192)
  }
  assert.equal(log.query()[0].count, 15)
})

test('a read failure during flush leaves storage unavailable even if record writes succeed', (t) => {
  const { log, store } = setup(t)
  log.write('info', 'scope', 'retained')
  const get = store.get.bind(store)
  store.get = (key, fallback) => { if (key === 'logs:v1:clear') throw new Error('clear read failed'); return get(key, fallback) }
  log.flush()
  assert.equal(log.status().persistence, 'unavailable')
  store.get = get; log.flush()
  assert.equal(log.status().persistence, 'ok')
})

test('duplicate notification keeps its captured count even when a subscriber logs again', (t) => {
  let log; let callbackCount
  ;({ log } = setup(t, { onChange: (row) => { if (row?.scope === 'scope') { callbackCount = row.count; log?.write('error', 'scope', 'same') } } }))
  const result = log.write('error', 'scope', 'same')
  assert.equal(callbackCount, 1)
  assert.equal(result.count, 1)
  assert.equal(log.query()[0].count, 2)
})

test('all-history clear completes sanitized legacy deletion after a failed migration', (t) => {
  const store = new MemoryStore()
  store.values.set('errorlog', [{ t: 1_799_999_999_999, id: 'probe', kind: 'uncaught', msg: 'token=legacy-clear-secret', n: 2 }])
  store.mode = 'silent'
  const { log } = setup(t, { store })
  log.clear(); store.mode = 'ok'; log.flush()
  assert.equal(log.query().length, 0)
  assert.equal(store.get('errorlog'), null)
})

test('review: embedded escaped JSON and complete AWS authorization are redacted at every sink', (t) => {
  const callbacks = []; const consoleRows = []
  const { log, store } = setup(t, { debug: true, onChange: (row) => callbacks.push(row), consoleSink: (row) => consoleRows.push(row) })
  const inputs = [
    ['request {"\\u0074oken":"unicode-field-secret"}', ['unicode-field-secret']],
    ['request {"pa\\u0073sword":"unicode-pw-secret"}', ['unicode-pw-secret']],
    ['Authorization: AWS4-HMAC-SHA256 Credential=access-secret/foo, SignedHeaders=x, Signature=signature-secret', ['access-secret', 'signature-secret']],
  ]
  for (const [input, secrets] of inputs) {
    for (const secret of secrets) assert.ok(!JSON.stringify(sanitizeLogValue(input)).includes(secret), `sanitizer: ${secret}`)
    const returned = log.write('error', 'review-privacy', input, { detail: input }, { stack: input })
    for (const [sink, values] of [['return', returned], ['memory', log.query()], ['storage', [...store.values.values()]], ['callback', callbacks], ['console', consoleRows], ['export', log.export()]]) {
      for (const secret of secrets) assert.ok(!JSON.stringify(values).includes(secret), `${sink}: ${secret}`)
    }
  }
})

test('final fix: bare parameterized authorization is completely redacted at every sink', (t) => {
  const callbacks = []; const consoleRows = []
  const { log, store } = setup(t, { debug: true, onChange: (row) => callbacks.push(row), consoleSink: (row) => consoleRows.push(row) })
  const digest = 'Digest username="digest-user-secret", realm="private", nonce="nonce-secret", uri="/path", response="digest-response-secret", qop=auth'
  const inputs = [digest, `prefix ${digest}\nordinary line`, digest.replaceAll('"', '\\"'), `Negotiate username="negotiate-user-secret", response="negotiate-response-secret"`, `Basic username="basic-user-secret", response="basic-response-secret"`, `Bearer username="bearer-user-secret", response="bearer-response-secret"`]
  for (const input of inputs) {
    assert.doesNotMatch(JSON.stringify(sanitizeLogValue(input)), /(?:digest|negotiate|basic|bearer)-(?:user|response)-secret|nonce-secret/)
    const returned = log.write('error', 'final-authorization', input, { detail: input }, { stack: input })
    for (const [sink, values] of [['return', returned], ['memory', log.query()], ['storage', [...store.values.values()]], ['callback', callbacks], ['console', consoleRows], ['export', log.export()]]) {
      assert.doesNotMatch(JSON.stringify(values), /(?:digest|negotiate|basic|bearer)-(?:user|response)-secret|nonce-secret/, sink)
    }
    assert.ok(bytes(returned) <= 8192)
  }
})

test('review: a transient peer shard read failure cannot delete persisted history', (t) => {
  const store = new MemoryStore()
  const { log: peer } = setup(t, { store, sessionId: 'peer' })
  peer.write('info', 'peer', 'stored history'); peer.flush()
  const { log: reader } = setup(t, { store, sessionId: 'reader' })
  const get = store.get.bind(store); let once = false
  store.get = (key, fallback) => {
    if (key === 'logs:v1:session:peer' && !once) { once = true; throw new Error('one transient shard read failure') }
    return get(key, fallback)
  }
  reader.query()
  assert.equal(reader.status().persistence, 'unavailable')
  assert.equal(get('logs:v1:session:peer').records[0].message, 'stored history')
  assert.equal(reader.query()[0].message, 'stored history')
})

test('review: error-clear pruning revalidates a snapshot before deleting a peer append', (t) => {
  const store = new MemoryStore()
  const { log: peer } = setup(t, { store, sessionId: 'peer' })
  const { log: reader } = setup(t, { store, sessionId: 'reader' })
  peer.write('error', 'peer', 'old error')
  const del = store.del.bind(store)
  store.del = (key) => { if (key !== 'logs:v1:session:peer') del(key) }
  reader.clear({ errorsOnly: true }); store.del = del
  const get = store.get.bind(store); let once = false
  store.get = (key, fallback) => {
    const snapshot = get(key, fallback)
    if (key === 'logs:v1:session:peer' && !once) {
      once = true
      peer.write('info', 'peer', 'new append'); peer.flush()
      assert.equal(get(key).records[0].message, 'new append')
    }
    return snapshot
  }
  reader.query()
  assert.equal(get('logs:v1:session:peer').records[0].message, 'new append')
})

test('review: malformed and evicted pruning snapshots cannot delete newer peer values', (t) => {
  const { log, store } = setup(t)
  log.write('info', 'scope', 'seed'); log.flush()
  const envelope = store.get('logs:v1:session:one')
  const get = store.get.bind(store)
  const repaired = { ...envelope, sessionId: 'broken', records: [{ ...envelope.records[0], id: 'repaired', sessionId: 'broken', message: 'repaired append' }] }
  store.values.set('logs:v1:session:broken', { schemaVersion: 2 })
  let repairedOnce = false
  store.get = (key, fallback) => {
    const snapshot = get(key, fallback)
    if (key === 'logs:v1:session:broken' && !repairedOnce) { repairedOnce = true; store.values.set(key, repaired) }
    return snapshot
  }
  log.query()
  assert.equal(get('logs:v1:session:broken').records[0].message, 'repaired append')
  store.get = get; store.values.delete('logs:v1:session:broken')
  for (let i = 0; i < 8; i++) {
    const sessionId = `tab${i}`
    store.values.set(`logs:v1:session:${sessionId}`, { ...envelope, sessionId, updatedAt: envelope.updatedAt + i + 1, records: [{ ...envelope.records[0], id: sessionId, sessionId, ts: envelope.updatedAt + i + 1 }] })
  }
  let updatedOnce = false
  store.get = (key, fallback) => {
    const snapshot = get(key, fallback)
    if (key === 'logs:v1:session:one' && !updatedOnce) {
      updatedOnce = true
      store.values.set(key, { ...envelope, updatedAt: envelope.updatedAt + 100, records: [{ ...envelope.records[0], ts: envelope.updatedAt + 100, message: 'newest append' }] })
    }
    return snapshot
  }
  log.query()
  assert.equal(get('logs:v1:session:one').records[0].message, 'newest append')
})

test('review: failed pruning revalidation skips deletion and marks storage unavailable', (t) => {
  const { log, store } = setup(t)
  store.values.set('logs:v1:session:broken', { schemaVersion: 2 })
  const get = store.get.bind(store); let reads = 0
  store.get = (key, fallback) => {
    if (key === 'logs:v1:session:broken' && ++reads === 2) throw new Error('revalidation unavailable')
    return get(key, fallback)
  }
  log.query()
  assert.ok(store.values.has('logs:v1:session:broken'))
  assert.equal(log.status().persistence, 'unavailable')
})

test('review: hostile array length descriptors never execute coercion in any boundary', (t) => {
  const { log, store } = setup(t)
  let calls = 0
  const length = { [Symbol.toPrimitive]() { calls++; throw new Error('length conversion') } }
  const bad = new Proxy([], {
    getOwnPropertyDescriptor(target, key) {
      return key === 'length' ? { value: length, writable: true, configurable: false, enumerable: false } : Reflect.getOwnPropertyDescriptor(target, key)
    },
  })
  assert.doesNotThrow(() => sanitizeLogValue(bad))
  assert.doesNotThrow(() => log.export({ diagnostic: true, environment: { plugins: bad } }))
  assert.doesNotThrow(() => log.query({ levels: bad }))
  const keys = store.keys.bind(store); store.keys = () => bad
  assert.doesNotThrow(() => log.query())
  store.keys = keys
  const get = store.get.bind(store)
  store.get = (key, fallback) => key === 'errorlog' ? bad : get(key, fallback)
  const { log: startup } = setup(t, { store, sessionId: 'startup' })
  assert.doesNotThrow(() => startup.flush())
  store.get = get
  log.write('info', 'scope', 'seed'); log.flush()
  const envelope = get('logs:v1:session:one')
  store.values.set('logs:v1:session:bad', { ...envelope, sessionId: 'bad' })
  store.get = (key, fallback) => key === 'logs:v1:session:bad' ? { ...envelope, sessionId: 'bad', records: bad } : get(key, fallback)
  assert.doesNotThrow(() => log.query())
  assert.equal(calls, 0)
})

test('review: exact eight-KiB duplicate counts remain bounded at every sink', (t) => {
  const callbacks = []; const consoleRows = []
  const { log, store } = setup(t, { debug: true, onChange: (row) => { if (row) callbacks.push(row) }, consoleSink: (row) => consoleRows.push(row) })
  const data = { a: 'x'.repeat(1600), b: 'x'.repeat(1600), c: 'x'.repeat(1600) }
  const meta = { stack: '', where: 'x'.repeat(1600) }
  const base = log.write('error', 'size', 'x'.repeat(1600), data, meta)
  const stackSize = 8192 - bytes(base)
  log.clear(); meta.stack = 'x'.repeat(stackSize)
  const first = log.write('error', 'size', 'x'.repeat(1600), data, meta)
  assert.equal(bytes(first), 8192, 'fixture must fill the exact record boundary')
  for (let i = 0; i < 20; i++) {
    const last = log.write('error', 'size', 'x'.repeat(1600), data, meta)
    assert.equal(last.id, first.id)
    for (const row of [last, ...log.query(), ...store.get('logs:v1:session:one').records, ...log.export().records, ...callbacks, ...consoleRows]) assert.ok(bytes(row) <= 8192)
  }
  assert.equal(log.query()[0].count, 21)
})

test('sanitizer imports without TextEncoder and counts serialized UTF8 exactly', () => {
  const source = String.raw`
    import assert from 'node:assert/strict'
    delete globalThis.TextEncoder
    assert.equal(typeof TextEncoder, 'undefined')
    const { serializedBytes, sanitizeLogValue } = await import(process.argv[1])
    const { Logger } = await import(process.argv[2])
    const cases = [['abc', 5], ['\u4e2d\u6587', 8], ['\ud83d\ude00', 6], ['\ud800', 8], ['\udc00', 8]]
    for (const [value, expected] of cases) {
      assert.equal(serializedBytes(value), expected)
      assert.equal(serializedBytes(value), Buffer.byteLength(JSON.stringify(value), 'utf8'))
    }
    const mixed = { ascii: 'abc', cjk: '\u4e2d\u6587', astral: '\ud83d\ude00', unpaired: '\ud800', escaped: '"\\\n' }
    assert.equal(serializedBytes(mixed), Buffer.byteLength(JSON.stringify(mixed), 'utf8'))
    const clean = sanitizeLogValue({ safe: '\u4e2d'.repeat(3000), token: 'private' })
    assert.ok(Buffer.byteLength(JSON.stringify(clean), 'utf8') <= 4096)
    const values = new Map()
    const store = {
      get: (key, fallback = null) => values.has(key) ? structuredClone(values.get(key)) : fallback,
      set: (key, value) => values.set(key, structuredClone(value)),
      del: (key) => values.delete(key),
      keys: () => [...values.keys()],
    }
    const log = new Logger({ store, sessionId: 'no-encoder', clock: () => 1_800_000_000_000 })
    try {
      const row = log.write('error', 'probe', '\u4e2d'.repeat(1600), { safe: '\ud83d\ude00'.repeat(1600), token: 'private' }, { stack: '\u4e2d'.repeat(2400) })
      assert.ok(row)
      assert.ok(Buffer.byteLength(JSON.stringify(row), 'utf8') <= 8192)
      assert.equal(log.query()[0].data.token, '[redacted]')
      assert.ok(values.get('logs:v1:session:no-encoder'))
    } finally { log.dispose() }
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source, new URL('../src/logging/sanitize.js', import.meta.url).href, new URL('../src/logging/logger.js', import.meta.url).href], { encoding: 'utf8', timeout: 10000 })
  assert.equal(result.status, 0, result.stderr || String(result.error || 'subprocess failed'))
})

test('review: persisted timestamps beyond the JavaScript Date range are rejected including legacy entries', (t) => {
  const { log, store } = setup(t)
  log.write('info', 'scope', 'valid seed'); log.flush()
  const good = store.get('logs:v1:session:one')
  const invalid = [Number.MAX_VALUE, 8_640_000_000_000_001]
  for (const [index, timestamp] of invalid.entries()) {
    for (const field of ['ts', 'firstTs', 'updatedAt']) {
      const sessionId = `${field}-${index}`
      const record = { ...good.records[0], id: sessionId, sessionId, ts: timestamp, firstTs: timestamp, message: 'invalid time' }
      const envelope = { ...good, sessionId, updatedAt: timestamp, records: [record] }
      if (field === 'ts') { record.firstTs = good.records[0].ts; envelope.updatedAt = good.updatedAt }
      if (field === 'firstTs') { record.ts = 8_640_000_000_000_000; envelope.updatedAt = good.updatedAt }
      if (field === 'updatedAt') { record.ts = good.records[0].ts; record.firstTs = good.records[0].firstTs }
      store.values.set(`logs:v1:session:${sessionId}`, envelope)
      assert.deepEqual(log.query().map((row) => row.message), ['valid seed'], `reject invalid ${field}`)
    }
  }
  store.values.set('errorlog', invalid.map((timestamp) => ({ t: timestamp, id: 'legacy-time', kind: 'uncaught', msg: 'invalid legacy time', n: 1 })))
  const { log: migrated } = setup(t, { store, sessionId: 'migrator' })
  assert.deepEqual(migrated.query().map((row) => row.message), ['valid seed'])
})

test('review: invalid runtime clocks use a Date-valid fallback and the exact Date boundary remains valid', (t) => {
  const { log, setNow } = setup(t)
  const before = Date.now()
  setNow(Number.MAX_VALUE)
  const row = log.write('info', 'clock', 'invalid clock')
  assert.ok(row.ts >= before && row.ts <= Date.now(), 'invalid injected clock falls back to the current wall clock')
  assert.doesNotThrow(() => new Date(log.export().exportedAt).toISOString())
  setNow(8_640_000_000_000_000)
  const boundary = log.write('error', 'clock', 'valid boundary')
  assert.equal(boundary.ts, 8_640_000_000_000_000)
  assert.equal(log.query()[0].ts, 8_640_000_000_000_000)
  assert.equal(new Date(boundary.ts).toISOString(), '+275760-09-13T00:00:00.000Z')
})

test('review: delayed flush health transitions notify once without record storms or query notifications', async (t) => {
  const store = new MemoryStore()
  const set = store.set.bind(store)
  let failing = true
  store.set = (key, value) => { if (failing) throw new Error('disk full'); return set(key, value) }
  const notices = []
  let log
  ;({ log } = setup(t, { store, onChange: (row) => { notices.push(row ? row.message : log.status().persistence); if (!row) { log.flush(); log.query() } } }))
  log.write('info', 'health', 'delayed write')
  assert.deepEqual(notices, ['delayed write'])
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(log.status().persistence, 'unavailable')
  assert.deepEqual(notices, ['delayed write', 'unavailable'])
  for (let i = 0; i < 3; i++) { log.flush(); log.query() }
  assert.deepEqual(notices, ['delayed write', 'unavailable'], 'unchanged failed flushes and queries stay silent')
  failing = false
  log.flush()
  assert.equal(log.status().persistence, 'ok')
  assert.deepEqual(notices, ['delayed write', 'unavailable', 'ok'])
  log.flush(); log.query()
  assert.deepEqual(notices, ['delayed write', 'unavailable', 'ok'])
  assert.equal(store.get('logs:v1:session:one').records[0].message, 'delayed write')
  failing = true
  log.write('info', 'health', 'pending dispose')
  const count = notices.length
  log.dispose()
  assert.equal(log.status().persistence, 'unavailable')
  assert.equal(notices.length, count, 'dispose flush does not publish health transitions or reopen work')
  assert.equal(log.write('info', 'health', 'after dispose'), null)
})

test('review: errors accepted in a health callback persist after recovery without an external flush', async (t) => {
  const store = new MemoryStore()
  const set = store.set.bind(store)
  let failing = false; let attempts = 0
  store.set = (key, value) => { attempts++; if (failing) throw new Error('disk full'); return set(key, value) }
  const notices = []; const accepted = []
  let log
  ;({ log } = setup(t, { store, onChange: (row) => {
    notices.push(row ? row.message : log.status().persistence)
    if (!row && log.status().persistence === 'unavailable') {
      failing = false
      accepted.push(log.write('error', 'subscriber', 'error from health callback'))
      accepted.push(log.write('error', 'subscriber', 'error from health callback'))
      log.flush(); log.query()
    }
  } }))
  log.write('info', 'probe', 'persisted seed'); log.flush()
  notices.length = 0
  failing = true
  log.write('info', 'probe', 'initial delayed failure')
  await new Promise((resolve) => setTimeout(resolve, 650))
  assert.equal(accepted.length, 2)
  assert.equal(accepted[0].id, accepted[1].id)
  assert.equal(accepted[1].count, 2)
  assert.deepEqual(store.get('logs:v1:session:one').records.map((row) => row.message).sort(), ['error from health callback', 'initial delayed failure', 'persisted seed'])
  assert.equal(store.get('logs:v1:session:one').records.find((row) => row.level === 'error').count, 2)
  assert.deepEqual(notices, ['initial delayed failure', 'unavailable', 'ok'], 'nested record writes do not recursively notify')
  assert.equal(attempts, 3, 'two callback error writes coalesce into one follow-up persistence attempt')
  assert.equal(log._timer, null)
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(attempts, 3, 'settled health does not create a flush loop')
  assert.deepEqual(notices, ['initial delayed failure', 'unavailable', 'ok'])
})

test('review: dispose cancels the pending health callback error flush without later work', async (t) => {
  const store = new MemoryStore()
  const set = store.set.bind(store)
  let failing = true; let attempts = 0
  store.set = (key, value) => { attempts++; if (failing) throw new Error('disk full'); return set(key, value) }
  const notices = []
  let log
  ;({ log } = setup(t, { store, onChange: (row) => {
    notices.push(row ? row.message : log.status().persistence)
    if (!row && log.status().persistence === 'unavailable') {
      failing = false
      assert.ok(log.write('error', 'subscriber', 'pending callback error'))
    }
  } }))
  log.write('info', 'probe', 'ordinary row'); log.flush()
  assert.notEqual(log._timer, null, 'the callback error owns a deferred persistence attempt')
  log.dispose()
  assert.equal(log._timer, null)
  assert.deepEqual(store.get('logs:v1:session:one').records.map((row) => row.message).sort(), ['ordinary row', 'pending callback error'])
  const count = attempts
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(attempts, count, 'disposed timers cannot attempt another storage write')
  assert.deepEqual(notices, ['ordinary row', 'unavailable'], 'disposal suppresses recovered health publication')
  assert.equal(log.write('error', 'subscriber', 'after dispose'), null)
  assert.equal(log._timer, null)
})

test('review: a still-failing health callback error gets one deferred attempt and no retry loop', async (t) => {
  const store = new MemoryStore()
  let attempts = 0
  store.set = () => { attempts++; throw new Error('disk full') }
  const notices = []
  let log
  ;({ log } = setup(t, { store, onChange: (row) => {
    notices.push(row ? row.message : log.status().persistence)
    if (!row && log.status().persistence === 'unavailable') log.write('error', 'subscriber', 'retained callback error')
  } }))
  log.write('info', 'probe', 'ordinary row'); log.flush()
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(attempts, 2, 'the callback write gets exactly one follow-up attempt')
  assert.deepEqual(log.query().map((row) => row.message).sort(), ['ordinary row', 'retained callback error'])
  assert.equal(log.status().persistence, 'unavailable')
  assert.deepEqual(notices, ['ordinary row', 'unavailable'])
  assert.equal(log._timer, null)
  await new Promise((resolve) => setTimeout(resolve, 340))
  assert.equal(attempts, 2, 'an unchanged failed dirty batch does not schedule another attempt')
  assert.deepEqual(notices, ['ordinary row', 'unavailable'])
})
