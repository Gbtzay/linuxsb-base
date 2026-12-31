/**
 * Comprehensive unit, integration, coexistence, and deterministic property tests
 * for the 100x UR Forge Planner, Optimal DAG Solver & Forge Material Selector
 * (`extra/src/planner/*` + `dist/linuxsb-extra.user.js`).
 */
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

import * as P from '../extra/src/planner/index.js'
import { EXTRA_PLUGIN_ID, createTitleInterner } from '../extra/src/contracts.js'

const baseCode = readFileSync(new URL('../dist/linuxsb-base.user.js', import.meta.url), 'utf8')
const extraCode = readFileSync(new URL('../dist/linuxsb-extra.user.js', import.meta.url), 'utf8')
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

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loggedInHome(points) {
  return `<html><body>
    <a href="/user/42">我的主页</a><a href="/profile">个人设置</a>
    <aside class="sidebar-card user-card">
      <a class="user-name" href="/user/42">测试用户</a>
      <span class="user-rank">普通用户 · ${points}</span>
    </aside>
  </body></html>`
}

function fixtureDataWithPoints(points, inventory = { '蓝色火花@SSR': 1, '旧齿轮@SR': 4 }) {
  return {
    recipes: [
      {
        id: 'ur-a',
        target: { key: '夜航灯塔@UR', name: '夜航灯塔', rarity: 'UR' },
        inputs: [
          { key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 2 },
          { key: '旧齿轮@SR', name: '旧齿轮', rarity: 'SR', qty: 3 },
        ],
        fee: 100,
      },
      {
        id: 'ur-b',
        target: { key: '深空回声@UR', name: '深空回声', rarity: 'UR' },
        inputs: [{ key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 4 }],
        fee: 80,
      },
    ],
    market: {
      fetchedAt: 1_700_000_000_000,
      listings: [
        { key: '蓝色火花@SSR', price: 100, qty: 10 },
        { key: '旧齿轮@SR', price: 50, qty: 10 },
      ],
      titles: {
        '蓝色火花@SSR': { rarity: 'SSR', lo: 100, mid: 100, n: 10 },
        '旧齿轮@SR': { rarity: 'SR', lo: 50, mid: 50, n: 10 },
      },
    },
    gachaPools: [{
      id: 'pool-1', label: '测试池', drawCost: 120,
      outcomes: [
        { key: '蓝色火花@SSR', probability: 0.5 },
        { key: '旧齿轮@SR', probability: 0.25 },
        { key: '其它@N', probability: 0.25 },
      ],
    }],
    inventory,
    points,
  }
}

function forgePageHtml() {
  return `<html><body>
    <main class="gacha-forge-page" data-gacha-forge-page>
      <form class="gacha-forge-form" action="/gacha_forge">
        <div class="gacha-forge-select" data-gacha-forge-title-id="ssr-1" data-name="传说之龙" data-rarity="SSR">
          <label><input type="checkbox" data-gacha-forge-rarity="SSR" data-gacha-forge-quantity="3" value="ssr-1">传说之龙 SSR</label>
          <input type="number" data-gacha-forge-material-input data-gacha-forge-material-rarity="SSR" min="1" max="3" value="3">
        </div>
        <div class="gacha-forge-select" data-gacha-forge-title-id="sr-1" data-name="万人迷" data-rarity="SR">
          <label><input type="checkbox" data-gacha-forge-rarity="SR" data-gacha-forge-quantity="2" value="sr-1">万人迷 SR</label>
          <input type="number" data-gacha-forge-material-input data-gacha-forge-material-rarity="SR" min="1" max="2" value="2">
        </div>
        <button type="submit" data-gacha-forge-button="SR">熔炼</button>
      </form>
    </main>
  </body></html>`
}

async function bootPlanner({
  url = 'https://linux.sb/',
  html = null,
  points = 500,
  preload = {},
  plugins = [],
  fetchRecipes = legacyFixture('gacha-recipes.html'),
  fetchGacha = legacyFixture('gacha.html'),
  fetchProfile = legacyFixture('gacha-profile.html'),
} = {}) {
  const dom = new JSDOM(html ?? loggedInHome(points), { url, runScripts: 'outside-only' })
  activeDoms.add(dom)
  const w = dom.window
  w.unsafeWindow = w
  w.scrollTo = () => {}
  w.requestAnimationFrame = (fn) => w.setTimeout(() => fn(Date.now()), 0)
  w.cancelAnimationFrame = (id) => w.clearTimeout(id)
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
      : ''
    return { status: 200, ok: true, url: href, text: async () => body }
  }

  w.eval(baseCode)
  for (const p of plugins) w.eval(p)
  w.eval(extraCode)
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms))
  await tick(50)
  const dbg = await w.LSB.bus.request('title-forge-planner:debug')
  return { dom, w, tick, calls, dbg }
}

