/**
 * Shared contracts, columnar TypedArray layouts, integer ID interner,
 * RPC/event constants, and pure domain utilities for linuxsb-extra.
 *
 * Pure ES module, zero external dependencies, browser + Node/JSDOM compatible.
 */

import { COMMAND_SHORTCUT_OPTIONS, DEFAULT_COMMAND_SHORTCUT } from './ui/command-shortcuts.js'

export const EXTRA_PLUGIN_ID = 'points-title-workbench-extra'
export const EXTRA_PLUGIN_NAME = '积分-称号工作台'
export const EXTRA_VERSION = '2.4.27'

export const LEGACY_PLUGIN_IDS = Object.freeze({
  QUOTES: 'title-quotes',
  PLANNER: 'title-forge-planner',
  WORKBENCH: 'points-title-workbench',
  POINTS_LEDGER: 'points-ledger',
  FORGE_SELECT: 'title-forge-select',
})

export const EXTRA_PERMISSIONS = Object.freeze(['read', 'storage', 'ui', 'events'])

export const EXTRA_CONFIG_SCHEMA = Object.freeze({
  marketSource: Object.freeze({ type: 'select', label: '行情数据源（服务器每 5 分钟，仅公开挂单）', default: 'local', options: [
    { value: 'local', label: '本地站内采集（默认）' }, { value: 'server', label: '服务器 · linuxsb-wiki.ccwu.cc（不发送账号信息）' },
  ] }),
  intervalSec: Object.freeze({ type: 'number', label: '行情巡检间隔 (秒)', default: 30 }),
  keepDays: Object.freeze({ type: 'number', label: '行情保留天数', default: 90 }),
  pointsIntervalHours: Object.freeze({ type: 'number', label: '积分自动快照间隔 (小时)', default: 6 }),
  pointsKeepDays: Object.freeze({ type: 'number', label: '积分保留天数', default: 365 }),
  commandShortcut: Object.freeze({ type: 'select', label: '命令面板快捷键', default: DEFAULT_COMMAND_SHORTCUT, options: COMMAND_SHORTCUT_OPTIONS, desc: '输入、编辑、组合输入和已有对话框内不会触发；系统保留的组合键可能不可用。' }),
  enableMarketEmbed: Object.freeze({ type: 'switch', label: '交易页内嵌行情面板', default: true }),
  enableForgeSelect: Object.freeze({ type: 'switch', label: '熔炼页材料筛选助手', default: true }),
  concurrency: Object.freeze({ type: 'number', label: '市场分页并发数', default: 4 }),
})

export function createExtraManifest(overrides = {}) {
  return {
    id: EXTRA_PLUGIN_ID,
    name: EXTRA_PLUGIN_NAME,
    version: EXTRA_VERSION,
    description: '独立高性能积分-称号工作台：市场行情K线/大盘/浮窗、UR 合成路径最优规划、熔炼材料筛选与积分趋势分析，支持全局命令面板',
    author: 'you',
    requires: { base: '^2.0.0' },
    permissions: [...EXTRA_PERMISSIONS],
    config: { ...EXTRA_CONFIG_SCHEMA },
    ...overrides,
  }
}

/* ── Site URLs & Domain Constants ────────────────────────────────────────── */

export const SITE_URLS = Object.freeze({
  GACHA: '/gacha',
  GACHA_MARKET: '/gacha_market',
  GACHA_PROFILE: '/gacha_profile',
  GACHA_RECIPES: '/gacha_recipes',
  GACHA_FORGE: '/gacha_forge_center',
  GACHA_RECYCLE: '/gacha_recycle_center',
})

export const SOURCE_KEYS = Object.freeze(['points', 'recipes', 'gacha', 'inventory', 'market'])

export const SOURCE_NAMES = Object.freeze({
  points: '积分',
  recipes: '合成表',
  gacha: '抽取概率',
  inventory: '我的库存',
  market: '称号行情',
})

