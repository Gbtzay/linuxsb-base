/**
 * Entry point & Hydrogen integration for the standalone linuxsb-extra userscript
 * (`dist/linuxsb-extra.user.js`).
 *
 * Wires:
 * - `extra/src/core/*` (runtime, scheduler, columnar storage, coexistence & skin bridges)
 * - `extra/src/quotes/*` (columnar quotes, incremental OHLCV candles, CSR order book, float collector)
 * - `extra/src/planner/*` (CSR recipe DAG, TypedArray DP & Gauss-Legendre solver, forge selector)
 * - `extra/src/points/*` (columnar points series, segment-tree analytics, portfolio/net-worth/ETA)
 * - `extra/src/ui/*` (DPR Canvas charts, virtualized quotes board, draggable float, unified workbench)
 */

import {
  EVENTS,
  EXTRA_PLUGIN_ID,
  EXTRA_VERSION,
  RPC,
  SOURCE_STATUS,
  createExtraManifest,
  finiteNumber,
} from './contracts.js'
import { ensureHydrogenBase } from './core/base-bootstrap.js'
import { createExtraRuntime, registerWithHydrogen } from './core/runtime.js'
import { createAbortError, isAbortError } from './core/scheduler.js'
import { createPointsEngine } from './points/index.js'
import { createPlannerEngine } from './planner/index.js'
import { createQuotesEngine, isMarketPage } from './quotes/index.js'
import {
  createWorkbench,
  injectExtraStyles,
  mountMarketEmbed,
  normalizeSourceError,
} from './ui/index.js'

export const manifest = createExtraManifest()

function resolveDailyEarnRate(pointsEngine) {
  const rolling = pointsEngine?.index?.snapshotRolling?.()
  if (!rolling) return null
  if (rolling.win30d?.netRatePerDay > 0) return rolling.win30d.netRatePerDay
  if (rolling.win7d?.netRatePerDay > 0) return rolling.win7d.netRatePerDay
  if (rolling.win30d?.earnRatePerDay > 0) return rolling.win30d.earnRatePerDay
  if (rolling.win7d?.earnRatePerDay > 0) return rolling.win7d.earnRatePerDay
  return null
}

function buildWorkbenchPayload({ runtime, quotes, points, planner }) {
  const plannerState = planner.getState()
  const pData = plannerState.data || {}
  const pSources = plannerState.sources || {}
  const marketData = quotes.getMarketData() || pData.market || null
  const curPoints = points.lastPoints() ?? points.currentPoints() ?? runtime.currentPoints()
  const invValuation = planner.getInventoryValuation()
  const portfolioValue = invValuation?.available ? finiteNumber(invValuation.totalMid, null) : null
  const dailyEarnRate = resolveDailyEarnRate(points)
  const pointsSource = points.sourceState()
  const quotesStatus = quotes.status()

  const marketSource = pSources.market && pSources.market.status !== SOURCE_STATUS.IDLE
    ? { ...pSources.market }
    : {
      status: marketData ? SOURCE_STATUS.OK : (quotesStatus.lastErr ? SOURCE_STATUS.UNAVAILABLE : SOURCE_STATUS.IDLE),
      fetchedAt: finiteNumber(marketData?.fetchedAt ?? quotesStatus.lastAt, null),
      error: marketData ? null : (quotesStatus.lastErr || null),
      stale: false,
      issues: [],
    }

  const normalizedPointsSource = {
    ...pointsSource,
    status: pointsSource.status !== SOURCE_STATUS.IDLE
      ? pointsSource.status
      : (curPoints !== null ? SOURCE_STATUS.OK : SOURCE_STATUS.IDLE),
    fetchedAt: finiteNumber(pointsSource.fetchedAt, curPoints !== null ? Date.now() : null),
  }

  return {
    sources: {
      points: normalizedPointsSource,
      recipes: pSources.recipes || { status: SOURCE_STATUS.IDLE, fetchedAt: null, error: null, stale: false, issues: [] },
      gacha: pSources.gacha || { status: SOURCE_STATUS.IDLE, fetchedAt: null, error: null, stale: false, issues: [] },
      inventory: pSources.inventory || { status: SOURCE_STATUS.IDLE, fetchedAt: null, error: null, stale: false, issues: [] },
      market: marketSource,
    },
    data: {
      points: curPoints,
      series: points.index?.toLegacySeries?.('all') || [],
      pointsBuffer: points.buffer,
      portfolioValue,
      dailyEarnRate,
      recipes: Array.isArray(pData.recipes) ? pData.recipes : [],
      gachaPools: Array.isArray(pData.gachaPools) ? pData.gachaPools : [],
      titleCatalog: Array.isArray(pData.titleCatalog) ? pData.titleCatalog : [],
      inventory: pData.inventory && typeof pData.inventory === 'object' ? pData.inventory : {},
      inventoryAvailable: pData.inventoryAvailable === true,
      market: marketData,
    },
    plans: plannerState.plans || null,
    calculatedAt: plannerState.calculatedAt ?? null,
  }
}

