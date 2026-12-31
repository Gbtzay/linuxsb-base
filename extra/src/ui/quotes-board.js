/**
 * Virtualized / Keyed Market Quotes Board & Index View for linuxsb-extra.
 *
 * Covers 100% of legacy `title-quotes` UI (4 anchors, anchor lines, per-title K-line / hi-lo lines,
 * index board with per-rarity chips + SMA5/SMA20/Bollinger overlays, short/range Top-10 movers,
 * listed/delisted summaries, /gacha_market collapsible embed) with:
 * - Zero full-DOM rebuilds (static chrome + in-place patching)
 * - Virtualized pooled market rows (handles 500+ titles with ~16 DOM nodes)
 * - In-place Int32Array sort & filter
 * - Single delegated event listener
 * - Lazy on-demand DPR <canvas> chart rendering (zero hidden charts)
 */

import {
  QUOTES_CONSTANTS,
  RARITY_ORDER,
  finiteNumber,
  splitKey,
} from '../contracts.js'
import { describeListingDistribution } from '../quotes/watches.js'
import { serverHistoryQuery, requestServerHistory, historyLineSeries } from '../quotes/server-source.js'
import { CanvasChart, fmtPct, fmtPrice, periodMsFor } from './chart-canvas.js'

const ANCHOR_ROLES = Object.freeze([
  { id: 'hi', label: '最高挂单', color: '#d94c4c' },
  { id: 'midHi', label: '中高锚点', color: '#c9892e' },
  { id: 'midLo', label: '中低锚点', color: '#6b8afd' },
  { id: 'lo', label: '最低挂单', color: '#2a9a7c' },
])

const TITLE_LINE_KEYS = Object.freeze([
  { id: 'hi', label: '最高挂单', color: '#d94c4c' },
  { id: 'lo', label: '最低挂单', color: '#2a9a7c' },
])

const RARITY_RANK = Object.freeze({ UR: 5, SSR: 4, SR: 3, R: 2, N: 1, '': 0 })
const ROW_HEIGHT = 38
const OVERSCAN = 5
const DEFAULT_VIEWPORT_H = 340
const historyTimes = [] // request budget shared by all boards in this tab

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function rangeCutoffMs(rangeDays, now = Date.now()) {
  if (rangeDays === 0) {
    const d = new Date(now)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  }
  return now - rangeDays * 864e5
}

/**
 * Zero-copy adapter for live `createQuotesEngine(runtime)` from `extra/src/quotes/index.js`,
 * plus a lightweight fallback adapter for raw snapshots (unit tests / headless usage).
 */
function buildQuotesEngineAdapter(engine) {
  return {
    isEngine: true,
    engine,
    getBoardState({ rangeDays = 7 } = {}) {
      const st = typeof engine.status === 'function' ? engine.status() : {}
      const market = typeof engine.getMarketData === 'function' ? engine.getMarketData() : null
      const anchors = typeof engine.getLatestAnchors === 'function' ? engine.getLatestAnchors() : []
      const rarList = typeof engine.getAvailableRarities === 'function'
        ? engine.getAvailableRarities({ rangeDays }).map((x) => x.rarity)
        : null
      return {
        market,
        snapCount: st.snapCount ?? engine.seriesBuffer?.snapCount ?? 0,
        anchors,
        rarities: rarList,
        lastAt: st.lastAt ?? st.fetchedAt ?? null,
        lastErr: st.lastErr || null,
        source: st.source,
        statusText: st.source === 'server' ? `服务器 · 公开挂单${st.stale ? ' · 数据陈旧（保留上次完整快照）' : ''}${st.lastErr ? ' · 本轮失败' : ''}${st.fetchedAt ? ` · 快照 ${new Date(st.fetchedAt).toLocaleString('zh-CN')}` : ' · 尚无完整快照'} · 不估算成交` : '',
      }
    },
    queryBoard({ query, rarity, listedOnly, sortBy, sortDir, rangeDays }) {
      const mappedSort = sortBy === 'n' ? 'supply' : sortBy
      const res = engine.queryMarketBoard({
        query,
        rarity: rarity === 'ALL' ? null : rarity,
        listedOnly,
        sortBy: mappedSort,
        sortDir: sortDir > 0 ? 'asc' : 'desc',
        rangeDays,
        zeroCopy: true,
      })
      return {
        count: res.count,
        total: res.totalTracked,
        getRow(idx) {
          const r = res.getRow(idx)
          if (!r) return null
          return {
            key: r.key,
            name: r.name,
            rarity: r.rarity,
            lo: r.lo ?? NaN,
            hi: r.hi ?? NaN,
            mid: r.mid ?? NaN,
            n: r.supply ?? 0,
            sold: r.sold ?? 0,
            fills: r.fills ?? 0,
            pct: r.changePct ?? NaN,
            off: !r.listed,
          }
        },
      }
    },
    getRowByKey(key, { rangeDays = 7 } = {}) {
      const tid = engine.interner?.idOf?.(key)
      if (tid == null || tid < 0) return null
      const r = engine.getBoardRow(tid, { rangeDays })
      if (!r) return null
      return {
        key: r.key,
        name: r.name,
        rarity: r.rarity,
        lo: r.lo ?? NaN,
        hi: r.hi ?? NaN,
        mid: r.mid ?? NaN,
        n: r.supply ?? 0,
        sold: r.sold ?? 0,
        fills: r.fills ?? 0,
        pct: r.changePct ?? NaN,
        off: !r.listed,
      }
    },
    getAnchorSeries({ rangeDays = 7 } = {}) {
      const s = engine.getAnchorLineSeries({ rangeDays })
      if (!s || !s.length) return { series: [] }
      return {
        series: [
          { id: 'hi', label: '最高挂单', color: '#d94c4c', ts: s.ts, values: s.hi, length: s.length },
          { id: 'midHi', label: '中高锚点', color: '#c9892e', ts: s.ts, values: s.midHi, length: s.length },
          { id: 'midLo', label: '中低锚点', color: '#6b8afd', ts: s.ts, values: s.midLo, length: s.length },
          { id: 'lo', label: '最低挂单', color: '#2a9a7c', ts: s.ts, values: s.lo, length: s.length },
        ],
      }
    },
    getTitleCandles(key, { rangeDays = 7, barMin = QUOTES_CONSTANTS.DEFAULT_BAR_MIN } = {}) {
      const buffer = engine.getTitleCandles(key, { rangeDays, barMin, withOverlays: true })
      return { buffer, periodMs: buffer?.periodMs || periodMsFor(rangeDays, barMin) }
    },
    getTitleLines(key, { rangeDays = 7 } = {}) {
      const s = engine.getTitleLineSeries(key, { rangeDays })
      if (!s || !s.length) return { series: [] }
      return {
        series: [
          { id: 'hi', label: '最高挂单', color: '#d94c4c', ts: s.ts, values: s.hi, length: s.length },
          { id: 'lo', label: '最低挂单', color: '#2a9a7c', ts: s.ts, values: s.lo, length: s.length },
        ],
      }
    },
    getIndexCandles(rarity, { rangeDays = 7, barMin = QUOTES_CONSTANTS.DEFAULT_BAR_MIN } = {}) {
      const buffer = engine.getIndexCandles(rarity, { rangeDays, barMin, withOverlays: true })
      return { buffer, periodMs: buffer?.periodMs || periodMsFor(rangeDays, barMin) }
    },
    getMovers({ rangeDays = 7, mode = 'short' } = {}) {
      return engine.getMovers({ rangeDays, mode })
    },
  }
}

