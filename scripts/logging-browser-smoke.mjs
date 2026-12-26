#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { chromium } from 'playwright'
import { applyPluginBuildProfile } from './build-profile.mjs'
import { VERSION } from '../src/core/core-version.js'
import { SUITE_VERSION } from '../suite/version.js'

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const base = source('../dist/linuxsb-base.user.js')
const suite = source('../dist/linuxsb-suite.user.js')
const lts = source('../dist/linuxsb-lts.user.js')
const skin = applyPluginBuildProfile('skin', source('../plugins/skin.user.js'), 'release')
const output = resolve(process.env.LOGGING_SCREEN_DIR || 'artifacts/logging-acceptance')
mkdirSync(output, { recursive: true })

function fixture() {
  const dom = new JSDOM(source('../test/fixtures/topic1.html'))
  const doc = dom.window.document
  doc.querySelectorAll('script, link[rel="stylesheet"], link[rel="canonical"]').forEach((node) => node.remove())
  const canonical = doc.createElement('link')
  canonical.rel = 'canonical'
  canonical.href = 'https://linux.sb/topic/1'
  doc.head.append(canonical)
  const style = doc.createElement('style')
  style.setAttribute('data-themes-plugin', '')
  style.textContent = `
    *,*::before,*::after{box-sizing:border-box}html,body{margin:0}
    :root{--bg:#f5f7f8;--panel:#fff;--text:#263431;--text-muted:#667570;--line:#ced8d5;--line-soft:#e3e9e7;--brand:#247b68;--brand-soft:#e1f0ea;--danger:#b43b48;--warning:#9a6c12}
    html[data-themes-color-mode=dark]{--bg:#1c2220;--panel:#242c28;--text:#e6eee9;--text-muted:#a3b7ac;--line:#53625b;--line-soft:#3a4740;--brand:#87cbb2;--brand-soft:#354e42;--danger:#ef9ca5;--warning:#dfc57b;color-scheme:dark}
    body{font:14px/1.6 system-ui,sans-serif;background:var(--bg);color:var(--text)}a{color:inherit}
    svg{width:1em;height:1em}img{max-width:100%}.wrap{max-width:1200px;margin:auto;padding:12px}
    .forum-layout{display:flex;gap:12px;align-items:flex-start}.forum-main{flex:1;min-width:0}.sidebar{width:230px}
    ul{list-style:none;padding:0}.post-entry{padding:12px;min-height:100px;border-bottom:1px solid var(--line-soft)}
    textarea{display:block;max-width:100%;min-height:100px}.main-panel{background:var(--panel)}
    @media(max-width:700px){.forum-layout{display:block}.sidebar{width:100%}}
  `
  doc.head.append(style)
  const html = dom.serialize()
  dom.window.close()
  return html
}

const html = fixture()
const results = []
let browser
let completed = false

async function scenario(label, options, run) {
  const context = await browser.newContext({ acceptDownloads: true, ...options })
  context.setDefaultTimeout(8000)
  const state = { errors: [], writes: [], external: [] }
  context.on('page', (page) => page.on('pageerror', (error) => state.errors.push(error.message)))
  await context.tracing.start({ screenshots: true, snapshots: true, sources: true })
  await context.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') { state.writes.push(`${request.method()} ${url.pathname}`); await route.abort(); return }
    if (url.origin !== 'https://linux.sb') { state.external.push(url.origin); await route.abort(); return }
    if (url.pathname === '/topic/1' || url.pathname === '/') await route.fulfill({ contentType: 'text/html', body: html })
    else await route.fulfill({ contentType: 'text/plain', body: '' })
  })
  try {
    await run(context, state)
    assert.deepEqual(state.errors, [], `${label}: browser exceptions`)
    assert.deepEqual(state.writes, [], `${label}: no site writes`)
    assert.deepEqual(state.external, [], `${label}: no remote requests`)
    results.push({ scenario: label, passed: true })
    console.log(`PASS ${label}`)
    await context.tracing.stop()
  } catch (error) {
    results.push({ scenario: label, passed: false, error: String(error) })
    for (const [index, page] of context.pages().entries()) await page.screenshot({ path: resolve(output, `${label}-failure-${index}.png`) }).catch(() => {})
    await context.tracing.stop({ path: resolve(output, `${label}-trace.zip`) })
    throw error
  } finally { await context.close() }
}

