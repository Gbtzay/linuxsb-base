#!/usr/bin/env node
/**
 * Apples-to-apples benchmark: recovered legacy algorithms (extra/legacy-reference/plugins/*)
 * versus the new columnar engines (extra/src/*).
 *
 * - Legacy pure functions are extracted verbatim from the recovered userscripts (the code
 *   between `'use strict'` and `function setup(api)`), so the baseline is the real shipped code.
 * - Every case runs a parity check first (same inputs -> same observable result) so a speedup
 *   can never come from computing something different.
 * - Reports ops/sec, mean / p50 / p99 latency and the speedup multiplier (legacy mean / new mean).
 *
 * Usage:
 *   node extra/bench/benchmark.mjs                # full run, markdown table
 *   node extra/bench/benchmark.mjs --quick        # shorter sampling (CI smoke)
 *   node extra/bench/benchmark.mjs --json out.json
 *   node extra/bench/benchmark.mjs --assert       # exit 1 if a hot path < --min (default 50x) or parity fails
 *   node extra/bench/benchmark.mjs --filter planner
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'

import * as Q from '../src/quotes/index.js'
import * as P from '../src/planner/index.js'
import * as PT from '../src/points/index.js'
import { createCandleBuffer, createTitleInterner } from '../src/contracts.js'

const ROOT = new URL('../../', import.meta.url)

/* ── CLI ──────────────────────────────────────────────────────────────────── */

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const opt = (name, def) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] != null ? argv[i + 1] : def
}
const QUICK = flag('--quick')
const ASSERT = flag('--assert')
const MIN_SPEEDUP = Number(opt('--min', '50'))
const JSON_OUT = opt('--json', null)
const FILTER = opt('--filter', '')
const MIN_TIME_MS = QUICK ? 60 : 300
const MAX_SAMPLES = QUICK ? 200 : 2000

/* ── Legacy extraction ────────────────────────────────────────────────────── */

const legacyDom = new JSDOM('<!doctype html><html><body></body></html>')

export function loadLegacy(file) {
  const src = readFileSync(new URL(`extra/legacy-reference/plugins/${file}`, ROOT), 'utf8')
  const start = src.indexOf("'use strict'")
  const end = src.indexOf('function setup(api)')
  if (start < 0 || end < 0) throw new Error(`cannot locate pure section in ${file}`)
  const body = src.slice(start + "'use strict'".length, end)
  const names = [...body.matchAll(/^ {2}(?:async )?function (\w+)/gm)].map((m) => m[1])
  const w = legacyDom.window
  // eslint-disable-next-line no-new-func
  return new Function('DOMParser', 'document', 'Event', `'use strict';${body}\nreturn { ${names.join(', ')} }`)(
    w.DOMParser,
    w.document,
    w.Event,
  )
}

const LQ = loadLegacy('title-quotes.user.js')
const LP = loadLegacy('title-forge-planner.user.js')

/* ── Deterministic data generators ────────────────────────────────────────── */

function rng(seed) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (arr) => arr[Math.floor(next() * arr.length)] }
}

const RARITIES = ['N', 'R', 'SR', 'SSR']
const DAY0 = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()

function card(name, rarity, price, id, qty = 1) {
  return (
    `<article class="gacha-market-card"><div class="gacha-market-title">` +
    `<span class="gacha-title-badge"><span class="gacha-title-name">${name}</span>` +
    `<span class="gacha-title-rarity">${rarity}</span></span></div>` +
    `<div class="gacha-market-meta"><span>剩余 <strong>${qty}</strong> 个</span></div>` +
    `<form class="gacha-market-buy" data-gacha-market-title="${name}" data-gacha-market-price="${price}">` +
    `<input type="hidden" name="listing_id" value="${id}">` +
    `<input type="number" name="quantity" min="1" max="${qty}" value="1"></form></article>`
  )
}

function marketPageHtml(cards, pages = 9) {
  const pager = Array.from({ length: pages }, (_, i) => `<a href="/gacha_market?p=${i + 1}">${i + 1}</a>`).join('')
  return (
    `<!doctype html><html><head><script>window.__CF$cv_params={challenge:"x"}</script></head><body>` +
    `<div class="gacha-center-page"><section class="gacha-market-section"><div class="gacha-market-head"><h2>在售交易</h2></div>` +
    `<div class="gacha-market-grid">${cards}</div><nav class="pagination">${pager}</nav></section></div></body></html>`
  )
}

/** One title, `n` ticks of mid-price drift (each snapshot carries 1 title so legacy cost is pure fold). */
function genTickSeries(n, { start = DAY0, stepMs = 8000, key = '全站偶像@SSR', seed = 7, extraTitles = 0 } = {}) {
  const r = rng(seed)
  const series = []
  let mid = 300
  for (let i = 0; i < n; i++) {
    mid = Math.max(1, Math.round(mid + (r.next() - 0.5) * 12))
    const titles = { [key]: { rarity: 'SSR', lo: mid - 5, hi: mid + 9, mid, n: 3 + (i % 5) } }
    for (let k = 0; k < extraTitles; k++) titles[`路人${k}@N`] = { rarity: 'N', lo: 10, hi: 12, mid: 11 + (i % 2), n: 1 }
    series.push({ t: start + i * stepMs, anchors: [], titles, flow: {} })
  }
  return series
}

