// Coordinates shell refresh, mode transitions and existing resource cleanup.
export function createSkinRuntimeController({
  window, document, configController, timelineController, mediaController,
  onlineController, viewCacheController, spaController, canvasHostController,
  shellTokenProps, getSettingsController, challengeAttr, isChallengeDocument, hooks,
}) {
  const { Element, MutationObserver } = window
  const h = hooks
  const { effectiveUiMode, read: readCanvasState } = configController
  let mountedUiMode = null
  let pendingUiModeScroll = null
  let cloudflareChallengeObserver = null
  let uiModeResizeBound = false
  let uiModeWideSnapshot = null
  let refreshTimer = 0
  let pluginSyncQueued = false
  function onUiModeResize() {
    const wide = h.asideWide()
    if (wide === uiModeWideSnapshot) return
    uiModeWideSnapshot = wide
    scheduleRefresh(false)
  }
  function bindUiModeResize() {
    if (uiModeResizeBound) return
    uiModeResizeBound = true
    uiModeWideSnapshot = h.asideWide()
    window.addEventListener('resize', onUiModeResize)
  }
  function unbindUiModeResize() {
    if (!uiModeResizeBound) return
    window.removeEventListener('resize', onUiModeResize)
    uiModeResizeBound = false
    uiModeWideSnapshot = null
  }
  function bindCloudflareChallengeWatch() {
    if (cloudflareChallengeObserver || typeof MutationObserver !== 'function' || !document.documentElement) return
    cloudflareChallengeObserver = new MutationObserver(() => scheduleRefresh(false))
    cloudflareChallengeObserver.observe(document.documentElement, { attributes: true, attributeFilter: [challengeAttr] })
  }
  function unmountShellLayer({ preserveBootStyle = false } = {}) {
    spaController.clear()
    h.clearNativeRouteEnhancements()
    timelineController.cancelPending()
    spaController.clearChrome()
    delete document.documentElement.dataset.lsbRoutePhase
    h.unbindWindow(); h.unbindWindowInteractions(); h.unbindAsideResize()
    h.stopOnlineWatch(); h.stopExtrasWatch(); h.destroyAsideViews()
    h.unmountCanvas(); h.unmountShellWindows(); mediaController.reset()
    h.restoreAsideCards(); h.restoreAsidePersistentCards(); h.restoreUserCard()
    h.restoreTopExtras(); h.restoreThemeToggle(); h.restoreSearch()
    document.getElementById('lsb-shell')?.remove()
    h.markNative(false)
    const root = document.documentElement
    root.removeAttribute('data-lsb-shell-mode')
    root.removeAttribute('data-lsb-navigation')
    root.classList.remove(
      'lsb-skin-shell-on', 'lsb-skin-shell-home', 'lsb-skin-shell-topic', 'lsb-skin-shell-user', 'lsb-skin-shell-windowed',
      'lsb-skin-glass-on', 'lsb-skin-video-on', 'lsb-skin-image-on', 'lsb-canvas-mode',
      'lsb-canvas-reduced-motion', 'lsb-canvas-reduced-transparency',
      'lsb-canvas-boot', 'lsb-shell-boot', 'lsb-canvas-navigating',
      'lsb-canvas-page-home', 'lsb-canvas-page-forum', 'lsb-canvas-page-topic', 'lsb-canvas-page-user', 'lsb-canvas-page-settings', 'lsb-canvas-page-page',
    )
    for (const prop of shellTokenProps) root.style.removeProperty(prop)
    shellTokenProps.clear()
    root.style.removeProperty('--lsb-shell-font-family')
    if (!preserveBootStyle) document.getElementById('lsb-shell-boot-style')?.remove()
    document.getElementById('lsb-shell-boot-frame')?.remove()
    mountedUiMode = null
  }
  function teardownShell() {
    window.clearTimeout(refreshTimer); refreshTimer = 0
    unbindUiModeResize()
    cloudflareChallengeObserver?.disconnect?.(); cloudflareChallengeObserver = null
    spaController.unbind()
    h.unbindHomeInfiniteScroll()
    onlineController.stop()
    unmountShellLayer()
    viewCacheController.clear()
    spaController.resetView()
  }
  function refreshShell() {
    refreshTimer = 0
    const restoreScroll = (pos) => { if (pos) h.scrollCurrentRootTo(pos.x, pos.y) }
    if (!configController.config.shell) {
      const pos = pendingUiModeScroll; pendingUiModeScroll = null
      teardownShell(); h.restyle(); restoreScroll(pos)
      return
    }
    bindCloudflareChallengeWatch()
    if (isChallengeDocument(document)) {
      const pos = pendingUiModeScroll; pendingUiModeScroll = null
      unbindUiModeResize(); spaController.unbind(); h.unbindHomeInfiniteScroll(); onlineController.stop()
      unmountShellLayer({ preserveBootStyle: true }); restoreScroll(pos)
      return
    }
    bindUiModeResize()
    const mode = effectiveUiMode()
    const targetMode = mode === 'ios27' || h.asideWide() ? mode : null
    const modeChanged = mountedUiMode !== targetMode
    const pos = pendingUiModeScroll || (modeChanged ? { x: h.currentScrollX(), y: h.currentScrollY() } : null)
    pendingUiModeScroll = null
    if (modeChanged && (mountedUiMode !== null || !!document.getElementById('lsb-shell'))) unmountShellLayer()
    if (!targetMode) {
      h.unbindHomeInfiniteScroll(); h.restyle(); h.refreshNativeRouteEnhancements(); spaController.bind(); restoreScroll(pos)
      return
    }
    h.restyle(); h.markNative(true); h.bindAsideResize()
    try {
      const mounted = targetMode === 'ios27' ? h.mountCanvas({ nativeMarked: true }) : h.fillShell({ skipPostSync: true })
      if (!(mounted instanceof Element)) throw new Error(`${targetMode} shell did not mount`)
      mountedUiMode = targetMode
      h.syncHomeInfiniteScroll(); h.refreshNativeRouteEnhancements(); spaController.bind(); h.syncShellMedia()
      restoreScroll(pos)
    } catch (error) {
      h.unbindHomeInfiniteScroll(); unmountShellLayer(); spaController.bind(); restoreScroll(pos)
      console?.warn?.('[LSB skin] shell mount failed; restored native page', error)
    }
  }
  function scheduleRefresh(fromRoute) {
    if (fromRoute && spaController.filled) return
    window.clearTimeout(refreshTimer)
    refreshTimer = window.setTimeout(refreshShell, 50)
  }
  function schedulePluginSync() {
    if (!configController.config.shell) return
    const shell = document.getElementById('lsb-shell')
    if (!shell?.isConnected || mountedUiMode === null) { scheduleRefresh(false); return }
    if (pluginSyncQueued) return
    pluginSyncQueued = true
    const run = () => {
      pluginSyncQueued = false
      if (!configController.config.shell) return
      const curShell = document.getElementById('lsb-shell')
      if (!curShell?.isConnected || mountedUiMode === null) return
      if (mountedUiMode === 'legacy') {
        h.syncLegacyTools?.()
        h.syncAsideViews?.(curShell)
      } else if (mountedUiMode === 'ios27') {
        if (canvasHostController.activeSheet === 'plugin-features-sheet' || canvasHostController.activeSheet === 'plugin-settings-sheet') {
          scheduleRefresh(false)
        }
      }
    }
    if (typeof window.queueMicrotask === 'function') window.queueMicrotask(run)
    else Promise.resolve().then(run)
  }
  function onConfigChanged() {
    const prevMode = effectiveUiMode()
    const prevShell = configController.config.shell
    const pos = { x: h.currentScrollX(), y: h.currentScrollY() }
    configController.reload()
    const nextMode = effectiveUiMode()
    const nextShell = !!configController.config.shell
    const modeChanged = nextMode !== prevMode || nextShell !== prevShell
    if (modeChanged) pendingUiModeScroll = pos
    readCanvasState()
    const targetMode = nextShell ? (nextMode === 'ios27' || h.asideWide() ? nextMode : null) : null
    if (!modeChanged && nextShell && targetMode !== null && mountedUiMode === targetMode && document.getElementById('lsb-shell')?.isConnected && !isChallengeDocument(document)) {
      h.restyle()
      if (targetMode === 'ios27') h.canvasSyncAppearance?.()
      else h.syncLegacyTools?.()
      spaController.bind(); h.syncShellMedia()
    } else refreshShell()
    getSettingsController().syncMenu()
  }
  function onNativeNode() {
    if (!configController.config.shell) return
    const shell = document.getElementById('lsb-shell')
    if (!shell) return
    h.markNative(true)
    h.adoptSearch(h.shellSearchHost())
    h.adoptThemeToggle(shell.querySelector('[data-lsb-shell-theme]'))
    h.adoptUserCard(shell.querySelector('[data-lsb-shell-me]'))
    if (mountedUiMode === 'ios27') {
      h.canvasMountProfile(h.findRouteOutlet())
      const site = h.canvasSurface('site-card')
      if (canvasHostController.activeSheet === 'site-card' || site?.dataset.surfaceMode === 'rail') h.canvasSyncSiteSidebar(site)
    } else if (mountedUiMode === 'legacy') {
      h.adoptAsideCards?.(shell.querySelector('[data-lsb-shell-site]'))
      h.watchOnlineCard?.()
    }
  }
  function dispose() {
    h.disposeMarkers?.()
    mediaController.dispose()
    getSettingsController().clearMenu()
    teardownShell()
    const root = document.documentElement
    for (const c of [...root.classList]) if (c.startsWith('lsb-skin-')) root.classList.remove(c)
    document.getElementById('lsb-skin-style')?.remove()
  }
  return {
    applyAll: refreshShell,
    scheduleRefresh,
    schedulePluginSync,
    cancelRefresh() { window.clearTimeout(refreshTimer); refreshTimer = 0 },
    onConfigChanged,
    onNativeNode,
    dispose,
  }
}
