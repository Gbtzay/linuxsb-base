// History state and temporary scroll-anchoring ownership for shell navigation.
export function createSkinHistoryController({ window, document, getScrollRoot, readScroll, scrollTo }) {
  const history = window.history
  const positions = new Map()
  const ANCHOR_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide']
  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar'])
  let index = 0, rollbackIndex = null, bound = false, previousRestoration, ownsRestoration = false, restoreCleanup = null
  let activeHref = window.location.href, renderedIndex = 0
  const readIndex = () => {
    const v = Number(history.state?.lsbShellSpaIndex)
    return Number.isSafeInteger(v) && v >= 0 ? v : null
  }
  const entryState = (url, nextIndex, x, y) => ({
    ...(history.state && typeof history.state === 'object' ? history.state : {}),
    lsbShellSpa: true, lsbShellSpaIndex: nextIndex, lsbShellSpaUrl: url,
    lsbScrollX: Number(x) || 0, lsbScrollY: Number(y) || 0,
  })
  function rememberScroll() {
    const nextIndex = readIndex() ?? index
    const { x, y } = readScroll()
    try {
      history.replaceState(entryState(window.location.href, nextIndex, x, y), '', window.location.href)
      index = renderedIndex = nextIndex
      activeHref = window.location.href
      positions.delete(index)
    } catch { /* history unavailable */ }
  }
  function bind() {
    if (bound) return
    bound = true
    try { previousRestoration = history.scrollRestoration; history.scrollRestoration = 'manual'; ownsRestoration = true } catch { /* unsupported */ }
    index = readIndex() ?? 0
    rememberScroll()
  }
  function apply(target, mode) {
    if (mode === 'none') return
    const currentIndex = readIndex() ?? index
    const nextIndex = mode === 'replace' ? currentIndex : currentIndex + 1
    try {
      const state = entryState(target.href, nextIndex, 0, 0)
      if (mode === 'replace') history.replaceState(state, '', target.href)
      else history.pushState(state, '', target.href)
      for (const key of positions.keys()) if (key === nextIndex || (mode !== 'replace' && key > nextIndex)) positions.delete(key)
      index = renderedIndex = nextIndex
      activeHref = target.href
    } catch { /* address bar update optional */ }
  }
  function acceptPop(canLeave) {
    const targetIndex = readIndex()
    if (rollbackIndex !== null) {
      const expected = rollbackIndex
      rollbackIndex = null
      if (targetIndex === expected) { index = expected; return false }
    }
    if (!canLeave()) {
      rollbackIndex = index
      try { history.go(targetIndex === null ? 1 : index - targetIndex) } catch { rollbackIndex = null }
      return false
    }
    if (targetIndex !== null && targetIndex !== renderedIndex) {
      positions.delete(renderedIndex)
      positions.set(renderedIndex, { ...readScroll(), href: activeHref })
      if (positions.size > 64) positions.delete(positions.keys().next().value)
    }
    if (targetIndex !== null) index = targetIndex
    return true
  }
  const cancelRestore = () => restoreCleanup?.()
  function protectScrollAnchor() {
    const style = (getScrollRoot() || document.scrollingElement || document.documentElement)?.style
    if (!style) return
    const prior = style.getPropertyValue('overflow-anchor'), priority = style.getPropertyPriority('overflow-anchor')
    style.setProperty('overflow-anchor', 'none', 'important')
    let active = true, timer = 0
    const onInput = (event) => { if (event.type !== 'keydown' || SCROLL_KEYS.has(event.key)) cleanup() }
    const cleanup = () => {
      if (!active) return
      active = false
      window.clearTimeout(timer)
      for (const ev of ANCHOR_EVENTS) window.removeEventListener(ev, onInput, true)
      if (style.getPropertyValue('overflow-anchor') === 'none' && style.getPropertyPriority('overflow-anchor') === 'important') {
        if (prior) style.setProperty('overflow-anchor', prior, priority)
        else style.removeProperty('overflow-anchor')
      }
      if (restoreCleanup === cleanup) restoreCleanup = null
    }
    restoreCleanup = cleanup
    for (const ev of ANCHOR_EVENTS) window.addEventListener(ev, onInput, { capture: true, passive: true })
    timer = window.setTimeout(cleanup, 250)
  }
  function restoreScroll(mode) {
    cancelRestore()
    const pos = positions.get(readIndex())
    const retained = pos?.href === window.location.href ? pos : null
    const axis = (key) => {
      const v = Number(retained ? retained[key === 'lsbScrollX' ? 'x' : 'y'] : history.state?.[key])
      return Number.isFinite(v) && v >= 0 ? v : 0
    }
    if (mode === 'none') protectScrollAnchor()
    try {
      scrollTo(mode === 'none' ? axis('lsbScrollX') : 0, mode === 'none' ? axis('lsbScrollY') : 0)
      renderedIndex = readIndex() ?? index
      activeHref = window.location.href
    } catch { cancelRestore() }
  }
  const cancel = () => { rollbackIndex = null; cancelRestore() }
  function dispose() {
    cancel()
    if (ownsRestoration) {
      try {
        if (history.scrollRestoration === 'manual') {
          if (previousRestoration === undefined) delete history.scrollRestoration
          else history.scrollRestoration = previousRestoration
        }
      } catch { /* read-only */ }
    }
    ownsRestoration = bound = false
    positions.clear()
  }
  return { bind, rememberScroll, apply, acceptPop, restoreScroll, cancelRestore, cancel, dispose }
}