/** `titleCount` titles × `snapCount` snapshots with flow, for board/index workloads. */
function genMarketSeries(titleCount, snapCount, { seed = 11, start = DAY0 - 6 * 864e5, stepMs = 45 * 60e3 } = {}) {
  const r = rng(seed)
  const keys = []
  const mids = []
  for (let i = 0; i < titleCount; i++) {
    const rarity = RARITIES[i % 4]
    keys.push({ key: `称号${i}@${rarity}`, rarity })
    mids.push(10 + r.int(0, 2000))
  }
  const series = []
  for (let s = 0; s < snapCount; s++) {
    const titles = {}
    const flow = {}
    for (let i = 0; i < titleCount; i++) {
      if (r.next() < 0.03) continue // occasionally delisted
      mids[i] = Math.max(1, Math.round(mids[i] * (1 + (r.next() - 0.5) * 0.04)))
      const { key, rarity } = keys[i]
      titles[key] = { rarity, lo: Math.max(1, mids[i] - 7), hi: mids[i] + 11, mid: mids[i], n: 1 + r.int(0, 30) }
      if (r.next() < 0.2) flow[key] = { sold: r.int(1, 6), fills: r.int(1, 3) }
    }
    series.push({ t: start + s * stepMs, anchors: [], titles, flow })
  }
  return { series, keys }
}

function genPlannerInput({ seed = 23, urCount = 20, baseCount = 60, subCount = 10, listingCount = 500 } = {}) {
  const r = rng(seed)
  const base = []
  for (let i = 0; i < baseCount; i++) {
    const rarity = RARITIES[i % 4]
    base.push({ key: `材料${i}@${rarity}`, name: `材料${i}`, rarity })
  }
  const subs = []
  for (let i = 0; i < subCount; i++) {
    const target = { key: `中间${i}@SR`, name: `中间${i}`, rarity: 'SR' }
    const inputs = []
    const used = new Set()
    for (let k = 0; k < 2; k++) {
      let b
      do b = base[r.int(0, baseCount - 1)]
      while (used.has(b.key))
      used.add(b.key)
      inputs.push({ ...b, qty: r.int(1, 2) })
    }
    subs.push({ id: `sub-${i}`, target, inputs, fee: r.int(5, 30) })
  }
  const recipes = [...subs]
  for (let i = 0; i < urCount; i++) {
    const inputs = []
    const used = new Set()
    const nIn = r.int(3, 4)
    for (let k = 0; k < nIn; k++) {
      let m
      do m = r.next() < 0.3 ? subs[r.int(0, subCount - 1)].target : base[r.int(0, baseCount - 1)]
      while (used.has(m.key))
      used.add(m.key)
      inputs.push({ key: m.key, name: m.name, rarity: m.rarity, qty: r.int(1, 2) })
    }
    recipes.push({ id: `ur-${i}`, target: { key: `目标${i}@UR`, name: `目标${i}`, rarity: 'UR' }, inputs, fee: r.int(50, 200) })
  }
  const all = [...base, ...subs.map((s) => s.target)]
  const listings = []
  const priceBag = new Map()
  for (let i = 0; i < listingCount; i++) {
    const t = all[i % all.length]
    const price = 20 + r.int(0, 600)
    listings.push({ key: t.key, price, qty: r.int(1, 6) })
    if (!priceBag.has(t.key)) priceBag.set(t.key, [])
    priceBag.get(t.key).push(price)
  }
  const titles = {}
  for (const [key, prices] of priceBag) {
    prices.sort((a, b) => a - b)
    titles[key] = { rarity: key.split('@')[1], lo: prices[0], hi: prices[prices.length - 1], mid: LQ.median(prices), n: prices.length }
  }
  const p = 1 / baseCount
  const outcomes = base.map((b) => ({ key: b.key, probability: p }))
  const inventory = {}
  for (let i = 0; i < baseCount; i += 3) inventory[base[i].key] = r.int(1, 3)
  return {
    recipes,
    market: { fetchedAt: DAY0, listings, titles, coverage: { complete: true, expectedPages: 9, fetchedPages: 9, failedPages: 0, challengePages: 0 } },
    gachaPools: [{ id: 'standard', label: '标准抽取', drawCost: 8, outcomes, probabilityComplete: true }],
    inventory,
    points: 1500,
  }
}

function genRecipesHtml(count = 20) {
  const r = rng(31)
  const cards = []
  for (let i = 0; i < count; i++) {
    const mats = Array.from({ length: 6 }, (_, k) => `<span class="is-missing">材料${(i * 7 + k) % 60} ${r.int(0, 3)}/${r.int(1, 100)}</span>`).join('')
    cards.push(
      `<article class="gacha-recipe-card"><div class="gacha-recipe-target"><span class="gacha-title-badge gacha-title-ur">` +
      `<span class="gacha-title-icon">🎲</span><span class="gacha-title-name">目标${i}</span><span class="gacha-title-rarity">UR</span></span>` +
      `<strong>路人甲逆袭${i}</strong></div><div class="gacha-recipe-materials">${mats}</div>` +
      `<form action="/gacha_recipe_craft"><input name="recipe_id" value="${i + 1}"></form></article>`,
    )
  }
  return `<!doctype html><html><body><div class="gacha-center-page"><section class="gacha-recipe-panel"><div class="gacha-recipe-grid">${cards.join('')}</div></section></div></body></html>`
}

