// Owns topbar links, native appearance controls, and their original DOM positions.
export function createSkinTopbarController({ window, document, store, isEnabled, getWidthClass, getTopStatus, findMarkerNodes = null }) {
  const { Element, HTMLAnchorElement, MutationObserver, URL, location } = window
  const canvasStatusLinkHomes = new Map()
  const extrasHomes = new Map()
  const retiredExtraIdentities = new Set()
  const migratedExtraRows = new Map()
  let themeToggleHome = null
  let colorSchemeHome = null
  let colorSchemeModalHome = null
  let extrasObs = null
  let lastCanvasLinksSig = ''
  let lastCanvasLinksHost = null
  let lastCanvasPinnedHost = null
  let lastCanvasSourceNodes = null
  function findBodyTop() {
    for (let el = document.body?.firstElementChild; el; el = el.nextElementSibling) { if (el.classList.contains('top')) return el }
    return null
  }
  function restoreNode(el, home, cls) {
    if (!el) return
    el.classList.remove(cls)
    if (!home?.parent?.isConnected) { el.remove(); return }
    if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
    else home.parent.append(el)
  }
  const isIgnoredLabelNode = (node) => {
    const tag = (node.localName || node.tagName || '').toLowerCase()
    return tag === 'svg' || tag === 'img' || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true'
      || node.classList.contains('icon') || node.classList.contains('badge') || node.classList.contains('notify-badge')
  }
  function collectLabelText(node, parts) {
    for (let c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { if (c.nodeValue) parts.push(c.nodeValue) }
      else if (c.nodeType === 1 && !isIgnoredLabelNode(c)) collectLabelText(c, parts)
    }
  }
  function extraLabel(a) {
    if (!(a instanceof Element)) return ''
    let directText = false
    const parts = []
    for (let c = a.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) {
        if (c.nodeValue) { parts.push(c.nodeValue); if (!directText && c.nodeValue.trim()) directText = true }
      } else if (c.nodeType === 1 && !isIgnoredLabelNode(c)) collectLabelText(c, parts)
    }
    const text = parts.join('').replace(/\s+/g, ' ').trim()
    return directText ? text : (a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() || text
  }
  function isPersonalExtra(href, label) {
    if (/^我的/.test(String(label || '').replace(/\s+/g, ''))) return true
    try { return /^\/user\/\d+\/?$/.test(new URL(href, location.href).pathname) } catch { return false }
  }
  const isJunkExtra = (href, label) => {
    const name = String(label || '').replace(/\s+/g, '')
    return !name || /^\d+$/.test(name) || isPersonalExtra(href, label)
  }
  const extraIdentity = (href, label) => {
    try { return JSON.stringify([new URL(href, location.href).href, String(label || '').replace(/\s+/g, ' ').trim()]) } catch { return null }
  }
  function isRetiredTopExtra(node, href, label) {
    const identity = extraIdentity(href, label)
    if (node?.classList?.contains('lsb-ai-console-top') || node?.classList?.contains('lsb-ai-copilot-top')) {
      if (identity) retiredExtraIdentities.add(identity)
      return true
    }
    if (identity && retiredExtraIdentities.has(identity)) return true
    const name = String(label || '').replace(/\s+/g, '').replace(/^\u2728\uFE0F?/, '')
    if (/^AI(?:操作台|副驾|帖子副驾|工作台)$/.test(name)) return true
    try {
      const url = new URL(href, location.href)
      return url.origin === location.origin && (/^\/ai-(?:console|copilot|workbench)\/?$/.test(url.pathname) || /^#\/?ai-(?:console|copilot|workbench)\/?(?:\?.*)?$/.test(url.hash))
    } catch { return false }
  }
  function captureRetiredTopExtras() {
    if (!document.body) return
    const walk = (el) => {
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
      if (tag === 'UL' && el.classList.contains('post-list')) return
      if (tag === 'LI' && el.classList.contains('post-item')) return
      if (tag === 'A' && (el.classList.contains('lsb-ai-console-top') || el.classList.contains('lsb-ai-copilot-top'))) {
        isRetiredTopExtra(el, el.href, extraLabel(el))
      }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(document.body)
  }
  function migrateCachedNodeExtras() {
    const cached = store.get('topExtras') || []
    let changed = false
    const tabs = { mine: '我的节点', followed: '管理的节点', topics: '节点主题', everyone: '热门节点', popular: '热门节点', recommended: '推荐节点', latest: '最新节点' }
    const next = cached.map((item) => {
      if (!item?.href || !item.label) return item
      try {
        const url = new URL(item.href, location.href)
        if (url.origin !== location.origin || url.hash || [...url.searchParams.keys()].some((k) => k !== 'tab' && k !== 'p')) return item
        if (url.searchParams.getAll('tab').length > 1 || url.searchParams.getAll('p').length > 1) return item
        const pageRaw = url.searchParams.get('p')
        if (pageRaw != null && (!/^[1-9]\d*$/.test(pageRaw) || !Number.isSafeInteger(Number(pageRaw)))) return item
        let label = item.label
        if (url.pathname === '/topic_collections') {
          const tab = url.searchParams.get('tab')
          if (tab != null && !Object.hasOwn(tabs, tab)) return item
          url.pathname = '/nodes'
          if (tab === 'everyone') url.searchParams.set('tab', 'popular')
          if (['淘帖', '淘帖中心', '我的淘帖'].includes(label)) label = tabs[tab || 'mine']
        } else {
          const m = url.pathname.match(/^\/topic_collection\/([1-9]\d*)$/)
          if (!m || !Number.isSafeInteger(Number(m[1])) || url.searchParams.has('tab')) return item
          url.pathname = `/node/${Number(m[1])}`
          if (['淘帖', '淘帖中心'].includes(label)) label = '节点'
        }
        const row = { ...item, href: url.pathname + url.search, label }
        migratedExtraRows.set(new URL(row.href, location.href).href, row)
        changed = true
        return row
      } catch { return item }
    })
    if (changed) store.set('topExtras', next)
  }
  function gatherTopAnchors(top) {
    const out = []
    if (!top) return out
    for (const cls of ['forum-enhancements-custom-top-link', 'plugin-top-menu-link']) {
      for (const node of top.getElementsByClassName(cls)) if (node.tagName === 'A') out.push(node)
    }
    return out
  }
  function gatherCanvasSourceLinks(top) {
    const links = gatherTopAnchors(top)
    for (const box of document.getElementsByClassName('feature-links')) { for (const a of box.getElementsByTagName('a')) links.push(a) }
    for (const a of document.getElementsByClassName('mobile-menu-link')) {
      if (a.tagName === 'A' && a.closest('.mobile-menu-section')) links.push(a)
    }
    return links
  }
  function collectCanvasTopLinks(sourceLinks) {
    captureRetiredTopExtras()
    migrateCachedNodeExtras()
    const out = []
    const seen = new Set()
    const add = (node, fallback = {}) => {
      const href = node?.getAttribute?.('href') || fallback.href || fallback.url || ''
      const label = extraLabel(node) || String(fallback.label || fallback.name || '').replace(/\s+/g, ' ').trim()
      if (!href || !label || isRetiredTopExtra(node, href, label) || isJunkExtra(href, label)) return
      let absolute
      try { absolute = new URL(href, location.href).href } catch { return }
      if (seen.has(absolute)) return
      seen.add(absolute)
      out.push({ node: node instanceof HTMLAnchorElement ? node : null, href, label, target: node?.getAttribute?.('target') || (fallback.new_window ? '_blank' : ''), rel: node?.getAttribute?.('rel') || '' })
    }
    const topLinks = gatherTopAnchors(findBodyTop())
    for (const a of topLinks) add(a)
    const configNode = document.getElementsByClassName('forum-enhancements-config')[0]
    if (configNode) {
      try {
        const cfg = JSON.parse(configNode.getAttribute('data-config') || '{}')
        for (const item of Array.isArray(cfg.topCustomLinks) ? cfg.topCustomLinks : []) add(null, item)
      } catch { /* ignore malformed config */ }
    }
    const topSet = new Set(topLinks)
    for (const a of sourceLinks) if (!topSet.has(a)) add(a)
    for (const item of store.get('topExtras') || []) add(null, item)
    return out
  }
  function restoreCanvasTopLinks() {
    for (const [node, home] of canvasStatusLinkHomes) {
      isRetiredTopExtra(node, node.href, extraLabel(node))
      restoreNode(node, home, 'lsb-canvas-status-link')
    }
    canvasStatusLinkHomes.clear()
    lastCanvasLinksSig = ''
    lastCanvasLinksHost = lastCanvasPinnedHost = lastCanvasSourceNodes = null
  }
  function canvasTopLinksStateSig(widthClass) {
    const configAttr = document.getElementsByClassName('forum-enhancements-config')[0]?.getAttribute('data-config') || ''
    let storedSig = ''
    for (const it of store.get('topExtras') || []) storedSig += `${it?.href || ''}\x1f${it?.label || ''}\x1e`
    return `${widthClass}\x1d${location.href}\x1d${configAttr}\x1d${storedSig}`
  }
  function canSkipCanvasTopLinksRender(host, pinnedLinks, sig) {
    if (host !== lastCanvasLinksHost || pinnedLinks !== lastCanvasPinnedHost || !lastCanvasLinksSig || lastCanvasLinksSig !== sig || !lastCanvasSourceNodes) return false
    if (!pinnedLinks.lastElementChild?.hasAttribute('data-canvas-navigation-trigger')) return false
    for (const [node, home] of canvasStatusLinkHomes) {
      if (!home?.parent?.isConnected || (!host.contains(node) && !pinnedLinks.contains(node))) return false
    }
    for (const node of gatherCanvasSourceLinks(findBodyTop())) {
      if (lastCanvasSourceNodes.has(node) || host.contains(node) || pinnedLinks.contains(node)) continue
      const href = node.getAttribute('href') || ''
      const label = extraLabel(node)
      if (href && label && !isRetiredTopExtra(node, href, label) && !isJunkExtra(href, label)) return false
    }
    return true
  }
  function renderCanvasTopLinks() {
    const topStatus = getTopStatus()
    const host = topStatus?.querySelector('[data-canvas-status-links]')
    const pinnedLinks = topStatus?.querySelector('[data-canvas-pinned-links]')
    if (!(host instanceof Element) || !(pinnedLinks instanceof Element)) return
    const widthClass = getWidthClass()
    const sig = canvasTopLinksStateSig(widthClass)
    if (canSkipCanvasTopLinksRender(host, pinnedLinks, sig)) return
    restoreCanvasTopLinks()
    host.replaceChildren()
    pinnedLinks.replaceChildren()
    const freshLinks = gatherCanvasSourceLinks(findBodyTop())
    const items = collectCanvasTopLinks(freshLinks)
    const visibleItems = widthClass === 'narrow' ? items.slice(0, 4) : items
    let identityLink = null
    for (const item of visibleItems) {
      let link = item.node
      if (!(link instanceof HTMLAnchorElement)) {
        link = document.createElement('a')
        link.href = item.href
        link.textContent = item.label
        if (item.target) link.target = item.target
        if (item.rel) link.rel = item.rel
      }
      if (host.contains(link) || pinnedLinks.contains(link)) continue
      if (link.parentNode) canvasStatusLinkHomes.set(link, { parent: link.parentNode, next: link.nextSibling })
      link.classList.add('lsb-canvas-status-link')
      link.setAttribute('data-lsb-canvas-status-link', '')
      let identityPath = ''
      try { identityPath = new URL(item.href, location.href).pathname.replace(/\/+$/, '') } catch { /* noop */ }
      if (!identityLink && (identityPath === '/identity_center' || item.label === '认证中心')) { identityLink = link; pinnedLinks.append(link) }
      else host.append(link)
    }
    const navBtn = document.createElement('button')
    navBtn.type = 'button'
    navBtn.className = 'lsb-canvas-navigation-trigger'
    navBtn.setAttribute('data-canvas-open', 'navigation-sheet')
    navBtn.setAttribute('data-canvas-navigation-trigger', '')
    navBtn.setAttribute('aria-label', '导航')
    navBtn.textContent = '导航'
    pinnedLinks.append(navBtn)
    host.hidden = host.children.length === 0
    lastCanvasLinksSig = canvasTopLinksStateSig(widthClass)
    lastCanvasLinksHost = host
    lastCanvasPinnedHost = pinnedLinks
    lastCanvasSourceNodes = new Set(freshLinks)
  }
  function ejectExtra(node) {
    if (extrasHomes.has(node)) { restoreNode(node, extrasHomes.get(node), 'lsb-shell-extra-link'); extrasHomes.delete(node) }
    else node.remove()
  }
  function adoptTopExtras(host) {
    if (!(host instanceof Element)) return
    captureRetiredTopExtras()
    migrateCachedNodeExtras()
    for (const a of [...host.querySelectorAll('a[href]')]) {
      const label = extraLabel(a)
      if (isRetiredTopExtra(a, a.href, label) || isJunkExtra(a.href, label)) ejectExtra(a)
    }
    const have = new Set([...host.querySelectorAll('a[href]')].map((a) => a.href))
    const seen = new Set()
    for (const a of gatherTopAnchors(findBodyTop())) {
      const label = extraLabel(a)
      if (!label || isRetiredTopExtra(a, a.href, label) || isJunkExtra(a.href, label)) continue
      let abs
      try { abs = new URL(a.href, location.href).href } catch { continue }
      if (seen.has(abs)) continue
      seen.add(abs)
      if (host.contains(a)) continue
      if (have.has(a.href)) { a.remove(); continue }
      extrasHomes.set(a, { parent: a.parentNode, next: a.nextSibling })
      a.classList.add('lsb-shell-extra-link')
      host.append(a)
      have.add(a.href)
    }
    for (const item of store.get('topExtras') || []) {
      if (!item?.href || !item.label || isRetiredTopExtra(null, item.href, item.label) || isJunkExtra(item.href, item.label)) continue
      let abs
      try { abs = new URL(item.href, location.href).href } catch { continue }
      if (have.has(abs)) continue
      const a = document.createElement('a')
      a.setAttribute('href', item.href)
      a.textContent = item.label
      a.className = 'lsb-shell-extra-link'
      a.setAttribute('data-lsb-extra-keep', '1')
      host.append(a)
      have.add(abs)
    }
    const semantic = 'a, button, input, select, textarea, summary, [role], [tabindex], [contenteditable], [aria-label], [aria-labelledby], img[alt]'
    for (const node of [...host.childNodes]) {
      if (node.nodeType === 3 && /^\s*\d+\s*$/.test(node.textContent || '')) { node.remove(); continue }
      if (!(node instanceof Element)) continue
      const label = extraLabel(node)
      if (node.matches('a[href]') && (isRetiredTopExtra(node, node.getAttribute('href'), label) || isJunkExtra(node.getAttribute('href'), label))) { ejectExtra(node); continue }
      if (!node.matches(semantic) && !node.querySelector(semantic) && /^\d+$/.test((node.textContent || '').replace(/\s+/g, ''))) node.remove()
    }
    const links = [...host.querySelectorAll('a[href]')].filter((a) => !isRetiredTopExtra(a, a.getAttribute('href'), extraLabel(a)))
      .map((a) => ({ ...migratedExtraRows.get(a.href), href: a.getAttribute('href'), label: extraLabel(a) }))
      .filter((x) => x.href && x.label && !isJunkExtra(x.href, x.label))
    if (links.length) {
      const cached = store.get('topExtras') || []
      const preservedRows = cached.filter((item) => {
        if (!item?.href || !item.label) return false
        let migrated = false
        try { migrated = migratedExtraRows.has(new URL(item.href, location.href).href) } catch { /* noop */ }
        return (migrated && isPersonalExtra(item.href, item.label)) || (!isJunkExtra(item.href, item.label) && isRetiredTopExtra(null, item.href, item.label))
      })
      const preserved = new Set(preservedRows.map((item) => extraIdentity(item.href, item.label)))
      const next = [...preservedRows, ...links.filter((item) => !preserved.has(extraIdentity(item.href, item.label)))]
      if (JSON.stringify(next) !== JSON.stringify(cached)) store.set('topExtras', next)
    }
  }
  function restoreTopExtras() {
    for (const [a, home] of extrasHomes) {
      isRetiredTopExtra(a, a.href, extraLabel(a))
      restoreNode(a, home, 'lsb-shell-extra-link')
    }
    extrasHomes.clear()
  }
  function findChromeInDoc(className, requiredTag = '') {
    if (!document.body) return null
    let found = null
    const walk = (el) => {
      if (found) return
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
      if (tag === 'UL' && el.classList.contains('post-list')) return
      if (tag === 'LI' && el.classList.contains('post-item')) return
      if ((!requiredTag || tag === requiredTag) && el.classList.contains(className)) { found = el; return }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(document.body)
    return found
  }
  function adoptThemeToggle(host) {
    const modal = document.getElementById('color-scheme-modal')
    if (modal instanceof Element && modal.parentNode !== document.body) {
      if (!colorSchemeModalHome) colorSchemeModalHome = { parent: modal.parentNode, next: modal.nextSibling }
      modal.classList.add('lsb-shell-theme-modal')
      document.body.append(modal)
    }
    if (!(host instanceof Element)) return
    const top = findBodyTop()
    if (!host.getElementsByClassName('color-scheme-top-link').length) {
      const findScheme = (scope) => [...(scope?.getElementsByClassName('color-scheme-top-link') || [])].find((n) => n.tagName === 'A') || null
      const scheme = findScheme(top) || findChromeInDoc('color-scheme-top-link', 'A')
      if (scheme && !host.contains(scheme)) {
        if (!colorSchemeHome) colorSchemeHome = { parent: scheme.parentNode, next: scheme.nextSibling }
        scheme.classList.add('lsb-shell-theme-scheme')
        host.append(scheme)
      }
    }
    if (host.getElementsByClassName('dark-mode-control').length || (host.firstElementChild && host.querySelector('[data-themes-mode-toggle]'))) return
    let toggleNode = null
    if (typeof findMarkerNodes === 'function') {
      for (const n of findMarkerNodes('data-themes-mode-toggle')) { toggleNode = n; break }
    } else {
      toggleNode = document.querySelector('[data-themes-mode-toggle]')
    }
    const widget = top?.getElementsByClassName('dark-mode-control')[0] || findChromeInDoc('dark-mode-control') || toggleNode
    if (!widget || host.contains(widget)) return
    if (!themeToggleHome) themeToggleHome = { parent: widget.parentNode, next: widget.nextSibling }
    widget.classList.add('lsb-shell-theme-toggle')
    host.append(widget)
  }
  function restoreThemeToggle() {
    restoreNode(document.getElementsByClassName('lsb-shell-theme-toggle')[0], themeToggleHome, 'lsb-shell-theme-toggle')
    themeToggleHome = null
    restoreNode(document.getElementsByClassName('lsb-shell-theme-scheme')[0], colorSchemeHome, 'lsb-shell-theme-scheme')
    colorSchemeHome = null
    const modal = document.getElementsByClassName('lsb-shell-theme-modal')[0]
    if (modal instanceof Element && colorSchemeModalHome) restoreNode(modal, colorSchemeModalHome, 'lsb-shell-theme-modal')
    else modal?.classList.remove('lsb-shell-theme-modal')
    colorSchemeModalHome = null
  }
  function watchTopExtras() {
    if (extrasObs) return
    const top = findBodyTop()
    if (!top) return
    extrasObs = new MutationObserver(() => {
      const host = document.getElementById('lsb-shell')?.querySelector('[data-lsb-shell-extras]')
      if (host && isEnabled()) adoptTopExtras(host)
    })
    extrasObs.observe(top, { childList: true, subtree: true })
  }
  function stopExtrasWatch() { extrasObs?.disconnect(); extrasObs = null }
  return { renderCanvasTopLinks, restoreCanvasTopLinks, adoptTopExtras, restoreTopExtras, adoptThemeToggle, restoreThemeToggle, watchTopExtras, stopExtrasWatch }
}
