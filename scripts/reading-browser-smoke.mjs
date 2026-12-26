#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { chromium } from 'playwright'
import { applyPluginBuildProfile } from './build-profile.mjs'
const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const base = source('../dist/linuxsb-base.user.js')
const suiteRelease = source('../dist/linuxsb-suite.user.js')
const nativeInfinite = source('../test/fixtures/native-infinite-scroll.js')
const skin = applyPluginBuildProfile('skin', source('../plugins/skin.user.js'), 'release')
const feed = source('../plugins/live-feed.user.js')
const resume = source('../plugins/resume-reading.user.js')
const center = source('../plugins/reading-center.user.js')
const railTools = ['checkin-calendar', 'points-ledger', 'annual-report']
  .map((id) => source(`../plugins/${id}.user.js`))
const output = resolve(process.env.READING_SCREEN_DIR || 'artifacts/reading-acceptance')
mkdirSync(output, { recursive: true })
function fixture(name, path) {
  const dom = new JSDOM(source(`../test/fixtures/${name}.html`))
  const doc = dom.window.document
  // All requests are fulfilled below. Native site scripts are excluded so this
  // suite measures the userscripts against a deterministic captured document.
  doc.querySelectorAll('script, link[rel="stylesheet"], link[rel="canonical"]').forEach((node) => node.remove())
  const canonical = doc.createElement('link'); canonical.rel = 'canonical'
  canonical.href = `https://linux.sb${path}`
  doc.head.append(canonical)
  if (name === 'home') {
    const list = doc.querySelector('.main-panel > ul.post-list')
    list.children[2].insertAdjacentHTML('beforebegin', '<li class="post-item"><div class="post-body">' +
      '<a class="post-title" data-reading-link="1" href="/topic/1">阅读验收一</a> · ' +
      '<a data-reading-link="2" href="/topic/2">阅读验收二</a></div></li>')
    const pagination = doc.querySelector('.pagination-bar'); pagination.classList.remove('sb-infinite-scroll-pagination-hidden')
    pagination.innerHTML = '<a href="/?p=2">下一页</a>'
  } else {
    doc.querySelector('.post-content-title').textContent = `阅读验收主题 ${path.endsWith('/2') ? '2' : '1'}`
  }
  const style = doc.createElement('style')
  style.textContent = `
    *,*::before,*::after{box-sizing:border-box} html,body{margin:0}
    body{font:14px/1.6 system-ui,sans-serif}a{color:inherit}
    svg{width:1em;height:1em}img{max-width:100%}.wrap{max-width:1200px;margin:auto;padding:12px}
    .home-shell{background:white;padding:24px;border-radius:12px}.forum-layout{display:flex;gap:12px;align-items:flex-start}
    .forum-main{flex:1;min-width:0}.main-panel{background:white;overflow:hidden}
    .sidebar{width:230px}ul.post-list{padding:0;list-style:none}
    li.post-item{min-height:88px;padding:12px;border-bottom:1px solid #ddd}
    li.post-entry{min-height:120px}textarea{display:block;width:100%;min-height:100px}
    @media(max-width:700px){.forum-layout{display:block}.sidebar{width:100%}}
  `
  doc.head.append(style); const html = dom.serialize(); dom.window.close()
  return html
}
const home = fixture('home', '/')
const topic = fixture('topic1', '/topic/1')
const topic2 = fixture('topic1', '/topic/2').replaceAll('/topic/1', '/topic/2')
function withNewLeftDirectory(html) {
  const dom = new JSDOM(html); const doc = dom.window.document
  doc.querySelectorAll('.forum-nav, #mobile-menu-drawer, .forum-more-region, .forum-enhancements-sidebar-list, a.forum-enhancements-link, .forum-enhancements-left-fixed')
    .forEach((node) => node.remove())
  doc.body.insertAdjacentHTML('beforeend', source('../test/fixtures/site-2026-11-left-navigation.html')); const result = dom.serialize()
  dom.window.close()
  return result
}
const newDirectoryHome = withNewLeftDirectory(home)
const newDirectoryTopic = withNewLeftDirectory(topic)
function withFullLeftRail(html) {
  const dom = new JSDOM(withNewLeftDirectory(html)); const doc = dom.window.document
  const originalCard = doc.querySelector('aside.sidebar .sidebar-card.user-card')
  const fragment = JSDOM.fragment(source('../test/fixtures/site-2026-11-full-left-rail.html'))
  originalCard.replaceWith(fragment.querySelector('.sidebar-card.user-card'))
  doc.querySelector('.forum-enhancements-left-fixed').replaceWith(fragment.querySelector('.forum-enhancements-left-fixed'))
  doc.head.append(fragment.querySelector('style')); const result = dom.serialize(); dom.window.close()
  return result
}
const fullRailHome = withFullLeftRail(home)
const fullRailTopic = withFullLeftRail(topic)
const fullBoardLinks = [
  { href: '/forum/1', label: '错误地方' }, { href: '/forum/2', label: '福利放送' },
  { href: '/forum/3', label: '资源分享' }, { href: '/forum/4', label: '技术交流' },
  { href: '/forum/5', label: '求助问答' }, { href: '/forum/6', label: '社区治理' },
  { href: '/forum/7', label: '深度思考' }, { href: '/forum/8', label: '我要推广' },
  { href: '/forum/9', label: '社区公告' }, { href: '/forum/10', label: '大禹治水' },
]
function appendRow(html, selector, row) {
  const dom = new JSDOM(html); dom.window.document.querySelector(selector).insertAdjacentHTML('beforeend', row); const result = dom.serialize()
  dom.window.close()
  return result
}
const freshTopic = appendRow(topic, 'ul.topic-post-list',
  '<li class="post-entry" id="post-999991" data-floor="401"><div class="post-content">浏览器新回复</div></li>')