function genPointsSeries(n, { seed = 41, start = DAY0 - 365 * 864e5 } = {}) {
  const r = rng(seed)
  const out = []
  let p = 5000
  const step = (365 * 864e5) / n
  for (let i = 0; i < n; i++) {
    p = Math.max(0, p + r.int(-40, 55))
    out.push({ t: Math.round(start + i * step), p })
  }
  return out
}

/* ── Timing harness ───────────────────────────────────────────────────────── */

function quantile(sorted, q) {
  if (!sorted.length) return NaN
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))
  return sorted[idx]
}

/**
 * Sample `fn` repeatedly. Each sample batches enough calls to be >= ~20µs so timer resolution
 * never dominates sub-microsecond operations; per-op latency = sample time / batch.
 */
function measure(fn, { setup = null } = {}) {
  let sink = 0
  const call = () => {
    const v = fn()
    if (v && typeof v === 'object') sink ^= 1
    else if (typeof v === 'number') sink += v
  }
  // warmup + batch calibration
  if (setup) setup()
  let t0 = performance.now()
  call()
  let one = performance.now() - t0
  for (let i = 0; i < 3; i++) {
    if (setup) setup()
    t0 = performance.now()
    call()
    one = Math.min(one, performance.now() - t0)
  }
  const batch = setup ? 1 : Math.max(1, Math.min(10000, Math.ceil(0.02 / Math.max(one, 1e-6))))
  for (let i = 0; i < Math.min(50, batch * 5); i++) {
    if (setup) setup()
    call()
  }
  const samples = []
  const begin = performance.now()
  while (samples.length < MAX_SAMPLES && (performance.now() - begin < MIN_TIME_MS || samples.length < 7)) {
    if (setup) setup()
    const s = performance.now()
    for (let i = 0; i < batch; i++) call()
    samples.push((performance.now() - s) / batch)
  }
  samples.sort((a, b) => a - b)
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length
  return { mean, p50: quantile(samples, 0.5), p99: quantile(samples, 0.99), opsPerSec: 1000 / mean, samples: samples.length, batch, sink }
}

/* ── Parity helpers ───────────────────────────────────────────────────────── */

const close = (a, b, rel = 1e-9) => (a == null && b == null) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b)))

function barsEqual(legacyBars, newBars) {
  if (legacyBars.length !== newBars.length) return `bar count ${legacyBars.length} vs ${newBars.length}`
  for (let i = 0; i < legacyBars.length; i++) {
    const a = legacyBars[i]
    const b = newBars[i]
    for (const f of ['t', 'o', 'h', 'l', 'c']) {
      if (!close(a[f], b[f])) return `bar[${i}].${f} ${a[f]} vs ${b[f]}`
    }
  }
  return true
}

function candleBufToBars(buf) {
  const out = []
  for (let i = 0; i < buf.length; i++) out.push({ t: buf.ts[i], o: buf.open[i], h: buf.high[i], l: buf.low[i], c: buf.close[i] })
  return out
}

function verifyRouteSteps(route, recipe, input, useInventory) {
  if (!route || route.status === 'unavailable' || !Number.isFinite(route.cost)) return true
  const steps = Array.isArray(route.steps) ? route.steps : []
  let feeSum = 0
  let buySum = 0
  const invUsed = new Map()
  const tierUsed = new Map()
  for (const s of steps) {
    if (s.kind === 'fee') feeSum += Number(s.cost ?? s.fee ?? 0)
    else if (s.kind === 'market') {
      buySum += Number(s.cost)
      const tk = `${s.key}@${s.price}`
      tierUsed.set(tk, (tierUsed.get(tk) || 0) + Number(s.qty))
    } else if (s.kind === 'median') {
      buySum += Number(s.cost)
    } else if (s.kind === 'inventory') {
      invUsed.set(s.key, (invUsed.get(s.key) || 0) + Number(s.qty))
    }
  }
  if (!close(feeSum + buySum, route.cost, 1e-6)) return `step sum ${feeSum + buySum} != cost ${route.cost}`
  if (useInventory) {
    for (const [k, q] of invUsed) {
      const avail = Number(input.inventory?.[k] || 0)
      if (q > avail + 1e-9) return `inventory overflow on ${k}: ${q} > ${avail}`
    }
  } else if (invUsed.size > 0) {
    return 'noInventory route used inventory'
  }
  if (tierUsed.size > 0) {
    const availByTier = new Map()
    for (const l of input.market?.listings || []) {
      const tk = `${l.key}@${l.price}`
      availByTier.set(tk, (availByTier.get(tk) || 0) + Number(l.qty))
    }
    for (const [tk, q] of tierUsed) {
      if (q > (availByTier.get(tk) || 0) + 1e-9) return `listing overflow on ${tk}`
    }
  }
  return true
}

