/**
 * Comprehensive unit, integration, and deterministic property tests for the
 * 100x Market Quotes, Candles & Float Engine (`extra/src/quotes/*` + `dist/linuxsb-extra.user.js`).
 */
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

import * as Q from '../extra/src/quotes/index.js'
import {
  EXTRA_PLUGIN_ID,
  createCandleBuffer,
  createTitleInterner,
} from '../extra/src/contracts.js'
import {
  appendQuotesDelta,
  decodeQuotesPack,
  encodeQuotesDelta,
  encodeQuotesPack,
} from '../extra/src/core/storage.js'

const baseCode = readFileSync(new URL('../dist/linuxsb-base.user.js', import.meta.url), 'utf8')
const extraCode = readFileSync(new URL('../dist/linuxsb-extra.user.js', import.meta.url), 'utf8')
const homeHtml = readFileSync(new URL('./fixtures/home.html', import.meta.url), 'utf8')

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

function marketPage(cardsHtml, extra = '', heading = '在售交易') {
  return (
    `<div class="gacha-center-page"><section class="gacha-market-section">` +
    `<div class="gacha-market-head"><h2>${heading}</h2></div>` +
    `<div class="gacha-market-grid">${cardsHtml}</div>${extra}</section></div>`
  )
}

function pager(max, query = '') {
  const q = query ? `${query}&` : ''
  const links = Array.from({ length: max }, (_, i) => {
    const p = i + 1
    return `<a href="/gacha_market?${q}p=${p}">${p}</a>`
  }).join('')
  return `<nav class="pagination">${links}</nav>`
}

function setPageHidden(w, hidden) {
  Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => hidden })
  Object.defineProperty(w.document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  })
}

async function bootExtra({
  url = 'https://linux.sb/',
  preload = {},
  htmlFor = '<html><body></body></html>',
  pageHtml = null,
} = {}) {
  const html = pageHtml ?? (url.includes('gacha_market')
    ? homeHtml.replace('</body>', `${marketPage('')}</body>`)
    : homeHtml)
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' })
  activeDoms.add(dom)
  const w = dom.window
  w.unsafeWindow = w
  w.scrollTo = () => {}
  w.requestAnimationFrame = (fn) => w.setTimeout(() => fn(Date.now()), 0)
  w.cancelAnimationFrame = (id) => w.clearTimeout(id)
  w.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10))
  w.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
  for (const [k, v] of Object.entries(preload)) w.localStorage.setItem(k, JSON.stringify(v))
  setPageHidden(w, false)

  const calls = []
  w.fetch = async (target, init = {}) => {
    const href = String(target)
    calls.push({ href, method: (init.method || 'GET').toUpperCase() })
    const body = typeof htmlFor === 'function' ? await htmlFor(href) : htmlFor
    return { status: 200, ok: true, url: href, text: async () => body }
  }

  w.eval(baseCode)
  w.eval(extraCode)
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms))
  await tick(50)
  const dbg = await w.LSB.bus.request('title-quotes:debug')
  const extraDbg = await w.LSB.bus.request('extra-workbench:debug')
  return { dom, w, tick, calls, dbg, extraDbg }
}

function plain(v) {
  return JSON.parse(JSON.stringify(v))
}

/* ── 1. Pure Parser, Listing Fold & Order Book ───────────────────────────── */

test('行情解析：parseCards / foldTitles / median / mergeListings / parsePageCount 完整语义', () => {
  const html =
    card('全站偶像', 'SSR', 260, '1', 9) +
    card('全站偶像', 'SSR', 300, '2', 1) +
    card('全站偶像', 'SSR', 298, '3', 2)
  const listings = Q.parseCards(html)
  assert.equal(listings.length, 3)
  const titles = Q.foldTitles(listings)
  assert.deepEqual(titles['全站偶像@SSR'], { rarity: 'SSR', lo: 260, hi: 300, mid: 298, n: 12 })
  assert.equal(Q.median([1, 2, 3, 4]), 3)
  assert.equal(Q.median([10]), 10)
  assert.equal(Q.median([]), 0)

  // asc + desc listing_id dedupe
  const cheap = Q.parseCards(card('全站偶像', 'SSR', 260, '10') + card('氪金大佬', 'SSR', 233, '11'))
  const dear = Q.parseCards(card('全站偶像', 'SSR', 500, '90') + card('氪金大佬', 'SSR', 588, '91') + card('全站偶像', 'SSR', 260, '10'))
  const merged = Q.mergeListings([cheap, dear])
  assert.equal(merged.length, 4)
  const folded = Q.foldTitles(merged)
  assert.equal(folded['全站偶像@SSR'].lo, 260)
  assert.equal(folded['全站偶像@SSR'].hi, 500)
  assert.equal(folded['氪金大佬@SSR'].lo, 233)
  assert.equal(folded['氪金大佬@SSR'].hi, 588)

  // Page count cap & normal CF script is NOT challenge
  assert.equal(Q.parsePageCount(marketPage(card('路人甲', 'N', 10, 'a'), pager(9))), 9)
  assert.equal(Q.parsePageCount(marketPage(card('路人甲', 'N', 10, 'a'), pager(99))), 40)
  const normalCfHtml = `<html><body>${marketPage(card('路人甲', 'N', 10, 'ok'))}<script>window.__CF$cv_params={challenge:"challenge-platform"};</script></body></html>`
  assert.equal(Q.isChallengePage(normalCfHtml), false)
  assert.equal(Q.isChallengePage('<html><body>Checking your browser before accessing - Cloudflare challenge</body></html>'), true)
})

