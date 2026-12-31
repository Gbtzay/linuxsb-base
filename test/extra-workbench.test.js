/**
 * Comprehensive unit, integration, bundle hygiene, coexistence, zero-leakage,
 * and deterministic property tests for the standalone Extra Points-Title Workbench
 * (`dist/linuxsb-extra.user.js` + `extra/src/points/*` + `extra/src/ui/*`).
 */
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

import * as PT from '../extra/src/points/index.js'
import * as baseUtil from '../src/util.js'
import { detectPage } from '../src/site/chrome.js'
import {
  EXTRA_PLUGIN_ID,
  EXTRA_VERSION,
  clampRect,
  readCurrentPoints,
} from '../extra/src/contracts.js'
import { decodePointsPack, encodePointsPack } from '../extra/src/core/storage.js'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const baseCode = readFileSync(new URL('../dist/linuxsb-base.user.js', import.meta.url), 'utf8')
const suiteCode = readFileSync(new URL('../dist/linuxsb-suite.user.js', import.meta.url), 'utf8')
const extraBuf = readFileSync(new URL('../dist/linuxsb-extra.user.js', import.meta.url))
const extraCode = extraBuf.toString('utf8')
const pointsLedgerCode = readFileSync(new URL('../plugins/points-ledger.user.js', import.meta.url), 'utf8')
const forgeSelectCode = readFileSync(new URL('../plugins/title-forge-select.user.js', import.meta.url), 'utf8')

function legacyFixture(name) {
  return readFileSync(new URL(`../extra/legacy-reference/fixtures/${name}`, import.meta.url), 'utf8')
}

const activeDoms = new Set()

afterEach(() => {
  for (const dom of activeDoms) {
    try { dom.window.LSB?.shutdown() } catch { /* best-effort teardown */ }
    dom.window.close()
    activeDoms.delete(dom)
  }
})

/* ── Deterministic RNG & Property Helper ─────────────────────────────────── */

function createRng(seed) {
  let state = seed >>> 0
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    bool(p = 0.5) { return this.next() < p },
    int(min, max) { return min + Math.floor(this.next() * (max - min + 1)) },
    pick(arr) { return arr[this.int(0, arr.length - 1)] },
  }
}

function forAll(seed, runs, generate, check) {
  const rng = createRng(seed)
  for (let i = 0; i < runs; i++) {
    const sample = generate(rng, i)
    try {
      check(sample, i)
    } catch (err) {
      err.message = `[seed=${seed} run=${i}] ${err.message}`
      throw err
    }
  }
}

/* ── Fixtures & JSDOM Boot Helper ────────────────────────────────────────── */

function loggedInHome(points = 500, rankText = null) {
  const rank = rankText !== null ? rankText : (points == null ? '普通用户' : `普通用户 · ${points}`)
  return `<html><body>
    <a href="/user/42">我的主页</a>
    <aside class="sidebar-card user-card">
      <a class="user-name" href="/user/42">测试用户</a>
      <span class="user-rank">${rank}</span>
    </aside>
  </body></html>`
}

function marketPage() {
  return `<html><body><div class="gacha-center-page"><section class="gacha-market-section"><h2>在售交易</h2><div class="gacha-market-grid"><article class="gacha-market-card"><div class="gacha-market-title"><span class="gacha-title-badge"><span class="gacha-title-name">蓝色火花</span><span class="gacha-title-rarity">SSR</span></span></div><div class="gacha-market-meta">剩余 <strong>10</strong> 个</div><form data-gacha-market-price="100"><input name="listing_id" value="market-1"><input name="quantity" max="10"></form></article></div></section></div></body></html>`
}

function marketPageWithPriceTiers() {
  const listing = (price, id, qty) => `<article class="gacha-market-card"><div class="gacha-market-title"><span class="gacha-title-badge"><span class="gacha-title-name">蓝色火花</span><span class="gacha-title-rarity">SSR</span></span></div><div class="gacha-market-meta">剩余 <strong>${qty}</strong> 个</div><form data-gacha-market-price="${price}"><input name="listing_id" value="${id}"><input name="quantity" max="${qty}"></form></article>`
  return `<html><body><div class="gacha-center-page"><section class="gacha-market-section"><h2>在售交易</h2><div class="gacha-market-grid">${listing(100, 'market-1', 1)}${listing(120, 'market-2', 10)}</div></section></div></body></html>`
}

