#!/usr/bin/env node
/**
 * End-to-end Playwright browser smoke verification for `dist/linuxsb-extra.user.js`.
 *
 * Covers:
 * - Legacy skin mode & iOS 27 canvas mode
 * - Light & dark themes (`data-themes-color-mode` + `colorScheme`)
 * - Wide (1440x960) & narrow (390x844) viewports with zero horizontal overflow
 * - Unified Points-Title Workbench opening via skin entrypoints & Hydrogen panel
 * - Tab switching: Overview, Points Trend/Analytics, Market Quotes/K-line/Board, UR Forge Planner
 * - Real `<canvas>` non-blank multi-color pixel verification across K-line, Index, Anchor, and Points charts
 * - Draggable & collapsible floating quotes widget (`translate3d` pointer drag, clamping, Esc close)
 * - Smooth reduced-motion degradation (`prefers-reduced-motion: reduce` & `html.lsb-canvas-reduced-motion`)
 * - Full Hydrogen + Oxygen (`dist/linuxsb-suite.user.js`) coexistence on `/gacha_market` & clean disable
 * - Zero console errors, zero page errors, zero write requests, zero external requests
 */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { chromium } from 'playwright'
import { applyPluginBuildProfile } from './build-profile.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const read = (rel) => readFileSync(join(root, rel), 'utf8')

const baseDevCode = read('dist-dev/linuxsb-base.user.js')
const baseReleaseCode = read('dist/linuxsb-base.user.js')
const suiteReleaseCode = read('dist/linuxsb-suite.user.js')
const extraCode = read('dist/linuxsb-extra.user.js')
const skinCode = applyPluginBuildProfile('skin', read('plugins/skin.user.js'), 'release')

const outputDir = resolve(process.env.EXTRA_SCREEN_DIR || join(root, 'artifacts', 'extra-browser-smoke'))
const captureShots = process.env.EXTRA_SCREEN_CAPTURE !== '0'
mkdirSync(outputDir, { recursive: true })

/* ── Deterministic Site HTML Fixtures ────────────────────────────────────── */

const BASE_THEME_CSS = `
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0}
  :root{
    --bg:#f4f6f8;--panel:#ffffff;--text:#1f2b29;--text-muted:#60706c;
    --line:#ced8d5;--line-soft:#e4eae8;--brand:#247b68;--brand-soft:#e1f1ec;
    --danger:#c94a53;--warning:#b37a18;--success:#2a9a7c;
    --shadow-base:rgba(0,0,0,.12);--shadow-medium:rgba(0,0,0,.22);
    --focus-ring:rgba(36,123,104,.26);--backdrop:rgba(0,0,0,.42);
    color-scheme:light;
  }
  html[data-themes-color-mode="dark"]{
    --bg:#151a1c;--panel:#1e2528;--text:#e6efec;--text-muted:#9eb0aa;
    --line:#3e4c49;--line-soft:#2c3634;--brand:#66c7ad;--brand-soft:#233d36;
    --danger:#ef7d86;--warning:#e5be6a;--success:#46c79f;
    --shadow-base:rgba(0,0,0,.32);--shadow-medium:rgba(0,0,0,.52);
    --focus-ring:rgba(102,199,173,.3);--backdrop:rgba(0,0,0,.62);
    color-scheme:dark;
  }
  body{font:14px/1.6 system-ui,-apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;background:var(--bg);color:var(--text)}
  a{color:inherit}svg{width:1em;height:1em}img{max-width:100%}
  .wrap{max-width:1200px;margin:auto;padding:12px}
  .home-shell{background:var(--panel);padding:20px;border-radius:12px}
  .forum-layout{display:flex;gap:12px;align-items:flex-start}
  .forum-main{flex:1;min-width:0}.main-panel{background:var(--panel);overflow:hidden}
  .sidebar{width:230px}ul.post-list{padding:0;list-style:none}
  li.post-item{min-height:76px;padding:12px;border-bottom:1px solid var(--line-soft)}
  @media(max-width:700px){.forum-layout{display:block}.sidebar{width:100%}}
`

function buildHomeHtml() {
  const dom = new JSDOM(read('test/fixtures/home.html'))
  const doc = dom.window.document
  doc.querySelectorAll('script, link[rel="stylesheet"], link[rel="canonical"]').forEach((node) => node.remove())
  const canonical = doc.createElement('link')
  canonical.rel = 'canonical'
  canonical.href = 'https://linux.sb/'
  doc.head.append(canonical)
  const rank = doc.querySelector('.user-rank')
  if (rank) rank.textContent = '创作者 · 积分 4138'
  const style = doc.createElement('style')
  style.setAttribute('data-themes-plugin', '')
  style.textContent = BASE_THEME_CSS
  doc.head.append(style)
  const html = dom.serialize()
  dom.window.close()
  return html
}

function marketCard(name, rarity, price, id, qty = 1) {
  return (
    `<article class="gacha-market-card">` +
    `<div class="gacha-market-title"><span class="gacha-title-badge">` +
    `<span class="gacha-title-name">${name}</span><span class="gacha-title-rarity">${rarity}</span>` +
    `</span></div>` +
    `<div class="gacha-market-meta"><span>剩余 <strong>${qty}</strong> 个</span></div>` +
    `<form class="gacha-market-buy" data-gacha-market-title="${name}" data-gacha-market-price="${price}">` +
    `<input type="hidden" name="listing_id" value="${id}">` +
    `<input type="number" name="quantity" min="1" max="${qty}" value="1">` +
    `</form></article>`
  )
}

const MARKET_CARDS_P1 = [
  marketCard('夜航灯塔', 'UR', 980, 'm-ur-1', 1),
  marketCard('夜航灯塔', 'UR', 1050, 'm-ur-2', 2),
  marketCard('深空回声', 'UR', 890, 'm-ur-3', 1),
  marketCard('蓝色火花', 'SSR', 100, 'm-ssr-1', 1),
  marketCard('蓝色火花', 'SSR', 120, 'm-ssr-2', 10),
  marketCard('蓝色火花', 'SSR', 135, 'm-ssr-3', 4),
  marketCard('星辰碎片', 'SSR', 260, 'm-ssr-4', 3),
  marketCard('星辰碎片', 'SSR', 290, 'm-ssr-5', 2),
  marketCard('旧齿轮', 'SR', 42, 'm-sr-1', 6),
  marketCard('旧齿轮', 'SR', 48, 'm-sr-2', 8),
  marketCard('白霜印记', 'SR', 65, 'm-sr-3', 5),
  marketCard('晨露徽章', 'R', 18, 'm-r-1', 14),
  marketCard('微风羽翼', 'N', 6, 'm-n-1', 25),
].join('')

