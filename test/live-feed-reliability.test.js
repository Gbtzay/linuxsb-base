import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeDom, tick, until } from './helpers/setup.js'
import { detectPage, parseListItem, parseTopic, ROUTES } from '../src/site.js'

const base = readFileSync(new URL('../dist-dev/linuxsb-base.user.js', import.meta.url), 'utf8')
const plugin = readFileSync(new URL('../plugins/live-feed.user.js', import.meta.url), 'utf8')
const row = (id, replies = 0, href = `/topic/${id}`) => `<li class="post-item"><a class="post-title" href="${href}">Topic ${id}</a><div class="post-meta"><span data-performance-time="${1800000000 + id}"></span><span>${replies}</span></div></li>`
const floor = id => `<li class="post-entry" id="post-${id}" data-floor="${id}"><div class="post-content">Reply ${id}</div></li>`
const list = (rows = row(10)) => `<!doctype html><main class="wrap"><div class="main-panel"><ul class="post-list">${rows}</ul></div></main>`
const topic = (rows = floor(1), pages = 1, id = 1) => `<!doctype html><head><link rel="canonical" href="https://linux.sb/topic/${id}"></head><main class="wrap"><div class="main-panel"><h1 class="post-content-title">Topic ${id}</h1><ul class="post-list topic-post-list">${rows}</ul><div class="pagination"><a href="/topic/${id}?p=${pages}">${pages}</a></div><form class="ajax-reply-form"><textarea name="content"></textarea></form></div></main>`

function wire() {
  const peers = new Set()
  return class BroadcastChannel {
    static drop = () => false
    constructor() { peers.add(this) }
    postMessage(data) {
      if (BroadcastChannel.drop(data)) return
      for (const peer of peers) if (peer !== this) queueMicrotask(() => {
        if (peers.has(peer)) peer.onmessage?.({ data: structuredClone(data) })
      })
    }
    close() { peers.delete(this) }
  }
}

async function boot(t, { html = list(), path = '/', config = {}, channel, random, sourceSite = false, onListItem = null } = {}) {
  const { w } = makeDom(html, 'https://linux.sb' + path, {
    'lsb_base:live-feed:__config': { jitterMs: 600000, autoInsert: false, ...config },
  })
  let hidden = false
  Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => hidden })
  Object.defineProperty(w.document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' })
  if (channel) w.BroadcastChannel = channel
  if (random != null) w.Math.random = () => random
  let serve = () => html
  const calls = []
  const inits = []
  w.fetch = async (url, init = {}) => {
    calls.push(String(url))
    inits.push(init)
    const response = await serve(new URL(url))
    const status = typeof response === 'object' ? response.status : 200
    return { status, ok: status >= 200 && status < 300, url: String(url), text: async () => typeof response === 'object' ? response.html : response }
  }
  t.after(() => { w.LSB?.disable('live-feed'); w.LSB?.__core?.channel?.close(); w.close() })
  w.eval(base)
  if (sourceSite || onListItem) {
    const register = w.LSB.register.bind(w.LSB)
    w.LSB.register = (manifest, setup) => register(manifest, api => {
      const baseListItem = sourceSite ? parseListItem : api.parse.listItem
      const trackedListItem = onListItem
        ? (li) => { onListItem(li); return baseListItem(li) }
        : baseListItem
      const trackedList = onListItem
        ? (root = w.document) => {
          const items = api.parse.list(root)
          for (const item of items) if (item?.el) onListItem(item.el)
          return items
        }
        : api.parse.list
      const wrapped = {
        ...api,
        get page() { return sourceSite ? detectPage(w.location) : api.page },
        get me() { return api.me },
        get forums() { return api.forums },
        get snapshot() { return api.snapshot },
        get signal() { return api.signal },
        ...(sourceSite ? { routes: ROUTES } : {}),
        parse: {
          ...api.parse,
          ...(sourceSite ? { detectPage, topic: parseTopic } : {}),
          listItem: trackedListItem,
          list: trackedList,
        },
      }
      return setup(wrapped)
    })
  }
  w.eval(plugin)
  const feed = await w.LSB.bus.request('live-feed:debug')
  return { w, feed, calls, inits, serve(value) { serve = typeof value === 'function' ? value : () => value }, visible(value) {
    hidden = !value
    w.document.dispatchEvent(new w.Event('visibilitychange'))
  } }
}

const nodeList = (rows = row(10)) => `<!doctype html><main class="wrap"><div class="main-panel"><ul class="post-list node-topic-list">${rows}</ul></div></main>`

for (const path of ['/node/1?sort=new', '/node/620?sort=new&filter=mine&p=1']) {
  test(`native node publication stream polls its exact route and inserts topics for ${path}`, async t => {
    const s = await boot(t, { html: nodeList(), path, sourceSite: true })
    s.serve(nodeList(row(12) + row(11) + row(10)))
    assert.equal(await s.feed.pollOnce(), 2)
    assert.equal(s.feed.mode(), 'list')
    assert.equal(s.feed.baseline().sort, 'new')
    assert.equal(s.calls[0], `https://linux.sb${path.replace('&p=1', '')}`)
    assert.equal(s.feed.load(), 2)
    assert.deepEqual([...s.w.document.querySelectorAll('a.post-title')].map(a => a.getAttribute('href')), ['/topic/12', '/topic/11', '/topic/10'])
  })
}

test('native node default comment stream primes once and then tracks new replies', async t => {
  const s = await boot(t, { html: nodeList(), path: '/node/1', sourceSite: true })
  s.serve(nodeList(row(11) + row(10, 1)))
  await s.feed.pollOnce()
  assert.equal(s.feed.mode(), 'list')
  assert.equal(s.feed.pending(), 0)
  s.serve(nodeList(row(12) + row(11) + row(10, 2)))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 1)
  assert.equal(s.w.document.querySelector('.post-meta span:last-child').textContent, '2')
})

for (const [path, html] of [
  ['/node/1?sort=joined', nodeList()], ['/node/1?sort=hot', nodeList()], ['/node/1?sort=new&p=2', nodeList()],
  ['/nodes?tab=popular', list('<li class="post-item node-node-row"><a class="post-title" href="/node/1">Node</a></li>')],
  ['/nodes?tab=topics', nodeList()],
  ['/node/1?sort=new', list(row(10))],
  ['/node/1?sort=new', '<main class="wrap"><div class="main-panel"><ul class="post-list node-node-list"></ul></div></main>'],
]) test(`native/static node view does not poll at ${path} with ${html.includes('node-topic-list') ? 'topic' : 'other'} markup`, async t => {
  const s = await boot(t, { html, path, sourceSite: true, config: { jitterMs: 0 } })
  await s.feed.pollOnce()
  await tick(40)
  assert.equal(s.feed.mode(), null)
  assert.equal(s.calls.length, 0)
  assert.equal(s.feed.pending(), 0)
})

for (const [from, to] of [['/node/1?sort=comment', '/node/1?sort=new'], ['/node/1?sort=new', '/node/2?sort=new']]) {
  test(`native node stream switch cancels a held request from ${from} to ${to}`, async t => {
    const s = await boot(t, { html: nodeList(), path: from, sourceSite: true, config: { autoInsert: true } })
    let release
    s.serve(() => new Promise(resolve => { release = resolve }))
    t.after(() => release?.(nodeList(row(999))))
    const oldPoll = s.feed.pollOnce()
    assert.ok(await until(() => s.calls.length === 1))
    const old = s.w.document.querySelector('ul.post-list')
    old.outerHTML = `<ul class="post-list node-topic-list">${row(20)}</ul>`
    s.w.history.pushState({}, '', to)
    s.w.dispatchEvent(new s.w.PopStateEvent('popstate'))
    s.serve(nodeList(row(21) + row(20)))
    const next = s.feed.pollOnce()
    const joined = s.feed.pollOnce()
    assert.equal(s.inits[0].signal.aborted, true)
    assert.deepEqual(await Promise.all([oldPoll, next, joined]), [0, 1, 1])
    assert.deepEqual(s.calls, [`https://linux.sb${from}`, `https://linux.sb${to}`])
    release(nodeList(row(999)))
    await tick(20)
    assert.equal(old.querySelector('a[href="/topic/999"]'), null)
    assert.equal(s.w.document.querySelector('a[href="/topic/999"]'), null)
    assert.ok(s.w.document.querySelector('a[href="/topic/21"]'))
    assert.equal(s.feed.lastErr(), null)
  })
}