test('行情解析：HTML 扫描器与 JSDOM Document 解析结果完全一致', () => {
  const html = marketPage(
    card('全站偶像', 'SSR', 260, '1', 9) +
    card('隐藏大佬', 'SSR', 888, '2', 2) +
    card('吃瓜群众', 'N', 15, '3', 4),
    pager(5),
  )
  const dom = new JSDOM(html)
  activeDoms.add(dom)
  assert.deepEqual(Q.parseCards(html), Q.parseCards(dom.window.document))
  assert.equal(Q.parsePageCount(html), Q.parsePageCount(dom.window.document))
  assert.equal(Q.isChallengePage(html), Q.isChallengePage(dom.window.document))
})

/* ── 2. Flow Estimation & Prefix Sum ─────────────────────────────────────── */

test('成交估量：diffBook / estimateFlow / sumFlow / 3 小时过期保护', () => {
  const key = '全站偶像@SSR'
  const L = (id, qty) => ({ id, name: '全站偶像', rarity: 'SSR', price: 260, qty })
  const drop = Q.diffBook(Q.bookFromListings([L('1', 5)]), [L('1', 3)])
  assert.deepEqual(drop[key], { sold: 2, fills: 1 })
  const gone = Q.diffBook(Q.bookFromListings([L('1', 4)]), [])
  assert.deepEqual(gone[key], { sold: 4, fills: 1 })
  assert.equal(Q.diffBook({}, [L('9', 8)])[key], undefined)
  const two = Q.diffBook(Q.bookFromListings([L('a', 2), L('b', 2)]), [L('a', 1), L('b', 1)])
  assert.deepEqual(two[key], { sold: 2, fills: 2 })
  const chunk = Q.diffBook(Q.bookFromListings([L('1', 9)]), [L('1', 4)])
  assert.deepEqual(chunk[key], { sold: 5, fills: 1 })

  const now = 1_700_000_000_000
  assert.equal(Object.keys(Q.estimateFlow(null, [L('1', 1)], now)).length, 0)
  const stale = { t: now - 3 * 3600e3 - 1, rows: Q.bookFromListings([L('1', 5)]) }
  assert.equal(Object.keys(Q.estimateFlow(stale, [L('1', 1)], now)).length, 0)
  const fresh = { t: now - 60e3, rows: Q.bookFromListings([L('1', 5)]) }
  assert.equal(Q.estimateFlow(fresh, [L('1', 1)], now)[key].sold, 4)

  const midDay = new Date()
  midDay.setHours(15, 0, 0, 0)
  const n = midDay.getTime()
  const series = [
    { t: n - 864e5, titles: { 'A@N': { mid: 1 } }, flow: { 'A@N': { sold: 9, fills: 9 } } },
    { t: n - 3600e3, titles: { 'A@N': { mid: 1, sold: 2, fills: 1 } } },
    { t: n - 60e3, flow: { 'A@N': { sold: 3, fills: 2 } } },
  ]
  assert.deepEqual(Q.sumFlow(series, 'A@N', { rangeDays: 0, now: n }), { sold: 5, fills: 3 })
  assert.deepEqual(Q.sumFlow(series, 'A@N', { rangeDays: 7, now: n }), { sold: 14, fills: 12 })
})

/* ── 3. Four Anchors, Candles, Index, Indicators & Movers ────────────────── */

test('四锚点：最高/中位偏上/中位偏下/最低，不足 4 个不硬凑，最高最低不进中位', () => {
  const listings = Q.parseCards(
    card('吃瓜群众', 'N', 20, 'a') +
    card('路人甲', 'N', 25, 'b') +
    card('万人迷', 'SR', 60, 'c') +
    card('全站偶像', 'SSR', 300, 'd') +
    card('隐藏大佬', 'SSR', 666, 'e'),
  )
  const anchors = Q.pickAnchors(listings, Q.foldTitles(listings))
  const by = Object.fromEntries(anchors.map((x) => [x.role, x]))
  assert.equal(by.hi.name, '隐藏大佬')
  assert.equal(by.hi.price, 666)
  assert.equal(by.lo.name, '吃瓜群众')
  assert.equal(by.lo.price, 20)
  assert.ok(by.midLo && by.midHi)
  for (const r of [by.midLo, by.midHi]) {
    assert.notEqual(r.name, '隐藏大佬')
    assert.notEqual(r.name, '吃瓜群众')
  }

  const few = Q.parseCards(card('萌新', 'N', 10, '1') + card('欧皇', 'SSR', 400, '2'))
  const fewA = Q.pickAnchors(few, Q.foldTitles(few))
  assert.equal(fewA.length, 2)
  assert.equal(fewA.some((x) => x.role === 'midHi' || x.role === 'midLo'), false)
})

