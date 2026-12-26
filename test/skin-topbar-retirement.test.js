import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { createSkinTopbarController } from '../plugins/skin/topbar-controller.js'

const cacheKey = 'lsb_base:skin:topExtras'
const configKey = 'lsb_base:skin:__config'
const baseCode = readFileSync(new URL('../dist-dev/linuxsb-base.user.js', import.meta.url), 'utf8')
const skinCode = readFileSync(new URL('../plugins/skin.user.js', import.meta.url), 'utf8')
const homeHtml = readFileSync(new URL('./fixtures/home.html', import.meta.url), 'utf8')
const retiredRows = [
  { href: '/ai-console', label: 'AI \u64cd\u4f5c\u53f0', target: '_blank', rel: 'noopener', custom: { owner: 'old-console', order: 7 } },
  { href: '/old-copilot', label: '\u2728 AI \u526f\u9a7e', legacyId: 'copilot', enabled: false },
  { href: '/#ai-workbench', label: 'Archived tool', metadata: ['keep', 19] },
]
const neutralRows = [
  { href: '/class-console', label: 'External tool', metadata: { owner: 'cached-console', order: 4 }, target: '_blank' },
  { href: 'https://linux.sb/class-copilot', label: ' External   helper\n ', legacyId: 'neutral-copilot', enabled: false },
  { href: '#', label: 'External neutral tool', custom: ['keep', 23], rel: 'noopener' },
]
const identityControls = [
  { href: '#', label: 'Ordinary hash link' },
  { href: '/other-tool', label: 'External tool' },
  { href: '/class-console', label: 'Externaltool' },
]
const splitRow = { href: '/split-label', label: 'External tool', metadata: { owner: 'retired-cache', keep: [7, 'original'] }, target: '_blank' }

function appendLink(w, parent, { href, label, className = 'plugin-top-menu-link' }) {
  const link = w.document.createElement('a')
  link.setAttribute('href', href)
  link.textContent = label
  link.className = className
  parent.append(link)
  return link
}

function appendMarkupLink(w, parent, { href, html, className = 'plugin-top-menu-link', ariaLabel }) {
  const link = appendLink(w, parent, { href, label: '', className })
  link.innerHTML = html
  if (ariaLabel) link.setAttribute('aria-label', ariaLabel)
  return link
}

function assertNoSplitTwin(host) {
  assert.equal([...host.querySelectorAll('a[href]')].some((link) => link.href === 'https://linux.sb/split-label' && link.textContent.replace(/\s+/g, ' ').trim() === 'External tool'), false, 'split-label retired identity must not replay')
}

function assertNoNeutralTwins(host) {
  for (const link of host.querySelectorAll('a[href]')) {
    const label = link.textContent.replace(/\s+/g, ' ').trim()
    assert.equal([
      ['https://linux.sb/class-console', 'External tool'],
      ['https://linux.sb/class-copilot', 'External helper'],
      ['https://linux.sb/topic/1#', 'External neutral tool'],
      ['https://linux.sb/#', 'External neutral tool'],
    ].some(([href, name]) => link.href === href && label === name), false, `retired identity must not replay: ${link.href} / ${label}`)
  }
}

function configureLinks(w, links) {
  const config = w.document.querySelector('.forum-enhancements-config') || w.document.createElement('div')
  config.className = 'forum-enhancements-config'
  const existing = JSON.parse(config.getAttribute('data-config') || '{}')
  config.setAttribute('data-config', JSON.stringify({ ...existing, topCustomLinks: links }))
  if (!config.isConnected) w.document.body.append(config)
}

function makeController(t, rows = []) {
  const dom = new JSDOM('<body><div class="top"><nav></nav></div><div data-lsb-shell-extras></div><div id="status"><div data-canvas-status-links></div><div data-canvas-pinned-links></div></div></body>', { url: 'https://linux.sb/topic/1' })
  const w = dom.window
  t.after(() => w.close())
  w.localStorage.setItem(cacheKey, JSON.stringify(rows))
  const writes = []
  const store = {
    get: (key) => JSON.parse(w.localStorage.getItem(`lsb_base:skin:${key}`) || 'null'),
    set: (key, value) => { writes.push(structuredClone(value)); w.localStorage.setItem(`lsb_base:skin:${key}`, JSON.stringify(value)) },
  }
  const controller = createSkinTopbarController({ window: w, document: w.document, store, isEnabled: () => true, getWidthClass: () => 'wide', getTopStatus: () => w.document.getElementById('status') })
  return { w, controller, writes, native: w.document.querySelector('.top nav'), legacy: w.document.querySelector('[data-lsb-shell-extras]'), canvas: w.document.getElementById('status') }
}

test('unchanged topbar snapshots do not rewrite storage', (t) => {
  const f = makeController(t)
  const link = appendLink(f.w, f.native, { href: '/tool', label: 'Tool' })
  f.controller.adoptTopExtras(f.legacy)
  const count = f.writes.length
  f.controller.adoptTopExtras(f.legacy)
  assert.equal(f.writes.length, count)
  link.textContent = 'Updated tool'
  f.controller.adoptTopExtras(f.legacy)
  assert.equal(f.writes.length, count + 1)
})

