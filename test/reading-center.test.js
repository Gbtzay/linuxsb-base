import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { makeDom, tick, until } from './helpers/setup.js'
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const base = read('../dist-dev/linuxsb-base.user.js')
const resume = read('../plugins/resume-reading.user.js')
const home = read('./fixtures/home.html')
const topic = read('./fixtures/topic1.html')
const key = 'lsb_base:resume-reading:positions'
const laterKey = 'lsb_base:reading-center:later'
const center = existsSync(new URL('../plugins/reading-center.user.js', import.meta.url)) ? read('../plugins/reading-center.user.js') : ''
const preview = read('../plugins/topic-preview.user.js')
const skin = read('../plugins/skin.user.js')
async function openCenter(w) {
  assert.ok(w.LSB.bus.hasHandler('reading-center:open'), '阅读中心应提供统一入口'); await w.LSB.bus.request('reading-center:open')
  assert.ok(await until(() => w.document.querySelector('[data-reading-center]')?.dataset.ready === 'true'))
  return w.document.querySelector('[data-reading-center]')
}
async function boot(t, { html = home, path = '/', preload = {}, plugins = [resume], prepare = () => {} } = {}) {
  const { w } = makeDom(html, `https://linux.sb${path}`, preload)
  Object.defineProperty(w, 'innerWidth', { configurable: true, value: 1440 })
  // jsdom has no layout: a zero-height list otherwise looks scrolled to its end.
  const list = w.document.querySelector('.main-panel > ul.post-list:not(.topic-post-list)')
  if (list) list.getBoundingClientRect = () => ({ top: 0, bottom: 100000 })
  const requests = []
  w.fetch = async (url) => {
    requests.push(String(url))
    return { ok: true, status: 200, url: String(url), text: async () => topic }
  }
  t.after(() => {
    for (const plugin of w.LSB?.info().plugins || []) w.LSB.disable(plugin.id)
    w.close()
  })
  prepare(w); w.eval(base)
  for (const code of plugins) w.eval(code)
  await tick(40)
  return { w, requests }
}
test('可用率徽章不进入稍后阅读或断点续读的持久化标题', async (t) => {
  const { w } = await boot(t, { html: topic, path: '/topic/1', plugins: [resume, center], prepare(win) {
    win.document.querySelector('.post-content-title').innerHTML = '<a href="/topic/1" style="color:red">50% 可用</a> <span class="resource_vote-rate">96.2% 可用</span>'
  } })
  const button = w.document.querySelector('[data-reading-toggle="1"]'); button.click()
  assert.equal(JSON.parse(w.localStorage.getItem(laterKey))[1].title, '50% 可用')
  assert.equal((await w.LSB.bus.request('resume-reading:get', { topicId: 1 })).title, '50% 可用')
  assert.equal(w.document.querySelector('.resource_vote-rate').textContent, '96.2% 可用')
})
test('单装阅读中心搭配旧基座时也不会保存可用率徽章', async (t) => {
  const { w } = await boot(t, { html: topic, path: '/topic/1', plugins: [], prepare(win) {
    win.document.querySelector('.post-content-title').innerHTML = '成功率 50% <span class="resource_vote-rate">96.2% 可用</span>'
  } })
  const register = w.LSB.register
  w.LSB.register = (manifest, setup) => register(manifest, api => setup({
    ...api, parse: { ...api.parse, topicTitle: undefined }, snapshot: { topic: { title: '成功率 50% 96.2% 可用' } },
  }))
  w.eval(center); assert.ok(await until(() => w.document.querySelector('[data-reading-toggle="1"]')))
  w.document.querySelector('[data-reading-toggle="1"]').click(); assert.equal(JSON.parse(w.localStorage.getItem(laterKey))[1].title, '成功率 50%')
})
test('阅读数据：首页直接读取旧断点，排序/过期过滤/安全链接且不改原存储', async (t) => {
  const now = Date.now()
  const positions = {
    12: { f: 82, p: 3, title: '多页主题', ts: now },
    9: { f: 2, p: 1, title: '较早主题', ts: now - 1000 },
    8: { f: 4, p: 1, title: '过期主题', ts: now - 121 * 864e5 },
    7: null,
    6: { f: -4, p: 'NaN', ts: now },
    evil: { f: 4, p: 1, title: '无效 ID', ts: now },
  }
  const { w, requests } = await boot(t, { preload: { [key]: positions } })
  assert.ok(w.LSB.bus.hasHandler('resume-reading:list'), '正式只读接口必须在首页可用'); const records = await w.LSB.bus.request('resume-reading:list')
  assert.deepEqual(Array.from(records, (r) => r.topicId), [12, 9]); assert.equal(records[0].href, '/topic/12?p=3&floor=82')
  assert.equal(records[0].source, 'resume-reading'); records[0].floor = 999
  assert.equal((await w.LSB.bus.request('resume-reading:get', { topicId: 12 })).floor, 82)
  assert.equal(await w.LSB.bus.request('resume-reading:get', { topicId: '../oops' }), null)
  assert.deepEqual(JSON.parse(w.localStorage.getItem(key)), positions); assert.equal(w.document.querySelector('.lsb-resume-bar'), null)
  assert.equal(requests.length, 0)
})
test('阅读数据：软跳后记录属于新帖子，首页保留查询且停用取消延迟写入', async (t) => {
  const { w } = await boot(t, { html: topic, path: '/topic/1' })
  const dbg = await w.LSB.bus.request('resume-reading:debug'); dbg.saveFloor(18)
  w.document.querySelector('.post-content-title').textContent = '第二篇的第三页'; w.history.pushState({}, '', '/topic/2?p=3')
  w.dispatchEvent(new w.PopStateEvent('popstate')); await tick(30); const next = await w.LSB.bus.request('resume-reading:debug')
  next.saveFloor(82); assert.ok(w.LSB.bus.hasHandler('resume-reading:get'), '路由切换保留查询接口')
  const first = await w.LSB.bus.request('resume-reading:get', { topicId: 1 })
  const second = await w.LSB.bus.request('resume-reading:get', { topicId: 2 }); assert.equal(first.floor, 18); assert.equal(first.page, 1)
  assert.equal(second.page, 3); assert.equal(second.title, '第二篇的第三页'); w.history.pushState({}, '', '/')
  w.dispatchEvent(new w.PopStateEvent('popstate')); assert.ok(w.LSB.bus.hasHandler('resume-reading:list'))
  assert.equal(w.document.querySelector('.lsb-resume-bar'), null); w.LSB.disable('resume-reading'); const saved = w.localStorage.getItem(key)
  w.dispatchEvent(new w.Event('scroll')); w.dispatchEvent(new w.Event('pagehide')); await tick(1250)
  assert.equal(w.localStorage.getItem(key), saved); assert.equal(w.LSB.bus.hasHandler('resume-reading:list'), false)
})
test('阅读数据：再次打开主楼刷新最近访问时间，但保留后面页的断点', async (t) => {
  const previous = Date.now() - 864e5
  const { w } = await boot(t, { html: topic, path: '/topic/1', preload: { [key]: {
    1: { f: 82, p: 3, title: '旧标题', ts: previous },
  } }, prepare(w) {
    for (const post of w.document.querySelectorAll('li.post-entry')) {
      const top = Number(post.dataset.floor || 0) <= 18 ? 100 : 1500
      post.getBoundingClientRect = () => ({ top, bottom: top + 100, width: 600, height: 100 })
    }
  } })
  const item = await w.LSB.bus.request('resume-reading:get', { topicId: 1 }); assert.equal(item.floor, 82); assert.equal(item.page, 3)
  assert.ok(item.updatedAt > previous, '最近阅读应按此次访问排序')
  assert.match(item.title, /LINUX SB上线/)
})
test('阅读中心：历史搜索、标题转义和续读地址只依赖本地数据', async (t) => {
  const { w, requests } = await boot(t, { plugins: [resume, center], preload: { [key]: {
    12: { f: 82, p: 3, title: '<img src=x onerror=alert(1)>多页主题', ts: Date.now() },
    9: { f: 2, p: 1, title: '另一篇', ts: Date.now() - 1 },
  } } })
  const view = await openCenter(w)
  assert.equal(view.querySelector('[data-reading-topic="12"] a').getAttribute('href'), '/topic/12?p=3&floor=82')
  assert.equal(view.querySelector('img'), null); const search = view.querySelector('input[type="search"]'); search.value = '另一篇'
  search.dispatchEvent(new w.Event('input', { bubbles: true })); assert.equal(view.querySelectorAll('[data-reading-topic]').length, 1)
  assert.equal(view.querySelector('[data-reading-topic]').dataset.readingTopic, '9'); search.value = '12'
  search.dispatchEvent(new w.Event('input', { bubbles: true }))
  assert.equal(view.querySelector('[data-reading-topic]').dataset.readingTopic, '12'); assert.equal(requests.length, 0)
})
test('阅读中心：从历史加入稍后阅读、重开持久化、移除不删除断点', async (t) => {
  const { w, requests } = await boot(t, { plugins: [resume, center], preload: { [key]: {
    12: { f: 82, p: 3, title: '值得读', ts: Date.now() },
  } } })
  let view = await openCenter(w); view.querySelector('[data-reading-topic="12"] [data-reading-save]').click()
  assert.ok(await until(() => !!JSON.parse(w.localStorage.getItem(laterKey) || '{}')['12']))
  view.querySelector('[data-reading-tab="later"]').click(); assert.equal(view.querySelectorAll('[data-reading-topic]').length, 1)
  assert.equal(view.querySelector('[data-reading-topic="12"] a').getAttribute('href'), '/topic/12?p=3&floor=82')
  w.document.querySelector('.lsb-panel-close').click(); view = await openCenter(w); view.querySelector('[data-reading-tab="later"]').click()
  assert.equal(view.querySelectorAll('[data-reading-topic]').length, 1)
  view.querySelector('[data-reading-topic="12"] [data-reading-remove]').click()
  assert.ok(await until(() => view.querySelectorAll('[data-reading-topic]').length === 0))
  assert.equal((await w.LSB.bus.request('resume-reading:get', { topicId: 12 })).floor, 82); assert.equal(requests.length, 0)
})
test('阅读中心：帖子/增量列表开关去重，来源停用降级，停用后旧按钮无效', async (t) => {
  const { w } = await boot(t, { html: topic, path: '/topic/1', plugins: [resume, center] })
  assert.ok(await until(() => w.document.querySelector('[data-reading-toggle="1"]')), '正文提供稍后阅读开关')
  const toggle = w.document.querySelector('[data-reading-toggle="1"]'); toggle.click(); assert.equal(toggle.getAttribute('aria-pressed'), 'true')
  toggle.click(); assert.equal(toggle.getAttribute('aria-pressed'), 'false'); toggle.click()
  assert.equal(Object.keys(JSON.parse(w.localStorage.getItem(laterKey))).length, 1); const view = await openCenter(w)
  w.LSB.disable('resume-reading')
  assert.ok(await until(() => /未启用断点续读/.test(view.textContent)))
  view.querySelector('[data-reading-tab="later"]').click()
  assert.equal(view.querySelector('[data-reading-topic="1"] a').getAttribute('href'), '/topic/1'); const list = w.document.createElement('ul')
  list.className = 'post-list'
  list.innerHTML = '<li class="post-item"><div class="post-title-row"><a class="post-title" href="/topic/44">增量主题</a></div></li>'
  w.document.body.append(list); assert.ok(await until(() => w.document.querySelector('[data-reading-toggle="44"]')))
  w.LSB.disable('reading-center'); assert.equal(w.document.querySelector('[data-reading-toggle]'), null)
  assert.equal(w.document.querySelector('[data-reading-center]'), null); const saved = w.localStorage.getItem(laterKey); toggle.click()
  assert.equal(w.localStorage.getItem(laterKey), saved); assert.equal(w.LSB.bus.hasHandler('reading-center:open'), false)
})
test('阅读中心：软导航缓存列表时保留稍后阅读和主楼预览按钮', async (t) => {
  const { w } = await boot(t, { plugins: [resume, center, preview] })
  const shell = w.document.querySelector('.home-shell'); const parent = shell?.parentNode; assert.ok(shell && parent)
  const cached = w.document.createDocumentFragment(); cached.append(shell)
  w.LSB.bus.emit('route:changed', {
    href: 'https://linux.sb/topic/1',
    page: { type: 'topic', id: 1 },
  }, { source: 'test' })
  const itemCount = cached.querySelectorAll('ul.post-list > li.post-item').length; assert.ok(itemCount > 0)
  assert.equal(cached.querySelectorAll('[data-reading-toggle]').length, itemCount)
  assert.equal(cached.querySelectorAll('.lsb-topic-preview-btn').length, itemCount); parent.append(cached)
  assert.equal(w.document.querySelectorAll('[data-reading-toggle]').length, itemCount)
  assert.equal(w.document.querySelectorAll('.lsb-topic-preview-btn').length, itemCount)
})
test('阅读中心：队列满额时保留已有条目并提示，损坏记录不生成链接', async (t) => {
  const later = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [i + 2, { title: `主题 ${i + 2}`, addedAt: Date.now() - i }]))
  const { w } = await boot(t, { html: topic, path: '/topic/1', plugins: [center], preload: { [laterKey]: { ...later, evil: { title: '坏数据' }, 888: null } } })
  const view = await openCenter(w); const toggle = w.document.querySelector('[data-reading-toggle="1"]'); assert.ok(toggle); toggle.click()
  assert.match(w.document.body.textContent, /500|已满/)
  assert.equal(JSON.parse(w.localStorage.getItem(laterKey))['1'], undefined); view.querySelector('[data-reading-tab="later"]').click()
  assert.equal(view.querySelector('[href*="evil"]'), null); const search = view.querySelector('input[type="search"]'); search.value = '主题 501'
  search.dispatchEvent(new w.Event('input', { bubbles: true }))
  assert.equal(view.querySelector('[data-reading-topic="501"] a').getAttribute('href'), '/topic/501')
})
test('阅读中心：恢复焦点重读其他标签的数据，历史来源重启后可继续定位', async (t) => {
  const { w } = await boot(t, { plugins: [resume, center] })
  const view = await openCenter(w); w.localStorage.setItem(laterKey, JSON.stringify({ 12: { title: '其他标签保存', addedAt: Date.now() } }))
  w.localStorage.setItem(key, JSON.stringify({ 12: { title: '其他标签保存', f: 82, p: 3, ts: Date.now() } })); w.dispatchEvent(new w.Event('focus'))
  assert.ok(await until(() => view.querySelector('[data-reading-topic="12"]'))); view.querySelector('[data-reading-tab="later"]').click()
  assert.equal(view.querySelector('[data-reading-topic="12"] a').getAttribute('href'), '/topic/12?p=3&floor=82'); w.LSB.disable('resume-reading')
  assert.ok(await until(() => view.querySelector('[data-reading-topic="12"] a')?.getAttribute('href') === '/topic/12'))
  w.LSB.enable('resume-reading')
  assert.ok(await until(() => view.querySelector('[data-reading-topic="12"] a')?.getAttribute('href') === '/topic/12?p=3&floor=82'))
})
for (const uiMode of ['legacy', 'ios27']) {
  test(`${uiMode} 阅读中心：功能入口打开历史并软跳到保存楼层`, async (t) => {
    const { w, requests } = await boot(t, { plugins: [resume, center, skin], preload: {
      'lsb_base:skin:__config': { uiMode, topicSpa: true },
      'lsb_base:skin:topicSpaNewWorldDefaultMigrationV1': true,
      [key]: { 1: { title: '精确续读', f: 18, p: 2, ts: Date.now() } },
    } })
    const targets = []; w.HTMLElement.prototype.scrollIntoView = function () { targets.push(this.getAttribute('data-floor')) }
    assert.ok(w.LSB.bus.hasHandler('reading-center:open'))
    const selector = uiMode === 'legacy' ? '[data-lsb-rpc="reading-center:open"]' : '[data-plugin-feature-action="reading-center"]'
    if (uiMode === 'ios27') {
      w.document.querySelector('[data-canvas-open="tool-sheet"]').click()
      w.document.querySelector('[data-tool-action="plugin-features-sheet"]').click()
    }
    assert.ok(await until(() => w.document.querySelector(selector)), '两个界面都有功能入口'); w.document.querySelector(selector).click()
    assert.ok(await until(() => w.document.querySelector('[data-reading-topic="1"] a'))); assert.equal(requests.length, 0)
    w.document.querySelector('[data-reading-topic="1"] a').click()
    assert.ok(await until(() => w.location.pathname === '/topic/1' && targets.includes('18'))); assert.equal(w.location.search, '?p=2&floor=18')
    w.LSB.disable('reading-center')
    if (uiMode === 'ios27') {
      w.document.querySelector('[data-canvas-open="tool-sheet"]').click()
      w.document.querySelector('[data-tool-action="plugin-features-sheet"]').click()
    }
    assert.ok(await until(() => !w.document.querySelector(selector)))
  })
}

