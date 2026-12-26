// Owns the live outlet, temporarily detached sidebars, and the window scroll bridge.
export function createSkinContentController({ window, document, isChallengeDocument, findLeftRails, createScrollBridge, findSlots }) {
  let outlet = null, home = null, scroller = null, bridge = null
  const sidebarHomes = new Map()
  function isValidOutlet(node, shell, hasGetById) {
    if (!node || node.id === 'lsb-shell') return false
    if (shell) return !node.contains(shell)
    return hasGetById || !node.querySelector?.('#lsb-shell')
  }
  function findOutlet(scope = document) {
    if (isChallengeDocument(scope)) return null
    const hasGetById = typeof scope?.getElementById === 'function'
    const shell = hasGetById ? scope.getElementById('lsb-shell') : null
    const slotNode = scope === document && typeof findSlots === 'function' ? findSlots('page.before_render')[0] || null
      : scope.querySelector?.('[data-slot~="page.before_render"]') || null
    if (isValidOutlet(slotNode, shell, hasGetById)) return slotNode
    const body = scope?.nodeType === 9 ? scope.body : null
    if (body) {
      let fallback = null
      for (let c = body.firstElementChild; c; c = c.nextElementSibling) {
        if (c.tagName !== 'MAIN' || !isValidOutlet(c, shell, hasGetById)) continue
        if (c.classList.contains('wrap')) return c
        if (!fallback) fallback = c
      }
      if (fallback) return fallback
    }
    if (typeof scope.getElementsByTagName === 'function') {
      let fallback = null
      for (const m of scope.getElementsByTagName('main')) {
        if (!isValidOutlet(m, shell, hasGetById)) continue
        if (m.classList.contains('wrap')) return m
        if (!fallback) fallback = m
      }
      return fallback
    }
    const wrap = scope.querySelector?.('main.wrap')
    if (isValidOutlet(wrap, shell, hasGetById)) return wrap
    const main = scope.querySelector?.('main')
    return isValidOutlet(main, shell, hasGetById) ? main : null
  }
  function detachSidebars(root) {
    const sidebars = [...root.querySelectorAll('aside.sidebar')].filter((n) => n.id !== 'mobile-menu-drawer' && !n.classList.contains('mobile-menu-drawer'))
    const rails = findLeftRails(root)
    for (const node of [...sidebars, ...rails]) {
      const isRail = rails.includes(node)
      if (!sidebarHomes.has(node)) sidebarHomes.set(node, { parent: node.parentNode, next: node.nextSibling, addedHidden: isRail && !node.classList.contains('lsb-native-left-hidden') })
      if (isRail) node.classList.add('lsb-native-left-hidden')
      if (node.parentNode !== document.body) document.body.append(node)
    }
  }
  function restoreSidebars() {
    for (const [node, origin] of [...sidebarHomes].reverse()) {
      const parent = origin.parent
      if (parent && node.parentNode !== parent) {
        try { parent.insertBefore(node, origin.next?.parentNode === parent ? origin.next : null) }
        catch { try { parent.append(node) } catch { /* stale route node */ } }
      }
      if (origin.addedHidden) node.classList.remove('lsb-native-left-hidden')
    }
    sidebarHomes.clear()
  }
  function syncScrollBridge(root = null) {
    const next = root instanceof window.Element ? root : null
    if (bridge?.root === next) return
    bridge?.dispose?.()
    bridge = null
    if (!next || typeof createScrollBridge !== 'function') return
    try { bridge = createScrollBridge({ windowRef: window, root: next }) } catch { /* leave native scroll */ }
  }
  function release() {
    restoreSidebars()
    if (outlet?.isConnected && home) {
      const parent = home.parent?.isConnected ? home.parent : document.body
      try { parent.insertBefore(outlet, home.next?.parentNode === parent ? home.next : null) }
      catch { document.body.append(outlet) }
    }
    outlet = home = scroller = null
    syncScrollBridge()
  }
  function mount(next, host) {
    if (!(next instanceof window.Element) || !(host instanceof window.Element)) return
    if (outlet && outlet !== next) release()
    if (!home) home = { parent: next.parentNode, next: next.nextSibling }
    outlet = next
    detachSidebars(next)
    if (next.parentNode !== host) host.append(next)
    scroller = host
    syncScrollBridge(host)
  }
  return { findOutlet, mount, restoreSidebars, syncScrollBridge, release, get scroller() { return scroller }, get bridge() { return bridge } }
}