export function setupExtra(api, options = {}) {
  const runtime = createExtraRuntime(api, {
    pluginId: options.pluginId || api?.base?.id || EXTRA_PLUGIN_ID,
    version: options.version || EXTRA_VERSION,
    win: options.win || null,
    doc: options.doc || (typeof globalThis.document !== 'undefined' ? globalThis.document : null),
    rawBackend: options.rawBackend || null,
    flushDelayMs: options.flushDelayMs ?? 400,
  })

  const cfg0 = runtime.config()
  const quotes = createQuotesEngine(runtime, {
    enableAutoStart: false,
    enableElection: options.enableElection !== false,
    now: options.now,
    tabId: options.tabId,
  })
  const points = createPointsEngine(runtime, {
    autoStart: options.autoStartPoints !== false,
    now: options.now,
  })
  const planner = createPlannerEngine(runtime, {
    quotesEngine: quotes,
    pointsEngine: points,
    autoStartSelector: options.autoStartSelector ?? (cfg0.enableForgeSelect !== false),
    fetchPage: options.fetchPage || null,
    timeoutMs: options.timeoutMs,
  })

  let marketEmbed = null
  let disposed = false
  const cleanups = []

  async function refreshAll(signal) {
    if (disposed) return null
    if (signal?.aborted) throw createAbortError('刷新已取消')

    const [pointsRes, quotesRes, plannerRes] = await Promise.allSettled([
      points.refresh({ days: 365, force: true, signal }),
      quotes.refresh({ signal }),
      planner.refresh({ signal, force: true }),
    ])

    if (signal?.aborted) throw createAbortError('刷新已取消')
    if (
      (pointsRes.status === 'rejected' && isAbortError(pointsRes.reason))
      || (quotesRes.status === 'rejected' && isAbortError(quotesRes.reason))
      || (plannerRes.status === 'rejected' && isAbortError(plannerRes.reason))
    ) {
      throw createAbortError('刷新已取消')
    }

    // Ensure planner incorporates freshly refreshed quotes & points regardless of settlement order
    if (quotesRes.status === 'fulfilled') {
      const ob = quotes.getOrderBook()
      if (ob && ob.fetchedAt > 0) {
        planner.solver.setMarket(ob)
      }
    }
    const freshPoints = points.lastPoints() ?? points.currentPoints() ?? runtime.currentPoints()
    planner.updatePoints(freshPoints)

    const payload = buildWorkbenchPayload({ runtime, quotes, points, planner })

    if (quotesRes.status === 'fulfilled') {
      payload.sources.market = {
        status: SOURCE_STATUS.OK,
        fetchedAt: finiteNumber(quotesRes.value?.fetchedAt, Date.now()),
        error: null,
        stale: false,
        issues: [],
      }
    } else if (quotesRes.status === 'rejected') {
      const hasMarket = !!payload.data.market
      payload.sources.market = {
        status: hasMarket ? SOURCE_STATUS.STALE : SOURCE_STATUS.UNAVAILABLE,
        fetchedAt: finiteNumber(payload.data.market?.fetchedAt, null),
        error: normalizeSourceError('market', quotesRes.reason),
        stale: hasMarket,
        issues: [],
      }
    }

    if (pointsRes.status === 'rejected' && payload.data.points === null) {
      payload.sources.points = {
        status: SOURCE_STATUS.UNAVAILABLE,
        fetchedAt: null,
        error: normalizeSourceError('points', pointsRes.reason),
        stale: false,
        issues: [],
      }
    }

    if (payload.data.recipes.length > 0) {
      payload.plans = planner.getPlans()
      payload.calculatedAt = Date.now()
    }

    return payload
  }

  async function snapshotPointsNow() {
    if (disposed) return null
    const added = await points.autoSnap(true)
    const payload = buildWorkbenchPayload({ runtime, quotes, points, planner })
    if (api?.ui?.toast) {
      api.ui.toast(added ? '已记录当前积分' : '当前积分未变化', { type: 'success' })
    }
    return payload
  }

  const workbench = createWorkbench({
    runtime,
    quotesProvider: quotes,
    pointsProvider: points,
    plannerProvider: planner,
    onRefresh: (signal) => refreshAll(signal),
    onSnapshotPoints: snapshotPointsNow,
    onFloatOpenChange: (open) => {
      try { quotes.setFloatWatching(open) } catch { /* ignore */ }
    },
  })

  // Hydrate workbench immediately from cached / migrated engine state
  workbench.setData(buildWorkbenchPayload({ runtime, quotes, points, planner }), { sync: true })

  // Keep workbench & market embed live when any engine updates
  const syncLiveToWorkbench = () => {
    if (disposed) return
    workbench.setData(buildWorkbenchPayload({ runtime, quotes, points, planner }), { sync: false })
  }

  cleanups.push(
    runtime.on(EVENTS.QUOTES_UPDATED, () => {
      syncLiveToWorkbench()
      if (marketEmbed) {
        try { marketEmbed.update(quotes) } catch { /* ignore */ }
      }
    }),
    runtime.on(EVENTS.POINTS_UPDATED, syncLiveToWorkbench),
    runtime.on(EVENTS.PLANNER_UPDATED, syncLiveToWorkbench),
  )

  // Manage /gacha_market collapsible quotes embed
  function unmountMarketEmbed() {
    if (!marketEmbed) return
    try { marketEmbed.dispose() } catch { /* ignore */ }
    marketEmbed = null
  }

  function syncMarketEmbed() {
    if (disposed) return
    const enabled = runtime.config().enableMarketEmbed !== false
    if (!enabled || !isMarketPage(runtime.win)) {
      unmountMarketEmbed()
      return
    }
    if (marketEmbed && marketEmbed.el?.isConnected) {
      try { marketEmbed.update(quotes) } catch { /* ignore */ }
      return
    }
    unmountMarketEmbed()
    injectExtraStyles(runtime.doc, api)
    marketEmbed = mountMarketEmbed({
      doc: runtime.doc,
      win: runtime.win,
      scheduler: runtime.scheduler,
      storage: runtime.storage,
      provider: quotes,
    })
  }

  const scheduleMarketEmbedSync = () => {
    if (disposed) return
    runtime.scheduler.scheduleFrame('extra:market-embed', syncMarketEmbed)
  }

  if (typeof api?.on === 'function') {
    try {
      const offRoute = api.on('route:changed', scheduleMarketEmbedSync)
      if (typeof offRoute === 'function') cleanups.push(offRoute)
    } catch { /* optional */ }
    try {
      const offDom = api.on('dom:changed', () => {
        if (!disposed && isMarketPage(runtime.win) && (!marketEmbed || !marketEmbed.el?.isConnected)) {
          scheduleMarketEmbedSync()
        }
      })
      if (typeof offDom === 'function') cleanups.push(offDom)
    } catch { /* optional */ }
    try {
      const offCfg = api.on(`config:changed:${runtime.pluginId}`, () => {
        if (disposed) return
        const nextCfg = runtime.config()
        syncMarketEmbed()
        if (nextCfg.enableForgeSelect === false) {
          planner.selector.dispose()
        } else if (!planner.selector.isMounted()) {
          planner.selector.start()
        }
        points.syncCoexistence()
      })
      if (typeof offCfg === 'function') cleanups.push(offCfg)
    } catch { /* optional */ }
  }

  // Register Hydrogen tab + skin bridge (legacy left rail, iOS 27 sheet, native fallback, GM menu)
  workbench.registerHydrogenIntegrations()

  // Register engine + canonical Extra + legacy-compatible RPCs safely (never overwriting active siblings)
  const openFloatHook = (opts) => workbench.openFloat(opts ?? { expand: true })
  const closeFloatHook = () => workbench.closeFloat()
  const openWorkbenchHook = (opts) => workbench.openWindow(opts)

  quotes.registerRpcs({ openFloat: openFloatHook, closeFloat: closeFloatHook })
  planner.registerRpcs()

  const buildDebugPayload = () => ({
    version: runtime.version,
    pluginId: runtime.pluginId,
    clampRect: workbench.clampRect,
    refresh: () => workbench.refresh(),
    state: () => workbench.state(),
    openWindow: openWorkbenchHook,
    closeWindow: () => workbench.closeWindow(),
    openFloat: openFloatHook,
    closeFloat: closeFloatHook,
    setActiveView: (v) => workbench.setActiveView(v),
    coexistence: () => runtime.coexistence.status(),
    marketEmbed: () => marketEmbed,
    runtime,
    quotes,
    planner,
    points,
    workbench,
  })

  runtime.safeHandle(RPC.EXTRA_OPEN, openWorkbenchHook)
  runtime.safeHandle(RPC.EXTRA_OPEN_FLOAT, openFloatHook)
  runtime.safeHandle(RPC.EXTRA_STATE, () => workbench.state())
  runtime.safeHandle(RPC.EXTRA_REFRESH, () => workbench.refresh())
  runtime.safeHandle(RPC.EXTRA_DEBUG, buildDebugPayload)

  // Legacy-compatible workbench aliases
  runtime.safeHandle(RPC.WORKBENCH_OPEN, openWorkbenchHook)
  runtime.safeHandle(RPC.WORKBENCH_DEBUG, buildDebugPayload)

  // Mount /gacha_market embed if currently on market page, and start background quotes collector
  syncMarketEmbed()
  if (options.autoStartQuotes !== false) {
    quotes.start()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    unmountMarketEmbed()
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i]() } catch { /* ignore */ }
    }
    cleanups.length = 0
    workbench.dispose()
    planner.dispose()
    points.dispose()
    quotes.dispose()
    runtime.dispose()
  }

  if (typeof api?.onDispose === 'function') {
    api.onDispose(dispose)
  }

  return {
    pluginId: runtime.pluginId,
    version: runtime.version,
    runtime,
    quotes,
    planner,
    points,
    workbench,
    openWindow: openWorkbenchHook,
    closeWindow: () => workbench.closeWindow(),
    openFloat: openFloatHook,
    closeFloat: closeFloatHook,
    refresh: () => workbench.refresh(),
    syncMarketEmbed,
    dispose,
  }
}

export { ensureHydrogenBase }

export function bootExtra(options = {}) {
  const base = options.embedBase === false
    ? { lsb: null, owned: false, mode: 'disabled' }
    : ensureHydrogenBase(options)
  const plugin = registerWithHydrogen(manifest, setupExtra, options)
  return { ...plugin, base }
}

// Auto-register when executed standalone (all-in-one bundle orchestrates single-pass boot explicitly)
if (
  (typeof __LSB_EXTRA_ALL_IN_ONE__ === 'undefined' || !__LSB_EXTRA_ALL_IN_ONE__)
  && (typeof unsafeWindow !== 'undefined' || typeof globalThis.window !== 'undefined')
) {
  bootExtra()
}

export default bootExtra