test('P2 reading groups, priority, known and unknown progress, safe dissolve', async t => {
 const now=Date.now(), original={12:{f:4,p:1,title:'Known',ts:now,observedReplies:10,observedAt:now},9:{f:2,p:1,title:'Legacy',ts:now-10}}
 const {w,requests}=await boot(t,{plugins:[resume,center],preload:{[key]:original}})
 const v=await openCenter(w)
 assert.match(v.querySelector('[data-reading-topic="12"] [data-reading-progress]').textContent,/#4 \/ 10/)
 assert.match(v.querySelector('[data-reading-topic="9"] [data-reading-progress]').textContent,/#2/)
 assert.doesNotMatch(v.querySelector('[data-reading-topic="9"] [data-reading-progress]').textContent,/\/ 10/)
 const row=v.querySelector('[data-reading-topic="9"]');row.querySelector('[data-reading-organize]').click()
 const edit=v.querySelector('[data-reading-topic="9"]')
 edit.querySelector('[data-reading-group]').value='Research <safe>'
 edit.querySelector('[data-reading-priority]').value='high';edit.querySelector('[data-reading-save-org]').click()
 assert.equal(v.querySelector('[data-reading-topic]').dataset.readingTopic,'9')
 assert.equal(v.querySelector('[data-reading-topic="9"] .lsb-reading-org-meta').querySelector('safe'),null)
 const select=v.querySelector('[data-reading-group-filter]');select.value='Research <safe>';select.dispatchEvent(new w.Event('change',{bubbles:true}))
 assert.equal(v.querySelectorAll('[data-reading-topic]').length,1)
 v.querySelector('[data-reading-delete-group]').click();w.document.querySelector('[data-yes]').click()
 assert.ok(await until(()=>v.querySelectorAll('[data-reading-topic]').length===2))
 assert.equal(JSON.parse(w.localStorage.getItem('lsb_base:reading-center:reading-meta:9')).priority,'high')
 assert.deepEqual(JSON.parse(w.localStorage.getItem(key)),original);assert.equal(requests.length,0)
})
const social=read('../plugins/social-tools.user.js')
for (const uiMode of ['legacy','ios27']) test('P2 '+uiMode+' private notes manage tags via real feature menu with isolated account and no avatar displacement', async t=>{
 const prefix='lsb_base:social-tools:', account='5372'
 const {w,requests}=await boot(t,{plugins:[social,skin],preload:{
 'lsb_base:skin:__config':{uiMode,topicSpa:true},'lsb_base:skin:topicSpaNewWorldDefaultMigrationV1':true,
 [prefix+'note:'+account+':9']:'Legacy <b>note</b>',[prefix+'note:'+account+':10']:'Other local',
 [prefix+'note:9001:9']:'Not this account'
 }})
 if(uiMode==='ios27'){
 w.document.querySelector('[data-canvas-open="tool-sheet"]').click()
 w.document.querySelector('[data-tool-action="plugin-features-sheet"]').click()
 assert.ok(await until(()=>w.document.querySelector('[data-plugin-feature-action="social-tools"]')))
 w.document.querySelector('[data-plugin-feature-action="social-tools"]').click()
 }else{
 assert.ok(await until(()=>w.document.querySelector('[data-lsb-plugin-feature="social-tools"]')))
 w.document.querySelector('[data-lsb-plugin-feature="social-tools"]').click()
 }
 assert.ok(await until(()=>w.document.querySelector('[data-social-notes]')))
 const v=w.document.querySelector('[data-social-notes]')
 assert.equal(v.querySelectorAll('[data-note-uid]').length,2)
 assert.doesNotMatch(v.textContent,/Not this account/)
 assert.equal(v.querySelector('b'),null)
 v.querySelector('[data-note-uid="9"] [data-note-edit]').click()
 v.querySelector('[data-note-tags]').value='work, team,work';v.querySelector('[data-note-save]').click()
 assert.deepEqual(JSON.parse(w.localStorage.getItem(prefix+'note-tags:'+account+':9')),['work','team'])
 const search=v.querySelector('[data-note-search]');search.value='team';search.dispatchEvent(new w.Event('input',{bubbles:true}))
 assert.equal(v.querySelectorAll('[data-note-uid]').length,1)
 search.value='';search.dispatchEvent(new w.Event('input',{bubbles:true}))
 const filter=v.querySelector('[data-note-filter]');filter.value='work';filter.dispatchEvent(new w.Event('change',{bubbles:true}))
 assert.equal(v.querySelectorAll('[data-note-uid]').length,1)
 v.querySelector('[data-note-remove-tag]').click();w.document.querySelector('[data-yes]').click()
 assert.ok(await until(()=>JSON.parse(w.localStorage.getItem(prefix+'note-tags:'+account+':9')||'[]').join()==='team'))
 assert.equal(JSON.parse(w.localStorage.getItem(prefix+'note:'+account+':9')),'Legacy <b>note</b>')
 assert.equal(JSON.parse(w.localStorage.getItem(prefix+'note:9001:9')),'Not this account')
 assert.equal(w.document.querySelectorAll('.post-avatar .lsb-social-note').length,0)
 assert.equal(requests.length,0)
})


test('P2 different group/priority edits on same topic preserve other tab field', async t=>{
 const now=Date.now(), metaKey='lsb_base:reading-center:reading-meta:12'
 const {w}=await boot(t,{plugins:[resume,center],preload:{[key]:{12:{f:2,p:1,title:'Topic',ts:now}},[metaKey]:{group:'Old',priority:'normal'}}})
 const v=await openCenter(w)
 v.querySelector('[data-reading-organize]').click()
 v.querySelector('[data-reading-group]').value='New'
 w.localStorage.setItem(metaKey,JSON.stringify({group:'Old',priority:'high',replies:12,observedAt:now}))
 v.querySelector('[data-reading-save-org]').click()
 assert.deepEqual(JSON.parse(w.localStorage.getItem(metaKey)),{group:'New',priority:'high',replies:12,observedAt:now})
})