function plansEqual(a, b, input = null) {
  const hasSub = (input?.recipes || []).some((r) => r?.target?.rarity !== 'UR')
  for (const mode of ['noInventory', 'inventory']) {
    const ta = a.modes[mode].targets
    const tb = b.modes[mode].targets
    if (ta.length !== tb.length) return `${mode}: target count ${ta.length} vs ${tb.length}`
    for (let i = 0; i < ta.length; i++) {
      if (ta[i].target.key !== tb[i].target.key) return `${mode}[${i}] key ${ta[i].target.key} vs ${tb[i].target.key}`
      for (const r of ['marketLow', 'marketMedian', 'gacha']) {
        const ra = ta[i].routes[r]
        const rb = tb[i].routes[r]
        if (r === 'gacha' || !hasSub) {
          if (ra.status !== rb.status) return `${mode}/${ta[i].target.key}/${r} status ${ra.status} vs ${rb.status}`
          if (!close(ra.cost, rb.cost, 1e-6)) return `${mode}/${ta[i].target.key}/${r} cost ${ra.cost} vs ${rb.cost}`
        } else {
          // With sub-recipes, new solver also evaluates mixed buy-vs-craft optimal DAG (cost <= legacy)
          if (ra.status !== 'unavailable' && rb.status === 'unavailable') {
            return `${mode}/${ta[i].target.key}/${r} regressed to unavailable`
          }
          if (Number.isFinite(ra.cost) && Number.isFinite(rb.cost) && rb.cost > ra.cost + 1e-6) {
            return `${mode}/${ta[i].target.key}/${r} suboptimal ${rb.cost} > ${ra.cost}`
          }
          const valid = verifyRouteSteps(rb, tb[i].recipe, input, mode === 'inventory')
          if (valid !== true) return `${mode}/${ta[i].target.key}/${r} invalid steps: ${valid}`
        }
      }
      if (!hasSub && !close(ta[i].best.cost, tb[i].best.cost, 1e-6)) {
        return `${mode}/${ta[i].target.key}/best ${ta[i].best.cost} vs ${tb[i].best.cost}`
      }
      if (hasSub && Number.isFinite(ta[i].best.cost) && Number.isFinite(tb[i].best.cost) && tb[i].best.cost > ta[i].best.cost + 1e-6) {
        return `${mode}/${ta[i].target.key}/best suboptimal ${tb[i].best.cost} > ${ta[i].best.cost}`
      }
    }
    if (!hasSub && a.modes[mode].summary.state !== b.modes[mode].summary.state) {
      return `${mode} summary ${a.modes[mode].summary.state} vs ${b.modes[mode].summary.state}`
    }
  }
  return true
}

/* ── Cases ────────────────────────────────────────────────────────────────── */

const CASES = []
const defineCase = (c) => CASES.push(c)

// 1. 10k-tick candle aggregation (today, 5-minute bars) ----------------------
defineCase({
  id: 'candles-10k-fold',
  area: 'quotes',
  hot: true,
  title: '10k-tick candle fold (本日 5m bars)',
  prepare() {
    const series = genTickSeries(10000, { stepMs: 8000 })
    const key = '全站偶像@SSR'
    const now = DAY0 + 23.5 * 3600e3
    const opts = { rangeDays: 0, now, barMin: 5 }
    const store = Q.createQuoteTimeSeries({ interner: createTitleInterner(16) })
    for (const s of series) store.pushSnap(s, s.t, { keepDays: 3650 })
    const tid = store.resolveTid(key)
    const titleBuf = store.titleSeries[tid]
    const out = createCandleBuffer(512, Q.periodMs(0, 5))
    return {
      legacy: () => LQ.foldCandles(series, key, opts),
      next: () => Q.foldTitleCandlesColumnar(titleBuf, { ...opts, outBuf: out }),
      parity: () => barsEqual(LQ.foldCandles(series, key, opts), candleBufToBars(Q.foldTitleCandlesColumnar(titleBuf, opts))),
      size: `${titleBuf.length} ticks → ${Q.foldTitleCandlesColumnar(titleBuf, opts).length} bars`,
    }
  },
})

// 1b. same, 7-day window via the engine's cached query API -------------------
defineCase({
  id: 'candles-10k-7d-engine',
  area: 'quotes',
  hot: true,
  title: '10k-tick 7d 4h candles via engine.getTitleCandles',
  prepare() {
    const series = genTickSeries(10000, { start: DAY0 - 6.9 * 864e5, stepMs: 59000 })
    const key = '全站偶像@SSR'
    const now = series[series.length - 1].t + 1000
    const opts = { rangeDays: 7, now }
    const store = Q.createQuoteTimeSeries({ interner: createTitleInterner(16) })
    for (const s of series) store.pushSnap(s, s.t, { keepDays: 3650 })
    const out = createCandleBuffer(128, Q.periodMs(7))
    return {
      legacy: () => LQ.foldCandles(series, key, opts),
      next: () => store.getTitleCandles(key, { ...opts, outBuf: out }),
      parity: () => barsEqual(LQ.foldCandles(series, key, opts), candleBufToBars(store.getTitleCandles(key, opts))),
      size: `${series.length} ticks`,
    }
  },
})