/* ── 1. Parsers (Structured Fixtures, Text Fallbacks, Live Site & Issues) ── */

test('规划解析：结构化夹具 HTML 字符串与 JSDOM Document 双路径完全一致', () => {
  const recipesHtml = legacyFixture('gacha-recipes.html')
  const gachaHtml = legacyFixture('gacha.html')
  const profileHtml = legacyFixture('gacha-profile.html')

  const recipes = P.parseRecipes(recipesHtml)
  const gacha = P.parseGacha(gachaHtml)
  const profile = P.parseInventory(profileHtml)

  assert.deepEqual(plain(recipes.recipes[0].inputs), [
    { key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 2 },
    { key: '旧齿轮@SR', name: '旧齿轮', rarity: 'SR', qty: 3 },
  ])
  assert.equal(recipes.recipes[0].target.key, '夜航灯塔@UR')
  assert.equal(recipes.recipes[0].fee, 100)
  assert.equal(gacha.pools[0].outcomes[0].probability, 0.5)
  assert.deepEqual(plain(profile.inventory), { '蓝色火花@SSR': 1, '旧齿轮@SR': 4 })
  assert.deepEqual(recipes.issues, [])
  assert.deepEqual(gacha.issues, [])
  assert.deepEqual(profile.issues, [])

  // Compare against JSDOM Document path
  const d1 = new JSDOM(recipesHtml); activeDoms.add(d1)
  const d2 = new JSDOM(gachaHtml); activeDoms.add(d2)
  const d3 = new JSDOM(profileHtml); activeDoms.add(d3)
  assert.deepEqual(plain(P.parseRecipes(d1.window.document)), plain(recipes))
  assert.deepEqual(plain(P.parseGacha(d2.window.document)), plain(gacha))
  assert.deepEqual(plain(P.parseInventory(d3.window.document)), plain(profile))
})