test('K 线聚合：periodMs / rangeCutoff / barMin / 开接前收 / 跳过空桶 / 下架止补 / 本日不回退昨天', () => {
  assert.equal(Q.periodMs(0), 30 * 60e3)
  assert.equal(Q.periodMs(7), 4 * 3600e3)
  assert.equal(Q.periodMs(30), 864e5)
  assert.equal(Q.periodMs(90), 3 * 864e5)
  for (const m of [1, 5, 15, 30, 60]) assert.equal(Q.periodMs(0, m), m * 60e3)
  assert.equal(Q.periodMs(0, 7), 30 * 60e3)
  assert.equal(Q.periodMs(0, 'nope'), 30 * 60e3)
  assert.equal(Q.periodMs(7, 1), 4 * 3600e3)

  // Same bucket folds into 1 OHLC bar
  const t0 = 20 * 3600e3
  const key = '全站偶像@SSR'
  const q = (lo, hi, mid) => ({ [key]: { rarity: 'SSR', lo, hi, mid } })
  const oneBar = Q.foldCandles([
    { t: t0 + 100, titles: q(10, 30, 20) },
    { t: t0 + 1000, titles: q(8, 40, 25) },
    { t: t0 + 2000, titles: q(12, 28, 18) },
  ], key, { rangeDays: 7, now: t0 + 3600e3 - 1 })
  assert.equal(oneBar.length, 1)
  assert.deepEqual(oneBar[0], { t: t0, o: 20, h: 25, l: 18, c: 18 })

  // Next open chains from previous close
  const p = Q.periodMs(7)
  const chained = Q.foldCandles([
    { t: 12 * 3600e3 + 1, titles: { 'A@N': { lo: 9, hi: 11, mid: 10 } } },
    { t: 12 * 3600e3 + p + 1, titles: { 'A@N': { lo: 19, hi: 21, mid: 20 } } },
  ], 'A@N', { rangeDays: 7, now: 12 * 3600e3 + p + 10 })
  assert.equal(chained.length, 2)
  assert.equal(chained[1].o, 10)
  assert.equal(chained[1].c, 20)
  assert.equal(chained[1].h, 20)
  assert.equal(chained[1].l, 10)

  // Empty gap emits no phantom bar; delisted stops bars
  const delisted = Q.foldCandles([
    { t: 40 * 3600e3, titles: { 'A@N': { lo: 10, hi: 20, mid: 15 } } },
    { t: 42 * 3600e3, titles: { 'B@N': { lo: 1, hi: 2, mid: 1 } } },
  ], 'A@N', { rangeDays: 7, now: 44 * 3600e3 })
  assert.equal(delisted.some((b) => b.t >= 42 * 3600e3), false)

  // Today barMin=5 splits 6-min apart ticks, never falls back to yesterday
  const now = new Date()
  now.setHours(15, 10, 0, 0)
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const n = now.getTime()
  const todaySeries = [
    { t: start.getTime() - 3600e3, titles: { 'A@N': { lo: 1, hi: 3, mid: 9 } } },
    { t: n - 6 * 60e3, titles: { 'A@N': { lo: 1, hi: 3, mid: 20 } } },
    { t: n - 60e3, titles: { 'A@N': { lo: 1, hi: 3, mid: 22 } } },
  ]
  const bars30 = Q.foldCandles(todaySeries, 'A@N', { rangeDays: 0, now: n, barMin: 30 })
  const bars5 = Q.foldCandles(todaySeries, 'A@N', { rangeDays: 0, now: n, barMin: 5 })
  assert.equal(bars30.length, 1)
  assert.ok(bars5.length >= 2)
  assert.ok(bars5.every((b) => b.t >= start.getTime()))
  assert.equal(Q.rangeCutoff(0, n), start.getTime())
  assert.equal(Q.foldCandles([todaySeries[0]], 'A@N', { rangeDays: 0, now: n }).length, 0)
})

