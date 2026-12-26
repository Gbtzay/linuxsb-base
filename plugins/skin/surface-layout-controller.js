// Owns canvas surface geometry and pointer/keyboard layout interactions.
export function createSkinSurfaceLayoutController({
  window, configController, getSurfaceHost, getSurface, getViewport, stateApi,
  persistRect, setSiteStatusExpanded, syncSiteSidebar, nextZIndex, closeSurface,
}) {
  const { Element, HTMLElement } = window
  const { CANVAS_DEFAULT_SURFACES, resolveSurfaceMode, clampSurfaceRect } = stateApi
  let canvasDragState = null
  let canvasDragRaf = 0
  function canvasSurfaceRect(surface) {
    if (!(surface instanceof Element)) return { x: 0, y: 0, width: 320, height: 240 }
    const rect = surface.getBoundingClientRect?.()
    const parse = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback
    return {
      x: parse(rect?.left, parseFloat(surface.style.left) || 0),
      y: parse(rect?.top, parseFloat(surface.style.top) || 0),
      width: parse(rect?.width, parseFloat(surface.style.width) || 420),
      height: parse(rect?.height, parseFloat(surface.style.height) || 560),
    }
  }
  function canvasApplySurfaceModes() {
    if (!(getSurfaceHost() instanceof Element)) return
    for (const id of ['site-card', 'evidence-card']) {
      const surface = getSurface(id)
      if (!(surface instanceof Element)) continue
      const mode = resolveSurfaceMode(configController.widthClass, id)
      surface.dataset.surfaceMode = mode
      const resizeHandle = surface.querySelector('[data-canvas-resize-handle]')
      if (resizeHandle instanceof HTMLElement) resizeHandle.hidden = mode === 'rail'
      const stored = configController.effective?.layout?.[configController.widthClass]?.[id]
      if (mode === 'floating') {
        const viewport = getViewport()
        const key = id === 'site-card' ? 'siteCard' : 'evidenceCard'
        const configured = configController.effective?.surfaceDefaults?.[key] || CANVAS_DEFAULT_SURFACES[key] || {}
        const w = Number(configured.width) || 420
        const rect = clampSurfaceRect(stored || { x: Math.max(0, viewport.width - Math.max(240, w) - 24), y: 88, width: w, height: Number(configured.height) || 560 }, viewport, { width: 240, height: 160 })
        surface.style.left = `${rect.x}px`
        surface.style.top = `${rect.y}px`
        surface.style.width = `${rect.width}px`
        if (id === 'site-card' && !stored) surface.style.removeProperty('height')
        else surface.style.height = `${rect.height}px`
        surface.style.right = surface.style.bottom = 'auto'
      } else {
        for (const prop of ['left', 'top', 'width', 'height', 'right', 'bottom']) surface.style.removeProperty(prop)
        if (mode === 'rail') {
          const statusOwnsSiteCard = id === 'site-card' && configController.widthClass === 'wide'
          surface.hidden = statusOwnsSiteCard
          surface.setAttribute('aria-hidden', String(statusOwnsSiteCard))
          surface.setAttribute('data-canvas-surface-state', statusOwnsSiteCard ? 'closed' : 'open')
        }
      }
    }
    const statusHost = getSurface('site-status')?.querySelector('[data-canvas-site-status-host]')
    if (statusHost instanceof Element && configController.widthClass !== 'wide') setSiteStatusExpanded(statusHost, false, false)
    if (configController.widthClass === 'wide') syncSiteSidebar()
  }
  function canvasEndDrag(commit = true) {
    const state = canvasDragState
    if (!state) return
    if (canvasDragRaf) { (window.cancelAnimationFrame || window.clearTimeout)(canvasDragRaf); canvasDragRaf = 0 }
    window.removeEventListener('pointermove', state.move)
    window.removeEventListener('pointerup', state.up)
    window.removeEventListener('pointercancel', state.cancel)
    state.surface.removeAttribute('data-canvas-dragging')
    const resize = state.kind === 'resize'
    const finalRect = clampSurfaceRect({
      ...state.start,
      x: state.start.x + (resize ? 0 : state.dx), y: state.start.y + (resize ? 0 : state.dy),
      width: state.start.width + (resize ? state.dx : 0), height: state.start.height + (resize ? state.dy : 0),
    }, getViewport(), { width: 320, height: 220 })
    state.surface.style.transform = ''
    if (commit) {
      state.surface.style.left = `${finalRect.x}px`
      state.surface.style.top = `${finalRect.y}px`
      if (resize) { state.surface.style.width = `${finalRect.width}px`; state.surface.style.height = `${finalRect.height}px` }
      persistRect(state.id, finalRect)
    } else {
      state.surface.style.left = `${state.start.x}px`
      state.surface.style.top = `${state.start.y}px`
      if (resize) {
        if (state.styleWidth) state.surface.style.width = state.styleWidth; else state.surface.style.removeProperty('width')
        if (state.styleHeight) state.surface.style.height = state.styleHeight; else state.surface.style.removeProperty('height')
      }
    }
    state.surface.releasePointerCapture?.(state.pointerId)
    canvasDragState = null
  }
  function startPointer(event, surface, kind) {
    if (!(surface instanceof Element) || surface.dataset.surfaceMode !== 'floating' || (event.button != null && event.button !== 0)) return
    if (kind === 'drag' && event.target?.closest?.('[data-canvas-close],button,input,textarea,select,a')) return
    const pointerId = event.pointerId
    const state = {
      id: surface.getAttribute('data-surface') || '', surface, start: canvasSurfaceRect(surface),
      styleWidth: surface.style.width, styleHeight: surface.style.height, dx: 0, dy: 0, pointerId, kind,
      move: null, up: () => canvasEndDrag(true), cancel: () => canvasEndDrag(false),
    }
    state.move = (moveEvent) => {
      if (pointerId != null && moveEvent.pointerId != null && moveEvent.pointerId !== pointerId) return
      state.dx = Number(moveEvent.clientX || 0) - Number(event.clientX || 0)
      state.dy = Number(moveEvent.clientY || 0) - Number(event.clientY || 0)
      if (canvasDragRaf) return
      canvasDragRaf = (window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0)))(() => {
        canvasDragRaf = 0
        if (kind === 'resize') {
          surface.style.width = `${Math.max(1, Math.round(state.start.width + state.dx))}px`
          surface.style.height = `${Math.max(1, Math.round(state.start.height + state.dy))}px`
        } else surface.style.transform = `translate3d(${Math.round(state.dx)}px,${Math.round(state.dy)}px,0)`
      })
    }
    canvasDragState = state
    surface.dataset.canvasDragging = 'true'
    surface.setPointerCapture?.(pointerId)
    window.addEventListener('pointermove', state.move)
    window.addEventListener('pointerup', state.up, { once: true })
    window.addEventListener('pointercancel', state.cancel, { once: true })
    event.preventDefault?.()
  }
  function canvasKeyboardMove(event, surface) {
    if (!(surface instanceof Element) || surface.dataset.surfaceMode !== 'floating') return
    const id = surface.getAttribute('data-surface') || ''
    if (event.key === 'Home') { surface.style.zIndex = String(8010 + nextZIndex()); event.preventDefault(); return }
    if (event.key === 'End') { surface.style.zIndex = '8000'; event.preventDefault(); return }
    if (event.key === 'Escape') { closeSurface(id); return }
    const deltas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!deltas) return
    event.preventDefault()
    const step = event.shiftKey ? 16 : 8
    const next = { ...canvasSurfaceRect(surface) }
    if (event.shiftKey) { next.width += deltas[0] * step; next.height += deltas[1] * step }
    else { next.x += deltas[0] * step; next.y += deltas[1] * step }
    const clean = clampSurfaceRect(next, getViewport(), { width: 320, height: 220 })
    surface.style.left = `${clean.x}px`
    surface.style.top = `${clean.y}px`
    persistRect(id, clean)
  }
  return {
    applyModes: canvasApplySurfaceModes, endDrag: canvasEndDrag,
    beginDrag: (e, s) => startPointer(e, s, 'drag'), beginResize: (e, s) => startPointer(e, s, 'resize'),
    keyboardMove: canvasKeyboardMove,
    get dragging() { return !!canvasDragState },
  }
}