test('native node stream rejects a fetched directory rather than scanning unrelated topics', async t => {
  const s = await boot(t, { html: nodeList(), path: '/node/1?sort=new', sourceSite: true })
  s.serve(`<main><ul class="post-list node-node-list"><li class="post-item node-node-row"><a class="post-title" href="/node/2">Node</a></li></ul><aside><ul class="post-list">${row(999)}</ul></aside></main>`)
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 0)
  assert.equal(s.w.document.querySelector('a[href="/topic/999"]'), null)
})

test('native node shared streams isolate IDs, sorts and filters while same-node peers share updates', async t => {
  const channel = wire()
  const options = { html: nodeList(), path: '/node/1?sort=new&filter=mine', sourceSite: true, config: { jitterMs: 0, pollSec: 300 }, channel }
  const a = await boot(t, options)
  assert.ok(await until(() => a.feed.role() === 'leader'))
  const same = await boot(t, options)
  assert.ok(await until(() => same.feed.role() === 'follower'))
  const different = []
  for (const path of ['/node/2?sort=new&filter=mine', '/node/1?sort=comment&filter=mine', '/node/1?sort=new&filter=other']) {
    different.push(await boot(t, { ...options, path }))
  }
  for (const s of different) assert.ok(await until(() => s.feed.role() === 'leader'))
  a.serve(nodeList(row(11) + row(10)))
  await a.feed.pollOnce()
  assert.ok(await until(() => same.feed.pending() === 1))
  assert.equal(same.calls.length, 0)
  assert.ok(different.every(s => s.feed.pending() === 0))
})

const topic12Urls = ['/topic/12', 'https://linux.sb/topic/12', '//linux.sb/topic/12/', '/topic/12?p=2#post-8', '/topic/12/?from=list']

for (const href of topic12Urls) {
  test(`reply updates use exact topic identity for ${href}`, async t => {
    const s = await boot(t, { html: list(row(123, 1) + row(12, 2, href)) })
    const rows = [...s.w.document.querySelectorAll('li.post-item')]
    const notified = []
    s.w.LSB.bus.on('live-feed:list-row-updated', ({ id }) => notified.push(id), { owner: 'test-exact-id' })
    s.serve(list(row(123, 1) + row(12, 9)))
    await s.feed.pollOnce()
    assert.deepEqual(rows.map(el => el.querySelector('.post-meta span:last-child').textContent), ['1', '9'])
    assert.equal(rows[0].classList.contains('lsb-live-bumped'), false)
    assert.equal(rows[1].classList.contains('lsb-live-bumped'), true)
    assert.deepEqual(notified, [12])
    await s.feed.pollOnce()
    assert.deepEqual(rows.map(el => el.querySelector('.post-meta span:last-child').textContent), ['1', '9'])
    assert.deepEqual([...s.w.document.querySelectorAll('li.post-item')], rows)
    assert.equal(s.feed.lastBumped(), 0)
  })

  test(`pending insertion recognizes an existing topic at ${href}`, async t => {
    const s = await boot(t)
    s.serve(list(row(12) + row(10)))
    await s.feed.pollOnce()
    assert.equal(s.feed.pending(), 1)
    const ul = s.w.document.querySelector('ul.post-list')
    ul.insertAdjacentHTML('afterbegin', row(12, 0, href))
    const nativeRow = ul.firstElementChild
    assert.equal(s.feed.load(), 0, 'a native or paginated row already represents the pending topic')
    assert.equal(ul.children.length, 2)
    assert.equal(ul.firstElementChild, nativeRow)
    assert.equal(s.feed.pending(), 0)
  })
}

test('viewport compensation follows topic 12 when topic 123 precedes it offscreen', async t => {
  const s = await boot(t, { html: list(row(123) + row(12, 0, '/topic/12/?p=2#post-8')), config: { autoInsert: true } })
  const ul = s.w.document.querySelector('ul.post-list')
  const [prefix, anchor] = ul.children
  let moved = 0
  Object.defineProperty(s.w, 'scrollY', { configurable: true, get: () => 600 + moved })
  s.w.scrollBy = (_x, y) => { moved += y }
  prefix.getBoundingClientRect = () => ({ top: -200 - moved, bottom: -100 - moved })
  anchor.getBoundingClientRect = () => {
    const top = (ul.children.length > 2 ? 160 : 100) - moved
    return { top, bottom: top + 100 }
  }
  s.serve(list(row(124) + row(123) + row(12)))
  await s.feed.pollOnce()
  assert.ok(await until(() => s.feed.anchorFrames() > 0))
  assert.equal(moved, 60, 'only the inserted height above topic 12 needs compensation')
  assert.equal(anchor.getBoundingClientRect().top, 100)
})

function queuedFrames(w) {
  const queue = new Map()
  let sequence = 0
  w.requestAnimationFrame = fn => { queue.set(++sequence, fn); return sequence }
  w.cancelAnimationFrame = id => queue.delete(id)
  const next = () => {
    const callbacks = [...queue.values()]
    queue.clear()
    for (const fn of callbacks) fn()
  }
  return {
    next,
    drain() {
      for (let round = 0; queue.size && round < 20; round++) next()
      assert.equal(queue.size, 0, 'anchor correction must finish its bounded frame transaction')
    },
  }
}

async function anchoredList(t, size = 6) {
  const html = list(Array.from({ length: size }, (_, i) => row(i + 1)).join(''))
  const s = await boot(t, { html, config: { autoInsert: true, highlightBumped: false } })
  await tick(20)
  const frames = queuedFrames(s.w)
  const ul = s.w.document.querySelector('ul.post-list')
  const rows = [...ul.children]
  const reads = new Map()
  let moved = 0
  let offset = 0
  Object.defineProperty(s.w, 'scrollY', { configurable: true, get: () => 50000 + moved })
  s.w.scrollBy = (_x, y) => { moved += y }
  const place = (el, index, extra = 0) => {
    el.getBoundingClientRect = () => {
      reads.set(el, (reads.get(el) || 0) + 1)
      const top = (index - size + 4) * 100 - 25 + offset + extra - moved
      return { top, bottom: top + 100, left: 0, right: 900 }
    }
  }
  rows.forEach((el, index) => place(el, index))
  s.serve(list(row(size + 1) + row(size)))
  await s.feed.pollOnce()
  assert.equal(ul.children.length, size + 1)
  offset = 80
  reads.clear()
  return { ...s, ul, rows, frames, reads, place, get moved() { return moved },
    resize(height) { offset += height }, manualScroll(height) { moved += height },
    firstCorrection() { frames.next(); frames.next(); assert.equal(moved, 80) } }
}

test('anchor correction reuses the first valid candidate throughout eight frames on a 500-row list', async t => {
  const s = await anchoredList(t, 500)
  const queryAll = s.ul.querySelectorAll.bind(s.ul)
  const queryOne = s.w.Element.prototype.querySelector
  let collections = 0
  let identities = 0
  s.ul.querySelectorAll = selector => {
    if (selector === ':scope > li.post-item') collections++
    return queryAll(selector)
  }
  s.w.Element.prototype.querySelector = function (selector) {
    if (selector === 'a.post-title:not(.post-author)' && this.parentElement === s.ul) identities++
    return queryOne.call(this, selector)
  }
  t.after(() => { s.w.Element.prototype.querySelector = queryOne })
  s.frames.drain()
  assert.equal(s.moved, 80)
  assert.equal(s.reads.get(s.rows[496]), 8, 'all eight frames must still verify the visible anchor geometry')
  assert.equal(s.reads.get(s.rows[497]) || 0, 0, 'the first valid candidate must short-circuit later candidates')
  t.diagnostic(JSON.stringify({ rows: 500, frames: 8, collections, identities, correction: s.moved }))
  assert.ok(collections <= 1, `stable candidate membership must not recollect rows every frame (got ${collections})`)
  assert.ok(identities <= 4100, `keep outlet validation but bound candidate identity queries (got ${identities})`)
})

test('anchor correction falls back when the selected row is removed between frames', async t => {
  const s = await anchoredList(t)
  s.firstCorrection()
  const primary = s.rows[2]
  primary.remove()
  s.resize(35)
  s.frames.drain()
  assert.equal(s.moved, 115)
  assert.equal(s.reads.get(primary), 1, 'a detached candidate cannot supply later geometry')
  assert.equal(s.reads.get(s.rows[3]), 7)
})

test('anchor correction finds a same-ID replacement before using a later candidate', async t => {
  const s = await anchoredList(t)
  s.firstCorrection()
  const primary = s.rows[2]
  const replacement = primary.cloneNode(true)
  s.place(replacement, 2, 25)
  primary.replaceWith(replacement)
  s.resize(35)
  s.frames.drain()
  assert.equal(s.moved, 140, 'the replacement retains the primary candidate priority and original viewport target')
  assert.equal(s.reads.get(primary), 1)
  assert.equal(s.reads.get(replacement), 7)
  assert.equal(s.reads.get(s.rows[3]) || 0, 0)
})