test('大盘指数、均线布林、涨跌榜与悬停提示：完整语义', () => {
  const idx = Q.snapshotIndex({
    'a@R': { rarity: 'R', mid: 10, lo: 10, hi: 10 },
    'b@R': { rarity: 'R', mid: 10, lo: 10, hi: 10 },
    'c@SSR': { rarity: 'SSR', mid: 100, lo: 100, hi: 100 },
  })
  assert.equal(idx.byRarity.R.mean, 10)
  assert.equal(idx.byRarity.R.n, 2)
  assert.equal(idx.byRarity.SSR.mean, 100)
  assert.equal(idx.overall, 40)
  assert.equal(Q.mean([]), null)
  assert.equal(Q.snapshotIndex({}).overall, null)

  // null = overall, '' = unknown rarity
  const ser = [
    { t: 1, titles: { 'a@R': { rarity: 'R', mid: 10 } } },
    { t: 2, titles: { 'u@': { rarity: '', mid: 5 } } },
  ]
  assert.deepEqual(Q.indexPoints(ser, 'SSR'), [])
  assert.equal(Q.indexPoints(ser, null).length, 2)
  assert.equal(Q.indexPoints(ser, '').length, 1)
  assert.equal(Q.indexPoints(ser, '')[0].mid, 5)

  // SMA & Bollinger population stdev
  const closes = [10, 12, 11, 13, 14]
  assert.equal(Q.sma(closes, 5)[3], null)
  assert.equal(Q.sma(closes, 5)[4], 12)
  assert.equal(Q.stdevPop([10, 10, 10, 10]), 0)
  assert.equal(Q.stdevPop([]), null)
  const bb20 = Q.bollinger(Array.from({ length: 20 }, () => 10), 20, 2)
  assert.equal(bb20.mid[19], 10)
  assert.equal(bb20.upper[19], 10)
  assert.equal(bb20.lower[19], 10)
  const ov = Q.overlays(closes.map((c, i) => ({ t: i, o: c, h: c, l: c, c })))
  assert.equal(ov[3].sma5, undefined)
  assert.equal(ov[4].sma5, 12)
  assert.equal(ov[4].sma20, undefined)

  // fmtBarTip multiline & today barMin window
  const t0 = Date.parse('2026-08-27T12:00:00')
  const tip5 = Q.fmtBarTip({ t: t0, o: 1, h: 2, l: 1, c: 2 }, 0, 5)
  assert.match(tip5, /12:00–12:05/)
  assert.match(tip5, /\n开 /)
  assert.doesNotMatch(tip5, /开[^\n]+高/)
  const tipOv = Q.fmtBarTip({ t: t0, o: 10, h: 12, l: 9, c: 11, sma5: 10.5, sma20: 10, bbUpper: 12, bbLower: 8 }, 7)
  assert.match(tipOv, /\n均5 10\.5/)
  assert.match(tipOv, /均20 10/)
  assert.match(tipOv, /上轨 12/)
  assert.match(tipOv, /下轨 8/)

  // movers: listed/delisted/base-0/flat/Top-10
  const m = Q.movers(
    { '旧@R': { rarity: 'R', mid: 12 }, '跌@R': { rarity: 'R', mid: 10 }, '零@R': { rarity: 'R', mid: 8 }, '平@R': { rarity: 'R', mid: 5 }, '新@SSR': { rarity: 'SSR', mid: 3 } },
    { '旧@R': { rarity: 'R', mid: 10 }, '跌@R': { rarity: 'R', mid: 20 }, '零@R': { rarity: 'R', mid: 0 }, '平@R': { rarity: 'R', mid: 5 } },
  )
  assert.equal(m.listed.length, 1)
  assert.equal(m.listed[0].key, '新@SSR')
  assert.equal(m.up[0].key, '旧@R')
  assert.ok(Math.abs(m.up[0].pct - 0.2) < 1e-9)
  assert.equal(m.down[0].key, '跌@R')
  assert.equal(m.up.some((x) => x.key === '平@R' || x.key === '零@R' || x.key === '新@SSR'), false)
  assert.equal(Q.fmtPct(0.082), '+8.2%')

  const manyBase = {}
  const manyNow = {}
  for (let i = 0; i < 12; i++) {
    manyBase[`涨${i}@R`] = { rarity: 'R', mid: 10 }
    manyNow[`涨${i}@R`] = { rarity: 'R', mid: 11 + i }
  }
  assert.equal(Q.movers(manyNow, manyBase).up.length, 10)

  // boardPair short vs range & emptyWindow
  const now = new Date()
  now.setHours(15, 0, 0, 0)
  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  const bpEmpty = Q.boardPair([{ t: dayStart.getTime() - 3600e3, titles: { '昨@R': { rarity: 'R', mid: 1 } } }], {
    rangeDays: 0, now: now.getTime(), mode: 'range',
  })
  assert.equal(bpEmpty.emptyWindow, true)
  assert.equal(bpEmpty.latest, null)
})

/* ── 4. Integration Tests via Built dist/linuxsb-extra.user.js ───────────── */

