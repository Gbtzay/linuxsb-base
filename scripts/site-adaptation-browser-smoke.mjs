#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { chromium } from 'playwright'
import { composeSkinSource } from './build-skin.mjs'
import { applyPluginBuildProfile } from './build-profile.mjs'
import { nativeTopicReaderFixtures } from '../test/fixtures/site-native-topic-readers.mjs'

const output = resolve(process.env.SITE_ADAPTATION_DIR || 'artifacts/site-adaptation')
mkdirSync(output, { recursive: true })
const base = readFileSync('dist/linuxsb-base.user.js', 'utf8')
const skin = applyPluginBuildProfile('skin', process.env.SITE_ADAPTATION_USE_SOURCE === '1'
  ? composeSkinSource() : readFileSync('plugins/skin.user.js', 'utf8'), 'release')
const nativeNode = readFileSync('test/fixtures/native-node.js', 'utf8')
const nativeLayoutCss = `
  *,*::before,*::after{box-sizing:border-box}html,body{margin:0}
  html{min-height:100%;overflow-y:scroll;scrollbar-gutter:stable;background:#f4f4f4}
  body{font:14px/1.5 system-ui,sans-serif}a{color:inherit;text-decoration:none}
  svg{width:1em;height:1em}img{max-width:100%}
  .wrap{max-width:1200px;margin:0 auto;padding:12px}
  .home-shell{background:#fff;border:1px solid #e8e8e8;border-radius:6px;padding:24px;overflow:visible}
  .home-shell .forum-layout{gap:24px}.forum-layout{display:flex;gap:12px;align-items:flex-start}
  @media(min-width:721px){.forum-layout-has-sidebar{display:grid;grid-template-columns:minmax(0,1fr) 230px}}
  .forum-main{flex:1;min-width:0}.main-panel{background:#fff;border-radius:6px;overflow:hidden}
  .sidebar{width:230px;flex-shrink:0;display:grid;gap:12px;align-content:start}
  .forum-enhancements-left-fixed{position:fixed;z-index:20;top:60px;width:144px}
  @media(min-width:1536px){.wrap>.forum-enhancements-page-content{margin-left:148px;min-width:0}}
  ul.post-list{margin:0;padding:0;list-style:none}li.post-item{min-height:72px;padding:12px;border-bottom:1px solid #ddd}
  li.post-entry{min-height:140px}.post-topic-title{display:flex;flex-wrap:wrap;gap:6px 10px;margin-bottom:6px}
  .nb-editor-title-guard{overflow:hidden;unicode-bidi:isolate}h1{font-size:18px;margin:0}
  textarea{width:100%;min-height:100px}
  .modal-backdrop{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;padding:16px;background:rgb(17 24 39 / 42%)}
  .modal-backdrop[hidden]{display:none!important}
  .modal-panel{width:min(460px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#fff;border:1px solid #ddd;border-radius:6px}
  .modal-head{display:flex;justify-content:space-between;padding:12px 14px}.modal-body{padding:14px}
  @media(max-width:700px){.forum-layout{display:block}.sidebar{width:100%}}
`