test('规划解析：可见文字回退、站点真实结构、稀有度补全及异常页面 issues 处理', () => {
  // Visible text fallback
  const fallbackRec = P.parseRecipes(`<section data-gacha-recipes>
    <article data-gacha-recipe data-recipe-id="fallback">
      <h3>夜航灯塔 UR</h3><p>费用 100</p>
      <div data-gacha-material>蓝色火花 SSR ×2</div>
    </article>
  </section>`)
  const fallbackGacha = P.parseGacha(`<section data-gacha-pool data-pool-label="SSR 池">
    抽取 120
    <div data-gacha-outcome>蓝色火花 SSR 50%</div>
    <div data-gacha-outcome>其它 N 50%</div>
  </section>`)
  assert.equal(fallbackRec.recipes[0].target.key, '夜航灯塔@UR')
  assert.equal(fallbackRec.recipes[0].fee, 100)
  assert.equal(fallbackGacha.pools[0].drawCost, 120)
  assert.equal(fallbackGacha.pools[0].outcomes[0].probability, 0.5)

  // Live site markup
  const liveRec = P.parseRecipes(`<div class="gacha-center-page">
    <section class="gacha-recipe-panel"><div class="gacha-recipe-grid">
      <article class="gacha-recipe-card">
        <div class="gacha-recipe-target">
          <span class="gacha-title-badge gacha-title-ur"><span class="gacha-title-icon">🎲</span><span class="gacha-title-name">非必要不抽奖</span><span class="gacha-title-rarity">UR</span></span>
          <strong>路人甲逆袭</strong>
        </div>
        <div class="gacha-recipe-materials">
          <span class="is-missing">传说之龙 0/1</span><span class="is-missing">路人甲 0/100</span>
        </div>
        <form action="/gacha_recipe_craft"><input name="recipe_id" value="3"></form>
      </article>
    </div></section>
  </div>`)
  const liveGacha = P.parseGacha(`<div class="gacha-center-page">
    <div class="gacha-pool-section"><div class="gacha-pool-grid">
      <div class="gacha-pool-rarity gacha-pool-rarity-ssr"><div class="gacha-pool-rarity-label">SSR</div><div class="gacha-pool-rarity-count">7 种</div><div class="gacha-pool-rarity-rate">1%</div></div>
      <div class="gacha-pool-rarity gacha-pool-rarity-n"><div class="gacha-pool-rarity-label">N</div><div class="gacha-pool-rarity-count">5 种</div><div class="gacha-pool-rarity-rate">53%</div></div>
    </div></div>
    <button class="gacha-pull-btn gacha-pull-10" data-cost="90">十连抽</button>
    <button class="gacha-pull-btn gacha-pull-100" data-cost="800">百连抽</button>
    <div class="gacha-all-titles">
      <div class="gacha-all-item"><span class="gacha-title-badge gacha-title-ssr"><span class="gacha-title-name">传说之龙</span><span class="gacha-title-rarity">SSR</span></span></div>
      <div class="gacha-all-item"><span class="gacha-title-badge gacha-title-n"><span class="gacha-title-name">路人甲</span><span class="gacha-title-rarity">N</span></span></div>
    </div>
  </div>`)
  const liveProfile = P.parseInventory(`<div class="gacha-profile-page"><div class="gacha-profile-titles"><div class="gacha-profile-grid">
    <div class="gacha-profile-item"><span class="gacha-title-name">万人迷</span><span class="gacha-title-rarity">SR</span><span class="gacha-status-tag">× 7</span></div>
    <div class="gacha-profile-item"><span class="gacha-title-name">常客</span><span class="gacha-title-rarity">R</span><span class="gacha-status-tag">× 1</span></div>
  </div></div></div>`)

  assert.equal(liveRec.recipes[0].id, '3')
  assert.equal(liveRec.recipes[0].fee, 0)
  const resolved = P.resolveRecipeRarities(liveRec.recipes, liveGacha.titleCatalog)
  assert.deepEqual(plain(resolved[0].inputs), [
    { key: '传说之龙@SSR', name: '传说之龙', rarity: 'SSR', qty: 1 },
    { key: '路人甲@N', name: '路人甲', rarity: 'N', qty: 100 },
  ])
  assert.equal(liveGacha.pools[0].drawCost, 8)
  assert.equal(liveGacha.pools[0].outcomes.find((x) => x.key === '传说之龙@SSR').probability, 0.01 / 7)
  assert.deepEqual(plain(liveProfile.inventory), { '万人迷@SR': 7, '常客@R': 1 })
  assert.equal(liveProfile.recognized, true)

  // Non-UR & incomplete pages go to issues
  const badRec = P.parseRecipes(`<section data-gacha-recipes>
    <article data-gacha-recipe data-recipe-id="sr" data-target-name="普通" data-target-rarity="SR" data-fee="10"><div data-gacha-material data-name="材料" data-rarity="N" data-qty="1"></div></article>
    <article data-gacha-recipe data-recipe-id="bad" data-target-name="缺费" data-target-rarity="UR"><div data-gacha-material data-name="材料" data-rarity="N" data-qty="1"></div></article>
  </section>`)
  const badGacha = P.parseGacha(`<section data-gacha-pool data-pool-id="bad" data-draw-cost="0"><div data-gacha-outcome data-name="材料" data-rarity="N" data-probability="1"></div></section>`)
  const badInv = P.parseInventory('<html><body><h1>登录</h1></body></html>')
  assert.deepEqual(badRec.recipes, [])
  assert.equal(badRec.issues.length, 1)
  assert.deepEqual(badGacha.pools, [])
  assert.ok(badGacha.issues.length >= 1)
  assert.deepEqual(badInv.inventory, {})
  assert.ok(badInv.issues.length >= 1)
})

/* ── 2. Route Pricing, Sub-Recipe DAG, Cycle Guard & Gacha DP / Approx ───── */