for (const mode of ['legacy', 'ios27']) {
  test(`${mode} refreshes bounded cached collection links without duplicate node destinations or native mutation`, t => {
    const cached = [
      { href: '/topic_collections?tab=everyone&p=2', label: '淘帖中心', metadata: { keep: true }, target: '_blank' },
      { href: '/topic_collections', label: '我的淘帖', custom: [1, 2] },
      { href: '/topic_collection/1', label: '淘帖', rel: 'noopener' },
      { href: 'https://other.example/topic_collections?tab=everyone', label: 'External collection', metadata: { external: true } },
      { href: '/topic_collections?custom=1', label: 'Custom collection' },
      { href: '/custom', label: 'Custom tool' },
    ]
    const { w, controller, native, legacy, canvas } = makeController(t, cached)
    const modern = appendLink(w, native, { href: '/nodes?tab=popular&p=2', label: '热门节点' })
    const marker = w.document.createElement('span')
    native.append(marker)
    const host = mode === 'legacy' ? legacy : canvas
    const render = () => mode === 'legacy' ? controller.adoptTopExtras(legacy) : controller.renderCanvasTopLinks()
    const restore = () => mode === 'legacy' ? controller.restoreTopExtras() : controller.restoreCanvasTopLinks()
    for (let i = 0; i < 3; i++) {
      render()
      const links = [...host.querySelectorAll('a')]
      assert.equal(links.filter(a => a.href === 'https://linux.sb/nodes?tab=popular&p=2').length, 1)
      assert.equal(links.some(a => a.href === 'https://linux.sb/topic_collections?tab=everyone&p=2'), false)
      assert.equal(links.some(a => a.getAttribute('href') === '/nodes'), false, 'personal extras keep their existing suppression policy')
      assert.equal(links.find(a => a.getAttribute('href') === '/node/1')?.textContent, '节点')
      assert.ok(links.some(a => a.href === 'https://other.example/topic_collections?tab=everyone'))
      assert.ok(links.some(a => a.getAttribute('href') === '/topic_collections?custom=1' && a.textContent === 'Custom collection'))
      assert.ok(links.some(a => a.getAttribute('href') === '/custom' && a.textContent === 'Custom tool'))
      const saved = JSON.parse(w.localStorage.getItem(cacheKey))
      assert.deepEqual(saved.find(item => item.href === '/nodes?tab=popular&p=2'), { ...cached[0], href: '/nodes?tab=popular&p=2', label: '热门节点' })
      assert.deepEqual(saved.find(item => item.href === '/nodes'), { ...cached[1], href: '/nodes', label: '我的节点' })
      assert.deepEqual(saved.find(item => item.href === '/node/1'), { ...cached[2], href: '/node/1', label: '节点' })
      assert.equal(saved.find(item => item.href === cached[3].href)?.label, cached[3].label)
      restore()
      assert.equal(modern.parentNode, native)
      assert.equal(modern.nextSibling, marker)
      assert.equal(modern.textContent, '热门节点')
    }
    assert.deepEqual(cached[1], { href: '/topic_collections', label: '我的淘帖', custom: [1, 2] }, 'caller-owned cache values are not mutated')
  })
}

const retiredLive = [
  { href: '/class-console', label: 'External tool', className: 'plugin-top-menu-link lsb-ai-console-top' },
  { href: '/class-copilot', label: 'External helper', className: 'forum-enhancements-custom-top-link lsb-ai-copilot-top' },
  { href: '/label-console', label: 'AI \u64cd\u4f5c\u53f0' },
  { href: '/label-copilot', label: 'AI \u526f\u9a7e' },
  { href: '/decorated-console', label: '\u2728 AI \u64cd\u4f5c\u53f0' },
  { href: '/decorated-copilot', label: '\u2728\ufe0f AI \u526f\u9a7e' },
  { href: '/topic-copilot', label: 'AI \u5e16\u5b50\u526f\u9a7e' },
  { href: '/label-workbench', label: 'AI \u5de5\u4f5c\u53f0' },
  { href: '/ai-console?from=cache', label: 'Console route' },
  { href: 'https://linux.sb/ai-copilot/', label: 'Copilot route' },
  { href: '/ai-workbench', label: 'Workbench route' },
  { href: '#ai-console', label: 'Console hash' },
  { href: '/#ai-copilot', label: 'Copilot hash' },
  { href: '/#/ai-workbench?from=old', label: 'Workbench hash route' },
]
const ordinaryLive = [
  { href: '/summary', label: 'AI \u603b\u7ed3' },
  { href: '/custom', label: 'Custom plugin' },
  { href: '/ai-console-guide', label: 'AI \u64cd\u4f5c\u53f0\u6307\u5357' },
  { href: '/points-title-workbench', label: '\u79ef\u5206-\u79f0\u53f7\u5de5\u4f5c\u53f0' },
  { href: 'https://example.com/ai-console', label: 'External documentation' },
  { href: 'https://example.com/#ai-copilot', label: 'External hash' },
  { href: '/#ai-console-guide', label: 'Console guide hash' },
]

