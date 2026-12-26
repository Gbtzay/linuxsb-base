import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { readForums } from '../src/site.js'
const moduleUrl = new URL('../plugins/skin/navigation.js', import.meta.url)
const { createSkinNavigation } = existsSync(moduleUrl) ? await import(moduleUrl) : {}
function fixture(t, html = '') {
  assert.equal(typeof createSkinNavigation, 'function', '导航模块必须提供可单独验证的工厂')
  const dom = new JSDOM(html, { url: 'https://linux.sb/' })
  t.after(() => dom.window.close())
  const state = { page: { type: 'home' }, forums: [], location: new URL('https://linux.sb/'), parse: () => ({}) }
  const values = new Map(); const writes = []
  const nav = createSkinNavigation({
    document: dom.window.document,
    getPage: () => state.page,
    getForums: () => state.forums,
    readForums,
    getLocation: () => state.location,
    parseTopic: (doc) => state.parse(doc),
    homeSorted: (sort) => {
      assert.ok(['post', 'following'].includes(sort))
      return sort === 'following' ? '/index.php?sort=following' : '/?sort=post'
    },
    store: {
      get: (key) => values.get(key),
      set: (key, value) => { values.set(key, value); writes.push([key, value]) },
    },
  })
  return { nav, state, values, writes, document: dom.window.document }
}
test('导航版块优先使用完整站点目录，合并计数时保留真实零和未更新值', (t) => {
  const { nav, state, values, writes } = fixture(t, '<div class="forum-nav"><a href="/forum/99">局部目录</a></div>')
  const cached = { 4: 21, 7: 8, 9: 16 }; values.set('boardCounts', cached)
  state.forums = [{ id: 4, name: '技术交流', topics: 0 }, { id: 7, name: '资源', topics: NaN }, { id: 11, name: '新板块' }]
  const input = structuredClone(state.forums)
  assert.deepEqual(nav.collectBoards(), [
    { href: '/forum/4', label: '技术交流', count: 0 },
    { href: '/forum/7', label: '资源', count: 8 },
    { href: '/forum/11', label: '新板块', count: undefined },
  ])
  assert.deepEqual(values.get('boardCounts'), { 4: 0, 7: 8, 9: 16 }); assert.equal(writes[0][0], 'boardCounts')
  assert.deepEqual(cached, { 4: 21, 7: 8, 9: 16 }); assert.deepEqual(state.forums, input); state.forums = [{ id: 4, name: '已改名' }]
  assert.deepEqual(nav.collectBoards(), [{ href: '/forum/4', label: '已改名', count: 0 }]); assert.equal(writes.length, 1, '没有实时主题数时不重写缓存')
})
test('缺少基座版块目录时从原生导航去重，DOM 更新后重新读取', (t) => {
  const { nav, document, values, writes } = fixture(t, '<div class="forum-nav"><a href="/forum/4"> 技术交流 </a><a href="/forum/4">重复</a><a href="/forum/7">资源</a></div>')
  values.set('boardCounts', { 4: 12 })
  assert.deepEqual(nav.collectBoards(), [
    { href: '/forum/4', label: '技术交流', count: 12 },
    { href: '/forum/7', label: '资源', count: undefined },
  ])
  document.querySelector('.forum-nav').innerHTML = '<a href="/forum/9">新目录</a>'
  assert.deepEqual(nav.collectBoards(), [{ href: '/forum/9', label: '新目录', count: undefined }]); assert.equal(writes.length, 0)
})
test('启动目录为空时从新版原生左栏恢复，保留计数与我的关注', (t) => {
  const html = readFileSync(new URL('./fixtures/site-2026-11-left-navigation.html', import.meta.url), 'utf8')
  const { nav, state, values, writes, document } = fixture(t, html)
  const before = document.documentElement.outerHTML; values.set('boardCounts', { 1: 9000, 10: 3 })
  assert.deepEqual(nav.collectBoards(), [{ href: '/forum/1', label: '错误地方', count: 9528 }, { href: '/forum/10', label: '大禹治水', count: 0 },])
  assert.deepEqual(state.forums, [], '回退不修改基座快照'); assert.deepEqual(values.get('boardCounts'), { 1: 9528, 10: 0 })
  assert.equal(writes.length, 1)
  assert.deepEqual(nav.navigationEntries().find((entry) => entry.label === '我的关注'),
    { href: '/index.php?sort=following', label: '我的关注', group: '站点' })
  assert.equal(document.documentElement.outerHTML, before, '读取不移动或删除原生导航')
  document.querySelector('.forum-enhancements-left-name').textContent = '新版名称'
  document.querySelector('.forum-enhancements-left-count').textContent = '9530'
  assert.deepEqual(nav.collectBoards()[0], { href: '/forum/1', label: '新版名称', count: 9530 }); assert.equal(writes.length, 2); nav.collectBoards()
  assert.equal(writes.length, 2, '重复刷新不重复写入相同计数')
})
test('同一个导航实例按当前路由刷新文案、页面类型和活动链接', (t) => {
  const { nav, state } = fixture(t)
  assert.equal(nav.isActiveHref('/'), true); state.page = { type: 'forum', id: 4 }
  state.location = new URL('https://linux.sb/forum/4///?p=2#latest')
  state.forums = [{ id: 4, name: '技术交流' }]; assert.equal(nav.pagePath(), '/forum/4'); assert.equal(nav.locationText(), '技术交流')
  assert.equal(nav.canvasPageType(), 'forum'); assert.equal(nav.isActiveHref('/forum/4'), true); assert.equal(nav.isActiveHref('/'), false)
  assert.equal(nav.isActiveHref('/forum/40'), false); assert.equal(nav.isActiveHref('/forum/4?p=2'), false, '保留旧三段式按版块入口判断活动态的语义')
  state.page = { type: 'topic', id: 4 }
  state.location = new URL('https://linux.sb/topic/4')
  assert.equal(nav.isActiveHref('/forum/4'), false); assert.equal(nav.canvasPageType(), 'topic'); state.page = { type: 'home', sort: 'comment' }
  state.location = new URL('https://linux.sb/index.php')
  assert.equal(nav.locationText(), '新评论'); assert.equal(nav.isActiveHref(''), true)
})
test('页面文案保留排序、业务页面和未知页面回退', (t) => {
  const { nav, state } = fixture(t)
  const cases = [
    ['/', { type: 'home', sort: 'lucky' }, '抽奖'],
    ['/', { type: 'home', sort: 'card' }, '发卡'],
    ['/', { type: 'home', sort: 'red_packet' }, '红包'],
    ['/', { type: 'home', sort: 'post' }, '新帖子'],
    ['/forum/404', { type: 'forum', id: 404 }, '版块'],
    ['/identity_center', {}, '认证中心'], ['/promotions', {}, '我的广告'],
    ['/direct_messages', {}, '我的私信'], ['/user_block', {}, '屏蔽名单'],
    ['/topic_essence_review_list', {}, '申精'], ['/hot_discussions', {}, '热议'],
    ['/resource_vote_ranking', {}, '优选'], ['/resource_vote_ranking', { type: 'resource_vote_ranking' }, '优选'],
    ['/login', { type: 'login' }, '登录'], ['/register', { type: 'register' }, '注册'],
    ['/runtime_info_plugins', { type: 'site_plugins' }, '站点插件'],
    ['/daily_hot_topics_rss', { type: 'hot_topics_rss' }, '每日热帖'],
    ['/user_moderation', { type: 'user_moderation' }, '用户审核'],
    ['/donate_feed', { type: 'donate_feed' }, '打赏动态'],
    ['/user/1', { type: 'user' }, '用户'], ['/featured', { type: 'featured' }, '精华'],
    ['/footprint', { type: 'footprint' }, '足迹'], ['/gacha', { type: 'gacha' }, '称号抽取'],
    ['/gacha_market', { type: 'gacha_market' }, '称号交易'], ['/gacha_profile', { type: 'gacha_profile' }, '我的称号'],
    ['/wallet', { type: 'wallet' }, '我的烧饼'], ['/invite', { type: 'invite' }, '邀请中心'],
    ['/unknown', {}, 'LINUX SB'],
  ]
  for (const [path, page, expected] of cases) {
    state.page = page
    state.location = new URL(path, 'https://linux.sb')
    assert.equal(nav.locationText(), expected, path)
  }
})
test('关注首页和用户子列表使用各自文案，只有对应的首页入口选中', (t) => {
  const { nav, state } = fixture(t)
  const cases = [
    ['/?sort=post', 'post', '新帖子', false, true, false],
    ['/index.php?sort=comment', 'comment', '新评论', true, false, false],
    ['/index.php?sort=following', 'following', '我的关注', false, false, true],
    ['/index.php?sort=following&follow_view=topics&follow_uid=1', 'following', '关注帖子', false, false, true],
    ['/index.php?sort=following&follow_view=following&follow_uid=1', 'following', '关注用户', false, false, true],
    ['/index.php?sort=following&follow_view=followers&follow_uid=1', 'following', '粉丝', false, false, true],
  ]
  for (const [path, sort, label, all, post, following] of cases) {
    state.location = new URL(path, 'https://linux.sb')
    state.page = { type: 'home', sort }; assert.equal(nav.locationText(), label, path); assert.equal(nav.isActiveHref('/'), all, path)
    assert.equal(nav.isActiveHref('/?sort=post'), post, path); assert.equal(nav.isActiveHref('/index.php?sort=following'), following, path)
  }
  state.page = {}; assert.equal(nav.locationText(), '粉丝', '无法从快照识别排序时也读取实时地址')
})
test('首页实时排序覆盖过期快照，未带排序参数时保留快照回退', t => {
  const { nav, state } = fixture(t)
  state.page = { type: 'home', sort: 'post' }
  state.location = new URL('https://linux.sb/index.php?sort=following&follow_view=followers')
  assert.equal(nav.locationText(), '粉丝'); assert.equal(nav.isActiveHref('/'), false)
  assert.equal(nav.isActiveHref('/index.php?sort=following'), true)
  state.location = new URL('https://linux.sb/index.php')
  assert.equal(nav.locationText(), '新帖子'); assert.equal(nav.isActiveHref('/?sort=post'), true); state.page = { type: 'home' }
  assert.equal(nav.isActiveHref('/'), true); assert.equal(nav.isActiveHref('/?sort=post'), false)
})
test('淘帖文案区分页面 tab 与地址回退，并从实时标题读取详情', (t) => {
  const { nav, state, document } = fixture(t, '<h1> 第一份淘帖 </h1>')
  state.location = new URL('https://linux.sb/topic_collections?tab=all')
  state.page = { type: 'collections', tab: 'mine' }; assert.equal(nav.locationText(), '我的淘帖'); state.page = {}
  assert.equal(nav.locationText(), '淘帖中心')
  state.location = new URL('https://linux.sb/topic_collections')
  assert.equal(nav.locationText(), '我的淘帖')
  state.location = new URL('https://linux.sb/topic_collection/12')
  assert.equal(nav.locationText(), '第一份淘帖'); document.querySelector('h1').textContent = '第二份淘帖'; assert.equal(nav.locationText(), '第二份淘帖')
  document.querySelector('h1').remove(); assert.equal(nav.locationText(), '淘帖')
})
test('应用广场在壳导航指向公开目录，不替换站点的应用管理入口', (t) => {
  const { nav, state, document } = fixture(t, '<nav class="forum-enhancements-top-menu"><a href="/forum_oauth_apps">应用接入</a></nav>')
  const href = '/forum_oauth_apps?view=directory'
  assert.deepEqual(nav.navigationEntries().find(entry => entry.href === href), { href, label: '应用广场', group: '站点' })
  assert.equal(document.querySelector('nav a').getAttribute('href'), '/forum_oauth_apps'); state.page = { type: 'app_directory' }
  state.location = new URL(href, 'https://linux.sb')
  assert.equal(nav.locationText(), '应用广场'); assert.equal(nav.navigationEntries().filter(entry => entry.href === href).length, 1)
})
test('帖子导航只显示站点名，不复制或改动正文和标签页标题', (t) => {
  const { nav, state, document } = fixture(t, '<h1 class="post-content-title"> 原生标题 </h1>')
  state.page = { type: 'topic' }
  state.location = new URL('https://linux.sb/topic/12')
  document.title = '原生标题 - LINUX SB'; const before = document.documentElement.outerHTML; assert.equal(nav.locationText(), 'LINUX SB')
  assert.equal(document.documentElement.outerHTML, before); document.querySelector('h1').textContent = ' 新标题 '
  assert.equal(nav.locationText(), 'LINUX SB'); assert.equal(document.querySelector('h1').textContent, ' 新标题 ')
  assert.equal(document.title, '原生标题 - LINUX SB'); document.querySelector('h1').remove(); assert.equal(nav.locationText(), 'LINUX SB')
})
test('native node tabs use current node labels and node details read their native heading', t => {
  const { nav, state, document } = fixture(t, '<h1 class="post-content-title"> Updates </h1>')
  for (const [tab, label] of [['topics', '节点主题'], ['mine', '我的节点'], ['followed', '管理的节点'], ['popular', '热门节点'], ['everyone', '热门节点'], ['recommended', '推荐节点'], ['latest', '最新节点']]) {
    state.page = { type: 'nodes', tab: 'mine', page: 1 }
    state.location = new URL(`https://linux.sb/nodes?tab=${tab}`)
    assert.equal(nav.locationText(), label, 'live route overrides a cached tab')
  }
  state.location = new URL('https://linux.sb/nodes')
  state.page = {}; assert.equal(nav.locationText(), '我的节点')
  state.location = new URL('https://linux.sb/node/1?sort=new')
  state.page = { type: 'node', id: 1, sort: 'new', page: 1 }; const before = document.documentElement.outerHTML
  assert.equal(nav.locationText(), 'Updates'); assert.equal(document.documentElement.outerHTML, before)
  document.querySelector('h1').textContent = 'Changed node'; assert.equal(nav.locationText(), 'Changed node')
  document.querySelector('h1').remove(); assert.equal(nav.locationText(), '节点')
})
test('unchanged live board counts do not rewrite storage on every shell refresh', (t) => {
  const { nav, state, writes } = fixture(t)
  state.forums = [{ id: 4, name: 'Forum', topics: 12 }]; nav.collectBoards(); nav.collectBoards(); assert.equal(writes.length, 1)
  state.forums[0].topics = 0; assert.equal(nav.collectBoards()[0].count, 0); assert.equal(writes.length, 2)
})
test('画布页面分类优先使用已识别页面，否则按当前路径回退', (t) => {
  const { nav, state } = fixture(t)
  for (const [path, expected] of [['/', 'home'], ['/index.php', 'home'], ['/category/4', 'forum'], ['/topic/8', 'topic'], ['/user/2', 'user'], ['/preferences', 'settings'], ['/unknown', 'page']]) {
    state.page = {}
    state.location = new URL(path, 'https://linux.sb')
    assert.equal(nav.canvasPageType(), expected)
  }
  for (const [path, type] of [
    ['/login', 'login'],
    ['/register', 'register'],
    ['/runtime_info_plugins', 'site_plugins'],
    ['/daily_hot_topics_rss', 'hot_topics_rss'],
    ['/user_moderation', 'user_moderation'],
    ['/donate_feed', 'donate_feed'],
  ]) {
    state.page = { type }
    state.location = new URL(path, 'https://linux.sb')
    assert.equal(nav.canvasPageType(), 'page', path)
  }
  state.page = { type: 'settings' }
  state.location = new URL('https://linux.sb/forum/4')
  assert.equal(nav.canvasPageType(), 'settings'); state.location = { get pathname() { throw new Error('地址不可读') } }
  assert.equal(nav.pagePath(), '')
})
test('导航列表保留站点顺序、当前 query/hash，并按原始 href 去重', (t) => {
  const { nav, state } = fixture(t, '<a href="/user/1?tab=favorites">收藏</a><form class="search-form" action="/meilisearch_search"></form>')
  state.location = new URL('https://linux.sb/forum/4?p=2#latest')
  state.forums = [{ id: 4, name: '技术交流' }, { id: 7, name: '资源' }]
  assert.deepEqual(nav.navigationEntries(), [
    { href: '/', label: '全部主题', group: '站点' },
    { href: '/?sort=post', label: '新帖子', group: '站点' },
    { href: '/index.php?sort=following', label: '我的关注', group: '站点' },
    { href: '/forum_oauth_apps?view=directory', label: '应用广场', group: '站点' },
    { href: '/forum/4?p=2#latest', label: '当前页面', group: '最近访问' },
    { href: '/user/1?tab=favorites', label: '我的收藏', group: '收藏' },
    { href: '/meilisearch_search', label: '站内搜索', group: '搜索' },
    { href: '/forum/4', label: '技术交流', group: '版块' },
    { href: '/forum/7', label: '资源', group: '版块' },
  ])
  state.location = new URL('https://linux.sb/forum/4')
  const current = nav.navigationEntries().filter((item) => item.href === '/forum/4')
  assert.deepEqual(current, [{ href: '/forum/4', label: '当前页面', group: '最近访问' }])
})
test('导航重新读取收藏和搜索入口，空 label 被忽略且不修改 DOM', (t) => {
  const { nav, state, document } = fixture(t)
  state.forums = [{ id: 4, name: '' }, { id: 7, name: '<img src=x onerror=alert(1)>' }]; const before = document.documentElement.outerHTML
  assert.deepEqual(nav.navigationEntries(), [
    { href: '/', label: '全部主题', group: '站点' },
    { href: '/?sort=post', label: '新帖子', group: '站点' },
    { href: '/index.php?sort=following', label: '我的关注', group: '站点' },
    { href: '/forum_oauth_apps?view=directory', label: '应用广场', group: '站点' },
    { href: '/search', label: '站内搜索', group: '搜索' },
    { href: '/forum/7', label: '<img src=x onerror=alert(1)>', group: '版块' },
  ])
  assert.equal(document.documentElement.outerHTML, before)
  document.body.innerHTML = '<a href="/favorites">收藏</a><form class="search-form" action="/"></form>'; const updated = nav.navigationEntries()
  assert.deepEqual(updated.filter((item) => item.group === '收藏'), [{ href: '/favorites', label: '我的收藏', group: '收藏' }])
  assert.equal(updated.filter((item) => item.href === '/').length, 1); assert.equal(updated.some((item) => item.group === '搜索'), false)
})
test('画布导航保留 80 个版块上限，旧三段式目录仍完整', (t) => {
  const { nav, state } = fixture(t)
  state.forums = Array.from({ length: 85 }, (_, i) => ({ id: i + 1, name: `版块 ${i + 1}` }))
  const boards = nav.navigationEntries().filter((item) => item.group === '版块'); assert.equal(boards.length, 80)
  assert.equal(boards.at(-1).href, '/forum/80'); assert.equal(nav.collectBoards().length, 85)
})