test('路线计算：阶梯挂单消费、缺货明细、下级展开与循环保护', () => {
  const req = [{ key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 4 }]
  const low = P.marketCost(req, [
    { key: '蓝色火花@SSR', price: 10, qty: 1 },
    { key: '蓝色火花@SSR', price: 15, qty: 3 },
    { key: '蓝色火花@SSR', price: 99, qty: 4 },
  ], 100)
  assert.equal(low.status, 'ok')
  assert.equal(low.cost, 155)
  assert.deepEqual(plain(low.steps.filter((s) => s.kind === 'market')), [
    { kind: 'market', key: '蓝色火花@SSR', price: 10, qty: 1, cost: 10 },
    { kind: 'market', key: '蓝色火花@SSR', price: 15, qty: 3, cost: 45 },
  ])
  assert.deepEqual(plain(P.missingInputs(req, { '蓝色火花@SSR': 1 })), [
    { key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 3 },
  ])

  // Insufficient market preserves exact missing quantities
  const insuff = P.marketCost(
    [{ key: '隐藏大佬@SSR', name: '隐藏大佬', rarity: 'SSR', qty: 20 }],
    [{ key: '隐藏大佬@SSR', price: 4588, qty: 10 }],
    0,
  )
  assert.equal(insuff.status, 'unavailable')
  assert.equal(insuff.reason, 'market-insufficient')
  assert.deepEqual(plain(insuff.missing), [{ key: '隐藏大佬@SSR', name: '隐藏大佬', rarity: 'SSR', qty: 10 }])
  assert.equal(P.medianCost([{ key: '缺货@SR', name: '缺货', rarity: 'SR', qty: 2 }], {}, 0).status, 'unavailable')

  // Sub-recipe expansion + cycle guard preserves direct market route
  const root = { id: 'ur-root', target: { key: '终极@UR', name: '终极', rarity: 'UR' }, inputs: [{ key: '中间@SR', name: '中间', rarity: 'SR', qty: 1 }], fee: 100 }
  const child = { id: 'sr-child', target: { key: '中间@SR', name: '中间', rarity: 'SR' }, inputs: [{ key: '基础@N', name: '基础', rarity: 'N', qty: 2 }], fee: 20 }
  const expanded = P.expandRequirements(root, [root, child], {}, new Set())
  assert.deepEqual(plain(expanded.requirements), [{ key: '基础@N', name: '基础', rarity: 'N', qty: 2 }])
  assert.equal(expanded.fee, 120)

  const cycle = { ...child, inputs: [{ key: '中间@SR', name: '中间', rarity: 'SR', qty: 1 }] }
  const res = P.planMarket({
    recipes: [root, cycle],
    market: { listings: [{ key: '中间@SR', price: 30, qty: 1 }], titles: { '中间@SR': { rarity: 'SR', mid: 30 } } },
    inventory: {},
    points: 500,
  })
  assert.equal(res[0].route.status, 'ok')
  assert.equal(res[0].route.cost, 130)
  assert.equal(res[0].route.reason, 'market-low')
})

test('抽取期望与完整方案计算：共享奖池精确 DP、超大规模泊松近似、不完整概率拒绝、可行性与缺口', () => {
  // Exact shared-pool DP
  const exact = P.expectedGachaCost(
    [{ key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 1 }, { key: '旧齿轮@SR', name: '旧齿轮', rarity: 'SR', qty: 1 }],
    [{ id: 'pool-1', label: '测试池', drawCost: 100, outcomes: [
      { key: '蓝色火花@SSR', probability: 0.5 }, { key: '旧齿轮@SR', probability: 0.25 }, { key: '其它@N', probability: 0.25 },
    ] }],
    0,
  )
  assert.equal(exact.status, 'ok')
  assert.equal(exact.expected, true)
  assert.ok(Math.abs(exact.expectedDraws - 14 / 3) < 1e-12)
  assert.ok(Math.abs(exact.cost - 1400 / 3) < 1e-10)

  // Incomplete probability rejected
  const badProb = P.expectedGachaCost(
    [{ key: '蓝色火花@SSR', name: '蓝色火花', rarity: 'SSR', qty: 1 }],
    [{ id: 'bad', drawCost: 100, outcomes: [{ key: '蓝色火花@SSR', probability: 0.2 }] }],
    0,
  )
  assert.equal(badProb.status, 'unavailable')
  assert.equal(badProb.reason, 'probability-incomplete')

  // Large state space (>250k) bounded Poisson approximation + 3 real UR recipes
  const required = [
    ['传说之龙', 'SSR', 20], ['全站偶像', 'SSR', 100], ['富可敌国', 'SSR', 5], ['欧皇', 'SSR', 20],
    ['氪金大佬', 'SSR', 100], ['管理员之友', 'SSR', 20], ['隐藏大佬', 'SSR', 20], ['路人甲', 'N', 1],
  ].map(([name, rarity, qty]) => ({ key: `${name}@${rarity}`, name, rarity, qty }))
  const outcomes = required.map((it) => ({ key: it.key, probability: it.rarity === 'SSR' ? 0.01 / 7 : 0.53 / 5 }))
  outcomes.push(
    ...Array.from({ length: 5 }, (_, i) => ({ key: `其它SR${i}@SR`, probability: 0.16 / 5 })),
    ...Array.from({ length: 6 }, (_, i) => ({ key: `其它R${i}@R`, probability: 0.30 / 6 })),
    ...Array.from({ length: 4 }, (_, i) => ({ key: `其它N${i}@N`, probability: 0.53 / 5 })),
  )
  const approx = P.expectedGachaCost(required, [{ id: 'standard', label: '标准抽取', drawCost: 8, outcomes, probabilityComplete: true }], 0)
  assert.equal(approx.status, 'ok')
  assert.equal(approx.approximate, true)
  assert.ok(approx.expectedDraws > 0)
  assert.ok(Math.abs(approx.expectedCost - approx.expectedDraws * 8) < 1e-9)

  // Feasibility & shortfall summary
  const okPlans = P.calculatePlans(fixtureDataWithPoints(500))
  assert.equal(okPlans.modes.noInventory.summary.state, 'feasible')
  assert.equal(okPlans.modes.noInventory.summary.bestFeasible.target.key, '夜航灯塔@UR')
  assert.equal(okPlans.modes.inventory.summary.state, 'feasible')
  assert.ok(okPlans.modes.inventory.summary.bestFeasible.route.cost < okPlans.modes.noInventory.summary.bestFeasible.route.cost)

  const shortPlans = P.calculatePlans(fixtureDataWithPoints(1))
  assert.equal(shortPlans.modes.noInventory.summary.state, 'insufficient')
  assert.ok(shortPlans.modes.noInventory.summary.nearest.shortfall > 0)
})

