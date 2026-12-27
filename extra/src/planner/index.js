/**
 * Unified 100x UR Forge Planner Engine & Module Exports (`extra/src/planner/index.js`).
 *
 * Orchestrates:
 * - Fast HTML/DOM parsing (`parser.js`) via Hydrogen's rate-limited `api.net.raw` / `api.net.doc`
 * - Precompiled integer CSR Recipe DAG + OrderBook + Gacha Matrix (`graph.js`)
 * - Zero-allocation TypedArray DP + Gauss-Legendre + Optimal DAG + Incremental Solver (`solver.js`)
 * - Coexistence-aware WeakMap-cached Forge Material Selector (`selector.js`)
 * - Direct zero-copy integration with `@quotes-eng` (`OrderBookBuffer`) & `@points-eng` balance
 */

import {
  EVENTS,
  PLANNER_CONSTANTS,
  RPC,
  SITE_URLS,
  SOURCE_STATUS,
  STORAGE_KEYS,
  createTitleInterner,
  finiteNumber,
} from '../contracts.js'
import { isAbortError, withTimeout } from '../core/scheduler.js'
import {
  classifyDocument,
  keyOf,
  parseGacha,
  parseInventory,
  parseRecipes,
  resolveRecipeRarities,
} from './parser.js'
import {
  ISSUE_FEE_MISSING,
  ISSUE_NONE,
  ISSUE_RECIPE_CYCLE,
  compileGachaPools,
  compileInventoryVector,
  compileOrderBook,
  compileRecipeGraph,
  expandRequirements,
  getPoolProb,
  issueCodeToReason,
  updateOrderBookTitle,
} from './graph.js'
import {
  aggregateRequirements,
  applyPoints,
  approximateSinglePoolDraws,
  calculatePlans,
  createPlannerSolver,
  expectedGachaCost,
  expectedGachaCostCompiled,
  marketCost,
  marketCostCompiled,
  medianCost,
  medianCostCompiled,
  missingInputs,
  planMarket,
  planResult,
  poissonTailAtLeast,
  solveOptimalDag,
  stateSpaceSize,
  summarizeMode,
  unavailable,
} from './solver.js'
import {
  applyForgeSelection,
  createForgeSelector,
  findForgeMaterialInputs,
  forgeMaterialHost,
  forgeMaterialLocked,
  forgeMaterialMeta,
  highlightPlanMaterials,
  isForgeMaterialInput,
  isForgeRogueR,
  markForgeExcluded,
  normalizeForgePreferences,
  readForgeSelection,
  selectAllForgeMaterials,
  selectPlanMaterials,
} from './selector.js'

const PLANNER_SOURCE_KEYS = ['recipes', 'gacha', 'inventory', 'market']
const SOURCE_TIMEOUT_MS = PLANNER_CONSTANTS.SOURCE_TIMEOUT_MS

function createSourceError(message) {
  const err = new Error(message)
  err.sourceMessage = message
  return err
}

function sourceMessage(err) {
  if (err?.sourceMessage) return String(err.sourceMessage)
  if (err?.message) return String(err.message)
  return String(err || '数据不足')
}

function shallowCloneSources(sourceState) {
  const out = {}
  for (let i = 0; i < PLANNER_SOURCE_KEYS.length; i++) {
    const k = PLANNER_SOURCE_KEYS[i]
    const s = sourceState[k]
    out[k] = {
      status: s.status,
      fetchedAt: s.fetchedAt,
      error: s.error,
      stale: s.stale,
      issues: Array.isArray(s.issues) ? s.issues.slice() : [],
    }
  }
  return out
}

/**
 * Create the standalone Extra UR Forge Planner controller.
 */