function buildMarketPageHtml(homeHtml) {
  const dom = new JSDOM(homeHtml)
  const doc = dom.window.document
  const canonical = doc.querySelector('link[rel="canonical"]')
  if (canonical) canonical.href = 'https://linux.sb/gacha_market'
  const main = doc.querySelector('.main-panel') || doc.querySelector('main.wrap') || doc.body
  main.innerHTML =
    `<div class="gacha-center-page">` +
    `<section class="gacha-market-section">` +
    `<div class="gacha-market-head"><h2>在售交易</h2></div>` +
    `<div class="gacha-market-grid">${MARKET_CARDS_P1}</div>` +
    `</section></div>`
  const html = dom.serialize()
  dom.window.close()
  return html
}

const HOME_HTML = buildHomeHtml()
const MARKET_HTML = buildMarketPageHtml(HOME_HTML)

const RECIPES_HTML = `<!doctype html><html><body>
<section data-gacha-recipes>
  <article data-gacha-recipe data-recipe-id="ur-a" data-target-name="夜航灯塔" data-target-rarity="UR" data-fee="100">
    <div data-gacha-material data-name="蓝色火花" data-rarity="SSR" data-qty="2">蓝色火花 SSR ×2</div>
    <div data-gacha-material data-name="旧齿轮" data-rarity="SR" data-qty="3">旧齿轮 SR ×3</div>
  </article>
  <article data-gacha-recipe data-recipe-id="ur-b" data-target-name="深空回声" data-target-rarity="UR" data-fee="80">
    <div data-gacha-material data-name="蓝色火花" data-rarity="SSR" data-qty="4">蓝色火花 SSR ×4</div>
    <div data-gacha-material data-name="星辰碎片" data-rarity="SSR" data-qty="1">星辰碎片 SSR ×1</div>
  </article>
</section>
</body></html>`

const GACHA_HTML = `<!doctype html><html><body>
<section data-gacha-pool data-pool-id="pool-1" data-pool-label="星穹祈愿池" data-draw-cost="120">
  <div data-gacha-outcome data-name="蓝色火花" data-rarity="SSR" data-probability="0.35">蓝色火花 35%</div>
  <div data-gacha-outcome data-name="星辰碎片" data-rarity="SSR" data-probability="0.15">星辰碎片 15%</div>
  <div data-gacha-outcome data-name="旧齿轮" data-rarity="SR" data-probability="0.30">旧齿轮 30%</div>
  <div data-gacha-outcome data-name="晨露徽章" data-rarity="R" data-probability="0.20">晨露徽章 20%</div>
</section>
</body></html>`

const PROFILE_HTML = `<!doctype html><html><body>
<section data-gacha-profile>
  <div data-gacha-owned data-name="蓝色火花" data-rarity="SSR" data-qty="1">蓝色火花 SSR ×1</div>
  <div data-gacha-owned data-name="旧齿轮" data-rarity="SR" data-qty="4">旧齿轮 SR ×4</div>
  <div data-gacha-owned data-name="晨露徽章" data-rarity="R" data-qty="6">晨露徽章 R ×6</div>
</section>
</body></html>`

/**
 * Build realistic multi-day historical series for both quotes (28+ bars so SMA5, SMA20, Bollinger
 * bands, OHLCV volume bars, 4-anchor trend lines, and Top-10 movers are all richly populated)
 * and points (24+ snapshots spanning 18 days so area chart + 5-period MA + inflow/outflow render).
 */
