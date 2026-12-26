// Owns canvas scroll targets, frame scheduling, and window listener lifecycle.
export function createSkinCanvasScrollController({
  window, document, getSurface, getViewport, isAsideWide, getContentScroller,
  syncScrollBridge, updateProfileScroll, applyPageClass, applySurfaceModes,
}) {
  const { Element } = window
  let canvasScrollBound = false, canvasScrollLast = 0, canvasScrollRaf = 0
  let canvasScrollHandler = null, canvasResizeHandler = null, canvasScrollTarget = null
  const canvasScrollY = () => canvasScrollTarget instanceof Element ? Number(canvasScrollTarget.scrollTop || 0)
    : Number(window.scrollY || document.documentElement?.scrollTop || 0)
  function canvasScrollSync() {
    canvasScrollRaf = 0
    const y = canvasScrollY(), status = getSurface('top-status')
    if (!status) return
    const previous = canvasScrollLast
    canvasScrollLast = y
    if (y > previous + 4 || y < previous - 4 || y <= 48) {
      const nextCompact = y > previous + 4 && y > 56 ? 'true' : 'false'
      if (status.dataset.compact !== nextCompact) status.dataset.compact = nextCompact
    }
    updateProfileScroll(y, previous)
  }
  function findNonDescending(root, className) {
    let found = null
    const walk = (el) => {
      if (found) return
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
      if (tag === 'UL' && el.classList.contains('post-list')) return
      if (tag === 'LI' && el.classList.contains('post-item')) return
      if (el.classList.contains(className)) { found = el; return }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    for (let c = root.firstElementChild; c && !found; c = c.nextElementSibling) walk(c)
    return found
  }
  function findMainPanel(container) {
    for (let child = container.firstElementChild; child; child = child.nextElementSibling) {
      if (child.classList.contains('home-shell')) {
        const mp = findNonDescending(child, 'main-panel')
        if (mp instanceof Element) return mp
      } else if (child.classList.contains('forum-enhancements-page-content')) {
        const mp = findMainPanel(child)
        if (mp) return mp
      }
    }
    return null
  }
  function canvasPanelScrollRoot() {
    const root = document.documentElement, cl = root.classList
    const canvasMode = cl.contains('lsb-canvas-mode')
    if (!cl.contains('lsb-skin-shell-on')) return null
    const home = cl.contains('lsb-skin-shell-home'), topic = cl.contains('lsb-skin-shell-topic')
    if (!home && !topic) return null
    if (canvasMode) {
      if (!cl.contains(home ? 'lsb-canvas-page-home' : 'lsb-canvas-page-topic') || getViewport().width < 700) return null
      for (let child = document.body?.firstElementChild; child; child = child.nextElementSibling) {
        if (child.classList.contains('lsb-canvas-content-root')) {
          const mp = findMainPanel(child)
          if (mp) return mp
        }
      }
      const cr = document.body ? findNonDescending(document.body, 'lsb-canvas-content-root') : null
      return cr ? findMainPanel(cr) : null
    }
    if (!isAsideWide()) return null
    for (let child = document.body?.firstElementChild; child; child = child.nextElementSibling) {
      if (child.tagName === 'MAIN' && child.classList.contains('wrap')) {
        const hs = findNonDescending(child, 'home-shell')
        const mp = hs ? findNonDescending(hs, 'main-panel') : null
        if (mp instanceof Element) return mp
      }
    }
    return null
  }
  const canvasHomeScrollRoot = () => document.documentElement.classList.contains('lsb-skin-shell-home') ? canvasPanelScrollRoot() : null
  const canvasScrollRoot = () => canvasPanelScrollRoot() || (getContentScroller() instanceof Element ? getContentScroller() : null)
  function canvasSyncScrollTarget() {
    const next = canvasScrollRoot()
    syncScrollBridge(next)
    if (next === canvasScrollTarget) return
    const prev = canvasScrollTarget
    const carry = !(prev instanceof Element) && next instanceof Element
    const carryX = carry ? Number(window.scrollX || document.documentElement?.scrollLeft || 0) : 0
    const carryY = carry ? Number(window.scrollY || document.documentElement?.scrollTop || 0) : 0
    if (prev instanceof Element && canvasScrollHandler) prev.removeEventListener('scroll', canvasScrollHandler)
    canvasScrollTarget = next
    if (canvasScrollTarget instanceof Element) {
      if (carryX > 0 && Number(canvasScrollTarget.scrollLeft || 0) === 0) canvasScrollTarget.scrollLeft = carryX
      if (carryY > 0 && Number(canvasScrollTarget.scrollTop || 0) === 0) canvasScrollTarget.scrollTop = carryY
      if (canvasScrollHandler) canvasScrollTarget.addEventListener('scroll', canvasScrollHandler, { passive: true })
    }
    canvasScrollLast = canvasScrollY()
  }
  function canvasScheduleScroll() {
    if (!canvasScrollRaf) canvasScrollRaf = (window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0)))(canvasScrollSync)
  }
  function canvasBindWindow() {
    if (canvasScrollBound) return
    canvasScrollBound = true
    canvasScrollHandler = canvasScheduleScroll
    canvasResizeHandler = () => { applyPageClass(); applySurfaceModes(); canvasScheduleScroll() }
    window.addEventListener('scroll', canvasScrollHandler, { passive: true })
    window.addEventListener('resize', canvasResizeHandler)
    canvasSyncScrollTarget()
    canvasScrollLast = canvasScrollY()
    updateProfileScroll(canvasScrollLast, canvasScrollLast)
  }
  function canvasUnbindWindow() {
    if (!canvasScrollBound) return
    canvasScrollBound = false
    if (canvasScrollHandler) window.removeEventListener('scroll', canvasScrollHandler)
    if (canvasResizeHandler) window.removeEventListener('resize', canvasResizeHandler)
    canvasScrollTarget?.removeEventListener('scroll', canvasScrollHandler)
    canvasScrollHandler = canvasResizeHandler = canvasScrollTarget = null
    if (canvasScrollRaf) { (window.cancelAnimationFrame || window.clearTimeout)(canvasScrollRaf); canvasScrollRaf = 0 }
  }
  return {
    homeRoot: canvasHomeScrollRoot, root: canvasScrollRoot, syncTarget: canvasSyncScrollTarget,
    schedule: canvasScheduleScroll, bind: canvasBindWindow, unbind: canvasUnbindWindow,
    get bound() { return canvasScrollBound }, get target() { return canvasScrollTarget },
  }
}