test('anchor correction rejects a cached row whose valid topic identity changes', async t => {
  const s = await anchoredList(t)
  s.firstCorrection()
  const primary = s.rows[2]
  primary.querySelector('a.post-title').href = '/topic/999'
  s.place(primary, 2, 1000)
  s.resize(35)
  s.frames.drain()
  assert.equal(s.moved, 115)
  assert.equal(s.reads.get(primary), 1, 'a connected row with a different exact ID cannot remain the anchor')
  assert.equal(s.reads.get(s.rows[3]), 7)
})

test('anchor correction rejects a cached row moved below a nested list wrapper', async t => {
  const s = await anchoredList(t)
  s.firstCorrection()
  const primary = s.rows[2]
  const wrapper = s.w.document.createElement('li')
  s.ul.append(wrapper)
  wrapper.append(primary)
  s.place(primary, 2, 1000)
  s.resize(35)
  s.frames.drain()
  assert.equal(s.moved, 115)
  assert.equal(s.reads.get(primary), 1, 'containment alone does not prove direct list-row membership')
  assert.equal(s.reads.get(s.rows[3]), 7)
})

test('anchor correction stops after all three captured candidates disappear', async t => {
  const s = await anchoredList(t)
  s.firstCorrection()
  for (const el of s.rows.slice(2, 5)) el.remove()
  s.resize(35)
  s.frames.drain()
  assert.equal(s.moved, 80, 'an uncaptured fourth visible row must not invent a new viewport target')
  assert.equal(s.feed.anchorFrames(), 1)
})

for (const change of ['URL', 'outlet', 'invalid list', 'manual scroll', 'scroll root', 'route notification']) {
  test(`anchor correction stops on ${change} between frames`, async t => {
    const s = await anchoredList(t)
    s.firstCorrection()
    if (change === 'URL') s.w.history.pushState({}, '', '/forum/4')
    if (change === 'outlet') {
      const current = s.w.document.querySelector('.main-panel')
      current.insertAdjacentHTML('beforebegin', `<div class="main-panel"><ul class="post-list">${row(99)}</ul></div>`)
      assert.ok(s.ul.isConnected, 'the old outlet stays connected without any navigation notification')
    }
    if (change === 'invalid list') s.rows[0].querySelector('a.post-title').href = 'https://example.com/topic/1'
    if (change === 'manual scroll') s.manualScroll(100)
    if (change === 'scroll root') s.w.LSB.__core.ui.registerShellScrollRoot(() => s.ul.parentElement)
    if (change === 'route notification') s.w.LSB.bus.emit('route:changed', { type: 'home' })
    s.resize(35)
    s.frames.drain()
    assert.equal(s.moved, change === 'manual scroll' ? 180 : 80)
    assert.equal(s.reads.get(s.rows[2]), 1, 'stale transactions must stop before another anchor geometry read')
    assert.equal(s.ul.parentElement.scrollTop, 0, 'a replacement scroll root cannot inherit the old correction')
  })
}

test('anchor correction captures new candidate nodes and positions for the next insertion transaction', async t => {
  const s = await anchoredList(t)
  s.frames.drain()
  assert.equal(s.moved, 80)
  const primary = s.rows[2]
  const replacement = primary.cloneNode(true)
  s.place(replacement, 2, 25)
  primary.replaceWith(replacement)
  s.serve(list(row(8) + row(7)))
  await s.feed.pollOnce()
  assert.equal(s.ul.children.length, 8)
  s.resize(60)
  s.frames.drain()
  assert.equal(s.moved, 140, 'the next insertion uses its newly captured viewport position')
  assert.equal(replacement.getBoundingClientRect().top, 0)
  assert.equal(s.reads.get(primary), 8, 'the completed transaction cannot retain a detached primary')
})

function restore(s, path = '/index.php?sort=post') {
  s.w.history.pushState({}, '', path)
  s.w.dispatchEvent(new s.w.PopStateEvent('popstate'))
  s.w.LSB.bus.emit('spa:view-restored', { href: path, live: true })
}

test('successful cached restoration supplies the first election poll without another GET', async t => {
  const s = await boot(t, { config: { jitterMs: 400, pollSec: 300, autoInsert: true }, random: 0.9 })
  s.serve(list(row(11) + row(10)))
  restore(s)
  assert.equal(s.calls.length, 1, 'restoration starts its freshness check immediately')
  assert.ok(await until(() => s.feed.lastFresh() === 1))
  const completedBy = Date.now()
  assert.equal(s.feed.role(), 'pending')
  assert.ok(s.w.document.querySelector('a[href="/topic/11"]'))
  assert.ok(await until(() => s.feed.role() === 'leader'))
  await tick(80)
  assert.equal(s.calls.length, 1, 'promotion reuses the successful check')
  assert.ok(s.feed.nextAt() <= completedBy + 300000, 'the next interval starts at refresh completion')
  assert.ok(s.feed.nextAt() > Date.now())
})

test('promotion joins a slow cached restoration and schedules polling when it finishes', async t => {
  const s = await boot(t, { config: { jitterMs: 400, pollSec: 300 }, random: 0.9 })
  let release
  s.serve(() => new Promise(resolve => { release = resolve }))
  t.after(() => release?.(list()))
  restore(s)
  assert.ok(await until(() => s.feed.role() === 'leader'))
  assert.equal(s.calls.length, 1)
  release(list(row(11) + row(10)))
  assert.ok(await until(() => s.feed.pending() === 1 && s.feed.nextAt() != null))
  assert.equal(s.calls.length, 1)
  assert.equal(s.inits[0].signal.aborted, false)
})

test('a slow restoration that fails after promotion retains the normal failure retry', async t => {
  const s = await boot(t, { config: { jitterMs: 400, pollSec: 1 }, random: 0.9 })
  let release
  s.serve(() => new Promise(resolve => { release = resolve }))
  t.after(() => release?.(list()))
  restore(s)
  assert.ok(await until(() => s.feed.role() === 'leader'))
  release({ status: 500, html: '' })
  assert.ok(await until(() => s.feed.lastErr()?.includes('HTTP 500')))
  assert.equal(s.calls.length, 1)
  s.serve(list(row(11) + row(10)))
  assert.ok(await until(() => s.feed.pending() === 1, 3000), 'a joined failure must keep the retry timer')
  assert.equal(s.calls.length, 2)
  assert.equal(s.feed.lastErr(), null)
})

test('a cached restoration older than the poll interval is checked again on promotion', async t => {
  const s = await boot(t, { config: { jitterMs: 1600, pollSec: 1 }, random: 0.9 })
  s.serve(list(row(11) + row(10)))
  restore(s)
  assert.ok(await until(() => s.feed.pending() === 1))
  assert.equal(s.feed.role(), 'pending')
  s.serve(list(row(12) + row(11) + row(10)))
  assert.ok(await until(() => s.feed.role() === 'leader' && s.feed.pending() === 2))
  assert.equal(s.calls.length, 2, 'only a recent successful poll can postpone the promotion check')
})

test('a failed cached restoration is retried on promotion', async t => {
  const s = await boot(t, { config: { jitterMs: 400, pollSec: 300 }, random: 0.9 })
  s.serve(() => ({ status: 500, html: '' }))
  restore(s)
  assert.ok(await until(() => s.feed.lastErr()?.includes('HTTP 500')))
  assert.equal(s.feed.role(), 'pending')
  s.serve(list(row(11) + row(10)))
  assert.ok(await until(() => s.feed.pending() === 1 && s.feed.role() === 'leader'))
  assert.equal(s.calls.length, 2)
  assert.equal(s.feed.lastErr(), null)
  assert.ok(s.feed.nextAt() > Date.now())
})

test('a restored stream change discards the earlier completed election poll', async t => {
  const s = await boot(t, { config: { jitterMs: 400, pollSec: 300 }, random: 0.9 })
  s.serve(list(row(11) + row(10)))
  restore(s)
  assert.ok(await until(() => s.feed.pending() === 1))
  s.w.document.querySelector('.main-panel').innerHTML = `<ul class="post-list">${row(20)}</ul>`
  s.serve(list(row(21) + row(20)))
  restore(s, '/forum/4?sort=post')
  assert.ok(await until(() => s.feed.lastFresh() === 1 && s.feed.role() === 'leader'))
  await tick(80)
  assert.deepEqual(s.calls, ['https://linux.sb/index.php?sort=post', 'https://linux.sb/forum/4?sort=post'])
  s.feed.load()
  assert.deepEqual([...s.w.document.querySelectorAll('a.post-title')].map(el => el.getAttribute('href')), ['/topic/21', '/topic/20'])
})