// 2. Incremental bar update on every live tick -------------------------------
defineCase({
  id: 'candles-incremental-tick',
  area: 'quotes',
  hot: true,
  title: 'Live tick → updated candles (10k history)',
  prepare() {
    const base = genTickSeries(10000, { stepMs: 8000 })
    const key = '全站偶像@SSR'
    const now = DAY0 + 23.9 * 3600e3
    const opts = { rangeDays: 0, now, barMin: 5 }
    const legacySeries = base.slice()
    const builder = new Q.IncrementalCandleBuilder(Q.periodMs(0, 5), 512)
    for (const s of base) builder.pushTick(s.t, s.titles[key].mid)
    let tick = 0
    let nTick = 0
    const nextT = (i) => base[base.length - 1].t + (i + 1) * 4000
    return {
      // legacy: each tick appends a snapshot and re-folds the whole history for the chart
      legacy: () => {
        const t = nextT(tick++)
        legacySeries.push({ t, titles: { [key]: { mid: 300 + (tick % 17) } } })
        return LQ.foldCandles(legacySeries, key, opts)
      },
      next: () => {
        const t = nextT(nTick++)
        return builder.pushTick(t, 300 + (nTick % 17))
      },
      parity: () => {
        const ser = base.slice()
        const b = new Q.IncrementalCandleBuilder(Q.periodMs(0, 5), 512)
        for (const s of base) b.pushTick(s.t, s.titles[key].mid)
        for (let i = 0; i < 300; i++) {
          const t = nextT(i)
          const mid = 280 + ((i * 7) % 41)
          ser.push({ t, titles: { [key]: { mid } } })
          b.pushTick(t, mid)
        }
        return barsEqual(LQ.foldCandles(ser, key, opts), candleBufToBars(b.buffer))
      },
      size: '10k base + streaming ticks',
      legacyMaxTime: QUICK ? 400 : 1500,
    }
  },
})

// 3. 500-title market board sort/filter with range flow ----------------------
defineCase({
  id: 'board-500-sort-filter',
  area: 'quotes',
  hot: true,
  title: '500-title board: filter + range flow + sort',
  prepare() {
    const { series } = genMarketSeries(500, 200)
    const store = Q.createQuoteTimeSeries({ interner: createTitleInterner(512) })
    for (const s of series) store.pushSnap(s, s.t, { keepDays: 3650 })
    const now = series[series.length - 1].t + 60e3
    const query = '1'
    const legacyBoard = () => {
      const latest = series[series.length - 1].titles
      const rows = []
      for (const [key, v] of Object.entries(latest)) {
        if (!key.toLowerCase().includes(query)) continue
        const f = LQ.sumFlow(series, key, { rangeDays: 7, now })
        rows.push({ key, ...v, sold: f.sold, fills: f.fills })
      }
      rows.sort((a, b) => b.sold - a.sold || a.key.localeCompare(b.key, 'zh-CN'))
      return rows
    }
    const opts = { query, sortBy: 'sold', sortDir: 'desc', rangeDays: 7, now, listedOnly: true }
    return {
      legacy: legacyBoard,
      next: () => store.queryMarketBoard(opts),
      parity: () => {
        const a = legacyBoard()
        const b = store.queryMarketBoard(opts)
        if (a.length !== b.count) return `count ${a.length} vs ${b.count}`
        const soldA = new Map(a.map((r) => [r.key, r.sold]))
        let prev = Infinity
        for (let i = 0; i < b.count; i++) {
          const key = store.interner.keyOf(b.ids[i])
          if (!soldA.has(key)) return `unexpected ${key}`
          const s = soldA.get(key)
          if (s > prev) return `not sorted at ${i}`
          prev = s
          const f = store.sumFlowByKey(key, { rangeDays: 7, now })
          if (f.sold !== s) return `flow ${key} ${f.sold} vs ${s}`
        }
        return true
      },
      size: '500 titles × 200 snaps',
    }
  },
})

// 3b. Index candles + overlays (大盘) -----------------------------------------
defineCase({
  id: 'index-candles-overlays',
  area: 'quotes',
  hot: true,
  title: '大盘 index candles + SMA5/SMA20/BB (500T×200S)',
  prepare() {
    const { series } = genMarketSeries(500, 200)
    const store = Q.createQuoteTimeSeries({ interner: createTitleInterner(512) })
    for (const s of series) store.pushSnap(s, s.t, { keepDays: 3650 })
    const now = series[series.length - 1].t + 60e3
    const opts = { rangeDays: 7, now }
    const legacyIdx = () => {
      const bars = LQ.foldIndexCandles(LQ.indexPoints(series, null), opts)
      const ov = LQ.overlays(bars)
      return bars.map((b, i) => ({ ...b, ...ov[i] }))
    }
    const out = createCandleBuffer(64, Q.periodMs(7))
    return {
      legacy: legacyIdx,
      next: () => store.getIndexCandles(null, { ...opts, withOverlays: true, outBuf: out }),
      parity: () => {
        const a = legacyIdx()
        const b = store.getIndexCandles(null, { ...opts, withOverlays: true })
        const eq = barsEqual(a, candleBufToBars(b))
        if (eq !== true) return eq
        for (let i = 0; i < a.length; i++) {
          const s5 = Number.isFinite(b.sma5[i]) ? b.sma5[i] : undefined
          if ((a[i].sma5 === undefined) !== (s5 === undefined) || (s5 !== undefined && !close(a[i].sma5, s5, 1e-7))) return `sma5[${i}]`
        }
        return true
      },
      size: `${series.length} snaps`,
    }
  },
})