export function createPlannerEngine(runtime, {
  quotesEngine = null,
  pointsEngine = null,
  getMarketData = null,
  getPoints = null,
  fetchPage = null,
  autoStartSelector = true,
  timeoutMs = SOURCE_TIMEOUT_MS,
} = {}) {
  const api = runtime?.api || null
  const interner = runtime?.interner || createTitleInterner(128)
  const storage = runtime?.storage || null
  const scheduler = runtime?.scheduler || null

  const solver = createPlannerSolver({ interner })
  const selector = createForgeSelector(runtime)

  const sourceState = {}
  for (let i = 0; i < PLANNER_SOURCE_KEYS.length; i++) {
    sourceState[PLANNER_SOURCE_KEYS[i]] = {
      status: SOURCE_STATUS.IDLE,
      fetchedAt: null,
      error: null,
      stale: false,
      issues: [],
    }
  }

  let data = {
    recipes: [],
    gachaPools: [],
    titleCatalog: [],
    inventory: {},
    inventoryAvailable: false,
    market: null,
  }

  let calculatedAt = null
  let refreshPromise = null
  let rpcsRegistered = false
  let disposed = false
  const cleanups = []

  function resolveCurrentPoints() {
    if (typeof getPoints === 'function') return finiteNumber(getPoints(), null)
    if (pointsEngine) {
      if (typeof pointsEngine.getCurrentPoints === 'function') {
        const p = finiteNumber(pointsEngine.getCurrentPoints(), null)
        if (p !== null) return p
      }
      if (typeof pointsEngine.currentPoints === 'function') {
        const p = finiteNumber(pointsEngine.currentPoints(), null)
        if (p !== null) return p
      }
    }
    return finiteNumber(runtime?.currentPoints?.(), null)
  }

  function hasSourceData(key) {
    if (key === 'recipes') return data.recipes.length > 0
    if (key === 'gacha') return data.gachaPools.length > 0
    if (key === 'inventory') return data.inventoryAvailable === true
    return !!data.market
  }

  function setSource(key, patch) {
    if (!sourceState[key]) return
    Object.assign(sourceState[key], patch)
    runtime?.emit?.(EVENTS.SOURCE_STATUS, { source: key, state: { ...sourceState[key] } })
  }

  function syncSolverFromData({ recipes = false, market = false, gacha = false, inventory = false, points = true } = {}) {
    if (recipes) solver.setRecipes(data.recipes)
    if (market && data.market && data.market.source !== 'server') solver.setMarket(data.market)
    if (gacha) solver.setGachaPools(data.gachaPools)
    if (inventory) solver.setInventory(data.inventory)
    if (market && data.market?.source === 'server') solver.setMarket(data.market, { knownTitlesOnly: true })
    if (points) solver.setPoints(resolveCurrentPoints())
  }

  function restoreCache() {
    const saved = storage?.get?.(STORAGE_KEYS.PLANNER_SNAPSHOT, null)
      || runtime?.legacyMigration?.()?.planner?.snapshot
      || null
    if (!saved?.data) return false
    const src = saved.data
    data = {
      recipes: Array.isArray(src.recipes) ? src.recipes : [],
      gachaPools: Array.isArray(src.gachaPools) ? src.gachaPools : [],
      titleCatalog: Array.isArray(src.titleCatalog) ? src.titleCatalog : [],
      inventory: src.inventory && typeof src.inventory === 'object' ? { ...src.inventory } : {},
      inventoryAvailable: src.inventoryAvailable === true,
      market: src.market || null,
    }
    const savedAt = finiteNumber(saved.savedAt, null)
    for (let i = 0; i < PLANNER_SOURCE_KEYS.length; i++) {
      const k = PLANNER_SOURCE_KEYS[i]
      if (hasSourceData(k)) {
        setSource(k, { status: SOURCE_STATUS.STALE, stale: true, fetchedAt: savedAt })
      }
    }
    syncSolverFromData({ recipes: true, market: true, gacha: true, inventory: true, points: true })
    return true
  }

  function persistCache() {
    if (!storage) return
    try {
      // Avoid duplicating full market listings inside planner snapshot when quotesEngine manages market persistence
      const compactData = {
        recipes: data.recipes,
        gachaPools: data.gachaPools,
        titleCatalog: data.titleCatalog,
        inventory: data.inventory,
        inventoryAvailable: data.inventoryAvailable,
        market: quotesEngine ? null : data.market,
      }
      storage.set(STORAGE_KEYS.PLANNER_SNAPSHOT, { savedAt: Date.now(), data: compactData })
    } catch {
      /* storage failure must not invalidate in-memory plans */
    }
  }

  async function fetchHtmlOrDoc(url, signal) {
    if (typeof fetchPage === 'function') {
      return fetchPage(url, { signal })
    }
    // Prefer `api.net.raw` (same-origin GET only needs `read`, bypasses DOMParser overhead!)
    if (api?.net && typeof api.net.raw === 'function') {
      const res = await api.net.raw(url, { signal })
      if (!res?.ok) throw createSourceError(`${url} → HTTP ${res?.status || 0}`)
      return typeof res.text === 'string' ? res.text : ''
    }
    if (api?.net && typeof api.net.doc === 'function') {
      return api.net.doc(url, { signal })
    }
    throw createSourceError('数据不足')
  }

  async function readMarketSource(signal) {
    if (typeof getMarketData === 'function') {
      const m = await getMarketData({ signal })
      if (m) return m
    }
    if (quotesEngine) {
      // Prefer direct OrderBookBuffer when available, else normalized market data object
      const ob = typeof quotesEngine.getOrderBook === 'function'
        ? quotesEngine.getOrderBook()
        : quotesEngine.orderBook || null
      const md = typeof quotesEngine.getMarketData === 'function'
        ? quotesEngine.getMarketData()
        : typeof quotesEngine.marketData === 'function'
          ? quotesEngine.marketData()
          : null
      if (quotesEngine.status?.().source === 'server') {
        if (md?.source === 'server') return md
        throw createSourceError('服务器行情数据不足')
      }
      if (ob && ob.fetchedAt > 0) {
        return md ? { ...md, _orderBook: ob } : ob
      }
      if (md && Array.isArray(md.listings) && md.titles && Number.isFinite(Number(md.fetchedAt))) {
        return md
      }
      if (quotesEngine.status?.().source === 'server') throw createSourceError('服务器行情数据不足')
    }
    if (api && typeof api.request === 'function') {
      const market = await api.request(RPC.QUOTES_MARKET_DATA)
      if (market && Array.isArray(market.listings) && market.titles && Number.isFinite(Number(market.fetchedAt))) {
        return market
      }
    }
    throw createSourceError('数据不足')
  }

  async function loadSources(parentSignal = null) {
    const scope = scheduler ? scheduler.createScope(parentSignal) : null
    const rootSignal = scope ? scope.signal : (parentSignal || api?.signal || null)

    const jobs = {
      recipes: async (sig) => {
        const htmlOrDoc = await fetchHtmlOrDoc(SITE_URLS.GACHA_RECIPES, sig)
        const failure = classifyDocument(htmlOrDoc)
        if (failure) throw createSourceError(failure)
        const parsed = parseRecipes(htmlOrDoc)
        if (!parsed.recipes.length) {
          throw createSourceError(parsed.issues[0]?.reason === 'recipes-not-found' ? '页面格式无法识别' : '数据不足')
        }
        return { value: parsed, partial: parsed.issues.length > 0 }
      },
      gacha: async (sig) => {
        const htmlOrDoc = await fetchHtmlOrDoc(SITE_URLS.GACHA, sig)
        const failure = classifyDocument(htmlOrDoc)
        if (failure) throw createSourceError(failure)
        const parsed = parseGacha(htmlOrDoc)
        if (!parsed.pools.length) {
          throw createSourceError(parsed.issues[0]?.reason === 'pools-not-found' ? '页面格式无法识别' : '数据不足')
        }
        return { value: parsed, partial: parsed.issues.length > 0 }
      },
      inventory: async (sig) => {
        const htmlOrDoc = await fetchHtmlOrDoc(SITE_URLS.GACHA_PROFILE, sig)
        const failure = classifyDocument(htmlOrDoc)
        if (failure) throw createSourceError(failure)
        const parsed = parseInventory(htmlOrDoc)
        if (!parsed.recognized) {
          throw createSourceError(parsed.issues[0]?.reason === 'inventory-not-found' ? '页面格式无法识别' : '数据不足')
        }
        return { value: parsed, partial: parsed.issues.length > 0 }
      },
      market: async (sig) => {
        const market = await readMarketSource(sig)
        if (!market) throw createSourceError('数据不足')
        const fetchedAt = Number(market.fetchedAt)
        if (!Number.isFinite(fetchedAt)) throw createSourceError('数据不足')
        return { value: market, fetchedAt, partial: false }
      },
    }

    const entries = Object.entries(jobs)
    let results
    try {
      results = await Promise.allSettled(
        entries.map(async ([key, job]) => [key, await withTimeout((sig) => job(sig), timeoutMs, rootSignal)]),
      )
    } finally {
      scope?.release?.()
    }

    if (rootSignal?.aborted) {
      const err = new Error('刷新已取消')
      err.name = 'AbortError'
      throw err
    }

    let recipesChanged = false
    let gachaChanged = false
    let invChanged = false
    let marketChanged = false

    for (let i = 0; i < results.length; i++) {
      const res = results[i]
      const key = entries[i][0]
      if (res.status === 'fulfilled') {
        const loaded = res.value[1]
        const parsed = loaded.value
        if (key === 'recipes') {
          data.recipes = parsed.recipes
          recipesChanged = true
        } else if (key === 'gacha') {
          data.gachaPools = parsed.pools
          data.titleCatalog = parsed.titleCatalog || []
          gachaChanged = true
        } else if (key === 'inventory') {
          data.inventory = parsed.inventory
          data.inventoryAvailable = true
          invChanged = true
        } else {
          const currentSource = quotesEngine?.status?.().source
          if (currentSource && (parsed.source || 'local') !== currentSource) continue
          data.market = currentSource === 'server' ? (quotesEngine.getMarketData() || parsed) : parsed
          marketChanged = true
        }
        const remoteStatus = key === 'market' && data.market?.source === 'server' ? quotesEngine?.status?.() : null
        setSource(key, {
          status: remoteStatus?.stale ? SOURCE_STATUS.STALE : loaded.partial ? SOURCE_STATUS.PARTIAL : SOURCE_STATUS.OK,
          fetchedAt: remoteStatus ? data.market.fetchedAt : (loaded.fetchedAt || Date.now()),
          error: remoteStatus?.lastErr || null,
          stale: remoteStatus?.stale === true,
          ...(remoteStatus ? { origin: 'server' } : key === 'market' ? { origin: null } : {}),
          issues: parsed.issues || [],
        })
      } else {
        if (isAbortError(res.reason)) throw res.reason
        const msg = sourceMessage(res.reason)
        const has = hasSourceData(key)
        setSource(key, {
          status: has ? SOURCE_STATUS.STALE : SOURCE_STATUS.UNAVAILABLE,
          error: msg,
          stale: has,
        })
      }
    }

    const fallbackKeys = [
      ...Object.keys(data.market?.titles || {}),
      ...Object.keys(data.inventory || {}),
    ]
    const resolved = resolveRecipeRarities(data.recipes, data.titleCatalog, fallbackKeys)
    data.recipes = resolved
    if (recipesChanged || gachaChanged || marketChanged || invChanged) {
      recipesChanged = true
    }

    // Feed OrderBookBuffer directly when quotesEngine supplied `_orderBook`, else `data.market`
    if (marketChanged && data.market && data.market.source !== 'server') {
      solver.setMarket(data.market._orderBook || data.market)
    }
    syncSolverFromData({
      recipes: recipesChanged,
      market: data.market?.source === 'server' && (marketChanged || recipesChanged || gachaChanged || invChanged),
      gacha: gachaChanged,
      inventory: invChanged,
      points: true,
    })

    const plans = solver.solve()
    calculatedAt = Date.now()
    persistCache()

    const out = {
      sources: shallowCloneSources(sourceState),
      data: { ...data },
      plans,
      calculatedAt,
    }
    runtime?.emit?.(EVENTS.PLANNER_UPDATED, out)
    return out
  }

  function refresh({ signal = null, force = false } = {}) {
    if (disposed) return Promise.reject(new Error('planner disposed'))
    if (refreshPromise && !force) return refreshPromise
    for (let i = 0; i < PLANNER_SOURCE_KEYS.length; i++) {
      setSource(PLANNER_SOURCE_KEYS[i], { status: SOURCE_STATUS.LOADING, error: null })
    }
    const p = loadSources(signal).finally(() => {
      if (refreshPromise === p) refreshPromise = null
    })
    refreshPromise = p
    return p
  }

  function calculate(input = null) {
    if (input && typeof input === 'object' && ('recipes' in input || 'market' in input || 'gachaPools' in input || 'inventory' in input)) {
      return calculatePlans(input)
    }
    solver.setPoints(resolveCurrentPoints())
    const plans = solver.solve()
    calculatedAt = Date.now()
    return plans
  }

  function snapshot() {
    return {
      sources: shallowCloneSources(sourceState),
      data: {
        recipes: data.recipes.slice(),
        gachaPools: data.gachaPools.slice(),
        titleCatalog: data.titleCatalog.slice(),
        inventory: { ...data.inventory },
        inventoryAvailable: data.inventoryAvailable,
        market: data.market,
      },
      calculatedAt,
    }
  }

  /**
   * Legacy `title-forge-planner:refresh` RPC contract:
   * returns only `{ sources: { recipes, gacha, inventory }, data: { ...without market } }`.
   */
  function publicSnapshot() {
    const full = snapshot()
    const sources = {
      recipes: full.sources.recipes,
      gacha: full.sources.gacha,
      inventory: full.sources.inventory,
    }
    const pubData = { ...full.data }
    delete pubData.market
    return { sources, data: pubData }
  }

  function getPlans() {
    solver.setPoints(resolveCurrentPoints())
    return solver.solve()
  }

  function getBestTarget(mode = 'inventory') {
    const plans = getPlans()
    const bucket = mode === 'noInventory' ? plans.modes.noInventory : (data.inventoryAvailable ? plans.modes.inventory : plans.modes.noInventory)
    const sum = bucket?.summary
    if (!sum) return null
    return sum.bestFeasible || sum.nearest || null
  }

  /**
   * Compute total market valuation of currently owned inventory using live compiled order book.
   * Useful for `@points-eng` net-worth & portfolio analytics.
   */
  function getInventoryValuation() {
    const book = solver.orderBook
    const inv = solver.inventoryVec
    let totalMid = 0
    let totalLo = 0
    let valuedCount = 0
    let totalQty = 0
    const count = Math.min(inv.length, interner.size)
    for (let tid = 0; tid < count; tid++) {
      const q = inv[tid]
      if (!(q > 0)) continue
      totalQty += q
      const mid = tid < book.midPriceByTitle.length ? book.midPriceByTitle[tid] : NaN
      const lo = tid < book.loPriceByTitle.length ? book.loPriceByTitle[tid] : NaN
      if (Number.isFinite(mid) && mid >= 0) {
        totalMid += q * mid
        valuedCount++
      }
      if (Number.isFinite(lo) && lo >= 0) {
        totalLo += q * lo
      }
    }
    return { totalMid, totalLo, valuedCount, totalQty, available: data.inventoryAvailable }
  }

  function updateTitlePrice(keyOrTid, patch) {
    const plans = solver.updateTitlePrice(keyOrTid, patch)
    calculatedAt = Date.now()
    runtime?.emit?.(EVENTS.PLANNER_UPDATED, { sources: shallowCloneSources(sourceState), plans, calculatedAt, incremental: true })
    return plans
  }

  function updateInventoryCount(keyOrTid, qty) {
    const key = typeof keyOrTid === 'number' ? interner.keyOf(keyOrTid) : String(keyOrTid || '')
    const val = Number(qty)
    if (key) {
      if (Number.isFinite(val) && val > 0) data.inventory[key] = val
      else delete data.inventory[key]
      data.inventoryAvailable = true
    }
    const beforeKeys = interner.size
    let plans = solver.updateInventoryCount(keyOrTid, qty)
    // A newly added local inventory key needs its existing server price projected by name.
    if (data.market?.source === 'server' && interner.size !== beforeKeys) {
      solver.setMarket(data.market, { knownTitlesOnly: true })
      plans = solver.solve()
    }
    calculatedAt = Date.now()
    runtime?.emit?.(EVENTS.PLANNER_UPDATED, { sources: shallowCloneSources(sourceState), plans, calculatedAt, incremental: true })
    return plans
  }

  function updatePoints(nextPoints) {
    solver.setPoints(nextPoints)
    const plans = solver.solve()
    calculatedAt = Date.now()
    return plans
  }

  // Subscribe to live quotes & points updates for zero-overhead reactive re-solving
  if (typeof runtime?.on === 'function') {
    cleanups.push(runtime.on(EVENTS.QUOTES_UPDATED, (payload) => {
      if (disposed) return
      const ob = payload?.orderBook
        || (typeof quotesEngine?.getOrderBook === 'function' ? quotesEngine.getOrderBook() : quotesEngine?.orderBook)
      const md = payload?.market
        || (typeof quotesEngine?.getMarketData === 'function' ? quotesEngine.getMarketData() : null)
      if (payload?.sourceChanged && !md) {
        data.market = null
        solver.setMarket(null)
        setSource('market', { status: SOURCE_STATUS.IDLE, fetchedAt: null, error: null, stale: false, origin: payload.source === 'server' ? 'server' : null, issues: [] })
        calculatedAt = Date.now()
        runtime.emit(EVENTS.PLANNER_UPDATED, { sources: shallowCloneSources(sourceState), calculatedAt, incremental: true })
        return
      }
      const remote = md?.source === 'server'
      const marketChanged = remote ? data.market !== md || payload?.sourceChanged : true
      if (remote) {
        data.market = md
        // Remote data owns independent integer IDs. Compile only recipe/catalog/inventory keys already known to this solver.
        if (marketChanged) solver.setMarket(md, { knownTitlesOnly: true })
      } else if (ob) {
        data.market = md ? { ...md, _orderBook: ob } : ob
        solver.setMarket(ob)
      } else if (md) {
        data.market = md
        solver.setMarket(md)
      } else {
        return
      }
      const stale = quotesEngine?.status?.().stale === true
      setSource('market', {
        status: stale ? SOURCE_STATUS.STALE : SOURCE_STATUS.OK,
        fetchedAt: finiteNumber(ob?.fetchedAt ?? md?.fetchedAt, null),
        error: stale ? quotesEngine?.status?.().lastErr : null,
        stale,
        origin: quotesEngine?.status?.().source === 'server' ? 'server' : null,
        issues: [],
      })
      if (data.recipes.length > 0 && marketChanged) {
        const plans = solver.solve()
        calculatedAt = Date.now()
        runtime.emit(EVENTS.PLANNER_UPDATED, { sources: shallowCloneSources(sourceState), plans, calculatedAt, incremental: true })
      }
    }))

    cleanups.push(runtime.on(EVENTS.QUOTES_ERROR, () => {
      if (disposed || quotesEngine?.status?.().source !== 'server') return
      const status = quotesEngine.status()
      setSource('market', { status: status.fetchedAt ? SOURCE_STATUS.STALE : SOURCE_STATUS.UNAVAILABLE, fetchedAt: status.fetchedAt, error: status.lastErr, stale: !!status.fetchedAt, origin: 'server', issues: [] })
      runtime.emit(EVENTS.PLANNER_UPDATED, { sources: shallowCloneSources(sourceState), calculatedAt, incremental: true })
    }))
    cleanups.push(runtime.on(EVENTS.POINTS_UPDATED, (payload) => {
      if (disposed) return
      const pts = finiteNumber(payload?.points ?? payload?.currentPoints, resolveCurrentPoints())
      solver.setPoints(pts)
      if (data.recipes.length > 0) {
        const plans = solver.solve()
        calculatedAt = Date.now()
        runtime.emit(EVENTS.PLANNER_UPDATED, { sources: shallowCloneSources(sourceState), plans, calculatedAt, incremental: true })
      }
    }))
  }

  function registerRpcs() {
    if (rpcsRegistered || !runtime?.safeHandle) return
    rpcsRegistered = true
    runtime.safeHandle(RPC.PLANNER_REFRESH, () => refresh().then(() => publicSnapshot()))
    runtime.safeHandle(RPC.PLANNER_CALCULATE, (input = {}) => calculate(input))
    runtime.safeHandle(RPC.PLANNER_DEBUG, () => ({
      keyOf,
      parseRecipes,
      parseGacha,
      parseInventory,
      resolveRecipeRarities,
      classifyDocument,
      missingInputs,
      marketCost,
      medianCost,
      expandRequirements,
      planMarket,
      expectedGachaCost,
      approximateSinglePoolDraws,
      summarizeMode,
      calculatePlans,
      solveOptimalDag: (recipeOrId, opts) => solver.solveOptimalDag(recipeOrId, opts),
      normalizeForgePreferences,
      forgeMaterialMeta,
      findForgeMaterialInputs,
      readForgeSelection,
      applyForgeSelection,
      selectAllForgeMaterials,
      highlightPlanMaterials,
      selectPlanMaterials,
      planResult,
      refresh,
      updateTitlePrice,
      updateInventoryCount,
      state: () => ({ sourceState: shallowCloneSources(sourceState), data: { ...data }, calculatedAt }),
      solver,
      issues: [],
    }))
  }

  // Restore persisted cache and adopt any already-warm quotesEngine order book
  restoreCache()
  if (quotesEngine) {
    const warmBook = typeof quotesEngine.getOrderBook === 'function' ? quotesEngine.getOrderBook() : quotesEngine.orderBook
    if (quotesEngine.status?.().source === 'server') {
      data.market = quotesEngine.getMarketData() || null
      solver.setMarket(data.market, { knownTitlesOnly: true })
    } else if (warmBook && warmBook.fetchedAt > 0) {
      data.market = warmBook
      solver.setMarket(warmBook)
    }
  }
  if (autoStartSelector) {
    selector.start()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    selector.dispose()
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i]() } catch { /* ignore */ }
    }
    cleanups.length = 0
  }

  return {
    solver,
    selector,
    refresh,
    calculate,
    snapshot,
    publicSnapshot,
    getPlans,
    getSources: () => shallowCloneSources(sourceState),
    getInventory: () => ({ ...data.inventory }),
    getInventoryVector: () => solver.inventoryVec,
    getOrderBook: () => solver.orderBook,
    getState: () => ({
      sources: shallowCloneSources(sourceState),
      data: { ...data },
      plans: data.recipes.length ? getPlans() : null,
      calculatedAt,
    }),
    getBestTarget,
    getInventoryValuation,
    updateTitlePrice,
    updateInventoryCount,
    updatePoints,
    solveOptimalDag: (recipeOrId, opts) => solver.solveOptimalDag(recipeOrId, opts),
    registerRpcs,
    dispose,
  }
}