async function bootWorkbench({
  url = 'https://linux.sb/',
  preload = {},
  points = 500,
  rankText = null,
  fetchRecipes = legacyFixture('gacha-recipes.html'),
  fetchGacha = legacyFixture('gacha.html'),
  fetchProfile = legacyFixture('gacha-profile.html'),
  fetchMarket = marketPage(),
  withPointsLedger = false,
  withForgeSelect = false,
  withFullSuite = false,
  extraFirst = false,
  viewport = null,
} = {}) {
  const dom = new JSDOM(loggedInHome(points, rankText), { url, runScripts: 'outside-only' })
  activeDoms.add(dom)
  const w = dom.window
  w.unsafeWindow = w
  w.scrollTo = () => {}
  w.requestAnimationFrame = (fn) => w.setTimeout(() => fn(Date.now()), 0)
  w.cancelAnimationFrame = (id) => w.clearTimeout(id)
  if (viewport) {
    Object.defineProperty(w, 'innerWidth', { configurable: true, value: viewport.width })
    Object.defineProperty(w, 'innerHeight', { configurable: true, value: viewport.height })
  }
  w.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10))
  w.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
  for (const [k, v] of Object.entries(preload)) w.localStorage.setItem(k, JSON.stringify(v))

  const calls = []
  w.fetch = async (target, init = {}) => {
    const href = String(target)
    calls.push({ href, method: (init.method || 'GET').toUpperCase() })
    const path = new URL(href, 'https://linux.sb/').pathname
    const body = path === '/gacha_recipes' ? fetchRecipes
      : path === '/gacha' ? fetchGacha
      : path === '/gacha_profile' ? fetchProfile
      : path === '/gacha_market' ? fetchMarket
      : ''
    return { ok: true, status: 200, url: href, text: async () => body }
  }

  if (extraFirst) {
    w.eval(extraCode)
    w.eval(baseCode)
  } else {
    w.eval(baseCode)
    if (withFullSuite) w.eval(suiteCode)
    else {
      if (withPointsLedger) w.eval(pointsLedgerCode)
      if (withForgeSelect) w.eval(forgeSelectCode)
    }
    w.eval(extraCode)
  }

  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms))
  const until = async (fn, ms = 2500) => {
    const end = Date.now() + ms
    while (Date.now() <= end) {
      let ok = false
      try { ok = !!fn() } catch { /* polling */ }
      if (ok) return true
      await tick(20)
    }
    return false
  }
  await tick(60)
  return { dom, w, calls, tick, until }
}

/* ── 1. Bundle Hygiene, Validity & Boot Orderings ────────────────────────── */