/* ── 3. RPCs, Source Isolation & Forge Selector Coexistence ──────────────── */

test('规划 RPC：refresh / calculate 零网络调用、来源隔离与熔炼页选择器完整交互', async () => {
  const { w, calls } = await bootPlanner({ points: 500 })
  assert.equal(await w.LSB.bus.hasHandler('title-forge-planner:refresh'), true)
  assert.equal(await w.LSB.bus.hasHandler('title-forge-planner:calculate'), true)

  const refreshed = await w.LSB.bus.request('title-forge-planner:refresh')
  assert.deepEqual(Object.keys(refreshed.sources).sort(), ['gacha', 'inventory', 'recipes'])
  assert.equal(refreshed.sources.recipes.status, 'ok')
  assert.equal(refreshed.sources.gacha.status, 'ok')
  assert.equal(refreshed.sources.inventory.status, 'ok')
  assert.ok(refreshed.data.recipes.length > 0)
  assert.equal(refreshed.data.inventoryAvailable, true)

  const callsBefore = calls.length
  const calc = await w.LSB.bus.request('title-forge-planner:calculate', fixtureDataWithPoints(500))
  assert.equal(calls.length, callsBefore, 'calculate 不得发起网络请求')
  assert.equal(calc.modes.noInventory.summary.state, 'feasible')

  // Cloudflare challenge on gacha leaves recipes & inventory intact
  const failed = await bootPlanner({ fetchGacha: '<html><body>Cloudflare challenge</body></html>' })
  const res = await failed.w.LSB.bus.request('title-forge-planner:refresh')
  assert.notEqual(res.sources.recipes.status, 'unavailable')
  assert.equal(res.sources.gacha.status, 'unavailable')
  assert.equal(res.data.gachaPools.length, 0)
})

test('熔炼材料选择器：独立挂载、全选排除 SSR/反贼、尊重原生锁、路由进出与 title-forge-select 零重复共存', async () => {
  // With title-forge-select disabled => Extra mounts its own forge selector controls
  const soloPreload = {
    'lsb_base:__core:disabled:title-forge-select': true,
    'lsb_base:__core:disabled:skin': true,
  }
  const solo = await bootPlanner({ url: 'https://linux.sb/gacha_forge_center', html: forgePageHtml(), preload: soloPreload })
  const controls = solo.w.document.querySelector('[data-lsb-extra-forge-controls]')
  assert.ok(controls, '未启用 title-forge-select 时 Extra 应挂载熔炼筛选控件')
  controls.querySelector('[data-lsb-forge-exclude-ssr]').click()
  controls.querySelector('[data-lsb-forge-select-all]').click()
  const boxes = [...solo.w.document.querySelectorAll('[data-gacha-forge-rarity]')]
  assert.equal(boxes.find((b) => b.dataset.gachaForgeRarity === 'SSR').checked, false)
  assert.equal(boxes.find((b) => b.dataset.gachaForgeRarity === 'SR').checked, true)

  // Default exclude R-tier 反贼 + native disabled/aria-disabled locks respected
  const lockedHtml = `<html><body><main class="gacha-forge-page"><form class="gacha-forge-form">
    <div class="gacha-forge-select" data-name="反贼" data-rarity="R"><label><input type="checkbox" data-gacha-forge-rarity="R" value="rogue-r">反贼 R</label></div>
    <div class="gacha-forge-select" data-name="普通" data-rarity="R"><label><input type="checkbox" data-gacha-forge-rarity="R" value="normal-r">普通 R</label></div>
    <input type="checkbox" data-gacha-forge-rarity="SR" data-name="锁死" disabled checked>
    <input type="checkbox" data-gacha-forge-rarity="SR" data-name="禁用" aria-disabled="true">
  </form></main></body></html>`
  const locked = await bootPlanner({ url: 'https://linux.sb/gacha_forge_center', html: lockedHtml, preload: soloPreload })
  assert.equal(locked.w.document.querySelector('[data-lsb-forge-exclude-rogue-r]').checked, true)
  locked.w.document.querySelector('[data-lsb-forge-select-all]').click()
  assert.equal(locked.w.document.querySelector('input[value="rogue-r"]').checked, false)
  assert.equal(locked.w.document.querySelector('input[value="normal-r"]').checked, true)
  assert.equal(locked.w.document.querySelector('input[data-name="锁死"]').checked, true)
  assert.equal(locked.w.document.querySelector('input[data-name="锁死"]').disabled, true)
  assert.equal(locked.w.document.querySelector('input[data-name="禁用"]').checked, false)

  // Leaving forge route removes controls, returning remounts, disabling removes completely
  solo.w.history.pushState({}, '', '/')
  solo.w.dispatchEvent(new solo.w.PopStateEvent('popstate'))
  await solo.tick(30)
  assert.equal(solo.w.document.querySelector('[data-lsb-forge-controls]'), null)
  solo.w.history.pushState({}, '', '/gacha_forge_center')
  solo.w.dispatchEvent(new solo.w.PopStateEvent('popstate'))
  await solo.tick(30)
  assert.ok(solo.w.document.querySelector('[data-lsb-extra-forge-controls]'))
  solo.w.LSB.disable(EXTRA_PLUGIN_ID)
  assert.equal(solo.w.document.querySelector('[data-lsb-forge-controls]'), null)

  // Coexistence with built-in / standalone title-forge-select => ZERO duplicate controls!
  const coex = await bootPlanner({
    url: 'https://linux.sb/gacha_forge_center',
    html: forgePageHtml(),
    plugins: [forgeSelectCode],
  })
  assert.equal(coex.w.document.querySelectorAll('[data-lsb-forge-controls]').length, 1, '共存时绝不重复挂载筛选栏')
  assert.equal(coex.w.document.querySelectorAll('[data-lsb-extra-forge-controls]').length, 0, 'title-forge-select 活跃时 Extra 主动让位')
})