/* ── Re-export All Pure & Compiled Primitives ────────────────────────────── */

export {
  // parser.js
  keyOf,
  classifyDocument,
  parseRecipes,
  parseGacha,
  parseInventory,
  resolveRecipeRarities,
  // graph.js
  ISSUE_NONE,
  ISSUE_FEE_MISSING,
  ISSUE_RECIPE_CYCLE,
  issueCodeToReason,
  compileRecipeGraph,
  compileOrderBook,
  updateOrderBookTitle,
  compileInventoryVector,
  compileGachaPools,
  getPoolProb,
  expandRequirements,
  // solver.js
  aggregateRequirements,
  missingInputs,
  planResult,
  applyPoints,
  unavailable,
  marketCost,
  marketCostCompiled,
  medianCost,
  medianCostCompiled,
  stateSpaceSize,
  poissonTailAtLeast,
  approximateSinglePoolDraws,
  expectedGachaCost,
  expectedGachaCostCompiled,
  solveOptimalDag,
  summarizeMode,
  createPlannerSolver,
  planMarket,
  calculatePlans,
  // selector.js
  isForgeRogueR,
  forgeMaterialLocked,
  normalizeForgePreferences,
  forgeMaterialHost,
  forgeMaterialMeta,
  isForgeMaterialInput,
  findForgeMaterialInputs,
  readForgeSelection,
  markForgeExcluded,
  applyForgeSelection,
  selectAllForgeMaterials,
  highlightPlanMaterials,
  selectPlanMaterials,
  createForgeSelector,
}