function fixture(topic = false, wrapped = true) {
  const dom = new JSDOM(readFileSync(`test/fixtures/${topic ? 'topic1' : 'home'}.html`, 'utf8'))
  const doc = dom.window.document
  doc.querySelectorAll('script, link[rel="stylesheet"], link[rel="canonical"]').forEach(node => node.remove())
  const style = doc.createElement('style')
  style.textContent = nativeLayoutCss
  doc.head.append(style)
  const canonical = doc.createElement('link')
  canonical.rel = 'canonical'; canonical.href = `https://linux.sb${topic ? '/topic/1' : '/'}`
  doc.head.append(canonical)
  const shell = doc.querySelector('main.wrap > .home-shell')
  assert.ok(shell, 'the captured layout must have the native home-shell')
  if (wrapped) {
    const wrapper = doc.createElement('div')
    wrapper.className = 'forum-enhancements-page-content'
    shell.replaceWith(wrapper); wrapper.append(shell)
  }
  doc.querySelectorAll('.sidebar-promotions-card, .pagination-bar, #notify-modal').forEach(node => node.remove())
  if (topic) {
    doc.querySelector('.post-topic-title').classList.add('nb-editor-title-guard')
    doc.querySelector('.post-content-title').textContent = 'Native wrapper topic title'
    doc.title = 'Native wrapper topic title - LINUX SB'
    const list = doc.querySelector('ul.topic-post-list')
    const first = list.querySelector('.post-entry')
    while (list.children.length < 70) list.append(first.cloneNode(true))
    for (const [index, post] of [...list.children].entries()) {
      post.id = `post-${70000 + index}`; post.dataset.floor = String(index + 1)
    }
    doc.querySelector('.main-panel').insertAdjacentHTML('afterbegin', '<button type="button" data-node-open data-node-url="/offline-node-picker">Add node</button>')
  } else {
    doc.querySelector('a.post-title').href = '/topic/1'
    const sidebar = doc.querySelector('aside.sidebar')
    sidebar.insertAdjacentHTML('afterbegin', '<section class="sidebar-card sidebar-promotions-card"><a href="#offline-ad">离线广告</a></section>')
    sidebar.insertAdjacentHTML('beforeend', '<section class="sidebar-card node-updates-card"><h2>Node updates</h2><ul class="node-updates-list"><li><a href="/node/7">Offline node</a></li></ul></section>')
  }
  doc.body.insertAdjacentHTML('beforeend', '<div id="notify-modal" class="modal-backdrop" hidden><section class="modal-panel"><div class="modal-head"><strong id="notify-modal-title"></strong><button type="button" data-modal-close>Close</button></div><div id="notify-modal-body" class="modal-body"></div></section></div>')
  const html = dom.serialize()
  dom.window.close()
  return html
}

const fixtures = { '/': fixture(), '/topic/1': fixture(true) }
const oldFixtures = { '/': fixture(false, false), '/topic/1': fixture(true, false) }
const readerFixtures = nativeTopicReaderFixtures(nativeLayoutCss)
const readerScripts = new Map([['/offline/base.js', base], ['/offline/skin.js', skin],
  ['/offline/topic-readers.js', readFileSync('test/fixtures/native-topic-readers.js', 'utf8')]])
const picker = '<form data-node-add-form data-node-picker><div data-node-pending-tags></div><div data-node-pending-inputs></div><input data-node-search aria-label="Node search"><div data-node-dropdown hidden><div data-node-results><button type="button" data-node-result data-node-id="7" data-node-name="Offline node">Offline node</button></div></div><input data-node-action><button type="submit" data-node-add-btn>Add</button></form>'
const browser = await chromium.launch({ headless: true })
const results = []