export const SOURCE_STATUS = Object.freeze({
  IDLE: 'idle',
  LOADING: 'loading',
  OK: 'ok',
  PARTIAL: 'partial',
  STALE: 'stale',
  UNAVAILABLE: 'unavailable',
})

export const QUOTES_CONSTANTS = Object.freeze({
  MERGE_MS: 12 * 3600e3,
  BOOK_STALE_MS: 3 * 3600e3,
  MOVER_TOP: 10,
  FORCE_DEBOUNCE_MS: 5000,
  WATCH_MS: 10000,
  WATCH_TTL_MS: 15000,
  WATCH_BEAT_MS: 5000,
  MAX_PAGES: 40,
  VALID_BAR_MINS: Object.freeze([1, 5, 15, 30, 60]),
  DEFAULT_BAR_MIN: 30,
  DEFAULT_CHART_H: 380,
  MIN_CHART_H: 240,
  MAX_CHART_H: 720,
})

export const PLANNER_CONSTANTS = Object.freeze({
  SOURCE_TIMEOUT_MS: 10000,
  MAX_EXACT_GACHA_STATES: 250000,
  APPROX_GACHA_STEPS: 2048,
  PROB_EPSILON: 1e-9,
  FORGE_PREFERENCES_VERSION: 1,
  FORGE_EXCLUSION_HINT_ID: 'lsb-title-forge-exclusion-hint',
})

export const WORKBENCH_CONSTANTS = Object.freeze({
  DEFAULT_RECT: Object.freeze({ left: 42, top: 56, width: 820, height: 650 }),
  DEFAULT_FLOAT_RECT: Object.freeze({ width: 560, height: 640, right: 16, bottom: 130 }),
  TABS: Object.freeze(['overview', 'points', 'market', 'forge']),
  TAB_LABELS: Object.freeze({
    overview: '总览',
    points: '积分',
    market: '行情',
    forge: 'UR 规划',
  }),
})

export const STORAGE_KEYS = Object.freeze({
  RAW_PREFIX: 'lsb_base',
  EXTRA_PREFIX: `lsb_base:${EXTRA_PLUGIN_ID}:`,
  INTERNER_TABLE: 'interner:v1',
  QUOTES_PACK: 'quotes-pack:v1',
  QUOTES_DELTA: 'quotes-delta:v1',
  QUOTES_BOOK: 'quotes-book:v1',
  QUOTES_MARKET: 'quotes-market:v1',
  QUOTES_PREFS: 'quotes-prefs:v1',
  QUOTES_WATCH_BEAT: 'watchBeat',
  PLANNER_SNAPSHOT: 'planner-snapshot:v1',
  FORGE_PREFS: 'forge-preferences',
  POINTS_PACK: 'points-pack:v1',
  WORKBENCH_UI: 'workbench-ui:v1',
  LEGACY_QUOTES_NS: LEGACY_PLUGIN_IDS.QUOTES,
  LEGACY_PLANNER_NS: LEGACY_PLUGIN_IDS.PLANNER,
  LEGACY_WORKBENCH_NS: LEGACY_PLUGIN_IDS.WORKBENCH,
  LEGACY_POINTS_NS: LEGACY_PLUGIN_IDS.POINTS_LEDGER,
  LEGACY_FORGE_SELECT_NS: LEGACY_PLUGIN_IDS.FORGE_SELECT,
})

/* ── RPC & Event Names ───────────────────────────────────────────────────── */