test('a second restoration at the same URL cannot reuse the detached view result', async t => {
  const s = await boot(t, { config: { jitterMs: 400, pollSec: 300 }, random: 0.9 })
  s.serve(list(row(11) + row(10)))
  restore(s)
  assert.ok(await until(() => s.feed.pending() === 1))
  const oldList = s.w.document.querySelector('ul.post-list')
  s.w.document.querySelector('.main-panel').innerHTML = `<ul class="post-list">${row(20)}</ul>`
  s.serve(list(row(21) + row(20)))
  restore(s)
  assert.ok(await until(() => s.feed.lastFresh() === 1 && s.feed.role() === 'leader'))
  assert.equal(s.calls.length, 2)
  s.feed.load()
  assert.deepEqual([...s.w.document.querySelectorAll('a.post-title')].map(el => el.getAttribute('href')), ['/topic/21', '/topic/20'])
  assert.equal(oldList.querySelector('a[href="/topic/11"]'), null)
})

test('a follower receives the cached restoration result completed before election', async t => {
  const channel = wire()
  const a = await boot(t, { config: { jitterMs: 400, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { path: '/index.php?sort=post', random: 0.8, channel })
  a.serve(() => a.calls.length === 1 ? list(row(11) + row(10)) : list())
  restore(a)
  assert.ok(await until(() => a.feed.pending() === 1))
  assert.equal(a.feed.role(), 'pending')
  assert.equal(b.feed.pending(), 0)
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.role() === 'follower'))
  assert.ok(await until(() => b.feed.pending() === 1, 500), 'promotion must publish the original result')
  b.feed.load()
  assert.ok(b.w.document.querySelector('a[href="/topic/11"]'))
  assert.equal(a.calls.length, 1)
  assert.equal(b.calls.length, 0)
})

test('a follower receives consecutive reply pages fetched before election', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 400, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
  a.serve(url => Number(url.searchParams.get('p') || 1) === 1 ? topic(floor(1) + floor(2), 2) : topic(floor(3), 2))
  restore(a, '/topic/1')
  assert.ok(await until(() => a.feed.pending() === 2))
  assert.equal(a.feed.role(), 'pending')
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.pending() === 2))
  assert.deepEqual(a.calls.map(href => Number(new URL(href).searchParams.get('p') || 1)), [1, 2])
  assert.equal(b.calls.length, 0)
  b.feed.load()
  assert.deepEqual([...b.w.document.querySelectorAll('li.post-entry')].map(el => el.id), ['post-1', 'post-2', 'post-3'])
})

test('a follower receives earlier reply pages when promotion joins a later page in flight', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 400, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
  let release
  a.serve(url => Number(url.searchParams.get('p') || 1) === 1
    ? topic(floor(1) + floor(2), 2)
    : new Promise(resolve => { release = resolve }))
  t.after(() => release?.(topic(floor(3), 2)))
  restore(a, '/topic/1')
  assert.ok(await until(() => a.calls.length === 2))
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.pending() === 1))
  release(topic(floor(3), 2))
  assert.ok(await until(() => b.feed.pending() === 2))
  assert.equal(a.calls.length, 2)
  assert.equal(b.calls.length, 0, 'the first-page tail prevents an unnecessary follower catchup')
})

for (const failsMidway of [false, true]) {
  test(`promotion shares every pre-election catchup page${failsMidway ? ' after a partial failure retries' : ''}`, async t => {
    const channel = wire()
    const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 4000, pollSec: 300 }, random: 0.9, channel })
    const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
    let fail = failsMidway
    a.serve(url => {
      const page = Number(url.searchParams.get('p') || 1)
      if (page === 6 && fail) return { status: 500, html: '' }
      return topic(page === 1 ? floor(1) + floor(2) : floor(page + 1), 8)
    })
    restore(a, '/topic/1')
    if (failsMidway) {
      assert.ok(await until(() => a.feed.lastErr()?.includes('HTTP 500')))
      fail = false
    }
    assert.ok(await until(() => a.feed.baseline().pages === 8, 3000))
    assert.equal(a.feed.role(), 'pending')
    assert.equal(a.feed.pending(), 8)
    const pages = a.calls.map(href => Number(new URL(href).searchParams.get('p') || 1))
    assert.deepEqual(pages, failsMidway ? [1, 2, 3, 4, 4, 5, 6, 5, 6, 7, 8] : [1, 2, 3, 4, 4, 5, 6, 7, 7, 8])
    assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.role() === 'follower'))
    assert.ok(await until(() => b.feed.pending() === 8, 500), 'all validated page tails must survive earlier catchup cycles')
    await tick(150)
    assert.equal(a.calls.length, pages.length, 'promotion must not re-fetch the completed catchup')
    assert.equal(b.calls.length, 0, 'a complete shared tail must not trigger follower GETs')
    b.feed.load()
    assert.deepEqual([...b.w.document.querySelectorAll('li.post-entry')].map(el => el.id),
      ['post-1', 'post-2', 'post-3', 'post-4', 'post-5', 'post-6', 'post-7', 'post-8', 'post-9'])
  })
}

test('pre-election catchup retains a bounded prefix and resumes sharing after promotion', async t => {
  const channel = wire()
  const shared = []
  channel.drop = message => {
    if (message.event === 'page') shared.push(message.payload)
    return false
  }
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 4000, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
  a.serve(url => {
    const page = Number(url.searchParams.get('p') || 1)
    return topic(page === 1 ? floor(1) + floor(2) : floor(page + 1), 20)
  })
  restore(a, '/topic/1')
  for (let i = 0; i < 9; i++) await a.feed.pollOnce()
  assert.equal(a.feed.role(), 'pending')
  assert.equal(a.feed.baseline().pages, 16, 'a long election cannot retain an unlimited sequence of page snapshots')
  assert.equal(shared.length, 0)
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.pending() === 16, 4000))
  assert.equal(shared.length, 16, 'repeated pre-election polls replace snapshots for the same path')
  assert.deepEqual(shared.map(data => Number(new URL(data.path, 'https://linux.sb').searchParams.get('p') || 1)),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])
  assert.ok(await until(() => a.feed.pending() === 20 && b.feed.pending() === 20, 3000), 'promotion resumes the paused catchup')
  assert.equal(b.calls.length, 0)
})

test('promotion shares earlier catchup cycles while a later cycle remains in flight', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 1600, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
  let release
  a.serve(url => {
    const page = Number(url.searchParams.get('p') || 1)
    return page === 5 ? new Promise(resolve => { release = resolve })
      : topic(page === 1 ? floor(1) + floor(2) : floor(page + 1), 8)
  })
  t.after(() => release?.(topic(floor(6), 8)))
  restore(a, '/topic/1')
  assert.ok(await until(() => release))
  assert.equal(a.feed.role(), 'pending')
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.pending() === 4))
  assert.equal(b.calls.length, 0)
  release(topic(floor(6), 8))
  assert.ok(await until(() => b.feed.pending() === 8, 2000), 'in-flight publications must continue the retained batch')
  assert.deepEqual(a.calls.map(href => Number(new URL(href).searchParams.get('p') || 1)), [1, 2, 3, 4, 4, 5, 6, 7, 7, 8])
  assert.equal(b.calls.length, 0)
})

test('a failed final page at the promotion buffer limit still retries and shares the remainder', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 1600, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
  let fail = false
  a.serve(url => {
    const page = Number(url.searchParams.get('p') || 1)
    if (page === 16 && fail) {
      fail = false
      return { status: 500, html: '' }
    }
    return topic(page === 1 ? floor(1) + floor(2) : floor(page + 1), 20)
  })
  restore(a, '/topic/1')
  for (let i = 0; i < 5; i++) await a.feed.pollOnce()
  assert.equal(a.feed.baseline().pages, 16)
  fail = true
  await a.feed.pollOnce()
  assert.match(a.feed.lastErr(), /HTTP 500/)
  assert.equal(a.feed.role(), 'pending')
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.pending() === 16))
  assert.ok(await until(() => a.feed.pending() === 20 && b.feed.pending() === 20, 4000), 'buffer capacity cannot swallow a failed-page retry')
  assert.equal(a.feed.lastErr(), null)
  assert.equal(b.calls.length, 0)
})