for (const mode of ['legacy', 'ios27']) {
  test(`${mode} topbar rejects only retired live classes, labels and same-origin routes`, (t) => {
    const { w, controller, native, legacy, canvas } = makeController(t)
    const retired = retiredLive.map((item) => appendLink(w, native, item))
    const ordinary = ordinaryLive.map((item) => appendLink(w, native, item))
    const host = mode === 'legacy' ? legacy : canvas
    if (mode === 'legacy') controller.adoptTopExtras(host)
    else controller.renderCanvasTopLinks()
    assert.deepEqual([...host.querySelectorAll('a')].map((link) => link.textContent), ordinaryLive.map((item) => item.label))
    for (const link of retired) assert.equal(link.parentNode, native, `external node stays native: ${link.getAttribute('href')}`)
    if (mode === 'legacy') controller.restoreTopExtras()
    else controller.restoreCanvasTopLinks()
    for (const link of [...retired, ...ordinary]) {
      assert.equal(link.parentNode, native)
      assert.equal(link.isConnected, true)
    }
  })
}

test('legacy snapshots preserve complete retired cache rows across repeated adoption and canvas rendering', (t) => {
  const rows = [...retiredRows, { href: '/invite', label: 'Invite center' }, { href: '/my', label: '\u6211\u7684\u70e7\u997c' }, { href: '/notices', label: '1' }]
  const { w, controller, native, legacy, canvas, writes } = makeController(t, rows)
  appendLink(w, native, { href: '/ordinary-live', label: 'Live plugin' })
  const assertCache = () => {
    const saved = JSON.parse(w.localStorage.getItem(cacheKey))
    assert.deepEqual(saved.filter((row) => retiredRows.some((retired) => retired.href === row.href)), retiredRows)
    assert.equal(saved.length, 5, 'snapshot contains two ordinary rows plus the three original retired rows')
    assert.ok(saved.some((row) => row.href === '/ordinary-live'), 'ordinary live link forces a snapshot')
    assert.ok(saved.some((row) => row.href === '/invite'), 'ordinary cached row survives')
  }
  for (let i = 0; i < 3; i++) {
    controller.adoptTopExtras(legacy)
    assertCache()
    assert.deepEqual([...legacy.querySelectorAll('a')].map((link) => link.textContent).sort(), ['Invite center', 'Live plugin'])
    controller.restoreTopExtras()
    controller.renderCanvasTopLinks()
    assert.equal(canvas.textContent.includes('Archived tool'), false)
    assert.ok(canvas.textContent.includes('Live plugin'))
    assert.ok(canvas.textContent.includes('Invite center'))
    assertCache()
    controller.restoreCanvasTopLinks()
  }
  assert.equal(writes.length, 2, 'unchanged final snapshot does not write again')
  assert.deepEqual(rows, [...retiredRows, { href: '/invite', label: 'Invite center' }, { href: '/my', label: '\u6211\u7684\u70e7\u997c' }, { href: '/notices', label: '1' }])
})

test('legacy returns an adopted link without replaying its cached identity when it becomes retired', (t) => {
  const { w, controller, native, legacy, canvas, writes } = makeController(t, [{ href: '/invite', label: 'Invite center' }])
  const link = appendLink(w, native, { href: '/changing-plugin', label: 'Live plugin' })
  const ordinary = appendLink(w, native, { href: '#', label: 'Ordinary hash link' })
  controller.adoptTopExtras(legacy)
  assert.equal(link.parentNode, legacy)
  assert.equal(writes.length, 1, 'initial adoption really snapshots the future retired identity')
  const saved = [
    { href: '/changing-plugin', label: 'Live plugin' },
    { href: '#', label: 'Ordinary hash link' },
    { href: '/invite', label: 'Invite center' },
  ]
  assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), saved)
  link.classList.add('lsb-ai-console-top')
  controller.adoptTopExtras(legacy)
  assert.equal(link.parentNode, native)
  assert.equal(link.isConnected, true)
  assert.equal(legacy.querySelector('.lsb-ai-console-top'), null)
  assert.equal([...legacy.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/changing-plugin' && a.textContent === 'Live plugin'), false)
  assert.equal(ordinary.parentNode, legacy)
  assert.ok(legacy.textContent.includes('Invite center'))
  assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), [saved[0], saved[1], saved[2]])
  controller.restoreTopExtras()
  link.remove()
  controller.renderCanvasTopLinks()
  assert.equal([...canvas.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/changing-plugin' && a.textContent === 'Live plugin'), false)
  assert.ok(canvas.textContent.includes('Ordinary hash link'))
  assert.ok(canvas.textContent.includes('Invite center'))
  assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), saved)
})

test('legacy preserves an ordinary differently named row sharing a retired cache URL', (t) => {
  const retired = retiredRows[1]
  const { w, controller, native, legacy } = makeController(t, [retired])
  appendLink(w, native, { href: retired.href, label: 'Ordinary replacement' })
  for (let i = 0; i < 3; i++) {
    controller.adoptTopExtras(legacy)
    assert.equal(legacy.textContent, 'Ordinary replacement')
    assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), [retired, { href: '/old-copilot', label: 'Ordinary replacement' }])
    controller.restoreTopExtras()
  }
})