export const RPC = Object.freeze({
  // Canonical standalone extra RPCs
  EXTRA_OPEN: 'extra-workbench:open',
  EXTRA_STATE: 'extra-workbench:state',
  EXTRA_REFRESH: 'extra-workbench:refresh',
  EXTRA_DEBUG: 'extra-workbench:debug',
  EXTRA_OPEN_FLOAT: 'extra-workbench:open-float',
  // Legacy-compatible RPC names (registered safely if unclaimed)
  WORKBENCH_OPEN: 'points-title-workbench:open',
  WORKBENCH_DEBUG: 'points-title-workbench:debug',
  QUOTES_MARKET_DATA: 'title-quotes:market-data',
  QUOTES_REFRESH: 'title-quotes:refresh',
  QUOTES_DEBUG: 'title-quotes:debug',
  QUOTES_OPEN_FLOAT: 'title-quotes:open-float',
  PLANNER_REFRESH: 'title-forge-planner:refresh',
  PLANNER_CALCULATE: 'title-forge-planner:calculate',
  PLANNER_DEBUG: 'title-forge-planner:debug',
  // Sibling plugin RPCs (read-only consumption when sibling is active)
  POINTS_LEDGER_SERIES: 'points-ledger:series',
  POINTS_LEDGER_DEBUG: 'points-ledger:debug',
  FORGE_SELECT_DEBUG: 'title-forge-select:debug',
})

export const EVENTS = Object.freeze({
  QUOTES_UPDATED: 'quotes:updated',
  QUOTES_ERROR: 'quotes:error',
  QUOTES_WATCH: 'quotes:watch',
  PLANNER_UPDATED: 'planner:updated',
  POINTS_UPDATED: 'points:updated',
  WORKBENCH_OPENED: 'workbench:opened',
  WORKBENCH_CLOSED: 'workbench:closed',
  WORKBENCH_TAB: 'workbench:tab',
  SOURCE_STATUS: 'source:status',
  STORAGE_FLUSHED: 'storage:flushed',
  COEXISTENCE_CHANGED: 'coexistence:changed',
})

/* ── Rarity Encoding (Uint8 0..5) ────────────────────────────────────────── */

export const RARITY_COUNT = 6

export const RARITY_CODE = Object.freeze({
  UNKNOWN: 0,
  N: 1,
  R: 2,
  SR: 3,
  SSR: 4,
  UR: 5,
})

export const RARITY_BY_CODE = Object.freeze(['', 'N', 'R', 'SR', 'SSR', 'UR'])
export const RARITY_LABEL = Object.freeze(['未知', 'N', 'R', 'SR', 'SSR', 'UR'])
export const RARITY_ORDER = Object.freeze(['UR', 'SSR', 'SR', 'R', 'N', ''])

export function encodeRarity(rarity) {
  if (typeof rarity === 'number') {
    return rarity >= 0 && rarity < RARITY_COUNT ? (rarity | 0) : 0
  }
  if (!rarity) return 0
  const s = String(rarity).trim().toUpperCase()
  switch (s) {
    case 'N': return 1
    case 'R': return 2
    case 'SR': return 3
    case 'SSR': return 4
    case 'UR': return 5
    default: return 0
  }
}

export function decodeRarity(code) {
  return RARITY_BY_CODE[code] ?? ''
}

/* ── Canonical Title Keys & Pure Helpers ─────────────────────────────────── */

export function titleKey(name, rarity) {
  return `${name ?? ''}@${rarity ?? ''}`
}

export function splitKey(key) {
  const s = String(key ?? '')
  const i = s.lastIndexOf('@')
  if (i < 0) return { name: s, rarity: '' }
  return { name: s.slice(0, i), rarity: s.slice(i + 1) }
}

export function normalizeTitleKey(name, rarity) {
  const n = String(name ?? '').trim()
  const r = String(rarity ?? '').trim().toUpperCase()
  return `${n}@${r}`
}