const takeoverTopic = appendRow(freshTopic, 'ul.topic-post-list',
  '<li class="post-entry" id="post-999993" data-floor="402"><div class="post-content">接管后的新回复</div></li>')
const page2 = appendRow(home, 'ul.post-list',
  '<li class="post-item"><a class="post-title" href="/topic/999992">浏览器第二页</a></li>')
  .replace('<a href="/?p=2">下一页</a>', '<span>最后一页</span>')
const browser = await chromium.launch({ headless: true })
const results = []
let completed = false
async function scenario(label, options, run) {
  const context = await browser.newContext(options); context.setDefaultTimeout(8000)
  await context.tracing.start({ screenshots: true, snapshots: true, sources: true })
  const state = { fresh: false, hold: false, held: [], reads: new Map(), writes: [], errors: [] }
  context.on('page', (page) => page.on('pageerror', (error) => state.errors.push(error.message)))
  await context.route('**/*', async (route) => {
    const request = route.request(); const url = new URL(request.url())
    if (request.method() !== 'GET') {
      state.writes.push(`${request.method()} ${url.pathname}`)
      await route.abort()
      return
    }
    if (url.origin !== 'https://linux.sb') { await route.abort(); return }
    if (url.pathname === '/app/assets/plugins.js' && state.nativeInfinite) {
      await route.fulfill({ status: 200, contentType: 'application/javascript', body: nativeInfinite })
      return
    }
    if (['/', '/index.php', '/topic/1', '/topic/2'].includes(url.pathname) || /^\/forum\/(?:[1-9]|10)$/.test(url.pathname)) {
      const page = request.frame().page(); state.reads.set(page, (state.reads.get(page) || 0) + 1)
      const body = state.fullRail ? (url.pathname === '/topic/1' ? fullRailTopic : fullRailHome)
        : state.newDirectory || url.searchParams.get('boards') === 'new' ? (url.pathname === '/topic/1' ? newDirectoryTopic : newDirectoryHome)
        : url.pathname === '/topic/2' ? topic2
        : url.pathname === '/topic/1' ? (state.fresh === 2 ? takeoverTopic : state.fresh ? freshTopic : topic)
        : url.searchParams.get('p') === '2' ? page2 : home
      const served = state.nativeInfinite && url.pathname === '/'
        ? body.replace('</head>', '<script>window.__sbInfiniteScrollConfig={enabled:true,triggerDistance:100,autoLoad:true,mobileAutoLoad:false};</script><script src="/app/assets/plugins.js" defer></script></head>')
        : body
      if (state.hold && url.pathname === '/topic/1') {
        state.held.push(async () => {
          try { await route.fulfill({ status: 200, contentType: 'text/html', body: served }) }
          catch { /* The replacement navigation may already have aborted it. */ }
        })
        return
      }
      await route.fulfill({ status: 200, contentType: 'text/html', body: served })
    } else if (/\.(png|jpe?g|gif|webp|svg)$/i.test(url.pathname)) {
      await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' })
    } else { await route.fulfill({ status: 200, body: '' }) }
  })
  try {
    await run(context, state)
    assert.deepEqual(state.writes, [], `${label}: reading must not issue writes`)
    assert.deepEqual(state.errors, [], `${label}: unexpected browser exceptions`)
    results.push({ scenario: label, passed: true, ...(state.geometry ? { geometry: state.geometry } : {}) })
    console.log(`✔ ${label}`)
    await context.tracing.stop()
  } catch (error) {
    results.push({ scenario: label, passed: false, error: String(error) })
    for (const [index, page] of context.pages().entries()) {
      await page.screenshot({ path: resolve(output, `${label}-${index}.png`), fullPage: true }).catch(() => {})
    }
    await context.tracing.stop({ path: resolve(output, `${label}-trace.zip`) })
    throw error
  } finally {
    for (const release of state.held.splice(0)) await release()
    await context.close()
  }
}
async function boot(context, uiMode, path = '/', polling = false, lateDirectory = false, fullRail = false) {
  const page = await context.newPage()
  await page.goto(`https://linux.sb${path}`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(({ uiMode, polling, lateDirectory, fullRail }) => {
    localStorage.setItem('lsb_base:skin:__config', JSON.stringify({ uiMode, topicSpa: true }))
    localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1', 'true'); localStorage.setItem('lsb_base:__core:rate', '10')
    localStorage.setItem('lsb_base:__core:urlPoll', '0')
    if (fullRail) localStorage.setItem('lsb_base:checkin-calendar:__config', JSON.stringify({ autoProbe: false }))
    localStorage.setItem('lsb_base:live-feed:__config', JSON.stringify({
      jitterMs: 40, pollSec: polling ? 1 : 300, bgSec: polling ? 1 : 300,
      autoInsert: true, pauseWhileTyping: true,
    }))
    window.readingNative = {
      main: document.querySelector('main.wrap'),
      search: document.querySelector('form.search-form'),
      searchParent: document.querySelector('form.search-form')?.parentNode,
      first: document.querySelector('li.post-item'),
      userCard: document.querySelector('aside.sidebar .sidebar-card.user-card'),
      scrollTo: window.scrollTo,
    }
    if (lateDirectory) {
      window.readingLateDirectory = document.querySelector('.forum-enhancements-left-fixed'); window.readingLateDirectory.remove()
    }
  }, { uiMode, polling, lateDirectory, fullRail })
  await page.addScriptTag({ content: base })
  if (fullRail) {
    for (const content of [resume, center, ...railTools]) await page.addScriptTag({ content })
    await page.waitForFunction(() => ['reading-center', 'checkin-calendar', 'points-ledger', 'annual-report']
      .every((id) => LSB.info().plugins.some((plugin) => plugin.id === id && plugin.state === 'active')))
  }
  if (lateDirectory) {
    assert.equal(await page.evaluate(() => LSB.__core.snapshot.forums.length), 0, 'the base starts before its native directory')
    await page.evaluate(() => document.body.append(readingLateDirectory))
  }
  await page.addScriptTag({ content: skin })
  if (uiMode === 'ios27' || (page.viewportSize()?.width || 0) >= 1100) { await page.locator('#lsb-shell').waitFor({ state: 'attached' }) }
  await page.waitForFunction(() => window.LSB?.info().plugins.some((p) => p.id === 'skin' && p.state === 'active'))
  return page
}
async function settled(page, path) {
  await page.waitForFunction((expected) => location.pathname === expected && !document.documentElement.hasAttribute('data-lsb-route-phase')
    && !document.documentElement.classList.contains('lsb-canvas-route-pending')
    && !document.querySelector('main.wrap')?.hasAttribute('aria-busy'), path)
}
async function swipe(page) {
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 650 }] })
  for (const y of [560, 450, 340, 220]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y }] }); await page.waitForTimeout(40)
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await session.detach()
}
async function pointerHits(locator) {
  return locator.evaluate((node) => {
    const rect = node.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    return rect.width > 0 && rect.height > 0 && node.contains(hit) && node.scrollWidth <= node.clientWidth + 1
  })
}
try {
  for (const viewport of [{ width: 1440, height: 1080 }, { width: 1366, height: 768 }, { width: 1100, height: 640 },
    { width: 1366, height: 600 }, { width: 1366, height: 480 }]) {
    const label = `legacy-full-left-rail-${viewport.width}x${viewport.height}`
    await scenario(label, { viewport }, async (context, state) => {
      state.fullRail = true; const page = await boot(context, 'legacy', '/', false, false, true)
      const boards = page.locator('[data-lsb-shell-section="boards"]'); const me = page.locator('.lsb-shell-me')
      const first = boards.locator('a[href="/forum/1"]'); const tools = page.locator('[data-lsb-shell-section="tools"]')
      const disclosure = tools.locator('details'); const summary = tools.locator('summary'); const rail = page.locator('.lsb-shell-rail-scroll')
      const assertReachable = async (locator, message) => {
        await locator.scrollIntoViewIfNeeded(); assert.equal(await pointerHits(locator), true, message); await locator.click({ trial: true })
      }
      const assertRail = async () => {
        assert.deepEqual(await boards.locator('a').evaluateAll((nodes) => nodes.map((node) => ({
          href: node.getAttribute('href'), label: node.querySelector('.lsb-shell-link-label').textContent,
        }))), fullBoardLinks)
        const geometry = await page.evaluate(() => {
          const rect = (selector) => {
            const node = document.querySelector(selector); const box = node.getBoundingClientRect()
            return { top: box.top, bottom: box.bottom, height: box.height, width: box.width,
              clientHeight: node.clientHeight, scrollHeight: node.scrollHeight }
          }
          return { rail: rect('.lsb-shell-rail-scroll'), me: rect('.lsb-shell-me'), card: rect('.lsb-shell-me .user-card'),
            home: rect('[data-lsb-shell-section="home"]'),
            boards: rect('[data-lsb-shell-section="boards"]'), tools: rect('[data-lsb-shell-section="tools"]'),
            foot: rect('.lsb-shell-rail-foot'), boardRow: rect('[data-lsb-shell-section="boards"] a') }
        })
        assert.ok(geometry.boards.height >= 56, `boards need room for their heading and first link: ${JSON.stringify(geometry)}`)
        assert.ok(geometry.boards.height <= 200, 'the compact board area must not displace the full profile card')
        assert.ok(geometry.boardRow.height >= 24 && geometry.boardRow.height <= 30, 'board rows should be compact but still clickable')
        assert.ok(geometry.me.height >= geometry.card.height - 1 && geometry.me.scrollHeight <= geometry.me.clientHeight + 1,
          `the complete personal card must not be clipped or have its own scrollbar: ${JSON.stringify(geometry)}`)
        assert.ok(geometry.me.bottom <= geometry.home.top + 1 && geometry.home.bottom <= geometry.boards.top + 1
          && geometry.boards.bottom <= geometry.tools.top + 1, 'the left-rail sections must not overlap in their scroll flow')
        assert.ok(geometry.rail.top >= 48 && geometry.rail.bottom <= geometry.foot.top + 1,
          'the outer scrollbar must stay between the fixed header and settings footer')
        await assertReachable(first, 'the first board must remain reachable through the outer rail')
        const filters = page.locator('[data-lsb-shell-section="home"] a')
        assert.deepEqual(await filters.allTextContents(), ['全部主题', '新帖子', '我的关注', '应用广场'])
        for (const filter of await filters.all()) await assertReachable(filter, 'home filters remain reachable')
        assert.deepEqual(await tools.locator('.lsb-shell-link-label').allTextContents(), ['阅读中心', '签到日历', '积分趋势', '年度报告'])
        assert.equal(await disclosure.count(), 1, 'tools need an accessible disclosure')
        await assertReachable(summary, 'the tools disclosure remains reachable')
        assert.equal(await pointerHits(page.locator('[data-lsb-shell-settings]')), true, 'settings stay fixed and clickable')
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1
          && document.querySelector('.lsb-shell-rail-scroll').scrollWidth <= document.querySelector('.lsb-shell-rail-scroll').clientWidth + 1), true,
        'the compact rail must not introduce horizontal overflow')
        return geometry
      }
      const geometry = await assertRail(); state.geometry = geometry
      assert.equal(await disclosure.evaluate((node) => node.open), false, 'tools are initially collapsed')
      for (const tool of await tools.locator('.lsb-shell-link').all()) assert.equal(await tool.isVisible(), false)
      assert.equal(await page.evaluate(() => document.querySelector('.lsb-shell-me .user-card') === readingNative.userCard), true,
        'the full profile layout must preserve the native card identity')
      await rail.evaluate((node) => { node.scrollTop = 0 })
      await page.screenshot({ path: resolve(output, `${label}.png`) })
      const railBox = await rail.boundingBox()
      await page.mouse.move(railBox.x + railBox.width / 2, railBox.y + railBox.height / 2)
      await page.mouse.wheel(0, 2000)
      await page.waitForFunction(() => {
        const rail = document.querySelector('.lsb-shell-rail-scroll')
        return rail.scrollTop >= rail.scrollHeight - rail.clientHeight - 1
      })
      assert.equal(await me.evaluate((node) => node.scrollTop), 0, 'scrolling the rail must not scroll or clip the card internally')
      await assertReachable(me.locator('.btn-post'), 'the bottom of the personal card remains clickable')
      for (const link of await me.locator('.user-links a, .user-follow-panel-info a').all()) {
        await assertReachable(link, 'every native personal link remains reachable without a card scrollbar')
      }
      assert.equal(await page.evaluate(() => document.querySelector('.lsb-shell-me .user-card') === readingNative.userCard), true,
        'scrolling the rail must not replace the personal card')
      assert.equal(await boards.evaluate((node) => node.scrollTop), 0, 'personal-card scrolling must not move the boards')
      for (const { href } of fullBoardLinks) {
        const board = boards.locator(`a[href="${href}"]`)
        await assertReachable(board, `${href} must remain reachable in the compact board scroller`)
      }
      await summary.focus(); await summary.press('Enter')
      assert.equal(await disclosure.evaluate((node) => node.open), true, 'Enter expands tools')
      for (const tool of await tools.locator('.lsb-shell-link').all()) await assertReachable(tool, 'expanded tools remain clickable')
      await summary.focus(); await summary.press('Space')
      assert.equal(await disclosure.evaluate((node) => node.open), false, 'Space collapses tools'); await summary.click()
      await page.evaluate(() => { window.readingToolsDisclosure = document.querySelector('[data-lsb-shell-section="tools"] details') })
      await page.locator('[data-reading-link="1"]').click(); await settled(page, '/topic/1')
      await boards.evaluate((node) => { node.scrollTop = 0 }); await assertRail()
      assert.equal(await disclosure.evaluate((node) => node === readingToolsDisclosure && node.open), true,
        'entering a topic keeps the expanded tools and their native node')
      await page.goBack(); await settled(page, '/'); await boards.evaluate((node) => { node.scrollTop = 0 }); await assertRail()
      assert.equal(await disclosure.evaluate((node) => node === readingToolsDisclosure && node.open), true,
        'history restores the page without resetting the tools')
      await summary.click(); await boards.locator('a[href="/forum/10"]').click(); await settled(page, '/forum/10')
      assert.equal(await boards.locator('a[href="/forum/10"]').evaluate((node) => node.classList.contains('is-active')), true)
      assert.equal(await disclosure.evaluate((node) => node.open), false, 'collapsed tools stay collapsed through forum navigation')
      await page.goBack(); await settled(page, '/'); await boards.evaluate((node) => { node.scrollTop = 0 }); await assertRail()
      assert.equal(await disclosure.evaluate((node) => node.open), false)
    })
  }
  await scenario('legacy-last-tool-empty-catalog', { viewport: { width: 1366, height: 480 } }, async (context, state) => {
    state.fullRail = true; const page = await boot(context, 'legacy', '/', false, false, true)
    await page.evaluate(() => { for (const id of ['checkin-calendar', 'points-ledger', 'annual-report']) LSB.disable(id) })
    const host = page.locator('[data-lsb-shell-section="tools"]'); const disclosure = host.locator('details')
    const summary = host.locator('summary')
    await page.waitForFunction(() => document.querySelector('[data-lsb-shell-section="tools"]')
      .querySelectorAll('.lsb-shell-link').length === 1)
    assert.deepEqual(await host.locator('.lsb-shell-link-label').allTextContents(), ['阅读中心'])
    await page.evaluate(() => { window.readingToolsDisclosure = document.querySelector('[data-lsb-shell-section="tools"] details') })
    for (const open of [true, false]) {
      if (open) await summary.click()
      else await summary.press('Space')
      assert.equal(await disclosure.evaluate((node) => node.open), open); await page.evaluate(() => LSB.disable('reading-center'))
      await page.waitForFunction(() => !document.querySelector('[data-lsb-shell-section="tools"] .lsb-shell-link'))
      assert.equal(await summary.isVisible(), false, 'the empty catalog has no visible disclosure heading')
      assert.equal(await host.evaluate((node) => node.getBoundingClientRect().height), 0,
        'the empty catalog must not leave a blank rail section')
      await page.evaluate(() => LSB.enable('reading-center'))
      await page.waitForFunction(() => document.querySelector('[data-lsb-plugin-feature="reading-center"]'))
      assert.equal(await disclosure.evaluate((node, expectedOpen) => node === readingToolsDisclosure && node.open === expectedOpen, open), true,
        'disabling and re-enabling the last tool preserves its disclosure and expansion state')
      await summary.scrollIntoViewIfNeeded()
      assert.equal(await pointerHits(summary), true, 'the restored disclosure remains clickable in a short viewport')
      assert.equal(await pointerHits(page.locator('[data-lsb-shell-settings]')), true, 'settings remain fixed during catalog changes')
    }
    await summary.click(); const readingTool = host.locator('[data-lsb-plugin-feature="reading-center"]')
    await readingTool.scrollIntoViewIfNeeded(); assert.equal(await pointerHits(readingTool), true, 'the restored reading tool remains clickable')
    await readingTool.click(); await page.locator('[data-reading-center][data-ready="true"]').waitFor({ state: 'visible' })
    assert.deepEqual(await page.locator('[data-lsb-shell-section="boards"] a').evaluateAll((nodes) => nodes.map((node) => ({
      href: node.getAttribute('href'), label: node.querySelector('.lsb-shell-link-label').textContent,
    }))), fullBoardLinks, 'the tool catalog lifecycle must not disturb the board directory')
  })
  await scenario('ios27-full-left-directory-short', { viewport: { width: 1366, height: 600 } }, async (context, state) => {
    state.fullRail = true; const page = await boot(context, 'ios27', '/', false, false, true)
    await page.locator('[data-canvas-navigation-trigger]').click(); const links = page.locator('[data-canvas-navigation-link][href^="/forum/"]')
    assert.deepEqual(await links.evaluateAll((nodes) => nodes.map((node) => ({ href: node.getAttribute('href'), label: node.textContent }))), fullBoardLinks)
    for (const { href } of fullBoardLinks) {
      const board = page.locator(`[data-canvas-navigation-link][href="${href}"]`)
      await board.scrollIntoViewIfNeeded()
      assert.equal(await pointerHits(board), true, `${href} remains reachable in the canvas navigation`)
      await board.click({ trial: true })
    }
    await page.screenshot({ path: resolve(output, 'ios27-full-left-directory-short.png') })
  })
  for (const uiMode of ['legacy', 'ios27']) {
    for (const path of ['/?boards=new', '/topic/1?boards=new']) {
      const label = `${uiMode}-new-left-directory-${path.startsWith('/topic/') ? 'topic' : 'home'}`
      await scenario(label, { viewport: { width: 1440, height: 1000 } }, async (context, state) => {
        state.newDirectory = true; const page = await boot(context, uiMode, path, false, true)
        const selector = uiMode === 'legacy' ? '[data-lsb-shell-section="boards"] a' : '[data-canvas-navigation-link]'
        const assertDirectory = async () => {
          if (uiMode === 'ios27') await page.locator('[data-canvas-navigation-trigger]').click()
          const links = page.locator(selector)
          assert.deepEqual(await links.evaluateAll((nodes) => nodes.filter((node) => /^\/forum\//.test(node.getAttribute('href')))
            .map((node) => ({ href: node.getAttribute('href'), label: (node.querySelector('.lsb-shell-link-label') || node).textContent }))),
          [{ href: '/forum/1', label: '错误地方' }, { href: '/forum/10', label: '大禹治水' }])
          const following = page.locator(uiMode === 'legacy' ? '[data-lsb-shell-section="home"] a[href="/index.php?sort=following"]'
            : '[data-canvas-navigation-link][href="/index.php?sort=following"]')
          assert.equal((await following.textContent()).trim(), '我的关注')
          const first = page.locator(`${selector}[href="/forum/1"]`)
          assert.equal(await first.isVisible(), true)
          assert.equal(await first.evaluate((node) => {
            const rect = node.getBoundingClientRect()
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
            return node.contains(hit) && rect.width > 0 && rect.height > 0 && node.scrollWidth <= node.clientWidth + 1
          }), true, 'the directory link must fit and receive pointer input')
          return first
        }
        await assertDirectory()
        if (uiMode === 'legacy') assert.equal(await page.locator('[data-lsb-shell-section="boards"] a[href="/forum/10"] .lsb-shell-count').textContent(), '0')
        await page.screenshot({ path: resolve(output, `${label}.png`) })
        if (uiMode === 'ios27') await page.locator('[data-surface="navigation-sheet"] [data-canvas-close]').click()
        if (path.startsWith('/topic/')) await page.locator('#lsb-shell .lsb-shell-brand').click()
        else await page.locator('[data-reading-link="1"]').click()
        await settled(page, path.startsWith('/topic/') ? '/' : '/topic/1'); const first = await assertDirectory(); await first.click()
        await settled(page, '/forum/1')
        assert.equal(await page.evaluate(() => readingLateDirectory.isConnected), true, 'routing retains the native directory source')
      })
    }
    for (const touch of [false, true]) {
      const label = `${uiMode}-reading-center-${touch ? 'touch' : 'desktop'}`
      await scenario(label, { viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
        ...(touch ? { hasTouch: true, isMobile: true } : {}) }, async (context, state) => {
        const page = await boot(context, uiMode)
        await page.evaluate(() => {
          localStorage.setItem('lsb_base:resume-reading:positions', JSON.stringify({
            1: { f: 18, p: 2, title: '阅读验收主题 1', ts: Date.now() },
            2: { f: 5, p: 1, title: '另一篇稍后阅读', ts: Date.now() - 1000 },
          }))
        })
        await page.evaluate(() => localStorage.setItem('lsb_base:reading-center:held-topics', JSON.stringify({
          991: { title: '等待中的追踪帖', baseline: 4, latest: 4, addedAt: 100 },
          992: { title: '有新回复的追踪帖', baseline: 4, latest: 6, addedAt: 200 },
        })))
        await page.addScriptTag({ content: resume }); await page.addScriptTag({ content: center })
        const activate = async (locator) => touch ? locator.tap() : locator.click()
        const open = async () => {
          if (uiMode === 'ios27') {
            await activate(page.getByRole('button', { name: touch ? '更多工具' : '打开工具', exact: true }))
            await activate(page.locator('[data-tool-action="plugin-features-sheet"]'))
            await activate(page.locator('[data-plugin-feature-action="reading-center"]'))
          } else if (touch) {
            await activate(page.locator('.lsb-launcher'))
            await activate(page.locator('.lsb-tab').filter({ hasText: /^阅读中心$/ }))
          } else {
            const tools = page.locator('[data-lsb-shell-section="tools"] details')
            if (!await tools.evaluate((node) => node.open)) await activate(tools.locator('summary'))
            await activate(page.locator('[data-lsb-rpc="reading-center:open"]'))
          }
          await page.locator('[data-reading-center][data-ready="true"]').waitFor()
        }
        const before = state.reads.get(page); await open(); const view = page.locator('[data-reading-center]')
        const observed = view.locator('[data-reading-observed]')
        assert.equal(await observed.isVisible(), false, 'filter is specific to tracked topics')
        await activate(view.locator('[data-reading-tab="held"]'))
        assert.equal(await view.locator('[data-reading-topic]').count(), 2)
        assert.match(await view.locator('[data-reading-held-count]').textContent(), /1 \/ 2/)
        await activate(observed)
        assert.equal(await observed.getAttribute('aria-pressed'), 'true')
        assert.equal(await view.locator('[data-reading-topic="991"]').count(), 0)
        assert.equal(await view.locator('[data-reading-topic="992"]').count(), 1)
        await activate(observed)
        assert.equal(await observed.getAttribute('aria-pressed'), 'false')
        assert.equal(await view.locator('[data-reading-topic]').count(), 2)
        assert.equal(state.reads.get(page), before, 'filter, count and restore must not fetch site pages')
        await activate(view.locator('[data-reading-tab="recent"]'))
        assert.equal(await view.locator('[data-reading-topic="1"] a').first().getAttribute('href'), '/topic/1?p=2&floor=18')
        await activate(view.locator('[data-reading-topic="1"] [data-reading-save]')); await activate(view.locator('[data-reading-tab="later"]'))
        await view.locator('input[type="search"]').fill('阅读验收'); assert.equal(await view.locator('[data-reading-topic]').count(), 1)
        assert.equal(state.reads.get(page), before, 'opening/searching/saving must not fetch site pages')
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1
          && document.querySelector('[data-reading-center]').scrollWidth <= document.querySelector('[data-reading-center]').clientWidth + 1), true)
        if (touch) assert.ok(await view.evaluate((node) => node.clientWidth >= 300), 'touch reading content needs the panel width')
        await page.screenshot({ path: resolve(output, `${label}.png`) })
        await activate(view.locator('[data-reading-topic="1"] .lsb-reading-actions a')); await settled(page, '/topic/1')
        await page.waitForFunction(() => {
          const target = document.querySelector('li.post-entry[data-floor="18"]'); const rect = target?.getBoundingClientRect()
          return rect && rect.top < innerHeight && rect.bottom > 0
        })
        assert.equal(new URL(page.url()).search, '?p=2&floor=18'); assert.equal(await view.count(), 0, 'continue reading dismisses the panel')
        assert.equal(await page.locator('[data-reading-toggle="1"]').getAttribute('aria-pressed'), 'true'); await page.goBack()
        await settled(page, '/'); await open(); await activate(view.locator('[data-reading-tab="later"]'))
        assert.equal(await view.locator('[data-reading-topic="1"]').count(), 1)
        await activate(view.locator('[data-reading-topic="1"] [data-reading-remove]'))
        assert.equal(await view.locator('[data-reading-topic]').count(), 0); await page.evaluate(() => LSB.disable('reading-center'))
        assert.equal(await page.locator('[data-reading-center], [data-reading-toggle]').count(), 0)
      })
    }
    await scenario(`${uiMode}-desktop`, { viewport: { width: 1440, height: 1000 } }, async (context, state) => {
      const page = await boot(context, uiMode); const panel = page.locator('.home-shell .main-panel')
      // No synthetic route event: initial mounting alone must enable scrolling.
      const box = await panel.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 400))
      await page.mouse.wheel(0, 20000); await page.locator('a[href="/topic/999992"]').waitFor({ state: 'attached' })
      await page.locator('[data-reading-link="1"]').scrollIntoViewIfNeeded()
      await page.evaluate(() => {
        window.readingHomeScroll = window.scrollY; window.readingShell = document.querySelector('#lsb-shell')
      })
      await page.locator('[data-reading-link="1"]').click(); await settled(page, '/topic/1')
      assert.equal(await page.evaluate(() => document.querySelector('#lsb-shell') === readingShell), true)
      await page.addScriptTag({ content: feed })
      await page.evaluate(async () => { window.readingFeed = await LSB.bus.request('live-feed:debug'); await readingFeed.pollOnce() })
      const editor = page.locator('form.ajax-reply-form textarea'); await editor.fill('保留中文输入草稿🙂')
      await editor.evaluate((el) => { window.readingEditor = el; el.setSelectionRange(2, 6); window.readingInputScroll = scrollY })
      state.fresh = true; await page.evaluate(() => readingFeed.pollOnce()); assert.equal(await page.locator('#post-999991').count(), 0)
      assert.deepEqual(await editor.evaluate((el) => ({ focused: document.activeElement === el, value: el.value, start: el.selectionStart, end: el.selectionEnd })),
        { focused: true, value: '保留中文输入草稿🙂', start: 2, end: 6 })
      assert.ok(await page.evaluate(() => Math.abs(scrollY - readingInputScroll) <= 2), 'reply notification must not scroll the editor')
      await editor.fill(''); await page.locator('.post-content-title').click(); await page.locator('#post-999991').waitFor({ state: 'attached' })
      await page.evaluate(() => readingFeed.pollOnce()); assert.equal(await page.locator('#post-999991').count(), 1)
      await page.evaluate(() => LSB.disable('live-feed')); await page.goBack(); await settled(page, '/')
      assert.equal(await page.evaluate(() => document.querySelector('li.post-item') === readingNative.first), true)
      assert.ok(await page.evaluate(() => Math.abs(scrollY - readingHomeScroll) <= 2), 'history restores the actual home scroll root')
      // Hold the first navigation, commit the second, then let the old transport finish.
      state.hold = true; await page.locator('[data-reading-link="1"]').click()
      await page.waitForFunction(() => document.documentElement.classList.contains('lsb-canvas-route-pending'))
      await page.locator('[data-reading-link="2"]').click(); await settled(page, '/topic/2')
      assert.ok(state.held.length, 'first response really remained in flight')
      for (const release of state.held.splice(0)) await release()
      assert.match(await page.locator('.post-content-title').textContent(), /主题 2/)
      await page.goBack(); await settled(page, '/'); await page.locator('[data-reading-link="1"]').click()
      await page.waitForFunction(() => document.documentElement.classList.contains('lsb-canvas-route-pending'))
      await page.evaluate(() => LSB.disable('skin'))
      for (const release of state.held.splice(0)) await release()
      await page.waitForTimeout(100); assert.equal(await page.locator('#lsb-shell').count(), 0); assert.equal(new URL(page.url()).pathname, '/')
      assert.equal(await page.evaluate(() => readingNative.first.isConnected
        && readingNative.search.parentNode === readingNative.searchParent && window.scrollTo === readingNative.scrollTo
        && !document.documentElement.hasAttribute('data-lsb-route-phase')), true)
    })
    await scenario(`${uiMode}-touch`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, async (context) => {
      const page = await boot(context, uiMode); assert.equal(await page.evaluate(() => navigator.maxTouchPoints > 0), true)
      if (uiMode === 'legacy') assert.equal(await page.locator('#lsb-shell').count(), 0, 'narrow legacy retains native flow')
      await swipe(page); await page.waitForFunction(() => scrollY > 100)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
      await page.locator('[data-reading-link="1"]').tap(); await settled(page, '/topic/1')
      await page.locator('form.ajax-reply-form textarea').fill('触屏草稿')
      assert.equal(await page.locator('form.ajax-reply-form textarea').inputValue(), '触屏草稿')
      await page.locator('form.ajax-reply-form textarea').fill(''); await page.goBack(); await settled(page, '/')
      assert.equal(await page.evaluate(() => readingNative.first.isConnected), true)
      await page.screenshot({ path: resolve(output, `${uiMode}-touch.png`) })
    })
  }
  for (const uiMode of ['legacy', 'ios27']) for (const width of [1440, 390]) {
    await scenario(`${uiMode}-${width}-stable-thread-controls`, { viewport: { width, height: 1000 }, reducedMotion: 'reduce' }, async (context) => {
      const page = await boot(context, uiMode, '/topic/1')
      await page.evaluate(() => {
        const style = document.createElement('style'); style.textContent = '.quote-threads-is-collapsed{display:none}'
        document.head.append(style); const list = document.querySelector('ul.topic-post-list')
        list.innerHTML = Array.from({ length: 30 }, (_, index) => {
          const floor = index + 1
          const root = Math.floor(index / 10) * 10 + 1
          return `<li class="post-item post-entry" id="post-${floor}" data-floor="${floor}"${root !== floor ? ` data-quote-threads-parent-floor="${root}"` : ''}><div class="post-meta"><a class="post-floor" href="/topic/1?floor=${floor}">#${floor}</a></div><div class="post-content">Thread reply ${floor}</div></li>`
        }).join('')
      })
      const toggle = page.locator('[data-quote-threads-toggle="1"]'); await toggle.waitFor({ state: 'visible' }); await toggle.focus()
      await page.evaluate(() => {
        window.threadControl = document.querySelector('[data-quote-threads-toggle="1"]')
        window.otherThreadControl = document.querySelector('[data-quote-threads-toggle="11"]')
      })
      await toggle.press('Enter'); assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
      assert.equal(await page.evaluate(() => document.activeElement === threadControl
        && otherThreadControl === document.querySelector('[data-quote-threads-toggle="11"]')), true)
      await page.locator('#post-10').waitFor({ state: 'visible' }); await toggle.press('Enter')
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false'); await page.locator('#post-10').waitFor({ state: 'hidden' })
      await toggle.scrollIntoViewIfNeeded(); assert.equal(await pointerHits(toggle), true, 'collapsed branch control stays clickable')
      assert.equal(await page.evaluate(() => document.activeElement === threadControl), true)
      await page.evaluate(() => document.querySelector('ul.topic-post-list').insertAdjacentHTML('beforeend',
        '<li class="post-item post-entry" id="post-31" data-floor="31" data-quote-threads-parent-floor="2"><div class="post-meta"><a class="post-floor" href="/topic/1?floor=31">#31</a></div><div class="post-content">New nested reply</div></li>'))
      await page.waitForFunction(() => document.querySelector('#post-31').classList.contains('quote-threads-is-collapsed'))
      assert.equal(await page.evaluate(() => document.activeElement === threadControl && otherThreadControl.isConnected), true)
      await page.screenshot({ path: resolve(output, `${uiMode}-${width}-thread-controls.png`) })
    })
  }
  await scenario('shared-context-tabs', { viewport: { width: 1440, height: 1000 } }, async (context, state) => {
    const left = await boot(context, 'legacy', '/topic/1', true); await left.addScriptTag({ content: feed })
    const right = await boot(context, 'ios27', '/topic/1', true); await right.addScriptTag({ content: feed })
    const role = (page) => page.evaluate(async () => (await LSB.bus.request('live-feed:debug')).role())
    let roles
    const deadline = Date.now() + 8000
    do {
      roles = await Promise.all([role(left), role(right)])
      if (roles.includes('leader') && roles.includes('follower')) break
      await left.waitForTimeout(100)
    } while (Date.now() < deadline)
    assert.deepEqual(roles.slice().sort(), ['follower', 'leader']); const leader = roles[0] === 'leader' ? left : right
    const follower = leader === left ? right : left; const beforeLeader = state.reads.get(leader)
    const beforeFollower = state.reads.get(follower); await follower.waitForTimeout(1600)
    assert.ok(state.reads.get(leader) > beforeLeader, 'leader continues polling')
    assert.equal(state.reads.get(follower), beforeFollower, 'settled follower does not duplicate polling'); state.fresh = true
    await leader.evaluate(async () => (await LSB.bus.request('live-feed:debug')).pollOnce())
    await follower.locator('#post-999991').waitFor({ state: 'attached' })
    assert.equal(state.reads.get(follower), beforeFollower, 'shared replies arrive without a follower GET')
    assert.equal(await follower.locator('#post-999991').count(), 1); await leader.close()
    console.log('  waiting for the surviving tab to take over the real heartbeat lease…')
    await follower.waitForFunction(async () => (await LSB.bus.request('live-feed:debug')).role() === 'leader', null, { timeout: 45000 })
    state.fresh = 2; await follower.evaluate(async () => (await LSB.bus.request('live-feed:debug')).pollOnce())
    await follower.locator('#post-999993').waitFor({ state: 'attached' }); assert.equal(await follower.locator('#post-999991').count(), 1)
    assert.equal(await follower.locator('#post-999993').count(), 1)
  })
  for (const order of ['base-first', 'suite-first']) {
    await scenario(`fresh-visit-new-posts-soft-hop-${order}`, { viewport: { width: 1440, height: 1000 } }, async (context, state) => {
      state.fullRail = true; state.nativeInfinite = true
      await context.addInitScript(() => {
        window.__readingNavLog = []; window.addEventListener('beforeunload', () => window.__readingNavLog.push('beforeunload'))
        const origPush = history.pushState.bind(history)
        history.pushState = function (...args) {
          window.__readingNavLog.push(`pushState:${args[2]}`)
          return origPush(...args)
        }
      })
      const scripts = order === 'base-first' ? [base, suiteRelease] : [suiteRelease, base]
      for (const content of scripts) await context.addInitScript({ content })
      const page = await context.newPage()
      await page.goto('https://linux.sb/', { waitUntil: 'load' })
      await page.waitForFunction(() => window.LSB?.info?.().plugins?.some((p) => p.id === 'skin' && p.state === 'active'))
      assert.equal(await page.evaluate(() => LSB.__core.site.nativeListOwned()), false)
      assert.equal(await page.evaluate(() => window.__sbInfiniteScrollConfig?.enabled), false)
      await page.locator('[data-lsb-shell-section="home"] a[href="/index.php?sort=post"]').click(); await settled(page, '/index.php')
      assert.equal(await page.evaluate(() => location.search), '?sort=post')
      assert.equal(await page.evaluate(() => window.__readingNavLog.includes('beforeunload')), false)
      assert.equal(await page.evaluate(() => window.__readingNavLog.includes('pushState:https://linux.sb/index.php?sort=post')), true)
      await page.locator('[data-reading-link="1"]').click(); await settled(page, '/topic/1')
      assert.equal(await page.evaluate(() => window.__readingNavLog.includes('beforeunload')), false)
      assert.equal(await page.evaluate(() => window.__readingNavLog.includes('pushState:https://linux.sb/topic/1')), true)
    })
  }
  completed = true
} finally {
  writeFileSync(resolve(output, 'results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), completed, results }, null, 2) + '\n')
  await browser.close()
}
