#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { chromium } from 'playwright'
import { applyPluginBuildProfile } from './build-profile.mjs'

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const output = resolve(process.env.EDITOR_SCREEN_DIR || 'artifacts/editor-acceptance')
mkdirSync(output, { recursive: true })
const base = source('../dist/linuxsb-base.user.js')
const skin = applyPluginBuildProfile('skin', source('../plugins/skin.user.js'), 'release')
const nativeEditor = source('../test/fixtures/native-nb-editor.js')
const nativeQuickReply = source('../test/fixtures/native-quick-reply.js')
const nativeStyle = source('../test/fixtures/native-editor.css')

function replyHtml(floor, parent = '', content = 'A saved reply') {
  return `<li class="post-item post-entry" id="post-${100 + floor}" data-floor="${floor}"${parent ? ` data-quote-threads-parent-floor="${parent}"` : ''}>
    <div class="post-avatar"><span class="avatar avatar-sm">T</span></div>
    <div class="post-main"><div class="post-title-line"><span class="post-author">Test author</span></div>
      <div class="post-meta"><a class="post-floor" href="/topic/1?floor=${floor}">#${floor}</a></div></div>
    <div class="post-content"><p>${content}</p></div>
    <button type="button" class="quote-reply">Reply</button>
  </li>`
}

function fixture(name, path) {
  const dom = new JSDOM(source(`../test/fixtures/${name}.html`))
  const doc = dom.window.document
  doc.querySelectorAll('script, link[rel="stylesheet"], link[rel="canonical"], iframe').forEach(node => node.remove())
  const canonical = doc.createElement('link')
  canonical.rel = 'canonical'; canonical.href = `https://linux.sb${path}`; doc.head.append(canonical)
  const style = doc.createElement('style')
  style.textContent = `
    *,*::before,*::after{box-sizing:border-box}html,body{margin:0}
    :root{--bg:#f5f7f8;--panel:#fff;--text:#263431;--text-muted:#667570;--text-subtle:#667570;--line:#ced8d5;--line-soft:#e3e9e7;--brand:#247b68;--brand-hover:#1d6657;--brand-soft:#e1f0ea;--radius:8px;--radius-sm:6px;--font-size-xs:12px;--font-size-sm:14px;--font-size-xl:20px}
    body{font:14px/1.6 system-ui,sans-serif;background:var(--bg);color:var(--text)}a{color:inherit}svg{width:1em;height:1em}img{max-width:100%}
    .wrap{max-width:1200px;margin:auto;padding:12px}.home-shell{width:100%}.forum-layout{display:flex;gap:12px;align-items:flex-start}.forum-main{flex:1;min-width:0}.sidebar{width:230px}
    .main-panel{padding:16px;background:var(--panel)}ul{list-style:none;padding:0}.post-list{flex:none}.post-entry{display:grid;grid-template-columns:36px minmax(0,1fr);grid-template-areas:"avatar body" "content content";gap:8px;min-height:150px;border-bottom:1px solid var(--line-soft)}
    .post-avatar{grid-area:avatar}.post-main{grid-area:body}.post-content{grid-area:content}.post-content p{min-height:60px;margin:8px 0}.post-entry button{justify-self:end;cursor:pointer}.post-topic-title{flex:none}.reply-panel{flex:none;padding:16px;border:1px solid var(--line);margin:16px 0}
    .reply-panel-head{display:flex;align-items:center;gap:8px}.reply-panel-head h3{margin:0}.grid{display:grid;gap:6px}.grid textarea{width:100%;height:170px}.attachment-field{display:none}button{font:inherit}button[type=submit]{margin-top:8px}
    @media(max-width:700px){.forum-layout{display:block}.sidebar{width:100%}}
    ${nativeStyle}
  `
  doc.head.append(style)
  if (name === 'home') doc.querySelector('a.post-title').href = '/topic/1'
  else {
    doc.title = 'Editor regression - LINUX SB'
    doc.querySelector('h1.post-content-title').textContent = 'Editor regression'
    doc.querySelector('.topic-post-list').innerHTML = [replyHtml(1, '', 'The first post'), ...[2, 3, 4, 5, 6, 7].map(floor => replyHtml(floor, '1'))].join('')
    doc.querySelectorAll('[data-nb-editor-draft], [data-upload-storage-key]').forEach(node => {
      node.removeAttribute('data-nb-editor-draft'); node.removeAttribute('data-upload-storage-key')
    })
    doc.querySelectorAll('input[name="_csrf"]').forEach(node => { node.value = 'test-only' })
  }
  const html = dom.serialize()
  dom.window.close()
  return html
}