function buildFallbackAdapter(provider) {
  if (provider && typeof provider.queryMarketBoard === 'function' && typeof provider.getTitleCandles === 'function') {
    return buildQuotesEngineAdapter(provider)
  }
  if (provider && typeof provider.getBoardState === 'function') return provider

  const readState = () => (typeof provider === 'function' ? provider() : provider) || {}

  function readRows(state, { rangeDays = 7 } = {}) {
    if (Array.isArray(state.rows)) return state.rows
    if (typeof state.getBoardRows === 'function') return state.getBoardRows({ rangeDays }) || []
    const market = state.market || {}
    const titles = market.titles || {}
    const series = Array.isArray(state.series) ? state.series : []
    const latest = series[series.length - 1]
    const latestTitles = Object.keys(titles).length ? titles : (latest?.titles || {})
    const prevSnap = series.length >= 2 ? series[series.length - 2] : null
    const allKeys = new Set(Object.keys(latestTitles))
    for (let i = 0; i < series.length; i++) {
      const tsMap = series[i]?.titles
      if (!tsMap) continue
      for (const k in tsMap) allKeys.add(k)
    }
    const cutoff = rangeCutoffMs(rangeDays)
    const rows = []
    for (const key of allKeys) {
      const { name, rarity } = splitKey(key)
      const cur = latestTitles[key] || null
      const prev = prevSnap?.titles?.[key] || null
      let sold = Number(cur?.sold) || 0
      let fills = Number(cur?.fills) || 0
      if (series.length && !sold && !fills) {
        for (let i = 0; i < series.length; i++) {
          if (series[i].t < cutoff) continue
          const fl = series[i].flow?.[key] || series[i].titles?.[key]
          if (fl) {
            sold += Number(fl.sold) || 0
            fills += Number(fl.fills) || 0
          }
        }
      }
      const mid = finiteNumber(cur?.mid)
      const prevMid = finiteNumber(prev?.mid)
      const pct = mid != null && prevMid != null && prevMid > 0 ? (mid - prevMid) / prevMid : NaN
      rows.push({
        key,
        name,
        rarity: cur?.rarity ?? rarity,
        lo: finiteNumber(cur?.lo, NaN),
        hi: finiteNumber(cur?.hi, NaN),
        mid: mid ?? NaN,
        n: finiteNumber(cur?.n ?? cur?.qty, 0),
        sold,
        fills,
        pct,
        off: !cur,
      })
    }
    return rows
  }

  return {
    getBoardState(opts) {
      const state = readState()
      const series = Array.isArray(state.series) ? state.series : []
      const latest = series[series.length - 1] || null
      return {
        market: state.market || null,
        series,
        latest,
        anchors: state.anchors || latest?.anchors || [],
        rows: readRows(state, opts),
        rarities: state.rarities || null,
        statusText: state.statusText || '',
        lastAt: state.lastAt ?? state.market?.fetchedAt ?? latest?.t ?? null,
        lastErr: state.lastErr || null,
      }
    },
    getAnchorSeries(opts) {
      const state = readState()
      if (typeof state.getAnchorSeries === 'function') return state.getAnchorSeries(opts)
      const series = Array.isArray(state.series) ? state.series : []
      const cutoff = rangeCutoffMs(opts.rangeDays)
      let filtered = series.filter((s) => s.t >= cutoff)
      if (filtered.length < 2 && opts.rangeDays !== 0) filtered = series
      const pts = filtered.map((s) => {
        const row = { t: s.t }
        for (const a of s.anchors || []) row[a.role] = a.price
        return row
      })
      return { points: pts, keys: ANCHOR_ROLES }
    },
    getTitleCandles(key, opts) {
      const state = readState()
      if (typeof state.getTitleCandles === 'function') return state.getTitleCandles(key, opts)
      if (typeof state.foldCandles === 'function') {
        const bars = state.foldCandles(state.series || [], key, opts)
        return { bars, periodMs: periodMsFor(opts.rangeDays, opts.barMin) }
      }
      // Lightweight fallback bucket fold
      const series = Array.isArray(state.series) ? state.series : []
      const period = periodMsFor(opts.rangeDays, opts.barMin)
      const cutoff = rangeCutoffMs(opts.rangeDays)
      const buckets = new Map()
      for (let i = 0; i < series.length; i++) {
        const s = series[i]
        if (s.t < cutoff) continue
        const t = s.titles?.[key]
        if (!t || !Number.isFinite(Number(t.mid))) continue
        const b = Math.floor(s.t / period) * period
        let arr = buckets.get(b)
        if (!arr) { arr = []; buckets.set(b, arr) }
        arr.push(t)
      }
      const keys = [...buckets.keys()].sort((a, b) => a - b)
      const bars = []
      let prevC = null
      for (const bt of keys) {
        const list = buckets.get(bt)
        const mids = list.map((x) => Number(x.mid))
        const o = prevC ?? mids[0]
        const c = mids[mids.length - 1]
        let h = Math.max(o, c)
        let l = Math.min(o, c)
        let vol = 0
        let fills = 0
        for (const x of list) {
          if (x.mid > h) h = x.mid
          if (x.mid < l) l = x.mid
          vol += Number(x.sold) || 0
          fills += Number(x.fills) || 0
        }
        bars.push({ t: bt, o, h, l, c, v: vol, fills })
        prevC = c
      }
      return { bars, periodMs: period }
    },
    getTitleLines(key, opts) {
      const state = readState()
      if (typeof state.getTitleLines === 'function') return state.getTitleLines(key, opts)
      const series = Array.isArray(state.series) ? state.series : []
      const cutoff = rangeCutoffMs(opts.rangeDays)
      const pick = (src) => {
        const out = []
        for (let i = 0; i < src.length; i++) {
          const t = src[i].titles?.[key]
          if (t) out.push({ t: src[i].t, lo: t.lo, hi: t.hi })
        }
        return out
      }
      let pts = pick(series.filter((s) => s.t >= cutoff))
      if (pts.length < 2 && opts.rangeDays !== 0) pts = pick(series)
      return { points: pts, keys: TITLE_LINE_KEYS }
    },
    getIndexCandles(rarity, opts) {
      const state = readState()
      if (typeof state.getIndexCandles === 'function') return state.getIndexCandles(rarity, opts)
      const series = Array.isArray(state.series) ? state.series : []
      const period = periodMsFor(opts.rangeDays, opts.barMin)
      const cutoff = rangeCutoffMs(opts.rangeDays)
      const buckets = new Map()
      for (let i = 0; i < series.length; i++) {
        const s = series[i]
        if (s.t < cutoff) continue
        const titles = s.titles || {}
        let sum = 0
        let cnt = 0
        let vol = 0
        for (const k in titles) {
          const t = titles[k]
          if (rarity !== null && (t.rarity ?? '') !== rarity) continue
          const m = Number(t.mid)
          if (!Number.isFinite(m)) continue
          sum += m
          cnt++
          vol += Number(t.sold) || 0
        }
        if (!cnt) continue
        const idxVal = sum / cnt
        const b = Math.floor(s.t / period) * period
        let arr = buckets.get(b)
        if (!arr) { arr = []; buckets.set(b, arr) }
        arr.push({ mid: idxVal, vol })
      }
      const keys = [...buckets.keys()].sort((a, b) => a - b)
      const bars = []
      let prevC = null
      for (const bt of keys) {
        const list = buckets.get(bt)
        const o = prevC ?? list[0].mid
        const c = list[list.length - 1].mid
        let h = Math.max(o, c)
        let l = Math.min(o, c)
        let v = 0
        for (const item of list) {
          if (item.mid > h) h = item.mid
          if (item.mid < l) l = item.mid
          v += item.vol
        }
        bars.push({ t: bt, o, h, l, c, v })
        prevC = c
      }
      // Compute SMA5, SMA20, BB(20, 2) in O(B)
      let sum5 = 0
      let sum20 = 0
      let sumSq20 = 0
      const overlays = new Array(bars.length)
      for (let i = 0; i < bars.length; i++) {
        const c = bars[i].c
        sum5 += c
        if (i >= 5) sum5 -= bars[i - 5].c
        sum20 += c
        sumSq20 += c * c
        if (i >= 20) {
          const old = bars[i - 20].c
          sum20 -= old
          sumSq20 -= old * old
        }
        const ov = {}
        if (i >= 4) ov.sma5 = sum5 / 5
        if (i >= 19) {
          const mean20 = sum20 / 20
          const variance = Math.max(0, sumSq20 / 20 - mean20 * mean20)
          const sd = Math.sqrt(variance)
          ov.sma20 = mean20
          ov.bbUpper = mean20 + 2 * sd
          ov.bbLower = mean20 - 2 * sd
        }
        overlays[i] = ov
      }
      return { bars, overlays, periodMs: period }
    },
    getMovers(opts) {
      const state = readState()
      if (typeof state.getMovers === 'function') return state.getMovers(opts)
      const series = Array.isArray(state.series) ? state.series : []
      if (!series.length) return { emptyWindow: false, up: [], down: [], listed: [], delisted: [] }
      const cutoff = rangeCutoffMs(opts.rangeDays)
      const inRange = series.filter((s) => s.t >= cutoff)
      let latest = null
      let base = null
      let emptyWindow = false
      if (opts.mode === 'range') {
        if (!inRange.length) {
          emptyWindow = true
          return { emptyWindow: true, up: [], down: [], listed: [], delisted: [] }
        }
        latest = inRange[inRange.length - 1]
        base = inRange[0]
      } else {
        latest = series[series.length - 1]
        base = series.length >= 2 ? series[series.length - 2] : null
      }
      const curMap = latest?.titles || {}
      const baseMap = base?.titles || {}
      const up = []
      const down = []
      const listed = []
      const delisted = []
      for (const key in curMap) {
        const cur = curMap[key]
        const prev = baseMap[key]
        const { name, rarity } = splitKey(key)
        if (!prev) {
          listed.push({ key, name, rarity: cur.rarity ?? rarity, mid: cur.mid })
          continue
        }
        const p0 = Number(prev.mid)
        const p1 = Number(cur.mid)
        if (!(p0 > 0) || !Number.isFinite(p1)) continue
        const delta = p1 - p0
        if (delta === 0) continue
        const pct = delta / p0
        const item = { key, name, rarity: cur.rarity ?? rarity, mid: p1, delta, pct, fills: cur.fills || 0, sold: cur.sold || 0 }
        if (delta > 0) up.push(item)
        else down.push(item)
      }
      for (const key in baseMap) {
        if (!curMap[key]) {
          const { name, rarity } = splitKey(key)
          delisted.push({ key, name, rarity: baseMap[key].rarity ?? rarity })
        }
      }
      up.sort((a, b) => b.pct - a.pct || b.delta - a.delta)
      down.sort((a, b) => a.pct - b.pct || a.delta - b.delta)
      return {
        emptyWindow,
        up: up.slice(0, QUOTES_CONSTANTS.MOVER_TOP),
        down: down.slice(0, QUOTES_CONSTANTS.MOVER_TOP),
        listed,
        delisted,
      }
    },
  }
}

