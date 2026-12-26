/** Owns native user cards and reversible canvas profile decoration. */
export function createSkinProfileController({ window, document, getPage, getMe, getSidebars, getSelfHost, getViewport }) {
  const { Element, HTMLElement, URL } = window
  let canvasSelfProfileHome = null
  let canvasSelfProfileHost = null
  let canvasSelfProfileLocked = false
  let canvasListSurface = null
  let canvasListHome = null
  let userCardHome = null
  let canvasProfileSlot = null
  let canvasProfileOutlet = null
  const decorations = new Map()
  const bindings = new Map()
  const rememberHome = (node, cls) => ({ node, parent: node.parentNode, next: node.nextSibling, hadClass: node.classList.contains(cls) })
  function decorate(node, name, value) {
    if (!node) return
    let attrs = decorations.get(node)
    if (!attrs) decorations.set(node, attrs = new Map())
    if (!attrs.has(name)) attrs.set(name, { before: node.getAttribute(name), applied: value })
    const owned = attrs.get(name)
    if (node.getAttribute(name) !== owned.applied) owned.before = node.getAttribute(name)
    owned.applied = value
    node.setAttribute(name, value)
  }
  function restoreDecorations() {
    for (const [node, attrs] of decorations) {
      for (const [name, { before, applied }] of attrs) {
        if (node.getAttribute(name) !== applied) continue
        if (before === null) node.removeAttribute(name)
        else node.setAttribute(name, before)
      }
    }
    decorations.clear()
  }
  function restoreNode(el, home, cls) {
    if (!el) return
    if (!home?.hadClass) el.classList.remove(cls)
    if (!el.parentNode) return
    if (!home?.parent?.isConnected) { el.remove(); return }
    if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
    else home.parent.append(el)
  }
  function findChromeCards(host = null, requireSelf = false) {
    if (!document.body) return null
    let found = null
    const walk = (el) => {
      if (found) return
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
      if (tag === 'UL' && el.classList.contains('post-list')) return
      if (tag === 'LI' && el.classList.contains('post-item')) return
      const cl = el.classList
      if (cl.contains('user-card') && cl.contains('sidebar-card')) {
        if ((!host || !host.contains(el)) && (!requireSelf || isSelfUserCard(el))) { found = el; return }
      }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(document.body)
    return found
  }
  function findUserCardIn(root) {
    if (!root?.getElementsByClassName) return null
    const cards = root.getElementsByClassName('user-card')
    for (let i = 0; i < cards.length; i++) if (cards[i].classList.contains('sidebar-card')) return cards[i]
    return null
  }
  function findNativeUserCard() {
    const shell = document.getElementById('lsb-shell')
    if (shell) {
      const meHost = shell.getElementsByClassName('lsb-shell-me')[0]
      const hosted = findUserCardIn(meHost)
      if (hosted) return hosted
    }
    for (const side of getSidebars()) { const c = findUserCardIn(side); if (c) return c }
    return null
  }
  function isSelfUserCard(card) {
    if (!(card instanceof Element)) return false
    const uid = getMe()?.uid
    if (uid == null) return true
    try {
      const url = new URL(card.querySelector('a.user-name')?.getAttribute('href') || '', document.location.href)
      return url.origin === document.location.origin && url.pathname.replace(/\/+$/, '') === `/user/${uid}`
    } catch { return false }
  }
  function findIncomingSelfCard(host) {
    return findChromeCards(host, true)
  }
  const userCardKey = (card) => (card instanceof Element ? [...card.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') || '').join('\n') : '')
  function adoptUserCard(host) {
    if (!(host instanceof Element)) return
    const userPageProfile = getPage()?.type === 'user' && host.hasAttribute('data-lsb-canvas-profile')
    const incoming = userPageProfile ? null : findIncomingSelfCard(host)
    const hosted = host.querySelector('.sidebar-card.user-card')
    if (incoming && incoming !== hosted) {
      if (hosted && userCardKey(hosted) === userCardKey(incoming)) return
      if (hosted) restoreUserCard()
      if (userCardHome?.node !== incoming) userCardHome = rememberHome(incoming, 'lsb-shell-user-card')
      incoming.classList.add('lsb-shell-user-card')
      host.append(incoming)
      return
    }
    if (hosted) return
    let card = findNativeUserCard()
    if (userPageProfile) {
      card = getSidebars().flatMap((s) => [...s.querySelectorAll('.sidebar-card.user-card')])
        .find((c) => !host.contains(c) && !isSelfUserCard(c)) || card
    }
    if (!(card instanceof Element) || host.contains(card) || (!userPageProfile && !isSelfUserCard(card))) return
    if (userCardHome?.node !== card) userCardHome = rememberHome(card, 'lsb-shell-user-card')
    card.classList.add('lsb-shell-user-card')
    host.append(card)
  }
  function restoreUserCard() { restoreNode(userCardHome?.node, userCardHome, 'lsb-shell-user-card'); userCardHome = null }
  function canvasProfileSetExpanded(host, expanded, locked = canvasSelfProfileLocked) {
    if (!(host instanceof Element)) return
    const next = !!expanded
    host.dataset.expanded = String(next)
    host.dataset.locked = String(!!locked)
    const btn = host.querySelector('[data-canvas-profile-expand]')
    if (btn instanceof HTMLElement) {
      btn.setAttribute('aria-expanded', String(next))
      btn.setAttribute('title', next ? (locked ? '收起个人资料卡' : '个人资料卡已展开') : '展开个人资料卡')
    }
  }
  function canvasBindSelfProfile(host) {
    if (!(host instanceof Element) || bindings.has(host)) return
    host.dataset.canvasProfileBound = '1'
    const listeners = []
    const on = (node, ev, fn) => { if (node) { node.addEventListener(ev, fn); listeners.push(() => node.removeEventListener(ev, fn)) } }
    bindings.set(host, () => { listeners.forEach((off) => off()); host.removeAttribute('data-canvas-profile-bound') })
    on(host, 'mouseenter', () => { if (getViewport().width >= 1100 && !canvasSelfProfileLocked) canvasProfileSetExpanded(host, true, false) })
    on(host, 'mouseleave', () => { if (!canvasSelfProfileLocked) canvasProfileSetExpanded(host, false, false) })
    on(host, 'focusout', (e) => { if (!canvasSelfProfileLocked && !host.contains(e.relatedTarget)) canvasProfileSetExpanded(host, false, false) })
    on(host.querySelector('[data-canvas-profile-expand]'), 'click', (e) => {
      e.preventDefault(); e.stopPropagation()
      canvasSelfProfileLocked = !canvasSelfProfileLocked
      canvasProfileSetExpanded(host, canvasSelfProfileLocked, canvasSelfProfileLocked)
    })
  }
  function canvasPrepareSelfProfileCard(card) {
    if (!(card instanceof Element)) return
    card.classList.add('lsb-canvas-self-user-card')
    decorate(card, 'id', 'lsb-canvas-self-profile-card')
    decorate(card.closest('[data-canvas-profile-host]')?.querySelector('[data-canvas-profile-expand]'), 'aria-controls', card.id)
    const bell = [...card.querySelectorAll('a[href]')].find((a) => /[?&]tab=notifications(?:&|$)/.test(a.getAttribute('href') || ''))
    if (bell) { decorate(bell, 'data-canvas-profile-bell', ''); decorate(bell, 'aria-label', '我的通知'); decorate(bell, 'title', '我的通知') }
  }
  function adoptSelfCard(host, card, append) {
    if (canvasSelfProfileHome?.node !== card) {
      restoreNode(canvasSelfProfileHome?.node, canvasSelfProfileHome, 'lsb-canvas-self-user-card')
      restoreDecorations()
      canvasSelfProfileHome = rememberHome(card, 'lsb-canvas-self-user-card')
    }
    if (append) host.append(card)
    canvasPrepareSelfProfileCard(card)
    host.hidden = false
    canvasSelfProfileLocked = false
    canvasProfileSetExpanded(host, false, false)
    return host
  }
  function canvasMountSelfProfile() {
    const host = getSelfHost()
    if (!(host instanceof Element)) return null
    if (canvasSelfProfileHost && canvasSelfProfileHost !== host) {
      bindings.get(canvasSelfProfileHost)?.(); bindings.delete(canvasSelfProfileHost)
      canvasSelfProfileHost.hidden = true
    }
    canvasSelfProfileHost = host
    canvasBindSelfProfile(host)
    let card = host.querySelector('.sidebar-card.user-card')
    if (card instanceof Element) return adoptSelfCard(host, card, false)
    card = (canvasSelfProfileHome?.node?.parentNode ? canvasSelfProfileHome.node : null) || findIncomingSelfCard(host) || findNativeUserCard()
    if (!(card instanceof Element) || host.contains(card) || !isSelfUserCard(card)) {
      host.hidden = true; canvasSelfProfileLocked = false; canvasProfileSetExpanded(host, false, false)
      return host
    }
    return adoptSelfCard(host, card, true)
  }
  function canvasRestoreSelfProfile() {
    restoreNode(canvasSelfProfileHome?.node, canvasSelfProfileHome, 'lsb-canvas-self-user-card')
    restoreDecorations()
    for (const off of bindings.values()) off()
    bindings.clear()
    canvasSelfProfileHome = null
    canvasSelfProfileLocked = false
    if (canvasSelfProfileHost) {
      canvasSelfProfileHost.hidden = true
      canvasSelfProfileHost.removeAttribute('data-expanded')
      canvasSelfProfileHost.removeAttribute('data-locked')
    }
    canvasSelfProfileHost = null
  }
  function restoreListSurfaceMark() {
    if (!canvasListSurface || !canvasListHome) return
    if (canvasListHome.mark === null) canvasListSurface.removeAttribute('data-lsb-canvas-list')
    else canvasListSurface.setAttribute('data-lsb-canvas-list', canvasListHome.mark)
  }
  function canvasRestoreProfile() {
    canvasRestoreSelfProfile()
    restoreUserCard()
    restoreListSurfaceMark()
    canvasListSurface = canvasListHome = null
    canvasProfileSlot?.remove()
    canvasProfileSlot = canvasProfileOutlet = null
  }
  function canvasMountProfile(outlet) {
    if (!(outlet instanceof Element)) return null
    if (canvasProfileOutlet && canvasProfileOutlet !== outlet) canvasRestoreProfile()
    canvasMountSelfProfile()
    canvasProfileOutlet = outlet
    if (getPage()?.type !== 'user') return canvasSelfProfileHost
    let slot = [...outlet.children].find((n) => n.getAttribute?.('data-canvas-profile-slot') === 'true')
    if (!(slot instanceof Element)) {
      slot = document.createElement('div')
      slot.setAttribute('data-canvas-profile-slot', 'true')
      slot.setAttribute('aria-label', '个人信息')
      outlet.insertBefore(slot, outlet.firstChild)
    } else if (slot !== outlet.firstElementChild) outlet.insertBefore(slot, outlet.firstChild)
    canvasProfileSlot = slot
    slot.setAttribute('data-lsb-canvas-profile', '')
    adoptUserCard(slot)
    if (!slot.querySelector('.sidebar-card.user-card')) { slot.hidden = true; return slot }
    slot.hidden = false
    slot.dataset.scrollMode = 'full'
    slot.dataset.expanded = 'false'
    const list = [...outlet.children].find((n) => n.matches?.('.home-shell, .forum-layout, .forum-main, .main-panel'))
      || outlet.querySelector('.home-shell, .forum-layout, .forum-main, .main-panel')
    if (list instanceof Element) {
      if (canvasListSurface && canvasListSurface !== list) { restoreListSurfaceMark(); canvasListHome = null }
      if (!canvasListHome) canvasListHome = { mark: list.getAttribute('data-lsb-canvas-list') }
      list.setAttribute('data-lsb-canvas-list', '')
      canvasListSurface = list
    }
    return slot
  }
  function canvasUpdateProfileScroll() {
    if (getPage()?.type !== 'user') return
    const host = canvasProfileSlot?.isConnected ? canvasProfileSlot : document.querySelector('[data-lsb-canvas-profile]')
    if (!(host instanceof Element)) return
    if (host.dataset.scrollMode !== 'full') host.dataset.scrollMode = 'full'
    if (host.dataset.expanded !== 'false') host.dataset.expanded = 'false'
  }
  return { adoptUserCard, restoreUserCard, isSelfUserCard, mount: canvasMountProfile, restore: canvasRestoreProfile, updateScroll: canvasUpdateProfileScroll }
}