test('legacy source adoption removes numeric badge wrappers before real cache snapshots', (t) => {
  const { w, controller, native, legacy, writes } = makeController(t, [...retiredRows, { href: '/invite', label: 'Invite center' }])
  const ordinary = appendMarkupLink(w, native, { href: '/ordinary-live', html: 'Live <span>tool</span><span class="badge">9</span>' })
  native.insertAdjacentHTML('beforeend', '<span><span class="badge">4</span></span>')
  const nativeWrapper = native.lastElementChild
  for (let i = 0; i < 3; i++) {
    legacy.insertAdjacentHTML('beforeend', '<span><span class="badge">4</span></span><span><span> 12 </span></span>')
    const plainWrapper = legacy.lastElementChild
    const badgeWrapper = plainWrapper.previousElementSibling
    const numericText = w.document.createTextNode(' 7 ')
    legacy.append(numericText)
    controller.adoptTopExtras(legacy)
    assert.equal(plainWrapper.parentNode, null, 'plain numeric wrapper remains subject to cleanup')
    assert.equal(numericText.parentNode, null, 'bare numeric text remains subject to cleanup')
    assert.equal(badgeWrapper.parentNode, null, 'literal badge-only wrapper must be removed from the owned host')
    assert.equal(nativeWrapper.parentNode, native, 'cleanup is limited to the owned host')
    assert.equal(ordinary.parentNode, legacy)
    const saved = JSON.parse(w.localStorage.getItem(cacheKey))
    assert.deepEqual(saved.slice(0, 3), retiredRows)
    assert.deepEqual(saved.slice(3).sort((a, b) => a.href.localeCompare(b.href)), [
      { href: '/invite', label: 'Invite center' },
      { href: '/ordinary-live', label: 'Live tool' },
    ])
    controller.restoreTopExtras()
    assert.equal(ordinary.parentNode, native)
    assert.equal(ordinary.nextSibling, nativeWrapper, 'adopted link returns to its original position')
    assert.equal(ordinary.isConnected, true)
  }
  assert.equal(writes.length, 2, 'unchanged final snapshot does not write again')
})

test('legacy source numeric cleanup retains meaningful wrapper contents and accessible names', (t) => {
  const { w, controller, native, legacy, writes } = makeController(t, [retiredRows[0]])
  const ordinary = appendMarkupLink(w, native, { href: '/ordinary-live', html: 'Ordinary <span>plugin</span>', ariaLabel: 'Alternative accessible label' })
  const markup = [
    '<span><span>Useful status</span><span class="badge">4</span></span>',
    '<span>4<span class="badge">Unread messages</span></span>',
    '<span aria-label="Unread messages"><span class="badge">4</span></span>',
  ]
  legacy.insertAdjacentHTML('beforeend', markup.join(''))
  const wrappers = [...legacy.children]
  for (let i = 0; i < 3; i++) {
    controller.adoptTopExtras(legacy)
    wrappers.forEach((wrapper, index) => {
      assert.equal(wrapper.parentNode, legacy, `meaningful wrapper survives: ${markup[index]}`)
      assert.equal(wrapper.outerHTML, markup[index])
    })
    assert.equal(ordinary.parentNode, legacy)
    assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), [retiredRows[0], { href: '/ordinary-live', label: 'Ordinary plugin' }])
    controller.restoreTopExtras()
    assert.equal(ordinary.parentNode, native)
    assert.equal(ordinary.isConnected, true)
    wrappers.forEach((wrapper) => assert.equal(wrapper.isConnected, true))
  }
  assert.equal(writes.length, 1, 'unchanged snapshots do not write again')
})

test('legacy source numeric cleanup preserves nested accessible links through snapshots and restoration', (t) => {
  const { w, controller, native, legacy, writes } = makeController(t, [retiredRows[0]])
  const ordinary = appendLink(w, native, { href: '/ordinary-live', label: 'Live plugin' })
  legacy.insertAdjacentHTML('beforeend', '<span><a href="/nested-accessible" aria-label="Accessible nested tool"><span class="badge">4</span></a></span><span>7<a href="/numbered-accessible" aria-label="Numbered accessible tool"><span class="badge">4</span></a></span>')
  const wrappers = [...legacy.children]
  const links = [...legacy.querySelectorAll('a')]
  for (let i = 0; i < 3; i++) {
    controller.adoptTopExtras(legacy)
    wrappers.forEach((wrapper, index) => {
      assert.equal(wrapper.parentNode, legacy, 'numeric wrapper containing an accessible link survives')
      assert.equal(links[index].parentNode, wrapper)
      assert.equal(links[index].isConnected, true)
    })
    assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), [
      retiredRows[0],
      { href: '/nested-accessible', label: 'Accessible nested tool' },
      { href: '/numbered-accessible', label: 'Numbered accessible tool' },
      { href: '/ordinary-live', label: 'Live plugin' },
    ])
    controller.restoreTopExtras()
    assert.equal(ordinary.parentNode, native)
    assert.equal(ordinary.isConnected, true)
    links.forEach((link, index) => {
      assert.equal(link.parentNode, wrappers[index], 'host-owned nested link stays in its original wrapper')
      assert.equal(link.isConnected, true)
    })
  }
  assert.equal(writes.length, 1, 'unchanged snapshots do not write again')
})