test('行情集成：12h 同签名合并但有成交估量仍强制留快照，市场 RPC 公开完整/部分覆盖', async () => {
  const { w, dbg } = await bootExtra()
  dbg.reset()
  const t0 = 1_700_000_000_000
  const listings = dbg.parseCards(card('萌新', 'N', 10, '1'))
  const titles = dbg.foldTitles(listings)
  const anchors = dbg.pickAnchors(listings, titles)
  assert.equal(dbg.pushSnap({ anchors, titles }, t0), true)
  assert.equal(dbg.pushSnap({ anchors, titles }, t0 + 3600e3), false)
  assert.equal(dbg.series().length, 1)
  assert.equal(dbg.series()[0].t, t0 + 3600e3)
  assert.equal(dbg.pushSnap({ anchors, titles }, t0 + 13 * 3600e3), true)
  assert.equal(dbg.series().length, 2)

  // n unchanged but listing_id rotated => flow traded => must push
  dbg.reset()
  const L = (id, qty, price = 260) => ({ id, name: '全站偶像', rarity: 'SSR', price, qty })
  dbg.ingestListings([L('old', 1)], t0)
  assert.equal(dbg.ingestListings([L('new', 1)], t0 + 60e3), true)
  const snaps = dbg.series()
  assert.equal(snaps[snaps.length - 1].flow['全站偶像@SSR'].fills, 1)
  assert.equal(snaps[snaps.length - 1].flow['全站偶像@SSR'].sold, 1)

  // market-data RPC contract (complete vs partial, no id field exposed)
  dbg.reset()
  dbg.ingestListings([
    { id: 'a', name: '路人甲', rarity: 'N', price: 10, qty: 36 },
    { id: 'b', name: '路人甲', rarity: 'N', price: 12, qty: 64 },
  ], t0, { expectedPages: 9, fetchedPages: 9, failedPages: 0, challengePages: 0 })
  const complete = await w.LSB.bus.request('title-quotes:market-data')
  assert.equal(complete.coverage.complete, true)
  assert.equal(complete.coverage.expectedPages, 9)
  assert.equal(Object.hasOwn(complete.listings[0], 'id'), false)

  dbg.ingestListings([{ id: 'a', name: '路人甲', rarity: 'N', price: 10, qty: 36 }], t0 + 1000, {
    expectedPages: 9, fetchedPages: 8, failedPages: 1, challengePages: 0,
  })
  const partial = await w.LSB.bus.request('title-quotes:market-data')
  assert.equal(partial.coverage.complete, false)
  assert.equal(partial.coverage.failedPages, 1)
})

test('行情集成：全分页翻页采集 + 单飞并发刷新去重 + 不发购买写请求', async () => {
  const page1 = marketPage(card('打酱油的', 'N', 6, '1'), pager(2))
  const page2 = marketPage(card('全站偶像', 'SSR', 260, '99') + card('隐藏大佬', 'SSR', 888, '100'), pager(2))
  let holdPage2 = false
  let enteredPage2, releasePage2
  const page2Started = new Promise((r) => { enteredPage2 = r })
  const page2Promise = new Promise((r) => { releasePage2 = r })

  const { w, calls, dbg } = await bootExtra({
    htmlFor: (href) => {
      const u = new URL(String(href), 'https://linux.sb')
      const p = Number(u.searchParams.get('p') || '1')
      if (holdPage2 && p === 2) {
        enteredPage2()
        return page2Promise
      }
      return `<html><body>${p >= 2 ? page2 : page1}</body></html>`
    },
  })

  // First refresh scrapes both pages
  await w.LSB.bus.request('title-quotes:refresh')
  const latest = dbg.series().at(-1)?.titles || {}
  assert.equal(latest['打酱油的@N']?.lo, 6)
  assert.equal(latest['全站偶像@SSR']?.lo, 260)
  assert.equal(latest['隐藏大佬@SSR']?.hi, 888)
  assert.equal(calls.some((c) => c.method === 'POST' || /gacha_market_buy/i.test(c.href)), false)

  // Single-flight dedupe while page 2 is inflight
  calls.length = 0
  holdPage2 = true
  const r1 = w.LSB.bus.request('title-quotes:refresh')
  await page2Started
  const r2 = w.LSB.bus.request('title-quotes:refresh')
  releasePage2(`<html><body>${page2}</body></html>`)
  const [one, two] = await Promise.all([r1, r2])
  assert.equal(one.coverage.complete, true)
  assert.equal(one.coverage.fetchedPages, 2)
  assert.deepEqual(plain(one), plain(two))
  assert.equal(calls.filter((c) => /[?&]p=1\b/.test(c.href)).length, 1)
  assert.equal(calls.filter((c) => /[?&]p=2\b/.test(c.href)).length, 1)
})

test('行情集成：轮询间隔、旧 intervalMin 迁移、在看心跳加速与隐藏页暂停', async () => {
  const { w, dbg, tick } = await bootExtra()
  assert.equal(dbg.intervalMs(), 30000)
  assert.equal(dbg.watching(), false)
  dbg.setWatchBeat({ t: Date.now(), id: 'tab-a' })
  assert.equal(dbg.watching(), true)
  assert.equal(dbg.intervalMs(), 10000)
  dbg.setWatchBeat({ t: Date.now() - 20000, id: 'tab-a' })
  assert.equal(dbg.watching(), false)
  assert.equal(dbg.intervalMs(), 30000)

  // Open float => watch beat active; hidden tab freezes beat; close clears own tabId only
  await dbg.openFloat()
  const t1 = dbg.watchBeat().t
  assert.ok(t1 > 0)
  setPageHidden(w, true)
  w.document.dispatchEvent(new w.Event('visibilitychange'))
  const frozen = dbg.watchBeat().t
  dbg.writeWatchBeat()
  assert.equal(dbg.watchBeat().t, frozen)
  await tick(10)
  setPageHidden(w, false)
  w.document.dispatchEvent(new w.Event('visibilitychange'))
  assert.ok(dbg.watchBeat().t > frozen)

  // Closing float does not wipe another tab's watch beat
  dbg.setWatchBeat({ t: Date.now(), id: 'other-tab' })
  dbg.closeFloat()
  assert.equal(dbg.watchBeat().id, 'other-tab')

  // Legacy intervalMin migration: 1 -> 30s default, custom 10 -> 600s, explicit 5s not slowed to 10s
  const oldDef = await bootExtra({ preload: { 'lsb_base:title-quotes:__config': { intervalMin: 1 } } })
  assert.equal(oldDef.dbg.intervalMs(), 30000)
  const customMin = await bootExtra({ preload: { 'lsb_base:title-quotes:__config': { intervalMin: 10 } } })
  assert.equal(customMin.dbg.intervalMs(), 600000)
  const fastSec = await bootExtra({ preload: { [`lsb_base:${EXTRA_PLUGIN_ID}:__config`]: { intervalSec: 5 } } })
  assert.equal(fastSec.dbg.intervalMs(), 5000)
  fastSec.dbg.setWatchBeat({ t: Date.now(), id: 'a' })
  assert.equal(fastSec.dbg.intervalMs(), 5000)
})