const fixtures = { '/': fixture('home', '/'), '/topic/1': fixture('topic1', '/topic/1') }
const results = []
const browser = await chromium.launch({ headless: true })
try {
  for (const mode of ['legacy', 'ios27']) {
    for (const width of [1680, mode === 'legacy' ? 1100 : 700, 390]) {
      for (const reducedMotion of ['no-preference', 'reduce']) {
        const label = `${mode}-${width}-${reducedMotion}`
        const context = await browser.newContext({ viewport: { width, height: 960 }, reducedMotion })
        context.setDefaultTimeout(8000)
        const errors = [], writes = []
        await context.route('**/*', async route => {
          const request = route.request(), url = new URL(request.url())
          if (request.method() !== 'GET') { writes.push(`${request.method()} ${url.pathname}`); return route.abort() }
          const html = url.origin === 'https://linux.sb' && fixtures[url.pathname]
          if (html) await route.fulfill({ contentType: 'text/html', body: html })
          else await route.abort()
        })
        const page = await context.newPage()
        page.on('pageerror', error => errors.push(error.message))
        await context.tracing.start({ screenshots: true, snapshots: true, sources: true })
        const record = { mode, width, reducedMotion, popups: [], replies: [] }

        async function boot(path) {
          await page.goto(`https://linux.sb${path}`, { waitUntil: 'domcontentloaded' })
          await page.evaluate(mode => {
            localStorage.setItem('lsb_base:skin:__config', JSON.stringify({ uiMode: mode, measure: true, topicSpa: true }))
            localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1', 'true')
            document.addEventListener('submit', event => {
              if (event.target.matches('form.ajax-reply-form')) event.preventDefault()
            })
          }, mode)
          await page.addScriptTag({ content: nativeQuickReply })
          await page.addScriptTag({ content: nativeEditor })
          await page.addScriptTag({ content: base })
          await page.addScriptTag({ content: skin })
          await page.waitForSelector('#lsb-skin-style', { state: 'attached' })
          await page.waitForFunction(() => window.LSB?.__core?.ready)
        }

        async function popup(stage, inline = false) {
          if (inline) await page.locator('.post-entry[data-floor="1"] .quote-reply').click()
          await page.waitForSelector('#reply .nb-editor-field', { state: 'attached' })
          const samples = await page.evaluate(() => {
            const bar = document.querySelector('#reply .nb-editor-bar')
            bar.scrollIntoView({ block: 'center' })
            const outlet = document.querySelector('main.wrap')
            const animation = outlet.getAnimations().find(item => item.animationName?.startsWith('lsb-route-content-in'))
            animation?.pause()
            if (animation) animation.currentTime = 0
            document.querySelector('#reply [data-nb-editor-emoji]').click()
            const panel = document.querySelector('#reply .nb-editor-panel:not([hidden])')
            const measure = time => {
              if (animation) animation.currentTime = time
              const rect = panel.getBoundingClientRect(), barRect = bar.getBoundingClientRect()
              const hit = document.elementFromPoint(rect.right - 10, rect.top + rect.height / 2)
              const aside = document.querySelector('#lsb-shell-aside')
              const asideRect = aside?.getBoundingClientRect()
              const points = [[rect.left + 8, rect.top + 8], [rect.right - 8, rect.top + 8], [rect.left + 8, rect.bottom - 8], [rect.right - 8, rect.bottom - 8]]
              return { time, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
                width: rect.width, height: rect.height, cssLeft: parseFloat(panel.style.left), cssTop: parseFloat(panel.style.top),
                barRight: barRect.right,
                aside: aside?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && asideRect.width > 0 && asideRect.height > 0
                  ? { left: asideRect.left, right: asideRect.right, top: asideRect.top, bottom: asideRect.bottom } : null,
                hitPanel: panel.contains(hit), hitClass: hit?.className,
                cornersVisible: points.every(([x, y]) => panel.contains(document.elementFromPoint(x, y))),
                transform: getComputedStyle(outlet).transform, viewportWidth: innerWidth, viewportHeight: innerHeight }
            }
            const measured = [0, 90, 180].map(measure)
            animation?.finish()
            return measured
          })
          record.popups.push({ stage, inline, samples })
          for (const bounds of samples) {
            assert.ok(bounds.width > 200 && bounds.height > 100, `${label}/${stage}: popup must render`)
            assert.ok(Math.abs(bounds.left - bounds.cssLeft) <= 1 && Math.abs(bounds.top - bounds.cssTop) <= 1,
              `${label}/${stage}: fixed popup must use viewport coordinates: ${JSON.stringify(bounds)}`)
            assert.ok(bounds.left >= 0 && bounds.right <= bounds.viewportWidth && bounds.top >= 0 && bounds.bottom <= bounds.viewportHeight,
              `${label}/${stage}: popup must fit viewport: ${JSON.stringify(bounds)}`)
            if (bounds.aside) assert.ok(bounds.right <= bounds.aside.left || bounds.left >= bounds.aside.right
              || bounds.bottom <= bounds.aside.top || bounds.top >= bounds.aside.bottom,
            `${label}/${stage}: sidebar overlap: ${JSON.stringify(bounds)}`)
            assert.ok(bounds.hitPanel && bounds.cornersVisible, `${label}/${stage}: whole popup must be hit-testable: ${JSON.stringify(bounds)}`)
          }
          await page.screenshot({ path: resolve(output, `${label}-${stage}.png`) })
          await page.locator('#reply .nb-editor-items:not([hidden]) [data-nb-editor-insert]').last().click()
          assert.ok((await page.locator('#reply textarea[name="body"]').inputValue()).length > 0, `${label}: native emoji insertion must still work`)
          assert.equal(await page.locator('#reply .nb-editor-panel:not([hidden])').count(), 0)
          await page.locator('#reply textarea[name="body"]').fill('')
        }

        async function save(stage, floor, quoted) {
          await page.locator('#reply textarea[name="body"]').fill(quoted ? '@author #1 reply' : 'An unquoted follow-up')
          const html = replyHtml(floor)
          await page.evaluate(({ html, floor }) => {
            const form = document.querySelector('#reply form.ajax-reply-form')
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
            document.querySelector('.topic-post-list').insertAdjacentHTML('beforeend', html)
            form.reset()
            const reply = document.getElementById(`post-${100 + floor}`)
            document.dispatchEvent(new CustomEvent('bbs1:reply-saved', { detail: { form, reply } }))
          }, { html, floor })
          const saved = await page.locator(`#post-${100 + floor}`).evaluate(el => {
            const rect = el.getBoundingClientRect(), panelRect = el.closest('.main-panel').getBoundingClientRect()
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
            return { collapsed: el.classList.contains('quote-threads-is-collapsed'), editorInSlot: !!document.querySelector('.quick-reply-slot #reply'),
              emptySlots: document.querySelectorAll('.quick-reply-slot').length, parent: el.dataset.quoteThreadsParentFloor || '',
              top: rect.top, bottom: rect.bottom, height: rect.height,
              visibleTop: Math.max(64, panelRect.top), visibleBottom: Math.min(innerHeight - 80, panelRect.bottom), hitReply: el.contains(hit),
              restoredHome: document.querySelector('[data-quick-reply-home]')?.nextElementSibling === document.getElementById('reply') }
          })
          record.replies.push({ stage, ...saved })
          assert.equal(saved.editorInSlot, false, `${label}: successful reply must release editor`)
          assert.equal(saved.emptySlots, 0, `${label}: native slot cleanup must complete`)
          assert.equal(saved.restoredHome, true)
          assert.equal(saved.collapsed, false, `${label}: saved branch must be expanded`)
          assert.equal(saved.parent, quoted ? '1' : '', `${label}: submitted parent must not leak between replies`)
          assert.ok(saved.height > 0 && saved.top >= saved.visibleTop - 1 && saved.bottom <= saved.visibleBottom + 1 && saved.hitReply,
            `${label}: saved reply must be visible, not covered by editor: ${JSON.stringify(saved)}`)
        }

        try {
          await boot('/topic/1')
          await popup('direct')
          await popup('direct-inline', true)
          await save('direct', 8, true)
          await boot('/')
          await page.locator('a.post-title[href="/topic/1"]').first().click()
          await page.waitForFunction(() => location.pathname === '/topic/1' && document.querySelector('.topic-post-list') && !document.documentElement.hasAttribute('data-lsb-route-phase'))
          assert.equal(await page.locator('main[data-lsb-route-content-enter]').count(), 1, 'the regression must exercise an actual SPA commit')
          await popup('spa')
          await popup('spa-inline', true)
          await save('spa', 8, true)
          await save('consecutive', 9, false)
          await page.locator('.post-entry[data-floor="1"] .quote-reply').click()
          await page.locator('#reply textarea[name="body"]').fill('A failed reply keeps this draft')
          await page.evaluate(() => {
            const form = document.querySelector('#reply form.ajax-reply-form')
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
            document.dispatchEvent(new CustomEvent('bbs1:reply-error', { detail: { form } }))
          })
          assert.equal(await page.locator('#reply textarea[name="body"]').inputValue(), 'A failed reply keeps this draft')
          assert.equal(await page.locator('.quick-reply-slot #reply').count(), 1)
          await page.locator('#reply [data-quick-reply-collapse]').click()
          await page.evaluate(() => history.back())
          await page.waitForFunction(() => location.pathname === '/' && !document.querySelector('.topic-post-list'))
          await page.evaluate(() => history.forward())
          await page.waitForFunction(() => location.pathname === '/topic/1' && document.querySelector('.topic-post-list') && !document.documentElement.hasAttribute('data-lsb-route-phase'))
          await popup('history')
          assert.deepEqual(errors, [], `${label}: browser exceptions`)
          assert.deepEqual(writes, [], `${label}: no production writes`)
          record.passed = true
          results.push(record)
          await context.tracing.stop()
          console.log(`PASS editor ${label}`)
        } catch (error) {
          record.passed = false; record.error = String(error); record.errors = errors; record.writes = writes; results.push(record)
          await page.screenshot({ path: resolve(output, `${label}-failure.png`) }).catch(() => {})
          await context.tracing.stop({ path: resolve(output, `${label}-trace.zip`) })
          throw error
        } finally { await context.close() }
      }
    }
  }
} finally {
  writeFileSync(resolve(output, 'results.json'), `${JSON.stringify(results, null, 2)}\n`)
  await browser.close()
}