export function finiteNumber(value, fallback = null) {
  if (value == null || (typeof value === 'string' && !value.trim())) return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Legacy zero-points guard:
 * `api.me.points === 0` is only trusted when text after the last `·` in `api.me.rank`
 * actually contains a digit; otherwise treat as unknown (`null`).
 */
export function readCurrentPoints(me) {
  const raw = me?.points
  if (raw == null) return null
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  if (n === 0) {
    const rank = String(me?.rank || '')
    const sep = rank.lastIndexOf('·')
    const pointText = sep >= 0 ? rank.slice(sep + 1) : ''
    if (!/\d/.test(pointText)) return null
  }
  return n
}

export function clampRect(rect, viewport = {}, defaults = WORKBENCH_CONSTANTS.DEFAULT_RECT, mins = null) {
  const vw = Math.max(1, finiteNumber(viewport.width, 1024))
  const vh = Math.max(1, finiteNumber(viewport.height, 768))
  const minWLimit = mins?.width ?? 320
  const minHLimit = mins?.height ?? 360
  const floorW = mins?.floorWidth ?? 220
  const floorH = mins?.floorHeight ?? 180
  const rawW = finiteNumber(rect?.width, defaults.width)
  const rawH = finiteNumber(rect?.height, defaults.height)
  const minW = Math.min(minWLimit, Math.max(floorW, vw - 16))
  const minH = Math.min(minHLimit, Math.max(floorH, vh - 16))
  const width = Math.min(Math.max(minW, rawW), Math.max(minW, vw - 16))
  const height = Math.min(Math.max(minH, rawH), Math.max(minH, vh - 16))
  const left = Math.min(Math.max(0, finiteNumber(rect?.left, defaults.left ?? 42)), Math.max(0, vw - width))
  const top = Math.min(Math.max(0, finiteNumber(rect?.top, defaults.top ?? 56)), Math.max(0, vh - height))
  return { left, top, width, height }
}

/* ── Binary Search & TypedArray Growth Primitives ────────────────────────── */

export function nextPow2(n) {
  let cap = n > 16 ? n : 16
  cap--
  cap |= cap >> 1
  cap |= cap >> 2
  cap |= cap >> 4
  cap |= cap >> 8
  cap |= cap >> 16
  return cap + 1
}

export function growTypedArray(arr, minCapacity) {
  if (arr.length >= minCapacity) return arr
  const nextCap = Math.max(minCapacity, arr.length ? arr.length * 2 : 16)
  const next = new arr.constructor(nextCap)
  next.set(arr)
  return next
}

/** First index i in [0, length] where arr[i] >= target (assumes ascending order). */
export function lowerBoundF64(arr, length, target) {
  let lo = 0
  let hi = length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (arr[mid] < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** First index i in [0, length] where arr[i] > target (assumes ascending order). */
export function upperBoundF64(arr, length, target) {
  let lo = 0
  let hi = length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (arr[mid] <= target) lo = mid + 1
    else hi = mid
  }
  return lo
}

/* ── Integer Title-ID Interner ───────────────────────────────────────────── */

export class TitleInterner {
  constructor(initialCapacity = 128) {
    const cap = Math.max(16, initialCapacity | 0)
    this._keyToId = new Map()
    this.keys = []
    this.names = []
    this.rarities = []
    this.rarityCodes = new Uint8Array(cap)
    this._size = 0
  }

  get size() {
    return this._size
  }

  /**
   * Intern a title key ("name@rarity") or (name, rarity) pair into a dense 0-based integer ID.
   */
  intern(keyOrName, rarity) {
    const key = rarity === undefined ? String(keyOrName ?? '') : `${keyOrName ?? ''}@${rarity ?? ''}`
    const existing = this._keyToId.get(key)
    if (existing !== undefined) return existing
    const id = this._size++
    let name
    let rar
    if (rarity === undefined) {
      const idx = key.lastIndexOf('@')
      if (idx < 0) {
        name = key
        rar = ''
      } else {
        name = key.slice(0, idx)
        rar = key.slice(idx + 1)
      }
    } else {
      name = String(keyOrName ?? '')
      rar = String(rarity ?? '')
    }
    if (id >= this.rarityCodes.length) {
      this.rarityCodes = growTypedArray(this.rarityCodes, id + 1)
    }
    this._keyToId.set(key, id)
    this.keys.push(key)
    this.names.push(name)
    this.rarities.push(rar)
    this.rarityCodes[id] = encodeRarity(rar)
    return id
  }

  idOf(key) {
    const id = this._keyToId.get(String(key ?? ''))
    return id === undefined ? -1 : id
  }

  has(key) {
    return this._keyToId.has(String(key ?? ''))
  }

  keyOf(id) {
    return id >= 0 && id < this._size ? this.keys[id] : ''
  }

  nameOf(id) {
    return id >= 0 && id < this._size ? this.names[id] : ''
  }

  rarityOf(id) {
    return id >= 0 && id < this._size ? this.rarities[id] : ''
  }

  rarityCodeOf(id) {
    return id >= 0 && id < this._size ? this.rarityCodes[id] : 0
  }

  toSnapshot() {
    return { v: 1, keys: this.keys.slice(0, this._size) }
  }

  loadSnapshot(snap) {
    const list = Array.isArray(snap) ? snap : Array.isArray(snap?.keys) ? snap.keys : []
    for (let i = 0; i < list.length; i++) {
      const k = list[i]
      if (typeof k === 'string' && k.length) this.intern(k)
    }
    return this
  }

  reset() {
    this._keyToId.clear()
    this.keys.length = 0
    this.names.length = 0
    this.rarities.length = 0
    this.rarityCodes.fill(0)
    this._size = 0
  }
}

export function createTitleInterner(initialCapacity = 128) {
  return new TitleInterner(initialCapacity)
}

/* ── Columnar TypedArray Buffer Factories ────────────────────────────────── */

/**
 * Global snapshot-level columnar quote store (CSR layout):
 * - Snapshot `s` covers row indices `[snapOffsets[s], snapOffsets[s + 1])`.
 * - Precomputes overall mean & per-rarity sums/counts for O(1) index charting.
 */
export function createQuoteSeriesBuffer(snapCap = 128, rowCap = 1024) {
  const sCap = Math.max(16, snapCap | 0)
  const rCap = Math.max(64, rowCap | 0)
  return {
    snapCount: 0,
    snapCap: sCap,
    snapTs: new Float64Array(sCap),
    snapOffsets: new Uint32Array(sCap + 1),
    snapOverallMid: new Float64Array(sCap),
    snapRaritySum: new Float64Array(sCap * RARITY_COUNT),
    snapRarityCount: new Uint32Array(sCap * RARITY_COUNT),
    rowCount: 0,
    rowCap: rCap,
    titleId: new Uint32Array(rCap),
    lo: new Float64Array(rCap),
    hi: new Float64Array(rCap),
    mid: new Float64Array(rCap),
    qty: new Uint32Array(rCap),
    sold: new Uint32Array(rCap),
    fills: new Uint32Array(rCap),
  }
}

export function ensureQuoteSnapCapacity(buf, neededSnaps, maxCap = Infinity) {
  if (neededSnaps <= buf.snapCap) return buf
  const nextCap = Math.min(maxCap, Math.max(neededSnaps, buf.snapCap * 2))
  if (nextCap < neededSnaps) throw new RangeError('Quote snapshot capacity exceeded')
  buf.snapTs = growTypedArray(buf.snapTs, nextCap)
  buf.snapOffsets = growTypedArray(buf.snapOffsets, nextCap + 1)
  buf.snapOverallMid = growTypedArray(buf.snapOverallMid, nextCap)
  buf.snapRaritySum = growTypedArray(buf.snapRaritySum, nextCap * RARITY_COUNT)
  buf.snapRarityCount = growTypedArray(buf.snapRarityCount, nextCap * RARITY_COUNT)
  buf.snapCap = nextCap
  return buf
}

export function ensureQuoteRowCapacity(buf, neededRows, maxCap = Infinity) {
  if (neededRows <= buf.rowCap) return buf
  const nextCap = Math.min(maxCap, Math.max(neededRows, buf.rowCap * 2))
  if (nextCap < neededRows) throw new RangeError('Quote row capacity exceeded')
  buf.titleId = growTypedArray(buf.titleId, nextCap)
  buf.lo = growTypedArray(buf.lo, nextCap)
  buf.hi = growTypedArray(buf.hi, nextCap)
  buf.mid = growTypedArray(buf.mid, nextCap)
  buf.qty = growTypedArray(buf.qty, nextCap)
  buf.sold = growTypedArray(buf.sold, nextCap)
  buf.fills = growTypedArray(buf.fills, nextCap)
  buf.rowCap = nextCap
  return buf
}

/**
 * Per-title columnar time-series with O(1) range flow prefix sums and O(log N) binary slicing.
 */
export function createTitleSeriesBuffer(initialCap = 64, minCap = 16) {
  const cap = Math.max(minCap, initialCap | 0)
  return {
    length: 0,
    capacity: cap,
    ts: new Float64Array(cap),
    lo: new Float64Array(cap),
    hi: new Float64Array(cap),
    mid: new Float64Array(cap),
    qty: new Uint32Array(cap),
    sold: new Uint32Array(cap),
    fills: new Uint32Array(cap),
    prefixSold: new Float64Array(cap),
    prefixFills: new Float64Array(cap),
  }
}

export function ensureTitleSeriesCapacity(buf, needed) {
  if (needed <= buf.capacity) return buf
  const nextCap = Math.max(needed, buf.capacity * 2)
  buf.ts = growTypedArray(buf.ts, nextCap)
  buf.lo = growTypedArray(buf.lo, nextCap)
  buf.hi = growTypedArray(buf.hi, nextCap)
  buf.mid = growTypedArray(buf.mid, nextCap)
  buf.qty = growTypedArray(buf.qty, nextCap)
  buf.sold = growTypedArray(buf.sold, nextCap)
  buf.fills = growTypedArray(buf.fills, nextCap)
  buf.prefixSold = growTypedArray(buf.prefixSold, nextCap)
  buf.prefixFills = growTypedArray(buf.prefixFills, nextCap)
  buf.capacity = nextCap
  return buf
}

/**
 * Columnar OHLCV + technical overlay buffer shared between quotes engine & Canvas chart renderer.
 */
export function createCandleBuffer(initialCap = 128, periodMs = 0) {
  const cap = Math.max(16, initialCap | 0)
  return {
    length: 0,
    capacity: cap,
    periodMs,
    ts: new Float64Array(cap),
    open: new Float64Array(cap),
    high: new Float64Array(cap),
    low: new Float64Array(cap),
    close: new Float64Array(cap),
    volume: new Float64Array(cap),
    fills: new Uint32Array(cap),
    supply: new Uint32Array(cap),
    sma5: new Float64Array(cap),
    sma20: new Float64Array(cap),
    bbUpper: new Float64Array(cap),
    bbLower: new Float64Array(cap),
  }
}

export function ensureCandleCapacity(buf, needed) {
  if (needed <= buf.capacity) return buf
  const nextCap = Math.max(needed, buf.capacity * 2)
  buf.ts = growTypedArray(buf.ts, nextCap)
  buf.open = growTypedArray(buf.open, nextCap)
  buf.high = growTypedArray(buf.high, nextCap)
  buf.low = growTypedArray(buf.low, nextCap)
  buf.close = growTypedArray(buf.close, nextCap)
  buf.volume = growTypedArray(buf.volume, nextCap)
  buf.fills = growTypedArray(buf.fills, nextCap)
  buf.supply = growTypedArray(buf.supply, nextCap)
  buf.sma5 = growTypedArray(buf.sma5, nextCap)
  buf.sma20 = growTypedArray(buf.sma20, nextCap)
  buf.bbUpper = growTypedArray(buf.bbUpper, nextCap)
  buf.bbLower = growTypedArray(buf.bbLower, nextCap)
  buf.capacity = nextCap
  return buf
}

/**
 * CSR-indexed sorted order book shared between quotes engine (producer) and planner solver (consumer).
 * Listings for title `tid` occupy `[titleOffsets[tid], titleOffsets[tid + 1])`,
 * pre-sorted ascending by `(price, listingIndex)`.
 */
export function createOrderBookBuffer(listingCap = 256, titleCount = 0) {
  const cap = Math.max(16, listingCap | 0)
  const tCap = Math.max(16, titleCount | 0)
  const midPriceByTitle = new Float64Array(tCap)
  const loPriceByTitle = new Float64Array(tCap)
  const hiPriceByTitle = new Float64Array(tCap)
  midPriceByTitle.fill(NaN)
  loPriceByTitle.fill(NaN)
  hiPriceByTitle.fill(NaN)
  return {
    fetchedAt: 0,
    count: 0,
    capacity: cap,
    titleCount: tCap,
    titleId: new Uint32Array(cap),
    price: new Float64Array(cap),
    qty: new Uint32Array(cap),
    listingIndex: new Int32Array(cap),
    titleOffsets: new Uint32Array(tCap + 1),
    midPriceByTitle,
    loPriceByTitle,
    hiPriceByTitle,
    supplyByTitle: new Uint32Array(tCap),
  }
}

/**
 * Columnar points balance time-series with O(1) prefix sums for range inflow/outflow & drawdown.
 */
export function createPointsSeriesBuffer(initialCap = 256) {
  const cap = Math.max(16, initialCap | 0)
  return {
    length: 0,
    capacity: cap,
    ts: new Float64Array(cap),
    points: new Float64Array(cap),
    delta: new Float64Array(cap),
    prefixInflow: new Float64Array(cap),
    prefixOutflow: new Float64Array(cap),
    runningPeak: new Float64Array(cap),
  }
}

export function ensurePointsSeriesCapacity(buf, needed) {
  if (needed <= buf.capacity) return buf
  const nextCap = Math.max(needed, buf.capacity * 2)
  buf.ts = growTypedArray(buf.ts, nextCap)
  buf.points = growTypedArray(buf.points, nextCap)
  buf.delta = growTypedArray(buf.delta, nextCap)
  buf.prefixInflow = growTypedArray(buf.prefixInflow, nextCap)
  buf.prefixOutflow = growTypedArray(buf.prefixOutflow, nextCap)
  buf.runningPeak = growTypedArray(buf.runningPeak, nextCap)
  buf.capacity = nextCap
  return buf
}

/**
 * Precompiled CSR recipe DAG container for the UR forge planner.
 */
export function createRecipeGraphBuffer(recipeCount = 0, edgeCount = 0, titleCount = 0) {
  const rCount = Math.max(0, recipeCount | 0)
  const eCount = Math.max(0, edgeCount | 0)
  const tCount = Math.max(0, titleCount | 0)
  const recipeIndexByTarget = new Int32Array(tCount)
  recipeIndexByTarget.fill(-1)
  return {
    recipeCount: rCount,
    edgeCount: eCount,
    titleCount: tCount,
    recipeIds: new Array(rCount),
    targetTitleId: new Uint32Array(rCount),
    targetRarityCode: new Uint8Array(rCount),
    fee: new Float64Array(rCount),
    edgeOffsets: new Uint32Array(rCount + 1),
    edgeInputTitleId: new Uint32Array(eCount),
    edgeInputQty: new Float64Array(eCount),
    recipeIndexByTarget,
  }
}

/* ── Source State Helper ─────────────────────────────────────────────────── */

export function createSourceStateMap() {
  const out = {}
  for (let i = 0; i < SOURCE_KEYS.length; i++) {
    out[SOURCE_KEYS[i]] = {
      status: SOURCE_STATUS.IDLE,
      fetchedAt: null,
      error: null,
      stale: false,
      issues: [],
    }
  }
  return out
}
