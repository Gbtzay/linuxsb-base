#!/usr/bin/env node
/**
 * Full-stack all-in-one runtime & boot benchmark for LINUX.SB Extra
 * (Hydrogen base + 19 release Oxygen modules including skin + suite + Extra workbench).
 *
 * Usage:
 *   node extra/bench/all-in-one-benchmark.mjs
 *   node extra/bench/all-in-one-benchmark.mjs --save=baseline.json
 *   node extra/bench/all-in-one-benchmark.mjs --compare=baseline.json
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '../..')

const homeHtml = readFileSync(join(root, 'test/fixtures/home.html'), 'utf8')
const topicHtml = readFileSync(join(root, 'test/fixtures/topic1.html'), 'utf8')
const extraCode = readFileSync(join(root, 'dist/linuxsb-extra.user.js'), 'utf8')
const isUnifiedAllInOne = extraCode.includes("id: 'skin'") || extraCode.includes('id:"skin"') || extraCode.includes('__LSB_EXTRA_ALL_IN_ONE__')
const baseCode = isUnifiedAllInOne ? null : readFileSync(join(root, 'dist/linuxsb-base.user.js'), 'utf8')
const suiteCode = isUnifiedAllInOne ? null : readFileSync(join(root, 'dist/linuxsb-suite.user.js'), 'utf8')

function createWindow(html, url, { uiMode = 'legacy', presetGm = {} } = {}) {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true, runScripts: 'outside-only' })
  const w = dom.window
  w.innerWidth = 1440
  w.innerHeight = 900
  w.matchMedia = (q) => ({
    matches: q.includes('min-width: 1100px') || q.includes('min-width:1100px'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  })
  w.unsafeWindow = w
  const gmStore = new Map(Object.entries(presetGm))
  if (uiMode === 'ios27') {
    gmStore.set('lsb:skin:__config', JSON.stringify({ uiMode: 'ios27' }))
  }
  w.GM_getValue = (k, d) => (gmStore.has(k) ? gmStore.get(k) : d)
  w.GM_setValue = (k, v) => { gmStore.set(k, v) }
  w.GM_deleteValue = (k) => { gmStore.delete(k) }
  w.GM_listValues = () => [...gmStore.keys()]
  w.GM_registerMenuCommand = () => 1
  w.GM_unregisterMenuCommand = () => {}
  w.GM_addValueChangeListener = () => 1
  w.GM_removeValueChangeListener = () => {}
  w.CSS = { escape: (s) => String(s) }
  w.requestAnimationFrame = () => 1
  w.cancelAnimationFrame = () => {}
  return dom
}

function evalAllInOne(w) {
  if (isUnifiedAllInOne) {
    w.eval(extraCode)
  } else {
    w.eval(baseCode)
    w.eval(suiteCode)
    w.eval(extraCode)
  }
}

function teardownDom(dom) {
  try { dom.window.LSB?.shutdown?.() } catch { /* ignore */ }
  try { dom.window.close() } catch { /* ignore */ }
}

function bench(name, fn, { warmup = 2, iters = 7 } = {}) {
  let sink = 0
  for (let i = 0; i < warmup; i++) sink += Number(fn() || 0)
  const samples = []
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now()
    sink += Number(fn() || 0)
    samples.push(performance.now() - t0)
  }
  samples.sort((a, b) => a - b)
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length
  const p50 = samples[Math.floor(samples.length * 0.5)]
  const p99 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.99))]
  return { name, mean, p50, p99, ops: 1000 / mean, sink }
}

function benchPrepared(name, prepare, run, { warmup = 2, iters = 7 } = {}) {
  let sink = 0
  for (let i = 0; i < warmup; i++) {
    const state = prepare()
    sink += Number(run(state) || 0)
    if (state.cleanup) state.cleanup()
  }
  const samples = []
  for (let i = 0; i < iters; i++) {
    const state = prepare()
    const t0 = performance.now()
    sink += Number(run(state) || 0)
    samples.push(performance.now() - t0)
    if (state.cleanup) state.cleanup()
  }
  samples.sort((a, b) => a - b)
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length
  const p50 = samples[Math.floor(samples.length * 0.5)]
  const p99 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.99))]
  return { name, mean, p50, p99, ops: 1000 / mean, sink }
}

