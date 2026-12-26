import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const baseCode = readFileSync(new URL('../dist/linuxsb-base.user.js', import.meta.url), 'utf8')
const PLUG = (name) => readFileSync(new URL(`../plugins/${name}`, import.meta.url), 'utf8')

function makeDom(html, url, preload = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' })
  const w = dom.window
  w.unsafeWindow = w
  w.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0)
  w.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10))
  w.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
  for (const [k, v] of Object.entries(preload)) w.localStorage.setItem(k, JSON.stringify(v))
  return { w, tick: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }
}

async function loadBase(w, ...plugins) {
  w.eval(baseCode)
  for (const code of plugins) w.eval(code)
  await new Promise((resolve) => setTimeout(resolve, 40))
}

function plain(value) {
  return JSON.parse(JSON.stringify(value))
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

async function bootForge({ preload = {}, html = forgePageHtml() } = {}) {
  const { w, tick } = makeDom(html, 'https://linux.sb/gacha_forge_center', preload)
  await loadBase(w, PLUG('title-forge-select.user.js'))
  const dbg = await w.LSB.bus.request('title-forge-select:debug')
  return { w, tick, dbg }
}

test('称号熔炼页：独立运行不依赖行情或规划，一键全选排除 SSR 并保存状态', async () => {
  const { w, dbg } = await bootForge()
  const controls = w.document.querySelector('[data-lsb-forge-controls]')
  assert.ok(controls)
  const exclude = controls.querySelector('[data-lsb-forge-exclude-ssr]')
  const selectAll = controls.querySelector('[data-lsb-forge-select-all]')
  assert.ok(exclude)
  assert.ok(selectAll)
  const forgeStyle = w.document.querySelector('#lsb-title-forge-select-style')
  assert.ok(forgeStyle)
  assert.match(forgeStyle.textContent, /background:var\(--panel,var\(--bg,#fafafa\)\)/)
  assert.doesNotMatch(forgeStyle.textContent, /var\(--card,#fff\)/)

  exclude.click()
  selectAll.click()

  const boxes = [...w.document.querySelectorAll('[data-gacha-forge-rarity]')]
  assert.equal(boxes.find((box) => box.dataset.gachaForgeRarity === 'SSR').checked, false)
  assert.equal(boxes.find((box) => box.dataset.gachaForgeRarity === 'SR').checked, true)

  const saved = JSON.parse(w.localStorage.getItem('lsb_base:title-forge-select:forge-preferences'))
  assert.equal(saved.excludeSsr, true)
  assert.equal(saved.selection['传说之龙@SSR'], false)
  assert.equal(saved.selection['万人迷@SR'], true)
  assert.ok(saved.excludedTitles.includes('传说之龙@SSR'))
  assert.equal(typeof dbg.normalizeForgePreferences, 'function')
})

test('称号熔炼页：全选默认排除 R 级反贼', async () => {
  const { w } = await bootForge({
    html: `<html><body><main class="gacha-forge-page">
      <form class="gacha-forge-form">
        <div class="gacha-forge-select" data-gacha-forge-title-id="rogue-r" data-name="反贼" data-rarity="R">
          <label><input type="checkbox" data-gacha-forge-rarity="R" value="rogue-r">反贼 R</label>
        </div>
        <div class="gacha-forge-select" data-gacha-forge-title-id="normal-r" data-name="普通称号" data-rarity="R">
          <label><input type="checkbox" data-gacha-forge-rarity="R" value="normal-r">普通称号 R</label>
        </div>
      </form>
    </main></body></html>`,
  })
  const controls = w.document.querySelector('[data-lsb-forge-controls]')
  const excludeRogue = controls?.querySelector('[data-lsb-forge-exclude-rogue-r]')
  assert.ok(excludeRogue)
  assert.equal(excludeRogue.checked, true)

  controls.querySelector('[data-lsb-forge-select-all]').click()

  const boxes = [...w.document.querySelectorAll('[data-gacha-forge-rarity]')]
  assert.equal(boxes.find((box) => box.value === 'rogue-r').checked, false)
  assert.equal(boxes.find((box) => box.value === 'normal-r').checked, true)
  const saved = JSON.parse(w.localStorage.getItem('lsb_base:title-forge-select:forge-preferences'))
  assert.equal(saved.excludeRogueR, true)
})

test('称号熔炼页：刷新后恢复勾选状态与排除 SSR 状态', async () => {
  const preferences = {
    version: 1,
    selection: { '传说之龙@SSR': true, '万人迷@SR': true },
    excludeSsr: true,
    excludedTitles: ['传说之龙@SSR'],
  }
  const { w } = await bootForge({
    preload: { 'lsb_base:title-forge-select:forge-preferences': preferences },
  })
  const boxes = [...w.document.querySelectorAll('[data-gacha-forge-rarity]')]
  assert.equal(boxes.find((box) => box.dataset.gachaForgeRarity === 'SSR').checked, false)
  assert.equal(boxes.find((box) => box.dataset.gachaForgeRarity === 'SR').checked, true)
  assert.equal(w.document.querySelector('[data-lsb-forge-exclude-ssr]').checked, true)
})

test('称号熔炼页：恢复和全选都跳过站点锁定材料，不改写勾选、计数或缓存', async () => {
  const storageKey = 'lsb_base:title-forge-select:forge-preferences'
  const { w } = await bootForge({
    html: `<form class="gacha-forge-form">
      <input type="checkbox" data-gacha-forge-rarity="SR" data-name="原生" disabled>
      <input type="checkbox" data-gacha-forge-rarity="SR" data-name="已选锁定" disabled checked>
      <fieldset disabled><input type="checkbox" data-gacha-forge-rarity="SR" data-name="组合"></fieldset>
      <input type="checkbox" data-gacha-forge-rarity="SR" data-name="标记" aria-disabled="true">
      <label aria-disabled="true"><input type="checkbox" data-gacha-forge-rarity="SR" data-name="继承"></label>
      <input type="checkbox" data-gacha-forge-rarity="SR" data-name="可用" aria-disabled="false">
    </form>`,
    preload: { [storageKey]: { selection: {
      '原生@SR': true, '已选锁定@SR': false, '组合@SR': true, '标记@SR': true, '继承@SR': true, '其他页面@N': true,
    } } },
  })
  const boxes = [...w.document.querySelectorAll('[data-gacha-forge-rarity]')]
  const summary = w.document.querySelector('[data-lsb-forge-selection-count]')
  const selection = () => JSON.parse(w.localStorage.getItem(storageKey)).selection
  const assertNativeState = () => {
    assert.deepEqual(boxes.slice(0, 5).map((box) => box.checked), [false, true, false, false, false])
    assert.equal(boxes[0].disabled, true)
    assert.equal(boxes[1].disabled, true)
    assert.equal(boxes[2].matches(':disabled'), true)
    assert.equal(boxes[3].getAttribute('aria-disabled'), 'true')
    assert.equal(boxes[4].parentElement.getAttribute('aria-disabled'), 'true')
    assert.equal(boxes[5].getAttribute('aria-disabled'), 'false')
  }
  assertNativeState()
  assert.equal(summary.textContent, '已选 0 项')
  assert.deepEqual(selection(), { '可用@SR': false, '其他页面@N': true })

  w.document.querySelector('[data-lsb-forge-select-all]').click()
  assertNativeState()
  assert.equal(boxes[5].checked, true)
  assert.equal(summary.textContent, '已选 1 项')
  assert.deepEqual(selection(), { '可用@SR': true, '其他页面@N': true })
})

test('称号熔炼页：取消排除 SSR 不会解除筛选期间新增的站点锁', async () => {
  const { w } = await bootForge()
  const ssr = w.document.querySelector('[data-gacha-forge-rarity="SSR"]')
  const filter = w.document.querySelector('[data-lsb-forge-exclude-ssr]')
  const selectAll = w.document.querySelector('[data-lsb-forge-select-all]')
  filter.click()
  ssr.closest('label').click()
  assert.equal(ssr.checked, false)

  ssr.disabled = true
  filter.click()
  selectAll.click()
  assert.equal(ssr.disabled, true)
  assert.equal(ssr.checked, false)
  assert.equal(w.document.querySelector('[data-gacha-forge-rarity="SR"]').checked, true)

  ssr.disabled = false
  selectAll.click()
  assert.equal(ssr.checked, true)
  filter.click()
  assert.equal(ssr.checked, false)
  filter.click()
  ssr.closest('label').click()
  assert.equal(ssr.checked, true)
})

test('称号熔炼页：筛选说明与站点的读屏说明并存，取消筛选和卸载只清理插件自己的说明', async () => {
  const { w } = await bootForge({ html: `<form>
    <span id="site-hint">站点说明</span><span id="later-hint">库存说明</span>
    <label><input id="eligible" type="checkbox" data-gacha-forge-rarity="SSR" aria-describedby="site-hint">可用 SSR</label>
    <label><input id="plain" type="checkbox" data-gacha-forge-rarity="SSR">普通 SSR</label>
    <label><input id="locked" type="checkbox" data-gacha-forge-rarity="SSR" aria-describedby="site-hint" disabled checked>锁定 SSR</label>
  </form>` })
  const eligible = w.document.querySelector('#eligible')
  const plainBox = w.document.querySelector('#plain')
  const locked = w.document.querySelector('#locked')
  const filter = w.document.querySelector('[data-lsb-forge-exclude-ssr]')
  filter.click()
  const descriptions = eligible.getAttribute('aria-describedby').split(/\s+/)
  assert.equal(descriptions.length, 2)
  assert.equal(descriptions[0], 'site-hint')
  assert.match(w.document.getElementById(descriptions[1]).textContent, /排除/)
  assert.equal(plainBox.getAttribute('aria-describedby'), descriptions[1])
  assert.equal(locked.getAttribute('aria-describedby'), 'site-hint')
  assert.equal(locked.checked, true)
  assert.equal(locked.disabled, true)

  eligible.setAttribute('aria-describedby', `${descriptions.join(' ')} later-hint`)
  eligible.closest('label').click()
  assert.equal(eligible.checked, false)
  filter.click()
  assert.equal(eligible.getAttribute('aria-describedby'), 'site-hint later-hint')
  assert.equal(plainBox.hasAttribute('aria-describedby'), false)

  filter.click()
  w.LSB.disable('title-forge-select')
  assert.equal(eligible.getAttribute('aria-describedby'), 'site-hint later-hint')
  assert.equal(plainBox.hasAttribute('aria-describedby'), false)
  assert.equal(w.document.getElementById(descriptions[1]), null)
  assert.equal(w.document.querySelector('#lsb-title-forge-select-style'), null)
  eligible.click()
  assert.equal(eligible.checked, true)
})

test('称号熔炼页：缺少标题 data 属性时仍按可见文字识别稀有度', async () => {
  const { w, dbg } = await bootForge({
    html: `<html><body><main class="gacha-forge-page">
      <form><div class="gacha-forge-select">
        <label><input type="checkbox" data-gacha-forge-rarity="ssr" value="title-1">传说之龙 SSR</label>
        <input data-gacha-forge-material-input value="1">
      </div></form>
    </main></body></html>`,
  })
  assert.equal(typeof dbg.forgeMaterialMeta, 'function')
  const inputs = dbg.findForgeMaterialInputs(w.document)
  assert.equal(inputs.length, 1)
  assert.deepEqual(plain(dbg.forgeMaterialMeta(inputs[0])), {
    key: '传说之龙@SSR',
    name: '传说之龙',
    rarity: 'SSR',
    id: '',
  })
})

test('称号熔炼页：离开熔炼路由时移除增强控件，返回后重新挂载', async () => {
  const { w, tick } = await bootForge()
  assert.ok(w.document.querySelector('[data-lsb-forge-controls]'))

  w.history.pushState({}, '', '/')
  w.dispatchEvent(new w.PopStateEvent('popstate'))
  await tick(20)
  assert.equal(w.document.querySelector('[data-lsb-forge-controls]'), null)

  w.history.pushState({}, '', '/gacha_forge_center')
  w.dispatchEvent(new w.PopStateEvent('popstate'))
  await tick(20)
  assert.ok(w.document.querySelector('[data-lsb-forge-controls]'))
})