function buildSeedStorage(now = Date.now()) {
  const hour = 3600e3
  const baseTitles = [
    { key: '夜航灯塔@UR', name: '夜航灯塔', rarity: 'UR', base: 920, amp: 95, n: 3 },
    { key: '深空回声@UR', name: '深空回声', rarity: 'UR', base: 840, amp: 80, n: 2 },
    { key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', base: 112, amp: 24, n: 15 },
    { key: '星辰碎片@SSR', name: '星辰碎片', rarity: 'SSR', base: 255, amp: 38, n: 6 },
    { key: '旧齿轮@SR', name: '旧齿轮', rarity: 'SR', base: 44, amp: 9, n: 14 },
    { key: '白霜印记@SR', name: '白霜印记', rarity: 'SR', base: 68, amp: 12, n: 7 },
    { key: '晨露徽章@R', name: '晨露徽章', rarity: 'R', base: 19, amp: 4, n: 16 },
    { key: '微风羽翼@N', name: '微风羽翼', rarity: 'N', base: 6.5, amp: 1.5, n: 26 },
  ]

  // 28 historical 4-hour buckets spanning ~5 days, with 2 samples per bucket for OHLCV variation
  const quotesSeries = []
  const totalBuckets = 28
  for (let b = 0; b < totalBuckets; b++) {
    for (let sub = 0; sub < 2; sub++) {
      const idx = b * 2 + sub
      const t = now - (totalBuckets - b) * 4 * hour + sub * 90 * 60e3
      const titles = {}
      const flow = {}
      const sortedMids = []
      for (let j = 0; j < baseTitles.length; j++) {
        const item = baseTitles[j]
        const wave = Math.sin(idx * 0.42 + j * 1.1) * item.amp * 0.65
          + Math.cos(idx * 0.19 + j * 0.5) * item.amp * 0.35
        const drift = (b / totalBuckets - 0.35) * item.amp * 0.45 * (j % 2 === 0 ? 1 : -0.7)
        const mid = Math.max(2, Math.round((item.base + wave + drift) * 10) / 10)
        const spread = Math.max(1, Math.round(mid * 0.08 * 10) / 10)
        const lo = Math.max(1, Math.round((mid - spread) * 10) / 10)
        const hi = Math.round((mid + spread * 1.2) * 10) / 10
        const sold = ((idx + j) % 3 === 0) ? (1 + ((idx + j) % 4)) : 0
        const fills = sold > 0 ? Math.min(sold, 1 + ((idx + j) % 2)) : 0
        titles[item.key] = { rarity: item.rarity, lo, hi, mid, n: item.n, sold, fills }
        if (sold > 0) flow[item.key] = { sold, fills }
        sortedMids.push({ key: item.key, name: item.name, rarity: item.rarity, price: mid })
      }
      sortedMids.sort((a, b2) => b2.price - a.price)
      const anchors = [
        { role: 'hi', ...sortedMids[0] },
        { role: 'midHi', ...sortedMids[2] },
        { role: 'midLo', ...sortedMids[5] },
        { role: 'lo', ...sortedMids[sortedMids.length - 1] },
      ]
      quotesSeries.push({ t, anchors, titles, flow })
    }
  }

  // 24 points snapshots spanning 18 days ending at 4138
  const pointsSeries = []
  let bal = 3280
  for (let i = 0; i < 24; i++) {
    const t = now - (24 - i) * 18 * hour
    const step = i % 4 === 2 ? -110 : (55 + (i % 5) * 24)
    bal = i === 23 ? 4138 : Math.max(500, bal + step)
    pointsSeries.push({ t, p: bal })
  }

  return { quotesSeries, pointsSeries }
}

/* ── Browser Launch & Verification Helpers ───────────────────────────────── */

async function launchBrowser() {
  try {
    return await chromium.launch({ headless: true })
  } catch (err) {
    for (const channel of ['msedge', 'chrome']) {
      try {
        return await chromium.launch({ headless: true, channel })
      } catch { /* try next */ }
    }
    throw err
  }
}

async function assertCanvasNonBlank(page, selector, label) {
  const loc = page.locator(selector).first()
  await loc.waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(120)
  const metrics = await loc.evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')
    if (!ctx || !canvas.width || !canvas.height) {
      return { ok: false, reason: 'missing-context-or-zero-dim', w: canvas.width, h: canvas.height, rectW: rect.width, rectH: rect.height }
    }
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let nonZeroAlpha = 0
    const colors = new Set()
    const stride = Math.max(4, Math.floor(img.length / (4 * 8000)) * 4)
    for (let i = 0; i < img.length; i += stride) {
      const a = img[i + 3]
      if (a > 12) {
        nonZeroAlpha++
        if (colors.size < 32) {
          // Quantize to 16-level buckets to ignore minor anti-aliasing
          const q = `${img[i] >> 4},${img[i + 1] >> 4},${img[i + 2] >> 4}`
          colors.add(q)
        }
      }
    }
    return {
      ok: rect.width >= 120 && rect.height >= 120 && nonZeroAlpha >= 30 && colors.size >= 2,
      w: canvas.width,
      h: canvas.height,
      rectW: Math.round(rect.width),
      rectH: Math.round(rect.height),
      nonZeroAlpha,
      distinctColors: colors.size,
      rendered: canvas.getAttribute('data-rendered'),
      kind: canvas.getAttribute('data-chart-kind'),
      barCount: Number(canvas.getAttribute('data-bar-count') || 0),
      pointCount: Number(canvas.getAttribute('data-point-count') || 0),
    }
  })
  assert.equal(
    metrics.ok,
    true,
    `${label}: canvas ${selector} rendered blank or degenerate: ${JSON.stringify(metrics)}`,
  )
  assert.equal(metrics.rendered, 'true', `${label}: canvas ${selector} missing data-rendered="true"`)
  return metrics
}

async function assertNoHorizontalOverflow(page, label, extraSelector = null) {
  const geo = await page.evaluate((sel) => {
    const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1
    const bodyOverflow = document.body.scrollWidth > window.innerWidth + 1
    let elInfo = null
    if (sel) {
      const el = document.querySelector(sel)
      if (el) {
        const rect = el.getBoundingClientRect()
        elInfo = {
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          innerWidth: window.innerWidth,
          fitsViewport: rect.left >= -2 && rect.right <= window.innerWidth + 2,
        }
      }
    }
    return { docOverflow, bodyOverflow, elInfo }
  }, extraSelector)
  assert.equal(geo.docOverflow, false, `${label}: document horizontal overflow: ${JSON.stringify(geo)}`)
  assert.equal(geo.bodyOverflow, false, `${label}: body horizontal overflow: ${JSON.stringify(geo)}`)
  if (geo.elInfo) {
    assert.equal(geo.elInfo.fitsViewport, true, `${label}: ${extraSelector} overflows viewport: ${JSON.stringify(geo.elInfo)}`)
  }
}

async function saveShot(page, filename) {
  if (!captureShots) return null
  const fullPath = join(outputDir, filename)
  await page.screenshot({ path: fullPath, fullPage: false })
  return fullPath
}

/* ── Scenario Harness ────────────────────────────────────────────────────── */

const results = []
const screenshots = []
let browser = null
let completed = false

async function runScenario(label, contextOptions, fn) {
  const context = await browser.newContext(contextOptions)
  context.setDefaultTimeout(10000)
  const state = { pageErrors: [], consoleErrors: [], writes: [], external: [] }
  context.on('page', (page) => {
    page.on('pageerror', (err) => state.pageErrors.push(String(err?.message || err)))
    page.on('console', (msg) => {
      if (msg.type() === 'error') state.consoleErrors.push(msg.text())
    })
  })
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() !== 'GET') {
      state.writes.push(`${req.method()} ${url.pathname}`)
      await route.abort()
      return
    }
    if (url.origin !== 'https://linux.sb') {
      state.external.push(url.origin)
      await route.abort()
      return
    }
    if (url.pathname === '/' || url.pathname === '/index.php') {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HOME_HTML })
    } else if (url.pathname === '/gacha_market') {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MARKET_HTML })
    } else if (url.pathname === '/gacha_recipes') {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: RECIPES_HTML })
    } else if (url.pathname === '/gacha') {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: GACHA_HTML })
    } else if (url.pathname === '/gacha_profile') {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PROFILE_HTML })
    } else if (/\.(png|jpe?g|gif|webp|svg|ico)$/i.test(url.pathname)) {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="16" fill="#5eaaa0"/></svg>',
      })
    } else {
      await route.fulfill({ status: 200, contentType: 'text/plain', body: '' })
    }
  })

  try {
    await fn(context, state)
    assert.deepEqual(state.pageErrors, [], `${label}: unexpected pageerror(s)`)
    assert.deepEqual(state.consoleErrors, [], `${label}: unexpected console error(s)`)
    assert.deepEqual(state.writes, [], `${label}: unexpected write request(s)`)
    assert.deepEqual(state.external, [], `${label}: unexpected external request(s)`)
    results.push({ scenario: label, passed: true })
    console.log(`✔ ${label}`)
  } catch (err) {
    results.push({ scenario: label, passed: false, error: String(err?.stack || err) })
    console.error(`✘ ${label}: ${err?.message || err}`)
    throw err
  } finally {
    await context.close()
  }
}

