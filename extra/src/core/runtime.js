/**
 * Hydrogen runtime integration, skin bridge (legacy rail + iOS 27 canvas sheet + native fallback),
 * sibling plugin coexistence (`points-ledger`, `title-forge-select`, legacy plugins),
 * and shared runtime lifecycle container for linuxsb-extra.
 */

import {
  EVENTS,
  EXTRA_CONFIG_SCHEMA,
  EXTRA_PLUGIN_ID,
  EXTRA_PLUGIN_NAME,
  EXTRA_VERSION,
  LEGACY_PLUGIN_IDS,
  RPC,
  createTitleInterner,
  readCurrentPoints,
} from '../contracts.js'
import { createScheduler } from './scheduler.js'
import { createStorageEngine } from './storage.js'

const REGISTERED_FLAG = '__lsbExtraRegistered__'
const EXTRA_CONFIG_DEFAULTS = Object.freeze(Object.fromEntries(Object.entries(EXTRA_CONFIG_SCHEMA).map(([k,v])=>[k,v.default])))

export function getHostWindow(win = null) {
  if (win) return win
  if (typeof unsafeWindow !== 'undefined') return unsafeWindow
  if (typeof globalThis.window !== 'undefined') return globalThis.window
  return globalThis
}

export function inIframe(win = null) {
  const w = win || (typeof globalThis.window !== 'undefined' ? globalThis.window : null)
  if (!w) return false
  try {
    return w.self !== w.top
  } catch {
    return true
  }
}

/**
 * Register a manifest + setup function with Hydrogen (`window.LSB` or `window.LSB_PLUGINS`).
 * Safe, idempotent, skips iframes.
 */
export function registerWithHydrogen(manifest, setup, { win = null, allowIframe = false } = {}) {
  if (!allowIframe && inIframe(win)) {
    return { registered: false, mode: 'skipped-iframe' }
  }
  const w = getHostWindow(win)
  const key = `${REGISTERED_FLAG}:${manifest?.id || EXTRA_PLUGIN_ID}`
  if (w[key]) {
    return { registered: false, mode: 'already-registered' }
  }
  w[key] = true

  if (w.LSB && typeof w.LSB.register === 'function') {
    w.LSB.register(manifest, setup)
    return { registered: true, mode: 'immediate' }
  }
  w.LSB_PLUGINS = Array.isArray(w.LSB_PLUGINS) ? w.LSB_PLUGINS : []
  w.LSB_PLUGINS.push({ manifest, setup })
  return { registered: true, mode: 'queued' }
}

/**
 * Register an RPC handler only if unclaimed (prevents collisions when sibling/legacy plugins exist).
 */
export function safeHandle(api, name, handler, opts = null) {
  if (!api || typeof api.handle !== 'function') {
    return { registered: false, dispose: () => {} }
  }
  try {
    if (typeof api.hasHandler === 'function' && api.hasHandler(name)) {
      return { registered: false, dispose: () => {} }
    }
    const off = opts ? api.handle(name, handler, opts) : api.handle(name, handler)
    return { registered: true, dispose: typeof off === 'function' ? off : () => {} }
  } catch {
    return { registered: false, dispose: () => {} }
  }
}

/**
 * Inspect live Hydrogen skin shell mode, theme polarity, and accessibility motion/transparency flags.
 */
export function detectShellContext(
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
  win = typeof globalThis.window !== 'undefined' ? globalThis.window : null,
) {
  const root = doc?.documentElement
  const cl = root?.classList
  const shellEl = doc?.getElementById?.('lsb-shell') || null
  const canvasMode = !!cl?.contains('lsb-canvas-mode') || shellEl?.getAttribute?.('data-lsb-canvas-shell') === 'true'
  const shellOn = !!cl?.contains('lsb-skin-shell-on') || !!shellEl
  const uiMode = canvasMode ? 'ios27' : shellOn ? 'legacy' : 'native'
  const themeAttr = root?.getAttribute?.('data-themes-color-mode') || root?.getAttribute?.('data-dark-mode-theme') || ''
  let darkMode = themeAttr.toLowerCase() === 'dark'
  if (!themeAttr && typeof win?.matchMedia === 'function') {
    try { darkMode = !!win.matchMedia('(prefers-color-scheme: dark)').matches } catch { /* noop */ }
  }
  let prefersReducedMotion = false
  if (typeof win?.matchMedia === 'function') {
    try { prefersReducedMotion = !!win.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* noop */ }
  }
  const reducedMotion = prefersReducedMotion || !!cl?.contains('lsb-canvas-reduced-motion')
  const reducedTransparency = !!cl?.contains('lsb-canvas-reduced-transparency')
  return {
    skinActive: shellOn || canvasMode,
    uiMode,
    darkMode,
    reducedMotion,
    reducedTransparency,
  }
}