/* ── 4. Deterministic Property Tests (Optimality, Monotonicity & Delta) ──── */

test('属性测试：UR 规划最优性不变量 (optimal <= direct & expanded)、步骤账目守恒、单调性与增量等价', () => {
  const RARITIES = ['N', 'R', 'SR', 'SSR']

  forAll(20261203, 60, (rng) => {
    const baseCount = rng.int(4, 10)
    const subCount = rng.int(1, 3)
    const base = Array.from({ length: baseCount }, (_, i) => {
      const r = RARITIES[i % 4]
      return { key: `B${i}@${r}`, name: `B${i}`, rarity: r }
    })
    const subs = []
    for (let i = 0; i < subCount; i++) {
      const a = base[rng.int(0, baseCount - 1)]
      let b = base[rng.int(0, baseCount - 1)]
      if (b.key === a.key) b = base[(base.indexOf(a) + 1) % baseCount]
      subs.push({
        id: `sub-${i}`,
        target: { key: `M${i}@SR`, name: `M${i}`, rarity: 'SR' },
        inputs: [{ ...a, qty: rng.int(1, 2) }, { ...b, qty: rng.int(1, 2) }],
        fee: rng.int(0, 30),
      })
    }
    const urInputs = []
    const used = new Set()
    const nIn = rng.int(2, 4)
    for (let i = 0; i < nIn; i++) {
      const pool = rng.bool(0.55) ? subs.map((s) => s.target) : base
      const picked = rng.pick(pool)
      if (used.has(picked.key)) continue
      used.add(picked.key)
      urInputs.push({ ...picked, qty: rng.int(1, 2) })
    }
    if (!urInputs.length) urInputs.push({ ...subs[0].target, qty: 1 })
    const ur = { id: 'ur-0', target: { key: '目标@UR', name: '目标', rarity: 'UR' }, inputs: urInputs, fee: rng.int(0, 100) }
    const recipes = [...subs, ur]

    const allTitles = [...base, ...subs.map((s) => s.target)]
    const listings = []
    const titles = {}
    for (const t of allTitles) {
      const tiers = rng.int(1, 3)
      const prices = []
      for (let k = 0; k < tiers; k++) {
        const price = rng.int(5, 250)
        const qty = rng.int(1, 6)
        listings.push({ key: t.key, price, qty })
        prices.push(price)
      }
      prices.sort((a, b) => a - b)
      titles[t.key] = { rarity: t.rarity, lo: prices[0], hi: prices[prices.length - 1], mid: prices[Math.floor(prices.length / 2)], n: tiers * 3 }
    }
    const inventory = {}
    for (const t of allTitles) if (rng.bool(0.35)) inventory[t.key] = rng.int(1, 3)
    const points = rng.int(0, 1500)
    const deltaKey = rng.pick(allTitles).key
    const deltaPrice = rng.int(5, 250)
    return { recipes, market: { fetchedAt: 1_700_000_000_000, listings, titles }, inventory, points, deltaKey, deltaPrice }
  }, ({ recipes, market, inventory, points, deltaKey, deltaPrice }) => {
    const interner = createTitleInterner(32)
    const graph = P.compileRecipeGraph(recipes, interner)
    const book = P.compileOrderBook(market, interner)
    const invVec = P.compileInventoryVector(inventory, interner)
    const urIdx = graph.urIndices[0]
    const ur = graph.recipes[urIdx]

    for (const useInv of [false, true]) {
      const invObj = useInv ? inventory : {}
      const directReqs = P.missingInputs(ur.inputs, invObj)
      const exp = P.expandRequirements(ur, recipes, invObj, new Set())
      const directLow = P.marketCost(directReqs, market.listings, ur.fee)
      const expLow = exp.issue ? null : P.marketCost(exp.requirements, market.listings, exp.fee)
      const optLow = P.solveOptimalDag(graph, book, urIdx, { inventoryVec: useInv ? invVec : null, mode: 'low' })

      // 1. Optimality invariant: optimal cost <= direct cost AND <= expanded cost
      if (directLow.status === 'ok') {
        assert.equal(optLow.status, 'ok')
        assert.ok(optLow.cost <= directLow.cost + 1e-9, `optimal ${optLow.cost} > direct ${directLow.cost}`)
      }
      if (expLow && expLow.status === 'ok') {
        assert.equal(optLow.status, 'ok')
        assert.ok(optLow.cost <= expLow.cost + 1e-9, `optimal ${optLow.cost} > expanded ${expLow.cost}`)
      }

      // 2. Accounting & budget conservation on returned steps
      if (optLow.status === 'ok') {
        let sum = 0
        const usedInv = new Map()
        for (const st of optLow.steps) {
          if (st.kind === 'fee') sum += st.cost
          else if (st.kind === 'market') sum += st.cost
          else if (st.kind === 'inventory') usedInv.set(st.key, (usedInv.get(st.key) || 0) + st.qty)
        }
        assert.ok(Math.abs(sum - optLow.cost) < 1e-6, `step sum ${sum} != cost ${optLow.cost}`)
        for (const [k, q] of usedInv) {
          assert.ok(q <= (invObj[k] || 0) + 1e-9, `inventory overused on ${k}: ${q} > ${invObj[k] || 0}`)
        }
      }
    }

    // 3. Monotonicity: adding inventory NEVER increases optimal cost
    const solver = P.createPlannerSolver({ interner: createTitleInterner(32) })
    solver.setRecipes(recipes)
    solver.setMarket(market)
    solver.setInventory(inventory)
    solver.setPoints(points)
    const before = solver.solve()
    const boostedInv = { ...inventory, [deltaKey]: (inventory[deltaKey] || 0) + 2 }
    const afterInv = solver.updateInventoryCount(deltaKey, boostedInv[deltaKey])
    const coldAfterInv = P.calculatePlans({ recipes, market, inventory: boostedInv, points })

    // Incremental inventory update matches cold calculatePlans identically
    assert.equal(afterInv.modes.inventory.targets[0].routes.marketLow.cost, coldAfterInv.modes.inventory.targets[0].routes.marketLow.cost)
    assert.equal(afterInv.modes.inventory.targets[0].routes.marketMedian.cost, coldAfterInv.modes.inventory.targets[0].routes.marketMedian.cost)
    const cBefore = before.modes.inventory.targets[0].routes.marketLow.cost
    const cAfter = afterInv.modes.inventory.targets[0].routes.marketLow.cost
    if (cBefore != null && cAfter != null) {
      assert.ok(cAfter <= cBefore + 1e-9, `adding inventory increased cost ${cBefore} -> ${cAfter}`)
    }

    // 4. Incremental price delta matches cold calculatePlans identically
    const newListings = market.listings.filter((l) => l.key !== deltaKey)
    newListings.push({ key: deltaKey, price: deltaPrice, qty: 10 })
    const newTitles = { ...market.titles, [deltaKey]: { ...market.titles[deltaKey], lo: deltaPrice, hi: deltaPrice, mid: deltaPrice, n: 10 } }
    const incPrice = solver.updateTitlePrice(deltaKey, { listings: [{ key: deltaKey, price: deltaPrice, qty: 10 }], mid: deltaPrice })
    const coldPrice = P.calculatePlans({ recipes, market: { ...market, listings: newListings, titles: newTitles }, inventory: boostedInv, points })
    for (const mode of ['noInventory', 'inventory']) {
      assert.equal(incPrice.modes[mode].targets[0].routes.marketLow.cost, coldPrice.modes[mode].targets[0].routes.marketLow.cost)
      assert.equal(incPrice.modes[mode].targets[0].routes.marketMedian.cost, coldPrice.modes[mode].targets[0].routes.marketMedian.cost)
    }
  })
})