test('独立产物卫生：dist/linuxsb-extra.user.js 合法 JS、单油猴头、无 BOM、纯 LF、含加速基座且版本对齐', () => {
  assert.equal(extraBuf[0] === 0xef && extraBuf[1] === 0xbb && extraBuf[2] === 0xbf, false, '不得含 UTF-8 BOM')
  assert.equal(extraBuf.includes('\r\n'), false, '不得含 CRLF 行尾')
  assert.equal([...extraCode.matchAll(/\/\/ ==UserScript==/g)].length, 1, '仅允许一段油猴头')
  assert.equal(extraCode.match(/@version\s+([\d.]+)/)?.[1], pkg.version)
  assert.equal(EXTRA_VERSION, pkg.version)
  assert.match(extraCode, /@run-at\s+document-start/)
  assert.match(extraCode, /@match\s+https:\/\/linux\.sb\/\*/)
  assert.match(extraCode, /@match\s+https:\/\/www\.linux\.sb\/\*/)
  for (const grant of ['unsafeWindow', 'GM_getValue', 'GM_setValue', 'GM_xmlhttpRequest', 'GM_registerMenuCommand']) {
    assert.match(extraCode, new RegExp(`@grant\\s+${grant}`))
  }
  assert.match(extraCode, /@connect\s+linux\.sb/)
  assert.ok(extraCode.includes('__extraBase'), '必须内置加速版 Hydrogen 基座引导')
  assert.ok(extraCode.includes('__LSB_EXTRA_ALL_IN_ONE__'), '必须包含全家桶单脚本引导标记')
  assert.ok(extraCode.includes('requestBroker'), '必须内置完整 RequestBroker')
  for (const requiredId of ['skin', 'live-feed', 'unread-sentinel', 'reading-center', 'points-ledger', 'title-forge-select', 'suite']) {
    assert.match(extraCode, new RegExp(`\\bid:\\s*["']${requiredId}["']`), `全家桶单脚本必须内置 ${requiredId}`)
  }
  assert.equal(/\bid:\s*["']ai-summary["']/.test(extraCode), false, '全家桶单脚本不得包含开发版 ai-summary')
  for (const forbidden of ['createAnswerStream', 'registerAction', 'prepareConversation', 'buildConversationContext', 'sanitizeTraceEvent']) {
    assert.equal(extraCode.includes(forbidden), false, `正式 Extra 不得泄露开发版 AI API: ${forbidden}`)
  }
  assert.doesNotThrow(() => new Function(extraCode), '产物必须是合法 JavaScript')
})

test('启动顺序与幂等性：全家桶单脚本开箱三段式 UI、双向共存及重复执行均安全', async () => {
  // 1. All-in-one Extra ALONE (no Hydrogen, no Oxygen loaded!) -> three-column legacy UI + 19 Oxygen + suite + Extra
  const soloDom = new JSDOM(
    `<html><body><header class="top"><nav class="forum-nav"><a href="/">首页</a></nav></header>` +
    `<main class="wrap"><div class="home-shell"><div class="main-panel"><ul class="post-list"></ul></div>` +
    `<aside class="sidebar"><div class="sidebar-card user-card"><a class="user-name" href="/user/42">测试用户</a><span class="user-rank">普通用户 · 500</span></div>` +
    `<div class="sidebar-card stats-card">统计</div></aside></div></main>` +
    `<a href="/user/42">我的主页</a></body></html>`,
    { url: 'https://linux.sb/', runScripts: 'outside-only' },
  )
  activeDoms.add(soloDom)
  const sw = soloDom.window
  sw.unsafeWindow = sw
  Object.defineProperty(sw, 'innerWidth', { configurable: true, value: 1440 })
  Object.defineProperty(sw, 'innerHeight', { configurable: true, value: 900 })
  sw.matchMedia = (q) => ({ matches: /1100/.test(q), media: q, addEventListener() {}, removeEventListener() {} })
  sw.scrollTo = () => {}
  sw.requestAnimationFrame = (fn) => sw.setTimeout(() => fn(Date.now()), 0)
  sw.cancelAnimationFrame = (id) => sw.clearTimeout(id)
  sw.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10))
  sw.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
  sw.fetch = async (target) => {
    const path = new URL(String(target), 'https://linux.sb/').pathname
    const body = path === '/gacha_recipes' ? legacyFixture('gacha-recipes.html')
      : path === '/gacha' ? legacyFixture('gacha.html')
      : path === '/gacha_profile' ? legacyFixture('gacha-profile.html')
      : path === '/gacha_market' ? marketPage()
      : ''
    return { ok: true, status: 200, url: String(target), text: async () => body }
  }
  sw.eval(extraCode)
  await new Promise((r) => setTimeout(r, 80))
  assert.equal(sw.LSB.__extraBase, true, '单脚本运行时应由 Extra 引导内置加速基座')
  assert.equal(sw.__LSB_EXTRA_ALL_IN_ONE__, true, '应标记全家桶单脚本模式')
  assert.equal(sw.LSB.ready, true)
  assert.equal(sw.LSB.version, pkg.version)
  assert.ok(sw.document.querySelector('.lsb-launcher'), '应挂载氢基座右下角入口')
  assert.ok(sw.document.getElementById('lsb-shell'), '单脚本开箱应默认挂载三段式壳 #lsb-shell')
  assert.ok(sw.document.getElementById('lsb-shell-rail'), '应挂载三段式左栏导航')
  assert.ok(sw.document.getElementById('lsb-shell-aside'), '应挂载三段式右栏信息')
  assert.ok(sw.document.querySelector('[data-lsb-extra-entry="workbench"]'), '三段式左栏工具区应挂载积分-称号工作台入口')
  const soloById = Object.fromEntries(sw.LSB.info().plugins.map((p) => [p.id, p.state]))
  assert.equal(soloById[EXTRA_PLUGIN_ID], 'active')
  assert.equal(soloById.skin, 'active')
  assert.equal(soloById['live-feed'], 'active')
  assert.equal(soloById['points-ledger'], 'active')
  assert.equal(soloById['title-forge-select'], 'active')
  assert.equal(soloById.suite, 'active')
  sw.LSB.open('__core_updates')
  const updateView = sw.document.querySelector('.lsb-view')
  const extraUpdateRow = updateView?.querySelector('[data-script="extra"]')
  assert.ok(extraUpdateRow, '全家桶只识别 Extra 安装渠道')
  assert.ok(extraUpdateRow.textContent.includes('v' + EXTRA_VERSION), '显示正式打包的 Extra 版本')
  assert.match(extraUpdateRow.textContent, /更新状态未知/)
  assert.equal(updateView.querySelector('[data-script="hydrogen"],[data-script="oxygen"],[data-script="lts"],[data-check],[data-install]'), null)
  sw.document.querySelector('.lsb-panel-close').click()
  await sw.LSB.bus.request('points-title-workbench:open')
  assert.ok(sw.document.querySelector('[data-points-title-workbench]'))
  assert.equal(sw.LSB.errors().length, 0)

  // Disabling skin cleanly restores native page and mounts native top link fallback
  sw.LSB.disable('skin')
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(sw.document.getElementById('lsb-shell'), null)
  const soloDbg0 = await sw.LSB.bus.request('extra-workbench:debug')
  soloDbg0.runtime.mountSkinBridge({ openWorkbench: soloDbg0.openWindow, openFloat: soloDbg0.openFloat })
  assert.ok(sw.document.querySelector('[data-lsb-extra-top-link]'), '关闭皮肤后应在原生顶栏回退挂载工作台入口')

  // 2. Extra as accelerated base + Oxygen suite (both orders, NO standalone Hydrogen)
  for (const suiteFirst of [false, true]) {
    const dom = new JSDOM(loggedInHome(500), { url: 'https://linux.sb/', runScripts: 'outside-only' })
    activeDoms.add(dom)
    const w = dom.window
    w.unsafeWindow = w
    w.scrollTo = () => {}
    w.requestAnimationFrame = (fn) => w.setTimeout(() => fn(Date.now()), 0)
    w.cancelAnimationFrame = (id) => w.clearTimeout(id)
    w.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10))
    w.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
    w.fetch = async (u) => ({ ok: true, status: 200, url: String(u), text: async () => '' })
    if (suiteFirst) { w.eval(suiteCode); w.eval(extraCode) }
    else { w.eval(extraCode); w.eval(suiteCode) }
    await new Promise((r) => setTimeout(r, 80))
    assert.equal(w.LSB.__extraBase, true)
    const byId = Object.fromEntries(w.LSB.info().plugins.map((p) => [p.id, p.state]))
    assert.equal(byId[EXTRA_PLUGIN_ID], 'active')
    assert.equal(byId.skin, 'active')
    assert.equal(byId['points-ledger'], 'active')
    assert.equal(byId['title-forge-select'], 'active')
    assert.equal(byId.suite, 'active')
    assert.equal(w.LSB.errors().length, 0)
  }

  // 3. Extra loaded before Hydrogen (Hydrogen cleanly adopts Extra's embedded base) + double-eval idempotency
  const { w, tick } = await bootWorkbench({ extraFirst: true })
  assert.equal(w.LSB.__extraBase, true)
  const info = w.LSB.info()
  assert.equal(info.plugins.find((p) => p.id === EXTRA_PLUGIN_ID)?.state, 'active')
  assert.doesNotThrow(() => w.eval(extraCode))
  await tick(30)
  assert.equal(w.LSB.info().plugins.filter((p) => p.id === EXTRA_PLUGIN_ID).length, 1)

  // 4. Hydrogen loaded before Extra (Extra cleanly adopts existing Hydrogen without overwriting)
  const { w: hw } = await bootWorkbench({ extraFirst: false })
  assert.equal(hw.LSB.__extraBase, undefined)
  assert.equal(hw.LSB.info().plugins.find((p) => p.id === EXTRA_PLUGIN_ID)?.state, 'active')
})

