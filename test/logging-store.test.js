import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { Logger } from '../src/logging/logger.js'

let backendCase = 0
const prefix = 'lsb_base:__core:'

async function backend(t, kind, seed = {}) {
  const names = ['localStorage', 'GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_listValues', 'GM_addValueChangeListener']
  const saved = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  const logs = []
  t.after(() => {
    for (const log of logs) log.dispose()
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  })
  let writes = 'ok'; let deletes = 'ok'
  const listeners = new Map()
  const values = new Map(Object.entries(seed).map(([key, value]) => [prefix + key, structuredClone(value)]))
  let readDurable; let durableKeys
  if (kind === 'gm') {
    globalThis.GM_getValue = (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback
    globalThis.GM_setValue = (key, value) => {
      if (writes === 'throw') throw new Error('write unavailable')
      if (writes !== 'silent') values.set(key, structuredClone(value))
    }
    globalThis.GM_deleteValue = (key) => {
      if (deletes === 'throw') throw new Error('delete unavailable')
      if (deletes !== 'silent') values.delete(key)
    }
    globalThis.GM_listValues = () => [...values.keys()]
    globalThis.GM_addValueChangeListener = (key, fn) => {
      const id = listeners.size
      listeners.set(id, { key, fn })
      return id
    }
    readDurable = (key) => values.get(prefix + key)
    durableKeys = () => [...values.keys()]
  } else {
    for (const name of names.slice(1)) delete globalThis[name]
    const dom = new JSDOM('', { url: 'https://linux.sb' })
    t.after(() => dom.window.close())
    const storage = dom.window.localStorage
    globalThis.localStorage = storage
    for (const [key, value] of values) storage.setItem(key, JSON.stringify(value))
    const nativeSet = storage.setItem.bind(storage)
    const nativeDelete = storage.removeItem.bind(storage)
    Object.defineProperty(Object.getPrototypeOf(storage), 'setItem', { configurable: true, value(key, value) {
      if (writes === 'throw') throw new Error('write unavailable')
      if (writes !== 'silent') nativeSet(key, value)
    } })
    Object.defineProperty(Object.getPrototypeOf(storage), 'removeItem', { configurable: true, value(key) {
      if (deletes === 'throw') throw new Error('delete unavailable')
      if (deletes !== 'silent') nativeDelete(key)
    } })
    readDurable = (key) => {
      const raw = storage.getItem(prefix + key)
      return raw === null ? undefined : JSON.parse(raw)
    }
    durableKeys = () => Object.keys(storage)
  }
  const { coreStore } = await import(`../src/store.js?logging-backend=${++backendCase}`)
  return { store: coreStore, readDurable, durableKeys, listeners, logs,
    writeMode(mode) { writes = mode }, deleteMode(mode) { deletes = mode } }
}

function logger(t, storage, options = {}) {
  const log = new Logger({ store: storage.store, sessionId: 'real-store', ...options })
  storage.logs.push(log)
  return log
}

test('final fix: real GM silent writes with working listeners retain dirty records and recover', async (t) => {
  const storage = await backend(t, 'gm')
  storage.writeMode('silent')
  const notices = []
  let log
  log = logger(t, storage, { onChange(row) { if (!row) { notices.push(log.status().persistence); log.query(); log.flush() } } })
  const row = log.write('error', 'probe', 'accepted but not persisted')
  assert.ok(row)
  assert.equal(storage.readDurable('logs:v1:session:real-store'), undefined)
  assert.equal(log.status().persistence, 'unavailable')
  assert.equal(log._dirty, true)
  assert.equal(log.query()[0].id, row.id)
  storage.writeMode('ok')
  log.flush()
  assert.equal(storage.readDurable('logs:v1:session:real-store').records[0].id, row.id)
  assert.equal(log.status().persistence, 'ok')
  assert.equal(log._dirty, false)
  assert.deepEqual(notices, ['unavailable', 'ok'])
})

test('final fix: real GM failed migration preserves raw history until durable sanitized recovery', async (t) => {
  const storage = await backend(t, 'gm', { errorlog: [{ t: Date.now(), id: 'old-owner', kind: 'module-error', msg: 'password="raw-legacy-secret"', n: 2 }] })
  storage.writeMode('silent')
  const log = logger(t, storage)
  assert.ok(storage.readDurable('errorlog'), 'raw history must survive a cached-only write')
  assert.equal(storage.readDurable('logs:v1:session:legacy'), undefined)
  assert.equal(log.status().persistence, 'unavailable')
  assert.equal(log._legacyPending, true)
  const row = log.query()[0]
  assert.doesNotMatch(JSON.stringify(row), /raw-legacy-secret/)
  storage.writeMode('ok')
  log.flush()
  assert.equal(storage.readDurable('errorlog'), undefined)
  assert.equal(storage.readDurable('logs:v1:session:legacy').records[0].id, row.id)
  assert.equal(log._legacyPending, false)
  assert.equal(log.status().persistence, 'ok')
})

for (const errorsOnly of [false, true]) {
  test(`final fix: real GM failed ${errorsOnly ? 'error-only' : 'full'} clear preserves durable peer history until recovery`, async (t) => {
    const storage = await backend(t, 'gm')
    const writer = logger(t, storage, { sessionId: 'writer' })
    writer.write('info', 'probe', 'ordinary history')
    writer.write('error', 'probe', 'error history')
    const clearer = logger(t, storage, { sessionId: 'clearer' })
    storage.writeMode('silent')
    clearer.clear({ errorsOnly })
    assert.equal(clearer.status().persistence, 'unavailable')
    assert.equal(storage.readDurable(errorsOnly ? 'logs:v1:errors-clear' : 'logs:v1:clear'), undefined)
    const persisted = storage.readDurable('logs:v1:session:writer')
    assert.ok(persisted, 'an unpersisted clear must not delete healthy durable history')
    assert.deepEqual(persisted.records.map((row) => row.message).sort(), ['error history', 'ordinary history'])
    assert.deepEqual(writer.query().map((row) => row.message).sort(), ['error history', 'ordinary history'], 'peer must not consume an unpersisted cached clear token')
    writer.flush()
    assert.equal(writer.status().persistence, 'ok')
    storage.writeMode('ok')
    clearer.flush()
    assert.equal(clearer.status().persistence, 'ok')
    assert.deepEqual(writer.query().map((row) => row.message), errorsOnly ? ['ordinary history'] : [])
  })
}

for (const kind of ['gm', 'localStorage']) {
  for (const errorsOnly of [false, true]) {
    test(`final fix: real ${kind} healthy ${errorsOnly ? 'error-only' : 'full'} clear confirms absence`, async (t) => {
      const storage = await backend(t, kind)
      const log = logger(t, storage)
      assert.equal(storage.store.get('missing', undefined), null, 'public missing default stays null')
      log.write('error', 'probe', 'remove this error')
      log.clear({ errorsOnly })
      assert.equal(storage.readDurable('logs:v1:session:real-store'), undefined)
      assert.equal(log.status().persistence, 'ok')
      assert.equal(log._dirty, false)
      assert.deepEqual(log.query(), [])
      log.write('info', 'probe', 'keep ordinary')
      log.write('error', 'probe', 'remove next error')
      log.clear({ errorsOnly: true })
      assert.deepEqual(log.query().map((row) => row.message), ['keep ordinary'])
      assert.equal(log.status().persistence, 'ok')
    })
  }
  test(`final fix: real ${kind} healthy legacy deletion completes migration`, async (t) => {
    const storage = await backend(t, kind, { errorlog: [{ t: Date.now(), id: 'old-owner', kind: 'module-error', msg: 'old failure', n: 1 }] })
    const log = logger(t, storage)
    assert.equal(storage.readDurable('errorlog'), undefined)
    assert.equal(log._legacyPending, false)
    assert.equal(log.status().persistence, 'ok')
    assert.equal(storage.readDurable('logs:v1:session:legacy').records.length, 1)
  })
  for (const mode of ['silent', 'throw']) {
    test(`final fix: real ${kind} ${mode} deletion stays unavailable and recovers`, async (t) => {
      const storage = await backend(t, kind)
      const log = logger(t, storage)
      log.write('error', 'probe', 'persisted first')
      storage.deleteMode(mode)
      log.clear()
      assert.ok(storage.readDurable('logs:v1:session:real-store'))
      assert.equal(log.status().persistence, 'unavailable')
      assert.equal(log._dirty, true)
      storage.deleteMode('ok')
      log.flush()
      assert.equal(storage.readDurable('logs:v1:session:real-store'), undefined)
      assert.equal(log.status().persistence, 'ok')
      assert.equal(log._dirty, false)
    })
  }
  test(`final fix: real ${kind} no-op raw legacy deletion retains pending completion`, async (t) => {
    const storage = await backend(t, kind, { errorlog: [{ t: Date.now(), id: 'old-owner', kind: 'module-error', msg: 'old failure', n: 1 }] })
    storage.deleteMode('silent')
    const log = logger(t, storage)
    assert.ok(storage.readDurable('errorlog'))
    assert.ok(storage.readDurable('logs:v1:session:legacy'))
    assert.equal(log._legacyPending, true)
    assert.equal(log.status().persistence, 'unavailable')
    storage.deleteMode('ok')
    log.flush()
    assert.equal(storage.readDurable('errorlog'), undefined)
    assert.equal(log._legacyPending, false)
    assert.equal(log.status().persistence, 'ok')
  })
}