test('属性测试：多奖池精确 Gacha DP 满足贝尔曼最优方程且不弱于任意单池', () => {
  forAll(20261204, 40, (rng) => {
    const p1 = 0.1 + rng.next() * 0.4
    const p2 = 0.1 + rng.next() * (0.8 - p1)
    const q1 = 0.1 + rng.next() * 0.4
    const q2 = 0.1 + rng.next() * (0.8 - q1)
    return {
      req: [
        { key: 'A@SSR', name: 'A', rarity: 'SSR', qty: rng.int(1, 3) },
        { key: 'B@SR', name: 'B', rarity: 'SR', qty: rng.int(1, 3) },
      ],
      pools: [
        { id: 'p1', label: 'P1', drawCost: rng.int(10, 100), outcomes: [
          { key: 'A@SSR', probability: p1 }, { key: 'B@SR', probability: p2 }, { key: 'X@N', probability: 1 - p1 - p2 },
        ] },
        { id: 'p2', label: 'P2', drawCost: rng.int(10, 100), outcomes: [
          { key: 'A@SSR', probability: q1 }, { key: 'B@SR', probability: q2 }, { key: 'X@N', probability: 1 - q1 - q2 },
        ] },
      ],
      fee: rng.int(0, 50),
    }
  }, ({ req, pools, fee }) => {
    const multi = P.expectedGachaCost(req, pools, fee)
    const s1 = P.expectedGachaCost(req, [pools[0]], fee)
    const s2 = P.expectedGachaCost(req, [pools[1]], fee)
    assert.equal(multi.status, 'ok')
    assert.ok(multi.cost <= s1.cost + 1e-9, `multi-pool ${multi.cost} > pool1 ${s1.cost}`)
    assert.ok(multi.cost <= s2.cost + 1e-9, `multi-pool ${multi.cost} > pool2 ${s2.cost}`)
    assert.ok(multi.expectedDraws >= req[0].qty + req[1].qty - 1e-9)
  })
})