test('promotion during a capped catchup message wait resumes the remaining pages', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 1600, pollSec: 300 }, random: 0.9, channel })
  const b = await boot(t, { html: topic(), path: '/topic/1', random: 0.8, channel })
  let release
  let held = false
  const messages = new Promise(resolve => { release = resolve })
  t.after(() => release())
  a.w.LSB.register({ id: 'test-capped-message-wait', name: 'Capped message wait', version: '1.0.0', permissions: ['events'] }, api => {
    api.handle('unread-sentinel:debug', async () => {
      if (!held && a.feed.baseline().pages === 16) {
        held = true
        await messages
      }
      return { inbox: () => [] }
    })
  })
  a.serve(url => {
    const page = Number(url.searchParams.get('p') || 1)
    return topic(page === 1 ? floor(1) + floor(2) : floor(page + 1), 20)
  })
  restore(a, '/topic/1')
  for (let i = 0; i < 4; i++) await a.feed.pollOnce()
  const cappedPoll = a.feed.pollOnce()
  assert.ok(await until(() => held))
  assert.equal(a.feed.role(), 'pending')
  assert.ok(await until(() => a.feed.role() === 'leader' && b.feed.pending() === 16))
  release()
  await cappedPoll
  assert.ok(await until(() => a.feed.pending() === 20 && b.feed.pending() === 20, 3000),
    'promotion during message delivery must not leave catchup paused for the regular 300-second poll')
  assert.equal(b.calls.length, 0)
})

test('new-post polling cancels the previous route without losing same-route deduplication', async t => {
  const s = await boot(t, { path: '/index.php?sort=comment', config: { autoInsert: true } })
  let releaseOld
  s.serve(() => new Promise(resolve => { releaseOld = resolve }))
  t.after(() => releaseOld?.(list(row(999))))
  const oldPoll = s.feed.pollOnce()
  assert.ok(await until(() => s.calls.length === 1))
  const oldList = s.w.document.querySelector('ul.post-list')
  s.w.document.querySelector('.main-panel').innerHTML = `<ul class="post-list">${row(20)}</ul>`
  s.w.history.pushState({}, '', '/index.php?sort=post')
  s.w.dispatchEvent(new s.w.PopStateEvent('popstate'))
  s.serve(list(row(21) + row(20)))
  const newPoll = s.feed.pollOnce()
  const joined = s.feed.pollOnce()
  assert.ok(await until(() => s.w.document.querySelector('a[href="/topic/21"]'), 500),
    'new posts must arrive while the previous stream is still held')
  assert.equal(s.inits[0].signal.aborted, true, 'leaving the stream cancels its transport')
  assert.deepEqual(s.calls, ['https://linux.sb/index.php?sort=comment', 'https://linux.sb/index.php?sort=post'])
  assert.deepEqual(await Promise.all([oldPoll, newPoll, joined]), [0, 1, 1])
  releaseOld(list(row(999)))
  await tick(20)
  assert.equal(oldList.querySelector('a[href="/topic/999"]'), null)
  assert.equal(s.w.document.querySelector('a[href="/topic/999"]'), null)
  assert.equal(s.feed.lastFresh(), 1)
  assert.equal(s.feed.lastErr(), null)
})

for (const [from, to] of [
  ['/index.php?sort=post', '/index.php?sort=comment'],
  ['/index.php?sort=following&follow_view=topics&follow_uid=1', '/index.php?sort=following&follow_view=topics&follow_uid=2'],
  ['/forum/4?sort=post', '/forum/5?sort=post'],
  ['/index.php?sort=post', '/index.php?sort=post&p=2'],
]) test(`list response cannot cross an unannounced route change to ${to}`, async t => {
  const s = await boot(t, { path: from, config: { autoInsert: true } })
  let release
  s.serve(() => new Promise(resolve => { release = resolve }))
  t.after(() => release?.(list()))
  const poll = s.feed.pollOnce()
  assert.ok(await until(() => s.calls.length === 1))
  s.w.history.pushState({}, '', to)
  release(list(row(11) + row(10, 2)))
  assert.equal(await poll, 0)
  assert.equal(s.w.document.querySelector('a[href="/topic/11"]'), null,
    'URL changes invalidate the old list even before route notification')
  assert.equal(s.w.document.querySelector('.post-meta span:last-child').textContent, '0')
  assert.equal(s.feed.baseline().seen, 1)
  assert.equal(s.feed.pending(), 0)
  assert.equal(s.feed.bannerVisible(), false)
  assert.equal(s.feed.lastErr(), null)
})

test('an obsolete message wait cannot clear the current polling operation or timer', async t => {
  const s = await boot(t, { path: '/index.php?sort=post', config: { jitterMs: 0, pollSec: 300, bgSec: 300 } })
  assert.ok(await until(() => s.feed.role() === 'leader' && s.calls.length > 0))
  await s.feed.pollOnce()
  let releaseMessages
  let messageCalls = 0
  const messages = new Promise(resolve => { releaseMessages = resolve })
  s.w.LSB.register({ id: 'test-message-wait', name: 'Message wait', version: '1.0.0', permissions: ['events'] }, api => {
    api.handle('unread-sentinel:debug', async () => {
      if (++messageCalls === 1) await messages
      return { inbox: () => [] }
    })
  })
  t.after(() => releaseMessages())
  s.serve(list(row(11) + row(10)))
  const oldPoll = s.feed.pollOnce()
  assert.ok(await until(() => messageCalls === 1))
  s.w.document.querySelector('.main-panel').innerHTML = `<ul class="post-list">${row(20)}</ul>`
  s.w.history.pushState({}, '', '/index.php?sort=post&filter=recent')
  s.w.dispatchEvent(new s.w.PopStateEvent('popstate'))
  let releaseNew
  s.serve(() => new Promise(resolve => { releaseNew = resolve }))
  t.after(() => releaseNew?.(list(row(21) + row(20))))
  const before = s.calls.length
  const newPoll = s.feed.pollOnce()
  assert.ok(await until(() => s.calls.length === before + 1, 500), 'the new request must not join the obsolete message wait')
  const nextAt = s.feed.nextAt()
  releaseMessages()
  assert.equal(await oldPoll, 0)
  assert.equal(s.feed.nextAt(), nextAt, 'old completion must not reschedule the new stream')
  assert.equal(s.feed.lastFresh(), 0, 'the previous stream cannot overwrite the current result')
  const joined = s.feed.pollOnce()
  await tick(20)
  assert.equal(s.calls.length, before + 1, 'old completion must not clear same-route deduplication')
  assert.equal(s.inits.at(-1).signal.aborted, false)
  releaseNew(list(row(21) + row(20)))
  assert.deepEqual(await Promise.all([newPoll, joined]), [1, 1])
  assert.equal(s.feed.lastFresh(), 1)
  s.feed.load()
  assert.equal(s.w.document.querySelector('a[href="/topic/11"]'), null)
  assert.ok(s.w.document.querySelector('a[href="/topic/21"]'))
})

test('an obsolete topic message wait cannot cancel the replacement reply catchup', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 0, pollSec: 300, bgSec: 300 } })
  assert.ok(await until(() => s.feed.role() === 'leader' && s.calls.length > 0))
  await s.feed.pollOnce()
  let releaseMessages
  let messageCalls = 0
  const messages = new Promise(resolve => { releaseMessages = resolve })
  s.w.LSB.register({ id: 'test-topic-message-wait', name: 'Topic message wait', version: '1.0.0', permissions: ['events'] }, api => {
    api.handle('unread-sentinel:debug', async () => {
      if (++messageCalls === 1) await messages
      return { inbox: () => [] }
    })
  })
  t.after(() => releaseMessages())
  s.serve(topic(floor(1) + floor(2)))
  const oldPoll = s.feed.pollOnce()
  assert.ok(await until(() => messageCalls === 1))
  const next = new s.w.DOMParser().parseFromString(topic(floor(101), 1, 2), 'text/html')
  s.w.document.querySelector('.main-panel').innerHTML = next.querySelector('.main-panel').innerHTML
  s.serve(url => topic(floor(100 + Number(url.searchParams.get('p') || 1)), 6, 2))
  s.w.history.pushState({}, '', '/topic/2')
  s.w.dispatchEvent(new s.w.PopStateEvent('popstate'))
  await s.feed.pollOnce()
  assert.equal(s.feed.baseline().pages, 4)
  assert.equal(s.feed.baseline().targetPages, 6)
  releaseMessages()
  assert.equal(await oldPoll, 0)
  assert.ok(await until(() => s.feed.baseline().pages === 6, 3000),
    'the replacement topic must finish its scheduled catchup without waiting for the 300-second poll')
  assert.deepEqual(s.calls.filter(href => new URL(href).pathname === '/topic/2')
    .map(href => Number(new URL(href).searchParams.get('p') || 1)), [1, 2, 3, 4, 4, 5, 6])
  s.feed.load()
  assert.deepEqual([...s.w.document.querySelectorAll('li.post-entry')].map(el => el.id),
    ['post-101', 'post-102', 'post-103', 'post-104', 'post-105', 'post-106'])
  assert.equal(s.feed.lastErr(), null)
})