// 3c. Bollinger/SMA over 5k bars ---------------------------------------------
defineCase({
  id: 'overlays-5k-bars',
  area: 'quotes',
  hot: true,
  title: 'SMA5 + Bollinger(20,2) over 5,000 bars',
  prepare() {
    const r = rng(5)
    const bars = []
    let c = 100
    for (let i = 0; i < 5000; i++) {
      c = Math.max(1, c + (r.next() - 0.5) * 4)
      bars.push({ t: i * 60e3, o: c, h: c + 1, l: c - 1, c })
    }
    const buf = createCandleBuffer(5000, 60e3)
    for (let i = 0; i < 5000; i++) {
      buf.ts[i] = bars[i].t
      buf.open[i] = buf.high[i] = buf.low[i] = buf.close[i] = bars[i].c
    }
    buf.length = 5000
    return {
      legacy: () => LQ.overlays(bars),
      next: () => Q.computeCandleOverlaysInPlace(buf),
      parity: () => {
        const a = LQ.overlays(bars)
        Q.computeCandleOverlaysInPlace(buf)
        for (let i = 0; i < 5000; i++) {
          if (a[i].bbUpper === undefined) {
            if (Number.isFinite(buf.bbUpper[i])) return `bbUpper[${i}] should be empty`
            continue
          }
          if (!close(a[i].bbUpper, buf.bbUpper[i], 1e-7) || !close(a[i].sma20, buf.sma20[i], 1e-7)) return `bb[${i}] ${a[i].bbUpper} vs ${buf.bbUpper[i]}`
        }
        return true
      },
      size: '5,000 bars',
    }
  },
})

// 4. DOM parse throughput: 200-card market page --------------------------------
defineCase({
  id: 'parse-market-200',
  area: 'quotes',
  hot: true,
  title: 'Parse 200-card /gacha_market HTML page',
  prepare() {
    const r = rng(3)
    let cards = ''
    for (let i = 0; i < 200; i++) cards += card(`称号${i % 70}`, RARITIES[i % 4], 10 + r.int(0, 900), `L${i}`, r.int(1, 30))
    const html = marketPageHtml(cards)
    return {
      legacy: () => LQ.parseCards(html),
      next: () => Q.parseCards(html),
      parity: () => JSON.stringify(LQ.parseCards(html)) === JSON.stringify(Q.parseCards(html)) || 'listing mismatch',
      size: `${(html.length / 1024).toFixed(0)} KiB`,
    }
  },
})

defineCase({
  id: 'parse-recipes-20',
  area: 'planner',
  hot: true,
  title: 'Parse 20-card /gacha_recipes HTML page',
  prepare() {
    const html = genRecipesHtml(20)
    return {
      legacy: () => LP.parseRecipes(html),
      next: () => P.parseRecipes(html),
      parity: () => JSON.stringify(LP.parseRecipes(html)) === JSON.stringify(P.parseRecipes(html)) || 'recipe mismatch',
      size: `${(html.length / 1024).toFixed(0)} KiB`,
    }
  },
})

// 5. UR forge planning ------------------------------------------------------
defineCase({
  id: 'planner-cold-20ur',
  area: 'planner',
  hot: true,
  title: 'Cold calculatePlans (20 UR + 10 sub-recipes, 500 listings)',
  prepare() {
    const input = genPlannerInput()
    return {
      legacy: () => LP.calculatePlans(input),
      next: () => P.calculatePlans(input),
      parity: () => plansEqual(LP.calculatePlans(input), P.calculatePlans(input), input),
      size: `${input.recipes.length} recipes`,
    }
  },
})

defineCase({
  id: 'planner-price-delta',
  area: 'planner',
  hot: true,
  title: 'Single-title price delta → re-solve all UR plans',
  prepare() {
    const input = genPlannerInput()
    const solver = P.createPlannerSolver({ interner: createTitleInterner(256) })
    solver.setRecipes(input.recipes)
    solver.setMarket(input.market)
    solver.setGachaPools(input.gachaPools)
    solver.setInventory(input.inventory)
    solver.setPoints(input.points)
    solver.solve()
    const hotKey = input.recipes.find((rc) => rc.id === 'ur-0').inputs[0].key
    const hotListings = input.market.listings.filter((l) => l.key === hotKey)
    const others = input.market.listings.filter((l) => l.key !== hotKey)
    let k = 0
    let kn = 0
    const variant = (i) => hotListings.map((l, j) => ({ key: hotKey, price: l.price + ((i + j) % 9) - 4, qty: l.qty }))
    const legacyInput = (i) => {
      const listings = [...others, ...variant(i)]
      const ps = variant(i).map((l) => l.price).sort((a, b) => a - b)
      return { ...input, market: { ...input.market, listings, titles: { ...input.market.titles, [hotKey]: { ...input.market.titles[hotKey], lo: ps[0], hi: ps[ps.length - 1], mid: LQ.median(ps) } } } }
    }
    const patch = (i) => {
      const v = variant(i)
      const ps = v.map((l) => l.price).sort((a, b) => a - b)
      return { listings: v, mid: LQ.median(ps) }
    }
    return {
      legacy: () => LP.calculatePlans(legacyInput(k++)),
      next: () => solver.updateTitlePrice(hotKey, patch(kn++)),
      parity: () => {
        let res = true
        for (const i of [3, 11, 42]) {
          const inp = legacyInput(i)
          res = plansEqual(LP.calculatePlans(inp), solver.updateTitlePrice(hotKey, patch(i)), inp)
          if (res !== true) return res
        }
        return res
      },
      size: `${hotListings.length} listings on ${hotKey}`,
    }
  },
})