test('行情 UI：交易页内嵌（在售交易 & 在售列表）、浮窗收起/Esc/滚动截断、K线/折线/大盘切换与停用零残留', async () => {
  // Market embed before 「在售列表」
  const pageWithList = homeHtml.replace('</body>', `${marketPage(card('隐藏大佬', 'SSR', 666, 'e', 3), '', '在售列表')}</body>`)
  const mkt = await bootExtra({ url: 'https://linux.sb/gacha_market', pageHtml: pageWithList })
  const embed = mkt.w.document.querySelector('.lsb-title-quotes-embed')
  assert.ok(embed, '交易页应插入行情内嵌容器')
  const soldSec = [...mkt.w.document.querySelectorAll('.gacha-market-section')].find((s) => /在售列表/.test(s.textContent))
  assert.equal(embed.nextElementSibling, soldSec)
  const fold = embed.querySelector('details.lsb-title-quotes-fold')
  assert.ok(fold)
  assert.equal(fold.open, false)

  // Float widget interactions + Canvas chart metadata + Board/Movers jump
  const { w, dbg, tick } = await bootExtra()
  dbg.reset()
  const now = Date.now()
  const listings = dbg.parseCards(card('吃瓜群众', 'N', 20, 'a') + card('隐藏大佬', 'SSR', 666, 'e', 3))
  const titles = dbg.foldTitles(listings)
  const anchors = dbg.pickAnchors(listings, titles)
  for (let i = 0; i < 6; i++) {
    dbg.pushSnap({
      anchors,
      titles: {
        '吃瓜群众@N': { rarity: 'N', lo: 20 + i, hi: 22 + i, mid: 20 + i, n: 2 },
        '隐藏大佬@SSR': { rarity: 'SSR', lo: 660 + i * 5, hi: 670 + i * 5, mid: 666 + i * 5, n: 3, sold: i === 5 ? 5 : 0, fills: i === 5 ? 2 : 0 },
      },
      flow: i === 5 ? { '隐藏大佬@SSR': { sold: 5, fills: 2 } } : {},
    }, now - (6 - i) * 5 * 3600e3)
  }
  await dbg.openFloat()
  await tick(30)
  const floatEl = w.document.querySelector('.lsb-title-quotes-float')
  assert.ok(floatEl)
  const body = floatEl.querySelector('.lsb-title-quotes-float-body')
  assert.ok(body.querySelector('[data-quotes-anchors]'))

  // Switch to today => barMin buttons appear, switch to 5m & line/candle toggle
  body.querySelector('[data-range="0"]').click()
  const mins = [...body.querySelectorAll('[data-bar-min]')].map((b) => b.getAttribute('data-bar-min'))
  assert.deepEqual(mins, ['1', '5', '15', '30', '60'])
  body.querySelector('[data-bar-min="5"]').click()
  assert.equal(dbg.barMin(), 5)
  body.querySelector('[data-chart="line"]').click()
  assert.equal(dbg.chartKind(), 'line')
  body.querySelector('[data-chart="candle"]').click()
  assert.equal(dbg.chartKind(), 'candle')

  // Switch to Board view & inspect Canvas data-* metadata + Movers click jump
  body.querySelector('[data-range="7"]').click()
  body.querySelector('[data-board-view="board"]').click()
  await tick(30)
  const boardChart = body.querySelector('[data-board-index-chart] canvas')
  assert.ok(boardChart, '大盘视图应渲染 Canvas 图表')
  assert.equal(boardChart.getAttribute('data-chart-kind'), 'candles')
  assert.ok(Number(boardChart.getAttribute('data-bar-count')) >= 1)
  const hit = body.querySelector('[data-board-key="隐藏大佬@SSR"]')
  assert.ok(hit, '涨幅榜应含隐藏大佬')
  hit.click()
  await tick(30)
  const detail = body.querySelector('[data-quotes-detail]')
  assert.equal(detail.hidden, false, '点击榜单称号应切回行情并展开详情抽屉')

  // Wheel containment & collapse & Esc respects .lsb-panel
  const head = floatEl.querySelector('.lsb-title-quotes-float-head')
  const evHead = new w.WheelEvent('wheel', { deltaY: 80, bubbles: true, cancelable: true })
  head.dispatchEvent(evHead)
  assert.equal(evHead.defaultPrevented, true)

  floatEl.querySelector('[data-float-collapse]').click()
  assert.equal(floatEl.classList.contains('is-collapsed'), true)

  const panel = w.document.createElement('div')
  panel.className = 'lsb-panel'
  w.document.body.append(panel)
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.ok(w.document.querySelector('.lsb-title-quotes-float'), '.lsb-panel 存在时 Esc 不应关闭浮窗')
  panel.remove()
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(w.document.querySelector('.lsb-title-quotes-float'), null)

  // Disable => zero leakage
  await dbg.openFloat()
  assert.ok(w.document.querySelector('.lsb-title-quotes-float'))
  w.LSB.disable(EXTRA_PLUGIN_ID)
  assert.equal(w.document.querySelector('.lsb-title-quotes-float'), null)
  assert.equal(w.document.querySelector('.lsb-title-quotes-embed'), null)
})