test('disabling live-feed cancels a held poll without restarting or reporting an error', async t => {
  const s = await boot(t)
  let release
  s.serve(() => new Promise(resolve => { release = resolve }))
  t.after(() => release?.(list(row(11))))
  const poll = s.feed.pollOnce()
  assert.ok(await until(() => s.calls.length === 1))
  s.w.LSB.disable('live-feed')
  assert.equal(s.inits[0].signal.aborted, true)
  assert.equal(await poll, 0)
  release(list(row(11)))
  s.visible(true)
  s.w.dispatchEvent(new s.w.Event('online'))
  await tick(100)
  assert.equal(s.calls.length, 1)
  assert.equal(s.feed.mode(), null)
  assert.equal(s.feed.nextAt(), null)
  assert.equal(s.feed.lastErr(), null)
  assert.equal(s.w.document.querySelector('a[href="/topic/11"]'), null)
})

test('pending replies survive later polling pages and notify only once per ID', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1' })
  s.serve(topic(floor(1) + floor(2)))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 1)
  const notices = () => [...s.w.document.querySelectorAll('.lsb-toast')].filter(el => el.textContent.includes('发现')).length
  const count = notices()
  await s.feed.pollOnce()
  assert.equal(notices(), count, 'unchanged pending replies must not notify again')
  s.serve(topic(floor(3)))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 2, 'a later page must not replace the previously queued reply')
  s.feed.load()
  assert.deepEqual([...s.w.document.querySelectorAll('li.post-entry')].map(el => el.id), ['post-1', 'post-2', 'post-3'])
})

test('reply catchup fetches consecutive pages without jumping to the newest page', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1' })
  s.serve(url => topic(floor(Number(url.searchParams.get('p') || 1)), 6))
  await s.feed.pollOnce()
  assert.deepEqual(s.calls.map(url => Number(new URL(url).searchParams.get('p') || 1)), [1, 2, 3, 4])
  await s.feed.pollOnce()
  s.feed.load()
  assert.deepEqual([...s.w.document.querySelectorAll('li.post-entry')].map(el => el.id), ['post-1', 'post-2', 'post-3', 'post-4', 'post-5', 'post-6'])
})

test('pending topics notify once and keep the continuation action after a partial automatic insert', async t => {
  const s = await boot(t, { config: { autoInsert: true, maxInsert: 1 } })
  Object.defineProperty(s.w, 'scrollY', { configurable: true, value: 600 })
  s.serve(list(row(13) + row(12) + row(11) + row(10)))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 2)
  assert.match(s.feed.bannerText(), /继续加载/, 'return-to-top must not overwrite the remaining-load action')
  s.feed.clickBanner()
  assert.equal(s.feed.pending(), 1)
  s.feed.clickBanner()
  assert.deepEqual([...s.w.document.querySelectorAll('a.post-title')].map(el => el.getAttribute('href')), ['/topic/13', '/topic/12', '/topic/11', '/topic/10'])
})

test('unchanged manual list updates do not repeat discovery toasts', async t => {
  const s = await boot(t)
  s.serve(list(row(11) + row(10)))
  await s.feed.pollOnce()
  const count = s.w.document.querySelectorAll('.lsb-toast').length
  await s.feed.pollOnce()
  assert.equal(s.w.document.querySelectorAll('.lsb-toast').length, count)
})

test('hot discussions actually fetch and offer a new topic', async t => {
  const s = await boot(t, { path: '/hot_discussions' })
  s.serve(list(row(11) + row(10)))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 1)
  assert.equal(s.calls.length, 1)
})

test('followed-topic stream polls the same filter and offers new topics', async t => {
  const s = await boot(t, { path: '/index.php?sort=following&follow_view=topics&follow_uid=1' })
  s.serve(list(row(11) + row(10)))
  await s.feed.pollOnce()
  assert.equal(s.feed.mode(), 'list')
  assert.equal(s.feed.pending(), 1)
  assert.equal(s.calls.length, 1)
  assert.equal(new URL(s.calls[0]).search, '?sort=following&follow_view=topics&follow_uid=1')
})

for (const view of ['following', 'followers']) {
  for (const rows of ['', '<li class="post-item user-follow-user-item"><a class="user-follow-user-name" href="/user/1">User</a></li>']) {
    test(`${view} user list ${rows ? 'with users' : 'when empty'} does not start topic polling`, async t => {
      const s = await boot(t, { path: `/index.php?sort=following&follow_view=${view}&follow_uid=1`, html: list(rows) })
      await s.feed.pollOnce()
      assert.equal(s.feed.mode(), null)
      assert.equal(s.calls.length, 0)
      assert.equal(s.feed.pending(), 0)
      assert.equal(s.w.document.querySelector('.lsb-live-banner'), null)
    })
  }
}

test('social list returned by the server cannot create pending topics', async t => {
  const s = await boot(t, { path: '/index.php?sort=following' })
  s.serve(list('<li class="post-item user-follow-user-item"><a class="post-title" href="/user/11">User</a></li>'))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 0)
  assert.equal(s.w.document.querySelector('.user-follow-user-item'), null)
})

test('a stale user row on a home route never starts topic polling', async t => {
  const s = await boot(t, { html: list('<li class="post-item user-follow-user-item"><a class="post-title" href="/user/1">User</a></li>') })
  await s.feed.pollOnce()
  assert.equal(s.feed.mode(), null)
  assert.equal(s.calls.length, 0)
})

for (const href of ['https://example.org/topic/12', '/topic/0', '/topic/9007199254740992', '/topic/12/edit']) {
  test(`invalid topic row ${href} never becomes pending content`, async t => {
    const s = await boot(t)
    s.serve(list(`<li class="post-item"><a class="post-title" href="${href}">Invalid</a></li>` + row(10)))
    await s.feed.pollOnce()
    assert.equal(s.feed.pending(), 0)
    assert.equal(s.feed.baseline().seen, 1)
  })
}

test('incremental non-topic rows never advance the topic baseline', async t => {
  const s = await boot(t)
  const ul = s.w.document.querySelector('ul.post-list')
  ul.insertAdjacentHTML('beforeend', '<li class="post-item"><a class="post-title" href="https://example.org/topic/99">External</a></li>')
  await tick(80)
  assert.equal(s.feed.baseline().seen, 1)
})

test('returning to foreground and online coalesce into a fresh check', async t => {
  const s = await boot(t, { config: { jitterMs: 0, pollSec: 300, bgSec: 300 } })
  assert.ok(await until(() => s.feed.role() === 'leader' && s.calls.length > 0))
  await s.feed.pollOnce()
  s.visible(false)
  s.serve(list(row(11) + row(10)))
  const before = s.calls.length
  s.visible(true)
  for (let i = 0; i < 4; i++) s.w.dispatchEvent(new s.w.Event('online'))
  assert.ok(await until(() => s.feed.pending() === 1), 'foreground event should not wait 300 seconds')
  await tick(250)
  assert.equal(s.calls.length, before + 1, 'event burst must issue one request')
})

test('same-stream follower receives new replies without issuing its own GET', async t => {
  const channel = wire()
  const options = { html: topic(), path: '/topic/1', config: { jitterMs: 0, pollSec: 1 }, channel }
  const a = await boot(t, options)
  assert.ok(await until(() => a.feed.role() === 'leader'))
  await a.feed.pollOnce()
  const b = await boot(t, options)
  assert.ok(await until(() => b.feed.role() === 'follower'))
  const before = b.calls.length
  a.serve(topic(floor(1) + floor(2)))
  await a.feed.pollOnce()
  assert.ok(await until(() => b.feed.pending() === 1), 'leader snapshot should reach the follower')
  b.feed.load()
  assert.ok(b.w.document.getElementById('post-2'))
  assert.equal(b.calls.length, before)
})

test('different topic streams both continue polling', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 0, pollSec: 1 }, channel })
  assert.ok(await until(() => a.feed.role() === 'leader'))
  const b = await boot(t, { html: topic(floor(1), 1, 2), path: '/topic/2', config: { jitterMs: 0, pollSec: 1 }, channel })
  b.serve(topic(floor(1) + floor(3), 1, 2))
  assert.ok(await until(() => b.feed.pending() === 1, 2500), 'a leader reading another topic cannot suppress this topic')
  assert.equal(a.feed.pending(), 0, 'different-stream snapshots must not leak')
})