async function scenario(label, mode, path, width, wrapped, run, readers = false) {
  if (process.env.SITE_ADAPTATION_CASE && !label.includes(process.env.SITE_ADAPTATION_CASE)) return
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  if (readers) context.setDefaultTimeout(6000)
  const page = await context.newPage()
  const state = { writes: [], errors: [], navigations: 0, pickerReads: 0, unexpected: [], relayReads: 0 }
  page.on('pageerror', error => state.errors.push(error.message))
  await page.addInitScript(mode => {
    localStorage.setItem('lsb_base:skin:__config', JSON.stringify({ uiMode: mode, topicSpa: true }))
    localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1', 'true')
    localStorage.setItem('lsb_base:__core:urlPoll', '0')
  }, mode)
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') { state.writes.push(`${request.method()} ${url.pathname}`); await route.abort(); return }
    if (url.origin !== 'https://linux.sb') { if (readers) state.unexpected.push(url.origin); await route.abort(); return }
    if (readers) {
      const html = readerFixtures.get(url.pathname === '/index.php' && !url.search ? '/' : url.pathname + url.search)
        || (url.pathname === '/direct_messages/7' && url.searchParams.get('draft') === '> 示例\n' && readerFixtures.get(url.pathname))
      if (html) {
        if (request.isNavigationRequest()) state.navigations++
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      }
      if (readerScripts.has(url.pathname)) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: readerScripts.get(url.pathname) })
      if (url.pathname === '/app/assets/index.svg') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
      if (url.pathname === '/offline/relay-preview') {
        state.relayReads++
        return route.fulfill({ json: { ok: true, title: '邀请码接力', html: '<p>离线只读预览</p>' } })
      }
      if (url.pathname === '/offline/reader-image.svg') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="steelblue"/></svg>' })
      state.unexpected.push(url.pathname + url.search)
      return route.abort()
    }
    if (url.pathname === '/offline-node-picker') {
      state.pickerReads++
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, form_html: picker }) })
    } else if (['/', '/index.php', '/topic/1'].includes(url.pathname)) {
      if (request.isNavigationRequest()) state.navigations++
      await route.fulfill({ contentType: 'text/html', body: (wrapped ? fixtures : oldFixtures)[url.pathname === '/index.php' ? '/' : url.pathname] })
    } else await route.abort()
  })
  try {
    await page.goto(`https://linux.sb${path}`, { waitUntil: 'domcontentloaded' })
    if (!readers) await page.evaluate(() => {
      window.openModal = (title, html) => {
        document.getElementById('notify-modal-title').textContent = title
        document.getElementById('notify-modal-body').innerHTML = html
        document.getElementById('notify-modal').hidden = false
      }
      window.showToast = message => { throw new Error(message) }
      document.querySelector('[data-modal-close]').addEventListener('click', () => {
        document.getElementById('notify-modal').hidden = true
        document.getElementById('notify-modal-body').replaceChildren()
      })
      window.nativeNodeCard = document.querySelector('.node-updates-card')
      if (nativeNodeCard) {
        nativeNodeCard.dataset.clicks = '0'
        nativeNodeCard.querySelector('a').addEventListener('click', event => {
          event.preventDefault(); nativeNodeCard.dataset.clicks = String(Number(nativeNodeCard.dataset.clicks) + 1)
        })
      }
    })
    if (!readers) {
      await page.addScriptTag({ content: nativeNode })
      await page.addScriptTag({ content: base })
      await page.addScriptTag({ content: skin })
    }
    await page.waitForFunction(() => window.LSB?.info().plugins.some(plugin => plugin.id === 'skin' && plugin.state === 'active'))
    await page.waitForTimeout(200)
    await run(page, state)
    assert.deepEqual(state.writes, [], 'adaptation must not send native writes')
    assert.deepEqual(state.unexpected, [], 'reader scenarios allow only the enumerated offline fixtures')
    assert.deepEqual(state.errors, [])
    results.push({ scenario: label, passed: true, ...state })
    console.log(`PASS ${label}`)
  } catch (error) {
    results.push({ scenario: label, passed: false, error: String(error), ...state })
    await page.screenshot({ path: resolve(output, `${label}-failure.png`) }).catch(() => {})
    console.error(`FAIL ${label}: ${error}`)
  } finally { await context.close() }
}

async function geometry(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('.main-panel')
    const rect = panel.getBoundingClientRect()
    const wrapper = document.querySelector('.forum-enhancements-page-content')
    const aside = document.querySelector('#lsb-shell-aside')
    return { panelTop: rect.top, panelRight: rect.right, panelBottom: rect.bottom, height: panel.clientHeight,
      scrollHeight: panel.scrollHeight, panelY: panel.scrollTop, overflow: getComputedStyle(panel).overflowY,
      windowY: window.scrollY, documentY: document.scrollingElement.scrollTop, bodyY: document.body.scrollTop,
      documentHeight: document.documentElement.scrollHeight, viewport: innerHeight,
      wrapperMargin: wrapper ? getComputedStyle(wrapper).marginLeft : null,
      wrapperHeight: wrapper?.getBoundingClientRect().height, asideLeft: aside?.getBoundingClientRect().left }
  })
}

async function wheelPanel(page) {
  const before = await geometry(page)
  assert.equal(before.overflow, 'auto')
  assert.ok(before.scrollHeight > before.height + 100, `the panel needs bounded overflow: ${JSON.stringify(before)}`)
  assert.ok(before.documentHeight <= before.viewport + 1, `outer document must stay bounded: ${JSON.stringify(before)}`)
  if (before.wrapperMargin !== null) assert.equal(before.wrapperMargin, '0px', 'native left-rail spacing must not consume the shell content width')
  await page.mouse.move(before.panelRight - 70, before.panelTop + Math.min(150, before.height / 2))
  await page.mouse.wheel(0, 500)
  await page.waitForFunction(() => document.querySelector('.main-panel').scrollTop > 100)
  const after = await geometry(page)
  assert.equal(after.documentY, 0)
  assert.equal(after.bodyY, 0)
  assert.equal(after.windowY, after.panelY, 'the native window bridge must track the actual inner panel')
  await page.evaluate(() => window.scrollTo(0, 320))
  assert.equal((await geometry(page)).panelY, 320)
  return { before, after }
}

