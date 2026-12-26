/** 已读置灰：帖子页标记 / 列表上色与未读角标 / 无限滚动新增条目 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
const baseCode = readFileSync(new URL('../dist/linuxsb-base.user.js', import.meta.url), 'utf8')
const PLUG = (n) => readFileSync(new URL(`../plugins/${n}`, import.meta.url), 'utf8')
const homeHtml = readFileSync(new URL('./fixtures/home.html', import.meta.url), 'utf8')
const topicHtml = readFileSync(new URL('./fixtures/topic1.html', import.meta.url), 'utf8')
function makeSite(html, url, preload = {}) {
  const dom = new JSDOM(html, { url: 'https://linux.sb' + url, runScripts: 'outside-only' })
  const w = dom.window; w.unsafeWindow = w; w.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0)
  w.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10)); w.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
  for (const [k, v] of Object.entries(preload)) w.localStorage.setItem(k, JSON.stringify(v))
  const tick = (ms) => new Promise((r) => setTimeout(r, ms))
  async function until(fn, ms = 2000, step = 20) {
    const end = Date.now() + ms
    for (;;) {
      let ok = false
      try {
        ok = fn()
      } catch {
        /* keep polling */
      }
      if (ok) return true
      if (Date.now() > end) return false
      await tick(step)
    }
  }
  return { w, tick, until }
}
async function loadBase(w, ...plugins) {
  w.eval(baseCode)
  for (const code of plugins) w.eval(code)
  await new Promise((r) => setTimeout(r, 30))
}
/** 与 parseListItem 相同的启发式：取 post-meta 里最后一个纯数字 span */
function itemInfo(w, index) {
  const li = w.document.querySelectorAll('ul.post-list > li.post-item')[index]; const a = li.querySelector('a.post-title')
  const id = Number(a.getAttribute('href').match(/\/topic\/(\d+)/)[1])
  const stamp = li.querySelector('span[data-performance-time]')
  const num = (s) => Number(String(s).replace(/,/g, ''))
  const text = (el) => (el ? el.textContent.trim() : '')
  const counts = [...li.querySelectorAll('.post-meta span')].map(text).filter((t) => /^\d[\d,]*$/.test(t)).map(num)
  return { id, lastTs: stamp ? Number(stamp.getAttribute('data-performance-time')) : 0, replies: counts.length ? counts[counts.length - 1] : null, li }
}
/* ─────────── 标记侧 ─────────── */
test('已读置灰：帖子页打开即记录水位线与回复数', async () => {
  const { w } = makeSite(topicHtml, '/topic/1')
  await loadBase(w, PLUG('read-mark.user.js')); const dbg = await w.LSB.bus.request('read-mark:debug'); assert.equal(dbg.seen(1), true, '访问即标记')
  // 回复数应等于 stats 的第二个数字（浏览/回复），从夹具动态求期望值
  const text = (el) => el.textContent.trim()
  const stats = [...w.document.querySelectorAll('.post-content-stats span')].map(text).filter((t) => /^\d[\d,]*$/.test(t))
    .map((t) => Number(t.replace(/,/g, '')))
  const rec = dbg.rec(1)
  assert.equal(rec.r, stats[1], `回复数 ${rec.r} 应为页面回复统计 ${stats[1]}`)
  assert.ok(rec.w > 0 && rec.w <= Date.now() / 1000 + 5, '水位线是楼层时间戳')
})
/* ─────────── 上色侧 ─────────── */
test('已读置灰：看过的帖子只置灰，不再挂未读角标（站点自己有未读）', async () => {
  const probe = makeSite(homeHtml, '/'); const a = itemInfo(probe.w, 0); const b = itemInfo(probe.w, 1); const c = itemInfo(probe.w, 2)
  const marks = {
    [a.id]: { ts: Date.now(), w: a.lastTs, r: a.replies },
    [b.id]: { ts: Date.now(), w: b.lastTs - 1000, r: b.replies == null ? null : b.replies - 3 },
    [c.id]: { ts: Date.now(), w: c.lastTs - 1000, r: null },
  }
  const { w, until } = makeSite(homeHtml, '/', { 'lsb_base:read-mark:marks': marks })
  await loadBase(w, PLUG('read-mark.user.js')); const liOf = (i) => w.document.querySelectorAll('ul.post-list > li.post-item')[i]
  await until(() => liOf(0).classList.contains('lsb-seen')); assert.ok(liOf(0).classList.contains('lsb-seen'), 'A 置灰')
  assert.ok(liOf(1).classList.contains('lsb-seen'), 'B 有新回复也只置灰'); assert.ok(liOf(2).classList.contains('lsb-seen'), 'C 只置灰')
  assert.equal(w.document.querySelectorAll('.lsb-read-badge').length, 0, '不再显示未读/新回复角标')
  assert.equal(liOf(3).classList.contains('lsb-seen'), false, '未看过的条目保持原样')
})
test('已读置灰：无限滚动新增的条目也会被上色', async () => {
  const probe = makeSite(homeHtml, '/'); const a = itemInfo(probe.w, 0)
  const marks = { [a.id]: { ts: Date.now(), w: a.lastTs - 5000, r: (a.replies ?? 0) + 0 } }
  const { w, until } = makeSite(homeHtml, '/', { 'lsb_base:read-mark:marks': marks })
  await loadBase(w, PLUG('read-mark.user.js'))
  // 模拟站点无限滚动追加一个"同一帖子的更后列表项"，回复数多了 6 条
  const ul = w.document.querySelector('ul.post-list'); const li = w.document.createElement('li'); li.className = 'post-item'
  li.innerHTML =
    `<div class="post-body"><div class="post-title-row">` +
    `<a class="post-title" href="/topic/${a.id}">同帖后加载</a></div>` +
    `<div class="post-meta"><span data-performance-time="${a.lastTs}"></span><span>${(a.replies || 0) + 6}</span></div></div>`
  ul.appendChild(li); const ok = await until(() => li.classList.contains('lsb-seen')); assert.ok(ok, '新增条目被置灰')
  assert.equal(li.querySelector('.lsb-read-badge'), null, '无限滚动条目也不挂未读角标')
})
test('已读置灰：站点自带未读标记保留，我们不再叠角标', async () => {
  const probe = makeSite(homeHtml, '/'); const a = itemInfo(probe.w, 0)
  const marks = {
    [a.id]: { ts: Date.now(), w: a.lastTs - 1000, r: Math.max(0, (a.replies ?? 0) - 3) },
    4242: { ts: Date.now(), w: 1, r: 0 },
  }
  const { w, until } = makeSite(homeHtml, '/', { 'lsb_base:read-mark:marks': marks })
  await loadBase(w, PLUG('read-mark.user.js')); const liOf = (i) => w.document.querySelectorAll('ul.post-list > li.post-item')[i]
  assert.ok(await until(() => liOf(0).classList.contains('lsb-seen')), 'A 置灰'); assert.equal(liOf(0).querySelector('.lsb-read-badge'), null)
  assert.equal(w.document.querySelectorAll('.lsb-read-badge').length, 0); const ul = w.document.querySelector('ul.post-list')
  const hot = w.document.createElement('li'); hot.className = 'post-item'
  hot.innerHTML =
    '<div class="post-body"><div class="post-title-row">' +
    '<span class="topic-badge pinned">置顶</span>' +
    '<a class="post-title" href="/topic/4242">超长标题</a>' +
    '<a class="unread-topic-notice" href="/topic/4242">未读</a></div>' +
    '<div class="post-meta"><span data-performance-time="1"></span><span>150</span></div></div>'
  ul.appendChild(hot); await until(() => hot.classList.contains('lsb-seen')); assert.ok(hot.querySelector('a.unread-topic-notice'), '站点原生未读标记还在')
  assert.equal(hot.querySelector('.lsb-read-badge'), null, '不再叠自己的未读角标')
})
test('已读置灰：列表点进帖子再回来，软导航也要记账并置灰', async () => {
  const probe = makeSite(homeHtml, '/'); const a = itemInfo(probe.w, 0)
  const { w, tick, until } = makeSite(homeHtml, '/')
  await loadBase(w, PLUG('read-mark.user.js'))
  const li = () => [...w.document.querySelectorAll('ul.post-list > li.post-item')].find((el) =>
    el.querySelector(`a.post-title[href="/topic/${a.id}"]`),
  )
  assert.equal(li()?.classList.contains('lsb-seen'), false, '没点进去之前不应置灰')
  w.history.pushState({}, '', `/topic/${a.id}`)
  w.dispatchEvent(new w.PopStateEvent('popstate')); await tick(30); w.history.pushState({}, '', '/')
  w.dispatchEvent(new w.PopStateEvent('popstate')); assert.ok(await until(() => li()?.classList.contains('lsb-seen')), '壳内跳进帖子再回列表，该帖应记已读并置灰')
  const dbg = await w.LSB.bus.request('read-mark:debug'); assert.equal(dbg.seen(a.id), true)
})
test('已读置灰：debug RPC 的 forget/clear 生效', async () => {
  const marks = { 999: { ts: Date.now(), w: 100, r: 5 }, 998: { ts: Date.now(), w: 90, r: 4 } }
  const { w } = makeSite(homeHtml, '/', { 'lsb_base:read-mark:marks': marks })
  await loadBase(w, PLUG('read-mark.user.js')); const dbg = await w.LSB.bus.request('read-mark:debug'); assert.equal(dbg.seen(999), true)
  dbg.forget(999); assert.equal(dbg.seen(999), false, 'forget 后不再视为看过'); assert.equal(dbg.seen(998), true, '不影响其它记录'); dbg.clear()
  assert.equal(Object.keys(dbg.all()).length, 0, 'clear 清空全部')
})
const responseRow = (id, replies = 0, href = `/topic/${id}`) => `<li class="post-item"><a class="post-title" href="${href}">Topic ${id}</a><a class="unread-topic-notice" href="/topic/${id}">Unread</a><div class="post-meta"><span data-performance-time="${1800000000 + id}"></span><span>${replies}</span></div></li>`
const responseList = rows => `<!doctype html><main class="main-panel"><ul class="post-list">${rows}</ul></main>`
async function responseSite(t, rows, marks = {}) {
  const { w, tick, until } = makeSite(responseList(rows), '/', {
    'lsb_base:read-mark:marks': marks,
    'lsb_base:live-feed:__config': { jitterMs: 600000, autoInsert: false },
  })
  t.after(() => { w.LSB?.disable('live-feed'); w.LSB?.disable('read-mark'); w.LSB?.__core?.channel?.close(); w.close() }); w.eval(baseCode)
  const register = w.LSB.register; const parsed = []; const work = { markReads: 0 }
  w.LSB.register = (manifest, setup) => register(manifest, api => {
    const parse = api.parse.listItem; api.parse.listItem = li => { parsed.push(li); return parse(li) }; const get = api.store.get
    api.store.get = (key, ...args) => { if (key === 'marks') work.markReads++; return get(key, ...args) }
    return setup(api)
  })
  w.eval(PLUG('read-mark.user.js')); w.LSB.register = register; assert.ok(await until(() => w.LSB.bus.hasHandler('read-mark:debug')))
  await tick(60)
  return { w, parsed, work, tick, until, update(id) { w.LSB.bus.emit('live-feed:list-row-updated', { id }) } }
}
test('已读置灰：真实清空按钮确认后移除当前列表的旧置灰外观', async t => {
  const { w, until } = await responseSite(t, responseRow(12, 3) + responseRow(13, 4), {
    12: { ts: Date.now(), w: 0, r: 0 },
    13: { ts: Date.now(), w: 0, r: 0 },
  })
  assert.equal(w.document.querySelectorAll('.lsb-seen').length, 2); w.LSB.__core.ui.openPanel('read-mark')
  const clear = [...w.document.querySelectorAll('button')].find(button => button.textContent.includes('全部恢复原色')); assert.ok(clear); clear.click()
  const confirm = w.document.querySelector('[data-yes]'); assert.ok(confirm, 'the actual settings action requires confirmation'); confirm.click()
  assert.ok(await until(() => Object.keys(JSON.parse(w.localStorage.getItem('lsb_base:read-mark:marks'))).length === 0))
  assert.equal(w.document.querySelectorAll('.lsb-seen').length, 0, 'clearing history restores the current rows')
  assert.equal(w.document.querySelectorAll('.unread-topic-notice').length, 2, 'newer native unread notices are retained')
})
test('已读置灰：空记录初始批次只读取一次记录且跳过完整行解析', async t => {
  const rows = Array.from({ length: 200 }, (_, i) => responseRow(1000 + i)).join('')
  const { w, parsed, work } = await responseSite(t, rows)
  assert.equal(parsed.length, 0, 'no-history rows do not need metadata parsing')
  assert.equal(work.markReads, 1, 'initial synchronous painting reads one marks snapshot')
  assert.equal(w.document.querySelectorAll('.lsb-seen').length, 0); assert.equal(w.document.querySelectorAll('.unread-topic-notice').length, 200)
})
test('已读置灰：整批重涂只解析有记录的标题身份，重复行共用一次记录读取', async t => {
  const rows = responseRow(12, 5) + responseRow(12, 5, 'https://linux.sb/topic/12?p=2#post-8')
    + responseRow(123, 6) + Array.from({ length: 197 }, (_, i) => responseRow(1000 + i)).join('')
  const { w, parsed, work, tick } = await responseSite(t, rows, {
    12: { ts: Date.now(), w: 0, r: 5 },
    123: { ts: Date.now(), w: 0, r: 5 },
  })
  parsed.length = 0; work.markReads = 0; w.LSB.bus.emit('route:changed', {}); await tick(80); assert.equal(parsed.length, 3)
  assert.equal(work.markReads, 1); const items = [...w.document.querySelectorAll('li.post-item')]
  assert.ok(items.slice(0, 3).every(li => li.classList.contains('lsb-seen')))
  assert.ok(items.slice(3).every(li => !li.classList.contains('lsb-seen'))); assert.equal(items[0].querySelector('.unread-topic-notice'), null)
  assert.equal(items[1].querySelector('.unread-topic-notice'), null)
  assert.ok(items[2].querySelector('.unread-topic-notice'), 'new replies still have their native notice')
})
test('已读置灰：无限滚动同批新增行只读取一次记录并跳过无记录行', async t => {
  const { w, parsed, work, until, tick } = await responseSite(t, responseRow(12), { 20: { ts: Date.now(), w: 0, r: 5 }, })
  parsed.length = 0; work.markReads = 0; const list = w.document.querySelector('ul.post-list')
  list.insertAdjacentHTML('beforeend', responseRow(20, 5) + responseRow(20, 6)
    + Array.from({ length: 98 }, (_, i) => responseRow(1000 + i)).join(''))
  assert.ok(await until(() => list.querySelectorAll('.lsb-seen').length === 2)); await tick(0); assert.equal(parsed.length, 2)
  assert.equal(work.markReads, 1); assert.equal(list.children[1].querySelector('.unread-topic-notice'), null)
  assert.ok(list.children[2].querySelector('.unread-topic-notice'))
  assert.ok([...list.children].slice(3).every(li => !li.classList.contains('lsb-seen')))
})
test('已读置灰：定向批次重新读取外部存储修改并清理重复行的旧外观', async t => {
  const { w, parsed, work, update } = await responseSite(t, responseRow(12, 6) + responseRow(12, 6) + responseRow(123, 6))
  const items = [...w.document.querySelectorAll('li.post-item')]
  w.localStorage.setItem('lsb_base:read-mark:marks', JSON.stringify({ 12: { ts: Date.now(), w: 0, r: 5 } })); parsed.length = 0
  work.markReads = 0; update(12); assert.ok(items.slice(0, 2).every(li => li.classList.contains('lsb-seen'))); assert.equal(parsed.length, 2)
  assert.equal(work.markReads, 1, 'duplicate targets share the current synchronous snapshot')
  w.localStorage.setItem('lsb_base:read-mark:marks', '{}'); parsed.length = 0; work.markReads = 0; update(12)
  assert.equal(parsed.length, 0, 'missing records skip metadata parsing during live-feed updates too'); assert.equal(work.markReads, 1)
  assert.ok(items.every(li => !li.classList.contains('lsb-seen')), 'external removal is visible on the next event')
  assert.ok(items.every(li => li.querySelector('.unread-topic-notice')))
})
test('已读置灰：缓存列表恢复后以最新记录清理原节点外观', async t => {
  const { w, parsed, work, tick } = await responseSite(t, responseRow(12, 6), { 12: { ts: Date.now(), w: 0, r: 5 } })
  const main = w.document.querySelector('main'); const cached = main.firstElementChild
  assert.ok(cached.firstElementChild.classList.contains('lsb-seen')); cached.remove()
  main.innerHTML = `<ul class="post-list">${responseRow(123, 6)}</ul>`
  w.localStorage.setItem('lsb_base:read-mark:marks', '{}'); w.LSB.bus.emit('route:changed', {}); await tick(80)
  assert.ok(cached.firstElementChild.classList.contains('lsb-seen'), 'detached cache is not a paint target'); main.replaceChildren(cached)
  await tick(0); parsed.length = 0; work.markReads = 0; w.LSB.bus.emit('route:changed', {}); await tick(80)
  assert.equal(cached.firstElementChild.classList.contains('lsb-seen'), false); assert.equal(parsed.length, 0); assert.equal(work.markReads, 1)
})
function trackRouteTimers(w) {
  const pending = new Set(); const schedule = w.setTimeout.bind(w); const cancel = w.clearTimeout.bind(w)
  w.setTimeout = (fn, delay, ...args) => {
    const id = schedule(() => { pending.delete(id); fn(...args) }, delay)
    if (delay === 50) pending.add(id)
    return id
  }
  w.clearTimeout = id => { pending.delete(id); cancel(id) }
  return pending
}
test('已读置灰：连续路由通知合并为一次读取最新状态的重涂', async t => {
  const { w, parsed, work, tick } = await responseSite(t, responseRow(12, 5))
  const pending = trackRouteTimers(w); parsed.length = 0; work.markReads = 0
  for (let i = 0; i < 3; i++) w.LSB.bus.emit('route:changed', {})
  assert.equal(pending.size, 1, 'only one route repaint may remain scheduled')
  w.localStorage.setItem('lsb_base:read-mark:marks', JSON.stringify({ 12: { ts: Date.now(), w: 0, r: 5 } })); await tick(80)
  assert.equal(pending.size, 0); assert.equal(parsed.length, 1); assert.equal(work.markReads, 1)
  assert.ok(w.document.querySelector('li.post-item').classList.contains('lsb-seen'))
})
test('已读置灰：停用会取消等待中的路由重涂且不再读写列表', async t => {
  const { w, parsed, work, tick } = await responseSite(t, responseRow(12, 5))
  const pending = trackRouteTimers(w); parsed.length = 0; work.markReads = 0; w.LSB.bus.emit('route:changed', {}); assert.equal(pending.size, 1)
  w.LSB.disable('read-mark'); assert.equal(pending.size, 0, 'dispose cancels the actual timer')
  w.localStorage.setItem('lsb_base:read-mark:marks', JSON.stringify({ 12: { ts: Date.now(), w: 0, r: 5 } })); await tick(80)
  assert.equal(parsed.length, 0); assert.equal(work.markReads, 0)
  assert.equal(w.document.querySelector('li.post-item').classList.contains('lsb-seen'), false)
})
test('已读置灰：主标题身份不被作者、关联帖子或合集链接取代', async t => {
  const rows = responseRow(12, 5).replace('<a class="post-title"', '<a class="post-title post-author" href="/topic/123">Author</a><a class="post-title"')
    + responseRow(123, 5).replace('</li>', '<a class="post-title" href="/topic/12">Related</a></li>')
    + responseRow(12, 5, '/topic_collection/4?next=/topic/12')
    + responseRow(12, 5, '/forum/4').replace('</li>', '<a class="post-title" href="/topic/12">Related</a></li>')
  const { w } = await responseSite(t, rows, { 12: { ts: Date.now(), w: 0, r: 5 } })
  const items = [...w.document.querySelectorAll('li.post-item')]; assert.equal(items[0].classList.contains('lsb-seen'), true)
  assert.equal(items[0].querySelector('.unread-topic-notice'), null); assert.ok(items.slice(1).every(li => !li.classList.contains('lsb-seen')))
  assert.ok(items.slice(1).every(li => li.querySelector('.unread-topic-notice')))
})
test('已读置灰：回复数优先于时间水位，缺失回复数时保留时间判断', async t => {
  const { w } = await responseSite(t, responseRow(12, 5) + responseRow(13, 5) + responseRow(14, 5), {
    12: { ts: Date.now(), w: 1800000012, r: null },
    13: { ts: Date.now(), w: 1800000012, r: null },
    14: { ts: Date.now(), w: 1900000000, r: 4 },
  })
  const items = [...w.document.querySelectorAll('li.post-item')]; assert.ok(items.every(li => li.classList.contains('lsb-seen')))
  assert.equal(items[0].querySelector('.unread-topic-notice'), null); assert.ok(items[1].querySelector('.unread-topic-notice'))
  assert.ok(items[2].querySelector('.unread-topic-notice'))
})
test('已读置灰：实时流批量更新只解析受影响的行，不重复解析整个列表', async t => {
  const rows = Array.from({ length: 120 }, (_, i) => responseRow(1000 + i)).join('')
  const marks = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [1000 + i, { ts: Date.now(), w: 0, r: i ? 8 : 0 }]))
  const { w, parsed } = await responseSite(t, rows, marks)
  w.fetch = async url => ({ status: 200, ok: true, url: String(url), text: async () => responseList(
    Array.from({ length: 20 }, (_, i) => responseRow(1000 + i, 6)).join(''),
  ) })
  w.eval(PLUG('live-feed.user.js')); const feed = await w.LSB.bus.request('live-feed:debug'); parsed.length = 0; await feed.pollOnce()
  assert.equal(feed.lastBumped(), 20); assert.equal(parsed.length, 20, 'each changed row needs one full parse, not 120 scans per event')
  const items = [...w.document.querySelectorAll('li.post-item')]
  assert.ok(items[0].querySelector('.unread-topic-notice'), 'unread replies retain their native notice')
  assert.ok(items[0].classList.contains('lsb-live-bumped'))
  assert.equal(items[1].querySelector('.unread-topic-notice'), null, 'already-read replies clear their native notice')
  assert.equal(items[1].classList.contains('lsb-live-bumped'), false); assert.ok(items.every(li => li.classList.contains('lsb-seen')))
})
test('已读置灰：定向更新兼容绝对地址、分页、锚点和同帖重复行，排除相似 ID', async t => {
  const hrefs = ['/topic/12', 'https://linux.sb/topic/12?p=2', '/topic/12#post-8', '/topic/12/', '/topic/12/?p=3']
  const { w, parsed, update } = await responseSite(t,
    hrefs.map(href => responseRow(12, 5, href)).join('') + responseRow(123, 5) + responseRow(1200, 5),
    { 12: { ts: Date.now(), w: 0, r: 5 } },
  )
  const items = [...w.document.querySelectorAll('li.post-item')]
  for (const li of items) {
    li.classList.add('lsb-live-bumped')
    if (!li.querySelector('.unread-topic-notice')) li.insertAdjacentHTML('beforeend', '<a class="unread-topic-notice">Unread</a>')
  }
  parsed.length = 0; update('12'); assert.equal(parsed.length, 5, 'similar IDs must not need a full metadata parse')
  for (const li of items.slice(0, 5)) {
    assert.equal(li.querySelector('.unread-topic-notice'), null); assert.equal(li.classList.contains('lsb-live-bumped'), false)
  }
  for (const li of items.slice(5)) assert.ok(li.querySelector('.unread-topic-notice'))
})
test('已读置灰：新增行在 DOM 观察器运行前也能定向处理，缓存脱离时不被修改', async t => {
  const { w, parsed, update } = await responseSite(t, responseRow(12), { 12: { ts: Date.now(), w: 0, r: 5 } })
  const list = w.document.querySelector('ul.post-list'); const cached = list.firstElementChild
  cached.insertAdjacentHTML('beforeend', '<a class="unread-topic-notice">Cached unread</a>')
  const fragment = w.document.createDocumentFragment(); fragment.append(cached); list.insertAdjacentHTML('beforeend', responseRow(12, 5))
  parsed.length = 0; update(12); assert.equal(parsed.length, 1); assert.equal(list.querySelector('.unread-topic-notice'), null)
  assert.ok(cached.querySelector('.unread-topic-notice'), 'detached cached rows are not live targets'); list.replaceChildren(fragment)
  parsed.length = 0; update(12); assert.equal(parsed.length, 1)
  assert.equal(cached.querySelector('.unread-topic-notice'), null, 'restored node is immediately targetable')
})
test('已读置灰：正文替换后定位新行，不触碰旧行或帖子正文中的链接', async t => {
  const { w, parsed, update } = await responseSite(t, responseRow(12), { 12: { ts: Date.now(), w: 0, r: 5 } })
  const oldList = w.document.querySelector('ul.post-list')
  oldList.firstElementChild.insertAdjacentHTML('beforeend', '<a class="unread-topic-notice">Old unread</a>')
  w.document.querySelector('main').innerHTML = `<ul class="post-list">${responseRow(12, 5)}<li class="post-item post-entry"><a class="post-title" href="/topic/12">Quoted</a><a class="unread-topic-notice">Keep</a></li></ul>`
  parsed.length = 0; update(12); assert.equal(parsed.length, 1)
  assert.equal(w.document.querySelector('li.post-item:not(.post-entry) .unread-topic-notice'), null)
  assert.ok(w.document.querySelector('.post-entry .unread-topic-notice')); assert.ok(oldList.querySelector('.unread-topic-notice'))
})
test('已读置灰：无效更新 ID 不扫描列表，标题外的链接不误清当前帖子', async t => {
  const { w, parsed, update } = await responseSite(t, responseRow(123, 5), { 123: { ts: Date.now(), w: 0, r: 5 } })
  const li = w.document.querySelector('li.post-item')
  li.insertAdjacentHTML('beforeend', '<a class="post-title" href="/topic/12">Related</a><a class="unread-topic-notice">Keep</a>')
  for (const id of [null, undefined, '', 0, -1, 1.5, NaN, Infinity, '12"]', Number.MAX_SAFE_INTEGER + 1]) {
    parsed.length = 0; update(id); assert.equal(parsed.length, 0)
  }
  update(12); assert.ok(li.querySelector('.unread-topic-notice'), 'the primary title determines the row identity')
})