async function bootPage(context, {
  uiMode = 'legacy',
  dark = false,
  path = '/',
  useSuite = false,
  standaloneExtra = false,
  extraAsBaseWithSuite = false,
  reducedMotionClass = false,
} = {}) {
  const seed = buildSeedStorage()
  const page = await context.newPage()
  await page.goto(`https://linux.sb${path}`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(({ uiMode, dark, seed, reducedMotionClass }) => {
    document.documentElement.setAttribute('data-themes-color-mode', dark ? 'dark' : 'light')
    if (reducedMotionClass) document.documentElement.classList.add('lsb-canvas-reduced-motion')
    localStorage.setItem('lsb_base:skin:__config', JSON.stringify({ uiMode, topicSpa: true }))
    localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1', 'true')
    localStorage.setItem('lsb_base:__core:rate', '0')
    localStorage.setItem('lsb_base:__core:urlPoll', '0')
    // Seed legacy series so Extra migrates & hydrates rich historical data on first boot
    localStorage.setItem('lsb_base:title-quotes:series', JSON.stringify(seed.quotesSeries))
    localStorage.setItem('lsb_base:points-ledger:series', JSON.stringify(seed.pointsSeries))
  }, { uiMode, dark, seed, reducedMotionClass })

  if (standaloneExtra) {
    // Only dist/linuxsb-extra.user.js — NO separate Hydrogen base, NO skin!
    await page.addScriptTag({ content: extraCode })
    await page.waitForFunction(() => {
      const plugins = window.LSB?.info?.()?.plugins || []
      return window.LSB?.__extraBase === true
        && window.LSB?.ready === true
        && plugins.some((p) => p.id === 'points-title-workbench-extra' && p.state === 'active')
    })
  } else if (extraAsBaseWithSuite) {
    // Extra supplies the accelerated Hydrogen base for the full Oxygen release suite!
    await page.addScriptTag({ content: extraCode })
    await page.addScriptTag({ content: suiteReleaseCode })
    await page.waitForFunction(() => {
      const plugins = window.LSB?.info?.()?.plugins || []
      return window.LSB?.__extraBase === true
        && plugins.some((p) => p.id === 'skin' && p.state === 'active')
        && plugins.some((p) => p.id === 'points-title-workbench-extra' && p.state === 'active')
        && plugins.some((p) => p.id === 'suite' && p.state === 'active')
    })
  } else {
    await page.addScriptTag({ content: useSuite ? baseReleaseCode : baseDevCode })
    if (useSuite) {
      await page.addScriptTag({ content: suiteReleaseCode })
    } else {
      await page.addScriptTag({ content: skinCode })
    }
    await page.addScriptTag({ content: extraCode })

    await page.waitForFunction(() => {
      const plugins = window.LSB?.info?.()?.plugins || []
      return plugins.some((p) => p.id === 'skin' && p.state === 'active')
        && plugins.some((p) => p.id === 'points-title-workbench-extra' && p.state === 'active')
    })
  }
  if (!standaloneExtra && (uiMode === 'ios27' || (page.viewportSize()?.width || 0) >= 1100)) {
    await page.locator('#lsb-shell').waitFor({ state: 'attached' })
  }
  await page.waitForTimeout(180)
  return page
}

async function openWorkbenchViaSkin(page, { uiMode, narrow = false }) {
  if (uiMode === 'ios27') {
    await page.locator('[data-surface="tool-capsule"] [data-canvas-open="tool-sheet"]').click()
    await page.locator('[data-tool-action="plugin-features-sheet"]').click()
    const entry = page.locator('[data-surface="plugin-features-sheet"] [data-lsb-extra-entry="workbench"] .lsb-plugin-entry-main')
    await entry.waitFor({ state: 'visible' })
    await entry.click()
  } else if (narrow) {
    // Narrow legacy keeps native flow without #lsb-shell; open via Hydrogen launcher tab
    await page.locator('.lsb-launcher').click()
    await page.locator('.lsb-tab').filter({ hasText: /^积分-称号工作台$/ }).click()
    await page.locator('[data-panel-open-wb]').click()
    await page.locator('.lsb-panel-close').click()
  } else {
    const toolsDetails = page.locator('[data-lsb-shell-section="tools"] details').first()
    if (!(await toolsDetails.evaluate((el) => el.open))) {
      await toolsDetails.locator('summary').click()
    }
    const entry = page.locator('[data-lsb-shell-section="tools"] [data-lsb-extra-entry="workbench"]')
    await entry.waitFor({ state: 'visible' })
    await entry.click()
  }

  const wb = page.locator('[data-points-title-workbench]')
  await wb.waitFor({ state: 'visible' })
  // Wait for all 5 sources to finish initial refresh
  await page.waitForFunction(() => {
    const nodes = [...document.querySelectorAll('[data-points-title-workbench] [data-workbench-source]')]
    return nodes.length === 5 && nodes.every((n) => n.getAttribute('data-status') === 'ok')
  })
  await page.waitForTimeout(150)
  return wb
}

async function testWorkbenchTabsAndCharts(page, label, { shotPrefix = null } = {}) {
  const wb = page.locator('[data-points-title-workbench]')

  // 1. Overview tab assertions
  await wb.locator('[data-workbench-tab="overview"]').click()
  await wb.locator('[data-workbench-view="overview"]').waitFor({ state: 'visible' })
  const overviewText = await wb.locator('[data-overview-summary]').textContent()
  assert.match(overviewText || '', /4138/, `${label}: overview missing current points 4138`)

  // 2. Market tab: overview anchor canvas + virtualized board + per-title K-line canvas + Board index canvas
  await wb.locator('[data-workbench-tab="market"]').click()
  await wb.locator('[data-workbench-view="market"]').waitFor({ state: 'visible' })
  assert.equal(await wb.locator('[data-barmin-group]').isVisible(), false, `${label}: barMin group must stay hidden on 7-day range`)
  assert.equal(await wb.locator('[data-chart-group]').isVisible(), true, `${label}: chart kind group should be visible on quotes view`)
  await assertCanvasNonBlank(page, '[data-quotes-overview-chart] canvas', `${label}/market-anchors`)

  // Verify virtualized rows & click a title to open per-title K-line detail drawer
  const firstRow = wb.locator('[data-workbench-market-title]').filter({ hasText: '蓝色火花' }).first()
  await firstRow.waitFor({ state: 'visible' })
  await firstRow.click()
  await wb.locator('[data-quotes-detail]').waitFor({ state: 'visible' })
  const detailMetrics = await assertCanvasNonBlank(page, '[data-quotes-detail-chart] canvas', `${label}/title-kline`)
  assert.equal(detailMetrics.kind, 'candles', `${label}: title detail chart is not in candle mode`)
  assert.ok(detailMetrics.barCount >= 10, `${label}: expected >=10 candle bars, got ${detailMetrics.barCount}`)

  // Hover on detail K-line canvas and verify interactive tooltip appears
  const detailCanvas = wb.locator('[data-quotes-detail-chart] canvas')
  await detailCanvas.scrollIntoViewIfNeeded()
  await page.waitForTimeout(80)
  const detailCanvasBox = await detailCanvas.boundingBox()
  assert.ok(detailCanvasBox && detailCanvasBox.width > 50, `${label}: detail canvas missing bounding box`)
  await page.mouse.move(detailCanvasBox.x + detailCanvasBox.width * 0.55, detailCanvasBox.y + detailCanvasBox.height * 0.45)
  await page.waitForTimeout(80)
  const tipVisible = await wb.locator('[data-quotes-detail-chart] .lsb-title-quotes-tip.is-on').isVisible()
  assert.equal(tipVisible, true, `${label}: K-line hover crosshair tooltip did not appear`)

  if (shotPrefix) {
    const p = await saveShot(page, `${shotPrefix}-market-kline.png`)
    if (p) screenshots.push({ path: p, caption: `${label} workbench market K-line canvas` })
  }

  // Switch to 大盘 (Index Board) & verify Index K-line canvas with SMA5/SMA20/Bollinger + Movers
  await wb.locator('[data-board-view="board"]').click()
  await wb.locator('[data-quotes-pane="board"]').waitFor({ state: 'visible' })
  assert.equal(await wb.locator('[data-chart-group]').isVisible(), false, `${label}: chart kind group must be hidden in index board view`)
  assert.equal(await wb.locator('[data-barmin-group]').isVisible(), false, `${label}: barMin group must be hidden in 7-day index board view`)
  const idxMetrics = await assertCanvasNonBlank(page, '[data-board-index-chart] canvas', `${label}/board-index`)
  assert.equal(idxMetrics.kind, 'candles', `${label}: board index chart is not candle mode`)
  assert.ok(idxMetrics.barCount >= 20, `${label}: expected >=20 index bars for Bollinger, got ${idxMetrics.barCount}`)
  const moversCount = await wb.locator('[data-board-movers-host] .lsb-title-quotes-mover').count()
  assert.ok(moversCount > 0, `${label}: board movers list is empty`)

  if (shotPrefix === 'extra-legacy-light') {
    const p = await saveShot(page, `${shotPrefix}-board-index.png`)
    if (p) screenshots.push({ path: p, caption: 'Legacy light index K-line and movers board' })
  }

  // Switch back to quotes pane for clean state
  await wb.locator('[data-board-view="quotes"]').click()

  // 3. UR Forge Planner tab
  await wb.locator('[data-workbench-tab="forge"]').click()
  await wb.locator('[data-workbench-view="forge"]').waitFor({ state: 'visible' })
  const targetCards = await wb.locator('[data-workbench-view="forge"] [data-workbench-target]').count()
  assert.ok(targetCards >= 2, `${label}: expected >=2 UR target cards in planner, got ${targetCards}`)
  // Expand first multi-tier route step details
  const firstSteps = wb.locator('[data-workbench-view="forge"] [data-workbench-route-steps] summary').first()
  await firstSteps.click()
  const stepsText = await wb.locator('[data-workbench-view="forge"] [data-workbench-route-steps]').first().textContent()
  assert.match(stepsText || '', /蓝色火花|旧齿轮/, `${label}: route steps missing expected materials`)

  if (shotPrefix === 'extra-legacy-light') {
    const p = await saveShot(page, `${shotPrefix}-planner.png`)
    if (p) screenshots.push({ path: p, caption: 'Legacy light UR forge planner optimal routes' })
  }

  // 4. Points Trend / Analytics tab
  await wb.locator('[data-workbench-tab="points"]').click()
  await wb.locator('[data-workbench-view="points"]').waitFor({ state: 'visible' })
  const ptsMetrics = await assertCanvasNonBlank(page, '[data-points-chart-host] canvas', `${label}/points-trend`)
  assert.equal(ptsMetrics.kind, 'area', `${label}: points chart is not area mode`)
  assert.ok(ptsMetrics.pointCount >= 5, `${label}: expected >=5 points snapshots, got ${ptsMetrics.pointCount}`)

  // Test timeframe switcher (7d -> 30d -> 90d)
  await wb.locator('[data-points-range="7"]').click()
  await wb.locator('[data-points-range="30"]').click()
  await assertCanvasNonBlank(page, '[data-points-chart-host] canvas', `${label}/points-trend-30d`)

  if (shotPrefix === 'extra-ios27-dark' || shotPrefix === 'extra-legacy-light') {
    const p = await saveShot(page, `${shotPrefix}-points.png`)
    if (p) screenshots.push({ path: p, caption: `${label} points trend and net-worth canvas` })
  }
}

async function testFloatingQuotesWidget(page, label, { shotName = null } = {}) {
  const wb = page.locator('[data-points-title-workbench]')
  await wb.locator('[data-workbench-float-toggle]').click()
  const fl = page.locator('[data-quotes-float]')
  await fl.waitFor({ state: 'visible' })
  await assertCanvasNonBlank(page, '[data-quotes-float] [data-quotes-overview-chart] canvas', `${label}/float-canvas`)

  const tickerText = (await fl.locator('[data-float-ticker]').textContent()) || ''
  assert.ok(tickerText.trim().length > 0 && !/等待行情/.test(tickerText), `${label}: float mini-ticker missing live data: "${tickerText}"`)

  // Measure initial rect & verify translate3d drag
  const head = fl.locator('.lsb-title-quotes-float-head')
  const beforeBox = await fl.boundingBox()
  const headBox = await head.boundingBox()
  assert.ok(beforeBox && headBox, `${label}: float widget missing bounding box`)

  const startX = headBox.x + Math.min(80, headBox.width * 0.35)
  const startY = headBox.y + headBox.height / 2
  const dx = beforeBox.x > 160 ? -90 : 70
  const dy = beforeBox.y > 140 ? -60 : 50

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + dx * 0.5, startY + dy * 0.5, { steps: 4 })
  await page.mouse.move(startX + dx, startY + dy, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(80)

  const afterDrag = await fl.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      x: r.left,
      y: r.top,
      right: r.right,
      bottom: r.bottom,
      transform: el.style.transform,
      vw: window.innerWidth,
      vh: window.innerHeight,
    }
  })
  assert.match(afterDrag.transform, /^translate3d\(/, `${label}: float drag did not use compositor translate3d`)
  const movedX = Math.abs(afterDrag.x - beforeBox.x)
  const movedY = Math.abs(afterDrag.y - beforeBox.y)
  assert.ok(movedX >= 20 || movedY >= 20, `${label}: float widget did not move after pointer drag (before=${JSON.stringify(beforeBox)}, after=${JSON.stringify(afterDrag)})`)
  assert.ok(afterDrag.x >= -1 && afterDrag.right <= afterDrag.vw + 2 && afterDrag.y >= -1, `${label}: float widget escaped viewport after drag`)

  if (shotName) {
    const p = await saveShot(page, shotName)
    if (p) screenshots.push({ path: p, caption: `${label} draggable floating quotes widget` })
  }

  // Test collapse & expand
  const expandedH = (await fl.boundingBox()).height
  await fl.locator('[data-float-collapse]').click()
  await page.waitForTimeout(60)
  const collapsedH = (await fl.boundingBox()).height
  assert.ok(collapsedH < expandedH * 0.5, `${label}: float widget did not collapse (${expandedH} -> ${collapsedH})`)
  await fl.locator('[data-float-collapse]').click()
  await page.waitForTimeout(60)
  const reExpandedH = (await fl.boundingBox()).height
  assert.ok(reExpandedH >= expandedH - 4, `${label}: float widget did not expand back (${reExpandedH} vs ${expandedH})`)

  // Close via Escape (when no .lsb-panel is open)
  await page.keyboard.press('Escape')
  await fl.waitFor({ state: 'detached' })
}