async function boot(context, { mode = 'native', dark = false, product = 'base' } = {}) {
  const page = await context.newPage()
  await page.goto('https://linux.sb/topic/1?token=route-private', { waitUntil: 'domcontentloaded' })
  await page.evaluate(({ mode, dark }) => {
    document.documentElement.setAttribute('data-themes-color-mode', dark ? 'dark' : 'light')
    localStorage.setItem('lsb_base:skin:__config', JSON.stringify({ uiMode: mode === 'native' ? 'legacy' : mode, topicSpa: true }))
    localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1', 'true')
    localStorage.setItem('lsb_base:__core:rate', '0')
    localStorage.setItem('lsb_base:__core:urlPoll', '0')
  }, { mode, dark })
  await page.addScriptTag({ content: product === 'lts' ? lts : base })
  if (product === 'suite') await page.addScriptTag({ content: suite })
  else if (mode !== 'native' && product === 'base') await page.addScriptTag({ content: skin })
  await page.waitForFunction(() => window.LSB?.__core?.ready)
  if (mode === 'ios27') await page.locator('#lsb-shell').waitFor({ state: 'attached' })
  return page
}

async function seed(page) {
  await page.evaluate(() => {
    const core = LSB.__core
    core.logger.clear()
    for (let i = 0; i < 32; i++) core.logger.write(i % 3 === 0 ? 'warn' : 'info', 'browser-probe', `Browser log ${i}`, { durationMs: i, eventId: `operation-${i}` })
    core.logger.write('error', 'browser-probe', 'Browser log password=message-private', { token: 'token-private', body: 'body-private', rows: 7 }, { correlationId: 'browser-operation', stack: 'safe-stack token=stack-private', where: '/topic/1?secret=location-private' })
    core.logger.flush()
    LSB.open('__core_logs')
  })
  await page.locator('[data-log-panel]').waitFor()
}

async function downloaded(page, selector, label) {
  const waiting = page.waitForEvent('download')
  await page.locator(selector).click()
  const download = await waiting
  assert.match(download.suggestedFilename(), /^lsb-(logs|diagnostic)-\d+\.json$/)
  const path = resolve(output, `${label}.json`)
  await download.saveAs(path)
  const json = JSON.parse(readFileSync(path, 'utf8'))
  assert.equal(json.schemaVersion, 1)
  assert.equal(json.records.length, 1)
  assert.equal(json.records[0].level, 'error')
  assert.equal(json.records[0].scope, 'browser-probe')
  assert.equal(json.records[0].data.rows, 7)
  assert.doesNotMatch(JSON.stringify(json), /message-private|token-private|body-private|stack-private|location-private|route-private/)
  return json
}

async function layout(page, label) {
  const widths = await page.evaluate(() => {
    const panel = document.querySelector('[data-log-panel]')
    const shell = document.querySelector('.lsb-panel-settings')
    const bad = [...panel.querySelectorAll('select,input,button,summary,pre,dd')].filter((node) => {
      const rect = node.getBoundingClientRect()
      const bounds = panel.getBoundingClientRect()
      return rect.width && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)
    }).map((node) => node.tagName + ':' + node.textContent.slice(0, 50))
    return { page: document.documentElement.scrollWidth <= innerWidth + 1, panel: panel.scrollWidth <= panel.clientWidth + 1,
      shell: shell.scrollWidth <= shell.clientWidth + 1, width: panel.clientWidth, bad }
  })
  assert.equal(widths.page, true, `${label}: page overflow`)
  assert.equal(widths.panel, true, `${label}: log panel overflow`)
  assert.equal(widths.shell, true, `${label}: settings shell overflow`)
  assert.deepEqual(widths.bad, [], `${label}: controls/details must fit`)
  if ((page.viewportSize()?.width || 0) <= 390) assert.ok(widths.width >= 300, `${label}: mobile content width`)
}