/* ── 2. Workbench Lifecycle, Single-Flight, Abort, Read-Only & 4 Views ───── */

test('工作台生命周期：打开默认总览、单飞刷新去重、零写请求、关闭取消迟到结果', async () => {
  const { w, calls, tick } = await bootWorkbench()
  const opening = w.LSB.bus.request('points-title-workbench:open')
  await tick(0)
  const root = w.document.querySelector('[data-points-title-workbench]')
  assert.ok(root)
  assert.equal(root.querySelector('[data-workbench-tab].is-active')?.dataset.workbenchTab, 'overview')
  const dbg = await w.LSB.bus.request('points-title-workbench:debug')
  const first = dbg.refresh()
  const second = dbg.refresh()
  assert.equal(first, second, '并发刷新必须复用同一单飞 Promise')
  await Promise.all([opening, first])
  assert.ok(calls.length > 0)
  assert.equal(calls.some((c) => c.method !== 'GET' || /_buy|_forge|draw|compose/i.test(c.href)), false, '绝不发起写请求')

  // Closing window aborts inflight refresh and discards late results
  const ab = await bootWorkbench()
  const origFetch = ab.w.fetch
  ab.w.fetch = async (u, init) => {
    await ab.tick(80)
    return origFetch(u, init)
  }
  const open2 = ab.w.LSB.bus.request('points-title-workbench:open')
  await ab.tick(0)
  const closeBtn = ab.w.document.querySelector('[data-workbench-close]')
  assert.ok(closeBtn)
  closeBtn.click()
  await assert.rejects(open2, /刷新已取消/)
  await ab.tick(100)
  assert.equal(ab.w.document.querySelector('[data-points-title-workbench]'), null)
  const abDbg = await ab.w.LSB.bus.request('points-title-workbench:debug')
  assert.equal(abDbg.state().calculatedAt, null)
})

test('工作台视图：双库存模式 + 三类路线 + 同材料多档挂单合并 + 积分/行情/UR规划四页签', async () => {
  const { w, tick, until } = await bootWorkbench({ fetchMarket: marketPageWithPriceTiers() })
  await w.LSB.bus.request('points-title-workbench:open')
  assert.equal(await until(() => w.document.querySelector('[data-workbench-route="market-low"]')), true)

  const root = w.document.querySelector('[data-points-title-workbench]')
  assert.ok(root.querySelector('[data-workbench-mode="no-inventory"]'))
  assert.ok(root.querySelector('[data-workbench-mode="inventory"]'))
  assert.ok(root.querySelector('[data-workbench-route="market-low"]'))
  assert.ok(root.querySelector('[data-workbench-route="market-median"]'))
  assert.ok(root.querySelector('[data-workbench-route="gacha"]'))
  assert.match(root.textContent, /期望值，不保证实际结果/)

  // Multi-tier merge for 蓝色火花@SSR (1×100 + 1×120 = 220)
  const target = [...root.querySelectorAll('[data-workbench-target]')]
    .find((el) => el.textContent.includes('夜航灯塔'))
  const details = target?.querySelector('[data-workbench-route="market-low"] details')
  assert.ok(details)
  details.open = true
  const matRows = [...details.querySelectorAll('li')].filter((li) => li.textContent.includes('蓝色火花@SSR'))
  assert.equal(matRows.length, 1)
  assert.match(matRows[0].textContent, /1 个 × 100 \+ 1 个 × 120/)
  assert.match(matRows[0].textContent, /合计 2 个，220 积分/)

  // Points tab renders canvas & timeframe controls
  root.querySelector('[data-workbench-tab="points"]').click()
  await tick(30)
  const ptsView = root.querySelector('[data-workbench-view="points"]')
  assert.equal(ptsView.hidden, false)
  assert.ok(ptsView.querySelector('[data-points-timeframe], button'))

  // Market tab shows coverage & quotes board
  root.querySelector('[data-workbench-tab="market"]').click()
  await tick(30)
  const mktView = root.querySelector('[data-workbench-view="market"]')
  assert.equal(mktView.hidden, false)
  assert.match(mktView.textContent, /完整\s*1\/1\s*页|蓝色火花/)

  // Forge tab
  root.querySelector('[data-workbench-tab="forge"]').click()
  await tick(30)
  assert.equal(root.querySelector('[data-workbench-view="forge"]').hidden, false)
})