test('P3 forge selector config off/on can reattach once with retained preferences and releases CSS off-route',async()=>{
 const preload={'lsb_base:__core:disabled:title-forge-select':true,'lsb_base:__core:disabled:skin':true}
 const {w,tick}=await bootPlanner({url:'https://linux.sb/gacha_forge_center',html:forgePageHtml(),preload})
 const doc=w.document,key='lsb_base:'+EXTRA_PLUGIN_ID+':__config'
 const set=async enabled=>{const v=JSON.parse(w.localStorage.getItem(key)||'{}');v.enableForgeSelect=enabled;w.localStorage.setItem(key,JSON.stringify(v));w.LSB.bus.emit('config:changed:'+EXTRA_PLUGIN_ID,v,{source:'core'});await tick(35)}
 assert.ok(doc.querySelector('[data-lsb-extra-forge-controls]'));assert.ok(doc.getElementById('lsb-extra-forge-select-style'))
 doc.querySelector('[data-lsb-forge-exclude-ssr]').click()
 await set(false);assert.equal(doc.querySelector('[data-lsb-extra-forge-controls]'),null);assert.equal(doc.getElementById('lsb-extra-forge-select-style'),null)
 await set(true);await set(true);assert.equal(doc.querySelectorAll('[data-lsb-extra-forge-controls]').length,1)
 assert.equal(doc.querySelector('[data-lsb-forge-exclude-ssr]').checked,true)
 w.history.pushState({},'','/');w.dispatchEvent(new w.PopStateEvent('popstate'));await tick(50)
 assert.equal(doc.querySelector('[data-lsb-extra-forge-controls]'),null);assert.equal(doc.getElementById('lsb-extra-forge-select-style'),null)
 w.history.pushState({},'','/gacha_forge_center');w.dispatchEvent(new w.PopStateEvent('popstate'));await tick(50)
 assert.equal(doc.querySelectorAll('[data-lsb-extra-forge-controls]').length,1)
 w.LSB.disable(EXTRA_PLUGIN_ID);assert.equal(doc.querySelector('[data-lsb-extra-forge-controls]'),null);assert.equal(doc.getElementById('lsb-extra-forge-select-style'),null)
})