/* ── 5. Deterministic Property Tests ─────────────────────────────────────── */

test('属性测试：OHLCV 蜡烛不变量 (low <= open,close <= high) + 增量/批量/传统三路严格一致', () => {
  const PERIODS = [
    { rangeDays: 0, barMin: 1 },
    { rangeDays: 0, barMin: 5 },
    { rangeDays: 0, barMin: 15 },
    { rangeDays: 0, barMin: 30 },
    { rangeDays: 7, barMin: 30 },
    { rangeDays: 30, barMin: 30 },
  ]
  const day0 = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()

  forAll(20261201, 80, (rng) => {
    const cfg = rng.pick(PERIODS)
    const count = rng.int(1, 140)
    const start = cfg.rangeDays === 0 ? day0 + rng.int(0, 6) * 3600e3 : day0 - rng.int(1, 20) * 864e5
    const maxStep = cfg.rangeDays === 0 ? rng.int(20e3, 10 * 60e3) : rng.int(30 * 60e3, 18 * 3600e3)
    const ticks = []
    let t = start
    let mid = rng.int(5, 500)
    for (let i = 0; i < count; i++) {
      t += rng.int(1000, maxStep)
      mid = Math.max(1, mid + rng.int(-25, 25))
      ticks.push({ t, mid, sold: rng.bool(0.35) ? rng.int(1, 8) : 0, fills: rng.bool(0.35) ? rng.int(1, 3) : 0 })
    }
    const now = cfg.rangeDays === 0 ? day0 + 23 * 3600e3 + 50 * 60e3 : t + rng.int(1000, 3600e3)
    return { cfg, ticks, now }
  }, ({ cfg, ticks, now }) => {
    const key = '测试称号@SSR'
    const store = Q.createQuoteTimeSeries({ interner: createTitleInterner(8) })
    const legacySeries = []
    for (const tk of ticks) {
      const snap = {
        anchors: [],
        titles: { [key]: { rarity: 'SSR', lo: Math.max(1, tk.mid - 2), hi: tk.mid + 2, mid: tk.mid, n: 3 } },
        flow: tk.sold > 0 || tk.fills > 0 ? { [key]: { sold: tk.sold, fills: tk.fills } } : {},
      }
      legacySeries.push({ t: tk.t, ...snap })
      store.pushSnap(snap, tk.t, { keepDays: 3650 })
    }

    const storedSeries = store.toLegacySeries()
    const opts = { rangeDays: cfg.rangeDays, barMin: cfg.barMin, now }
    const expected = Q.foldCandles(storedSeries, key, opts)
    const buf = store.getTitleCandles(key, { ...opts, withOverlays: true })
    const period = Q.periodMs(cfg.rangeDays, cfg.barMin)

    assert.equal(buf.length, expected.length)
    for (let i = 0; i < buf.length; i++) {
      const o = buf.open[i]
      const h = buf.high[i]
      const l = buf.low[i]
      const c = buf.close[i]
      // Fundamental OHLCV invariants
      assert.ok(l <= o && o <= h, `bar[${i}] open ${o} outside [${l}, ${h}]`)
      assert.ok(l <= c && c <= h, `bar[${i}] close ${c} outside [${l}, ${h}]`)
      assert.ok(l <= h, `bar[${i}] low ${l} > high ${h}`)
      assert.ok(buf.volume[i] >= 0, `bar[${i}] volume negative`)
      assert.equal(buf.ts[i] % period, 0, `bar[${i}] timestamp not bucket-aligned`)
      if (i > 0) {
        assert.ok(buf.ts[i] > buf.ts[i - 1], `bar[${i}] timestamp not strictly ascending`)
        assert.equal(o, buf.close[i - 1], `bar[${i}] open must chain from prev close`)
      }
      // Exact parity with legacy foldCandles
      assert.equal(buf.ts[i], expected[i].t)
      assert.equal(o, expected[i].o)
      assert.equal(h, expected[i].h)
      assert.equal(l, expected[i].l)
      assert.equal(c, expected[i].c)
      // Bollinger band ordering invariant when warmed up
      if (Number.isFinite(buf.bbUpper[i])) {
        assert.ok(buf.bbLower[i] <= buf.sma20[i] + 1e-9)
        assert.ok(buf.sma20[i] <= buf.bbUpper[i] + 1e-9)
      }
    }

    // Incremental single-tick append invariant against columnar batch fold
    const rawBuf = createCandleBuffer(32, period)
    const cutoff = Q.rangeCutoff(cfg.rangeDays, now)
    const endBound = Math.floor(now / period) * period + period
    for (const s of storedSeries) {
      const q = s.titles[key]
      if (q && s.t >= cutoff && s.t < endBound) {
        Q.appendCandleTick(rawBuf, s.t, q.mid, s.flow?.[key]?.sold || 0, s.flow?.[key]?.fills || 0, q.n || 0)
      }
    }
    if (cfg.rangeDays === 0 || rawBuf.length > 0) {
      assert.equal(rawBuf.length, buf.length)
      for (let i = 0; i < rawBuf.length; i++) {
        assert.equal(rawBuf.open[i], buf.open[i])
        assert.equal(rawBuf.high[i], buf.high[i])
        assert.equal(rawBuf.low[i], buf.low[i])
        assert.equal(rawBuf.close[i], buf.close[i])
      }
    }
  })
})