const numericSemanticCases = [
  { name: 'a nested named button', html: '<span><button aria-label="Open unread messages"><span class="badge">4</span></button></span>', selector: 'button', action: true },
  { name: 'a nested native button without an explicit name', html: '<span><button type="button"><span class="badge">4</span></button></span>', selector: 'button', action: true },
  { name: 'a nested accessible name', html: '<span><span aria-label="Unread messages"><span class="badge">4</span></span></span>', selector: '[aria-label]' },
  { name: 'a nested accessible label reference', html: '<span><span aria-labelledby="unread-label"><span class="badge">4</span></span></span>', selector: '[aria-labelledby]' },
  { name: 'meaningful image alternative text', html: '<span><img src="/unread.png" alt="Unread messages"><span class="badge">4</span></span>', selector: 'img' },
  { name: 'a numeric root button', html: '<button type="button">4</button>', selector: 'button', action: true },
]

for (const item of numericSemanticCases) {
  test(`legacy source numeric cleanup retains ${item.name} through snapshots and restoration`, (t) => {
    const { w, controller, native, legacy, writes } = makeController(t, retiredRows)
    const ordinary = appendMarkupLink(w, native, { href: '/ordinary-live', html: 'Live <span>tool</span><span class="badge">9</span>' })
    const marker = w.document.createElement('span')
    native.append(marker)
    const unread = w.document.createElement('section')
    unread.id = 'unread-label'
    unread.textContent = 'Unread messages'
    unread.hidden = true
    w.document.body.append(unread)
    legacy.insertAdjacentHTML('beforeend', item.html)
    const original = legacy.lastElementChild
    const semantic = original.matches(item.selector) ? original : original.querySelector(item.selector)
    if (item.action) {
      w.document.addEventListener('click', (event) => {
        if (event.target.closest('button') === semantic) unread.hidden = false
      })
    }
    const assertOriginal = () => {
      assert.equal(original.parentNode, legacy, `meaningful numeric content survives: ${item.html}`)
      assert.equal(original.outerHTML, item.html)
      assert.equal(semantic.isConnected, true, 'the original semantic element remains connected')
      assert.equal(legacy.querySelector(item.selector), semantic)
      if (item.action) {
        unread.hidden = true
        semantic.click()
        assert.equal(unread.hidden, false, 'the original button still triggers the document action')
      }
    }
    for (let i = 0; i < 3; i++) {
      controller.adoptTopExtras(legacy)
      assertOriginal()
      assert.equal(ordinary.parentNode, legacy)
      assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)), [
        ...retiredRows,
        { href: '/ordinary-live', label: 'Live tool' },
      ])
      controller.restoreTopExtras()
      assertOriginal()
      assert.equal(ordinary.parentNode, native)
      assert.equal(ordinary.nextSibling, marker)
      assert.equal(ordinary.isConnected, true)
    }
    assert.equal(writes.length, 1, 'unchanged snapshots do not write again')
  })
}