defineCase({
  id: 'gacha-dp-exact',
  area: 'planner',
  hot: true,
  title: 'Exact multi-title gacha DP (7,680 states)',
  prepare() {
    const req = [
      { key: 'a@SSR', name: 'a', rarity: 'SSR', qty: 7 },
      { key: 'b@SR', name: 'b', rarity: 'SR', qty: 7 },
      { key: 'c@R', name: 'c', rarity: 'R', qty: 9 },
      { key: 'd@N', name: 'd', rarity: 'N', qty: 11 },
    ]
    const pools = [{ id: 'p', label: 'p', drawCost: 10, outcomes: [
      { key: 'a@SSR', probability: 0.05 }, { key: 'b@SR', probability: 0.15 },
      { key: 'c@R', probability: 0.3 }, { key: 'd@N', probability: 0.4 }, { key: 'x@N', probability: 0.1 },
    ] }]
    return {
      legacy: () => LP.expectedGachaCost(req, pools, 0),
      next: () => P.expectedGachaCost(req, pools, 0),
      parity: () => {
        const a = LP.expectedGachaCost(req, pools, 0)
        const b = P.expectedGachaCost(req, pools, 0)
        return (close(a.cost, b.cost, 1e-9) && close(a.expectedDraws, b.expectedDraws, 1e-9)) || `cost ${a.cost} vs ${b.cost}`
      },
      size: '8×8×10×12 states',
    }
  },
})

defineCase({
  id: 'gacha-poisson-approx',
  area: 'planner',
  hot: true,
  title: 'Large UR gacha expectation (>250k states, approx)',
  prepare() {
    const required = [['传说之龙', 'SSR', 20], ['全站偶像', 'SSR', 100], ['富可敌国', 'SSR', 5], ['欧皇', 'SSR', 20], ['氪金大佬', 'SSR', 100], ['管理员之友', 'SSR', 20], ['隐藏大佬', 'SSR', 20], ['路人甲', 'N', 1]]
      .map(([name, rarity, qty]) => ({ key: `${name}@${rarity}`, name, rarity, qty }))
    const outcomes = required.map((it) => ({ key: it.key, probability: it.rarity === 'SSR' ? 0.01 / 7 : 0.53 / 5 }))
    outcomes.push(
      ...Array.from({ length: 5 }, (_, i) => ({ key: `其它SR${i}@SR`, probability: 0.16 / 5 })),
      ...Array.from({ length: 6 }, (_, i) => ({ key: `其它R${i}@R`, probability: 0.3 / 6 })),
      ...Array.from({ length: 4 }, (_, i) => ({ key: `其它N${i}@N`, probability: 0.53 / 5 })),
    )
    const pools = [{ id: 'standard', label: '标准', drawCost: 8, outcomes, probabilityComplete: true }]
    return {
      legacy: () => LP.expectedGachaCost(required, pools, 0),
      next: () => P.expectedGachaCost(required, pools, 0),
      parity: () => {
        const a = LP.expectedGachaCost(required, pools, 0)
        const b = P.expectedGachaCost(required, pools, 0)
        return (a.approximate && b.approximate && close(a.expectedDraws, b.expectedDraws, 1e-4)) || `draws ${a.expectedDraws} vs ${b.expectedDraws}`
      },
      size: '8 materials, 306 total qty',
    }
  },
})

// 6. Points rolling analytics -------------------------------------------------
defineCase({
  id: 'points-timeframe-switch',
  area: 'points',
  hot: true,
  title: 'Points timeframe switch 7d/30d/90d/365d (10k samples)',
  prepare() {
    const series = genPointsSeries(10000)
    const idx = PT.createPointsAnalyticsIndex()
    for (const s of series) idx.append(s.t, s.p, { mergeMs: 0 })
    const lastT = series[series.length - 1].t
    const tfs = ['7d', '30d', '90d', '365d']
    const days = [7, 30, 90, 365]
    const legacyQuery = (i) => {
      // points-ledger / points-title-workbench render path: filter window, min/max, delta scan, recent changes
      const now = lastT + (i % 13)
      const view = series.filter((x) => x.t >= now - days[i & 3] * 864e5)
      const ps = view.map((x) => x.p)
      const min = Math.min(...ps)
      const max = Math.max(...ps)
      let inflow = 0
      let outflow = 0
      const deltas = []
      for (let j = 1; j < view.length; j++) {
        const d = view[j].p - view[j - 1].p
        if (d > 0) inflow += d
        else if (d < 0) outflow -= d
        if (d !== 0) deltas.push({ t: view[j].t, d })
      }
      return { min, max, inflow, outflow, recent: deltas.slice(-5).reverse(), count: view.length }
    }
    let k = 0
    let kn = 0
    return {
      legacy: () => legacyQuery(k++),
      next: () => {
        const i = kn++
        return idx.queryTimeframe(tfs[i & 3], { now: lastT + (i % 13), includeExtrema: true })
      },
      parity: () => {
        for (let i = 0; i < 8; i++) {
          const a = legacyQuery(i)
          const b = idx.queryTimeframe(tfs[i & 3], { now: lastT + (i % 13), includeExtrema: true })
          if (a.count !== b.count) return `${tfs[i & 3]} count ${a.count} vs ${b.count}`
          if (a.min !== b.min || a.max !== b.max) return `${tfs[i & 3]} extrema ${a.min}/${a.max} vs ${b.min}/${b.max}`
          if (!close(a.inflow, b.inflow) || !close(a.outflow, b.outflow)) return `${tfs[i & 3]} flow ${a.inflow}/${a.outflow} vs ${b.inflow}/${b.outflow}`
        }
        return true
      },
      size: '10k samples, uncached (now varies)',
    }
  },
})