test('工作台来源故障隔离：抽取/合成表/行情单个失败不影响其他来源', async () => {
  // Gacha challenge failure
  const badGacha = await bootWorkbench({ fetchGacha: '<html><body>Cloudflare challenge</body></html>' })
  await badGacha.w.LSB.bus.request('points-title-workbench:open')
  assert.equal(await badGacha.until(() => badGacha.w.document.querySelector('[data-workbench-source="gacha"]')?.getAttribute('data-status') !== 'loading'), true)
  const root1 = badGacha.w.document.querySelector('[data-points-title-workbench]')
  assert.equal(root1.querySelector('[data-workbench-source="gacha"]').getAttribute('data-status'), 'unavailable')
  assert.equal(root1.querySelector('[data-workbench-route="gacha"]')?.dataset.status, 'unavailable')
  assert.equal(root1.querySelector('[data-workbench-source="recipes"]').getAttribute('data-status'), 'ok')

  // Unrecognized recipes page
  const badRec = await bootWorkbench({ fetchRecipes: '<html><body>空页面</body></html>' })
  await badRec.w.LSB.bus.request('points-title-workbench:open')
  assert.equal(await badRec.until(() => badRec.w.document.querySelector('[data-workbench-source="recipes"]')?.getAttribute('data-status') !== 'loading'), true)
  assert.match(badRec.w.document.querySelector('[data-workbench-source="recipes"]').textContent, /页面格式无法识别|数据不足/)

  // Market challenge failure
  const badMkt = await bootWorkbench({ fetchMarket: '<html><body>Cloudflare challenge</body></html>' })
  await badMkt.w.LSB.bus.request('points-title-workbench:open')
  assert.equal(await badMkt.until(() => badMkt.w.document.querySelector('[data-workbench-source="market"]')?.getAttribute('data-status') !== 'loading'), true)
  assert.equal(badMkt.w.document.querySelector('[data-workbench-source="market"]').getAttribute('data-status'), 'unavailable')
  assert.equal(badMkt.w.document.querySelector('[data-workbench-source="recipes"]').getAttribute('data-status'), 'ok')
})

test('积分零值守卫：等级数字不冒充积分、真实零分显 0、缺失显未知', async () => {
  assert.equal(readCurrentPoints({ points: 0, rank: '普通用户 Lv. 3' }), null)
  assert.equal(readCurrentPoints({ points: 0, rank: '普通用户 · 0' }), 0)
  assert.equal(readCurrentPoints({ points: null, rank: '普通用户' }), null)
  assert.equal(readCurrentPoints({ points: 500, rank: '普通用户 · 500' }), 500)

  const lv = await bootWorkbench({ rankText: '普通用户 Lv. 3' })
  await lv.w.LSB.bus.request('points-title-workbench:open')
  const lvDbg = await lv.w.LSB.bus.request('points-title-workbench:debug')
  assert.equal(lvDbg.state().data.points, null)
  assert.match(lv.w.document.querySelector('[data-points-title-workbench]').textContent, /未知/)

  const zero = await bootWorkbench({ rankText: '普通用户 · 0' })
  await zero.w.LSB.bus.request('points-title-workbench:open')
  const zDbg = await zero.w.LSB.bus.request('points-title-workbench:debug')
  assert.equal(zDbg.state().data.points, 0)

  const missing = await bootWorkbench({ points: null })
  await missing.w.LSB.bus.request('points-title-workbench:open')
  const mDbg = await missing.w.LSB.bus.request('points-title-workbench:debug')
  assert.equal(mDbg.state().data.points, null)
})

test('窗口几何与响应式：拖动缩放持久化、收起展开、窄屏 (360×640) 不越界、停用零残留', async () => {
  const { w, tick } = await bootWorkbench()
  await w.LSB.bus.request('points-title-workbench:open')
  const root = w.document.querySelector('[data-points-title-workbench]')

  // Collapse / expand
  const collapseBtn = root.querySelector('[data-workbench-collapse]')
  collapseBtn.click()
  assert.equal(root.classList.contains('is-collapsed'), true)
  assert.match(collapseBtn.textContent, /展开/)
  collapseBtn.click()
  assert.equal(root.classList.contains('is-collapsed'), false)
  assert.match(collapseBtn.textContent, /收起/)

  // Drag & resize via pointer events
  const head = root.querySelector('.lsb-points-title-workbench-head')
  head.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 60 }))
  w.document.dispatchEvent(new w.MouseEvent('pointermove', { bubbles: true, clientX: 150, clientY: 160 }))
  w.document.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true, clientX: 150, clientY: 160 }))
  const resize = root.querySelector('.lsb-points-title-workbench-resize')
  resize.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: 860, clientY: 700 }))
  w.document.dispatchEvent(new w.MouseEvent('pointermove', { bubbles: true, clientX: 920, clientY: 760 }))
  w.document.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true, clientX: 920, clientY: 760 }))
  await tick(30)
  const dbg = await w.LSB.bus.request('points-title-workbench:debug')
  assert.ok(dbg.state().rect.left >= 100)
  assert.ok(dbg.state().rect.width > 820)

  // Narrow mobile viewport clamping + reduced-motion CSS compliance
  const narrow = await bootWorkbench({ viewport: { width: 360, height: 640 } })
  await narrow.w.LSB.bus.request('points-title-workbench:open')
  const nDbg = await narrow.w.LSB.bus.request('points-title-workbench:debug')
  const r = nDbg.state().rect
  assert.ok(r.left >= 0 && r.top >= 0)
  assert.ok(r.left + r.width <= 360)
  assert.ok(r.top + r.height <= 640)
  const css = [...narrow.w.document.querySelectorAll('style')].map((s) => s.textContent).join('\n')
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
  assert.match(css, /lsb-canvas-reduced-motion/)

  // Zero-leakage on disable & clean re-enable
  w.LSB.disable(EXTRA_PLUGIN_ID)
  await tick(20)
  assert.equal(w.document.querySelector('[data-points-title-workbench]'), null)
  assert.equal(w.document.querySelector('.lsb-title-quotes-float'), null)
  w.LSB.enable(EXTRA_PLUGIN_ID)
  await tick(40)
  assert.equal(w.LSB.info().plugins.find((p) => p.id === EXTRA_PLUGIN_ID)?.state, 'active')
})