test('cached follower catches its previous last-page tail before accepting a newer page', async t => {
  const channel = wire()
  const a = await boot(t, { html: topic(floor(1) + floor(2), 2), path: '/topic/1', config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => a.feed.role() === 'leader'))
  await a.feed.pollOnce()
  const b = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => b.feed.role() === 'follower'))
  const response = url => topic(Number(url.searchParams.get('p') || 1) === 1 ? floor(1) + floor(2) : floor(3), 2)
  a.serve(response)
  b.serve(response)
  await a.feed.pollOnce()
  assert.ok(await until(() => b.feed.pending() === 2), 'catchup must preserve both the old-page tail and new page')
  b.feed.load()
  assert.deepEqual([...b.w.document.querySelectorAll('li.post-entry')].map(el => el.id), ['post-1', 'post-2', 'post-3'])
})

test('list aliases share snapshots and a cached follower asks the leader to recheck', async t => {
  const channel = wire()
  const a = await boot(t, { config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => a.feed.role() === 'leader'))
  await a.feed.pollOnce()
  const b = await boot(t, { path: '/index.php', config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => b.feed.role() === 'follower'))
  a.serve(list(row(11) + row(10)))
  b.serve(list(row(11) + row(10)))
  const before = b.calls.length
  b.w.LSB.bus.emit('spa:view-restored', { href: '/index.php', live: false })
  assert.ok(await until(() => b.feed.pending() === 1))
  assert.equal(b.calls.length, before, 'same-stream restore must share the leader result')
})

test('queued foreground wake cannot swallow a subsequent cache-restore wake', async t => {
  const channel = wire()
  const a = await boot(t, { config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => a.feed.role() === 'leader'))
  await a.feed.pollOnce()
  const b = await boot(t, { config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => b.feed.role() === 'follower'))
  a.serve(list(row(11) + row(10)))
  b.visible(true)
  b.w.LSB.bus.emit('spa:view-restored', { href: '/', live: false })
  assert.ok(await until(() => b.feed.pending() === 1))
})

test('re-enabled publisher delivers updates even when its sequence starts over', async t => {
  const channel = wire()
  const a = await boot(t, { config: { jitterMs: 0 }, channel })
  assert.ok(await until(() => a.feed.role() === 'leader'))
  const b = await boot(t, { config: { jitterMs: 20000 }, channel })
  assert.ok(await until(() => b.feed.role() === 'follower'))
  for (let i = 0; i < 5; i++) await a.feed.pollOnce()
  a.w.LSB.disable('live-feed')
  a.serve(list(row(11) + row(10)))
  a.w.LSB.enable('live-feed')
  assert.ok(await until(() => b.feed.pending() === 1, 1500), 'a new publisher incarnation cannot be rejected as an old sequence')
})

test('large reply gaps continue in bounded batches without waiting a full polling interval', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 0, pollSec: 300 } })
  assert.ok(await until(() => s.feed.role() === 'leader'))
  await s.feed.pollOnce()
  s.serve(url => topic(floor(Number(url.searchParams.get('p') || 1)), 6))
  await s.feed.pollOnce()
  assert.ok(await until(() => s.feed.pending() === 5, 3000), 'bounded catchup should continue before the 300-second ordinary timer')
})

test('failed catchup keeps successful earlier replies and retries the failed page', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1' })
  s.serve(url => {
    if (Number(url.searchParams.get('p') || 1) === 2) throw new Error('temporary failure')
    return topic(floor(1) + floor(2), 2)
  })
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 1)
  assert.equal(s.feed.baseline().pages, 1)
  s.serve(url => topic(Number(url.searchParams.get('p') || 1) === 1 ? floor(1) + floor(2) : floor(3), 2))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 2)
})

test('dropped intermediate broadcasts trigger bounded catchup rather than skipping pages', async t => {
  const channel = wire()
  channel.drop = msg => msg.event === 'page' && /[?&]p=[23](?:&|$)/.test(msg.payload.path)
  const options = { html: topic(), path: '/topic/1', config: { jitterMs: 0, pollSec: 300 }, channel }
  const a = await boot(t, options)
  assert.ok(await until(() => a.feed.role() === 'leader'))
  await a.feed.pollOnce()
  const b = await boot(t, options)
  assert.ok(await until(() => b.feed.role() === 'follower'))
  const response = url => topic(floor(Number(url.searchParams.get('p') || 1)), 4)
  a.serve(response)
  b.serve(response)
  await a.feed.pollOnce()
  assert.ok(await until(() => b.feed.pending() === 3))
  b.feed.load()
  assert.deepEqual([...b.w.document.querySelectorAll('li.post-entry')].map(el => el.id), ['post-1', 'post-2', 'post-3', 'post-4'])
})

test('event-driven list insertion retains a visible entry for content inserted above the viewport', async t => {
  const s = await boot(t, { config: { autoInsert: true } })
  Object.defineProperty(s.w, 'scrollY', { configurable: true, value: 600 })
  s.visible(false)
  s.serve(list(row(11) + row(10)))
  await s.feed.pollOnce()
  assert.equal(s.feed.pending(), 1)
  s.visible(true)
  assert.equal(s.feed.pending(), 0)
  assert.ok(s.feed.bannerVisible())
  assert.match(s.feed.bannerText(), /回到顶部/)
})

test('catchup stops when the server reduces the total page count', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1', config: { jitterMs: 0, pollSec: 300 } })
  assert.ok(await until(() => s.feed.role() === 'leader'))
  await s.feed.pollOnce()
  s.serve(url => topic(floor(Number(url.searchParams.get('p') || 1)), 6))
  await s.feed.pollOnce()
  s.serve(topic(floor(4), 4))
  await s.feed.pollOnce()
  const before = s.calls.length
  await tick(1300)
  assert.equal(s.calls.length, before, 'a smaller verified total must end fast catchup')
})

test('partial list continuation preserves the already inserted node without removing it', async t => {
  const s = await boot(t, { config: { maxInsert: 1 } })
  s.serve(list(row(12) + row(11) + row(10)))
  await s.feed.pollOnce()
  s.feed.load()
  const first = s.w.document.querySelector('a[href="/topic/12"]').closest('li')
  const removed = []
  const observer = new s.w.MutationObserver(records => records.forEach(record => removed.push(...record.removedNodes)))
  observer.observe(first.parentNode, { childList: true })
  s.feed.load()
  await tick()
  observer.disconnect()
  assert.ok(!removed.includes(first), 'later batch must not detach already visible posts')
})

test('explicit reply load clears earlier automatic targets before the next update', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1', config: { autoInsert: true } })
  const targets = []
  s.w.Element.prototype.scrollIntoView = function () { targets.push(this.id) }
  s.serve(topic(floor(1) + floor(2)))
  await s.feed.pollOnce()
  s.visible(false)
  s.serve(topic(floor(1) + floor(2) + floor(3)))
  await s.feed.pollOnce()
  s.feed.clickBanner()
  s.visible(true)
  s.serve(topic(floor(1) + floor(2) + floor(3) + floor(4)))
  await s.feed.pollOnce()
  s.feed.clickBanner()
  assert.deepEqual(targets, ['post-3', 'post-4'])
})

test('new-content entry is keyboard accessible and explicit reply loading targets the first new floor', async t => {
  const s = await boot(t, { html: topic(), path: '/topic/1' })
  const targets = []
  s.w.Element.prototype.scrollIntoView = function () { targets.push(this.id) }
  s.serve(topic(floor(1) + floor(2)))
  await s.feed.pollOnce()
  const action = s.w.document.querySelector('.lsb-live-banner button') || s.w.document.querySelector('button.lsb-live-banner')
  assert.ok(action, 'entry must use a native keyboard-accessible button')
  action.click()
  assert.deepEqual(targets, ['post-2'])
})

test('disabled plugin cannot be restarted through old polling or event callbacks', async t => {
  const s = await boot(t)
  await s.feed.pollOnce()
  s.w.LSB.disable('live-feed')
  const before = s.calls.length
  await s.feed.pollOnce()
  s.visible(true)
  s.w.dispatchEvent(new s.w.Event('online'))
  await tick(100)
  assert.equal(s.feed.mode(), null)
  assert.equal(s.calls.length, before)
})