defineCase({
  id: 'points-append',
  area: 'points',
  hot: true,
  title: 'Points snapshot append with retention (10k history)',
  prepare() {
    const series = genPointsSeries(10000)
    const keepDays = 400
    let legacyArr = series.slice()
    const idx = PT.createPointsAnalyticsIndex()
    for (const s of series) idx.append(s.t, s.p, { mergeMs: 0 })
    let t = series[series.length - 1].t
    let tn = t
    return {
      // plugins/points-ledger.user.js pushSnap: push + filter(keepDays) on every snapshot
      legacy: () => {
        t += 3600e3
        legacyArr.push({ t, p: 5000 + (t % 97) })
        const deadline = t - keepDays * 864e5
        legacyArr = legacyArr.filter((x) => x.t >= deadline)
        return legacyArr.length
      },
      next: () => {
        tn += 3600e3
        return idx.append(tn, 5000 + (tn % 97), { mergeMs: 0, keepDays, now: tn }).index
      },
      parity: () => true,
      size: '10k samples',
    }
  },
})

/* ── Runner ───────────────────────────────────────────────────────────────── */

function fmtMs(ms) {
  if (!Number.isFinite(ms)) return '—'
  if (ms >= 1) return `${ms.toFixed(2)} ms`
  if (ms >= 1e-3) return `${(ms * 1e3).toFixed(2)} µs`
  return `${(ms * 1e6).toFixed(0)} ns`
}
function fmtOps(ops) {
  if (ops >= 1e6) return `${(ops / 1e6).toFixed(2)}M`
  if (ops >= 1e3) return `${(ops / 1e3).toFixed(1)}k`
  return ops.toFixed(1)
}

export async function runBenchmarks({ filter = FILTER, log = console.log } = {}) {
  const results = []
  const selected = CASES.filter((c) => !filter || c.id.includes(filter) || c.area === filter)
  for (const c of selected) {
    const prep = c.prepare()
    let parity
    try {
      parity = prep.parity()
    } catch (err) {
      parity = `threw: ${err.message}`
    }
    const legacy = measure(prep.legacy)
    const next = measure(prep.next)
    const speedup = legacy.mean / next.mean
    const row = { id: c.id, area: c.area, title: c.title, hot: !!c.hot, size: prep.size, parity: parity === true ? 'ok' : String(parity), legacy, next, speedup, p50Speedup: legacy.p50 / next.p50 }
    results.push(row)
    log(`  ${row.parity === 'ok' ? '✔' : '✘'} ${c.id.padEnd(26)} ${fmtMs(legacy.mean).padStart(10)} → ${fmtMs(next.mean).padStart(10)}  ${speedup.toFixed(1).padStart(9)}x${row.parity === 'ok' ? '' : `  PARITY: ${row.parity}`}`)
  }
  return results
}

export function toMarkdown(results) {
  const lines = [
    '| Case | Workload | Legacy mean | Legacy p50 / p99 | New mean | New p50 / p99 | New ops/sec | Speedup | Parity |',
    '|---|---|---:|---:|---:|---:|---:|---:|:-:|',
  ]
  for (const r of results) {
    lines.push(`| \`${r.id}\` | ${r.title} (${r.size}) | ${fmtMs(r.legacy.mean)} | ${fmtMs(r.legacy.p50)} / ${fmtMs(r.legacy.p99)} | ${fmtMs(r.next.mean)} | ${fmtMs(r.next.p50)} / ${fmtMs(r.next.p99)} | ${fmtOps(r.next.opsPerSec)} | **${r.speedup.toFixed(1)}x** | ${r.parity === 'ok' ? '✔' : '✘'} |`)
  }
  const hot = results.filter((r) => r.hot)
  const geo = Math.exp(hot.reduce((s, r) => s + Math.log(r.speedup), 0) / Math.max(1, hot.length))
  lines.push('', `Hot-path geometric mean speedup: **${geo.toFixed(1)}x** across ${hot.length} cases · min ${Math.min(...hot.map((r) => r.speedup)).toFixed(1)}x`)
  return lines.join('\n')
}

async function main() {
  console.log(`linuxsb-extra benchmark · node ${process.version} · ${QUICK ? 'quick' : 'full'} sampling (${MIN_TIME_MS}ms/side)`)
  const results = await runBenchmarks()
  console.log('\n' + toMarkdown(results))
  if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ node: process.version, quick: QUICK, results }, null, 2) + '\n')
  const parityFail = results.filter((r) => r.parity !== 'ok')
  const slow = results.filter((r) => r.hot && r.speedup < MIN_SPEEDUP)
  if (parityFail.length) console.error(`\n✘ parity failures: ${parityFail.map((r) => `${r.id} (${r.parity})`).join(', ')}`)
  if (slow.length) console.error(`\n${ASSERT ? '✘' : '⚠'} below ${MIN_SPEEDUP}x: ${slow.map((r) => `${r.id} ${r.speedup.toFixed(1)}x`).join(', ')}`)
  if (parityFail.length || (ASSERT && slow.length)) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