/* ── 3. Coexistence with Oxygen Suite (points-ledger & title-forge-select) ─ */

test('共存集成：与 points-ledger 同驻时自动复用其序列且不重复轮询；停用后平滑接管', async () => {
  const { w, tick } = await bootWorkbench({ withPointsLedger: true })
  const ledgerDbg = await w.LSB.bus.request('points-ledger:debug')
  ledgerDbg.reset()
  const now = Date.now()
  ledgerDbg.add(now - 2 * 864e5, 4100)
  ledgerDbg.add(now - 864e5, 4120)
  ledgerDbg.add(now, 4138)

  const extraDbg = await w.LSB.bus.request('extra-workbench:debug')
  assert.equal(extraDbg.coexistence().pointsLedgerActive, true)
  assert.equal(extraDbg.points.adoptedSibling, true, 'points-ledger 活跃时应采用其数据')
  assert.equal(extraDbg.points.pollingArmed, false, '共存时不重复启动积分定时轮询')

  await w.LSB.bus.request('points-title-workbench:open')
  w.document.querySelector('[data-workbench-tab="points"]').click()
  await tick(40)
  const view = w.document.querySelector('[data-workbench-view="points"]')
  assert.match(view.textContent, /\+20/)
  assert.match(view.textContent, /\+18/)

  // Full Oxygen suite + Extra stack coexistence
  const stack = await bootWorkbench({ withFullSuite: true })
  const info = stack.w.LSB.info()
  assert.equal(info.plugins.find((p) => p.id === 'points-ledger')?.state, 'active')
  assert.equal(info.plugins.find((p) => p.id === 'title-forge-select')?.state, 'active')
  assert.equal(info.plugins.find((p) => p.id === EXTRA_PLUGIN_ID)?.state, 'active')
  const stDbg = await stack.w.LSB.bus.request('extra-workbench:debug')
  assert.equal(stDbg.coexistence().pointsLedgerActive, true)
  assert.equal(stDbg.coexistence().forgeSelectActive, true)

  // With points-ledger disabled => Extra smoothly takes over points-ledger:series RPC & polling
  const solo = await bootWorkbench({
    withPointsLedger: false,
    preload: { 'lsb_base:__core:disabled:points-ledger': true },
  })
  const soloDbg = await solo.w.LSB.bus.request('extra-workbench:debug')
  assert.equal(soloDbg.coexistence().pointsLedgerActive, false)
  assert.equal(soloDbg.points.adoptedSibling, false)
  assert.equal(await solo.w.LSB.bus.hasHandler('points-ledger:series'), true)
})

/* ── 4. Deterministic Property Tests (Points Prefix-Sum & ClampRect) ─────── */

test('属性测试：积分前缀和恒等式 (inflow - outflow === end - start)、线段树精确回撤与二进制往返', () => {
  forAll(20261205, 80, (rng) => {
    const n = rng.int(2, 120)
    const pts = []
    let t = 1_700_000_000_000
    let p = rng.int(100, 10000)
    for (let i = 0; i < n; i++) {
      t += rng.int(10 * 60e3, 36 * 3600e3)
      p = Math.max(0, p + rng.int(-300, 350))
      pts.push({ t, p })
    }
    const lo = rng.int(0, n - 1)
    const hi = rng.int(lo + 1, n)
    return { pts, lo, hi }
  }, ({ pts, lo, hi }) => {
    const idx = PT.createPointsAnalyticsIndex()
    for (const s of pts) idx.append(s.t, s.p, { mergeMs: 0 })

    // 1. Prefix-sum telescoping identity on arbitrary [lo, hi) slice
    const q = idx.queryRange(lo, hi, { includeExtrema: true })
    assert.equal(q.count, hi - lo)
    assert.equal(q.startPoints, pts[lo].p)
    assert.equal(q.endPoints, pts[hi - 1].p)
    assert.ok(Math.abs((q.inflow - q.outflow) - (q.endPoints - q.startPoints)) < 1e-9, 'telescoping identity failed')

    // 2. Exact parity of segment-tree min/max/maxDrawdown/maxDrawdownPct vs brute-force scan
    let bMin = Infinity
    let bMax = -Infinity
    let bPeak = -Infinity
    let bDD = 0
    let bDDPct = 0
    let bIn = 0
    let bOut = 0
    for (let i = lo; i < hi; i++) {
      const v = pts[i].p
      if (v < bMin) bMin = v
      if (v > bMax) bMax = v
      if (v > bPeak) bPeak = v
      else {
        const dd = bPeak - v
        if (dd > bDD) bDD = dd
        if (bPeak > 0 && dd / bPeak > bDDPct) bDDPct = dd / bPeak
      }
      if (i > lo) {
        const d = v - pts[i - 1].p
        if (d > 0) bIn += d
        else if (d < 0) bOut -= d
      }
    }
    assert.equal(q.min, bMin)
    assert.equal(q.max, bMax)
    assert.ok(Math.abs(q.inflow - bIn) < 1e-9)
    assert.ok(Math.abs(q.outflow - bOut) < 1e-9)
    assert.ok(Math.abs(q.maxDrawdown - bDD) < 1e-9)
    assert.ok(Math.abs(q.maxDrawdownPct - bDDPct) < 1e-9)

    // 3. Binary columnar points codec roundtrip lossless
    const packed = encodePointsPack(idx.buffer)
    const decoded = decodePointsPack(packed)
    assert.ok(decoded)
    assert.equal(decoded.length, idx.buffer.length)
    for (let i = 0; i < idx.buffer.length; i++) {
      assert.equal(decoded.ts[i], idx.buffer.ts[i])
      assert.equal(decoded.points[i], idx.buffer.points[i])
    }
  })
})