async function exercise(page, label) {
  await seed(page)
  assert.equal(await page.locator('[data-log-row]').count(), 33)
  const search = page.locator('[data-q]')
  await search.fill('Browser log')
  await page.locator('[data-log-row]').first().locator('summary').click()
  await page.evaluate(() => {
    window.loggingInput = document.querySelector('[data-q]')
    loggingInput.focus()
    loggingInput.setSelectionRange(2, 7)
    window.loggingDetail = document.querySelector('[data-log-row]').dataset.logRow
    const rows = document.querySelector('[data-log-rows]')
    rows.scrollTop = 70
    window.loggingScroll = rows.scrollTop
    LSB.__core.logger.write('info', 'browser-probe', 'Browser log live')
  })
  await page.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 34)
  assert.deepEqual(await page.evaluate(() => ({ same: document.querySelector('[data-q]') === loggingInput,
    focus: document.activeElement === loggingInput, value: loggingInput.value, start: loggingInput.selectionStart, end: loggingInput.selectionEnd,
    open: document.querySelector(`[data-log-row="${loggingDetail}"]`).open, scroll: document.querySelector('[data-log-rows]').scrollTop === loggingScroll })),
  { same: true, focus: true, value: 'Browser log', start: 2, end: 7, open: true, scroll: true })
  await layout(page, label)
  await page.screenshot({ path: resolve(output, `${label}.png`) })
  await page.locator('[data-log-pause]').click()
  await page.evaluate(() => LSB.__core.logger.write('info', 'browser-probe', 'Browser log while paused'))
  await page.waitForTimeout(220)
  assert.equal(await page.locator('[data-log-row]').count(), 34)
  await page.locator('[data-log-pause]').click()
  assert.equal(await page.locator('[data-log-row]').count(), 35)
  await page.locator('[data-log-level]').selectOption('error')
  const filtered = await downloaded(page, '[data-export]', `${label}-filtered`)
  assert.equal(filtered.environment, undefined)
  const diagnostic = await downloaded(page, '[data-log-diagnostic]', `${label}-diagnostic`)
  assert.equal(diagnostic.environment.baseVersion, VERSION)
  assert.ok(Array.isArray(diagnostic.environment.plugins))
  assert.deepEqual(Object.keys(diagnostic.environment).sort(), ['baseVersion', 'plugins', 'product'])
  await page.locator('[data-clear]').click()
  await page.locator('[data-no]').click()
  assert.equal(await page.locator('[data-log-row]').count(), 1)
  await page.locator('[data-clear]').click()
  await page.locator('[data-yes]').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 0)
  await page.locator('[data-log-level]').selectOption('')
  assert.equal(await page.locator('[data-log-row]').count(), 34)
  await page.locator('[data-log-clear-all]').click()
  await page.locator('[data-yes]').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 0)
  await page.evaluate(() => {
    const core = LSB.__core
    window.loggingDetachedRows = document.querySelector('[data-log-rows]')
    window.loggingDetachedHtml = loggingDetachedRows.innerHTML
    core.logger.write('info', 'browser-probe', 'queued before close')
    core.ui.closePanel()
  })
  await page.waitForTimeout(220)
  assert.equal(await page.evaluate(() => loggingDetachedRows.innerHTML === loggingDetachedHtml
    && !LSB.bus._map.has('core:log-changed')), true)
  await page.evaluate(() => { LSB.open('__core_logs'); LSB.__core.ui.showTab('__core_settings') })
  assert.equal(await page.locator('[data-log-panel]').count(), 0)
  assert.equal(await page.evaluate(() => LSB.bus._map.has('core:log-changed')), false)
  await page.evaluate(() => { LSB.open('__core_logs'); LSB.__core.shutdown() })
  assert.equal(await page.locator('[data-log-panel]').count(), 0)
  assert.equal(await page.evaluate(() => LSB.bus._map.has('core:log-changed')), false)
}

