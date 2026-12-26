#!/usr/bin/env node
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { chromium } from 'playwright'
import { applyPluginBuildProfile } from './build-profile.mjs'

const output = resolve(process.env.TOPIC_SCROLL_DIR || '.superpowers/sdd/2026-11-07-topic-scroll/browser')
mkdirSync(output, { recursive: true })
const base = readFileSync('dist/linuxsb-base.user.js', 'utf8')
const skin = applyPluginBuildProfile('skin', readFileSync('plugins/skin.user.js', 'utf8'), 'release')
const topicTitle = '帖子标题应在正文顶部完整显示并自然换行，返回和重新进入后也不应复制到顶栏。'.repeat(3)
const nextTopicTitle = '短帖标题可见'
const fixtures = {}
for (const [name, path] of [['home', '/'], ['topic1', '/topic/1']]) {
  const dom = new JSDOM(readFileSync(`test/fixtures/${name}.html`, 'utf8'))
  const doc = dom.window.document
  doc.querySelectorAll('script, link[rel="canonical"]').forEach(node => node.remove())
  for (const link of doc.querySelectorAll('link[rel="stylesheet"]')) {
    const href = new URL(link.getAttribute('href'), 'https://linux.sb')
    const cached = resolve('.superpowers/sdd/2026-11-07-page-performance/assets', href.pathname.split('/').at(-1))
    const response = existsSync(cached) ? null : await fetch(href, { signal: AbortSignal.timeout(20000) })
    if (response) assert.ok(response.ok)
    const style = doc.createElement('style')
    style.textContent = response ? await response.text() : readFileSync(cached, 'utf8')
    link.replaceWith(style)
  }
  const canonical = doc.createElement('link')
  canonical.rel = 'canonical'; canonical.href = `https://linux.sb${path}`; doc.head.append(canonical)
  // Current native title guard clips overflow; the older snapshots predate this rule.
  const guardStyle = doc.createElement('style')
  guardStyle.textContent = '.nb-editor-title-guard{overflow:hidden;unicode-bidi:isolate}'
  doc.head.append(guardStyle)
  // Deterministic route links and enough content to exercise scrolling at every viewport.
  if (name === 'home') doc.querySelectorAll('a.post-title')[5].href = '/topic/1'
  else {
    doc.querySelector('.post-topic-title').classList.add('nb-editor-title-guard')
    const titleLink = doc.createElement('a')
    titleLink.href = path
    titleLink.textContent = topicTitle
    doc.querySelector('h1.post-content-title').replaceChildren(titleLink)
    doc.title = `${topicTitle} - LINUX SB`
    const list = doc.querySelector('.topic-post-list')
    const original = list.querySelector('.post-entry')
    while (list.children.length < 70) list.append(original.cloneNode(true))
    for (const [i, post] of [...list.children].entries()) {
      post.id = `post-scroll-${i + 1}`
      post.dataset.floor = String(i + 1)
    }
  }
  fixtures[path] = dom.serialize()
  dom.window.close()
}
const nextTopic = new JSDOM(fixtures['/topic/1'].replaceAll('/topic/1', '/topic/2'))
nextTopic.window.document.querySelector('h1.post-content-title a').textContent = nextTopicTitle
nextTopic.window.document.title = `${nextTopicTitle} - LINUX SB`
fixtures['/topic/2'] = nextTopic.serialize()
nextTopic.window.close()
const browser = await chromium.launch({ headless: true })
const results = []
try {
  for (const mode of ['legacy', 'ios27']) {
    for (const width of [1920, mode === 'legacy' ? 1100 : 1000, mode === 'legacy' ? 1099 : 699, 390]) {
      const wide = width >= (mode === 'legacy' ? 1100 : 700)
      const context = await browser.newContext({ viewport: { width, height: 960 }, reducedMotion: 'reduce' })
      const errors = []
      let delayedTopic = false
      let releaseTopic
      let topicRequested
      await context.route('**/*', async route => {
        const url = new URL(route.request().url())
        const html = url.origin === 'https://linux.sb' ? fixtures[url.pathname] : null
        if (delayedTopic && url.pathname === '/topic/1' && !route.request().isNavigationRequest()) {
          delayedTopic = false
          const delay = new Promise(resolveDelay => { releaseTopic = resolveDelay })
          topicRequested?.()
          await delay
        }
        if (html) await route.fulfill({ contentType: 'text/html', body: html })
        else await route.abort()
      })
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      const checkTopicTitle = async (expected = topicTitle, inViewport = false) => {
        const title = page.locator('main h1.post-content-title')
        assert.equal(await title.count(), 1)
        assert.equal(await title.textContent(), expected)
        assert.equal(await page.title(), `${expected} - LINUX SB`)
        const bounds = await title.evaluate(el => {
          const rect = el.getBoundingClientRect()
          const panel = el.closest('.main-panel').getBoundingClientRect()
          const style = getComputedStyle(el)
          const clippedAncestors = []
          for (let ancestor = el.parentElement; ancestor && !ancestor.matches('.main-panel'); ancestor = ancestor.parentElement) {
            const box = ancestor.getBoundingClientRect()
            const css = getComputedStyle(ancestor)
            if (css.display === 'none' || css.visibility === 'hidden' ||
              (css.overflowY !== 'visible' && (rect.top < box.top - 1 || rect.bottom > box.bottom + 1)) ||
              (css.overflowX !== 'visible' && (rect.left < box.left - 1 || rect.right > box.right + 1))) {
              clippedAncestors.push({ className: ancestor.className, height: box.height, overflow: css.overflow })
            }
          }
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
          return { width: rect.width, height: rect.height, top: rect.top, left: rect.left, right: rect.right,
            panelTop: panel.top, panelLeft: panel.left, panelRight: panel.right, lineHeight: parseFloat(style.lineHeight),
            inVisibleBounds: rect.top >= Math.max(0, panel.top) - 1 && rect.bottom <= Math.min(innerHeight, panel.bottom) + 1 &&
              rect.left >= Math.max(0, panel.left) - 1 && rect.right <= Math.min(innerWidth, panel.right) + 1,
            clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, display: style.display,
            visibility: style.visibility, whiteSpace: style.whiteSpace, clippedAncestors,
            hitTitle: hit === el || el.contains(hit), hit: hit?.tagName + '.' + hit?.className,
            panelY: el.closest('.main-panel').scrollTop, guardHeight: el.parentElement.getBoundingClientRect().height }
        })
        assert.notEqual(bounds.display, 'none')
        assert.notEqual(bounds.visibility, 'hidden')
        assert.ok(bounds.width > 0 && bounds.height >= bounds.lineHeight - 0.1, `title must have height: ${JSON.stringify(bounds)}`)
        if (expected === topicTitle) assert.ok(bounds.height > bounds.lineHeight, `long title should wrap: ${JSON.stringify(bounds)}`)
        assert.deepEqual(bounds.clippedAncestors, [], `title must not be clipped by an ancestor: ${JSON.stringify(bounds)}`)
        if (inViewport) {
          assert.ok(bounds.inVisibleBounds, `whole title must fit the visible panel: ${JSON.stringify(bounds)}`)
          assert.ok(bounds.hitTitle, `title must be visible and hit-testable: ${JSON.stringify(bounds)}`)
        }
        assert.ok(bounds.scrollWidth <= bounds.clientWidth + 1, `title must not overflow: ${JSON.stringify(bounds)}`)
        assert.ok(bounds.left >= bounds.panelLeft - 1 && bounds.right <= bounds.panelRight + 1)
        const topbar = page.locator(mode === 'legacy' ? '[data-lsb-shell-where]' : '[data-canvas-status-title]')
        if (wide || mode === 'ios27' || await topbar.count()) assert.equal(await topbar.textContent(), 'LINUX SB')
        assert.equal(await page.locator('#lsb-shell h1.post-content-title').count(), 0)
        return bounds
      }
      const geometry = () => page.evaluate(() => {
        const panel = document.querySelector('.main-panel')
        const rect = panel.getBoundingClientRect()
        const aside = document.querySelector('#lsb-shell-aside')
        return { right: rect.right, top: rect.top, bottom: rect.bottom, height: panel.clientHeight,
          scrollHeight: panel.scrollHeight, overflow: getComputedStyle(panel).overflowY,
          documentHeight: document.documentElement.scrollHeight, nativeY: document.scrollingElement.scrollTop,
          bodyY: document.body.scrollTop,
          panelY: panel.scrollTop, windowY: window.scrollY, viewport: innerHeight,
          asideLeft: aside?.getBoundingClientRect().left, asideTop: aside?.getBoundingClientRect().top,
          chain: ['main.wrap', '.home-shell', '.forum-layout', '.forum-main', '.main-panel'].map(sel => {
            const el = document.querySelector(sel), cs = getComputedStyle(el), r = el.getBoundingClientRect()
            return { sel, left: r.left, right: r.right, width: r.width, border: cs.borderWidth, padding: cs.padding, margin: cs.margin }
          }) }
      })
      try {
        await page.goto('https://linux.sb/', { waitUntil: 'domcontentloaded' })
        await page.evaluate(mode => {
          localStorage.setItem('lsb_base:skin:__config', JSON.stringify({ uiMode: mode, measure: true, topicSpa: true }))
        }, mode)
        await page.addScriptTag({ content: base })
        await page.addScriptTag({ content: skin })
        await page.waitForSelector('#lsb-skin-style', { state: 'attached' })
        if (wide || mode === 'ios27') await page.waitForSelector('#lsb-shell', { state: 'attached' })
        await page.evaluate(() => window.scrollTo(0, 240))
        const home = await geometry()
        await page.locator('a.post-title[href="/topic/1"]').first().click()
        await page.waitForFunction(() => location.pathname === '/topic/1' && document.querySelector('.topic-post-list') && !document.documentElement.hasAttribute('data-lsb-route-phase'))
        await page.waitForTimeout(300)
        const topic = await geometry()
        const title = await checkTopicTitle(topicTitle, true)
        results.push({ mode, width, home, topic, title })
        await page.screenshot({ path: resolve(output, `${mode}-${width}.png`) })
        if (wide) {
          assert.equal(topic.overflow, 'auto', `${mode}/${width}: topic panel must scroll`)
          assert.ok(topic.scrollHeight > topic.height)
          assert.ok(topic.documentHeight <= topic.viewport + 1, JSON.stringify(topic))
          assert.ok(Math.abs(home.right - topic.right) <= 1, `home/topic scrollbar positions differ: ${JSON.stringify({ home, topic })}`)
          if (mode === 'legacy' && width >= 1100) assert.ok(Math.abs(topic.right - topic.asideLeft) <= 1)
          await page.mouse.move(Math.max(300, topic.right - 90), topic.top + 150)
          await page.mouse.wheel(0, 550)
          await page.waitForFunction(() => document.querySelector('.main-panel').scrollTop > 100)
          const scrolled = await geometry()
          assert.equal(scrolled.nativeY, 0)
          assert.equal(scrolled.panelY, scrolled.windowY)
          assert.equal(scrolled.asideTop, topic.asideTop)
          await page.evaluate(() => document.querySelector('li.post-entry[data-floor="20"]').scrollIntoView({ block: 'start' }))
          await page.waitForTimeout(100)
          const floor = await page.locator('li.post-entry[data-floor="20"]').evaluate(el => {
            const panel = el.closest('.main-panel').getBoundingClientRect()
            const rect = el.getBoundingClientRect()
            return { top: rect.top, panelTop: panel.top, panelBottom: panel.bottom }
          })
          assert.ok(floor.top >= floor.panelTop - 1 && floor.top < floor.panelBottom, JSON.stringify(floor))
          assert.equal((await geometry()).bodyY, 0, 'floor navigation must not scroll the locked outer body')
          await page.evaluate(() => window.scrollTo(0, 430))
          await page.waitForTimeout(150)
          const remembered = await geometry()
          await page.evaluate(() => history.back())
          await page.waitForFunction(() => location.pathname === '/' && !document.querySelector('.topic-post-list'))
          await page.waitForTimeout(350)
          assert.equal(await page.locator(mode === 'legacy' ? '[data-lsb-shell-where]' : '[data-canvas-status-title]').textContent(), '新帖子')
          assert.ok(Math.abs((await geometry()).panelY - home.panelY) <= 1, `back must restore home position: ${JSON.stringify({ home, restored: await geometry() })}`)
          await page.evaluate(() => history.forward())
          await page.waitForFunction(() => location.pathname === '/topic/1' && document.querySelector('.topic-post-list'))
          await page.waitForTimeout(350)
          await checkTopicTitle()
          assert.ok(Math.abs((await geometry()).panelY - remembered.panelY) <= 1, `forward must restore topic position: ${JSON.stringify({ remembered, restored: await geometry() })}`)
          if (width === 1920) {
            await page.evaluate(() => {
              const link = document.createElement('a')
              link.id = 'scroll-test-next'
              link.href = '/topic/2'
              link.textContent = 'Next topic'
              link.style.cssText = 'position:fixed;top:150px;left:400px;z-index:99999'
              document.body.append(link)
              window.scrollTo(0, 300)
            })
            await page.locator('#scroll-test-next').click()
            await page.waitForFunction(() => location.pathname === '/topic/2' && !document.documentElement.hasAttribute('data-lsb-route-phase'))
            await page.evaluate(() => document.getElementById('scroll-test-next').remove())
            await checkTopicTitle(nextTopicTitle, true)
            await page.evaluate(() => window.scrollTo(0, 500))
            delayedTopic = true
            const requested = new Promise(resolveRequest => { topicRequested = resolveRequest })
            await page.evaluate(() => history.back())
            let requestTimer
            try {
              await Promise.race([requested, new Promise((_, reject) => {
                requestTimer = setTimeout(() => reject(new Error('pending topic was not requested')), 5000)
              })])
            } finally { clearTimeout(requestTimer) }
            await page.evaluate(() => history.back())
            await page.waitForFunction(() => location.pathname === '/' && !document.documentElement.hasAttribute('data-lsb-route-phase'))
            releaseTopic()
            await page.evaluate(() => history.forward())
            await page.waitForFunction(() => location.pathname === '/topic/1' && !document.documentElement.hasAttribute('data-lsb-route-phase'))
            await checkTopicTitle()
            assert.equal((await geometry()).panelY, 300, 'rapid back must not assign the departing topic position to the pending topic')
          }
          await page.setViewportSize({ width: mode === 'legacy' ? 1099 : 699, height: 960 })
          await page.waitForTimeout(350)
          assert.notEqual((await geometry()).overflow, 'auto', 'narrow topic must release the panel')
          await page.setViewportSize({ width, height: 960 })
          await page.waitForTimeout(350)
          await page.evaluate(() => window.scrollTo(0, 320))
          assert.equal((await geometry()).panelY, 320, 'wide resize must rebind the panel')
          await page.evaluate(() => window.scrollTo(0, 0))
          await checkTopicTitle(topicTitle, true)
        } else {
          assert.notEqual(topic.overflow, 'auto', 'narrow topic keeps document scrolling')
          await page.evaluate(() => window.scrollTo(0, 500))
          assert.ok((await geometry()).nativeY > 100)
        }
        await page.goto('https://linux.sb/topic/1', { waitUntil: 'domcontentloaded' })
        await page.addScriptTag({ content: base })
        await page.addScriptTag({ content: skin })
        await page.waitForSelector('#lsb-skin-style', { state: 'attached' })
        if (wide || mode === 'ios27') await page.waitForSelector('#lsb-shell', { state: 'attached' })
        const direct = await geometry()
        await checkTopicTitle(topicTitle, true)
        if (wide) {
          assert.equal(direct.overflow, 'auto', 'direct topic load also uses panel scrolling')
          assert.ok(Math.abs(direct.right - home.right) <= 1)
          await page.evaluate(() => window.scrollTo(0, 320))
          assert.equal((await geometry()).panelY, 320)
          await page.evaluate(() => window.LSB.disable('skin'))
          await page.waitForFunction(() => !document.documentElement.classList.contains('lsb-skin-shell-on'))
          await page.evaluate(() => window.scrollTo(0, 500))
          assert.ok((await geometry()).nativeY > 100, 'disabling skin restores native window scrolling')
          await page.evaluate(() => window.LSB.enable('skin'))
        }
        await page.goto('https://linux.sb/topic/2', { waitUntil: 'domcontentloaded' })
        await page.addScriptTag({ content: base })
        await page.addScriptTag({ content: skin })
        await page.waitForSelector('#lsb-skin-style', { state: 'attached' })
        if (wide || mode === 'ios27') await page.waitForSelector('#lsb-shell', { state: 'attached' })
        results.at(-1).shortTitle = await checkTopicTitle(nextTopicTitle, true)
        assert.deepEqual(errors, [])
        console.log(`PASS topic scroll ${mode} ${width}`)
      } finally { releaseTopic?.(); await context.close() }
    }
  }
} finally {
  writeFileSync(resolve(output, 'results.json'), `${JSON.stringify(results, null, 2)}\n`)
  await browser.close()
}