/* ── Virtualized Market Board Component ──────────────────────────────────── */

export function createQuotesBoard(host, options = {}) {
  if (!host) throw new Error('createQuotesBoard requires a host element')
  const doc = options.doc || host.ownerDocument || globalThis.document
  const win = options.win || doc?.defaultView || globalThis.window
  const scheduler = options.scheduler || null
  const storage = options.storage || null
  const compact = !!options.compact
  const showHeader = options.showHeader !== false
  const onSelectTitle = typeof options.onSelectTitle === 'function' ? options.onSelectTitle : null
  const onPrefsChange = typeof options.onPrefsChange === 'function' ? options.onPrefsChange : null

  let adapter = buildFallbackAdapter(options.provider || options.quotesEngine)
  let disposed = false
  // Board-local, bounded on-demand history: no polling or snapshot-store mutation.
  const history = new Map()
  const visibleHistory = new Set(), historyReload = new Set()
  let historyAbort = null, historyRetryAt = 0, historyAnchors = null, historyScope = null
  let historyInterval = null
  function clearHistory() {
    historyAbort?.abort()
    historyAbort = null
    history.clear(); visibleHistory.clear(); historyReload.clear()
    historyAnchors = null; historyScope = null
  }
  function historyWaitUntil(now) {
    while (historyTimes.length && now - historyTimes[0] >= 60000) historyTimes.shift()
    return Math.max(historyRetryAt, historyTimes.length >= 20 ? historyTimes[0] + 60000 : 0)
  }
  function historyFor(name, rarity) {
    if (options.isHistoryVisible && !options.isHistoryVisible()) return { status: 'pending', data: null }
    const query = serverHistoryQuery(name, rarity, rangeDays, barMin, historyInterval)
    if (!query) return { status: 'empty', data: null }
    const key = JSON.stringify(query), cached = history.get(key)
    visibleHistory.add(key)
    if (cached && (cached.status === 'pending' || !historyReload.has(key))) return cached
    const now = Date.now(), waiting = now < historyWaitUntil(now)
    if (!waiting && [...history.values()].filter(x => x.status === 'pending').length >= 4) return cached || { status: 'pending', data: null }
    if (!cached && history.size >= 32) {
      const retired = [...history].find(([k, x]) => x.status !== 'pending' && !visibleHistory.has(k) && !historyReload.has(k))
      if (!retired) return { status: waiting ? 'error' : 'pending', data: null }
      history.delete(retired[0])
    }
    historyReload.delete(key)
    // A blocked first query needs an explicit retry, not a subsequent snapshot's render.
    if (waiting) {
      const item = cached || { status: 'error', data: null }
      if (!cached) history.set(key, item)
      return item
    }
    if (!historyAbort) historyAbort = new AbortController()
    const signal = historyAbort.signal
    const item = { status: 'pending', data: cached?.data || null }
    history.set(key, item); historyTimes.push(now)
    requestServerHistory(query, { signal, fetcher: options.historyFetcher || win?.fetch?.bind(win) }).then(data => {
      if (signal.aborted || disposed) return
      item.data = data; item.status = data?.candles.length ? 'ready' : 'empty'
      if (lastState?.source === 'server' && boardView === 'quotes') update()
    }, err => {
      if (signal.aborted || disposed) return
      item.status = 'error'
      historyRetryAt = Math.max(historyRetryAt, Date.now() + (err?.retryAfterMs || 0))
      if (lastState?.source === 'server' && boardView === 'quotes') update()
    })
    return item
  }
  function reloadHistory() {
    const now = Date.now()
    if (lastState?.source !== 'server' || boardView !== 'quotes' || now < historyWaitUntil(now)) return
    const keys = [...visibleHistory]
    const failed = keys.filter(k => history.get(k)?.status === 'error')
    if (!failed.length && (historyReload.size || keys.some(k => history.get(k)?.status === 'pending'))) return
    // Retry failures first; when all visible queries are healthy, refresh them in place.
    if (!failed.length) historyAnchors = null
    for (const key of failed.length ? failed : keys) historyReload.add(key)
  }
  const historyText = (items) => items.some(x => x.status === 'pending') ? '正在读取服务器历史行情…' : items.some(x => x.status === 'error') ? '部分或全部服务器历史读取失败，可点击刷新历史重试' : '所选窗口内历史样本不足'

  // UI view state (persisted preferences loaded safely)
  const savedPrefs = options.initialPrefs || storage?.get?.('quotes-prefs:v1', null) || {}
  historyInterval = ['5m','15m','1h','4h','1d'].includes(savedPrefs.historyInterval) ? savedPrefs.historyInterval : null
  let boardView = savedPrefs.boardView === 'board' ? 'board' : 'quotes'
  let chartKind = savedPrefs.chartKind === 'line' ? 'line' : 'candle'
  let rangeDays = [0, 7, 30, 90].includes(savedPrefs.rangeDays) ? savedPrefs.rangeDays : 7
  let barMin = QUOTES_CONSTANTS.VALID_BAR_MINS.includes(savedPrefs.barMin)
    ? savedPrefs.barMin
    : QUOTES_CONSTANTS.DEFAULT_BAR_MIN
  let chartH = Math.min(
    QUOTES_CONSTANTS.MAX_CHART_H,
    Math.max(QUOTES_CONSTANTS.MIN_CHART_H, finiteNumber(savedPrefs.chartH, compact ? 240 : 320)),
  )
  let boardRarity = null // null = overall index, '' = unknown rarity, 'UR'/'SSR'/...
  let boardMove = 'short' // 'short' | 'range'

  // Filter & Sort state for Virtualized Market Table
  let searchQuery = ''
  let rarityFilter = 'ALL'
  let hideOff = false
  let sortCol = 'lo' // 'name' | 'rarity' | 'lo' | 'mid' | 'hi' | 'n' | 'sold'
  let sortDir = 1 // 1 = asc, -1 = desc
  let selectedKey = null
  let viewWatches = false

  // Cached data & permutation indices (Int32Array for zero-alloc sort/filter!)
  let allRows = []
  let rowIndexByKey = new Map()
  let filteredIdx = new Int32Array(0)
  let filteredCount = 0
  let totalTrackedCount = 0
  let engineQuery = null
  let lastState = null
  let scrollTop = 0

  // Pooled DOM rows for virtualized viewport
  const poolRows = []
  let overviewChart = null
  let detailChart = null
  let indexChart = null

  function persistPrefs() {
    const patch = { boardView, chartKind, rangeDays, barMin, chartH, historyInterval }
    try { storage?.set?.('quotes-prefs:v1', patch) } catch { /* ignore */ }
    if (adapter?.isEngine && adapter.engine) {
      try {
        adapter.engine.setChartKind?.(chartKind)
        adapter.engine.setBarMin?.(barMin)
        adapter.engine.setChartHeight?.(chartH)
        adapter.engine.setRangeDays?.(rangeDays)
        adapter.engine.setHistoryInterval?.(historyInterval)
      } catch { /* ignore */ }
    }
    onPrefsChange?.(patch)
  }

  /* ── Mount Static Chrome ONCE (Zero Full-DOM Rebuilds) ───────────────── */

  host.classList.add('lsb-extra-root', 'lsb-title-quotes')
  const root = doc.createElement('div')
  root.className = 'lsb-extra-quotes-board'
  root.innerHTML =
    `<div class="lsb-extra-toolbar" data-quotes-toolbar>` +
      (showHeader ? `<strong>称号行情</strong>` : '') +
      `<span class="lsb-row-desc" data-quotes-status></span>` +
      `<div class="lsb-extra-seg" role="tablist" aria-label="行情视图">` +
        `<button type="button" data-board-view="quotes">行情</button>` +
        `<button type="button" data-board-view="board">大盘</button>` +
      `</div>` +
      `<div class="lsb-extra-toolbar-spacer">` +
        `<div class="lsb-extra-seg" data-chart-group>` +
          `<button type="button" data-chart="candle">K线</button>` +
          `<button type="button" data-chart="line">折线</button>` +
        `</div>` +
        `<div class="lsb-extra-seg" data-range-group>` +
          `<button type="button" data-range="0">本日</button>` +
          `<button type="button" data-range="7">7天</button>` +
          `<button type="button" data-range="30">30天</button>` +
          `<button type="button" data-range="90">90天</button>` +
        `</div>` +
        `<div class="lsb-extra-seg" data-barmin-group hidden>` +
          QUOTES_CONSTANTS.VALID_BAR_MINS.map((m) => `<button type="button" data-bar-min="${m}">${m}分</button>`).join('') +
        `</div>` +
      `</div>` +
    `</div>` +
    `<div class="lsb-row-desc" data-quotes-price-note style="margin-bottom:6px">成交为挂单剩余变化的估计，含下架/撤单，不是真成交</div>` +
    `<div data-quotes-pane="quotes">` +
      `<div class="lsb-extra-toolbar" data-history-toolbar hidden><label>历史频率 <select data-history-period><option value="">自动</option>${['5m','15m','1h','4h','1d'].map(x=>'<option>'+x+'</option>').join('')}</select></label><button type="button" class="lsb-extra-btn is-sm" data-history-reload>刷新历史</button><span class="lsb-row-desc" data-history-status aria-live="polite">最近500个时间桶</span></div>` +
      `<div class="lsb-title-quotes-anchors" data-quotes-anchors></div>` +
      `<div class="lsb-extra-toolbar"><button class="lsb-extra-btn is-sm" data-watch-view>自选行情</button><span data-watch-count></span></div><div data-watch-list hidden></div>` +
      `<div class="lsb-extra-chart-legend" data-quotes-overview-legend></div>` +
      `<div class="lsb-title-quotes-host" data-quotes-overview-chart></div>` +
      `<div class="lsb-extra-toolbar" style="margin-top:10px">` +
        `<input type="search" class="lsb-extra-input" data-quotes-search placeholder="搜索称号名称…" style="flex:1 1 160px;min-width:120px">` +
        `<div class="lsb-title-quotes-chips" data-quotes-rarity-filter style="margin:0">` +
          `<button type="button" class="lsb-title-quotes-chip is-primary" data-rarity-filter="ALL">全部</button>` +
          RARITY_ORDER.filter(Boolean).map((r) => `<button type="button" class="lsb-title-quotes-chip" data-rarity-filter="${r}">${r}</button>`).join('') +
        `</div>` +
        `<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer">` +
          `<input type="checkbox" data-quotes-hide-off> 仅在售` +
        `</label>` +
        `<span class="lsb-row-desc lsb-extra-num" data-quotes-count></span>` +
      `</div>` +
      `<div class="lsb-extra-vlist-head" data-quotes-sort-head>` +
        `<button type="button" data-sort="name">称号</button>` +
        `<button type="button" data-sort="rarity">稀有度</button>` +
        `<button type="button" data-sort="lo" data-align="right" class="is-sorted">最低挂单 ↑</button>` +
        `<button type="button" data-sort="mid" data-align="right">中位价估算</button>` +
        `<button type="button" data-sort="hi" data-align="right" data-col-hide-sm>最高价</button>` +
        `<button type="button" data-sort="n" data-align="right">在售数</button>` +
        `<button type="button" data-sort="sold" data-align="right" data-col-hide-sm>估量</button>` +
      `</div>` +
      `<div class="lsb-extra-vlist-viewport" data-quotes-viewport>` +
        `<div class="lsb-extra-vlist-spacer" data-quotes-spacer>` +
          `<div class="lsb-extra-vlist-pool" data-quotes-pool></div>` +
        `</div>` +
      `</div>` +
      `<div class="lsb-extra-detail-drawer" data-quotes-detail hidden>` +
        `<div class="lsb-extra-detail-drawer-head">` +
          `<strong data-detail-name></strong>` +
          `<span class="lsb-extra-pill" data-detail-rarity></span>` +
          `<span class="lsb-row-desc lsb-extra-num" data-detail-meta style="margin-right:auto"></span>` +
          `<button type="button" class="lsb-extra-btn is-sm" data-detail-close>收起图表</button>` +
        `</div>` +
        `<div data-watch-controls hidden class="lsb-extra-toolbar"><button class="lsb-extra-btn is-sm" data-watch-toggle>加入自选</button><label>低价预警 <input type="number" min="1" data-alert-below style="width:85px"></label><label>高价预警 <input type="number" min="1" data-alert-above style="width:85px"></label><label><input type="checkbox" data-alert-enabled>启用</label><button class="lsb-extra-btn is-sm" data-alert-save>保存预警</button><span data-alert-message role="status"></span></div><div class="lsb-row-desc" data-price-analysis></div>` +
        `<div class="lsb-title-quotes-host" data-quotes-detail-chart></div>` +
        `<div class="lsb-row-desc" data-detail-footnote></div>` +
      `</div>` +
    `</div>` +
    `<div data-quotes-pane="board" hidden>` +
      `<div class="lsb-title-quotes-chips" data-board-chips></div>` +
      `<div class="lsb-empty" data-board-empty hidden></div>` +
      `<div data-board-chart-wrap>` +
        `<div class="lsb-title-quotes-host" data-board-index-chart></div>` +
        `<div class="lsb-extra-chart-legend">` +
          `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:var(--lsb-extra-up)"></i>K线</span>` +
          `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:var(--lsb-extra-sma5)"></i>SMA5</span>` +
          `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:var(--lsb-extra-sma20)"></i>SMA20</span>` +
          `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:var(--lsb-extra-bb)"></i>布林(20,2)</span>` +
          `<span class="lsb-row-desc">K · 5 · 20 · 布林 · 挂单中位 · 非成交</span>` +
        `</div>` +
      `</div>` +
      `<div class="lsb-extra-toolbar" style="margin-top:8px">` +
        `<div class="lsb-extra-seg">` +
          `<button type="button" data-board-move="short">短线</button>` +
          `<button type="button" data-board-move="range">区间</button>` +
        `</div>` +
      `</div>` +
      `<div data-board-movers-host></div>` +
    `</div>`

  host.replaceChildren(root)

  const q = (sel) => root.querySelector(sel)
  const els = {
    status: q('[data-quotes-status]'),
    chartGroup: q('[data-chart-group]'),
    barMinGroup: q('[data-barmin-group]'),
    paneQuotes: q('[data-quotes-pane="quotes"]'),
    paneBoard: q('[data-quotes-pane="board"]'),
    anchors: q('[data-quotes-anchors]'),
    overviewLegend: q('[data-quotes-overview-legend]'),
    overviewChartHost: q('[data-quotes-overview-chart]'),
    searchInput: q('[data-quotes-search]'),
    rarityFilterHost: q('[data-quotes-rarity-filter]'),
    hideOffCheck: q('[data-quotes-hide-off]'),
    countLabel: q('[data-quotes-count]'),
    sortHead: q('[data-quotes-sort-head]'),
    viewport: q('[data-quotes-viewport]'),
    spacer: q('[data-quotes-spacer]'),
    pool: q('[data-quotes-pool]'),
    detail: q('[data-quotes-detail]'),
    detailName: q('[data-detail-name]'),
    detailRarity: q('[data-detail-rarity]'),
    detailMeta: q('[data-detail-meta]'),
    detailChartHost: q('[data-quotes-detail-chart]'),
    detailFootnote: q('[data-detail-footnote]'),
    boardChips: q('[data-board-chips]'),
    boardEmpty: q('[data-board-empty]'),
    boardChartWrap: q('[data-board-chart-wrap]'),
    boardIndexChartHost: q('[data-board-index-chart]'),
    boardMoversHost: q('[data-board-movers-host]'),
  }

  // Build static anchor legend once
  els.overviewLegend.innerHTML = ANCHOR_ROLES.map(
    (r) => `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:${r.color}"></i>${escHtml(r.label)}</span>`,
  ).join('')

  function handleChartHeightResize(nextH) {
    chartH = Math.min(QUOTES_CONSTANTS.MAX_CHART_H, Math.max(QUOTES_CONSTANTS.MIN_CHART_H, Math.round(nextH)))
    persistPrefs()
  }

  function ensureOverviewChart() {
    if (!overviewChart) {
      overviewChart = new CanvasChart(els.overviewChartHost, {
        doc,
        win,
        scheduler,
        height: compact ? 210 : Math.min(260, chartH),
        compact,
        ariaLabel: '市场四锚点行情走势图',
        onHeightChange: handleChartHeightResize,
      })
    }
    return overviewChart
  }

  function ensureDetailChart() {
    if (!detailChart) {
      detailChart = new CanvasChart(els.detailChartHost, {
        doc,
        win,
        scheduler,
        height: compact ? 240 : chartH,
        compact,
        ariaLabel: '称号 K 线与价格走势图',
        onHeightChange: handleChartHeightResize,
      })
    }
    return detailChart
  }

  function ensureIndexChart() {
    if (!indexChart) {
      indexChart = new CanvasChart(els.boardIndexChartHost, {
        doc,
        win,
        scheduler,
        height: compact ? 250 : chartH,
        compact,
        ariaLabel: '称号大盘指数 K 线图',
        onHeightChange: handleChartHeightResize,
      })
    }
    return indexChart
  }

  /* ── Pooled Virtual Row Factory & Updater ────────────────────────────── */

  function createPoolRow() {
    const row = doc.createElement('div')
    row.className = 'lsb-extra-vrow lsb-title-quotes-row'
    row.setAttribute('data-workbench-market-title', '')
    row.setAttribute('role', 'button')
    row.setAttribute('tabindex', '0')

    const nameEl = doc.createElement('span')
    nameEl.className = 'lsb-extra-vrow-name'

    const rarityWrap = doc.createElement('span')
    const rarityEl = doc.createElement('span')
    rarityEl.className = 'lsb-extra-pill'
    rarityWrap.appendChild(rarityEl)

    const loEl = doc.createElement('span')
    loEl.className = 'lsb-extra-vrow-num'

    const midEl = doc.createElement('span')
    midEl.className = 'lsb-extra-vrow-num'

    const hiEl = doc.createElement('span')
    hiEl.className = 'lsb-extra-vrow-num'
    hiEl.setAttribute('data-col-hide-sm', '')

    const qtyEl = doc.createElement('span')
    qtyEl.className = 'lsb-extra-vrow-num'

    const flowEl = doc.createElement('span')
    flowEl.className = 'lsb-extra-vrow-num'
    flowEl.setAttribute('data-col-hide-sm', '')

    row.append(nameEl, rarityWrap, loEl, midEl, hiEl, qtyEl, flowEl)
    return { row, nameEl, rarityEl, loEl, midEl, hiEl, qtyEl, flowEl }
  }

  function ensurePoolSize(needed) {
    while (poolRows.length < needed) {
      const slot = createPoolRow()
      poolRows.push(slot)
      els.pool.appendChild(slot.row)
    }
  }

  /* ── O(N) In-Place Filter + Int32Array Sort ──────────────────────────── */

  function refilterAndSort() {
    if (adapter?.isEngine && typeof adapter.queryBoard === 'function') {
      engineQuery = adapter.queryBoard({
        query: searchQuery,
        rarity: rarityFilter,
        listedOnly: hideOff,
        sortBy: sortCol,
        sortDir,
        rangeDays,
      })
      filteredCount = engineQuery.count
      totalTrackedCount = engineQuery.total
      els.countLabel.textContent = `共 ${filteredCount} / ${totalTrackedCount} 个称号`
      els.spacer.style.height = `${Math.max(ROW_HEIGHT, filteredCount * ROW_HEIGHT)}px`
      paintVirtualWindow()
      return
    }
    engineQuery = null
    const total = allRows.length
    totalTrackedCount = total
    if (filteredIdx.length < total) filteredIdx = new Int32Array(Math.max(64, total))
    const qLower = searchQuery.trim().toLowerCase()
    let count = 0
    for (let i = 0; i < total; i++) {
      const r = allRows[i]
      if (hideOff && r.off) continue
      if (rarityFilter !== 'ALL' && (r.rarity || '') !== rarityFilter) continue
      if (qLower && !r.name.toLowerCase().includes(qLower) && !(r.rarity || '').toLowerCase().includes(qLower)) continue
      filteredIdx[count++] = i
    }
    filteredCount = count

    // Sort active slice [0, count) using subarray (zero object allocation!)
    const activeSlice = filteredIdx.subarray(0, count)
    const dir = sortDir
    const col = sortCol
    activeSlice.sort((ia, ib) => {
      const a = allRows[ia]
      const b = allRows[ib]
      // Always keep listed items before delisted unless explicitly sorting by name/sold
      if (col !== 'name' && col !== 'sold' && a.off !== b.off) return a.off ? 1 : -1
      let cmp = 0
      if (col === 'name') {
        cmp = a.name.localeCompare(b.name, 'zh-CN')
      } else if (col === 'rarity') {
        cmp = (RARITY_RANK[a.rarity] ?? 0) - (RARITY_RANK[b.rarity] ?? 0)
      } else {
        const va = Number.isFinite(a[col]) ? a[col] : (dir > 0 ? Infinity : -Infinity)
        const vb = Number.isFinite(b[col]) ? b[col] : (dir > 0 ? Infinity : -Infinity)
        cmp = va - vb
      }
      if (cmp !== 0) return cmp * dir
      return a.name.localeCompare(b.name, 'zh-CN')
    })

    els.countLabel.textContent = `共 ${filteredCount} / ${total} 个称号`
    els.spacer.style.height = `${Math.max(ROW_HEIGHT, filteredCount * ROW_HEIGHT)}px`
    paintVirtualWindow()
  }

  function paintVirtualWindow() {
    if (disposed || boardView !== 'quotes') return
    const viewH = els.viewport.clientHeight > 40 ? els.viewport.clientHeight : DEFAULT_VIEWPORT_H
    const visibleCount = Math.ceil(viewH / ROW_HEIGHT) + OVERSCAN * 2
    const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
    const endIdx = Math.min(filteredCount, startIdx + visibleCount)
    const renderCount = Math.max(0, endIdx - startIdx)

    ensurePoolSize(Math.max(renderCount, 1))
    els.pool.style.transform = `translate3d(0,${startIdx * ROW_HEIGHT}px,0)`

    if (filteredCount === 0) {
      for (let i = 0; i < poolRows.length; i++) poolRows[i].row.hidden = true
      return
    }

    for (let i = 0; i < poolRows.length; i++) {
      const slot = poolRows[i]
      if (i >= renderCount) {
        slot.row.hidden = true
        continue
      }
      const rowData = engineQuery
        ? engineQuery.getRow(startIdx + i)
        : allRows[filteredIdx[startIdx + i]]
      if (!rowData) {
        slot.row.hidden = true
        continue
      }
      slot.row.hidden = false
      slot.row.setAttribute('data-key', rowData.key)
      slot.row.classList.toggle('is-off', !!rowData.off)
      slot.row.classList.toggle('is-selected', rowData.key === selectedKey)
      slot.nameEl.textContent = rowData.name
      slot.nameEl.title = `${rowData.name} (${rowData.rarity || '未知'}) · 最低挂单 ${fmtPrice(rowData.lo)} · 中位价估算 ${fmtPrice(rowData.mid)}`
      const rar = rowData.rarity || '未知'
      slot.rarityEl.textContent = rar
      slot.rarityEl.setAttribute('data-rarity', rowData.rarity || '')
      slot.loEl.textContent = rowData.off ? '已下架' : fmtPrice(rowData.lo)
      slot.midEl.textContent = rowData.off ? '--' : fmtPrice(rowData.mid)
      slot.hiEl.textContent = rowData.off ? '--' : fmtPrice(rowData.hi)
      slot.qtyEl.textContent = rowData.off ? '0' : String(rowData.n ?? 0)
      slot.flowEl.textContent = lastState?.source === 'server' ? '—' : rowData.sold > 0 || rowData.fills > 0 ? `${rowData.fills}笔/${rowData.sold}件` : '0'
    }
  }

  /* ── Chrome & View Synchronization ───────────────────────────────────── */

  function syncToolbarState() {
    root.querySelectorAll('[data-board-view]').forEach((b) => {
      b.classList.toggle('is-primary', b.getAttribute('data-board-view') === boardView)
    })
    root.querySelectorAll('[data-chart]').forEach((b) => {
      b.classList.toggle('is-primary', b.getAttribute('data-chart') === chartKind)
    })
    root.querySelectorAll('[data-range]').forEach((b) => {
      b.classList.toggle('is-primary', Number(b.getAttribute('data-range')) === rangeDays)
    })
    root.querySelectorAll('[data-bar-min]').forEach((b) => {
      b.classList.toggle('is-primary', Number(b.getAttribute('data-bar-min')) === barMin)
    })
    root.querySelectorAll('[data-board-move]').forEach((b) => {
      b.classList.toggle('is-primary', b.getAttribute('data-board-move') === boardMove)
    })
    els.chartGroup.hidden = boardView !== 'quotes'
    const showBarMin = rangeDays === 0 && (boardView === 'board' || chartKind !== 'line')
    els.barMinGroup.hidden = !showBarMin
    els.paneQuotes.hidden = boardView !== 'quotes'
    els.paneBoard.hidden = boardView !== 'board'
  }

  function syncSortHeaders() {
    const labels = {
      name: '称号',
      rarity: '稀有度',
      lo: '最低挂单',
      mid: '中位价估算',
      hi: '最高价',
      n: '在售数',
      sold: lastState?.source === 'server' ? '成交未知' : '估量',
    }
    els.sortHead.querySelectorAll('[data-sort]').forEach((btn) => {
      const col = btn.getAttribute('data-sort')
      const active = col === sortCol
      btn.classList.toggle('is-sorted', active)
      btn.textContent = active ? `${labels[col]} ${sortDir > 0 ? '↑' : '↓'}` : labels[col]
    })
  }

  function renderStatus(state) {
    const parts = []
    const cov = state.market?.coverage
    if (cov) {
      parts.push(cov.complete === true ? `完整 ${cov.fetchedPages}/${cov.expectedPages} 页` : '行情数据不足')
    }
    if (state.statusText) {
      parts.push(state.statusText)
    } else if (state.lastErr) {
      const when = state.lastAt ? new Date(state.lastAt).toLocaleString('zh-CN') : '尚无成功采集'
      parts.push(`上次采集 ${when} · 本轮失败`)
    } else if (state.lastAt) {
      parts.push(`更新时间：${new Date(state.lastAt).toLocaleString('zh-CN')}`)
    }
    els.status.textContent = parts.join(' · ')
  }

  function renderAnchors(anchors) {
    const list = Array.isArray(anchors) ? anchors : []
    const byRole = new Map()
    for (let i = 0; i < list.length; i++) byRole.set(list[i].role, list[i])
    const frag = doc.createDocumentFragment()
    for (let i = 0; i < ANCHOR_ROLES.length; i++) {
      const r = ANCHOR_ROLES[i]
      const a = byRole.get(r.id)
      if (!a) continue
      const card = doc.createElement('div')
      card.className = 'lsb-title-quotes-card'
      const key = `${a.name}@${a.rarity ?? ''}`
      card.setAttribute('data-anchor-key', key)
      card.style.cursor = 'pointer'
      card.innerHTML =
        `<span class="lsb-row-desc"><span class="lsb-title-quotes-pip" style="background:${r.color}"></span>${escHtml(r.label)}</span>` +
        `<strong>${escHtml(a.name)}</strong>` +
        `<span class="lsb-row-desc lsb-extra-num">${escHtml(a.rarity || '未知')} · ${escHtml(fmtPrice(a.price))} 积分</span>`
      frag.appendChild(card)
    }
    els.anchors.replaceChildren(frag)
  }

  function resolveRowData(key) {
    if (!key) return null
    if (adapter?.isEngine && typeof adapter.getRowByKey === 'function') {
      const row=adapter.getRowByKey(key, { rangeDays })
      if (row) return row
      if (adapter.engine?.getWatches?.().some(w=>w.key===key)) return {...splitKey(key),key,off:true,n:0,fills:0,sold:0}
      return null
    }
    const idx = rowIndexByKey.get(key)
    return idx != null ? allRows[idx] : null
  }

  function renderWatchList() {
    const specs = adapter.engine?.getWatches?.() || []
    const host = root.querySelector('[data-watch-list]')
    root.querySelector('[data-watch-count]').textContent = String(specs.length)
    root.querySelector('[data-watch-view]').classList.toggle('is-primary',viewWatches)
    host.hidden = !viewWatches
    if (!viewWatches) return
    host.replaceChildren()
    for (const w of specs) {
      const row = resolveRowData(w.key)
      const btn = doc.createElement('button'); btn.type='button'; btn.className='lsb-extra-btn is-sm'
      btn.setAttribute('data-watch-key',w.key); btn.textContent = w.key + ' | ' + (row && !row.off ? fmtPrice(row.lo) : '暂无挂单')
      const del = doc.createElement('button'); del.type='button'; del.className='lsb-extra-btn is-sm'; del.textContent='移除'; del.setAttribute('data-watch-remove',w.key)
      host.append(btn,del)
    }
  }
  let alertEditorKey = null
  function renderDetailDrawer(syncDraw = false) {
    const rowData = resolveRowData(selectedKey)
    if (!selectedKey || !rowData) {
      els.detail.hidden = true
      return
    }
    els.detail.hidden = false
    const controls = root.querySelector('[data-watch-controls]')
    const watch = adapter.engine?.getWatches?.().find(x=>x.key===selectedKey)
    controls.hidden = !adapter.engine?.setWatch
    controls.querySelector('[data-watch-toggle]').textContent = watch ? '移除自选' : '加入自选'
    if (alertEditorKey !== selectedKey) {
      alertEditorKey = selectedKey
      controls.querySelector('[data-alert-below]').value = watch?.below ?? ''
      controls.querySelector('[data-alert-above]').value = watch?.above ?? ''
      controls.querySelector('[data-alert-enabled]').checked = !!watch?.enabled
      controls.querySelector('[data-alert-message]').textContent = ''
    }
    const analysis = root.querySelector('[data-price-analysis]')
    const dist = describeListingDistribution(lastState?.market,selectedKey)
    analysis.textContent = dist.levelCount ? '当前挂单价位分布 ('+dist.levelCount+'档) | '+dist.levels.map(([p,q])=>fmtPrice(p)+' × '+q).join(' | ') + (dist.levelCount>dist.levels.length?' …':'') : ''
    els.detail.setAttribute('data-key', selectedKey)
    els.detailName.textContent = rowData.name
    els.detailRarity.textContent = rowData.rarity || '未知'
    els.detailRarity.setAttribute('data-rarity', rowData.rarity || '')
    const flowText = lastState?.source === 'server' ? '成交未知' : `估 ${rowData.fills} 笔 ${rowData.sold} 件`
    els.detailMeta.textContent = rowData.off
      ? `已下架 · ${flowText}`
      : `最低挂单 ${fmtPrice(rowData.lo)} · 中位价估算 ${fmtPrice(rowData.mid)} · 最高 ${fmtPrice(rowData.hi)} · 上架 ${rowData.n} 个 · ${flowText}`

    const chart = ensureDetailChart()
    if (lastState?.source === 'server') {
      const item = historyFor(rowData.name, rowData.rarity)
      if (item.data?.candles.length >= 2) {
        const first=item.data.candles[0], last=item.data.candles.at(-1)
        analysis.textContent += ' | 最低挂单收盘变化 '+fmtPct((last.close-first.close)/first.close)
        if (first.totalQty != null && last.totalQty != null) analysis.textContent += ' | 在售数量变化 '+(last.totalQty-first.totalQty)+' ('+first.totalQty+' → '+last.totalQty+')'
      }
      const label = '服务器最低挂单价历史'
      const bars = item.data?.candles || []
      let footnote = label + ' | 非成交价'
      if (item.data) footnote += ' | 缺失时段不补价 | ' + new Date(item.data.fetchedAt).toLocaleString('zh-CN') + ' | ' + (item.data.intervalMs / 60000) + ' min'
      if (chartKind === 'line') {
        chart.setData({ kind: 'line', series: historyLineSeries([{ data: item.data, series: { id: 'floor', label, color: '#2a9a7c' } }]), rangeDays, emptyText: historyText([item]) }, {sync: syncDraw})
      } else {
        chart.setData({ kind: 'candles', bars, periodMs: item.data?.intervalMs, rangeDays, barMin, emptyText: historyText([item]) }, {sync: syncDraw})
        if (bars.length > 1) {
          const gaps = (bars.at(-1).ts - bars[0].ts) / item.data.intervalMs + 1 - bars.length
          if (gaps > 0) footnote += ' | K线按有记录的周期排列，中间 ' + gaps + ' 个周期无记录'
        }
      }
      if (item.status !== 'ready') footnote += ' | ' + historyText([item])
      els.detailFootnote.textContent = footnote
      return
    }
    if (chartKind === 'line') {
      const lineData = adapter.getTitleLines(selectedKey, { rangeDays, barMin }) || {}
      chart.setData(
        {
          kind: 'line',
          points: lineData.points,
          series: lineData.series,
          keys: lineData.keys || TITLE_LINE_KEYS,
          rangeDays,
          emptyText: '该称号在所选时间窗内快照不足，无法绘制高低折线',
        },
        { sync: syncDraw },
      )
      els.detailFootnote.textContent = '挂单高低 · 非成交'
    } else {
      const cData = adapter.getTitleCandles(selectedKey, { rangeDays, barMin }) || {}
      chart.setData(
        {
          kind: 'candles',
          buffer: cData.buffer,
          bars: cData.bars,
          overlays: cData.overlays,
          periodMs: cData.periodMs,
          rangeDays,
          barMin,
          emptyText: '该称号在所选时间窗内暂无 K 线数据',
        },
        { sync: syncDraw },
      )
      els.detailFootnote.textContent = '挂单合成 · 非成交'
    }
  }

  function renderBoardPane(state, syncDraw = false) {
    const hasAnySeries = (state.snapCount ?? state.series?.length ?? 0) > 0 || (state.rows?.length || 0) > 0 || totalTrackedCount > 0
    if (!hasAnySeries) {
      els.boardChips.replaceChildren()
      els.boardChartWrap.hidden = true
      els.boardMoversHost.replaceChildren()
      els.boardEmpty.hidden = false
      els.boardEmpty.textContent = '还没采到行情。打开交易页或等下一轮巡检。'
      return
    }
    els.boardEmpty.hidden = true
    els.boardChartWrap.hidden = false

    // Rarity index chips
    let rarities = state.rarities
    if (!Array.isArray(rarities)) {
      const set = new Set()
      for (let i = 0; i < allRows.length; i++) set.add(allRows[i].rarity ?? '')
      rarities = [...set].sort((a, b) => (RARITY_RANK[b] ?? 0) - (RARITY_RANK[a] ?? 0) || a.localeCompare(b, 'zh-CN'))
    }
    const chipFrag = doc.createDocumentFragment()
    const mkChip = (label, isAll, rarityVal) => {
      const b = doc.createElement('button')
      b.type = 'button'
      const active = isAll ? boardRarity === null : boardRarity === rarityVal
      b.className = `lsb-title-quotes-chip${active ? ' is-primary' : ''}`
      b.setAttribute('data-board-idx', isAll ? 'all' : 'rarity')
      if (!isAll) b.setAttribute('data-rarity', rarityVal)
      b.textContent = label
      return b
    }
    chipFrag.appendChild(mkChip('总指数', true, null))
    for (let i = 0; i < rarities.length; i++) {
      const r = rarities[i]
      chipFrag.appendChild(mkChip(r === '' ? '未知' : r, false, r))
    }
    els.boardChips.replaceChildren(chipFrag)

    // Index K-line chart with SMA5 / SMA20 / Bollinger
    const idxData = adapter.getIndexCandles(boardRarity, { rangeDays, barMin }) || {}
    const chart = ensureIndexChart()
    chart.setData(
      {
        kind: 'candles',
        buffer: idxData.buffer,
        bars: idxData.bars,
        overlays: idxData.overlays,
        periodMs: idxData.periodMs,
        rangeDays,
        barMin,
        emptyText: '这个时间窗还不够画指数',
      },
      { sync: syncDraw },
    )

    // Movers (Top 10 up / Top 10 down / listed / delisted)
    const pack = adapter.getMovers({ rangeDays, mode: boardMove }) || {}
    if (pack.emptyWindow || (!pack.up?.length && !pack.down?.length && !pack.listed?.length && !pack.delisted?.length)) {
      els.boardMoversHost.innerHTML = '<div class="lsb-empty">没有可比的涨跌</div>'
      return
    }
    const nameBtn = (row) =>
      `<button type="button" class="lsb-title-quotes-name" data-board-key="${escHtml(row.key)}">${escHtml(row.name)}</button>`
    const moverLine = (row, isUp) => {
      const sign = row.delta > 0 ? '+' : ''
      const cls = isUp ? 'is-up' : 'is-down'
      return `<div class="lsb-title-quotes-mover">${nameBtn(row)}<span class="lsb-extra-num lsb-extra-delta ${cls}">${sign}${escHtml(fmtPrice(row.delta))} · ${escHtml(fmtPct(row.pct))} · ${state.source === 'server' ? '成交未知' : `估 ${row.fills || 0}笔 ${row.sold || 0}件`}</span></div>`
    }
    const summarySide = (label, items) => {
      if (!items?.length) return ''
      const shown = items.slice(0, 20)
      const tail = items.length > 20 ? ' 等' : ''
      return `<div class="lsb-row-desc" style="margin-top:6px">${label} ${items.length}：${shown.map(nameBtn).join('、')}${tail}</div>`
    }
    els.boardMoversHost.innerHTML =
      `<div class="lsb-title-quotes-movers">` +
        `<div class="lsb-title-quotes-mover-col"><div class="lsb-row-desc" style="font-weight:600;margin-bottom:4px">涨幅 Top 10</div>${(pack.up || []).map((r) => moverLine(r, true)).join('') || '<div class="lsb-empty">暂无</div>'}</div>` +
        `<div class="lsb-title-quotes-mover-col"><div class="lsb-row-desc" style="font-weight:600;margin-bottom:4px">跌幅 Top 10</div>${(pack.down || []).map((r) => moverLine(r, false)).join('') || '<div class="lsb-empty">暂无</div>'}</div>` +
      `</div>` +
      summarySide('新上', pack.listed) +
      summarySide('下架', pack.delisted)
  }

  function update(nextProvider = null, { sync = false } = {}) {
    if (disposed) return
    if (nextProvider) adapter = buildFallbackAdapter(nextProvider)
    const state = adapter.getBoardState({ rangeDays, barMin }) || {}
    if (state.source !== 'server' && lastState?.source === 'server') clearHistory()
    visibleHistory.clear()
    lastState = state
    const histToolbar = root.querySelector('[data-history-toolbar]')
    histToolbar.hidden = state.source !== 'server'
    histToolbar.querySelector('[data-history-period]').value = historyInterval || ''
    renderWatchList()
    const note = root.querySelector('[data-quotes-price-note]')
    if (note) note.textContent = state.source === 'server' ? '服务器公开挂单 | 总览与称号图表使用最低挂单价历史；大盘为当前会话指数，不推断成交' : '成交为挂单剩余变化的估计，含下架/撤单，不是真成交'
    allRows = Array.isArray(state.rows) ? state.rows : []
    rowIndexByKey.clear()
    for (let i = 0; i < allRows.length; i++) rowIndexByKey.set(allRows[i].key, i)

    syncToolbarState()
    syncSortHeaders()
    renderStatus(state)

    if (boardView === 'quotes') {
      renderAnchors(state.anchors)
      if (state.source === 'server') {
        const scope = rangeDays+'|'+barMin+'|'+historyInterval
        if (historyScope !== scope || !historyAnchors?.length) { historyScope=scope; historyAnchors=(state.anchors || []).slice(0,4) }
        const entries = historyAnchors.map(a => {
          const role = ANCHOR_ROLES.find(r => r.id === a.role)
          return { ...historyFor(a.name, a.rarity), series: { id: a.role, label: a.name + ' (' + a.rarity + ')', color: role?.color || '#2a9a7c' } }
        })
        const series = historyLineSeries(entries)
        els.overviewLegend.textContent = '服务器各锚点的最低挂单价历史，非成交价；缺失时段不补价'
        const ready = entries.find(e => e.data)
        if (ready) els.overviewLegend.textContent += ' | ' + (ready.data.intervalMs / 60000) + ' min | ' + new Date(ready.data.fetchedAt).toLocaleString('zh-CN')
        if (entries.some(e => e.status !== 'ready')) els.overviewLegend.textContent += ' | ' + historyText(entries)
        for (const e of entries) {
          const el = doc.createElement('span'); el.style.color = e.series.color; el.textContent = ' | ' + e.series.label
          els.overviewLegend.appendChild(el)
        }
        ensureOverviewChart().setData({ kind: 'line', series, rangeDays, emptyText: historyText(entries) }, { sync })
      } else {
        els.overviewLegend.innerHTML = ANCHOR_ROLES.map(r => `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:${r.color}"></i>${escHtml(r.label)}</span>`).join('')
      const anchorData = adapter.getAnchorSeries({ rangeDays, barMin }) || {}
      const snapCnt = state.snapCount ?? state.series?.length ?? 0
      ensureOverviewChart().setData(
        {
          kind: 'line',
          series: anchorData.series,
          points: anchorData.points,
          keys: anchorData.keys || ANCHOR_ROLES,
          rangeDays,
          emptyText: snapCnt === 1
            ? '再等一轮巡检后开始绘制折线。'
            : '还没采到行情。打开交易页或等下一轮巡检。',
        },
        { sync },
      )
      }
      refilterAndSort()
      renderDetailDrawer(sync)
    } else {
      renderBoardPane(state, sync)
    }
    for (const key of historyReload) if (!visibleHistory.has(key)) historyReload.delete(key)
    if (state.source === 'server') {
      const now = Date.now(), until = historyWaitUntil(now)
      const status = histToolbar.querySelector('[data-history-status]')
      const text = '最近500个时间桶' + (until > now ? ' | 请求暂缓，' + new Date(until).toLocaleTimeString('zh-CN') + ' 后可刷新' : '')
      if (status.textContent !== text) status.textContent = text
    }
  }

  function selectKey(key, { switchToQuotes = true, sync = true } = {}) {
    selectedKey = key || null
    if (switchToQuotes && boardView !== 'quotes') {
      boardView = 'quotes'
      persistPrefs()
    }
    update(null, { sync })
    if (selectedKey && onSelectTitle) {
      onSelectTitle(resolveRowData(selectedKey) || { key: selectedKey })
    }
  }

  /* ── Single Delegated Event Listeners ────────────────────────────────── */

  const onClick = (e) => {
    const target = e.target
    if (!target) return

    if (target.closest?.('[data-history-reload]')) { reloadHistory(); update(null,{sync:true}); return }
    if (target.closest?.('[data-watch-view]')) { viewWatches=!viewWatches; renderWatchList(); return }
    const watchKey = target.closest?.('[data-watch-key]')?.getAttribute('data-watch-key')
    if (watchKey) { selectKey(watchKey); return }
    const removeWatch = target.closest?.('[data-watch-remove]')?.getAttribute('data-watch-remove')
    if (removeWatch) { adapter.engine?.setWatch?.(removeWatch,null); alertEditorKey=null;update(null,{sync:true});return }
    if (selectedKey && target.closest?.('[data-watch-toggle]')) {
      const old=adapter.engine?.getWatches?.().find(x=>x.key===selectedKey)
      adapter.engine?.setWatch?.(selectedKey,old?null:{enabled:false});alertEditorKey=null;update(null,{sync:true});return
    }
    if (selectedKey && target.closest?.('[data-alert-save]')) {
      const read=n=>root.querySelector(n).value===''?null:Number(root.querySelector(n).value)
      const below=read('[data-alert-below]'),above=read('[data-alert-above]'),enabled=root.querySelector('[data-alert-enabled]').checked
      const msg=root.querySelector('[data-alert-message]')
      if ([below,above].some(x=>x!=null&&(!Number.isFinite(x)||x<=0||x>Number.MAX_SAFE_INTEGER)) || (below!=null&&above!=null&&above<=below) || (enabled&&below==null&&above==null)) { msg.textContent='阈值无效';return }
      adapter.engine?.setWatch?.(selectedKey,{below,above,enabled});update(null,{sync:true});msg.textContent='已保存';return
    }
    const viewBtn = target.closest?.('[data-board-view]')
    if (viewBtn) {
      const next = viewBtn.getAttribute('data-board-view')
      if (next && next !== boardView) {
        boardView = next
        persistPrefs()
        update(null, { sync: true })
      }
      return
    }

    const chartBtn = target.closest?.('[data-chart]')
    if (chartBtn) {
      const next = chartBtn.getAttribute('data-chart') === 'line' ? 'line' : 'candle'
      if (next !== chartKind) {
        chartKind = next
        persistPrefs()
        update(null, { sync: true })
      }
      return
    }

    const rangeBtn = target.closest?.('[data-range]')
    if (rangeBtn) {
      const next = Number(rangeBtn.getAttribute('data-range'))
      if (Number.isFinite(next) && next !== rangeDays) {
        rangeDays = next
        persistPrefs()
        update(null, { sync: true })
      }
      return
    }

    const barBtn = target.closest?.('[data-bar-min]')
    if (barBtn) {
      const next = Number(barBtn.getAttribute('data-bar-min'))
      if (QUOTES_CONSTANTS.VALID_BAR_MINS.includes(next) && next !== barMin) {
        barMin = next
        persistPrefs()
        update(null, { sync: true })
      }
      return
    }

    const rarityBtn = target.closest?.('[data-rarity-filter]')
    if (rarityBtn) {
      rarityFilter = rarityBtn.getAttribute('data-rarity-filter') || 'ALL'
      els.rarityFilterHost.querySelectorAll('[data-rarity-filter]').forEach((b) => {
        b.classList.toggle('is-primary', b.getAttribute('data-rarity-filter') === rarityFilter)
      })
      scrollTop = 0
      els.viewport.scrollTop = 0
      refilterAndSort()
      return
    }

    const sortBtn = target.closest?.('[data-sort]')
    if (sortBtn) {
      const col = sortBtn.getAttribute('data-sort')
      if (col) {
        if (sortCol === col) sortDir = -sortDir
        else {
          sortCol = col
          sortDir = col === 'name' || col === 'lo' || col === 'mid' ? 1 : -1
        }
        syncSortHeaders()
        refilterAndSort()
      }
      return
    }

    const rowEl = target.closest?.('.lsb-extra-vrow[data-key]')
    if (rowEl) {
      const key = rowEl.getAttribute('data-key')
      selectedKey = selectedKey === key ? null : key
      paintVirtualWindow()
      renderDetailDrawer(true)
      if (selectedKey && onSelectTitle) {
        onSelectTitle(resolveRowData(selectedKey) || { key: selectedKey })
      }
      return
    }

    const anchorEl = target.closest?.('[data-anchor-key]')
    if (anchorEl) {
      selectKey(anchorEl.getAttribute('data-anchor-key'), { switchToQuotes: true, sync: true })
      return
    }

    if (target.closest?.('[data-detail-close]')) {
      selectedKey = null
      els.detail.hidden = true
      paintVirtualWindow()
      return
    }

    const idxChip = target.closest?.('[data-board-idx]')
    if (idxChip) {
      boardRarity = idxChip.getAttribute('data-board-idx') === 'all'
        ? null
        : (idxChip.getAttribute('data-rarity') ?? '')
      renderBoardPane(lastState || {}, true)
      return
    }

    const moveBtn = target.closest?.('[data-board-move]')
    if (moveBtn) {
      boardMove = moveBtn.getAttribute('data-board-move') === 'range' ? 'range' : 'short'
      syncToolbarState()
      renderBoardPane(lastState || {}, true)
      return
    }

    const moverJump = target.closest?.('[data-board-key]')
    if (moverJump) {
      selectKey(moverJump.getAttribute('data-board-key'), { switchToQuotes: true, sync: true })
    }
  }

  const onInput = (e) => {
    if (e.target === els.searchInput) {
      searchQuery = els.searchInput.value || ''
      scrollTop = 0
      els.viewport.scrollTop = 0
      refilterAndSort()
    }
  }

  const onChange = (e) => {
    if (e.target.matches?.('[data-history-period]')) { historyInterval=e.target.value || null; persistPrefs();update(null,{sync:true});return }
    if (e.target === els.hideOffCheck) {
      hideOff = !!els.hideOffCheck.checked
      scrollTop = 0
      els.viewport.scrollTop = 0
      refilterAndSort()
    }
  }

  const onScroll = () => {
    scrollTop = els.viewport.scrollTop || 0
    if (scheduler) scheduler.scheduleFrame(`quotes-vscroll:${root.id || 'main'}`, paintVirtualWindow)
    else paintVirtualWindow()
  }

  root.addEventListener('click', onClick)
  root.addEventListener('input', onInput)
  root.addEventListener('change', onChange)
  els.viewport.addEventListener('scroll', onScroll, { passive: true })

  // Initial render
  update(null, { sync: true })

  function dispose() {
    if (disposed) return
    disposed = true
    clearHistory()
    root.removeEventListener('click', onClick)
    root.removeEventListener('input', onInput)
    root.removeEventListener('change', onChange)
    els.viewport.removeEventListener('scroll', onScroll)
    overviewChart?.dispose()
    detailChart?.dispose()
    indexChart?.dispose()
    overviewChart = detailChart = indexChart = null
    poolRows.length = 0
    root.remove()
  }

  return {
    root,
    update,
    selectKey,
    setView(view) {
      boardView = view === 'board' ? 'board' : 'quotes'
      persistPrefs()
      update(null, { sync: true })
    },
    setRange(days) {
      rangeDays = Number(days) || 0
      persistPrefs()
      update(null, { sync: true })
    },
    setChartKind(kind) {
      chartKind = kind === 'line' ? 'line' : 'candle'
      persistPrefs()
      update(null, { sync: true })
    },
    setBarMin(m) {
      if (QUOTES_CONSTANTS.VALID_BAR_MINS.includes(Number(m))) {
        barMin = Number(m)
        persistPrefs()
        update(null, { sync: true })
      }
    },
    getState: () => ({
      boardView,
      chartKind,
      rangeDays,
      barMin,
      chartH,
      boardRarity,
      boardMove,
      searchQuery,
      rarityFilter,
      hideOff,
      sortCol,
      sortDir,
      selectedKey,
      totalRows: totalTrackedCount,
      filteredCount,
      poolSize: poolRows.length,
    }),
    charts: () => ({ overview: overviewChart, detail: detailChart, index: indexChart }),
    dispose,
  }
}