try {
  browser = await chromium.launch({ headless: true })
  for (const mode of ['native', 'legacy', 'ios27']) {
    for (const mobile of [false, true]) {
      const label = `hydrogen-${mode}-${mobile ? 'mobile' : 'desktop'}`
      await scenario(label, { viewport: mobile ? { width: 360, height: 800 } : { width: 1440, height: 1000 },
        ...(mobile ? { isMobile: true, hasTouch: true } : {}) }, async (context) => exercise(await boot(context, { mode }), label))
    }
  }
  for (const mode of ['legacy', 'ios27']) {
    const label = `hydrogen-${mode}-dark`
    await scenario(label, { viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' }, async (context) => {
      const page = await boot(context, { mode, dark: true })
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark')
      await exercise(page, label)
    })
  }
  for (const product of ['suite', 'lts']) {
    await scenario(`${product}-embedded`, { viewport: { width: 1440, height: 1000 } }, async (context) => {
      const page = await boot(context, { mode: 'legacy', product })
      await seed(page)
      assert.equal(await page.evaluate(() => LSB.info().version), VERSION)
      assert.equal(await page.evaluate(() => LSB.info().plugins.find((row) => row.id === 'suite')?.version), SUITE_VERSION)
      await layout(page, product)
      await page.screenshot({ path: resolve(output, `${product}-embedded.png`) })
      await page.evaluate(() => LSB.__core.shutdown())
      assert.equal(await page.locator('[data-log-panel]').count(), 0)
    })
  }
  await scenario('shared-context-tabs', { viewport: { width: 1440, height: 1000 } }, async (context) => {
    const left = await boot(context)
    const right = await boot(context)
    await left.evaluate(() => { LSB.logging.clear(); LSB.open('__core_logs') })
    await right.evaluate(() => LSB.open('__core_logs'))
    assert.notEqual(await left.evaluate(() => LSB.logging.status().sessionId), await right.evaluate(() => LSB.logging.status().sessionId))
    await left.evaluate(() => { LSB.__core.logger.write('info', 'left-tab', 'left append'); LSB.__core.logger.flush() })
    await right.evaluate(() => { LSB.__core.logger.write('info', 'right-tab', 'right append'); LSB.__core.logger.flush() })
    for (const page of [left, right]) {
      await page.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 2)
      assert.deepEqual(await page.evaluate(() => LSB.logging.query().map((row) => row.message).sort()), ['left append', 'right append'])
    }
    await right.evaluate(() => LSB.__core.logger.write('error', 'right-tab', 'error before clear'))
    await left.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 3)
    await right.evaluate(() => LSB.__core.logger.write('info', 'right-tab', 'ordinary pending'))
    await left.locator('[data-clear]').click()
    await left.locator('[data-yes]').click()
    await right.evaluate(() => LSB.__core.logger.flush())
    for (const page of [left, right]) {
      await page.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 3)
      assert.equal(await page.evaluate(() => LSB.errors().length), 0)
    }
    await right.evaluate(() => LSB.__core.logger.write('info', 'right-tab', 'pending before full clear'))
    await left.locator('[data-log-clear-all]').click()
    await left.locator('[data-yes]').click()
    await right.evaluate(() => LSB.__core.logger.flush())
    for (const page of [left, right]) {
      await page.waitForFunction(() => document.querySelectorAll('[data-log-row]').length === 0)
      assert.equal(await page.evaluate(() => LSB.logging.query().length), 0, 'stale flush cannot resurrect cleared history')
    }
    await left.evaluate(() => LSB.__core.shutdown())
    await right.evaluate(() => { LSB.__core.logger.write('info', 'right-tab', 'survives sibling shutdown'); LSB.__core.logger.flush() })
    await right.waitForFunction(() => [...document.querySelectorAll('[data-log-message]')].some((node) => node.textContent === 'survives sibling shutdown'))
    assert.equal(await right.locator('[data-log-row]').count(), 2, 'sibling shutdown is retained alongside the survivor log')
    await right.screenshot({ path: resolve(output, 'shared-context-tabs.png') })
    await right.evaluate(() => LSB.__core.shutdown())
  })
  completed = true
} finally {
  writeFileSync(resolve(output, 'results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), completed, results }, null, 2) + '\n')
  await browser?.close()
}