/* ── Sibling Coexistence Bridge ──────────────────────────────────────────── */

export function createCoexistenceBridge(api, {
  win = null,
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
  ownedRpcs = null,
} = {}) {
  const hostWin = getHostWindow(win)
  const listeners = new Set()
  const offs = []

  function pluginState(id) {
    try {
      const corePlugins = hostWin?.LSB?.__core?.plugins
      if (corePlugins && typeof corePlugins.get === 'function') {
        return corePlugins.get(id)?.state ?? null
      }
      const info = hostWin?.LSB?.info?.()
      const list = info?.plugins
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
          if (list[i]?.id === id) return list[i].state
        }
      }
    } catch { /* ignore */ }
    return null
  }

  function isPluginActive(id) {
    return pluginState(id) === 'active'
  }

  function hasForeignHandler(rpcName) {
    if (ownedRpcs?.has?.(rpcName)) return false
    try {
      if (typeof api?.hasHandler === 'function' && api.hasHandler(rpcName)) {
        const rpcMap = hostWin?.LSB?.__core?.bus?._rpc
        if (rpcMap && typeof rpcMap.get === 'function') {
          const rec = rpcMap.get(rpcName)
          if (!rec || rec.owner !== (api?.base?.id || EXTRA_PLUGIN_ID)) return true
          return false
        }
        const info = hostWin?.LSB?.info?.()
        const h = (info?.handlers || []).find((x) => x.name === rpcName)
        if (!h || h.owner !== (api?.base?.id || EXTRA_PLUGIN_ID)) return true
      }
    } catch { /* ignore */ }
    return false
  }

  function isPointsLedgerActive() {
    return isPluginActive(LEGACY_PLUGIN_IDS.POINTS_LEDGER) || hasForeignHandler(RPC.POINTS_LEDGER_SERIES)
  }

  function isForgeSelectActive() {
    return isPluginActive(LEGACY_PLUGIN_IDS.FORGE_SELECT) || hasForeignHandler(RPC.FORGE_SELECT_DEBUG)
  }

  function hasForeignForgeControls(rootDoc = doc) {
    if (!rootDoc?.querySelectorAll) return false
    const nodes = rootDoc.querySelectorAll('[data-lsb-forge-controls]')
    for (let i = 0; i < nodes.length; i++) {
      if (!nodes[i].hasAttribute('data-lsb-extra-forge-controls')) return true
    }
    return false
  }

  function shouldOwnPointsPolling() {
    return !isPointsLedgerActive()
  }

  function shouldMountForgeControls(rootDoc = doc) {
    if (isForgeSelectActive()) return false
    if (hasForeignForgeControls(rootDoc)) return false
    return true
  }

  function shouldRegisterRpc(rpcName) {
    if (!api || typeof api.hasHandler !== 'function') return true
    return !api.hasHandler(rpcName)
  }

  async function readPointsSeriesFromSibling({ days = 90 } = {}) {
    if (!isPointsLedgerActive() || typeof api?.request !== 'function') return null
    try {
      const series = await api.request(RPC.POINTS_LEDGER_SERIES, { days })
      return Array.isArray(series) ? series : null
    } catch {
      return null
    }
  }

  function status() {
    const pointsLedgerActive = isPointsLedgerActive()
    const forgeSelectActive = isForgeSelectActive()
    const legacyQuotesActive = isPluginActive(LEGACY_PLUGIN_IDS.QUOTES)
    const legacyPlannerActive = isPluginActive(LEGACY_PLUGIN_IDS.PLANNER)
    const legacyWorkbenchActive = isPluginActive(LEGACY_PLUGIN_IDS.WORKBENCH)
    return {
      pointsLedgerActive,
      forgeSelectActive,
      legacyQuotesActive,
      legacyPlannerActive,
      legacyWorkbenchActive,
      ownPointsPolling: !pointsLedgerActive,
      mountForgeControls: !forgeSelectActive && !hasForeignForgeControls(doc),
    }
  }

  function notify() {
    if (!listeners.size) return
    const snap = status()
    for (const fn of listeners) {
      try { fn(snap) } catch { /* isolated */ }
    }
  }

  if (api && typeof api.on === 'function') {
    for (const ev of ['plugin:activated', 'plugin:disabled']) {
      try {
        const off = api.on(ev, (payload) => {
          const id = payload?.id
          if (
            id === LEGACY_PLUGIN_IDS.POINTS_LEDGER
            || id === LEGACY_PLUGIN_IDS.FORGE_SELECT
            || id === LEGACY_PLUGIN_IDS.QUOTES
            || id === LEGACY_PLUGIN_IDS.PLANNER
            || id === LEGACY_PLUGIN_IDS.WORKBENCH
          ) {
            notify()
          }
        })
        if (typeof off === 'function') offs.push(off)
      } catch { /* optional events capability */ }
    }
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {}
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  function dispose() {
    for (let i = 0; i < offs.length; i++) {
      try { offs[i]() } catch { /* ignore */ }
    }
    offs.length = 0
    listeners.clear()
  }

  return {
    pluginState,
    isPluginActive,
    isPointsLedgerActive,
    isForgeSelectActive,
    hasForeignForgeControls,
    shouldOwnPointsPolling,
    shouldMountForgeControls,
    shouldRegisterRpc,
    readPointsSeriesFromSibling,
    status,
    onChange,
    dispose,
  }
}