test('属性测试：clampRect 在任意视口与越界坐标下恒保窗口完整落于视口内', () => {
  forAll(20261206, 80, (rng) => ({
    vw: rng.int(220, 2560),
    vh: rng.int(180, 1440),
    rect: {
      left: rng.int(-600, 3000),
      top: rng.int(-600, 2000),
      width: rng.int(-50, 2000),
      height: rng.int(-50, 1600),
    },
  }), ({ vw, vh, rect }) => {
    const r = clampRect(rect, { width: vw, height: vh })
    assert.ok(r.left >= 0 && r.top >= 0)
    assert.ok(r.width > 0 && r.height > 0)
    assert.ok(r.left + r.width <= vw, `left+width ${r.left + r.width} > vw ${vw}`)
    assert.ok(r.top + r.height <= vh, `top+height ${r.top + r.height} > vh ${vh}`)
  })
})

test('属性测试：加速后的基座原语 (num / text / esc / detectPage) 与规范实现严格等价', () => {
  const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }
  const alphabet = ['0', '1', '9', ',', ' ', '\t', '\n', '\u00a0', '\u3000', '-', '+', 'a', '中', '&', '<', '>', '"', "'", '`']
  forAll(20261225, 200, (rng) => {
    const len = rng.int(0, 32)
    let s = ''
    for (let i = 0; i < len; i++) s += rng.pick(alphabet)
    return s
  }, (s) => {
    const m = s.replace(/[,\s]/g, '').match(/-?\d+/)
    const expectedNum = m ? Number(m[0]) : 0
    const actualNum = baseUtil.num(s)
    assert.equal(actualNum === expectedNum, true, `num(${JSON.stringify(s)}): ${actualNum} !== ${expectedNum}`)
    assert.equal(baseUtil.text({ textContent: s }), s.replace(/\s+/g, ' ').trim())
    assert.equal(baseUtil.esc(s), s.replace(/[&<>"'`]/g, (c) => escMap[c]))
  })

  // Random route parsing parity for detectPage
  const kinds = ['topic', 'forum', 'user', 'node', 'collection', 'notify', 'report', 'home', 'search', 'nodes']
  forAll(20261226, 120, (rng) => ({
    kind: rng.pick(kinds),
    id: rng.int(1, 999999),
    p: rng.int(1, 50),
    sort: rng.pick(['post', 'comment', 'hot', 'new']),
    tab: rng.pick(['mine', 'everyone', 'replies', 'topics']),
    trail: rng.bool(0.3) ? '/' : '',
  }), ({ kind, id, p, sort, tab, trail }) => {
    if (kind === 'topic') assert.deepEqual(detectPage(new URL(`https://linux.sb/topic/${id}${trail}?p=${p}`)), { type: 'topic', id, page: p })
    else if (kind === 'forum') assert.deepEqual(detectPage(new URL(`https://linux.sb/forum/${id}${trail}?sort=${sort}&p=${p}`)), { type: 'forum', id, page: p, sort })
    else if (kind === 'user') assert.deepEqual(detectPage(new URL(`https://linux.sb/user/${id}${trail}?tab=${tab}`)), { type: 'user', id, tab })
    else if (kind === 'node') assert.deepEqual(detectPage(new URL(`https://linux.sb/node/${id}${trail}?sort=${sort}&p=${p}`)), { type: 'node', id, sort, page: p })
    else if (kind === 'collection') assert.deepEqual(detectPage(new URL(`https://linux.sb/topic_collection/${id}${trail}`)), { type: 'collection', id })
    else if (kind === 'notify') assert.deepEqual(detectPage(new URL(`https://linux.sb/notify/${id}${trail}`)), { type: 'notify', id })
    else if (kind === 'report') assert.deepEqual(detectPage(new URL(`https://linux.sb/content_report/${id}${trail}`)), { type: 'report', id })
    else if (kind === 'home') assert.deepEqual(detectPage(new URL(`https://linux.sb/index.php?sort=${sort}&p=${p}`)), { type: 'home', page: p, sort })
    else if (kind === 'search') assert.deepEqual(detectPage(new URL(`https://linux.sb/index.php?q=%E6%B5%8B%E8%AF%95+${id}&field=body&p=${p}`)), { type: 'search', query: `测试 ${id}`, field: 'body', page: p })
    else if (kind === 'nodes') assert.deepEqual(detectPage(new URL(`https://linux.sb/nodes${trail}?tab=${tab}&p=${p}`)), { type: 'nodes', tab: tab === 'everyone' ? 'popular' : tab, page: p })
  })
})

import { createSkinBridge } from '../extra/src/core/runtime.js'
import { EVENTS } from '../extra/src/contracts.js'

test('P3 skin bridge observes only shell, rebinds replacements, and owns exactly one set of entry handlers', async()=>{
 const dom=new JSDOM('<body><main id="post"></main><div id="lsb-shell"><div id="lsb-shell-rail"><section data-lsb-shell-section="tools"><nav class="lsb-shell-nav"></nav></section></div></div></body>',{url:'https://linux.sb/'})
 activeDoms.add(dom);const w=dom.window,d=w.document,frames=new Map(),routes=new Set()
 let opens=0,menus=0,removed=0,schedules=0
 const bridge=createSkinBridge({ui:{menuCommand(){menus++;return()=>removed++}},on(name,fn){routes.add(fn);return()=>routes.delete(fn)}},{doc:d,win:w,openWorkbench:()=>opens++,openFloat:()=>{},scheduler:{scheduleFrame(k,f){schedules++;frames.set(k,f)},cancelFrame:k=>frames.delete(k)}})
 const flush=()=>{const list=[...frames.values()];frames.clear();for(const f of list)f()}
 const tick=()=>new Promise(r=>w.setTimeout(r,0))
 bridge.start();bridge.start()
 assert.equal(menus,2);assert.equal(routes.size,1);assert.equal(d.querySelectorAll('[data-lsb-extra-entry]').length,2)
 d.querySelector('#post').append(d.createElement('article'));await tick();assert.equal(schedules,0,'ordinary reply mutation is not observed by the bridge')
 d.querySelector('.lsb-shell-nav').replaceChildren();await tick();flush();await tick();flush()
 assert.equal(d.querySelectorAll('[data-lsb-extra-entry]').length,2)
 d.querySelector('[data-lsb-extra-entry="workbench"]').click();assert.equal(opens,1)
 const newShell=d.createElement('div');newShell.id='lsb-shell';newShell.dataset.lsbCanvasShell='true';newShell.innerHTML='<div data-surface="plugin-features-sheet"><div data-plugin-feature-list></div></div>'
 d.querySelector('#lsb-shell').replaceWith(newShell);await tick();flush();await tick();flush()
 assert.equal(newShell.querySelectorAll('[data-lsb-extra-entry]').length,2)
 newShell.querySelector('[data-lsb-extra-entry="workbench"] button').click();assert.equal(opens,2)
 bridge.dispose();bridge.dispose();assert.equal(removed,2);assert.equal(routes.size,0);assert.equal(d.querySelectorAll('[data-lsb-extra-entry]').length,0)
 const old=schedules;newShell.append(d.createElement('span'));await tick();assert.equal(schedules,old)
})

test('P3 real Extra lifecycle lazily installs UI CSS and coalesces nested derived events with versioned points history',async()=>{
 const {w,until}=await bootWorkbench()
 const id='lsb-style-points-title-workbench-extra'
 assert.equal(w.document.getElementById(id),null,'ordinary page does not parse hidden workbench CSS')
 const dbg=await w.LSB.bus.request('extra-workbench:debug')
 let builds=0,conversions=0
 const set=dbg.workbench.setData,legacy=dbg.points.index.toLegacySeries.bind(dbg.points.index)
 dbg.workbench.setData=(...args)=>{builds++;return set(...args)}
 dbg.points.index.toLegacySeries=(...args)=>{conversions++;return legacy(...args)}
 const fire=()=>dbg.runtime.emit('test:outer',{})
 const off=dbg.runtime.on('test:outer',()=>{dbg.runtime.emit(EVENTS.PLANNER_UPDATED,{});dbg.runtime.emit(EVENTS.QUOTES_UPDATED,{})})
 fire();assert.equal(builds,1);assert.equal(conversions,0)
 const at=Math.max(Date.now(),(dbg.points.index.lastTs||0)+1)+1000
 dbg.points.index.append(at,1234)
 fire();assert.equal(builds,2);assert.equal(conversions,1)
 assert.equal(dbg.workbench.state().data.series.at(-1).p,1234,'state fully updated before outer event returns')
 fire();assert.equal(builds,3);assert.equal(conversions,1)
 off()
 await dbg.openWindow({autoRefresh:false});assert.ok(w.document.getElementById(id))
 w.LSB.disable(EXTRA_PLUGIN_ID);assert.equal(w.document.getElementById(id),null)
 w.LSB.enable(EXTRA_PLUGIN_ID);assert.equal(w.document.getElementById(id),null)
 assert.ok(await until(()=>w.LSB.bus.hasHandler('extra-workbench:debug')))
 assert.equal(w.document.querySelectorAll('[data-lsb-extra-entry="workbench"]').length<=1,true)
 assert.equal(dbg.runtime.disposed,true)
})
