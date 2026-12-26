import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

test('held filter uses the observed high-water mark without requesting new replies', (t) => {
  const dom = new JSDOM('<ul><li id="t2"><a class="post-title" href="/topic/2">Topic 2</a></li><li id="t3"><a class="post-title" href="/topic/3">Topic 3</a></li></ul><div id="host"></div>', { url: 'https://linux.sb/', runScripts: 'outside-only' })
  const { window } = dom, doc = window.document
  window.eval(readFileSync(new URL('../plugins/reading-center.user.js', import.meta.url), 'utf8'))
  const store = new Map(), events = new Map(), counters = { requests: 0, writes: 0 }
  let decorate, render, dispose
  let replies = 5
  const setup = window.LSB_PLUGINS[0].setup
  setup({
    page: { type: 'home' }, sel: { listItems: 'li' }, util: { esc: String },
    routes: { topic: (id) => '/topic/' + id },
    hasHandler: () => false, request: () => { counters.requests++ },
    net: { doc: () => { counters.requests++ } },
    on: (name, fn) => events.set(name, fn), handle() {}, onDispose: (fn) => { dispose = fn },
    store: {
      get: (key, fallback) => store.get(key) ?? fallback,
      set: (key, value) => { counters.writes++; store.set(key, value) }, watch() {},
    },
    parse: { listItem: (row) => ({ id: Number(row.id.slice(1)), title: row.textContent, replies: row.id === 't2' ? replies : 3 }) },
    dom: { each: (_selector, fn) => { decorate = fn } },
    ui: { style() {}, tab: (spec) => { render = spec.render } },
  })
  t.after(() => { dispose(); window.close() })
  const click = (selector) => doc.querySelector(selector).click()
  const ids = () => [...doc.querySelectorAll('[data-reading-topic]')].map((row) => Number(row.dataset.readingTopic)).sort()
  const report = (count) => { replies = count; events.get('live-feed:list-row-updated')({ id: 2 }) }
  for (const row of doc.querySelectorAll('li')) {
    decorate(row)
    row.querySelector('[data-reading-hold]').click()
  }
  render(doc.querySelector('#host'))
  click('[data-reading-tab="held"]')
  assert.deepEqual(ids(), [2, 3])
  click('[data-reading-observed]')
  assert.deepEqual(ids(), [])
  report(4)
  report(5)
  assert.deepEqual(ids(), [])
  assert.equal(counters.writes, 2)
  report(7)
  assert.deepEqual(ids(), [2])
  report(7)
  report(6)
  assert.deepEqual(ids(), [2])
  assert.equal(store.get('held-topics')[2].latest, 7)
  assert.equal(counters.writes, 3)
  click('[data-reading-observed]')
  assert.deepEqual(ids(), [2, 3])
  assert.equal(counters.requests, 0)
})