/* ── Skin & Native UI Entrypoint Bridge ──────────────────────────────────── */

export function createSkinBridge(api, {
  pluginId = EXTRA_PLUGIN_ID,
  label = EXTRA_PLUGIN_NAME,
  floatLabel = '称号行情浮窗',
  topLinkLabel = '工作台',
  openWorkbench = () => {},
  openFloat = null,
  openCommandPalette = null,
  hasSettings = true,
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
  win = typeof globalThis.window !== 'undefined' ? globalThis.window : null,
  scheduler = null,
} = {}) {
  let disposed = false
  let observer = null, observedShell = null, observedBody, started = false
  let legacyNav = null, canvasList = null
  const ownedEntries = new Set()
  let topLinkEl = null, commandTopLinkEl = null, commandMobileLinkEl = null
  const menuCleanups = []
  const busCleanups = []

  function closeCanvasPluginSheet() {
    const sheet = doc?.querySelector?.('[data-surface="plugin-features-sheet"]')
    if (!sheet) return
    const closeBtn = sheet.querySelector('[data-canvas-close]')
    if (closeBtn && typeof closeBtn.click === 'function') {
      closeBtn.click()
    } else {
      sheet.hidden = true
      sheet.setAttribute('aria-hidden', 'true')
    }
  }

  function syncLegacyRail(shell) {
    if (!doc) return false
    if (!shell || shell.getAttribute('data-lsb-canvas-shell') === 'true') return false
    const fastSection = shell._lsbParts?.secTools
    const rail = doc.getElementById('lsb-shell-rail')
    const toolsSec = fastSection && shell.contains(fastSection) ? fastSection
      : (rail && shell.contains(rail) ? rail : shell).querySelector('[data-lsb-shell-section="tools"]')
    if (!toolsSec) return false

    let nav = legacyNav && toolsSec.contains(legacyNav) ? legacyNav : toolsSec.querySelector('.lsb-shell-nav')
    if (!nav) {
      let details = toolsSec.querySelector('details.lsb-shell-nav-section')
      if (!details) {
        details = doc.createElement('details')
        details.className = 'lsb-shell-nav-section'
        details.innerHTML = '<summary class="lsb-shell-tools-toggle">工具</summary><div class="lsb-shell-nav"></div>'
        toolsSec.appendChild(details)
      }
      nav = details.querySelector('.lsb-shell-nav')
    }
    if (!nav) return false
    legacyNav = nav
    if (toolsSec.hidden) toolsSec.hidden = false
    const existing = new Map()
    for (let el=nav.firstElementChild;el;el=el.nextElementSibling) {const id=el.getAttribute('data-lsb-extra-entry');if(id)existing.set(id,el)}

    const ensureButton = (entryId, text, handler) => {
      let btn = existing.get(entryId)
      if (btn && ownedEntries.has(btn)) return btn
      if (btn) btn.remove()
      btn = doc.createElement('button')
      btn.type = 'button'
      btn.className = 'lsb-shell-link'
      btn.setAttribute('data-lsb-extra-entry', entryId)
      const span = doc.createElement('span')
      span.className = 'lsb-shell-link-label'
      span.textContent = text
      btn.appendChild(span)
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        handler()
      })
      nav.appendChild(btn)
      ownedEntries.add(btn)
      return btn
    }

    ensureButton('workbench', label, openWorkbench)
    if (typeof openCommandPalette === 'function') ensureButton('command-palette', '命令面板', openCommandPalette)
    if (typeof openFloat === 'function') {
      ensureButton('quotes-float', floatLabel, openFloat)
    }
    return true
  }

  function syncCanvasFeatureSheet(shell) {
    if (!doc) return false
    if (!shell || shell.getAttribute('data-lsb-canvas-shell') !== 'true') return false
    const list = canvasList && shell.contains(canvasList) ? canvasList : shell.querySelector('[data-surface="plugin-features-sheet"] [data-plugin-feature-list]')
    if (!list) return false
    canvasList = list

    // Remove empty placeholder if skin rendered one because no static features were active
    const empty = list.querySelector('p.lsb-empty')
    if (empty) empty.remove()

    const ensureRow = (entryId, text, handler, withSettings) => {
      let previous = null
      for (let el=list.firstElementChild;el;el=el.nextElementSibling) if(el.getAttribute('data-lsb-extra-entry')===entryId){previous=el;break}
      if (previous && ownedEntries.has(previous)) return
      if (previous) previous.remove()
      const row = doc.createElement('div')
      row.className = 'lsb-plugin-entry'
      row.setAttribute('data-lsb-extra-entry', entryId)
      row.setAttribute('data-plugin-feature-entry', entryId === 'workbench' ? pluginId : `${pluginId}:${entryId}`)

      const mainBtn = doc.createElement('button')
      mainBtn.type = 'button'
      mainBtn.className = 'lsb-plugin-entry-main'
      mainBtn.textContent = text
      mainBtn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        closeCanvasPluginSheet()
        handler()
      })
      row.appendChild(mainBtn)

      if (withSettings && typeof api?.ui?.openPluginSettings === 'function') {
        const gear = doc.createElement('button')
        gear.type = 'button'
        gear.className = 'lsb-plugin-entry-settings'
        gear.textContent = '⚙'
        gear.title = `${text}设置`
        gear.setAttribute('aria-label', `打开${text}设置`)
        gear.addEventListener('click', (e) => {
          e.preventDefault()
          e.stopPropagation()
          closeCanvasPluginSheet()
          try { api.ui.openPluginSettings(pluginId) } catch { /* ignore */ }
        })
        row.appendChild(gear)
      }
      list.appendChild(row)
      ownedEntries.add(row)
    }

    ensureRow('workbench', label, openWorkbench, hasSettings)
    if (typeof openCommandPalette === 'function') ensureRow('command-palette', '命令面板', openCommandPalette, false)
    if (typeof openFloat === 'function') {
      ensureRow('quotes-float', floatLabel, openFloat, false)
    }
    return true
  }

  function syncNativeTopLink(shell) {
    if (!doc) return
    const cl = doc.documentElement?.classList
    if (shell || cl?.contains('lsb-skin-shell-on') || cl?.contains('lsb-canvas-mode')) {
      if (topLinkEl) {
        topLinkEl.remove()
        topLinkEl = null
      }
      commandTopLinkEl?.remove(); commandTopLinkEl = null
      commandMobileLinkEl?.remove(); commandMobileLinkEl = null
      return
    }
    if (typeof openCommandPalette === 'function' && !commandTopLinkEl?.isConnected && typeof api?.ui?.topLink === 'function') {
      commandTopLinkEl = api.ui.topLink({ label: '命令面板', title: '打开命令面板', onClick: openCommandPalette })
      commandTopLinkEl?.setAttribute('data-lsb-extra-top-command', '1')
    }
    if (typeof openCommandPalette === 'function' && !commandMobileLinkEl?.isConnected) {
      const mobileLinks = doc.querySelector('#mobile-menu-drawer .mobile-menu-links')
      if (mobileLinks) {
        commandMobileLinkEl = doc.createElement('button')
        commandMobileLinkEl.type = 'button'; commandMobileLinkEl.className = 'mobile-menu-link'
        commandMobileLinkEl.textContent = '命令面板'; commandMobileLinkEl.dataset.lsbExtraMobileCommand = '1'
        commandMobileLinkEl.addEventListener('click', openCommandPalette)
        mobileLinks.append(commandMobileLinkEl)
      }
    }
    if (topLinkEl && topLinkEl.isConnected) return
    const navEl = doc.getElementsByClassName?.('forum-nav')?.[0] || null
    const existing = navEl?.querySelector?.('[data-lsb-extra-top-link]') || null
    if (existing) {
      topLinkEl = existing
      return
    }
    if (typeof api?.ui?.topLink === 'function') {
      const a = api.ui.topLink({
        label: topLinkLabel,
        title: `打开${label}`,
        onClick: openWorkbench,
      })
      if (a) {
        a.setAttribute('data-lsb-extra-top-link', '1')
        topLinkEl = a
      }
    }
  }

  function syncAll() {
    if (disposed || !doc) return
    const shell = doc.getElementById('lsb-shell')
    bindObserver(shell)
    // Release detached entry references; every new shell gets fresh handlers.
    for (const el of ownedEntries) if (!el.isConnected) ownedEntries.delete(el)
    if (shell?.getAttribute('data-lsb-canvas-shell') === 'true') syncCanvasFeatureSheet(shell)
    else syncLegacyRail(shell)
    syncNativeTopLink(shell)
  }

  const scheduleSync = () => {
    if (disposed) return
    if (scheduler) scheduler.scheduleFrame('skin-bridge:sync', syncAll)
    else syncAll()
  }

  function bindObserver(shell) {
    if (!observer || (observedShell===shell && observedBody===doc.body)) return
    observer.disconnect()
    if (observedShell!==shell) {legacyNav=null;canvasList=null}
    observedShell=shell; observedBody=doc.body
    // The shell is a direct body child; ordinary post mutations need not reach this bridge.
    if (observedBody) observer.observe(observedBody,{childList:true})
    else if (doc.documentElement) observer.observe(doc.documentElement,{childList:true})
    if (shell) observer.observe(shell,{childList:true,subtree:true})
  }

  function start() {
    if (started || disposed || !doc) return
    started=true
    syncAll()

    // Menu commands (always accessible in Tampermonkey regardless of skin mode)
    if (typeof api?.ui?.menuCommand === 'function') {
      const off1 = api.ui.menuCommand(`打开${label}`, openWorkbench)
      if (typeof off1 === 'function') menuCleanups.push(off1)
      if (typeof openCommandPalette === 'function') {
        const offCommand = api.ui.menuCommand('打开命令面板', openCommandPalette)
        if (typeof offCommand === 'function') menuCleanups.push(offCommand)
      }
      if (typeof openFloat === 'function') {
        const off2 = api.ui.menuCommand(`打开${floatLabel}`, openFloat)
        if (typeof off2 === 'function') menuCleanups.push(off2)
      }
    }

    if (typeof api?.on === 'function') {
      try {
        const off = api.on('route:changed', scheduleSync)
        if (typeof off === 'function') busCleanups.push(off)
      } catch { /* ignore */ }
    }

    const MO = win?.MutationObserver || globalThis.MutationObserver
    if (typeof MO === 'function' && doc.documentElement) {
      observer = new MO((records) => {
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const target = rec.target
          if (!target) continue
          if (
            target.id === 'lsb-shell'
            || target.hasAttribute?.('data-plugin-feature-list')
            || target.getAttribute?.('data-lsb-shell-section') === 'tools'
            || target.getAttribute?.('data-surface') === 'plugin-features-sheet'
            || (target.classList?.contains?.('lsb-shell-nav') && target.closest?.('[data-lsb-shell-section="tools"]'))
          ) {
            scheduleSync()
            return
          }
          if (target === doc.documentElement && observedBody !== doc.body) {scheduleSync();return}
          if (target === doc.body) {
            if (observedShell && !observedShell.isConnected) {scheduleSync();return}
            for (let j = 0; j < rec.addedNodes.length; j++) {
              const node = rec.addedNodes[j]
              if (node.nodeType === 1 && node.id === 'lsb-shell') {
                scheduleSync()
                return
              }
            }
          }
        }
      })
      bindObserver(doc.getElementById('lsb-shell'))
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    observer?.disconnect?.()
    observer = null; observedShell = observedBody = legacyNav = canvasList = null
    scheduler?.cancelFrame?.('skin-bridge:sync')
    for (let i = 0; i < menuCleanups.length; i++) {
      try { menuCleanups[i]() } catch { /* ignore */ }
    }
    menuCleanups.length = 0
    for (let i = 0; i < busCleanups.length; i++) {
      try { busCleanups[i]() } catch { /* ignore */ }
    }
    busCleanups.length = 0
    topLinkEl?.remove?.()
    topLinkEl = null
    commandTopLinkEl?.remove(); commandTopLinkEl = null
    commandMobileLinkEl?.remove(); commandMobileLinkEl = null
    for (const el of ownedEntries) el.remove()
    ownedEntries.clear()

  }

  return {
    start,
    sync: syncAll,
    context: () => detectShellContext(doc, win),
    dispose,
  }
}

