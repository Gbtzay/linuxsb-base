/** Owns legacy sidebar cards, cached fallbacks and late-card observation. */
export function createSkinAsideCardsController({ window, document, store, getSidebars, getLeftRails = () => [], getPage, isSelfUserCard, isEnabled, syncOnlineDots }) {
  const { Element, Node } = document.defaultView
  const asideHomes = new Map()
  const asidePersistentCards = new Map()
  let onlineObs = null
  let observedSidebars = []
  const cardLabel = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const nativeCards = () => {
    const out = []
    for (const side of [...getSidebars(), ...getLeftRails()]) {
      const cards = side.getElementsByClassName('sidebar-card')
      for (let i = 0; i < cards.length; i++) out.push(cards[i])
    }
    return out
  }
  function restoreNode(el, home, cls) {
    if (!el) return
    el.classList.remove(cls)
    if (!home?.parent?.isConnected) { el.remove(); return }
    if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
    else home.parent.append(el)
  }
  function asidePersistentCardKind(card) {
    if (!(card instanceof Element)) return ''
    if (card.classList.contains('sidebar-promotions-card')) return 'promotions'
    return card.classList.contains('daily-hot-topics-card') ? 'daily-hot-topics' : ''
  }
  function ensureAsidePersistentCard(card) {
    const kind = asidePersistentCardKind(card)
    if (!kind) return null
    const existing = asidePersistentCards.get(kind)
    if (existing?.node?.isConnected) {
      if (kind !== 'promotions' || existing.node.dataset.sidebarPromotionsReady === '1' || card.dataset.sidebarPromotionsReady !== '1') return existing
      existing.node.remove()
    }
    const record = { node: card, originalParent: card.parentNode, originalNext: card.nextSibling }
    asidePersistentCards.set(kind, record)
    return record
  }
  function restoreAsidePersistentCards() {
    for (const [kind, record] of [...asidePersistentCards]) {
      const node = record?.node
      if (!(node instanceof Element)) { asidePersistentCards.delete(kind); continue }
      const parent = record.originalParent?.isConnected ? record.originalParent : getSidebars().find((side) => side.isConnected)
      if (!(parent instanceof Element)) continue
      parent.insertBefore(node, record.originalNext?.parentNode === parent ? record.originalNext : null)
      node.classList.remove('lsb-shell-aside-card')
      asidePersistentCards.delete(kind)
    }
  }
  function pickAsideCards() {
    const seen = new Set()
    const asideEl = document.getElementById('lsb-shell-aside')
    const all = [
      ...[...asidePersistentCards.values()].map((r) => r.node).filter((n) => n?.isConnected),
      ...(asideEl ? [...asideEl.getElementsByClassName('sidebar-card')] : []),
      ...nativeCards(),
    ]
    const uniq = all.filter((el) => !el.hasAttribute('data-lsb-aside-keep') && !seen.has(el) && (seen.add(el), true))
    const onUser = getPage()?.type === 'user'
    const promotions = uniq.filter((c) => c.classList.contains('sidebar-promotions-card'))
    const labelCache = new Map()
    const labelOf = (c) => {
      let v = labelCache.get(c)
      if (v === undefined) { v = cardLabel(c); labelCache.set(c, v) }
      return v
    }
    return [
      onUser ? uniq.find((c) => c.classList.contains('user-card') && !c.classList.contains('lsb-shell-user-card') && !isSelfUserCard(c)) : null,
      onUser ? uniq.find((c) => c.classList.contains('bio-card')) : null,
      promotions.find((c) => c.dataset.sidebarPromotionsReady === '1') || promotions[0],
      uniq.find((c) => c.classList.contains('forum-enhancements-left-announcements') || labelOf(c).startsWith('站务公告')),
      uniq.find((c) => c.classList.contains('daily_star_card')),
      uniq.find((c) => labelOf(c).startsWith('快捷功能')),
      uniq.find((c) => c.classList.contains('daily-hot-topics-card')),
      uniq.find((c) => c.classList.contains('stats-card')),
      uniq.find((c) => c.classList.contains('node-updates-card')),
      uniq.find((c) => c.classList.contains('online-users-card')),
    ].filter(Boolean)
  }
  function injectKeptCard(host, html, slot, before) {
    if (!html || host.querySelector(`[data-lsb-aside-keep="${slot}"]`)) return
    const box = document.createElement('div')
    box.innerHTML = html
    const el = box.firstElementChild
    if (!(el instanceof Element)) return
    el.setAttribute('data-lsb-aside-keep', slot)
    el.classList.add('lsb-shell-aside-card')
    if (before instanceof Node && before.parentNode === host) host.insertBefore(el, before)
    else host.append(el)
  }
  function syncAsideKeep(host) {
    const keep = { ...(store.get('asideKeep') || {}) }
    const cards = host.getElementsByClassName('sidebar-card')
    let quick = null, stats = null, online = null, hot = null
    const keepEls = { quick: null, stats: null, online: null }
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i]
      const slot = c.getAttribute('data-lsb-aside-keep')
      if (slot) { if (slot in keepEls && !keepEls[slot]) keepEls[slot] = c; continue }
      const cl = c.classList
      if (!hot && cl.contains('daily-hot-topics-card')) hot = c
      if (!stats && cl.contains('stats-card')) stats = c
      if (!online && cl.contains('online-users-card')) online = c
      if (!quick && cardLabel(c).startsWith('快捷功能')) quick = c
    }
    if (quick) keepEls.quick?.remove()
    else if (!keepEls.quick) injectKeptCard(host, keep.quick, 'quick', hot)
    if (stats) keepEls.stats?.remove()
    else if (!keepEls.stats) injectKeptCard(host, keep.stats, 'stats', hot?.nextSibling)
    if (online) keepEls.online?.remove()
    else if (!keepEls.online) injectKeptCard(host, keep.online, 'online', null)
    let changed = false
    const update = (key, html) => { if (keep[key] !== html) { keep[key] = html; changed = true } }
    if (quick) {
      if (quick.getElementsByClassName('dark-mode-control').length || quick.querySelector('[data-themes-mode-toggle]')) {
        const node = quick.cloneNode(true)
        node.querySelectorAll('[data-themes-mode-toggle], .dark-mode-control').forEach((n) => n.remove())
        update('quick', node.outerHTML)
      } else {
        update('quick', quick.outerHTML)
      }
    }
    if (stats) update('stats', stats.outerHTML)
    if (online) update('online', online.outerHTML)
    if (changed) store.set('asideKeep', keep)
  }
  function adoptAsideCards(host, { skipOnlineDots = false } = {}) {
    if (!(host instanceof Element)) return
    for (const card of pickAsideCards()) {
      const kind = asidePersistentCardKind(card)
      if (kind) {
        const record = ensureAsidePersistentCard(card)
        if (record?.node !== card) { card.remove(); continue }
        if (host.contains(card)) continue
      } else if (host.contains(card) || card.classList.contains('lsb-shell-user-card')) continue
      else asideHomes.set(card, { parent: card.parentNode, next: card.nextSibling })
      card.classList.add('lsb-shell-aside-card')
      host.append(card)
    }
    for (const [kind, record] of asidePersistentCards) {
      for (const card of nativeCards()) if (card !== record.node && asidePersistentCardKind(card) === kind) card.remove()
    }
    syncAsideKeep(host)
    if (!skipOnlineDots) syncOnlineDots()
  }
  function stopOnlineWatch() {
    onlineObs?.disconnect()
    onlineObs = null
    observedSidebars = []
  }
  function watchOnlineCard() {
    if (!isEnabled()) { stopOnlineWatch(); return }
    const sides = getSidebars().filter((side) => side.isConnected)
    if (onlineObs && sides.length === observedSidebars.length && sides.every((side, i) => side === observedSidebars[i])) return
    stopOnlineWatch()
    if (!sides.length) return
    onlineObs = new window.MutationObserver((records) => {
      if (!records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && (n.matches('.sidebar-card') || n.querySelector('.sidebar-card'))))) return
      const host = document.querySelector('#lsb-shell-aside [data-lsb-shell-site]')
      if (host && isEnabled()) adoptAsideCards(host)
    })
    observedSidebars = sides
    for (const side of sides) onlineObs.observe(side, { childList: true, subtree: true })
  }
  return {
    adopt: adoptAsideCards,
    restore: () => { stopOnlineWatch(); for (const [card, home] of asideHomes) restoreNode(card, home, 'lsb-shell-aside-card'); asideHomes.clear() },
    restorePersistent: restoreAsidePersistentCards,
    hasReadyPromotion: () => {
      const node = asidePersistentCards.get('promotions')?.node
      return node?.isConnected === true && node.dataset.sidebarPromotionsReady === '1'
    },
    pruneDetached: () => {
      for (const [card, home] of [...asideHomes]) {
        if (home?.parent?.isConnected) continue
        restoreNode(card, home, 'lsb-shell-aside-card')
        asideHomes.delete(card)
      }
    },
    watch: watchOnlineCard,
    stop: stopOnlineWatch,
  }
}