test('属性测试：成交估量前缀和 sumFlowById 与暴力扫描 100% 恒等，且二进制列存往返无损', () => {
  forAll(20261202, 50, (rng) => {
    const nSnaps = rng.int(2, 40)
    const nTitles = rng.int(2, 8)
    const keys = Array.from({ length: nTitles }, (_, i) => `T${i}@${rng.pick(['N', 'R', 'SR', 'SSR'])}`)
    let t = 1_700_000_000_000
    const snaps = []
    for (let s = 0; s < nSnaps; s++) {
      t += rng.int(10 * 60e3, 18 * 3600e3)
      const titles = {}
      const flow = {}
      for (const k of keys) {
        if (rng.bool(0.75)) {
          const mid = rng.int(10, 800)
          titles[k] = { rarity: k.split('@')[1], lo: Math.max(1, mid - 3), hi: mid + 4, mid, n: rng.int(1, 20) }
        }
        if (rng.bool(0.4)) flow[k] = { sold: rng.int(1, 9), fills: rng.int(1, 4) }
      }
      snaps.push({ t, anchors: [], titles, flow })
    }
    return { keys, snaps, rangeDays: rng.pick([0, 7, 30, 90]), now: t + rng.int(0, 3600e3) }
  }, ({ keys, snaps, rangeDays, now }) => {
    const interner = createTitleInterner(16)
    const store = Q.createQuoteTimeSeries({ interner })
    for (const s of snaps) store.pushSnap(s, s.t, { keepDays: 3650 })

    // Prefix-sum flow identity for every title
    const storedSeries = store.toLegacySeries()
    for (const k of keys) {
      const fast = store.sumFlowByKey(k, { rangeDays, now })
      const brute = Q.sumFlow(storedSeries, k, { rangeDays, now })
      assert.deepEqual(fast, brute)
    }

    // Binary columnar pack + delta roundtrip lossless check
    const split = Math.max(1, Math.floor(store.seriesBuffer.snapCount / 2))
    const packed = encodeQuotesPack({ interner, seriesBuffer: store.seriesBuffer })
    const decoded = decodeQuotesPack(packed)
    assert.ok(decoded)
    assert.equal(decoded.seriesBuffer.snapCount, store.seriesBuffer.snapCount)
    assert.equal(decoded.seriesBuffer.rowCount, store.seriesBuffer.rowCount)
    for (let i = 0; i < store.seriesBuffer.rowCount; i++) {
      assert.equal(decoded.seriesBuffer.mid[i], store.seriesBuffer.mid[i])
      assert.equal(decoded.seriesBuffer.sold[i], store.seriesBuffer.sold[i])
    }
    if (split < store.seriesBuffer.snapCount) {
      const partialInterner = createTitleInterner(16)
      const partialStore = Q.createQuoteTimeSeries({ interner: partialInterner })
      for (let i = 0; i < split; i++) partialStore.pushSnap(storedSeries[i], storedSeries[i].t, { keepDays: 3650 })
      const basePack = encodeQuotesPack({ interner: partialInterner, seriesBuffer: partialStore.seriesBuffer })
      const rehydrated = decodeQuotesPack(basePack)
      const delta = encodeQuotesDelta({
        interner,
        seriesBuffer: store.seriesBuffer,
        fromSnap: split,
        fromKeyId: 0,
      })
      const addedSnaps = appendQuotesDelta(delta, rehydrated)
      assert.equal(addedSnaps, store.seriesBuffer.snapCount - split)
      assert.equal(rehydrated.seriesBuffer.snapCount, store.seriesBuffer.snapCount)
      assert.equal(rehydrated.seriesBuffer.rowCount, store.seriesBuffer.rowCount)
    }
  })
})
