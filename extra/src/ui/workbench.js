/**
 * Unified Points-Title Workbench Shell for linuxsb-extra.
 *
 * Integrates:
 * - Draggable & resizable glassmorphic floating workbench window (`translate3d`, rAF-throttled, clamped)
 * - 4 views (Overview, Points Analytics, Market Quotes/K-line/Index Board, UR Forge Planner)
 *   with zero full-DOM rebuilds and lazy sub-view mounting
 * - 5 live source status badges (points, recipes, gacha, inventory, market)
 * - Single-flight abortable refresh (closing aborts inflight requests cleanly)
 * - Hydrogen `api.ui.tab` / `api.ui.openPanel` integration + `skin` legacy left rail & iOS 27 sheet integration
 * - Direct cross-view interactions (click a forge material -> jump to its K-line in Market tab)
 */

import {
  EVENTS,
  EXTRA_CONFIG_SCHEMA,
  EXTRA_PLUGIN_ID,
  EXTRA_PLUGIN_NAME,
  SOURCE_KEYS,
  SOURCE_NAMES,
  SOURCE_STATUS,
  WORKBENCH_CONSTANTS,
  clampRect,
  createSourceStateMap,
  finiteNumber,
} from '../contracts.js'
import { fmtPrice } from './chart-canvas.js'
import { createPlannerView } from './planner-view.js'
import { createPointsView } from './points-view.js'
import { createQuotesBoard } from './quotes-board.js'
import { createQuotesFloat } from './quotes-float.js'
import { injectExtraStyles } from './styles.js'

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function makeAbortError() {
  const err = new Error('刷新已取消')
  err.name = 'AbortError'
  return err
}

export function normalizeSourceError(key, error) {
  const text = String(error?.message || error || '数据不足')
  if (key === 'inventory') {
    if (/登录|库存|profile|challenge|挑战|cloudflare|格式|超时/i.test(text)) return '无法确认库存数据'
  }
  if (/页面|格式|selector|challenge|挑战|cloudflare|登录|超时/i.test(text)) return '页面格式无法识别'
  return text || '数据不足'
}

export function formatSourceLabel(state) {
  if (!state) return '未读取'
  const sourcePrefix = state.origin === 'server' ? '服务器 · ' : ''
  const time = state.fetchedAt ? ` · ${new Date(state.fetchedAt).toLocaleString('zh-CN')}` : ''
  if (state.status === SOURCE_STATUS.LOADING) return '读取中…'
  if (state.status === SOURCE_STATUS.OK) return `${sourcePrefix}已更新${time}`
  if (state.status === SOURCE_STATUS.PARTIAL) return `部分可用${time}`
  if (state.status === SOURCE_STATUS.STALE) return `${sourcePrefix}使用上次成功数据${time}`
  if (state.status === SOURCE_STATUS.UNAVAILABLE) return `${sourcePrefix}${state.error || '数据不足'}${time}`
  return '未读取'
}

function cloneSafe(val) {
  try {
    return JSON.parse(JSON.stringify(val))
  } catch {
    return null
  }
}

