import test from 'node:test'
import assert from 'node:assert/strict'
import { createSkinViewCache } from '../plugins/skin/view-cache.js'
import { JSDOM } from 'jsdom'
import { createSkinSpaDocumentController } from '../plugins/skin/spa-document.js'
import { createSkinSpaController } from '../plugins/skin/spa-controller.js'
import { createSkinOnlineController } from '../plugins/skin/online-controller.js'
import { createSkinHistoryController } from '../plugins/skin/history-controller.js'
import { createSkinSiteCardsController } from '../plugins/skin/site-cards-controller.js'
function navigationFixture(t) {
  const w = new JSDOM('<title>Original</title><div id="lsb-shell"></div><main>Original content</main>', {
    url: 'https://linux.sb/',
  }).window
  const noop = () => {}; const requests = []; const fallbacks = []; const commits = []; const scrollTargets = []
  const findRouteOutlet = (doc = w.document) => doc.querySelector('main')
  const location = {
    get href() { return w.location.href },
    get pathname() { return w.location.pathname },
    get search() { return w.location.search },
    assign: (url) => fallbacks.push(['assign', url]),
    replace: (url) => fallbacks.push(['replace', url]),
    reload: () => fallbacks.push(['reload']),
  }
  const window = { location, history: w.history, AbortController: w.AbortController, DOMParser: w.DOMParser,
    setTimeout: w.setTimeout.bind(w), clearTimeout: w.clearTimeout.bind(w), queueMicrotask: w.queueMicrotask.bind(w),
    confirm: () => false }
  const historyController = createSkinHistoryController({ window: w, document: w.document,
    getScrollRoot: () => findRouteOutlet(), readScroll: () => ({ x: 0, y: 0 }), scrollTo: noop })
  historyController.bind()
  const routeDocument = createSkinSpaDocumentController({ window: w, document: w.document,
    getConfig: () => ({ shell: true }), findRouteOutlet, nativeLeftRails: () => [], applyHistory: historyController.apply,
    lifecycle: { canvasStopSidebarWatch: noop, canvasRestoreSiteSidebar: noop, canvasRestoreProfile: noop,
      restoreDetachedNativeSidebars: noop, canvasStagePersistentSiteCardOrigins: noop,
      canvasRebindPersistentSiteCardOrigins: noop, markNative: noop, syncOnlineBoot: () => false },
  })
  const observer = new w.MutationObserver((records) => commits.push(...records)); observer.observe(findRouteOutlet(), { childList: true })
  const controller = createSkinSpaController({ window, document: w.document, getConfig: () => ({ shell: true }),
    request: (path, options) => new Promise((resolve, reject) => requests.push({ path, options, resolve, reject })),
    routeDocument, viewCacheController: { take: () => null, schedule: noop }, historyController,
    hooks: { findRouteOutlet, stashView: noop, markNative: noop, unbindHomeInfiniteScroll: noop,
      applyMarkers: noop, fillShell: noop, cancelRefresh: noop, refreshRouteEnhancements: () => true,
      scrollToTopicTarget: (href) => scrollTargets.push(href), refreshNativeRouteEnhancements: noop },
    perf: { enabled: () => false, span: (_, fn) => fn(), spanAsync: (_, fn) => fn(), emitGlobal: noop },
    pendingClass: 'pending',
  })
  t.after(() => { controller.clear(); historyController.dispose(); observer.disconnect(); w.close() })
  const respond = (index, title = 'Forum 4') => requests[index].resolve({ ok: true, status: 200,
    url: `https://linux.sb${requests[index].path}`, text: `<title>${title}</title><main>${title} content</main>` })
  return { w, controller, requests, fallbacks, commits, scrollTargets, respond }
}
test('identical pending SPA navigations share one request and commit one history entry', async (t) => {
  const f = navigationFixture(t); const first = f.controller.navigate('/forum/4#latest')
  const second = f.controller.navigate('https://linux.sb/forum/4#latest', { historyMode: 'push', source: 'user', force: false })
  const third = f.controller.navigate('/forum/4#latest')
  assert.equal(f.requests.length, 1, 'repeat clicks must join the in-flight route request')
  assert.equal(f.requests[0].options.signal.aborted, false); assert.equal(f.w.document.querySelector('main').textContent, 'Original content')
  f.respond(0); assert.deepEqual(await Promise.all([first, second, third]), [true, true, true])
  assert.equal(f.w.location.href, 'https://linux.sb/forum/4#latest')
  assert.equal(f.w.history.length, 2); assert.equal(f.w.document.querySelector('main').textContent, 'Forum 4 content')
  assert.equal(f.w.document.title, 'Forum 4'); assert.equal(f.commits.length, 1)
  assert.deepEqual(f.scrollTargets, ['https://linux.sb/forum/4#latest'])
  assert.deepEqual(f.fallbacks, [])
})
for (const [label, href, options, expectedUrl, historyLength] of [
  ['target', '/forum/5#latest', {}, 'https://linux.sb/forum/5#latest', 2],
  ['hash', '/forum/4#second', {}, 'https://linux.sb/forum/4#second', 2],
  ['replace intent', '/forum/4#latest', { historyMode: 'replace' }, 'https://linux.sb/forum/4#latest', 1],
  ['source intent', '/forum/4#latest', { source: 'programmatic' }, 'https://linux.sb/forum/4#latest', 2],
  ['force refresh', '/forum/4#latest', { force: true }, 'https://linux.sb/forum/4#latest', 2],
  ['history movement', '/forum/4#latest', { historyMode: 'none', force: true, source: 'history' }, 'https://linux.sb/', 1],
]) {
  test(`a different pending SPA ${label} cancels the old request and only commits the latest route`, async (t) => {
    const f = navigationFixture(t); const old = f.controller.navigate('/forum/4#latest'); const current = f.controller.navigate(href, options)
    assert.equal(f.requests.length, 2); assert.equal(f.requests[0].options.signal.aborted, true)
    assert.equal(f.requests[1].options.signal.aborted, false); f.respond(1, 'Current route'); assert.equal(await current, true)
    f.respond(0, 'Stale route'); assert.equal(await old, false); assert.equal(f.w.location.href, expectedUrl)
    assert.equal(f.w.history.length, historyLength); assert.equal(f.w.document.querySelector('main').textContent, 'Current route content')
    assert.equal(f.commits.length, 1); assert.deepEqual(f.fallbacks, [])
  })
}
test('a stale SPA rejection cannot release the newer pending navigation join', async (t) => {
  const f = navigationFixture(t); const old = f.controller.navigate('/forum/4'); const current = f.controller.navigate('/forum/5')
  f.requests[0].reject(new Error('late request failure')); assert.equal(await old, false); const repeated = f.controller.navigate('/forum/5')
  assert.equal(f.requests.length, 2, 'old cleanup must not erase the current operation')
  assert.equal(f.requests[1].options.signal.aborted, false); assert.equal(f.w.document.documentElement.classList.contains('pending'), true)
  f.respond(1, 'Forum 5'); assert.deepEqual(await Promise.all([current, repeated]), [true, true])
  assert.equal(f.w.document.querySelector('main').textContent, 'Forum 5 content'); assert.equal(f.commits.length, 1)
  assert.deepEqual(f.fallbacks, [])
})
test('declining an unsaved-editor navigation keeps the original pending SPA operation joinable', async (t) => {
  const f = navigationFixture(t); const first = f.controller.navigate('/forum/4'); const editor = f.w.document.createElement('textarea')
  editor.value = 'Unsaved draft'; f.w.document.querySelector('main').append(editor); assert.equal(await f.controller.navigate('/forum/5'), false)
  editor.remove(); f.commits.length = 0; const repeated = f.controller.navigate('/forum/4')
  assert.equal(f.requests.length, 1, 'a declined destination must not replace the active navigation record')
  assert.equal(f.requests[0].options.signal.aborted, false); f.respond(0); assert.deepEqual(await Promise.all([first, repeated]), [true, true])
  assert.equal(f.w.document.querySelector('main').textContent, 'Forum 4 content')
})
for (const options of [{ force: true }, { historyMode: 'none', force: true, source: 'history' }]) {
  test(`repeated explicit SPA ${options.source || 'force'} navigations start a new request`, async (t) => {
    const f = navigationFixture(t); const old = f.controller.navigate('/forum/4', options)
    const current = f.controller.navigate('/forum/4', options); assert.equal(f.requests.length, 2)
    assert.equal(f.requests[0].options.signal.aborted, true); f.respond(0, 'Stale route'); assert.equal(await old, false)
    f.respond(1, 'Current route'); assert.equal(await current, true)
    assert.equal(f.w.document.querySelector('main').textContent, 'Current route content'); assert.equal(f.commits.length, 1)
  })
}
test('a failed shared SPA request falls back once and a later retry starts a new operation', async (t) => {
  const f = navigationFixture(t); const first = f.controller.navigate('/forum/4'); const repeated = f.controller.navigate('/forum/4')
  f.requests[0].reject(new Error('network failure')); assert.deepEqual(await Promise.all([first, repeated]), [false, false])
  assert.equal(f.w.document.querySelector('main').textContent, 'Original content')
  assert.equal(f.w.document.documentElement.classList.contains('pending'), false)
  assert.deepEqual(f.fallbacks, [['assign', 'https://linux.sb/forum/4']])
  const retry = f.controller.navigate('/forum/4'); assert.equal(f.requests.length, 2); f.respond(1); assert.equal(await retry, true)
  assert.equal(f.w.document.querySelector('main').textContent, 'Forum 4 content'); assert.equal(f.commits.length, 1)
})
test('clearing a shared pending SPA request lets the same target restart without a stale commit', async (t) => {
  const f = navigationFixture(t); const first = f.controller.navigate('/forum/4'); const repeated = f.controller.navigate('/forum/4')
  f.controller.clear(); assert.equal(f.requests[0].options.signal.aborted, true)
  assert.equal(f.w.document.documentElement.classList.contains('pending'), false); const current = f.controller.navigate('/forum/4')
  assert.equal(f.requests.length, 2); f.respond(0, 'Stale route'); assert.deepEqual(await Promise.all([first, repeated]), [false, false])
  assert.equal(f.requests[1].options.signal.aborted, false); f.respond(1, 'Current route'); assert.equal(await current, true)
  assert.equal(f.w.document.querySelector('main').textContent, 'Current route content'); assert.equal(f.commits.length, 1)
  assert.deepEqual(f.fallbacks, [])
})
test('cached route animation restarts without a synchronous layout read', (t) => {
  const w = new JSDOM('<main></main>', { url: 'https://linux.sb/' }).window
  t.after(() => w.close()); const outlet = w.document.querySelector('main'); let reads = 0
  Object.defineProperty(outlet, 'offsetWidth', { get() { reads++; return 800 } }); const noop = () => {}
  const controller = createSkinSpaDocumentController({
    window: w, document: w.document, getConfig: () => ({ shell: true }),
    findRouteOutlet: () => outlet, nativeLeftRails: () => [], applyHistory: noop,
    lifecycle: { canvasRestoreSiteSidebar: noop, canvasRestoreProfile: noop,
      restoreDetachedNativeSidebars: noop, canvasRebindPersistentSiteCardOrigins: noop, markNative: noop },
  })
  const restore = () => controller.applyView({ frag: w.document.createDocumentFragment(), attrs: [] }, outlet); restore()
  const first = outlet.getAttribute('data-lsb-route-content-enter'); restore(); assert.equal(reads, 0)
  assert.notEqual(outlet.getAttribute('data-lsb-route-content-enter'), first)
})
test('cached outlet restoration keeps unchanged layout attributes in place', (t) => {
  const w = new JSDOM('<main class="wrap" id="content" data-page="topic" data-topic-id="1" data-lsb-stale="1"></main>', { url: 'https://linux.sb/' }).window
  t.after(() => w.close()); const outlet = w.document.querySelector('main'); const observer = new w.MutationObserver(() => {})
  observer.observe(outlet, { attributes: true }); const noop = () => {}
  const controller = createSkinSpaDocumentController({
    window: w, document: w.document, findRouteOutlet: () => outlet,
    lifecycle: { canvasRestoreSiteSidebar: noop, canvasRestoreProfile: noop,
      restoreDetachedNativeSidebars: noop, canvasRebindPersistentSiteCardOrigins: noop, markNative: noop },
  })
  controller.applyView({ frag: w.document.createDocumentFragment(), attrs: [
    ['class', 'wrap'], ['id', 'content'], ['data-page', 'home'], ['data-lsb-stale', 'cached'],
  ] }, outlet)
  const changed = observer.takeRecords().map((record) => record.attributeName); observer.disconnect()
  assert.equal(changed.includes('class'), false, 'unchanged layout class must not be removed or rewritten')
  assert.equal(changed.includes('id'), false); assert.equal(outlet.getAttribute('data-page'), 'home')
  assert.equal(outlet.hasAttribute('data-topic-id'), false)
  assert.equal(outlet.hasAttribute('data-lsb-stale'), false, 'cached plugin markers must not be restored')
})
test('native advertisement preflight trusts live nodes, not styled HTML or stale origin markers', (t) => {
  const w = new JSDOM('<main></main>', { url: 'https://linux.sb/' }).window
  t.after(() => w.close()); let prepared = 0; let retained = false
  const controller = createSkinSpaDocumentController({ window: w, document: w.document,
    findRouteOutlet: () => w.document.querySelector('main'),
    lifecycle: { preparePersistentSiteCards: () => { prepared++; return retained } } })
  const incoming = w.document.createDocumentFragment(); const ad = w.document.createElement('section')
  ad.className = 'sidebar-card sidebar-promotions-card'; ad.dataset.sidebarPromotionsBoard = 'user_sidebar'
  ad.innerHTML = '<a data-sidebar-promotions-ad-link="1" style="--sidebar-promotion-background:blue">Reward</a>'; incoming.append(ad)
  assert.equal(controller.canCommit(incoming), false); ad.dataset.sidebarPromotionsReady = '1'
  assert.equal(controller.canCommit(incoming), false, 'HTML attributes cannot retain native listeners')
  assert.equal(controller.canCommit(incoming, { live: true }), false, 'detached ready node alone does not prove persistent ownership')
  const current = ad.cloneNode(true); w.document.body.append(current)
  assert.equal(controller.canCommit(incoming), false, 'outside-outlet node may still be restored before replacement'); retained = true
  assert.equal(controller.canCommit(incoming), true); retained = false; w.document.querySelector('main').append(current)
  assert.equal(controller.canCommit(incoming), false, 'native card left in the replaced outlet cannot satisfy initialization'); current.remove()
  incoming.replaceChildren(); const marker = w.document.createElement('span'); marker.dataset.lsbCanvasSiteOrigin = 'promotions'
  incoming.append(marker); assert.equal(controller.canCommit(incoming), false, 'removed original cannot satisfy cached origin')
  assert.equal(prepared, 7)
})
for (const cached of [false, true]) {
  test(`native initialization preflight blocks ${cached ? 'cached' : 'fresh'} routes before stash or commit`, async (t) => {
    const w = new JSDOM('<main><p>Original content</p></main>', { url: 'https://linux.sb/' }).window
    t.after(() => w.close()); const noop = () => {}; const calls = []
    const window = { location: { href: w.location.href, pathname: '/', search: '', assign: (url) => calls.push(['fallback', url]) },
      history: w.history, AbortController: w.AbortController, DOMParser: w.DOMParser,
      setTimeout: w.setTimeout.bind(w), clearTimeout: w.clearTimeout.bind(w), queueMicrotask: w.queueMicrotask.bind(w) }
    const controller = createSkinSpaController({ window, document: w.document, getConfig: () => ({ shell: true }),
      request: async () => ({ ok: true, text: '<main>New content</main>' }),
      routeDocument: { accepts: () => true, cacheKey: (url) => new URL(url).pathname, matchesTopic: () => true,
        canCommit: (root, options) => { calls.push(['preflight', !!root, options?.live === true, options?.target?.href]); return false },
        commit: () => calls.push(['commit']), applyView: () => calls.push(['apply']) },
      viewCacheController: { take: () => cached ? { frag: w.document.createDocumentFragment(), live: true } : null },
      historyController: { cancelRestore: noop, rememberScroll: noop },
      hooks: { findRouteOutlet: (doc = w.document) => doc.querySelector('main'), stashView: () => calls.push(['stash']), markNative: noop, unbindHomeInfiniteScroll: noop },
      perf: { enabled: () => false, span: (_, fn) => fn(), spanAsync: (_, fn) => fn() }, pendingClass: 'pending',
    })
    assert.equal(await controller.navigate('/forum/4'), false)
    assert.deepEqual(calls, [['preflight', true, cached, 'https://linux.sb/forum/4'], ['fallback', 'https://linux.sb/forum/4']])
    assert.equal(w.document.querySelector('main').textContent, 'Original content')
  })
}
for (const markup of [
  '<span class="user-follow-action-marker" data-user-follow-id="1"></span>',
  '<span class="user-block-action-marker"></span>',
  '<label class="user-privacy-item"><input type="checkbox"></label>',
  '<div data-resource-vote-recent></div>',
  '<div class="red-packet-compose"></div>',
  '<form class="red-packet-topup-form"></form>',
  '<section data-node-icon-editor></section>',
  '<div data-node-composer-root></div>',
  '<span data-topic-management-locked></span>',
  '<span data-topic-management-closed></span>',
  '<span data-topic-management data-topic-locked="1"></span>',
  '<span data-topic-management data-topic-closed="1"></span>',
  '<div data-human-verification-unavailable></div>',
  '<div data-human-verification data-human-refresh-failed="1"></div>',
]) {
  test(`native lifecycle preflight rejects initialized controls ${markup} even with retained ads`, t => {
    const w = new JSDOM('<main>Original</main>', { url: 'https://linux.sb/topic/1' }).window
    t.after(() => w.close()); let prepared = 0
    const controller = createSkinSpaDocumentController({ window: w, document: w.document,
      getConfig: () => ({ shell: true, topicSpa: true }),
      lifecycle: { preparePersistentSiteCards: () => { prepared++; return true } },
    })
    const root = w.document.createElement('main'); root.innerHTML = markup
    assert.equal(controller.canCommit(root, { target: new URL('https://linux.sb/topic/2') }), false)
    assert.equal(controller.canCommit(root, { target: new URL('https://linux.sb/topic/2'), live: true }), false)
    assert.equal(prepared, 0, 'lifecycle checks precede the advertisement shortcut')
    w.document.querySelector('main').append(root.firstElementChild)
    assert.equal(controller.accepts('/topic/2'), false, 'native-owned controls keep source-document lifecycle')
  })
}
test('node read routes are same-origin and exact positive safe IDs, with collection compatibility', t => {
  const w = new JSDOM('<main></main>', { url: 'https://linux.sb/' }).window
  t.after(() => w.close())
  const controller = createSkinSpaDocumentController({ window: w, document: w.document,
    getConfig: () => ({ shell: true, topicSpa: false }), lifecycle: {},
  })
  for (const href of ['/nodes', '/nodes?tab=everyone&p=2', '/node/1', '/node/9007199254740991?sort=joined&p=2', '/topic_collections']) {
    assert.equal(controller.accepts(href), true, href)
  }
  for (const href of ['/node/0', '/node/-1', '/node/01', '/node/9007199254740992', '/node/1/edit', '/nodes/create',
    '/node_edit/1', '/node_create', '/node_action', '/topic_collection/1', '/topic/create', '/unknown',
    'https://example.com/node/1', 'https://example.com/nodes']) {
    assert.equal(controller.accepts(href), false, href)
  }
})
test('unavailable unified verification API keeps source and destination widgets on full navigation', t => {
  const w = new JSDOM('<main></main>', { url: 'https://linux.sb/topic/1' }).window
  t.after(() => w.close())
  const controller = createSkinSpaDocumentController({ window: w, document: w.document,
    getConfig: () => ({ shell: true, topicSpa: true }), lifecycle: { preparePersistentSiteCards: () => true },
  })
  const root = w.document.createElement('main'); root.innerHTML = '<form><div data-human-verification data-human-provider="pow"></div></form>'
  assert.equal(controller.canCommit(root, { target: new URL('https://linux.sb/topic/2') }), false)
  w.bbsHumanVerification = { ready() {}, append() {}, reset() {} }
  assert.equal(controller.canCommit(root, { target: new URL('https://linux.sb/topic/2'), live: true }), false)
  w.document.querySelector('main').append(root.firstElementChild); assert.equal(controller.accepts('/nodes'), false)
  w.bbsHumanVerification.register = () => {}
  assert.equal(controller.accepts('/nodes'), true, 'the existing delegated API supports untouched wrapper fields')
  assert.equal(controller.canCommit(root, { target: new URL('https://linux.sb/topic/2') }), true)
})
test('social destinations use full document navigation, topic-only follows keep SPA', t => {
  const w = new JSDOM('<main></main>', { url: 'https://linux.sb/topic/1' }).window
  t.after(() => w.close())
  const controller = createSkinSpaDocumentController({ window: w, document: w.document,
    getConfig: () => ({ shell: true, topicSpa: true }), lifecycle: {},
  })
  for (const view of ['following', 'followers']) {
    const target = new URL(`https://linux.sb/index.php?sort=following&follow_view=${view}`)
    assert.equal(controller.accepts(target.href), false); assert.equal(controller.canCommit(w.document.createElement('main'), { target }), false)
  }
  assert.equal(controller.accepts('/index.php?sort=following&follow_view=topics'), true); assert.equal(controller.accepts('/topic/2'), true)
})
test('latched native list ownership blocks outgoing SPA before any content mutation', t => {
  const w = new JSDOM('<main><p>Original</p></main>', { url: 'https://linux.sb/' }).window
  t.after(() => w.close())
  const controller = createSkinSpaDocumentController({ window: w, document: w.document,
    getConfig: () => ({ shell: true, topicSpa: true }),
    lifecycle: { nativeListOwned: () => true, preparePersistentSiteCards: () => true },
  })
  assert.equal(controller.accepts('/forum/4'), false); assert.equal(controller.accepts('/topic/2'), false)
  assert.equal(controller.canCommit(w.document.createElement('main'), { target: new URL('https://linux.sb/topic/2') }), false)
  assert.equal(w.document.querySelector('main').textContent, 'Original')
})
function fixture() {
  let nextTimer = 0; const timers = new Map(); const requests = []
  const context = { enabled: true, viewKey: '/forum/4', href: 'https://linux.sb/forum/4' }
  const window = {
    AbortController,
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
  }
  const cache = createSkinViewCache({
    window, document: { visibilityState: 'visible' }, getContext: () => context,
    request(path, options) {
      assert.equal(path, '/'); assert.equal(options.timeout, 15000); assert.equal(options.retry, 0)
      return new Promise((resolve) => requests.push({ resolve, options }))
    },
    parse: (text) => ({ frag: text, title: text, head: { title: text }, attrs: [] }),
    isTopic: (key) => key.startsWith('/topic/'),
    cacheKey: (href) => new URL(href).pathname,
  })
  function fire() {
    const entry = timers.entries().next().value
    if (!entry) return
    const [id, timer] = entry
    timers.delete(id); assert.equal(timer.delay, 30000); timer.fn()
  }
  return { cache, requests, timers, fire }
}
const flush = () => new Promise((resolve) => setImmediate(resolve))
const response = (text) => ({ ok: true, status: 200, url: 'https://linux.sb/', text })
// Without generation invalidation, a stopped prefetch can repopulate a cleared cache.
test('首页预取停用后晚到响应不回填，重启只保留新响应', async () => {
  const { cache, requests } = fixture()
  const old = cache.seed()
  cache.schedule() // bindSpa schedules immediately, before the seed has created a cache entry.
  cache.stop(); cache.clear(); const fresh = cache.seed(); cache.schedule(); requests[0].resolve(response('old-home')); await old
  assert.equal(cache.take('/'), null, '停用前的预取不得复活缓存'); requests[1].resolve(response('fresh-home')); await fresh
  assert.equal(cache.take('/').frag, 'fresh-home'); assert.equal(requests[0].options.signal?.aborted, true); cache.stop()
})
// Retaining the old in-flight slot blocks restart; its finally must not clear a newer request.
test('首页刷新停止后可重启，旧请求收尾不覆盖新请求生命周期', async () => {
  const { cache, requests, timers, fire } = fixture()
  cache.remember('/', { frag: 'cached-home' }); cache.schedule(); fire(); cache.stop(); cache.schedule(); fire()
  assert.equal(requests.length, 2, '重启须能发起当前代次刷新'); requests[0].resolve(response('old-home')); await flush(); cache.schedule()
  assert.equal(timers.size, 0, '新刷新在途时不能重复安排刷新'); requests[1].resolve(response('fresh-home')); await flush()
  assert.equal(cache.take('/').frag, 'fresh-home'); assert.equal(requests[0].options.signal?.aborted, true); cache.stop()
})
// Unbounded retention or non-consuming reads would retain stale live DOM fragments.
test('视图缓存限五项，更新顺序并消费命中，帖子正文不复用', () => {
  const { cache } = fixture()
  for (let id = 1; id <= 5; id++) cache.remember(`/forum/${id}`, { frag: `view-${id}` })
  const live = { frag: { node: 'retained-live-node' } }; cache.remember('/forum/1', live); cache.remember('/forum/6', { frag: 'view-6' })
  assert.equal(cache.take('/forum/2'), null); assert.equal(cache.take('/forum/1'), live); assert.equal(cache.take('/forum/1'), null)
  cache.remember('/topic/1', { frag: 'topic-must-not-be-reused' }); assert.equal(cache.take('/topic/1'), null); cache.clear()
  assert.equal(cache.take('/forum/6'), null)
})
function sharedHomeFixture(t) {
  const w = new JSDOM('<main>Original</main><span data-online-users-ids="1"></span><a href="/user/2"><img class="avatar-img"></a>', {
    url: 'https://linux.sb/topic/1', pretendToBeVisual: true, runScripts: 'outside-only',
  }).window
  const timers = new Map(); const requests = []; const context = { enabled: true, viewKey: '/topic/1', href: w.location.href }; let time = 100000
  let nextTimer = 0; let visibility = 'visible'; let fullParses = 0; const parseFromString = w.DOMParser.prototype.parseFromString
  w.DOMParser.prototype.parseFromString = function (...args) {
    fullParses++
    return parseFromString.apply(this, args)
  }
  w.Date.now = () => time; w.setTimeout = (fn, delay) => { const id = ++nextTimer; timers.set(id, { at: time + delay, fn }); return id }
  w.clearTimeout = (id) => timers.delete(id); Object.defineProperty(w.document, 'visibilityState', { get: () => visibility })
  const request = (path, options) => new Promise((resolve) => requests.push({ path, options, resolve }))
  const online = createSkinOnlineController({ window: w, document: w.document, request,
    isEnabled: () => context.enabled, isChallengeDocument: (doc) => doc.documentElement.hasAttribute('data-challenge') })
  const noop = () => {}
  const siteCards = createSkinSiteCardsController({ document: w.document,
    getSidebars: () => [...w.document.querySelectorAll('aside.sidebar')] })
  const routeDocument = createSkinSpaDocumentController({ window: w, document: w.document,
    getConfig: () => ({ shell: true }), findRouteOutlet: (doc = w.document) => doc.querySelector('main'),
    nativeLeftRails: () => [], lifecycle: { canvasStopSidebarWatch: noop, canvasRestoreProfile: noop,
      restoreDetachedNativeSidebars: noop, markNative: noop, syncOnlineBoot: online.syncBoot,
      canvasRestoreSiteSidebar: siteCards.restore, canvasStagePersistentSiteCardOrigins: siteCards.stageOrigins,
      canvasRebindPersistentSiteCardOrigins: siteCards.rebindOrigins },
  })
  const cache = createSkinViewCache({ window: w, document: w.document, request, online,
    getContext: () => context, isTopic: (key) => key.startsWith('/topic/'), cacheKey: (href) => new URL(href).pathname,
    parse: routeDocument.parse,
  })
  t.after(() => { cache.stop(); online.stop(); siteCards.restore({ releasePersistent: true }); w.close() })
  async function advance(ms = 0) {
    const end = time + ms
    for (let count = 0; ; count++) {
      assert.ok(count < 100, 'background timers must settle'); await flush(); const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0]
      if (!next || next[1].at > end) break
      const [id, job] = next
      time = job.at; timers.delete(id); job.fn()
    }
    time = end; await flush()
  }
  return { w, online, cache, requests, advance, siteCards, routeDocument,
    fullParses: () => fullParses,
    ids: () => w.document.querySelector('[data-online-users-ids]').dataset.onlineUsersIds,
    parse: (html) => new w.DOMParser().parseFromString(html, 'text/html'),
    visible(value) { visibility = value; w.document.dispatchEvent(new w.Event('visibilitychange')); cache.onVisible() },
  }
}
const sharedHomeHtml = (ids = '2', title = 'Updated home') => `<html><head><title>${title}</title></head><body><main>${title}</main><span data-online-users-ids="${ids}"></span></body></html>`
for (const first of ['online', 'cache']) {
  test(`homepage refresh started by ${first} updates roster and stash with one request per period`, async (t) => {
    const f = sharedHomeFixture(t); f.cache.remember('/', { frag: 'original-home' })
    if (first === 'online') f.online.start()
    f.cache.schedule()
    if (first === 'cache') f.online.start()
    for (let period = 1; period <= 3; period++) {
      await f.advance(30000); assert.equal(f.requests.length, period, 'both controllers must share the pending homepage request')
      assert.equal(f.requests.at(-1).options.headers?.['cache-control'], 'no-cache', 'either consumer requires a revalidated roster response')
      f.requests.at(-1).resolve(response(sharedHomeHtml('2', `Home ${period}`)))
      await f.advance(); assert.equal(f.fullParses(), period, 'the roster and stash must consume one parsed document per request')
      assert.equal(f.ids(), '2'); assert.ok(f.w.document.querySelector('a[href="/user/2"] .online-users-dot')); const entry = f.cache.take('/')
      assert.equal(entry.frag.textContent, `Home ${period}`)
      f.cache.remember('/', entry)
    }
  })
}
test('homepage seed reuses one parse while preserving roster and persistent native cards', async (t) => {
  const f = sharedHomeFixture(t)
  f.w.document.querySelector('main').innerHTML = '<aside class="sidebar"><section class="sidebar-card sidebar-promotions-card"><button>Native action</button></section></aside>'
  const nativeCard = f.w.document.querySelector('.sidebar-promotions-card'); let actions = 0
  nativeCard.querySelector('button').addEventListener('click', () => actions++); const host = f.w.document.createElement('div')
  f.w.document.body.append(host); f.siteCards.sync(host)
  const rows = Array.from({ length: 500 }, (_, id) => `<li class="post-item"><a class="post-title" href="/topic/${id + 1}">Topic ${id + 1}</a></li>`).join('')
  const seed = f.cache.seed(); await f.advance()
  f.requests[0].resolve(response(`<title>Home</title><meta name="description" content="Home summary"><main data-page="home"><ul class="post-list">${rows}</ul><aside class="sidebar"><section class="sidebar-card sidebar-promotions-card"><span data-online-users-ids="2"></span><script>nativeSetup()</script></section></aside></main>`))
  await seed; assert.equal(f.requests.length, 1); assert.equal(f.fullParses(), 1, 'seed must reuse the document already parsed for the roster')
  assert.equal(f.ids(), '2', 'roster must be read before persistent-card origin preparation removes its source'); const entry = f.cache.take('/')
  assert.equal(entry.frag.querySelectorAll('li.post-item').length, 500); assert.equal(entry.frag.querySelector('script'), null)
  assert.ok(entry.frag.querySelector('[data-lsb-canvas-site-origin="promotions"]')); assert.equal(entry.head.description, 'Home summary')
  f.routeDocument.applyView(entry, f.w.document.querySelector('main')); f.siteCards.restore({ releasePersistent: true })
  assert.equal(f.w.document.querySelector('main .sidebar-promotions-card'), nativeCard); nativeCard.querySelector('button').click()
  assert.equal(actions, 1); assert.equal(f.w.document.querySelector('main').dataset.page, 'home')
})
test('a completed fresh homepage response seeds the stash, while forced roster refresh bypasses it', async (t) => {
  const f = sharedHomeFixture(t); f.online.start(); f.online.scheduleRefresh(0, true, true); await f.advance()
  f.requests[0].resolve(response(sharedHomeHtml())); await f.advance(); assert.equal(f.fullParses(), 1); const seed = f.cache.seed()
  await f.advance(); assert.equal(f.requests.length, 1, 'a still-fresh homepage response supplies the missing stash'); await seed
  assert.equal(f.cache.take('/').frag.textContent, 'Updated home')
  assert.equal(f.fullParses(), 2, 'completed response reuse reparses raw HTML instead of retaining a full document')
  f.online.scheduleRefresh(0, true, true); await f.advance()
  assert.equal(f.requests.length, 2, 'an explicit restored-route refresh must fetch after the completed response')
  f.requests[1].resolve(response(sharedHomeHtml('3'))); await f.advance(); assert.equal(f.ids(), '3')
})
test('stopping the cache does not abort a shared roster request or revive the cleared stash', async (t) => {
  const f = sharedHomeFixture(t); f.cache.remember('/', { frag: 'original-home' }); f.cache.schedule(); f.online.start(); await f.advance(30000)
  const pending = f.requests[0]; f.cache.stop(); f.cache.clear()
  assert.equal(pending.options.signal.aborted, false, 'the online consumer still owns the in-flight response')
  pending.resolve(response(sharedHomeHtml())); await f.advance(); assert.equal(f.ids(), '2'); assert.equal(f.cache.take('/'), null)
  assert.equal(f.requests.length, 1)
})
test('stopping online leaves the cache consumer alive and the next lifecycle fetches a new response', async (t) => {
  const f = sharedHomeFixture(t); f.cache.remember('/', { frag: 'original-home' }); f.cache.schedule(); f.online.start(); await f.advance(30000)
  f.online.stop(); assert.equal(f.requests[0].options.signal.aborted, false); f.requests[0].resolve(response(sharedHomeHtml()))
  await f.advance(); assert.equal(f.ids(), '1', 'the stopped online lifecycle cannot commit the shared response')
  assert.equal(f.cache.take('/').frag.textContent, 'Updated home'); const seed = f.cache.seed(); await f.advance()
  assert.equal(f.requests.length, 2, 'the previous lifecycle must not supply a completed cached response')
  f.requests[1].resolve(response(sharedHomeHtml('3', 'Current home'))); await seed
  assert.equal(f.cache.take('/').frag.textContent, 'Current home')
})
test('a newer route roster wins over a shared old response and invalidates completed response reuse', async (t) => {
  const f = sharedHomeFixture(t); f.cache.remember('/', { frag: 'original-home' }); f.cache.schedule(); f.online.start(); await f.advance(30000)
  f.online.syncBoot(f.parse(sharedHomeHtml('3', 'New route'))); f.requests[0].resolve(response(sharedHomeHtml('2', 'Old request')))
  await f.advance(); assert.equal(f.ids(), '3'); assert.equal(f.cache.take('/').frag.textContent, 'Old request'); const seed = f.cache.seed()
  await f.advance(); assert.equal(f.requests.length, 2, 'a pre-route response cannot be reused as the latest homepage response')
  f.requests[1].resolve(response(sharedHomeHtml('4', 'Current home'))); await seed; assert.equal(f.ids(), '4')
})
test('cache-only cancellation releases the shared request and late completion cannot poison its replacement', async (t) => {
  const f = sharedHomeFixture(t); const oldSeed = f.cache.seed(); await f.advance(); f.cache.stop(); f.cache.clear()
  assert.equal(f.requests[0].options.signal.aborted, true); const seed = f.cache.seed(); await f.advance(); assert.equal(f.requests.length, 2)
  f.requests[0].resolve(response(sharedHomeHtml('2', 'Cancelled home'))); await oldSeed; assert.equal(f.cache.take('/'), null)
  f.requests[1].resolve(response(sharedHomeHtml('3', 'Current home'))); await seed
  assert.equal(f.cache.take('/').frag.textContent, 'Current home')
})
test('hidden homepage consumers resume with one request, and challenge HTML updates neither consumer', async (t) => {
  const f = sharedHomeFixture(t); f.cache.remember('/', { frag: 'original-home' }); f.cache.schedule(); f.online.start(); f.visible('hidden')
  await f.advance(60000); assert.equal(f.requests.length, 0); f.visible('visible'); await f.advance(); assert.equal(f.requests.length, 1)
  f.requests[0].resolve(response(sharedHomeHtml().replace('<html>', '<html data-challenge>'))); await f.advance(); assert.equal(f.ids(), '1')
  assert.equal(f.cache.take('/').frag, 'original-home')
})
test('a new cache subscriber does not join a pending response from before online stop', async (t) => {
  const f = sharedHomeFixture(t); f.online.start(); f.online.scheduleRefresh(0, true, true); await f.advance(); f.online.stop()
  const seed = f.cache.seed(); await f.advance(); assert.equal(f.requests.length, 2)
  f.requests[1].resolve(response(sharedHomeHtml('3', 'Current home'))); await seed
  f.requests[0].resolve(response(sharedHomeHtml('2', 'Old home'))); await f.advance(); assert.equal(f.ids(), '3')
  assert.equal(f.cache.take('/').frag.textContent, 'Current home')
})
for (const failure of ['missing roster', 'challenge', 'http error']) {
  test(`${failure} homepage responses are not retained for the next consumer`, async (t) => {
    const f = sharedHomeFixture(t); f.online.start(); f.online.scheduleRefresh(0, true, true); await f.advance()
    const html = failure === 'missing roster' ? '<main>Home without roster</main>'
      : failure === 'challenge' ? sharedHomeHtml().replace('<html>', '<html data-challenge>') : sharedHomeHtml()
    f.requests[0].resolve({ ...response(html), ok: failure !== 'http error' }); await f.advance(); const seed = f.cache.seed(); await f.advance()
    assert.equal(f.requests.length, 2); f.requests[1].resolve(response(sharedHomeHtml('3', 'Valid home'))); await seed
    assert.equal(f.ids(), '3'); assert.equal(f.cache.take('/').frag.textContent, 'Valid home')
  })
}
test('an expired completed homepage response does not seed a newly requested stash', async (t) => {
  const f = sharedHomeFixture(t); const initialSeed = f.cache.seed(); await f.advance(); f.requests[0].resolve(response(sharedHomeHtml()))
  await initialSeed; f.cache.take('/'); await f.advance(30000); const seed = f.cache.seed(); await f.advance()
  assert.equal(f.requests.length, 2); f.requests[1].resolve(response(sharedHomeHtml('3', 'Current home'))); await seed
  assert.equal(f.cache.take('/').frag.textContent, 'Current home')
})