/* ── Main Execution ──────────────────────────────────────────────────────── */

try {
  browser = await launchBrowser()

  // 1. Legacy Skin · Wide (1440x960) · Light Theme
  await runScenario('legacy-wide-light', { viewport: { width: 1440, height: 960 }, colorScheme: 'light' }, async (context) => {
    const page = await bootPage(context, { uiMode: 'legacy', dark: false })
    await openWorkbenchViaSkin(page, { uiMode: 'legacy', narrow: false })
    await assertNoHorizontalOverflow(page, 'legacy-wide-light', '[data-points-title-workbench]')
    await testWorkbenchTabsAndCharts(page, 'legacy-wide-light', { shotPrefix: 'extra-legacy-light' })
    await testFloatingQuotesWidget(page, 'legacy-wide-light', { shotName: 'extra-legacy-light-float.png' })
    await page.locator('[data-workbench-close]').click()
    await page.locator('[data-points-title-workbench]').waitFor({ state: 'detached' })
  })

  // 2. Legacy Skin · Wide (1440x960) · Dark Theme
  await runScenario('legacy-wide-dark', { viewport: { width: 1440, height: 960 }, colorScheme: 'dark' }, async (context) => {
    const page = await bootPage(context, { uiMode: 'legacy', dark: true })
    await openWorkbenchViaSkin(page, { uiMode: 'legacy', narrow: false })
    await assertNoHorizontalOverflow(page, 'legacy-wide-dark', '[data-points-title-workbench]')
    await testWorkbenchTabsAndCharts(page, 'legacy-wide-dark')
    await testFloatingQuotesWidget(page, 'legacy-wide-dark')
    await page.locator('[data-workbench-close]').click()
  })

  // 3. iOS 27 Canvas Mode · Wide (1440x960) · Dark Theme
  await runScenario('ios27-wide-dark', { viewport: { width: 1440, height: 960 }, colorScheme: 'dark' }, async (context) => {
    const page = await bootPage(context, { uiMode: 'ios27', dark: true })
    await openWorkbenchViaSkin(page, { uiMode: 'ios27', narrow: false })
    await assertNoHorizontalOverflow(page, 'ios27-wide-dark', '[data-points-title-workbench]')
    await testWorkbenchTabsAndCharts(page, 'ios27-wide-dark', { shotPrefix: 'extra-ios27-dark' })
    await testFloatingQuotesWidget(page, 'ios27-wide-dark', { shotName: 'extra-ios27-dark-float.png' })
    await page.locator('[data-workbench-close]').click()
  })

  // 4. iOS 27 Canvas Mode · Wide (1440x960) · Light Theme
  await runScenario('ios27-wide-light', { viewport: { width: 1440, height: 960 }, colorScheme: 'light' }, async (context) => {
    const page = await bootPage(context, { uiMode: 'ios27', dark: false })
    await openWorkbenchViaSkin(page, { uiMode: 'ios27', narrow: false })
    await assertNoHorizontalOverflow(page, 'ios27-wide-light', '[data-points-title-workbench]')
    await testWorkbenchTabsAndCharts(page, 'ios27-wide-light', { shotPrefix: 'extra-ios27-light' })
    await page.locator('[data-workbench-close]').click()
  })

  // 5. Narrow Viewport (390x844) · Legacy Light & iOS 27 Dark
  for (const [uiMode, dark] of [['legacy', false], ['ios27', true]]) {
    const label = `${uiMode}-narrow-${dark ? 'dark' : 'light'}`
    await runScenario(
      label,
      { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: dark ? 'dark' : 'light' },
      async (context) => {
        const page = await bootPage(context, { uiMode, dark })
        await openWorkbenchViaSkin(page, { uiMode, narrow: true })
        await assertNoHorizontalOverflow(page, label, '[data-points-title-workbench]')
        await page.locator('[data-workbench-tab="market"]').click()
        await assertCanvasNonBlank(page, '[data-quotes-overview-chart] canvas', `${label}/market-anchors`)
        await page.locator('[data-workbench-tab="forge"]').click()
        await page.locator('[data-workbench-view="forge"] [data-workbench-target]').first().waitFor({ state: 'visible' })
        await page.locator('[data-workbench-tab="points"]').click()
        await assertCanvasNonBlank(page, '[data-points-chart-host] canvas', `${label}/points-trend`)
        await assertNoHorizontalOverflow(page, label, '[data-points-title-workbench]')
        if (uiMode === 'ios27') {
          const p = await saveShot(page, 'extra-ios27-narrow-dark.png')
          if (p) screenshots.push({ path: p, caption: 'iOS 27 narrow mobile dark points workbench' })
        }
        await page.locator('[data-workbench-float-toggle]').click()
        await page.locator('[data-quotes-float]').waitFor({ state: 'visible' })
        await assertNoHorizontalOverflow(page, `${label}/float`, '[data-quotes-float]')
        await page.locator('[data-float-close]').click()
        await page.locator('[data-workbench-close]').click()
      },
    )
  }

  // 6. Reduced-Motion Degradation (both media query and html.lsb-canvas-reduced-motion)
  await runScenario(
    'reduced-motion-degradation',
    { viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce', colorScheme: 'light' },
    async (context) => {
      const page = await bootPage(context, { uiMode: 'ios27', dark: false, reducedMotionClass: true })
      await openWorkbenchViaSkin(page, { uiMode: 'ios27', narrow: false })
      await page.locator('[data-workbench-float-toggle]').click()
      await page.locator('[data-quotes-float]').waitFor({ state: 'visible' })
      const motion = await page.evaluate(() => {
        const wb = document.querySelector('[data-points-title-workbench]')
        const view = document.querySelector('.lsb-extra-view:not([hidden])')
        const fl = document.querySelector('[data-quotes-float]')
        const btn = wb?.querySelector('.lsb-extra-btn')
        const read = (el) => {
          const cs = el ? getComputedStyle(el) : null
          return cs ? { animationName: cs.animationName, transitionDuration: cs.transitionDuration } : null
        }
        return { wb: read(wb), view: read(view), fl: read(fl), btn: read(btn) }
      })
      for (const [name, style] of Object.entries(motion)) {
        assert.ok(style, `reduced-motion: missing element ${name}`)
        assert.equal(style.animationName, 'none', `reduced-motion: ${name} still animates (${style.animationName})`)
        assert.equal(style.transitionDuration, '0s', `reduced-motion: ${name} still transitions (${style.transitionDuration})`)
      }
      await page.locator('[data-float-close]').click()
      await page.locator('[data-workbench-close]').click()
    },
  )

  // 7. Full Hydrogen + Oxygen Suite Coexistence & /gacha_market Embed + Clean Disable
  await runScenario(
    'suite-coexistence-and-market-embed',
    { viewport: { width: 1440, height: 960 }, colorScheme: 'light' },
    async (context) => {
      const page = await bootPage(context, { uiMode: 'legacy', dark: false, path: '/gacha_market', useSuite: true })
      const embed = page.locator('.lsb-title-quotes-embed')
      await embed.waitFor({ state: 'visible' })
      // Open collapsible embed & check its canvas renders
      const fold = embed.locator('details.lsb-title-quotes-fold')
      if (!(await fold.evaluate((el) => el.open))) {
        await fold.locator('summary').click()
      }
      await assertCanvasNonBlank(page, '.lsb-title-quotes-embed [data-quotes-overview-chart] canvas', 'market-embed/canvas')

      const coex = await page.evaluate(async () => {
        const dbg = await window.LSB.bus.request('extra-workbench:debug')
        return {
          status: dbg.coexistence(),
          pluginErrors: window.LSB.errors(),
          plugins: window.LSB.info().plugins.map((p) => `${p.id}:${p.state}`),
        }
      })
      assert.equal(coex.status.pointsLedgerActive, true, `coexistence: points-ledger should be detected active: ${JSON.stringify(coex)}`)
      assert.equal(coex.status.forgeSelectActive, true, `coexistence: title-forge-select should be detected active: ${JSON.stringify(coex)}`)
      assert.equal(coex.status.ownPointsPolling, false, 'coexistence: extra must defer points polling to active points-ledger')
      assert.deepEqual(coex.pluginErrors, [], `coexistence: Hydrogen recorded plugin errors: ${JSON.stringify(coex.pluginErrors)}`)

      // Disable extra and verify complete DOM cleanup without breaking Oxygen/skin
      await page.evaluate(() => window.LSB.disable('points-title-workbench-extra'))
      await page.waitForTimeout(100)
      const leftover = await page.evaluate(() => ({
        embed: document.querySelectorAll('.lsb-title-quotes-embed').length,
        entries: document.querySelectorAll('[data-lsb-extra-entry]').length,
        workbench: document.querySelectorAll('[data-points-title-workbench]').length,
        float: document.querySelectorAll('[data-quotes-float]').length,
        skinAlive: !!document.getElementById('lsb-shell'),
      }))
      assert.equal(leftover.embed, 0, 'disable must remove market embed')
      assert.equal(leftover.entries, 0, 'disable must remove skin bridge entries')
      assert.equal(leftover.workbench, 0, 'disable must remove workbench window')
      assert.equal(leftover.float, 0, 'disable must remove float widget')
      assert.equal(leftover.skinAlive, true, 'disabling extra must not disturb skin shell')
    },
  )

  // 8. All-in-One Single Script (ONLY dist/linuxsb-extra.user.js — no separate Hydrogen or Oxygen!)
  await runScenario(
    'all-in-one-single-script-legacy-and-ios27',
    { viewport: { width: 1440, height: 960 }, colorScheme: 'light' },
    async (context) => {
      const page = await bootPage(context, { dark: false, path: '/', standaloneExtra: true })
      // Must mount three-column legacy shell out-of-the-box (skin hides floating .lsb-launcher and provides rail settings)
      await page.locator('#lsb-shell').waitFor({ state: 'visible' })
      await page.locator('#lsb-shell-rail').waitFor({ state: 'visible' })
      await page.locator('#lsb-shell-aside').waitFor({ state: 'visible' })
      await page.locator('[data-lsb-shell-settings]').waitFor({ state: 'visible' })
      await openWorkbenchViaSkin(page, { uiMode: 'legacy', narrow: false })
      await page.locator('[data-workbench-tab="market"]').click()
      await assertCanvasNonBlank(page, '[data-quotes-overview-chart] canvas', 'all-in-one/market-anchors')
      await page.locator('[data-workbench-tab="points"]').click()
      await assertCanvasNonBlank(page, '[data-points-chart-host] canvas', 'all-in-one/points-trend')
      const allInOneShot = await saveShot(page, 'extra-all-in-one-single-script.png')
      if (allInOneShot) screenshots.push({ path: allInOneShot, caption: 'All-in-one single script: 3-column legacy UI + 100x workbench' })
      const baseMeta = await page.evaluate(() => ({
        extraBase: window.LSB.__extraBase,
        allInOne: window.__LSB_EXTRA_ALL_IN_ONE__,
        ready: window.LSB.ready,
        errors: window.LSB.errors(),
        byId: Object.fromEntries(window.LSB.info().plugins.map((p) => [p.id, p.state])),
        activeCount: window.LSB.info().plugins.filter((p) => p.state === 'active').length,
      }))
      assert.equal(baseMeta.extraBase, true)
      assert.equal(baseMeta.allInOne, true)
      assert.equal(baseMeta.ready, true)
      assert.equal(baseMeta.byId.skin, 'active')
      assert.equal(baseMeta.byId['live-feed'], 'active')
      assert.equal(baseMeta.byId['points-ledger'], 'active')
      assert.equal(baseMeta.byId.suite, 'active')
      assert.equal(baseMeta.byId['points-title-workbench-extra'], 'active')
      assert.ok(baseMeta.activeCount >= 17, `expected all-in-one modules active, got ${baseMeta.activeCount}`)
      assert.deepEqual(baseMeta.errors, [])
      await page.locator('[data-workbench-close]').click()
    },
  )

  // 9. Extra as Accelerated Hydrogen Base Hosting Full Oxygen Release Suite on /gacha_market
  await runScenario(
    'extra-base-hosting-oxygen-suite',
    { viewport: { width: 1440, height: 960 }, colorScheme: 'dark' },
    async (context) => {
      const page = await bootPage(context, { uiMode: 'ios27', dark: true, path: '/gacha_market', extraAsBaseWithSuite: true })
      const embed = page.locator('.lsb-title-quotes-embed')
      await embed.waitFor({ state: 'visible' })
      const meta = await page.evaluate(async () => {
        const dbg = await window.LSB.bus.request('extra-workbench:debug')
        return {
          extraBase: window.LSB.__extraBase,
          coex: dbg.coexistence(),
          errors: window.LSB.errors(),
          activeCount: window.LSB.info().plugins.filter((p) => p.state === 'active').length,
        }
      })
      assert.equal(meta.extraBase, true)
      assert.equal(meta.coex.pointsLedgerActive, true)
      assert.equal(meta.coex.forgeSelectActive, true)
      assert.equal(meta.coex.ownPointsPolling, false)
      assert.ok(meta.activeCount >= 18, `expected Oxygen + Extra plugins active, got ${meta.activeCount}`)
      assert.deepEqual(meta.errors, [])
    },
  )

  // 10. Command palette: real browser focus, modal layout, responsive touch entry and lifecycle.
  for (const [uiMode, width] of [['legacy', 1440], ['legacy', 390], ['ios27', 390]]) {
    await runScenario('command-palette-' + uiMode + '-' + width, {
      viewport: { width, height: width < 700 ? 844 : 960 }, colorScheme: 'light', hasTouch: width < 700,
    }, async (context) => {
      const page = await bootPage(context, { uiMode, dark: false, path: '/', standaloneExtra: true })
      const palette = page.locator('[data-extra-command-palette]')
      assert.equal(await palette.count(), 0, 'palette is lazy')
      let trigger
      if (uiMode === 'ios27') {
        await page.locator('[data-surface="tool-capsule"] [data-canvas-open="tool-sheet"]').click()
        await page.locator('[data-tool-action="plugin-features-sheet"]').click()
        trigger = page.locator('[data-lsb-extra-entry="command-palette"] .lsb-plugin-entry-main')
      } else if (width < 700) {
        await page.locator('.lsb-launcher').click()
        await page.locator('.lsb-tab').filter({ hasText: /^积分-称号工作台$/ }).click()
        trigger = page.locator('[data-panel-open-command]')
      } else {
        const tools = page.locator('[data-lsb-shell-section="tools"] details').first()
        if (!(await tools.evaluate(el => el.open))) await tools.locator('summary').click()
        trigger = page.locator('[data-lsb-extra-entry="command-palette"]')
      }
      await trigger.click()
      await palette.waitFor({ state: 'visible' })
      assert.equal(await palette.evaluate(el => el.matches(':modal')), true, 'Chromium native dialog top layer')
      const search = palette.locator('input[role="combobox"]')
      assert.equal(await search.evaluate(el => el === document.activeElement), true, 'search focus')
      const dimensions = await palette.evaluate(el => {
        const r = el.getBoundingClientRect()
        return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight }
      })
      assert.ok(dimensions.x >= -1 && dimensions.y >= -1 && dimensions.right <= dimensions.w + 1 && dimensions.bottom <= dimensions.h + 1, 'dialog within viewport')
      await search.fill('market')
      const market = palette.locator('[data-command-id="market"]')
      await market.waitFor({ state: 'visible' })
      await page.keyboard.press('Escape')
      await palette.waitFor({ state: 'detached' })
      if (uiMode === 'legacy') assert.equal(await trigger.evaluate(el => el === document.activeElement), true, 'restore focus')
      if (width < 700 && uiMode === 'legacy') await page.locator('.lsb-panel-close').click()
      await page.evaluate(() => { document.activeElement?.blur?.() })
      await page.keyboard.press('Control+Alt+Shift+K')
      await palette.waitFor({ state: 'visible' })
      await search.fill('market')
      await page.keyboard.press('Enter')
      await palette.waitFor({ state: 'detached' })
      await page.locator('[data-points-title-workbench]').waitFor({ state: 'visible' })
      await page.evaluate(() => window.LSB.disable('points-title-workbench-extra'))
      assert.equal(await page.locator('[data-extra-command-style]').count(), 0)
      assert.equal(await page.locator('[data-extra-command-palette]').count(), 0)
    })
  }

  completed = true
} finally {
  writeFileSync(
    join(outputDir, 'results.json'),
    JSON.stringify({ checkedAt: new Date().toISOString(), completed, results, screenshots }, null, 2) + '\n',
  )
  await browser?.close()
}

console.log(`\nSummary: ${results.filter((r) => r.passed).length}/${results.length} browser smoke scenarios passed.`)
for (const shot of screenshots) {
  console.log(`Screenshot: ${shot.path} | ${shot.caption}`)
}