export function createWorkbench(options = {}) {
  const runtime = options.runtime || null
  const api = options.api || runtime?.api || null
  const doc = options.doc || runtime?.doc || globalThis.document
  const win = options.win || runtime?.win || doc?.defaultView || globalThis.window
  const scheduler = options.scheduler || runtime?.scheduler || null
  const storage = options.storage || runtime?.storage || null
  const pluginId = options.pluginId || runtime?.pluginId || EXTRA_PLUGIN_ID
  const pluginName = options.pluginName || EXTRA_PLUGIN_NAME

  const onRefreshData = typeof options.onRefresh === 'function' ? options.onRefresh : null
  const onSnapshotPoints = typeof options.onSnapshotPoints === 'function' ? options.onSnapshotPoints : null
  const externalLiveData = options.externalLiveData === true
  const onMaterialHighlight = typeof options.onMaterialHighlight === 'function' ? options.onMaterialHighlight : null

  let quotesProvider = options.quotesProvider || options.quotesEngine || null
  let pointsProvider = options.pointsProvider || options.pointsEngine || null
  let plannerProvider = options.plannerProvider || options.plannerEngine || null

  let disposed = false
  let activeView = 'overview'
  let collapsed = false
  let rect = null
  let calculatedAt = null
  let windowEl = null
  let mountedViews = null
  let sourceState = createSourceStateMap()
  let data = {
    points: null,
    series: [],
    pointsBuffer: null,
    portfolioValue: null,
    dailyEarnRate: null,
    recipes: [],
    gachaPools: [],
    titleCatalog: [],
    inventory: {},
    inventoryAvailable: false,
    market: null,
  }
  let plans = null

  // Single-flight refresh state
  let refreshPromise = null
  let refreshController = null

  // Drag/resize state for floating workbench window
  let interaction = null
  let pendingPointer = null
  let dragRaf = null

  // Lazily mounted sub-view instances inside floating window
  let overviewPlanner = null
  let forgePlanner = null
  let pointsView = null
  let quotesBoard = null
  let floatingQuotes = null
  const eventUnsubs = []
  let tabDisposer = null
  let skinBridge = null
  let integrationsRegistered = false

  function viewport() {
    return {
      width: Math.max(1, finiteNumber(win?.innerWidth, 1024)),
      height: Math.max(1, finiteNumber(win?.innerHeight, 768)),
    }
  }

  function loadPersistedChrome() {
    const savedUi = storage?.get?.('workbench-ui:v1', null)
    const legacy = runtime?.legacyMigration?.()?.workbench || null
    const rawRect = savedUi?.rect || legacy?.rect || WORKBENCH_CONSTANTS.DEFAULT_RECT
    rect = clampRect(rawRect, viewport(), WORKBENCH_CONSTANTS.DEFAULT_RECT)
    collapsed = savedUi?.collapsed === true || (savedUi == null && legacy?.collapsed === true)
  }

  function persistChrome() {
    try {
      storage?.set?.('workbench-ui:v1', {
        rect: rect ? { ...rect } : null,
        collapsed: !!collapsed,
        activeView,
      })
      if (rect && typeof storage?.writeLegacy === 'function') {
        storage.writeLegacy('points-title-workbench', 'rect', { ...rect })
        storage.writeLegacy('points-title-workbench', 'collapsed', !!collapsed)
      }
    } catch { /* ignore */ }
  }

  function persistSnapshot() {
    try {
      storage?.set?.('workbench-snapshot:v1', {
        savedAt: Date.now(),
        sources: cloneSafe(sourceState),
        data: cloneSafe({
          points: data.points,
          series: data.series,
          portfolioValue: data.portfolioValue,
          dailyEarnRate: data.dailyEarnRate,
          recipes: data.recipes,
          gachaPools: data.gachaPools,
          titleCatalog: data.titleCatalog,
          inventory: data.inventory,
          inventoryAvailable: data.inventoryAvailable,
          market: data.market,
        }),
        plans: cloneSafe(plans),
        calculatedAt,
      })
    } catch { /* ignore */ }
  }

  function restoreSnapshot() {
    const saved = storage?.get?.('workbench-snapshot:v1', null)
      || storage?.readLegacy?.('points-title-workbench', 'snapshot', null)
    if (!saved?.data) return false
    const v = saved.data
    data = {
      ...data,
      points: finiteNumber(v.points),
      series: Array.isArray(v.series) ? v.series : [],
      portfolioValue: finiteNumber(v.portfolioValue),
      dailyEarnRate: finiteNumber(v.dailyEarnRate),
      recipes: Array.isArray(v.recipes) ? v.recipes : [],
      gachaPools: Array.isArray(v.gachaPools) ? v.gachaPools : [],
      titleCatalog: Array.isArray(v.titleCatalog) ? v.titleCatalog : [],
      inventory: v.inventory && typeof v.inventory === 'object' ? v.inventory : {},
      inventoryAvailable: v.inventoryAvailable === true,
      market: v.market || null,
    }
    plans = saved.plans || v.plans || null
    calculatedAt = finiteNumber(saved.calculatedAt ?? v.calculatedAt)
    for (let i = 0; i < SOURCE_KEYS.length; i++) {
      const k = SOURCE_KEYS[i]
      if (sourceHasData(k)) {
        const old = saved.sources?.[k] || {}
        sourceState[k] = {
          status: SOURCE_STATUS.STALE,
          fetchedAt: finiteNumber(old.fetchedAt, finiteNumber(saved.savedAt)),
          error: null,
          stale: true,
          issues: [],
        }
      }
    }
    return true
  }

  function sourceHasData(key) {
    if (key === 'points') return Number.isFinite(Number(data.points))
    if (key === 'recipes') return Array.isArray(data.recipes) && data.recipes.length > 0
    if (key === 'gacha') return Array.isArray(data.gachaPools) && data.gachaPools.length > 0
    if (key === 'inventory') return data.inventoryAvailable === true
    return !!data.market
  }

  function setSourceState(key, patch) {
    if (!sourceState[key]) return
    Object.assign(sourceState[key], patch)
    updateSourcesDom()
  }

  function setData(patch = {}, { sync = false } = {}) {
    if (patch.sources) {
      for (const k of SOURCE_KEYS) {
        if (patch.sources[k]) Object.assign(sourceState[k], patch.sources[k])
      }
    }
    if (patch.data && typeof patch.data === 'object') {
      Object.assign(data, patch.data)
    }
    if ('plans' in patch) plans = patch.plans
    if ('calculatedAt' in patch) calculatedAt = patch.calculatedAt
    if ('quotesProvider' in patch) quotesProvider = patch.quotesProvider
    if ('pointsProvider' in patch) pointsProvider = patch.pointsProvider
    if ('plannerProvider' in patch) plannerProvider = patch.plannerProvider
    schedulePaint(sync)
  }

  function computeTargetShortfall() {
    const mode = data.inventoryAvailable && plans?.modes?.inventory
      ? plans.modes.inventory
      : plans?.modes?.noInventory
    const summary = mode?.summary
    if (!summary) return null
    if (summary.state === 'feasible') return 0
    if (summary.state === 'insufficient') {
      return finiteNumber(summary.nearest?.route?.shortfall ?? summary.nearest?.shortfall)
    }
    return null
  }

  /* ── Compositor-only Transform Positioning ───────────────────────────── */

  function applyWindowRect(r = rect) {
    if (!windowEl || !r) return
    const next = clampRect(r, viewport(), WORKBENCH_CONSTANTS.DEFAULT_RECT)
    rect = next
    const x = Math.round(next.left)
    const y = Math.round(next.top)
    windowEl.style.setProperty('--lsb-tx', `${x}px`)
    windowEl.style.setProperty('--lsb-ty', `${y}px`)
    windowEl.style.transform = `translate3d(${x}px,${y}px,0)`
    windowEl.style.width = `${Math.round(next.width)}px`
    if (!collapsed) windowEl.style.height = `${Math.round(next.height)}px`
  }

  function applyCollapsed(next, persist = true) {
    collapsed = !!next
    if (windowEl) {
      windowEl.classList.toggle('is-collapsed', collapsed)
      const btn = windowEl.querySelector('[data-workbench-collapse]')
      if (btn) btn.textContent = collapsed ? '展开' : '收起'
      if (!collapsed && rect) windowEl.style.height = `${Math.round(rect.height)}px`
    }
    if (persist) persistChrome()
  }

  function commitInteraction(clientX, clientY) {
    if (!interaction || !windowEl) return
    const dx = clientX - interaction.startX
    const dy = clientY - interaction.startY
    const vp = viewport()
    if (interaction.type === 'drag') {
      rect = clampRect(
        { ...interaction.base, left: interaction.base.left + dx, top: interaction.base.top + dy },
        vp,
        WORKBENCH_CONSTANTS.DEFAULT_RECT,
      )
    } else {
      rect = clampRect(
        { ...interaction.base, width: interaction.base.width + dx, height: interaction.base.height + dy },
        vp,
        WORKBENCH_CONSTANTS.DEFAULT_RECT,
      )
    }
    applyWindowRect(rect)
  }

  function flushPointerDrag() {
    dragRaf = null
    if (!pendingPointer || !interaction) return
    const { x, y } = pendingPointer
    pendingPointer = null
    commitInteraction(x, y)
  }

  const onPointerMove = (e) => {
    if (!interaction || !windowEl) return
    pendingPointer = {
      x: finiteNumber(e.clientX, interaction.startX),
      y: finiteNumber(e.clientY, interaction.startY),
    }
    if (scheduler) {
      scheduler.scheduleFrame('workbench:drag', flushPointerDrag)
    } else if (typeof win?.requestAnimationFrame === 'function') {
      if (dragRaf === null) dragRaf = win.requestAnimationFrame(flushPointerDrag)
    } else {
      flushPointerDrag()
    }
  }

  const onPointerUp = (e) => {
    if (!interaction || !windowEl) return
    if (pendingPointer) {
      commitInteraction(pendingPointer.x, pendingPointer.y)
      pendingPointer = null
    } else if (e && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      commitInteraction(e.clientX, e.clientY)
    }
    windowEl.removeAttribute('data-dragging')
    interaction = null
    persistChrome()
  }

  const onWinResize = () => {
    if (!windowEl) return
    const run = () => {
      if (!windowEl) return
      applyWindowRect(rect)
      persistChrome()
    }
    if (scheduler) scheduler.scheduleFrame('workbench:resize', run)
    else run()
  }

  /* ── Sub-view Builders & Incremental Patchers ────────────────────────── */

  function jumpToMaterial(key) {
    if (!key) return
    try { plannerProvider?.selector?.highlightMaterials?.([key]) } catch { /* ignore */ }
    onMaterialHighlight?.(key)
    setActiveView('market')
    if (quotesBoard) {
      quotesBoard.selectKey(key, { switchToQuotes: true, sync: true })
    }
  }

  function highlightMaterials(keys) {
    if (!Array.isArray(keys) || !keys.length) return
    try { plannerProvider?.selector?.highlightMaterials?.(keys) } catch { /* ignore */ }
    onMaterialHighlight?.(keys)
    api?.ui?.toast?.(`已高亮 ${keys.length} 项熔炼材料`, { type: 'info' })
  }

  function selectMaterials(keys) {
    if (!Array.isArray(keys) || !keys.length) return
    try { plannerProvider?.selector?.selectMaterials?.(keys, { mode: 'only', dispatch: true }) } catch { /* ignore */ }
    api?.ui?.toast?.(`已应用 ${keys.length} 项材料勾选`, { type: 'success' })
  }

  function updateSourcesDom() {
    if (!mountedViews) return
    const { headStatus, sourcesMap } = mountedViews
    if (headStatus) headStatus.textContent = `可拖动 · ${formatSourceLabel(sourceState.market)}`
    for (let i = 0; i < SOURCE_KEYS.length; i++) {
      const key = SOURCE_KEYS[i]
      const node = sourcesMap.get(key)
      if (!node) continue
      const st = sourceState[key]
      node.el.classList.toggle('is-loading', st.status === SOURCE_STATUS.LOADING)
      node.el.setAttribute('data-status', st.status)
      node.span.textContent = formatSourceLabel(st)
    }
  }

  function updateOverviewView() {
    if (!mountedViews) return
    const { overviewSummary, overviewPlannerHost } = mountedViews
    const marketSampleCount = Array.isArray(data.market?.listings) ? data.market.listings.length : null
    const ptsText = data.points == null ? '未知' : String(data.points)
    const sampleText = marketSampleCount == null ? '未知' : String(marketSampleCount)
    const calcText = calculatedAt ? new Date(calculatedAt).toLocaleString('zh-CN') : '尚未刷新'
    const netWorth = data.points != null && data.portfolioValue != null
      ? `${fmtPrice(Math.round((data.points + data.portfolioValue) * 100) / 100)}`
      : null

    overviewSummary.innerHTML =
      `<div><small>当前积分</small><strong class="lsb-extra-num">${escHtml(ptsText)}</strong></div>` +
      `<div><small>行情样本</small><strong class="lsb-extra-num">${escHtml(sampleText)}</strong></div>` +
      `<div><small>最后计算</small><strong class="lsb-extra-num">${escHtml(calcText)}</strong></div>` +
      (netWorth != null ? `<div><small>综合净值</small><strong class="lsb-extra-num">${escHtml(netWorth)}</strong></div>` : '')

    if (!overviewPlanner) {
      overviewPlanner = createPlannerView(overviewPlannerHost, {
        doc,
        initialMode: 'both',
        onSelectMaterial: jumpToMaterial,
        onHighlightMaterials: highlightMaterials,
        onSelectMaterials: selectMaterials,
      })
    }
    overviewPlanner.update({
      plans,
      sources: sourceState,
      inventoryAvailable: data.inventoryAvailable,
      dailyEarnRate: data.dailyEarnRate,
    })
  }

  function updatePointsSubView(sync = true) {
    if (!mountedViews) return
    if (!pointsView) {
      pointsView = createPointsView(mountedViews.viewHosts.points, {
        doc,
        win,
        scheduler,
        onSnapshot: () => {
          Promise.resolve(onSnapshotPoints?.())
            .then((res) => {
              if (res && typeof res === 'object') setData(res, { sync: true })
              else schedulePaint(true)
            })
            .catch(() => {})
        },
      })
    }
    const isEngine = typeof pointsProvider?.getViewModel === 'function'
    const providerPayload = !isEngine && typeof pointsProvider?.getViewPayload === 'function'
      ? pointsProvider.getViewPayload()
      : pointsProvider
    pointsView.update(
      {
        pointsEngine: isEngine ? pointsProvider : null,
        points: data.points,
        series: data.series,
        buffer: data.pointsBuffer || (isEngine ? pointsProvider.buffer : providerPayload?.buffer) || null,
        portfolioValue: data.portfolioValue ?? providerPayload?.portfolioValue ?? null,
        inventory: data.inventoryAvailable ? data.inventory : null,
        inventoryCounts: data.inventoryAvailable ? (plannerProvider?.getInventoryVector?.() || null) : null,
        orderBook: quotesProvider?.status?.().source === 'server' ? (plannerProvider?.getOrderBook?.() || null) : (quotesProvider?.orderBook || null),
        market: data.market || null,
        plans,
        targetShortfall: computeTargetShortfall(),
        getRangeAnalytics: providerPayload?.getRangeAnalytics,
      },
      { sync },
    )
  }

  function updateMarketSubView(sync = true) {
    if (!mountedViews) return
    const provider = quotesProvider || (() => ({
      market: data.market,
      series: data.marketSeries || [],
      lastAt: sourceState.market?.fetchedAt,
      lastErr: sourceState.market?.error,
    }))
    if (!quotesBoard) {
      quotesBoard = createQuotesBoard(mountedViews.viewHosts.market, {
        doc,
        win,
        scheduler,
        storage,
        provider,
        showHeader: false,
      })
    } else {
      quotesBoard.update(provider, { sync })
    }
  }

  function updateForgeSubView() {
    if (!mountedViews) return
    if (!forgePlanner) {
      forgePlanner = createPlannerView(mountedViews.viewHosts.forge, {
        doc,
        initialMode: 'both',
        onSelectMaterial: jumpToMaterial,
        onHighlightMaterials: highlightMaterials,
        onSelectMaterials: selectMaterials,
      })
    }
    forgePlanner.update({
      plans,
      sources: sourceState,
      inventoryAvailable: data.inventoryAvailable,
      dailyEarnRate: data.dailyEarnRate,
    })
  }

  function paintNow() {
    if (!windowEl || !mountedViews || disposed) return
    updateSourcesDom()

    mountedViews.tabsBar.querySelectorAll('[data-workbench-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-workbench-tab') === activeView)
    })

    for (const tabKey of WORKBENCH_CONSTANTS.TABS) {
      mountedViews.viewHosts[tabKey].hidden = tabKey !== activeView
    }

    if (activeView === 'overview') updateOverviewView()
    else if (activeView === 'points') updatePointsSubView(true)
    else if (activeView === 'market') updateMarketSubView(true)
    else if (activeView === 'forge') updateForgeSubView()
  }

  function schedulePaint(sync = false) {
    if (disposed || !windowEl) return
    if (sync || !scheduler) paintNow()
    else scheduler.scheduleFrame('workbench:paint', paintNow)
  }

  function setActiveView(view) {
    const next = WORKBENCH_CONSTANTS.TABS.includes(view) ? view : 'overview'
    activeView = next
    runtime?.emit?.(EVENTS.WORKBENCH_TAB, { tab: next })
    paintNow()
  }

  /* ── Mount Floating Workbench Shell ONCE ─────────────────────────────── */

  function mountWindowDom() {
    if (windowEl && windowEl.isConnected) return windowEl
    injectExtraStyles(doc, api)
    if (!rect) loadPersistedChrome()

    windowEl = doc.createElement('section')
    windowEl.className = 'lsb-points-title-workbench'
    windowEl.setAttribute('data-points-title-workbench', '')
    windowEl.setAttribute('role', 'dialog')
    windowEl.setAttribute('aria-label', pluginName)

    windowEl.innerHTML =
      `<div class="lsb-points-title-workbench-head">` +
        `<strong>${escHtml(pluginName)}</strong>` +
        `<span class="lsb-extra-head-status" data-workbench-head-status></span>` +
        `<div class="lsb-points-title-workbench-head-actions">` +
          `<button type="button" class="lsb-extra-btn is-sm" data-workbench-float-toggle title="打开独立行情浮窗">行情浮窗</button>` +
          `<button type="button" class="lsb-extra-btn is-sm" data-workbench-collapse>${collapsed ? '展开' : '收起'}</button>` +
          `<button type="button" class="lsb-extra-btn is-sm is-primary" data-workbench-refresh>刷新</button>` +
          `<button type="button" class="lsb-extra-btn is-sm is-ghost" data-workbench-close aria-label="关闭" title="关闭">×</button>` +
        `</div>` +
      `</div>` +
      `<nav class="lsb-points-title-workbench-tabs" role="tablist" aria-label="工作台视图">` +
        WORKBENCH_CONSTANTS.TABS.map(
          (k) => `<button type="button" role="tab" data-workbench-tab="${k}" class="${k === activeView ? 'is-active' : ''}">${escHtml(WORKBENCH_CONSTANTS.TAB_LABELS[k])}</button>`,
        ).join('') +
      `</nav>` +
      `<div class="lsb-points-title-workbench-body">` +
        `<div class="lsb-points-title-workbench-sources" data-workbench-sources>` +
          SOURCE_KEYS.map(
            (k) => `<div data-workbench-source="${k}" data-status="idle"><b>${escHtml(SOURCE_NAMES[k])}</b><span>未读取</span></div>`,
          ).join('') +
        `</div>` +
        `<section class="lsb-extra-view" data-workbench-view="overview">` +
          `<div class="lsb-points-title-summary" data-overview-summary></div>` +
          `<div data-overview-planner></div>` +
        `</section>` +
        `<section class="lsb-extra-view" data-workbench-view="points" hidden></section>` +
        `<section class="lsb-extra-view" data-workbench-view="market" hidden></section>` +
        `<section class="lsb-extra-view" data-workbench-view="forge" hidden></section>` +
      `</div>` +
      `<i class="lsb-points-title-workbench-resize" aria-hidden="true"></i>`

    const sourcesMap = new Map()
    for (const k of SOURCE_KEYS) {
      const el = windowEl.querySelector(`[data-workbench-source="${k}"]`)
      sourcesMap.set(k, { el, span: el.querySelector('span') })
    }

    mountedViews = {
      headStatus: windowEl.querySelector('[data-workbench-head-status]'),
      tabsBar: windowEl.querySelector('.lsb-points-title-workbench-tabs'),
      sourcesMap,
      overviewSummary: windowEl.querySelector('[data-overview-summary]'),
      overviewPlannerHost: windowEl.querySelector('[data-overview-planner]'),
      viewHosts: {
        overview: windowEl.querySelector('[data-workbench-view="overview"]'),
        points: windowEl.querySelector('[data-workbench-view="points"]'),
        market: windowEl.querySelector('[data-workbench-view="market"]'),
        forge: windowEl.querySelector('[data-workbench-view="forge"]'),
      },
    }

    // Single delegated click listener for chrome + tabs
    windowEl.addEventListener('click', (e) => {
      const tabBtn = e.target?.closest?.('[data-workbench-tab]')
      if (tabBtn) {
        setActiveView(tabBtn.getAttribute('data-workbench-tab'))
        return
      }
      if (e.target?.closest?.('[data-workbench-refresh]')) {
        refresh().catch(() => {})
        return
      }
      if (e.target?.closest?.('[data-workbench-collapse]')) {
        applyCollapsed(!collapsed, true)
        return
      }
      if (e.target?.closest?.('[data-workbench-close]')) {
        closeWindow()
        return
      }
      if (e.target?.closest?.('[data-workbench-float-toggle]')) {
        openFloat()
      }
    })

    // Drag & resize bindings
    const head = windowEl.querySelector('.lsb-points-title-workbench-head')
    const resizeHandle = windowEl.querySelector('.lsb-points-title-workbench-resize')
    head.addEventListener('pointerdown', (e) => {
      if (e.target?.closest?.('button')) return
      interaction = { type: 'drag', startX: e.clientX, startY: e.clientY, base: { ...rect } }
      windowEl.setAttribute('data-dragging', 'true')
    })
    resizeHandle.addEventListener('pointerdown', (e) => {
      interaction = { type: 'resize', startX: e.clientX, startY: e.clientY, base: { ...rect } }
      windowEl.setAttribute('data-dragging', 'true')
      e.stopPropagation?.()
    })

    doc.body.appendChild(windowEl)
    applyWindowRect(rect)
    applyCollapsed(collapsed, false)

    win?.addEventListener?.('resize', onWinResize)
    doc.addEventListener('pointermove', onPointerMove)
    doc.addEventListener('pointerup', onPointerUp)

    return windowEl
  }

  /* ── Single-Flight Abortable Refresh ─────────────────────────────────── */

  function refresh() {
    if (refreshPromise) return refreshPromise
    const controller = new AbortController()
    const signal = controller.signal
    refreshController = controller
    for (let i = 0; i < SOURCE_KEYS.length; i++) {
      sourceState[SOURCE_KEYS[i]] = {
        ...sourceState[SOURCE_KEYS[i]],
        status: SOURCE_STATUS.LOADING,
        error: null,
        stale: false,
      }
    }
    paintNow()

    refreshPromise = (async () => {
      if (!onRefreshData) {
        for (let i = 0; i < SOURCE_KEYS.length; i++) {
          const k = SOURCE_KEYS[i]
          sourceState[k].status = sourceHasData(k) ? SOURCE_STATUS.OK : SOURCE_STATUS.IDLE
        }
        paintNow()
        return getState()
      }
      const result = await onRefreshData(signal, {
        sourceState,
        data,
        setSource: setSourceState,
      })
      if (signal.aborted) throw makeAbortError()
      if (result && typeof result === 'object') {
        if (result.sources) {
          for (const k of SOURCE_KEYS) {
            if (result.sources[k]) Object.assign(sourceState[k], result.sources[k])
          }
        }
        if (result.data && typeof result.data === 'object') Object.assign(data, result.data)
        if ('plans' in result) plans = result.plans
        if ('calculatedAt' in result) calculatedAt = result.calculatedAt
        else if (plans) calculatedAt = Date.now()
      }
      if (signal.aborted) throw makeAbortError()
      persistSnapshot()
      paintNow()
      floatingQuotes?.update(quotesProvider, { sync: false })
      return getState()
    })().finally(() => {
      if (refreshController === controller) refreshController = null
      refreshPromise = null
    })

    return refreshPromise
  }

  function openWindow({ tab = 'overview', autoRefresh = true } = {}) {
    if (disposed || !doc?.body) return Promise.resolve(null)
    activeView = WORKBENCH_CONSTANTS.TABS.includes(tab) ? tab : 'overview'
    mountWindowDom()
    paintNow()
    runtime?.emit?.(EVENTS.WORKBENCH_OPENED, { tab: activeView })
    return autoRefresh && onRefreshData ? refresh() : Promise.resolve(getState())
  }

  function closeWindow() {
    refreshController?.abort()
    refreshController = null
    interaction = null
    pendingPointer = null
    if (dragRaf !== null) {
      win?.cancelAnimationFrame?.(dragRaf)
      dragRaf = null
    }
    scheduler?.cancelFrame?.('workbench:drag')
    scheduler?.cancelFrame?.('workbench:resize')
    scheduler?.cancelFrame?.('workbench:paint')
    win?.removeEventListener?.('resize', onWinResize)
    doc?.removeEventListener?.('pointermove', onPointerMove)
    doc?.removeEventListener?.('pointerup', onPointerUp)
    overviewPlanner?.dispose()
    forgePlanner?.dispose()
    pointsView?.dispose()
    quotesBoard?.dispose()
    overviewPlanner = forgePlanner = pointsView = quotesBoard = null
    windowEl?.remove()
    windowEl = null
    mountedViews = null
    runtime?.emit?.(EVENTS.WORKBENCH_CLOSED, {})
  }

  /* ── Floating Quotes Mini-Widget Integration ─────────────────────────── */

  function ensureFloatingQuotes() {
    if (!floatingQuotes) {
      const legacy = runtime?.legacyMigration?.()?.quotes || {}
      floatingQuotes = createQuotesFloat({
        doc,
        win,
        scheduler,
        storage,
        provider: quotesProvider,
        legacyRect: legacy.floatRect || null,
        legacyCollapsed: legacy.floatCollapsed === true,
        onOpenChange: (open) => {
          runtime?.emit?.(EVENTS.QUOTES_WATCH, { open })
          options.onFloatOpenChange?.(open)
        },
        onSelectTitle: options.onSelectTitle,
      })
    }
    return floatingQuotes
  }

  function openFloat(opts = { expand: true }) {
    injectExtraStyles(doc, api)
    return ensureFloatingQuotes().open(opts)
  }

  function closeFloat() {
    floatingQuotes?.close()
  }

  /* ── Hydrogen Panel Tab & Skin Bridge Integration ────────────────────── */

  function registerHydrogenIntegrations() {
    if(disposed||integrationsRegistered)return
    integrationsRegistered=true
    // The first actual embed/panel/float mount injects the full UI stylesheet.

    if (typeof api?.ui?.tab === 'function') {
      tabDisposer = api.ui.tab({
        id: pluginId,
        name: pluginName,
        order: 64,
        render(host) {
          injectExtraStyles(doc, api)
          host.classList.add('lsb-extra-root')
          const shell = doc.createElement('div')
          shell.className = 'lsb-extra-section'
          shell.style.margin = '0 0 12px'
          shell.innerHTML =
            `<div class="lsb-extra-section-head">` +
              `<h3>${escHtml(pluginName)} · 极速工作台</h3>` +
              `<div style="display:flex;gap:6px;flex-wrap:wrap">` +
                `<button type="button" class="lsb-extra-btn is-primary" data-panel-open-wb>打开独立工作台窗口</button>` +
                `<button type="button" class="lsb-extra-btn" data-panel-open-float>打开行情浮窗</button>` +
              (typeof options.onOpenCommandPalette === 'function' ? `<button type="button" class="lsb-extra-btn" data-panel-open-command>打开命令面板</button>` : '') +
              `</div>` +
            `</div>` +
            `<p class="lsb-row-desc" style="margin:0">集成实时称号行情 K 线/大盘、UR 合成路径最优规划、熔炼材料筛选与积分净值趋势分析。</p>`

          const tabNav = doc.createElement('div')
          tabNav.className = 'lsb-extra-seg'
          tabNav.style.marginTop = '10px'
          tabNav.innerHTML =
            `<button type="button" data-panel-sub="market" class="is-primary">行情看板</button>` +
            `<button type="button" data-panel-sub="points">积分趋势</button>` +
            `<button type="button" data-panel-sub="forge">UR 规划</button>` +
            `<button type="button" data-panel-sub="settings">插件设置</button>`
          shell.appendChild(tabNav)

          const body = doc.createElement('div')
          body.style.marginTop = '10px'
          host.replaceChildren(shell, body)

          let subDisposer = null
          const mountSub = (sub) => {
            subDisposer?.()
            subDisposer = null
            body.replaceChildren()
            tabNav.querySelectorAll('[data-panel-sub]').forEach((b) => {
              b.classList.toggle('is-primary', b.getAttribute('data-panel-sub') === sub)
            })
            if (sub === 'market') {
              const b = createQuotesBoard(body, {
                doc,
                win,
                scheduler,
                storage,
                provider: quotesProvider || (() => ({ market: data.market, series: [] })),
                compact: true,
                showHeader: false,
              })
              subDisposer = () => b.dispose()
            } else if (sub === 'points') {
              const p = createPointsView(body, {
                doc,
                win,
                scheduler,
                onSnapshot: () => onSnapshotPoints?.(),
              })
              p.update({
                points: data.points,
                series: data.series,
                buffer: data.pointsBuffer,
                portfolioValue: data.portfolioValue,
                targetShortfall: computeTargetShortfall(),
              })
              subDisposer = () => p.dispose()
            } else if (sub === 'forge') {
              const pl = createPlannerView(body, {
                doc,
                onSelectMaterial: (key) => {
                  mountSub('market')
                  openWindow({ tab: 'market', autoRefresh: false })
                  quotesBoard?.selectKey(key)
                },
              })
              pl.update({
                plans,
                sources: sourceState,
                inventoryAvailable: data.inventoryAvailable,
                dailyEarnRate: data.dailyEarnRate,
              })
              subDisposer = () => pl.dispose()
            } else if (sub === 'settings' && typeof api?.ui?.buildForm === 'function') {
              api.ui.buildForm(
                body,
                EXTRA_CONFIG_SCHEMA,
                runtime?.config?.() || api.config?.() || {},
                (nextCfg) => api.saveConfig?.(nextCfg),
              )
            }
          }

          shell.addEventListener('click', (e) => {
            if (e.target?.closest?.('[data-panel-open-wb]')) {
              openWindow({ tab: 'overview', autoRefresh: true }).catch(() => {})
              return
            }
            if (e.target?.closest?.('[data-panel-open-float]')) {
              openFloat({ expand: true })
              return
            }
            if (e.target?.closest?.('[data-panel-open-command]')) {
              options.onOpenCommandPalette?.()
              return
            }
            const subBtn = e.target?.closest?.('[data-panel-sub]')
            if (subBtn) mountSub(subBtn.getAttribute('data-panel-sub'))
          })

          mountSub('market')
          return () => {
            subDisposer?.()
            subDisposer = null
          }
        },
      })
    }

    if (typeof runtime?.mountSkinBridge === 'function') {
      skinBridge = runtime.mountSkinBridge({
        pluginId,
        label: pluginName,
        floatLabel: '称号行情浮窗',
        openWorkbench: () => { openWindow({ tab: 'overview', autoRefresh: true }).catch(() => {}) },
        openFloat: () => openFloat({ expand: true }),
        openCommandPalette: options.onOpenCommandPalette,
        hasSettings: true,
      })
    }
  }

  // Subscribe to internal runtime updates (zero-copy event bus)
  if (typeof runtime?.on === 'function') {
    eventUnsubs.push(
      runtime.on(EVENTS.QUOTES_UPDATED, () => {
        if (!externalLiveData && windowEl && activeView === 'market') schedulePaint(false)
        floatingQuotes?.update(quotesProvider, { sync: false })
      }),
      runtime.on(EVENTS.QUOTES_ERROR, () => {
        if (!externalLiveData && windowEl && activeView === 'market') schedulePaint(false)
        floatingQuotes?.update(quotesProvider, { sync: false })
      }),
    )
    if (!externalLiveData) eventUnsubs.push(
      runtime.on(EVENTS.POINTS_UPDATED, () => {
        if (windowEl && (activeView === 'points' || activeView === 'overview')) schedulePaint(false)
      }),
      runtime.on(EVENTS.PLANNER_UPDATED, () => {
        if (windowEl && (activeView === 'forge' || activeView === 'overview')) schedulePaint(false)
      }),
    )
  }

  restoreSnapshot()
  loadPersistedChrome()

  function getState() {
    return {
      rect: rect ? { ...rect } : null,
      collapsed,
      activeView,
      sourceState: cloneSafe(sourceState),
      data: cloneSafe({
        points: data.points,
        series: data.series,
        portfolioValue: data.portfolioValue,
        dailyEarnRate: data.dailyEarnRate,
        recipes: data.recipes,
        gachaPools: data.gachaPools,
        titleCatalog: data.titleCatalog,
        inventory: data.inventory,
        inventoryAvailable: data.inventoryAvailable,
        market: data.market,
      }),
      plans: cloneSafe(plans),
      calculatedAt,
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    for (let i = 0; i < eventUnsubs.length; i++) {
      try { eventUnsubs[i]() } catch { /* ignore */ }
    }
    eventUnsubs.length = 0
    tabDisposer?.()
    tabDisposer = null
    skinBridge?.dispose?.()
    skinBridge = null
    closeWindow()
    floatingQuotes?.dispose()
    floatingQuotes = null
  }

  return {
    openWindow,
    closeWindow,
    openFloat,
    closeFloat,
    refresh,
    setData,
    setSourceState,
    setActiveView,
    registerHydrogenIntegrations,
    clampRect: (r, vp) => clampRect(r, vp, WORKBENCH_CONSTANTS.DEFAULT_RECT),
    state: getState,
    get windowElement() { return windowEl },
    get quotesFloat() { return floatingQuotes },
    get quotesBoard() { return quotesBoard },
    get pointsView() { return pointsView },
    dispose,
  }
}