for (const mode of ['legacy', 'ios27']) {
  test(`${mode} normalizes complete split and nested retired labels before cache and config replay`, (t) => {
    const nestedRow = { href: '/nested-label', label: 'Nested tool', metadata: { owner: 'nested-retired-cache' } }
    const { w, controller, native, legacy, canvas, writes } = makeController(t, [splitRow, nestedRow, { href: '/invite', label: 'Invite center' }])
    const retired = [
      appendMarkupLink(w, native, { href: '/split-label', html: 'External <span>tool</span>', className: 'plugin-top-menu-link lsb-ai-console-top' }),
      appendMarkupLink(w, native, { href: '/nested-label', html: '<span>Nested <strong>tool</strong></span>', className: 'plugin-top-menu-link lsb-ai-copilot-top' }),
    ]
    const ordinary = [
      appendMarkupLink(w, native, { href: '/different-url', html: 'External <span><strong>tool</strong></span>' }),
      appendMarkupLink(w, native, { href: '/nested-label', html: '<span>Ordinary <strong>shared URL</strong></span>' }),
      appendLink(w, native, { href: '/ordinary-control', label: 'Ordinary link' }),
    ]
    configureLinks(w, [
      { url: '/split-label', name: 'External tool', new_window: 1 },
      { url: '/nested-label', name: 'Nested tool' },
      { url: '/config-control', name: 'Ordinary configured link', new_window: 1 },
    ])
    const render = (currentMode) => {
      if (currentMode === 'legacy') controller.adoptTopExtras(legacy)
      else controller.renderCanvasTopLinks()
      for (const host of [legacy, canvas]) {
        assertNoSplitTwin(host)
        assert.equal([...host.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/nested-label' && a.textContent === 'Nested tool'), false)
      }
      const host = currentMode === 'legacy' ? legacy : canvas
      for (const link of ordinary) assert.ok(host.contains(link))
      assert.ok(host.textContent.includes('Invite center'))
      const saved = JSON.parse(w.localStorage.getItem(cacheKey))
      assert.deepEqual(saved.filter((row) => row.href === '/split-label' && row.label === 'External tool'), [splitRow])
      assert.deepEqual(saved.filter((row) => row.href === '/nested-label' && row.label === 'Nested tool'), [nestedRow])
      if (writes.length) {
        assert.ok(saved.some((row) => row.href === '/different-url' && row.label === 'External tool'))
        assert.ok(saved.some((row) => row.href === '/nested-label' && row.label === 'Ordinary shared URL'))
      }
      if (currentMode === 'ios27') assert.equal([...host.querySelectorAll('a')].find((a) => a.textContent === 'Ordinary configured link')?.target, '_blank')
      for (const link of retired) assert.equal(link.parentNode, native)
      if (currentMode === 'legacy') controller.restoreTopExtras()
      else controller.restoreCanvasTopLinks()
      for (const link of [...retired, ...ordinary]) {
        assert.equal(link.parentNode, native)
        assert.equal(link.isConnected, true)
      }
    }
    render(mode)
    for (let i = 0; i < 2; i++) {
      render('legacy')
      render('ios27')
    }
    assert.ok(writes.length >= 2, 'ordinary links force repeated legacy snapshots')
  })

  test(`${mode} snapshots full ordinary labels without icon, badge or hidden decoration and retains aria fallback`, (t) => {
    const { w, controller, native, legacy, canvas } = makeController(t)
    const links = [
      appendMarkupLink(w, native, { href: '/decorated-label', html: '<svg><title>Icon title</title></svg>Decorated <span>tool</span><span class="badge">9</span><span class="notify-badge">2</span><span class="icon">icon</span><span aria-hidden="true">hidden</span><span hidden>hidden</span>', ariaLabel: 'Alternative accessible label' }),
      appendMarkupLink(w, native, { href: '/accessible-label', html: '<svg><title>Icon title</title></svg><span class="badge">5</span>', ariaLabel: 'Accessible tool' }),
      appendMarkupLink(w, native, { href: '/nested-accessible-label', html: '<span>Visual nested label</span>', ariaLabel: 'Accessible nested tool' }),
      appendMarkupLink(w, native, { href: '/nested-ordinary-label', html: '<span>Nested <strong>ordinary</strong> label</span>' }),
    ]
    const badgeOnly = appendMarkupLink(w, native, { href: '/badge-only', html: '<span class="badge">4</span>' })
    if (mode === 'ios27') {
      controller.renderCanvasTopLinks()
      for (const link of links) assert.ok(canvas.contains(link))
      assert.equal(badgeOnly.parentNode, native)
      controller.restoreCanvasTopLinks()
    }
    controller.adoptTopExtras(legacy)
    for (const link of links) assert.ok(legacy.contains(link))
    assert.equal(badgeOnly.parentNode, native)
    assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)).sort((a, b) => a.href.localeCompare(b.href)), [
      { href: '/decorated-label', label: 'Decorated tool' },
      { href: '/accessible-label', label: 'Accessible tool' },
      { href: '/nested-accessible-label', label: 'Accessible nested tool' },
      { href: '/nested-ordinary-label', label: 'Nested ordinary label' },
    ].sort((a, b) => a.href.localeCompare(b.href)))
    controller.restoreTopExtras()
    for (const link of [...links, badgeOnly]) {
      assert.equal(link.parentNode, native)
      assert.equal(link.isConnected, true)
    }
  })

  test(`${mode} captures retired identity before an earlier ordinary-looking live twin is collected`, (t) => {
    const row = { href: '/late-provider', label: 'Neutral tool', metadata: { owner: 'late-provider', retain: true } }
    const { w, controller, native, legacy, canvas } = makeController(t, [row, { href: '/invite', label: 'Invite center' }])
    const twin = appendLink(w, native, { href: '/late-provider', label: 'Neutral tool' })
    const retired = appendLink(w, native, { href: '/late-provider', label: 'Neutral tool', className: 'plugin-top-menu-link lsb-ai-console-top' })
    const ordinary = appendLink(w, native, { href: '/late-provider', label: 'Ordinary shared URL' })
    const host = mode === 'legacy' ? legacy : canvas
    if (mode === 'legacy') controller.adoptTopExtras(legacy)
    else controller.renderCanvasTopLinks()
    assert.equal([...host.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/late-provider' && a.textContent === 'Neutral tool'), false)
    assert.ok([...host.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/late-provider' && a.textContent === 'Ordinary shared URL'))
    for (const link of [twin, retired]) {
      assert.equal(link.parentNode, native)
      assert.equal(link.isConnected, true)
    }
    assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)).filter((item) => item.label === 'Neutral tool'), [row])
    if (mode === 'legacy') controller.restoreTopExtras()
    else controller.restoreCanvasTopLinks()
    assert.equal(ordinary.parentNode, native)
  })

  test(`${mode} restoration remembers a newly retired identity before provider removal and mode switching`, (t) => {
    const { w, controller, native, legacy, canvas } = makeController(t, [{ href: '/switching-plugin', label: 'Mode plugin', metadata: { owner: 'switching-provider' } }])
    const retired = appendLink(w, native, { href: '/switching-plugin', label: 'Mode plugin' })
    const ordinary = appendLink(w, native, { href: '/ordinary-live', label: 'Live plugin' })
    if (mode === 'legacy') controller.adoptTopExtras(legacy)
    else controller.renderCanvasTopLinks()
    const saved = mode === 'legacy'
      ? { href: '/switching-plugin', label: 'Mode plugin' }
      : { href: '/switching-plugin', label: 'Mode plugin', metadata: { owner: 'switching-provider' } }
    assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)).filter((row) => row.href === '/switching-plugin'), [saved])
    retired.classList.add('lsb-ai-copilot-top')
    if (mode === 'legacy') controller.restoreTopExtras()
    else controller.restoreCanvasTopLinks()
    assert.equal(retired.parentNode, native)
    assert.equal(ordinary.parentNode, native)
    retired.remove()
    for (let i = 0; i < 2; i++) {
      controller.adoptTopExtras(legacy)
      assert.equal([...legacy.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/switching-plugin' && a.textContent === 'Mode plugin'), false)
      assert.ok(legacy.textContent.includes('Live plugin'))
      assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)).filter((row) => row.href === '/switching-plugin'), [saved])
      controller.restoreTopExtras()
      controller.renderCanvasTopLinks()
      assert.equal([...canvas.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/switching-plugin' && a.textContent === 'Mode plugin'), false)
      assert.ok(canvas.textContent.includes('Live plugin'))
      controller.restoreCanvasTopLinks()
    }
  })

  test(`${mode} suppresses seeded neutral cache and configured twins using observed live identity`, (t) => {
    const { w, controller, native, legacy, canvas, writes } = makeController(t, [...neutralRows, ...identityControls])
    const retired = [
      appendLink(w, native, { href: 'https://linux.sb/class-console', label: ' External  tool ', className: 'plugin-top-menu-link lsb-ai-console-top' }),
      appendLink(w, native, { href: '/class-copilot', label: 'External helper', className: 'forum-enhancements-custom-top-link lsb-ai-copilot-top' }),
      appendLink(w, native, { href: '#', label: 'External neutral tool', className: 'plugin-top-menu-link lsb-ai-console-top' }),
    ]
    const ordinary = appendLink(w, native, { href: '/ordinary-live', label: 'Live plugin' })
    const hash = appendLink(w, native, { href: '#', label: 'Ordinary hash link' })
    configureLinks(w, [
      { url: '/class-console', name: 'External tool', new_window: 1 },
      { url: 'https://linux.sb/class-copilot', name: 'External  helper' },
      { url: '#', name: 'External neutral tool' },
      { url: '/config-control', name: 'Config control', new_window: 1 },
    ])
    const assertState = (currentMode) => {
      const host = currentMode === 'legacy' ? legacy : canvas
      assertNoNeutralTwins(host)
      for (const name of ['Live plugin', 'Ordinary hash link', 'External tool', 'Externaltool']) assert.ok([...host.querySelectorAll('a')].some((a) => a.textContent === name), `ordinary link survives: ${name}`)
      assert.ok([...host.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/other-tool' && a.textContent === 'External tool'))
      const saved = JSON.parse(w.localStorage.getItem(cacheKey))
      assert.deepEqual(saved.slice(0, 3), neutralRows, 'suppressed original rows retain every metadata field')
      assert.equal(saved.length, currentMode === 'ios27' && writes.length === 0 ? 6 : 7, 'no generated duplicates of neutral retired identities')
      assert.ok(saved.some((row) => row.href === '#' && row.label === 'Ordinary hash link'))
      for (const link of retired) assert.equal(link.parentNode, native)
      if (currentMode === 'ios27') assert.equal([...host.querySelectorAll('a')].find((a) => a.textContent === 'Config control')?.target, '_blank')
    }
    const render = (currentMode) => {
      if (currentMode === 'legacy') controller.adoptTopExtras(legacy)
      else controller.renderCanvasTopLinks()
      assertState(currentMode)
      if (currentMode === 'legacy') controller.restoreTopExtras()
      else controller.restoreCanvasTopLinks()
    }
    render(mode)
    for (let i = 0; i < 3; i++) {
      render('legacy')
      render('ios27')
    }
    for (const link of [...retired, ordinary, hash]) {
      assert.equal(link.parentNode, native)
      assert.equal(link.isConnected, true)
    }
    retired.forEach((link) => link.remove())
    for (let i = 0; i < 2; i++) {
      controller.adoptTopExtras(legacy)
      assertNoNeutralTwins(legacy)
      assert.deepEqual(JSON.parse(w.localStorage.getItem(cacheKey)).slice(0, 3), neutralRows)
      assert.equal(JSON.parse(w.localStorage.getItem(cacheKey)).length, 7)
      controller.restoreTopExtras()
      controller.renderCanvasTopLinks()
      assertNoNeutralTwins(canvas)
      assert.ok(canvas.textContent.includes('Config control'))
      assert.ok(canvas.textContent.includes('Ordinary hash link'))
      controller.restoreCanvasTopLinks()
    }
  })
}

for (const mode of ['legacy', 'ios27']) {
  test(`${mode} generated skin suppresses retired navigation and restores external DOM on disable`, async (t) => {
    const dom = new JSDOM(homeHtml, { url: 'https://linux.sb/', runScripts: 'outside-only' })
    const w = dom.window
    const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms))
    t.after(async () => { w.LSB?.disable('skin'); await tick(0); w.LSB?.__core.shutdown(); w.close() })
    w.unsafeWindow = w
    w.requestAnimationFrame = (fn) => w.setTimeout(() => fn(Date.now()), 0)
    w.cancelAnimationFrame = (id) => w.clearTimeout(id)
    w.scrollTo = () => {}
    Object.defineProperty(w, 'innerWidth', { configurable: true, value: 1440 })
    const list = w.document.querySelector('.main-panel > ul.post-list')
    list.getBoundingClientRect = () => ({ top: 0, bottom: 100000 })
    w.localStorage.setItem('lsb_base:__core:urlPoll', '0')
    w.localStorage.setItem(configKey, JSON.stringify({ uiMode: mode }))
    const suppressedRows = [...retiredRows, ...neutralRows, splitRow]
    w.localStorage.setItem(cacheKey, JSON.stringify([...suppressedRows, ...identityControls, { href: '/invite', label: 'Invite center' }]))
    const native = w.document.querySelector('body > .top .bar')
    const retired = [
      appendLink(w, native, { href: 'https://linux.sb/class-console', label: ' External  tool ', className: 'plugin-top-menu-link lsb-ai-console-top' }),
      appendLink(w, native, { href: '/class-copilot', label: 'External helper', className: 'forum-enhancements-custom-top-link lsb-ai-copilot-top' }),
      appendLink(w, native, { href: '#', label: 'External neutral tool', className: 'plugin-top-menu-link lsb-ai-console-top' }),
      appendMarkupLink(w, native, { href: '/split-label', html: 'External <span>tool</span>', className: 'plugin-top-menu-link lsb-ai-console-top' }),
    ]
    const ordinary = appendLink(w, native, { href: '/ordinary-live', label: 'Live plugin' })
    const hash = appendLink(w, native, { href: '#', label: 'Ordinary hash link' })
    const splitOrdinary = appendMarkupLink(w, native, { href: '/different-url', html: 'External <span><strong>tool</strong></span>' })
    const splitShared = appendMarkupLink(w, native, { href: '/class-copilot', html: '<span>Ordinary <strong>shared URL</strong></span>' })
    configureLinks(w, [
      { url: '/class-console', name: 'External tool' },
      { url: 'https://linux.sb/class-copilot', name: 'External   helper' },
      { url: '#', name: 'External neutral tool' },
      { url: '/config-control', name: 'Config control', new_window: 1 },
      { url: '/split-label', name: 'External tool', new_window: 1 },
    ])
    w.eval(baseCode)
    w.eval(skinCode)
    await tick()
    const assertSkin = (currentMode) => {
      const host = w.document.querySelector(currentMode === 'legacy' ? '[data-lsb-shell-extras]' : '[data-canvas-status-links]')
      assert.ok(host)
      for (const owned of w.document.querySelectorAll('[data-lsb-shell-extras], [data-canvas-status-links], [data-canvas-pinned-links]')) {
        assertNoNeutralTwins(owned)
        assertNoSplitTwin(owned)
      }
      assert.equal(host.textContent.includes('AI \u64cd\u4f5c\u53f0'), false)
      assert.equal(host.textContent.includes('Archived tool'), false)
      assert.ok(host.textContent.includes('Live plugin'))
      assert.ok(host.textContent.includes('Invite center'))
      assert.ok([...host.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/other-tool' && a.textContent === 'External tool'))
      assert.ok([...host.querySelectorAll('a')].some((a) => a.href === 'https://linux.sb/class-console' && a.textContent === 'Externaltool'))
      assert.ok(host.textContent.includes('Ordinary hash link'))
      assert.ok(host.contains(splitOrdinary))
      assert.ok(host.contains(splitShared))
      if (currentMode === 'ios27') assert.equal([...host.querySelectorAll('a')].find((a) => a.textContent === 'Config control')?.target, '_blank')
      for (const link of retired) assert.equal(link.parentNode, native)
      const saved = JSON.parse(w.localStorage.getItem(cacheKey))
      assert.deepEqual(saved.slice(0, 7), suppressedRows)
      assert.deepEqual(saved.filter((row) => row.href === '/split-label' && row.label === 'External tool'), [splitRow])
      if (currentMode === 'legacy') {
        assert.ok(saved.some((row) => row.href === '/different-url' && row.label === 'External tool'))
        assert.ok(saved.some((row) => row.href === '/class-copilot' && row.label === 'Ordinary shared URL'))
      }
      assert.equal(saved.filter((row) => row.label.replace(/\s+/g, ' ').trim() === 'External tool' && row.href === '/class-console').length, 1)
      assert.equal(saved.filter((row) => row.label.replace(/\s+/g, ' ').trim() === 'External helper').length, 1)
      assert.equal(saved.filter((row) => row.href === '#' && row.label === 'External neutral tool').length, 1)
      assert.ok(saved.some((row) => row.href === '#' && row.label === 'Ordinary hash link'))
    }
    assertSkin(mode)
    for (const nextMode of mode === 'legacy' ? ['ios27', 'legacy', 'ios27', 'legacy'] : ['legacy', 'ios27', 'legacy', 'ios27']) {
      w.localStorage.setItem(configKey, JSON.stringify({ uiMode: nextMode }))
      w.LSB.bus.emit('config:changed:skin', { uiMode: nextMode }, { source: 'core' })
      await tick(140)
      assertSkin(nextMode)
    }
    w.LSB.disable('skin')
    await tick(20)
    for (const link of [...retired, ordinary, hash, splitOrdinary, splitShared]) {
      assert.equal(link.parentNode, native)
      assert.equal(link.isConnected, true)
    }
  })
}
