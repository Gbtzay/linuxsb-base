/** Owns canvas site cards, their native origins and persistent route placeholders. */
export function createSkinSiteCardsController({ document, getSidebars, getLeftRails = () => [] }) {
  const { Element, HTMLElement } = document.defaultView
  const canvasSiteSidebarHomes = new Map()
  const canvasPersistentSiteCards = new Map()
  function restoreNode(el, home, cls) {
    if (!el) return
    if (!home?.hadClass) el.classList.remove(cls)
    if (!el.parentNode) { home?.placeholder?.remove(); return }
    if (!home?.parent?.isConnected) { home?.placeholder?.remove(); el.remove(); return }
    if (home.placeholder?.parentNode === home.parent) home.parent.replaceChild(el, home.placeholder)
    else if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
    else home.parent.append(el)
  }
  function canvasPersistentSiteCardKind(card) {
    if (!(card instanceof Element)) return ''
    if (card.matches('.sidebar-promotions-card')) return 'promotions'
    return card.matches('.daily-hot-topics-card') ? 'daily-hot-topics' : ''
  }
  function canvasEnsurePersistentSiteCard(card) {
    const kind = canvasPersistentSiteCardKind(card)
    if (!kind) return null
    let record = canvasPersistentSiteCards.get(kind)
    if (!record) {
      const parent = card.parentNode
      const placeholder = document.createComment(`lsb-canvas-${kind}-origin`)
      parent?.insertBefore(placeholder, card)
      record = { node: card, placeholder, originalParent: parent, originalNext: card.nextSibling }
      canvasPersistentSiteCards.set(kind, record)
    }
    return record
  }
  function canvasAdoptRebuiltPersistentSiteCard(kind, card) {
    const record = canvasPersistentSiteCards.get(kind)
    const parent = card?.parentNode
    if (!record || record.node?.isConnected || !parent) return false
    const placeholder = document.createComment(`lsb-canvas-${kind}-origin`)
    const originalNext = card.nextSibling
    parent.insertBefore(placeholder, card)
    canvasSiteSidebarHomes.delete(record.node)
    Object.assign(record, { node: card, placeholder, originalParent: parent, originalNext })
    return true
  }
  function canvasRestorePersistentSiteCard(kind, record, { release = true } = {}) {
    if (!record?.node) return
    const { node, placeholder, originalParent, originalNext } = record
    const placeholderParent = placeholder?.parentNode
    const connectedParent = placeholderParent?.isConnected ? placeholderParent
      : (originalParent?.isConnected ? originalParent : getSidebars().find((side) => side.isConnected))
    if (connectedParent && placeholderParent === connectedParent) connectedParent.replaceChild(node, placeholder)
    else if (connectedParent) connectedParent.insertBefore(node, originalNext?.parentNode === connectedParent ? originalNext : null)
    else if (originalParent?.isConnected) originalParent.insertBefore(node, originalNext?.parentNode === originalParent ? originalNext : null)
    else if (!node.parentNode?.isConnected) node.remove()
    node.classList.remove('lsb-canvas-site-card')
    if (release) canvasPersistentSiteCards.delete(kind)
    canvasSiteSidebarHomes.delete(node)
  }
  function canvasStagePersistentSiteCardOrigins(remoteOutlet) {
    if (!(remoteOutlet instanceof Element)) return
    for (const [kind] of canvasPersistentSiteCards) {
      for (const remote of [...remoteOutlet.querySelectorAll('.sidebar-promotions-card, .daily-hot-topics-card')]
        .filter((card) => canvasPersistentSiteCardKind(card) === kind)) {
        const marker = remote.ownerDocument.createElement('span')
        marker.hidden = true
        marker.dataset.lsbCanvasSiteOrigin = kind
        marker.setAttribute('aria-hidden', 'true')
        remote.replaceWith(marker)
      }
    }
  }
  function canvasRebindPersistentSiteCardOrigins(routeOutlet) {
    if (!routeOutlet?.querySelector) return
    for (const [kind, record] of canvasPersistentSiteCards) {
      const marker = routeOutlet.querySelector(`[data-lsb-canvas-site-origin="${kind}"]`)
      if (!marker) continue
      record.placeholder = marker
      record.originalParent = marker.parentNode
      record.originalNext = marker.nextSibling
    }
  }
  function canvasRestoreSiteSidebar({ releasePersistent = false, restorePersistent = false } = {}) {
    const persistentByNode = new Map([...canvasPersistentSiteCards].map(([kind, record]) => [record.node, { kind, record }]))
    for (const [card, home] of [...canvasSiteSidebarHomes]) {
      const persistent = persistentByNode.get(card)
      if (persistent && !releasePersistent) continue
      if (persistent) canvasRestorePersistentSiteCard(persistent.kind, persistent.record, { release: releasePersistent })
      else restoreNode(card, home, 'lsb-canvas-site-card')
      canvasSiteSidebarHomes.delete(card)
    }
    if (restorePersistent && !releasePersistent) {
      for (const [kind, record] of canvasPersistentSiteCards) canvasRestorePersistentSiteCard(kind, record, { release: false })
    }
    if (releasePersistent) {
      for (const [kind, record] of [...canvasPersistentSiteCards]) canvasRestorePersistentSiteCard(kind, record, { release: true })
      canvasPersistentSiteCards.clear()
    }
  }
  function canvasPromotionNeedsNativeInitialization(card) {
    if (!(card instanceof Element) || !card.matches('.sidebar-promotions-card')) return false
    const textLinks = [...card.querySelectorAll('[data-sidebar-promotions-ad-link="1"]')].filter((link) =>
      link.matches('.sidebar-promotions-slot-text, [data-sidebar-promotions-lottery-slot="1"]')
      || (!link.matches('.sidebar-promotions-slot-image') && !link.querySelector('img')),
    )
    return textLinks.length > 0 && textLinks.some((link) => {
      const style = link.getAttribute('style') || ''
      return !/--sidebar-promotion-text\s*:/.test(style) || !/--sidebar-promotion-background\s*:/.test(style)
    })
  }
  function collectCards(persistentOnly) {
    const cards = persistentOnly ? [] : [...canvasSiteSidebarHomes].filter(([card, home]) => card.parentNode && home.parent?.isConnected).map(([card]) => card)
    const emitted = new Set()
    for (const side of getSidebars()) {
      for (const card of [...side.children].filter((node) => node.matches?.('.sidebar-card'))) {
        if (!persistentOnly && (card.classList.contains('user-card') || card.classList.contains('mobile-menu-drawer'))) continue
        const kind = canvasPersistentSiteCardKind(card)
        if (!kind) { if (!persistentOnly) cards.push(card); continue }
        const existing = canvasPersistentSiteCards.get(kind)
        if (existing && existing.node !== card) {
          if (existing.node?.isConnected) {
            if (canvasPromotionNeedsNativeInitialization(card)) card.remove()
            else if (!persistentOnly) cards.push(card)
            continue
          }
          if (canvasPromotionNeedsNativeInitialization(card)) { card.remove(); continue }
          canvasAdoptRebuiltPersistentSiteCard(kind, card)
        }
        const record = canvasEnsurePersistentSiteCard(card)
        if (record && !emitted.has(kind)) { cards.push(record.node); emitted.add(kind) }
      }
    }
    if (!persistentOnly) {
      for (const rail of getLeftRails()) {
        for (const card of [...rail.children].filter((node) => node.matches?.('.sidebar-card'))) {
          if (card.classList.contains('user-card') || card.classList.contains('mobile-menu-drawer')) continue
          cards.push(card)
        }
      }
    }
    for (const [kind, record] of canvasPersistentSiteCards) { if (record.node.isConnected && !emitted.has(kind)) cards.push(record.node) }
    return persistentOnly ? cards : [...new Set(cards)]
  }
  function sync(host, { persistentOnly = false } = {}) {
    if (!(host instanceof Element)) return
    const cards = collectCards(persistentOnly)
    if (persistentOnly) {
      for (const card of cards) {
        if (host.contains(card)) continue
        card.classList.add('lsb-canvas-site-card')
        host.append(card)
      }
      const empty = host.querySelector('[data-canvas-site-empty-state]')
      if (empty instanceof HTMLElement) empty.hidden = cards.length > 0
      return
    }
    const current = new Set(cards)
    const persistentNodes = new Set([...canvasPersistentSiteCards.values()].map((record) => record.node))
    for (const [card, home] of [...canvasSiteSidebarHomes]) {
      if (!card.parentNode || !home.parent?.isConnected) { restoreNode(card, home, 'lsb-canvas-site-card'); canvasSiteSidebarHomes.delete(card) }
    }
    for (const card of [...host.children].filter((node) => node.matches?.('.sidebar-card'))) {
      if (persistentNodes.has(card) || current.has(card) || canvasSiteSidebarHomes.has(card)) continue
      card.remove()
    }
    for (const card of cards) {
      if (host.contains(card)) continue
      if (!persistentNodes.has(card) && !canvasSiteSidebarHomes.has(card)) {
        const parent = card.parentNode
        const placeholder = document.createComment('lsb-canvas-site-card-origin')
        parent?.insertBefore(placeholder, card)
        canvasSiteSidebarHomes.set(card, { parent, next: card.nextSibling, placeholder, hadClass: card.classList.contains('lsb-canvas-site-card') })
      }
      card.classList.add('lsb-canvas-site-card')
      host.append(card)
    }
    const empty = host.querySelector('[data-canvas-site-empty-state]')
    if (empty instanceof HTMLElement) empty.hidden = cards.length > 0 || host.querySelectorAll(':scope > .sidebar-card').length > 0
  }
  return {
    sync, restore: canvasRestoreSiteSidebar, stageOrigins: canvasStagePersistentSiteCardOrigins, rebindOrigins: canvasRebindPersistentSiteCardOrigins,
    hasReadyPromotion: () => {
      const node = canvasPersistentSiteCards.get('promotions')?.node
      return node?.isConnected === true && node.dataset.sidebarPromotionsReady === '1'
    },
  }
}