function fmtTime(ms) {
  if (ms >= 1) return `${ms.toFixed(2)} ms`
  if (ms >= 0.001) return `${(ms * 1000).toFixed(2)} µs`
  return `${(ms * 1e6).toFixed(0)} ns`
}

const results = []

// 1-4: Full all-in-one boot (JSDOM creation excluded; pure script boot + 21 plugins activation)
for (const [label, html, url, uiMode] of [
  ['all-in-one.boot(home, legacy)', homeHtml, 'https://linux.sb/', 'legacy'],
  ['all-in-one.boot(home, ios27)', homeHtml, 'https://linux.sb/', 'ios27'],
  ['all-in-one.boot(topic, legacy)', topicHtml, 'https://linux.sb/topic/123', 'legacy'],
  ['all-in-one.boot(topic, ios27)', topicHtml, 'https://linux.sb/topic/123', 'ios27'],
]) {
  results.push(benchPrepared(
    label,
    () => {
      const dom = createWindow(html, url, { uiMode })
      return { dom, cleanup: () => teardownDom(dom) }
    },
    ({ dom }) => {
      evalAllInOne(dom.window)
      return dom.window.LSB?.info?.()?.plugins?.length || 0
    },
    { warmup: 2, iters: 7 },
  ))
}

// 5: Runtime DOM mutation — 40 unrelated UI nodes with ALL 21 plugins live
{
  const dom = createWindow(homeHtml, 'https://linux.sb/', { uiMode: 'legacy' })
  const w = dom.window
  evalAllInOne(w)
  const core = w.LSB.__core
  const doc = w.document
  const nodes = Array.from({ length: 40 }, (_, i) => {
    const d = doc.createElement('div')
    d.className = 'lsb-ui-card'
    d.innerHTML = `<span class="meta">item ${i}</span><button type="button">ok</button>`
    return d
  })
  const recs = [{ type: 'childList', addedNodes: nodes, removedNodes: [] }]
  results.push(bench('all-in-one.dom.noise(40 ui nodes)', () => {
    core.dom._onMutations(recs)
    return core.dom.scanCount
  }, { warmup: 20, iters: 200 }))
  teardownDom(dom)
}

// 6: Runtime DOM mutation — appending 20 fresh topic list items with ALL 21 plugins live
results.push(benchPrepared(
  'all-in-one.dom.append(20 list items)',
  () => {
    const dom = createWindow(homeHtml, 'https://linux.sb/', { uiMode: 'legacy' })
    const w = dom.window
    evalAllInOne(w)
    const doc = w.document
    const ul = doc.querySelector('ul.post-list')
    const template = ul.querySelector('li.post-item')
    const fresh = []
    for (let i = 0; i < 20; i++) {
      const clone = template.cloneNode(true)
      clone.querySelectorAll('.lsb-topic-preview-btn, [data-reading-toggle]').forEach((el) => el.remove())
      const a = clone.querySelector('a.post-title')
      if (a) a.setAttribute('href', `/topic/${900000 + i}`)
      ul.appendChild(clone)
      fresh.push(clone)
    }
    return { dom, core: w.LSB.__core, recs: [{ type: 'childList', addedNodes: fresh, removedNodes: [] }], cleanup: () => teardownDom(dom) }
  },
  ({ core, recs }) => {
    core.dom._onMutations(recs)
    return core.dom.scanCount
  },
  { warmup: 2, iters: 9 },
))

