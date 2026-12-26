import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeDom, until } from './helpers/setup.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const hydrogen = read('../dist/linuxsb-base.user.js')
const plugins = Object.fromEntries(['social-tools', 'my-archive', 'forum-watch']
  .map(id => [id, read('../plugins/' + id + '.user.js')]))
const list = (id, title) => '<ul class="post-list"><li class="post-item">' +
  '<a class="post-title" href="/topic/' + id + '">' + title + '</a></li></ul>'
const response = (href, body) => ({ ok: true, status: 200, url: String(href), text: async () => body })
const notePage = uid => '<div id="mobile-menu-drawer"><a href="/user/' + uid + '">我的主页</a></div>' +
  '<ul class="post-list"><li class="post-item"><div class="post-meta">' +
  '<a class="post-author" href="/user/83">Same author</a></div></li></ul>'
const archived = { 5372: [701, 'A-only archive'], 9001: [702, 'B-only archive'] }

// Separate DOMs represent tabs and reloads. Shared GM values are copied, never shared by reference.
function sharedGM(preload) {
  const values = new Map(Object.entries(preload))
  const listeners = new Map()
  let next = 1
  return {
    values,
    install(w) {
      const change = (key, value, remove) => {
        const old = values.get(key)
        if (remove) values.delete(key); else values.set(key, structuredClone(value))
        for (const entry of [...listeners.values()]) {
          if (entry.key === key) entry.fn(key, structuredClone(old), structuredClone(value), entry.w !== w)
        }
      }
      w.GM_getValue = (key, def) => structuredClone(values.has(key) ? values.get(key) : def)
      w.GM_setValue = (key, value) => change(key, value, false)
      w.GM_deleteValue = key => change(key, undefined, true)
      w.GM_listValues = () => [...values.keys()]
      w.GM_addValueChangeListener = (key, fn) => {
        const id = next++; listeners.set(id, { w, key, fn }); return id
      }
      w.GM_removeValueChangeListener = id => listeners.delete(id)
      return () => { for (const [id, entry] of listeners) if (entry.w === w) listeners.delete(id) }
    },
  }
}

async function boot(t, uid, gm, ids, fetch) {
  const { w } = makeDom(notePage(uid), 'https://linux.sb/')
  const detach = gm.install(w)
  w.fetch = fetch
  w.eval(hydrogen)
  ids.forEach(id => w.eval(plugins[id]))
  let closed = false
  function close() {
    if (closed) return
    closed = true
    // Closing a tab must not persist a plugin disable into other tabs or reloads.
    detach()
    w.close()
  }
  t.after(close)
  assert.ok(await until(() => ids.every(id => id === 'social-tools'
    ? w.document.querySelector('.lsb-social-note') : w.LSB.bus.hasHandler(id + ':debug'))))
  return { w, close }
}

test('A/B note and archive isolation survives concurrent tabs, account switch, and reload', async t => {
  const gm = sharedGM({
    'lsb_base:__core:rate': 10, 'lsb_base:__core:urlPoll': 0,
    'lsb_base:social-tools:__config': { notes: true },
  })
  const fetch = async href => {
    const url = new URL(href)
    const uid = Number(url.pathname.match(/^\/user\/(\d+)$/)?.[1])
    assert.ok(Object.hasOwn(archived, uid), 'all archive requests use synthetic account fixtures')
    return response(href, url.searchParams.get('tab') === 'topics'
      ? list(...archived[uid]) : '<ul class="post-list"></ul>')
  }
  const open = uid => boot(t, uid, gm, ['social-tools', 'my-archive'], fetch)
  const a = await open(5372)
  const b = await open(9001)
  const button = tab => tab.w.document.querySelector('.lsb-social-note')
  const save = (tab, label) => { tab.w.prompt = () => label; button(tab).click() }
  const archive = tab => tab.w.LSB.bus.request('my-archive:debug')
  const aArchive = await archive(a), bArchive = await archive(b)
  save(a, 'A-only note')
  assert.doesNotMatch(button(b).textContent, /A-only note/)
  save(b, 'B-only note')
  await Promise.all([aArchive.backup(), bArchive.backup()])
  assert.match(button(a).textContent, /A-only note/)
  assert.doesNotMatch(button(a).textContent, /B-only note/)
  assert.match(button(b).textContent, /B-only note/)
  assert.match(aArchive.markdown(), /A-only archive/)
  assert.doesNotMatch(aArchive.markdown(), /B-only archive/)
  assert.match(bArchive.markdown(), /B-only archive/)
  assert.doesNotMatch(bArchive.markdown(), /A-only archive/)

  a.w.document.querySelector('#mobile-menu-drawer a').href = '/user/9001'
  a.w.history.pushState({}, '', '/user/9001')
  a.w.dispatchEvent(new a.w.PopStateEvent('popstate'))
  assert.ok(await until(() => /B-only note/.test(button(a).textContent)))
  assert.doesNotMatch(button(a).textContent, /A-only note/)
  assert.match(aArchive.markdown(), /B-only archive/)
  assert.doesNotMatch(aArchive.markdown(), /A-only archive/)

  a.close(); b.close()
  for (const [uid, prefix, other] of [[5372, 'A', 'B'], [9001, 'B', 'A']]) {
    const refreshed = await open(uid)
    assert.match(button(refreshed).textContent, new RegExp(prefix + '-only note'))
    assert.doesNotMatch(button(refreshed).textContent, new RegExp(other + '-only note'))
    const backup = await archive(refreshed)
    assert.match(backup.markdown(), new RegExp(prefix + '-only archive'))
    assert.doesNotMatch(backup.markdown(), new RegExp(other + '-only archive'))
    refreshed.close()
  }
})

test('ten partial monitor retries and a cross-forum hit create one entry; explicit forget recaptures', async t => {
  const gm = sharedGM({
    'lsb_base:__core:rate': 50, 'lsb_base:__core:urlPoll': 0,
    'lsb_base:forum-watch:__config': {
      forums: '5,7', keywords: 'fixture-hit', silentFirst: false, intervalMin: 5,
      jitterMs: 60000, notifyDesktop: false, watchRedPacket: false, watchVirtualCard: false,
    },
  })
  let release = false
  const calls = { 5: 0, 7: 0 }
  const { w } = await boot(t, 5372, gm, ['forum-watch'], async href => {
    const route = new URL(href).pathname
    assert.match(route, /^\/forum\/[57]$/)
    const id = Number(route.split('/').pop())
    calls[id]++
    // A deterministic invalid forum fixture simulates a failed partial scan without live traffic.
    return response(href, id === 7 && !release ? '<p>Forum fixture unavailable</p>' : list(808, 'fixture-hit'))
  })
  const monitor = await w.LSB.bus.request('forum-watch:debug')
  const initial = { ...calls }
  await monitor.tick()
  assert.equal(monitor.hits().length, 1)
  for (let count = 0; count < 10; count++) {
    await monitor.tick()
    assert.ok(monitor.lastError())
    assert.equal(monitor.hits().length, 1, 'automatic retry number ' + (count + 1))
    assert.equal(monitor.hits()[0].tid, 808)
  }
  assert.deepEqual(calls, { 5: initial[5] + 11, 7: initial[7] + 11 })
  release = true
  await monitor.tick()
  assert.equal(monitor.lastError(), null)
  assert.equal(monitor.hits().length, 1)
  monitor.forget(808)
  await monitor.tick()
  assert.deepEqual(Array.from(monitor.hits(), hit => hit.tid), [808, 808])
  await monitor.tick()
  assert.equal(monitor.hits().length, 2, 'recapture applies only once per explicit forget')
})
