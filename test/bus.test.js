import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Bus } from '../src/bus.js'
import { satisfies, compareVersion, clone } from '../src/util.js'
import * as util from '../src/util.js'
test('未使用的基础工具导出已移除', () => {
  assert.equal(Object.hasOwn(util, 'noop'), false); assert.equal(Object.hasOwn(util, 'isPlainObject'), false)
})
test('基本订阅与广播', () => {
  const bus = new Bus({ onError: () => {} }); const got = []; bus.on('a:b', (p) => got.push(['exact', p]))
  bus.on('a:*', (p) => got.push(['ns', p])); bus.on('*', (p) => got.push(['all', p])); bus.on('other', () => got.push(['nope']))
  const n = bus.emit('a:b', 1); assert.equal(n, 3); assert.deepEqual(got.map((g) => g[0]).sort(), ['all', 'exact', 'ns'])
})
test('payload 深拷贝，插件之间改不到对方的对象', () => {
  const bus = new Bus({ onError: () => {} }); const src = { list: [1, 2] }
  let received
  bus.on('x', (p) => {
    received = p; p.list.push(3)
  })
  bus.emit('x', src); assert.deepEqual(src.list, [1, 2], '源对象未被监听者污染'); assert.deepEqual(received.list, [1, 2, 3])
})
test('raw 模式传引用（DOM 场景）', () => {
  const bus = new Bus({ onError: () => {} }); const node = { tagName: 'LI' }; let same = false; bus.on('dom', (p) => { same = p === node })
  bus.emit('dom', node, { raw: true }); assert.equal(same, true)
})
test('监听器异常被隔离，后续监听器仍执行', () => {
  const errs = []; const bus = new Bus({ onError: (e, info) => errs.push(info.owner) }); let reached = false
  bus.on('boom', () => { throw new Error('bad plugin') }, { owner: 'bad' }); bus.on('boom', () => { reached = true }, { owner: 'good' })
  bus.emit('boom', null); assert.equal(reached, true); assert.deepEqual(errs, ['bad'])
})
test('sticky 事件补发给后注册者', () => {
  const bus = new Bus({ onError: () => {} }); bus.emit('site:ready', { page: 'topic' }, { sticky: true }); let seen = null
  bus.on('site:ready', (p) => { seen = p }); assert.deepEqual(seen, { page: 'topic' })
})
test('once 只触发一次', () => {
  const bus = new Bus({ onError: () => {} }); let n = 0; bus.once('e', () => n++); bus.emit('e'); bus.emit('e'); assert.equal(n, 1)
})
test('off 与 offOwner 清理', () => {
  const bus = new Bus({ onError: () => {} }); const fn = () => {}; bus.on('e', fn, { owner: 'p1' }); bus.on('e2', () => {}, { owner: 'p1' })
  bus.handle('cap', () => 1, { owner: 'p1' }); assert.equal(bus.off('e', fn), true); bus.offOwner('p1'); assert.deepEqual(bus.listEvents(), [])
  assert.equal(bus.hasHandler('cap'), false)
})
test('RPC：request / handle / 同名冲突 / 超时', async () => {
  const bus = new Bus({ onError: () => {} }); bus.handle('score', async ({ uid }) => ({ uid, score: uid * 2 }), { owner: 'p1' })
  assert.deepEqual(await bus.request('score', { uid: 21 }), { uid: 21, score: 42 })
  await assert.rejects(() => bus.request('missing'), /no handler/)
  assert.throws(() => bus.handle('score', () => {}, { owner: 'p2' }), /已被 p1 占用/)
  bus.handle('slow', () => new Promise((r) => setTimeout(r, 50)), { owner: 'p1' })
  await assert.rejects(() => bus.request('slow', null, { timeout: 10 }), /超时/)
})
test('semver 范围判断', () => {
  assert.equal(satisfies('0.1.0', '^0.1.0'), true); assert.equal(satisfies('0.2.0', '^0.1.0'), false, '0.x 下次版本号视为破坏性')
  assert.equal(satisfies('1.5.2', '^1.2.0'), true); assert.equal(satisfies('2.0.0', '^1.2.0'), false)
  assert.equal(satisfies('1.2.9', '~1.2.0'), true); assert.equal(satisfies('1.3.0', '~1.2.0'), false)
  assert.equal(satisfies('1.0.0', '>=1.0.0 <2.0.0'), true); assert.equal(satisfies('2.0.0', '>=1.0.0 <2.0.0'), false)
  assert.equal(satisfies('3.1.4', '*'), true); assert.equal(satisfies('bad', '^1.0.0'), false)
  assert.equal(compareVersion('1.2.3', '1.10.0'), -1)
})
test('clone 处理循环引用不崩', () => {
  const a = { n: 1 }; a.self = a; const c = clone(a); assert.equal(c.n, 1); assert.equal(c.self, c)
})
test('Bus 零监听快路径跳过拷贝，且 hasListeners/通配缓存/懒 meta 行为准确', () => {
  const bus = new Bus({ onError: () => {} }); let getterCalled = 0
  const guarded = {
    get secret() {
      getterCalled++
      return 1
    },
  }
  assert.equal(bus.hasListeners('nobody:event'), false); assert.equal(bus.emit('nobody:event', guarded), 0)
  assert.equal(getterCalled, 0, '无订阅者且非 sticky 时不应拷贝 payload'); const seen = []
  const offWild = bus.on('a:*', (p, meta) => {
    seen.push({ where: 'wild', p, event: meta.event, source: meta.source, id: meta.id, ts: meta.ts, json: JSON.parse(JSON.stringify(meta)) })
  }, { owner: 'p1' })
  assert.equal(bus.hasListeners('a:b'), true); assert.equal(bus.hasListeners('other:b'), false)
  assert.equal(bus.emit('a:b', { ok: true }, { source: 'src1' }), 1); assert.equal(seen.length, 1); assert.equal(seen[0].event, 'a:b')
  assert.equal(seen[0].source, 'src1')
  assert.match(seen[0].id, /^ev-/)
  assert.ok(typeof seen[0].ts === 'number' && seen[0].ts > 0); assert.equal(seen[0].json.id, seen[0].id); offWild()
  assert.equal(bus.hasListeners('a:b'), false); assert.equal(bus.emit('a:b', guarded), 0); assert.equal(getterCalled, 0, '通配取消后缓存应立即失效')
})
test('Bus RPC 覆盖同步返回、同步抛错、已兑现 async 与 timeout=0', async () => {
  const bus = new Bus({ onError: () => {} })
  bus.handle('sync:ok', (p, meta) => ({ got: p.x, name: meta.name, hasTs: typeof meta.ts === 'number' }), { owner: 'p1' })
  bus.handle('sync:boom', () => { throw new Error('sync fail') }, { owner: 'p1' })
  bus.handle('async:fast', async (p) => p.x + 1, { owner: 'p1' })
  bus.handle('async:no-timeout', () => new Promise((r) => setTimeout(() => r('done'), 15)), { owner: 'p1' }); const src = { x: 7 }
  const res = await bus.request('sync:ok', src); assert.deepEqual(res, { got: 7, name: 'sync:ok', hasTs: true })
  await assert.rejects(() => bus.request('sync:boom'), /sync fail/)
  assert.equal(await bus.request('async:fast', { x: 9 }), 10); assert.equal(await bus.request('async:no-timeout', null, { timeout: 0 }), 'done')
})
test('clone / idFrom / esc 覆盖边界类型', () => {
  const dt = new Date(1700000000000)
  const re = /abc/gi
  const nullProto = Object.assign(Object.create(null), { k: 'v' }); const out = clone({ dt, re, nullProto, list: [1, { deep: true }] })
  assert.ok(out.dt instanceof Date && out.dt.getTime() === dt.getTime() && out.dt !== dt)
  assert.ok(out.re instanceof RegExp && out.re.source === 'abc' && out.re.flags === 'gi' && out.re !== re)
  assert.equal(Object.getPrototypeOf(out.nullProto), null); assert.equal(out.nullProto.k, 'v'); const withFn = { fn: () => 1 }
  assert.equal(clone(withFn), withFn, '不可克隆函数退回原值'); assert.equal(util.idFrom('/topic/123?p=2', 'topic'), 123)
  assert.equal(util.idFrom('/topic/abc/topic/456', 'topic'), 456); assert.equal(util.idFrom('/user/notnum', 'user'), null)
  assert.equal(util.esc('plain text 123'), 'plain text 123')
  assert.equal(util.esc(`<a title="'\`&">`), '&lt;a title=&quot;&#39;&#96;&amp;&quot;&gt;')
})