test('bulk reply highlights perform at most one layout flush per batch and keep row identity', async t => {
  const s = await boot(t, { html: list(row(10) + row(11) + row(12)) })
  const rows = [...s.w.document.querySelectorAll('li.post-item')]
  let reads = 0
  const descriptor = Object.getOwnPropertyDescriptor(s.w.HTMLElement.prototype, 'offsetWidth')
  Object.defineProperty(s.w.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() {
    reads++
    return descriptor.get.call(this)
  } })
  for (const replies of [1, 2]) {
    reads = 0
    s.serve(list(row(10, replies) + row(11, replies) + row(12, replies)))
    await s.feed.pollOnce()
    assert.equal(s.feed.lastBumped(), 3)
    assert.deepEqual([...s.w.document.querySelectorAll('li.post-item')], rows)
    assert.ok(rows.every(el => el.classList.contains('lsb-live-bumped')))
    assert.deepEqual(rows.map(el => el.querySelector('.post-meta span:last-child').textContent), [String(replies), String(replies), String(replies)])
    assert.ok(reads <= 1, `a batch must not force layout once per updated row (got ${reads})`)
  }
})

for (const insert of [false, true]) {
  test(`identity lookup avoids reparsing stable row metadata during ${insert ? 'insertion and anchor correction' : 'reply updates'}`, async t => {
    const rows = replies => Array.from({ length: 20 }, (_, i) => row(100 + i, replies)).join('')
    let tracking = false
    let stable = new Set()
    let stableParses = 0
    let remoteParses = 0
    let winDoc = null
    const s = await boot(t, {
      html: list(rows(0)),
      config: { autoInsert: true },
      onListItem(el) {
        if (!tracking) return
        if (stable.has(el)) stableParses++
        else if (el.ownerDocument !== winDoc && el.matches('li.post-item')) remoteParses++
      },
    })
    await tick(20)
    winDoc = s.w.document
    const ul = s.w.document.querySelector('ul.post-list')
    stable = new Set(ul.children)
    tracking = true
    let moved = 0
    Object.defineProperty(s.w, 'scrollY', { configurable: true, get: () => 600 + moved })
    s.w.scrollBy = (_x, y) => { moved += y }
    for (const el of stable) el.getBoundingClientRect = () => {
      const top = (ul.children.length > 20 ? 160 : 100) - moved
      return { top, bottom: top + 100 }
    }
    s.serve(list(insert ? row(120) + rows(0) : rows(1)))
    await s.feed.pollOnce()
    if (insert) {
      assert.ok(await until(() => s.feed.anchorFrames() > 0))
      await tick(200)
      assert.equal(moved, 60)
      assert.equal(ul.children.length, 21)
    } else {
      assert.equal(s.feed.lastBumped(), 20)
      assert.ok([...stable].every(el => el.querySelector('.post-meta span:last-child').textContent === '1'))
    }
    assert.ok(remoteParses >= (insert ? 21 : 20), 'fetched rows still need full freshness parsing')
    assert.equal(stableParses, 0, 'ID-only lookup must not parse unrelated badges, author, forum, or freshness metadata')
    assert.ok([...stable].every(el => el.parentElement === ul))
  })
}

test('repeated highlights replace their cleanup timer and disposal clears detached rows', async t => {
  const s = await boot(t)
  const timers = new Set()
  const set = s.w.setTimeout.bind(s.w)
  const clear = s.w.clearTimeout.bind(s.w)
  s.w.setTimeout = (fn, delay, ...args) => {
    const id = set(() => { timers.delete(id); fn(...args) }, delay)
    if (delay === 2600) timers.add(id)
    return id
  }
  s.w.clearTimeout = id => { timers.delete(id); clear(id) }
  for (const replies of [1, 2, 3]) {
    s.serve(list(row(10, replies)))
    await s.feed.pollOnce()
    assert.equal(timers.size, 1, 'one row must retain only its latest cleanup timer')
  }
  const target = s.w.document.querySelector('li.post-item')
  target.remove()
  s.w.LSB.disable('live-feed')
  assert.equal(timers.size, 0, 'disposal cancels every retained highlight timer')
  assert.equal(target.classList.contains('lsb-live-bumped'), false, 'cached detached rows cannot keep an orphaned highlight')
})

test('a second reply update keeps highlighting until its own expiration', async t => {
  const s = await boot(t)
  s.serve(list(row(10, 1)))
  await s.feed.pollOnce()
  await tick(1500)
  s.serve(list(row(10, 2)))
  await s.feed.pollOnce()
  await tick(1250)
  const target = s.w.document.querySelector('li.post-item')
  assert.equal(target.classList.contains('lsb-live-bumped'), true, 'the previous timer must not erase the newer highlight')
  assert.ok(await until(() => !target.classList.contains('lsb-live-bumped'), 2000))
})

test('read-mark can suppress already-read highlights after every row is updated', async t => {
  const s = await boot(t, { html: list(row(10) + row(11)) })
  const first = s.w.document.querySelector('li.post-item')
  s.w.LSB.bus.on('live-feed:list-row-updated', ({ id }) => {
    if (id === 10) first.classList.remove('lsb-live-bumped')
  }, { owner: 'test-read-mark' })
  s.serve(list(row(10, 1) + row(11, 1)))
  await s.feed.pollOnce()
  assert.equal(first.classList.contains('lsb-live-bumped'), false)
  assert.equal(first.nextElementSibling.classList.contains('lsb-live-bumped'), true)
})

test('disposal during a row notification stops the remaining highlight batch', async t => {
  const s = await boot(t, { html: list(row(10) + row(11)) })
  const notified = []
  s.w.LSB.bus.on('live-feed:list-row-updated', ({ id }) => {
    notified.push(id)
    s.w.LSB.disable('live-feed')
  }, { owner: 'test-dispose-during-bump' })
  s.serve(list(row(10, 1) + row(11, 1)))
  await s.feed.pollOnce()
  assert.equal(s.feed.mode(), null)
  assert.deepEqual(notified, [10], 'a synchronous disposer must stop subsequent notifications')
  assert.equal(s.w.document.querySelectorAll('.lsb-live-bumped').length, 0)
  assert.equal(s.w.document.querySelectorAll('.lsb-live-banner').length, 0)
})

test('batch lifecycle checks do not rescan the list outlet once per row', async t => {
  const counts = []
  for (const size of [1, 20]) {
    const rows = replies => Array.from({ length: size }, (_, i) => row(100 + i, replies)).join('')
    const s = await boot(t, { html: list(rows(0)) })
    const query = s.w.document.querySelectorAll.bind(s.w.document)
    let scans = 0
    s.w.document.querySelectorAll = selector => {
      if (selector.includes('#lsb-shell-window-content')) scans++
      return query(selector)
    }
    s.serve(list(rows(1)))
    await s.feed.pollOnce()
    assert.equal(s.feed.lastBumped(), size)
    counts.push(scans)
  }
  assert.equal(counts[1], counts[0], 'full outlet scans must be constant per batch')
})

test('a synchronous URL change during notification stops the old batch before route events arrive', async t => {
  const s = await boot(t, { html: list(row(10) + row(11)) })
  const notified = []
  s.w.LSB.bus.on('live-feed:list-row-updated', ({ id }) => {
    notified.push(id)
    s.w.history.pushState({}, '', '/forum/4')
  }, { owner: 'test-route-during-bump' })
  s.serve(list(row(10, 1) + row(11, 1)))
  await s.feed.pollOnce()
  assert.deepEqual(notified, [10])
  assert.equal(s.w.document.querySelectorAll('li.post-item')[1].classList.contains('lsb-live-bumped'), false)
  assert.equal(s.w.document.querySelectorAll('.lsb-live-banner').length, 0)
})

test('a same-URL outlet replacement during notification stops the detached batch', async t => {
  const s = await boot(t, { html: list(row(10) + row(11)) })
  const oldList = s.w.document.querySelector('ul.post-list')
  const notified = []
  s.w.LSB.bus.on('live-feed:list-row-updated', ({ id }) => {
    notified.push(id)
    const nextList = s.w.document.createElement('ul')
    nextList.className = 'post-list'
    nextList.innerHTML = row(12)
    oldList.replaceWith(nextList)
    s.w.LSB.bus.emit('route:changed', { type: 'home' })
  }, { owner: 'test-outlet-during-bump' })
  s.serve(list(row(10, 1) + row(11, 1)))
  await s.feed.pollOnce()
  assert.deepEqual(notified, [10])
  assert.equal(oldList.querySelectorAll('.lsb-live-bumped').length, 0)
  assert.equal(s.w.document.querySelectorAll('.lsb-live-bumped').length, 0)
})
