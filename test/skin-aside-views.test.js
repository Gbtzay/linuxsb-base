import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createSkinAsideViewsController } from '../plugins/skin/legacy-aside-views.js'

function fixture(t) {
  const w = new JSDOM('<div id="lsb-shell"><aside id="lsb-shell-aside"><nav id="lsb-shell-aside-tabs"></nav><div class="lsb-shell-aside-panes"><section data-lsb-shell-aside-pane="site"><button>Native action</button></section></div></aside></div>', { url: 'https://linux.sb/' }).window
  const context = { wide: true, page: { type: 'home' } }
  const values = new Map()
  let views = []
  const selected = []
  const disposed = []
  const controller = createSkinAsideViewsController({
    window: w, document: w.document, getContext: () => context, getViews: () => views,
    isEnabled: () => true, onSelect: (id) => selected.push(id),
    store: { get: (key, fallback) => values.get(key) ?? fallback, set: (key, value) => values.set(key, value) },
  })
  const view = (id) => ({ id, label: id, render(host) {
    const input = w.document.createElement('input')
    host.append(input)
    return () => disposed.push(id)
  } })
  const observer = new w.MutationObserver(() => {})
  observer.observe(w.document.getElementById('lsb-shell-aside'), { childList: true, subtree: true, attributes: true })
  t.after(() => { observer.disconnect(); controller.destroy(); w.close() })
  return { w, context, controller, values, selected, disposed, view,
    setViews(next) { views = next }, mutations: () => observer.takeRecords(),
    order(selector) { return [...w.document.querySelectorAll(selector)].map((node) => node.getAttribute(selector.slice(1, -1))) },
  }
}

test('unchanged legacy aside refresh preserves focused controls without DOM mutations', (t) => {
  const f = fixture(t)
  f.setViews([f.view('reader'), f.view('tools')])
  f.controller.sync()
  f.controller.setActive('reader', undefined, true)
  const input = f.w.document.querySelector('[data-lsb-shell-aside-pane="reader"] input')
  input.value = 'unsaved selection'
  input.focus()
  input.setSelectionRange(2, 8)
  f.mutations()
  f.controller.sync()
  assert.deepEqual(f.mutations(), [], 'an unchanged route must not reorder or rewrite the sidebar')
  assert.equal(f.w.document.activeElement, input)
  assert.equal(input.value, 'unsaved selection')
  assert.equal(input.selectionStart, 2)
  assert.equal(input.selectionEnd, 8)
  assert.deepEqual(f.disposed, [])
  assert.equal(f.selected.at(-1), 'reader', 'selection notification still accompanies current route context')
})

test('legacy aside updates order and visibility only when views or width change', (t) => {
  const f = fixture(t)
  const reader = f.view('reader')
  const tools = f.view('tools')
  f.setViews([reader, tools])
  f.controller.sync()
  f.setViews([tools, reader])
  f.controller.sync()
  assert.deepEqual(f.order('[data-lsb-shell-aside-tab]'), ['site', 'tools', 'reader'])
  assert.deepEqual(f.order('[data-lsb-shell-aside-pane]'), ['site', 'tools', 'reader'])
  assert.deepEqual(f.disposed, [])
  f.controller.setActive('reader', undefined, true)
  assert.equal(f.w.document.querySelector('[data-lsb-shell-aside-pane="site"]').hidden, true)
  assert.equal(f.w.document.querySelector('[data-lsb-shell-aside-tab="reader"]').tabIndex, 0)
  f.context.wide = false
  f.controller.sync()
  assert.equal(f.controller.activeId, 'site')
  assert.equal(f.w.document.getElementById('lsb-shell-aside-tabs').hidden, true)
  assert.equal(f.values.get('aside-active'), 'reader')
  assert.deepEqual([...f.disposed].sort(), ['reader', 'tools'])
  f.context.wide = true
  f.controller.sync()
  assert.equal(f.controller.activeId, 'reader')
  assert.equal(f.w.document.getElementById('lsb-shell-aside-tabs').hidden, false)
  f.setViews([tools])
  f.controller.sync()
  assert.equal(f.controller.activeId, 'site')
  assert.equal(f.w.document.querySelector('[data-lsb-shell-aside-pane="reader"]'), null)
})

test('unchanged site-only aside refresh does not move the native card container', (t) => {
  const f = fixture(t)
  f.controller.sync()
  const button = f.w.document.querySelector('[data-lsb-shell-aside-pane="site"] button')
  let clicks = 0
  button.addEventListener('click', () => clicks++)
  button.focus()
  f.mutations()
  f.controller.sync()
  assert.deepEqual(f.mutations(), [])
  assert.equal(f.w.document.activeElement, button)
  button.click()
  assert.equal(clicks, 1)
})