try {
  await scenario('ios27-home-site-rail', 'ios27', '/', 1440, true, async (page, state) => {
    const toggle = page.locator('[data-canvas-site-status-expand]')
    const rail = page.locator('[data-canvas-site-status-body]')
    const ad = rail.getByRole('link', { name: '离线广告' })
    const panel = page.locator('main .main-panel')
    state.gaps = {}
    for (const width of [1440, 1920, 1100]) {
      await page.setViewportSize({ width, height: 900 })
      const closed = await panel.boundingBox()
      assert.equal(await rail.isVisible(), false)
      await toggle.click()
      await ad.waitFor()
      const opened = await panel.boundingBox()
      const gap = (await rail.boundingBox()).x - (opened.x + opened.width)
      state.gaps[width] = gap
      assert.ok(gap > 0, `${width}px: gap between the post list and the expanded ad rail was ${gap}px`)
      assert.equal(opened.x, closed.x, 'opening the rail must keep the left edge of the list in place')
      await ad.click({ trial: true })
      const adBox = await ad.boundingBox()
      const hit = await panel.evaluate((node, point) => {
        const target = document.elementFromPoint(...point)
        return { inside: node.contains(target), tag: target?.tagName, className: target?.className }
      }, [opened.x + opened.width - 24, adBox.y + adBox.height / 2])
      assert.ok(hit.inside, `the post list must own its right edge alongside the ad: ${JSON.stringify({ opened, adBox, hit })}`)
      if (width === 1440) await wheelPanel(page)
      if (width === 1100) {
        await page.setViewportSize({ width: 1099, height: 900 })
        await toggle.waitFor({ state: 'hidden' })
        await page.locator('[data-canvas-site-status-expand][aria-expanded="false"]').waitFor({ state: 'attached' })
        assert.ok(Math.abs((await panel.boundingBox()).width - closed.width) <= 1, 'leaving wide mode must release the rail space')
        await page.setViewportSize({ width, height: 900 })
        await toggle.waitFor()
      } else await toggle.click()
      assert.equal(await rail.isVisible(), false)
      assert.equal((await panel.boundingBox()).width, closed.width, 'the collapsed list must recover its width')
    }
  })
  for (const mode of ['legacy', 'ios27']) {
    const readerScenario = (name, run) => scenario(`${mode}-native-readers-${name}`, mode, '/', 1440, true, run, true)
    const navigateTopic = async (page, id) => {
      await page.locator(`main a[href="/topic/${id}"]`).first().click()
      await page.waitForFunction(id => location.pathname === `/topic/${id}` && !document.documentElement.hasAttribute('data-lsb-route-phase'), id)
    }
    await readerScenario('relay-highlight-reward', async (page, state) => {
      const title = page.locator('main a.post-title[href="/topic/35724"]')
      assert.equal(await title.evaluate(node => getComputedStyle(node).color), 'rgb(217, 75, 75)')
      await navigateTopic(page, 35724)
      assert.equal(await page.locator('h1.post-content-title a').evaluate(node => getComputedStyle(node).color), 'rgb(217, 75, 75)')
      const opener = page.locator('.invite-relay-panel [data-invite-relay-open]')
      await opener.click()
      const dialog = page.locator('body > dialog.invite-relay-dialog:modal')
      await dialog.getByText('离线只读预览').waitFor()
      assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true)
      await dialog.locator('[data-invite-relay-close]').click()
      await page.waitForFunction(() => document.activeElement.matches('[data-invite-relay-open]') && !document.querySelector('dialog:modal'))
      assert.equal(state.relayReads, 1)
      await page.evaluate(() => {
        document.cookie = 'post_random_rewards_popup=7:10:3:ur_reply=3; Path=/; SameSite=Lax'
        document.dispatchEvent(new Event('bbs1:reply-saved'))
      })
      const reward = page.locator('.post-random-rewards-popup')
      await reward.getByText('互动奖励', { exact: true }).waitFor()
      assert.equal(await reward.evaluate(node => [[20, 20], [innerWidth - 20, 20], [innerWidth - 20, innerHeight - 20]].every(([x, y]) => node.contains(document.elementFromPoint(x, y)))), true)
      await reward.locator('[data-post-random-rewards-confirm]').click()
      await reward.waitFor({ state: 'hidden' })
      assert.equal(state.navigations, 1, 'ordinary topic navigation must retain the delegated relay and reward handlers')
    })
    await readerScenario('images-sticker-dm', async (page, state) => {
      await navigateTopic(page, 34624)
      const images = page.locator('.nb-editor-post-content img')
      await page.waitForFunction(() => document.querySelector('[data-nb-editor-image-scale]')?.getAttribute('width') === '400')
      const dimensions = () => images.evaluateAll(nodes => nodes.map(node => [node.naturalWidth, node.getBoundingClientRect().width, node.getBoundingClientRect().height]))
      assert.deepEqual(await dimensions(), [[800, 400, 200], [800, 500, 250]])
      await page.setViewportSize({ width: 390, height: 844 })
      assert.equal(await images.evaluateAll(nodes => nodes.every(node => {
        const width = node.getBoundingClientRect().width
        return width > 0 && width < 390 && width <= node.parentElement.clientWidth + 1
      })), true, 'both native image widths must fit the narrow post column')
      await navigateTopic(page, 35009)
      await page.locator('.post-content img[width="64"]').evaluate(node => node.decode())
      assert.deepEqual(await dimensions(), [[800, 64, 32]])
      assert.equal(state.navigations, 1, 'both topic responses must have arrived through SPA')
      const message = page.getByRole('link', { name: '私信对话' })
      const url = new URL(await message.getAttribute('href'))
      assert.equal(url.pathname, '/direct_messages/7')
      assert.equal(url.searchParams.get('draft'), '> 示例\n')
      await message.click()
      await page.getByRole('heading', { name: '登录后查看私信' }).waitFor()
      assert.equal(state.navigations, 2, 'entering the native DM route requires a new document, not a shell fragment')
    })
    await readerScenario('directory', async (page, state) => {
      if (mode === 'ios27') await page.locator('[data-canvas-navigation-trigger]').click()
      const entry = page.locator(mode === 'legacy' ? '.lsb-shell-link' : '[data-canvas-navigation-link]').filter({ hasText: '应用广场' })
      assert.equal(await entry.count(), 1)
      assert.equal(await entry.getAttribute('href'), '/forum_oauth_apps?view=directory')
      await entry.click()
      const card = page.locator('main .forum-oauth-client')
      await card.getByText('示例应用').waitFor()
      await page.waitForFunction(() => window.LSB?.info().plugins.some(plugin => plugin.id === 'skin' && plugin.state === 'active'))
      assert.equal(state.navigations, 2, 'the directory must keep its native document lifecycle')
      const external = card.getByRole('link', { name: '访问应用' })
      assert.deepEqual(await external.evaluate(node => [node.href, node.target, node.rel]), ['https://example.invalid/', '_blank', 'noopener noreferrer'])
      assert.equal(await page.locator('main .forum-oauth-directory').getByText('申请接入').getAttribute('href'), '/forum_oauth_apps')
    })
    for (const path of ['/', '/topic/1']) {
      const kind = path === '/' ? 'home' : 'topic'
      for (const wrapped of [true, false]) {
        const label = `${mode}-${kind}-${wrapped ? 'new-wrapper' : 'old-wrapper'}`
        await scenario(label, mode, path, 1920, wrapped, async (page, state) => {
          state.geometry = await wheelPanel(page)
          if (mode === 'legacy') assert.ok(Math.abs(state.geometry.before.panelRight - state.geometry.before.asideLeft) <= 1)
          if (kind === 'topic') {
            await page.evaluate(() => window.scrollTo(0, 0))
            assert.equal(await page.locator('main .post-content-title').isVisible(), true)
          }
          await page.screenshot({ path: resolve(output, `${label}.png`) })
          await page.setViewportSize({ width: mode === 'legacy' ? 899 : 699, height: 900 })
          await page.waitForTimeout(200)
          await page.mouse.move(350, 400)
          await page.mouse.wheel(0, 500)
          await page.waitForFunction(() => document.scrollingElement.scrollTop > 100)
          await page.setViewportSize({ width: 1920, height: 900 })
          await page.waitForTimeout(200)
          await page.evaluate(() => window.scrollTo(0, 0))
          await wheelPanel(page)
          await page.evaluate(() => LSB.disable('skin'))
          await page.waitForFunction(() => !document.documentElement.classList.contains('lsb-skin-shell-on'))
          await page.mouse.move(600, 400)
          await page.mouse.wheel(0, 500)
          await page.waitForFunction(() => document.scrollingElement.scrollTop > 100)
        })
      }
    }
    await scenario(`${mode}-new-wrapper-spa-history`, mode, '/', 1440, true, async (page, state) => {
      await wheelPanel(page)
      const homeY = (await geometry(page)).panelY
      const homeState = await page.evaluate(() => ({ state: window.history.state, panel: document.querySelector('.main-panel')?.scrollTop,
        rootClass: document.documentElement.className,
        selector: !!document.querySelector('body > main.wrap .home-shell .main-panel'),
        media: window.matchMedia('(min-width: 1100px)').matches,
        windowY: window.scrollY }))
      await page.locator('a.post-title[href="/topic/1"]').first().evaluate(node => node.click())
      await page.waitForFunction(() => location.pathname === '/topic/1' && !document.documentElement.hasAttribute('data-lsb-route-phase'))
      state.geometry = await wheelPanel(page)
      const topicY = (await geometry(page)).panelY
      await page.goBack({ waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => location.pathname === '/' && !document.documentElement.hasAttribute('data-lsb-route-phase'))
      assert.equal((await geometry(page)).panelY, homeY, `back must restore home panel position at ${page.url()}: ${JSON.stringify({ geometry: await geometry(page), homeY, homeState, state: await page.evaluate(() => window.history.state) })}`)
      await page.goForward({ waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => location.pathname === '/topic/1' && !document.documentElement.hasAttribute('data-lsb-route-phase'))
      assert.equal((await geometry(page)).panelY, topicY, `forward must restore topic panel position at ${page.url()}: ${JSON.stringify(await geometry(page))}`)
      assert.equal(state.navigations, 1, 'wrapper compatibility must preserve SPA and browser history')
    })
    await scenario(`${mode}-native-node-modal`, mode, '/topic/1', 1440, true, async (page, state) => {
      await page.locator('[data-node-open]').click()
      await page.locator('#notify-modal [data-node-search]').waitFor({ state: 'visible' })
      const hits = await page.evaluate(() => {
        const modal = document.getElementById('notify-modal')
        const points = [[20, 20], [innerWidth - 20, 100], [innerWidth / 2, 20], [innerWidth / 2, innerHeight - 20]]
        return points.map(([x, y]) => ({ x, y, owned: modal.contains(document.elementFromPoint(x, y)) }))
      })
      assert.ok(hits.every(point => point.owned), `native modal must cover the shell rails and controls: ${JSON.stringify(hits)}`)
      await page.locator('#notify-modal [data-node-result]').click()
      assert.equal(await page.locator('[name="node_batch_ids[]"]').inputValue(), '7', 'node picker result must retain the selected node')
      await page.locator('[data-node-pending-remove]').click()
      assert.equal(await page.locator('[name="node_batch_ids[]"]').count(), 0)
      assert.equal(state.pickerReads, 1)
      await page.screenshot({ path: resolve(output, `${mode}-native-node-modal.png`) })
      await page.evaluate(() => { document.getElementById('notify-modal').hidden = true })
      assert.equal(await page.locator('#notify-modal').evaluate(node => node.hidden), true)
    })
    await scenario(`${mode}-native-node-card`, mode, '/', 1440, true, async page => {
      const host = mode === 'legacy' ? '#lsb-shell-aside [data-lsb-shell-site]' : '[data-canvas-site-sidebar]'
      if (mode === 'ios27') {
        const trigger = page.locator('[data-canvas-site-trigger]')
        if (await trigger.count()) await trigger.click()
      }
      assert.equal(await page.evaluate(selector => document.querySelector(selector)?.contains(window.nativeNodeCard), host), true)
      await page.evaluate(() => {
        const card = window.nativeNodeCard
        card.querySelector('a')?.setAttribute('data-no-spa', '1')
        card.dataset.clicks = '0'
        card.querySelector('a')?.addEventListener('click', event => {
          event.preventDefault()
          card.dataset.clicks = String(Number(card.dataset.clicks || 0) + 1)
        })
      })
      await page.locator(`${host} .node-updates-card a`).evaluate(node => node.click())
      assert.equal(await page.evaluate(() => nativeNodeCard.dataset.clicks), '2', 'the original link listener and the post-adoption probe must both receive the click')
      assert.equal(await page.locator('.node-updates-card').count(), 1)
      await page.evaluate(() => LSB.disable('skin'))
      assert.equal(await page.evaluate(() => document.querySelector('aside.sidebar')?.contains(nativeNodeCard)), true)
    })
  }
} finally {
  writeFileSync(resolve(output, 'results.json'), `${JSON.stringify(results, null, 2)}\n`)
  await browser.close()
}
assert.ok(results.length > 0, 'at least one browser scenario must run')
assert.equal(results.filter(result => !result.passed).length, 0, 'site adaptation browser regressions must all pass')