/**
 * Mount collapsible market quotes embed on `/gacha_market` above the listings section.
 */
export function mountMarketEmbed({ doc = globalThis.document, win = globalThis.window, scheduler = null, storage = null, provider = null } = {}) {
  if (!doc) return null
  const sections = [...doc.querySelectorAll('.gacha-market-section')]
  const sold = sections.find((s) => /在售(交易|列表)/.test(s.querySelector('h2')?.textContent || ''))
  if (!sold || !sold.parentNode) return null

  let embedEl = doc.querySelector('.lsb-title-quotes-embed')
  if (!embedEl) {
    embedEl = doc.createElement('section')
    embedEl.className = 'lsb-title-quotes-embed'
    embedEl.innerHTML =
      `<details class="lsb-title-quotes-fold">` +
        `<summary class="lsb-title-quotes-fold-sum"><strong>称号行情</strong><span class="lsb-row-desc" data-embed-status>展开查看实时行情、K线与大盘</span></summary>` +
        `<div class="lsb-title-quotes-fold-body" data-embed-body></div>` +
      `</details>`
    sold.parentNode.insertBefore(embedEl, sold)
  }

  const body = embedEl.querySelector('[data-embed-body]')
  const details = embedEl.querySelector('details')
  const board = createQuotesBoard(body, {
    doc,
    win,
    scheduler,
    storage,
    provider,
    showHeader: false,
    isHistoryVisible: () => details.open,
  })
  const onToggle = () => { if (details.open) board.update(provider,{sync:true}) }
  details.addEventListener('toggle',onToggle)

  function syncEmbedStatus(nextProvider) {
    const status = nextProvider?.status?.()
    const label = embedEl.querySelector('[data-embed-status]')
    if (!label) return
    label.textContent = status?.source === 'server'
      ? `服务器公开挂单${status.stale ? ' · 陈旧' : ''}${status.fetchedAt ? ` · 快照 ${new Date(status.fetchedAt).toLocaleString('zh-CN')}` : ' · 等待完整快照'}${status.lastErr ? ' · 本轮失败' : ''}`
      : '展开查看实时行情、K线与大盘'
  }
  syncEmbedStatus(provider)
  return {
    el: embedEl,
    board,
    update(nextProvider) {
      if (nextProvider) provider = nextProvider
      board.update(nextProvider)
      syncEmbedStatus(provider)
    },
    dispose() {
      details.removeEventListener('toggle',onToggle)
      board.dispose()
      embedEl.remove()
    },
  }
}