/* ── Unified Extra Runtime Context ───────────────────────────────────────── */

export function createExtraRuntime(api, {
  pluginId = api?.base?.id || EXTRA_PLUGIN_ID,
  version = EXTRA_VERSION,
  win = null,
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
  rawBackend = null,
  flushDelayMs = 400,
} = {}) {
  const hostWin = getHostWindow(win)
  const interner = createTitleInterner(128)
  const scheduler = createScheduler({
    signal: api?.signal || null,
    onError: (err, info) => {
      try { api?.error?.(err?.message || String(err)) } catch { /* ignore */ }
      if (api?.base?.debug) console.warn('[LSB extra scheduler]', info, err)
    },
  })

  const internalListeners = new Map()
  const afterEvents = new Map()
  let emitDepth = 0, drainingEvents = false
  const ownedRpcs = new Set()
  const rpcDisposers = []
  let skinBridge = null
  let disposed = false

  function on(event, fn) {
    if (typeof fn !== 'function') return () => {}
    let set = internalListeners.get(event)
    if (!set) {
      set = new Set()
      internalListeners.set(event, set)
    }
    set.add(fn)
    return () => {
      set.delete(fn)
      if (!set.size) internalListeners.delete(event)
    }
  }

  function reportEventError(err) {
    try { api?.error?.(err?.message || String(err)) } catch { /* ignore */ }
  }

  // Nested planner/quote events finish synchronously; derived consumers need only
  // one refresh at the outermost boundary, before the caller can read state again.
  function drainAfterEvents() {
    if (emitDepth || drainingEvents || disposed || !afterEvents.size) return
    drainingEvents=true
    try {
      while(afterEvents.size && !disposed) {
        const callbacks=[...afterEvents.values()];afterEvents.clear()
        for(const fn of callbacks) {try{fn()}catch(err){reportEventError(err)}}
      }
    } finally {drainingEvents=false}
  }
  function afterEmit(key,fn) {
    if(disposed||typeof fn!=='function')return
    afterEvents.set(key,fn);drainAfterEvents()
  }
  function emit(event, payload) {
    const set = internalListeners.get(event)
    if (!set || !set.size || disposed) return 0
    let count = 0
    emitDepth++
    try {
      for (const fn of set) {
        count++
        try { fn(payload) } catch (err) { reportEventError(err) }
      }
    } finally {emitDepth--;drainAfterEvents()}
    return count
  }

  const storage = createStorageEngine({
    namespace: pluginId,
    apiStore: api?.store || null,
    rawBackend,
    scheduler,
    flushDelayMs,
    win: hostWin,
    doc,
    onFlush: (summary) => emit(EVENTS.STORAGE_FLUSHED, summary),
  })

  const coexistence = createCoexistenceBridge(api, { win: hostWin, doc, ownedRpcs })
  const offCoex = coexistence.onChange((snap) => emit(EVENTS.COEXISTENCE_CHANGED, snap))

  // Cached legacy migration snapshot (computed once lazily)
  let legacyMigrationCache = null
  function legacyMigration() {
    if (!legacyMigrationCache) legacyMigrationCache = storage.readLegacyMigration()
    return legacyMigrationCache
  }

  function readConfig() {
    const defaults = EXTRA_CONFIG_DEFAULTS
    let live = {}
    try {
      if (typeof api?.config === 'function') live = api.config() || {}
    } catch { live = {} }

    // Apply one-time migrated intervalSec / keepDays if user never customized Extra config
    const savedRaw = api?.store?.get?.('__config', null)
    const out = { ...defaults, ...live }
    if (!savedRaw || !('intervalSec' in savedRaw)) {
      const mig = legacyMigration().quotes
      if (mig.intervalSec != null) out.intervalSec = mig.intervalSec
      if (mig.keepDays != null && (!savedRaw || !('keepDays' in savedRaw))) out.keepDays = mig.keepDays
    }
    return out
  }

  function registerRpc(name, handler, opts = null) {
    const wrappedOpts = opts && typeof opts === 'object'
      ? {
        ...opts,
        onYield: (nextOwner) => {
          ownedRpcs.delete(name)
          try { opts.onYield?.(nextOwner) } catch { /* ignore */ }
        },
      }
      : null
    const res = safeHandle(api, name, handler, wrappedOpts)
    if (res.registered) {
      ownedRpcs.add(name)
      const origDispose = res.dispose
      const wrappedDispose = () => {
        ownedRpcs.delete(name)
        origDispose()
      }
      rpcDisposers.push(wrappedDispose)
      return { registered: true, dispose: wrappedDispose }
    }
    return res
  }

  function mountSkinBridge(opts = {}) {
    if (skinBridge) skinBridge.dispose()
    skinBridge = createSkinBridge(api, {
      pluginId,
      doc,
      win: hostWin,
      scheduler,
      ...opts,
    })
    skinBridge.start()
    return skinBridge
  }

  function dispose() {
    if (disposed) return
    disposed = true
    offCoex()
    skinBridge?.dispose()
    skinBridge = null
    coexistence.dispose()
    for (let i = 0; i < rpcDisposers.length; i++) {
      try { rpcDisposers[i]() } catch { /* ignore */ }
    }
    rpcDisposers.length = 0
    storage.dispose()
    scheduler.dispose()
    internalListeners.clear()
    afterEvents.clear()
  }

  if (api && typeof api.onDispose === 'function') {
    api.onDispose(dispose)
  }

  return {
    api,
    pluginId,
    version,
    win: hostWin,
    doc,
    interner,
    scheduler,
    storage,
    coexistence,
    legacyMigration,
    config: readConfig,
    currentPoints: () => readCurrentPoints(api?.me),
    shellContext: () => detectShellContext(doc, hostWin),
    safeHandle: registerRpc,
    mountSkinBridge,
    on,
    emit,
    afterEmit,
    dispose,
    get disposed() { return disposed },
  }
}