// 7: Runtime DOM mutation — appending 20 fresh topic replies with ALL 21 plugins live
results.push(benchPrepared(
  'all-in-one.dom.append(20 replies)',
  () => {
    const dom = createWindow(topicHtml, 'https://linux.sb/topic/123', { uiMode: 'legacy' })
    const w = dom.window
    evalAllInOne(w)
    const doc = w.document
    const ul = doc.querySelector('ul.topic-post-list, ul.post-list')
    const template = ul.querySelector('li.post-entry')
    const fresh = []
    for (let i = 0; i < 20; i++) {
      const clone = template.cloneNode(true)
      clone.id = `post-${990000 + i}`
      clone.dataset.floor = String(500 + i)
      clone.querySelectorAll('.lsb-ops').forEach((el) => el.remove())
      ul.appendChild(clone)
      fresh.push(clone)
    }
    return { dom, core: w.LSB.__core, recs: [{ type: 'childList', addedNodes: fresh, removedNodes: [] }], cleanup: () => teardownDom(dom) }
  },
  ({ core, recs }) => {
    core.dom._onMutations(recs)
    return core.dom.scanCount
  },
  { warmup: 2, iters: 9 },
))

// 8: Skin route refresh (legacy home -> re-sync shell content)
{
  const dom = createWindow(homeHtml, 'https://linux.sb/', { uiMode: 'legacy' })
  const w = dom.window
  evalAllInOne(w)
  const core = w.LSB.__core
  results.push(bench('all-in-one.route.notify(home)', () => {
    core._refreshSnapshot()
    core.bus.emit('route:changed', { href: w.location.href, page: { ...core.snapshot.page } }, { source: 'core', raw: true })
    return core.snapshot?.list?.length || 0
  }, { warmup: 2, iters: 9 }))
  teardownDom(dom)
}

// 9: Extra setup alone on live skin-mounted page
results.push(benchPrepared(
  'extra.plugin.reactivate(home)',
  () => {
    const dom = createWindow(homeHtml, 'https://linux.sb/', { uiMode: 'legacy' })
    const w = dom.window
    evalAllInOne(w)
    w.LSB.disable('points-title-workbench-extra')
    return { dom, w, cleanup: () => teardownDom(dom) }
  },
  ({ w }) => {
    w.LSB.enable('points-title-workbench-extra')
    return 1
  },
  { warmup: 2, iters: 9 },
))

const args = process.argv.slice(2)
const saveArg = args.find((a) => a.startsWith('--save='))
const compareArg = args.find((a) => a.startsWith('--compare='))

if (saveArg) {
  const path = saveArg.slice('--save='.length)
  writeFileSync(path, JSON.stringify({ generatedAt: new Date().toISOString(), mode: isUnifiedAllInOne ? 'single' : 'split', results }, null, 2))
}

let baselineMap = null
if (compareArg) {
  const raw = JSON.parse(readFileSync(compareArg.slice('--compare='.length), 'utf8'))
  baselineMap = new Map(raw.results.map((r) => [r.name, r]))
}

console.log(`Mode: ${isUnifiedAllInOne ? 'single (all-in-one dist/linuxsb-extra.user.js)' : 'split (base + suite + extra)'}\n`)
if (baselineMap) {
  console.log('| Benchmark | Before mean | After mean | After p50 / p99 | Speedup |')
  console.log('|---|---:|---:|---:|---:|')
  let logSum = 0, count = 0
  for (const r of results) {
    const b = baselineMap.get(r.name)
    const sp = b ? b.mean / r.mean : 1
    if (b) { logSum += Math.log(sp); count++ }
    console.log(`| \`${r.name}\` | ${b ? fmtTime(b.mean) : '—'} | ${fmtTime(r.mean)} | ${fmtTime(r.p50)} / ${fmtTime(r.p99)} | **${sp.toFixed(2)}x** |`)
  }
  console.log(`\nGeometric mean speedup: **${Math.exp(logSum / Math.max(1, count)).toFixed(2)}x** across ${count} all-in-one workloads`)
} else {
  console.log('| Benchmark | Mean | p50 | p99 | ops/sec |')
  console.log('|---|---:|---:|---:|---:|')
  for (const r of results) {
    console.log(`| \`${r.name}\` | ${fmtTime(r.mean)} | ${fmtTime(r.p50)} | ${fmtTime(r.p99)} | ${r.ops.toFixed(1)} |`)
  }
}
