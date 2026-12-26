#!/usr/bin/env node
/**
 * Hydrogen Base (`src/*`) micro + macro performance benchmark suite.
 *
 * Covers every hot path in the embedded Hydrogen runtime:
 * - Site parsing & snapshot (`home.html`, `topic1.html`, `readCurrentUser`, `readForums`, `parseList`, `parseTopic`, `detectPage`)
 * - Core utilities (`num`, `text`, `esc`, `idFrom`, `clone`)
 * - Event Bus (`emit` exact/wildcard/raw/no-listeners, sync/async RPC `request`)
 * - Log Sanitizer & Diagnostic Redaction (`sanitizeLogText`, `sanitizeLogValue`, `sanitizeDiagnostic`)
 * - Logger (`write` info/debug/dedup, `query` across 8 persisted shards)
 * - DomWatcher (`_onMutations` on list/post batches and unrelated UI mutations)
 * - RequestBroker (`request` GET path, trace + response envelope)
 * - Store (`get`, `config`, `keys`)
 * - Full `Core` cold `boot()` on real `home.html` and `topic1.html` fixtures
 *
 * Usage:
 *   node extra/bench/base-benchmark.mjs
 *   node extra/bench/base-benchmark.mjs --quick
 *   node extra/bench/base-benchmark.mjs --json out.json
 *   node extra/bench/base-benchmark.mjs --compare baseline.json
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'

import * as site from '../../src/site.js'
import * as util from '../../src/util.js'
import { Bus } from '../../src/bus.js'
import { DomWatcher } from '../../src/dom.js'
import { Logger } from '../../src/logging/logger.js'
import { sanitizeLogText, sanitizeLogValue } from '../../src/logging/sanitize.js'
import { sanitizeDiagnostic } from '../../src/runtime/redaction.js'
import { RequestBroker } from '../../src/runtime/request-broker.js'
import { createCapabilityContext } from '../../src/runtime/capabilities.js'
import { makeStore } from '../../src/store.js'
import { Core } from '../../src/core.js'

const ROOT = new URL('../../', import.meta.url)
const argv = process.argv.slice(2)
const flag = (n) => argv.includes(n)
const opt = (n, def) => {
  const i = argv.indexOf(n)
  return i >= 0 && argv[i + 1] != null ? argv[i + 1] : def
}
const QUICK = flag('--quick')
const JSON_OUT = opt('--json', null)
const COMPARE_FILE = opt('--compare', null)
const MIN_MS = QUICK ? 80 : 250
const MAX_ITERS = QUICK ? 400 : 4000

const homeHtml = readFileSync(new URL('test/fixtures/home.html', ROOT), 'utf8')
const topicHtml = readFileSync(new URL('test/fixtures/topic1.html', ROOT), 'utf8')

function summarize(name, times) {
  times.sort((a, b) => a - b)
  const mean = times.reduce((s, v) => s + v, 0) / times.length
  const p50 = times[Math.floor(times.length * 0.5)]
  const p99 = times[Math.min(times.length - 1, Math.floor(times.length * 0.99))]
  const ops = mean > 0 ? 1e6 / mean : Infinity
  return { name, mean, p50, p99, ops, n: times.length }
}

function measure(name, fn, { warmup = 15, minMs = MIN_MS, maxIters = MAX_ITERS } = {}) {
  for (let i = 0; i < warmup; i++) fn()
  const times = []
  const tStart = performance.now()
  let iters = 0
  while (iters < maxIters && (iters < 20 || performance.now() - tStart < minMs)) {
    const t0 = performance.now()
    fn()
    times.push((performance.now() - t0) * 1000)
    iters++
  }
  return summarize(name, times)
}

async function measureAsync(name, fn, { warmup = 10, minMs = MIN_MS, maxIters = Math.min(MAX_ITERS, 1500) } = {}) {
  for (let i = 0; i < warmup; i++) await fn()
  const times = []
  const tStart = performance.now()
  let iters = 0
  while (iters < maxIters && (iters < 20 || performance.now() - tStart < minMs)) {
    const t0 = performance.now()
    await fn()
    times.push((performance.now() - t0) * 1000)
    iters++
  }
  return summarize(name, times)
}

const fmtUs = (us) => (us >= 1000 ? `${(us / 1000).toFixed(2)} ms` : us >= 1 ? `${us.toFixed(2)} µs` : `${(us * 1000).toFixed(0)} ns`)

const homeDom = new JSDOM(homeHtml, { url: 'https://linux.sb/' })
const topicDom = new JSDOM(topicHtml, { url: 'https://linux.sb/topic/1' })

globalThis.window = homeDom.window
globalThis.document = homeDom.window.document
globalThis.location = homeDom.window.location
globalThis.localStorage = homeDom.window.localStorage
globalThis.MutationObserver = homeDom.window.MutationObserver
globalThis.DOMParser = homeDom.window.DOMParser
globalThis.FormData = homeDom.window.FormData
globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0)
globalThis.CustomEvent = homeDom.window.CustomEvent

const rows = []

rows.push(measure('site.snapshot(home)', () => site.snapshot(homeDom.window.document, homeDom.window.location)))
rows.push(measure('site.readCurrentUser(home)', () => site.readCurrentUser(homeDom.window.document)))
rows.push(measure('site.readForums(home)', () => site.readForums(homeDom.window.document)))
rows.push(measure('site.parseList(home)', () => site.parseList(homeDom.window.document)))
rows.push(measure('site.snapshot(topic)', () => site.snapshot(topicDom.window.document, topicDom.window.location)))
rows.push(measure('site.parseTopic(topic)', () => site.parseTopic(topicDom.window.document)))

const sampleUrls = [
  'https://linux.sb/',
  'https://linux.sb/index.php?sort=comment&p=2',
  'https://linux.sb/topic/14055?p=3',
  'https://linux.sb/forum/7?sort=post&p=2',
  'https://linux.sb/user/5372?tab=replies',
  'https://linux.sb/node/12?sort=hot&p=4',
  'https://linux.sb/nodes?tab=everyone&p=1',
  'https://linux.sb/gacha_market',
  'https://linux.sb/resource_vote_ranking',
  'https://linux.sb/index.php?q=test&field=title&p=2',
  'https://linux.sb/topic_collection/153',
  'https://linux.sb/notify/99',
].map((u) => new URL(u))
rows.push(measure('site.detectPage x120', () => {
  for (let r = 0; r < 10; r++) for (let i = 0; i < sampleUrls.length; i++) site.detectPage(sampleUrls[i])
}))

const numSamples = ['1,234', ' 5678 ', '回复 42', '-98,765', '0', '1735000000', 'Lv. 12 · 3,450']
rows.push(measure('util.num x700', () => {
  let s = 0
  for (let r = 0; r < 100; r++) for (let i = 0; i < numSamples.length; i++) s += util.num(numSamples[i])
  return s
}))

const textNodes = [...homeDom.window.document.querySelectorAll('a.post-title, span.user-rank, .forum-nav a')].slice(0, 60)
rows.push(measure('util.text x600', () => {
  let l = 0
  for (let r = 0; r < 10; r++) for (let i = 0; i < textNodes.length; i++) l += util.text(textNodes[i]).length
  return l
}))

const escSamples = ['plain ascii title 12345', '普通中文标题无特殊符号', '<a href="https://linux.sb/?a=1&b=2">it\'s `cool`</a>']
rows.push(measure('util.esc x300', () => {
  let l = 0
  for (let r = 0; r < 100; r++) for (let i = 0; i < escSamples.length; i++) l += util.esc(escSamples[i]).length
  return l
}))

const cloneSample = { id: 12345, title: '测试主题', tags: ['a', 'b', 'c'], meta: { views: 100, replies: 24, ok: true } }
rows.push(measure('util.clone x200', () => {
  let c
  for (let i = 0; i < 200; i++) c = util.clone(cloneSample)
  return c
}))

const bus = new Bus({ onError: () => {} })
let sink = 0
bus.on('topic:update', (p) => { sink += p.id }, { owner: 'p1' })
bus.on('topic:update', (p) => { sink += p.id }, { owner: 'p2' })
bus.on('topic:*', (p) => { sink += p.id }, { owner: 'p3' })
rows.push(measure('bus.emit(exact+wild) x200', () => {
  for (let i = 0; i < 200; i++) bus.emit('topic:update', cloneSample, { source: 'core' })
}))
rows.push(measure('bus.emit(raw) x1000', () => {
  for (let i = 0; i < 1000; i++) bus.emit('topic:update', cloneSample, { source: 'core', raw: true })
}))
rows.push(measure('bus.emit(no-listeners) x2000', () => {
  for (let i = 0; i < 2000; i++) bus.emit('nobody:listening', cloneSample, { source: 'core' })
}))

const logTexts = [
  '路由 → topic',
  'plugin:activated',
  '启动 v2.4.16',
  'https://linux.sb/topic/14055',
  'GET /gacha_market?p=2&token=secret123',
  'Authorization: Bearer sk-abc123456789012345',
]
rows.push(measure('sanitizeLogText x300', () => {
  let l = 0
  for (let r = 0; r < 50; r++) for (let i = 0; i < logTexts.length; i++) l += sanitizeLogText(logTexts[i], 1600).length
  return l
}))
rows.push(measure('sanitizeLogValue x200', () => {
  let out
  for (let i = 0; i < 200; i++) out = sanitizeLogValue({ kind: 'request.finish', owner: 'extra', method: 'GET', path: '/gacha_market', status: 200, ok: true, durationMs: 12 })
  return out
}))
rows.push(measure('sanitizeDiagnostic x300', () => {
  let out
  for (let i = 0; i < 300; i++) out = sanitizeDiagnostic({ kind: 'request.finish', owner: 'extra', purpose: '读取行情', method: 'GET', path: '/gacha_market', status: 200, ok: true, durationMs: 12 })
  return out
}))

const mapStore = (() => {
  const m = new Map()
  return {
    get: (k, d = null) => (m.has(k) ? structuredClone(m.get(k)) : d),
    getPersisted: (k, d = null) => (m.has(k) ? structuredClone(m.get(k)) : d),
    set: (k, v) => m.set(k, structuredClone(v)),
    del: (k) => m.delete(k),
    keys: () => [...m.keys()],
  }
})()
let now = 1_800_000_000_000
for (let s = 0; s < 8; s++) {
  const sid = `hist-${s}`
  const records = Array.from({ length: 200 }, (_, i) => ({
    id: `${sid}:${i}`, sessionId: sid, ts: now - 200 + i, firstTs: now - 200 + i,
    count: 1, level: 'info', scope: 'runtime', event: 'request.finish', page: 'topic',
    message: `row ${i} path /topic/${i}`, data: { status: 200, ok: true },
  }))
  mapStore.set(`logs:v1:session:${sid}`, { schemaVersion: 1, sessionId: sid, updatedAt: now, clearGeneration: '', errorsClearGeneration: '', records })
}
const logger = new Logger({ store: mapStore, clock: () => ++now, sessionId: 'bench-sess' })
rows.push(measure('logger.write(info) x100', () => {
  for (let i = 0; i < 100; i++) logger.write('info', 'extra', `tick ${i}`, { status: 200, path: '/gacha_market' }, { event: 'request.finish' })
}))
rows.push(measure('logger.write(debug) x100', () => {
  for (let i = 0; i < 100; i++) logger.write('debug', 'extra', 'request.start', { method: 'GET', path: '/gacha_market' }, { event: 'request.start' })
}))
logger.query()
rows.push(measure('logger.query(8 shards + q)', () => logger.query({ q: 'topic/199', limit: 50 })))
logger.dispose()

const mutDom = new JSDOM('<main><ul class="post-list"></ul><div id="ui"></div></main>', { url: 'https://linux.sb/' })
const mutBus = new Bus({ onError: () => {} })
mutBus.on('dom:posts-added', () => {})
mutBus.on('dom:list-added', () => {})
const watcher = new DomWatcher(mutBus)
watcher.onEach('.cls-a', () => {}, { owner: 'p1' })
watcher.onEach('.cls-b', () => {}, { owner: 'p2' })
watcher.onEach('li.post-entry', () => {}, { owner: 'p3' })
const uiBatch = Array.from({ length: 40 }, (_, i) => {
  const d = mutDom.window.document.createElement('div')
  d.innerHTML = `<span><b>item ${i}</b><i>val</i></span>`
  return d
})
rows.push(measure('dom._onMutations(40 ui nodes)', () => {
  watcher._onMutations([{ addedNodes: uiBatch }])
}))
const idleWatcher = new DomWatcher(new Bus({ onError: () => {} }))
rows.push(measure('dom._onMutations(idle 40 ui)', () => {
  idleWatcher._onMutations([{ addedNodes: uiBatch }])
}))

const ctx = createCapabilityContext({ id: 'extra', permissions: ['read', 'events'] })
const broker = new RequestBroker({
  transport: async (url) => ({ ok: true, status: 200, url, text: '{"ok":true}' }),
  snapshot: () => ({ page: { type: 'gacha_market' }, csrf: 'tok' }),
  origin: 'https://linux.sb',
  trace: () => {},
})
rows.push(await measureAsync('requestBroker.request x50', async () => {
  for (let i = 0; i < 50; i++) {
    await broker.request({ owner: ctx, purpose: 'read', path: '/gacha_market', response: ['text'] })
  }
}))

const st = makeStore('bench-store')
st.set('__config', { intervalSec: 30, keepDays: 90, enableFloat: true })
const cfgSchema = { intervalSec: { default: 30 }, keepDays: { default: 90 }, enableFloat: { default: true }, enableEmbed: { default: true } }
rows.push(measure('store.config x500', () => {
  let c
  for (let i = 0; i < 500; i++) c = st.config(cfgSchema)
  return c
}))

rows.push(measure('Core.boot(home.html)', () => {
  globalThis.window = homeDom.window
  globalThis.document = homeDom.window.document
  globalThis.location = homeDom.window.location
  globalThis.localStorage = homeDom.window.localStorage
  homeDom.window.localStorage.clear()
  homeDom.window.localStorage.setItem('lsb_base:__core:urlPoll', '0')
  const core = new Core()
  core.boot()
  core.shutdown()
}, { warmup: 5, minMs: QUICK ? 120 : 300, maxIters: 80 }))

rows.push(measure('Core.boot(topic1.html)', () => {
  globalThis.window = topicDom.window
  globalThis.document = topicDom.window.document
  globalThis.location = topicDom.window.location
  globalThis.localStorage = topicDom.window.localStorage
  topicDom.window.localStorage.clear()
  topicDom.window.localStorage.setItem('lsb_base:__core:urlPoll', '0')
  const core = new Core()
  core.boot()
  core.shutdown()
}, { warmup: 5, minMs: QUICK ? 120 : 300, maxIters: 80 }))

const baseline = COMPARE_FILE ? new Map(JSON.parse(readFileSync(resolve(COMPARE_FILE), 'utf8')).rows.map((r) => [r.name, r])) : null

console.log('')
if (baseline) {
  console.log('| Benchmark | Before mean | After mean | After p50 / p99 | Speedup |')
  console.log('|---|---:|---:|---:|---:|')
  const ratios = []
  for (const r of rows) {
    const b = baseline.get(r.name)
    const ratio = b && r.mean > 0 ? b.mean / r.mean : null
    if (ratio) ratios.push(ratio)
    console.log(`| \`${r.name}\` | ${b ? fmtUs(b.mean) : '—'} | ${fmtUs(r.mean)} | ${fmtUs(r.p50)} / ${fmtUs(r.p99)} | ${ratio ? `**${ratio.toFixed(2)}x**` : '—'} |`)
  }
  const geomean = ratios.length ? Math.exp(ratios.reduce((s, x) => s + Math.log(x), 0) / ratios.length) : 1
  console.log(`\nGeometric mean speedup: **${geomean.toFixed(2)}x** across ${ratios.length} base workloads (sink=${sink})`)
} else {
  console.log('| Benchmark | Mean | p50 | p99 | ops/sec |')
  console.log('|---|---:|---:|---:|---:|')
  for (const r of rows) {
    console.log(`| \`${r.name}\` | ${fmtUs(r.mean)} | ${fmtUs(r.p50)} | ${fmtUs(r.p99)} | ${r.ops.toFixed(0)} |`)
  }
}

if (JSON_OUT) {
  writeFileSync(resolve(JSON_OUT), JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, rows }, null, 2) + '\n')
}

homeDom.window.close()
topicDom.window.close()
mutDom.window.close()
process.exit(0)
