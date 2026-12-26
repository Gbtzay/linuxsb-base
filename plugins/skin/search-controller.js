const SKIN_SEARCH_FORMS = 'form.search-form, form.meilisearch-search-top-form, form[role="search"][aria-label="站内搜索"]'
/** Moves native nodes without cloning their fields or taking over submission. */
export function createSkinSearchController({ document }) {
  const { Element, HTMLElement } = document.defaultView
  let node = null, home = null, panel = null
  function findBodyTop() {
    for (let el = document.body?.firstElementChild; el; el = el.nextElementSibling) { if (el.classList.contains('top')) return el }
    return null
  }
  function findSearchFormIn(root) {
    if (!root) return null
    if (root === document) {
      if (!document.body) return null
      let found = null
      const walk = (el) => {
        if (found) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
        if (tag === 'UL' && el.classList.contains('post-list')) return
        if (tag === 'LI' && el.classList.contains('post-item')) return
        if (tag === 'FORM') {
          const cl = el.classList
          if (cl.contains('search-form') || cl.contains('meilisearch-search-top-form')
            || (el.getAttribute('role') === 'search' && el.getAttribute('aria-label') === '站内搜索')) { found = el; return }
        }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
      return found
    }
    for (const f of root.getElementsByTagName('form')) {
      const cl = f.classList
      if (cl.contains('search-form') || cl.contains('meilisearch-search-top-form')
        || (f.getAttribute('role') === 'search' && f.getAttribute('aria-label') === '站内搜索')) return f
    }
    return null
  }
  function findSearchLinkInDoc() {
    if (!document.body) return null
    let found = null
    const walk = (el) => {
      if (found) return
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
      if (tag === 'UL' && el.classList.contains('post-list')) return
      if (tag === 'LI' && el.classList.contains('post-item')) return
      if (tag === 'A' && el.classList.contains('search-page-link')) { found = el; return }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(document.body)
    return found
  }
  function host() {
    return document.getElementById('lsb-shell')?.querySelector('[data-canvas-search-host]')
      || document.getElementsByClassName('lsb-shell-search-host')[0] || null
  }
  function ownHosted(element, target) {
    if (node !== element) node?.classList.remove('lsb-shell-search')
    node = element; panel = target
    node.classList.add('lsb-shell-search')
  }
  function reconcileReplacement() {
    const replacement = node && !node.isConnected ? panel?.querySelector(SKIN_SEARCH_FORMS) || panel?.querySelector('a.search-page-link') : null
    if (replacement) ownHosted(replacement, panel)
  }
  function adopt(targetHost) {
    if (!(targetHost instanceof Element)) return
    const canvas = targetHost.matches('[data-canvas-search-host]')
    const target = canvas ? targetHost.querySelector('[data-canvas-search-panel]') : targetHost
    if (!(target instanceof Element)) return
    reconcileReplacement()
    const mount = (el, move = false) => { ownHosted(el, target); if (move) target.append(el); if (canvas) targetHost.hidden = false }
    if (node?.matches(SKIN_SEARCH_FORMS) && panel?.contains(node)) return mount(node, panel !== target)
    const hostedForm = target.firstElementChild ? target.querySelector(SKIN_SEARCH_FORMS) : null
    if (hostedForm) return mount(hostedForm)
    const top = findBodyTop()
    const nativeForm = findSearchFormIn(top) || findSearchFormIn(document)
    if (nativeForm && !target.contains(nativeForm)) {
      const fallback = target.firstElementChild ? target.querySelector('a.search-page-link') : null
      if (fallback) { fallback.classList.remove('lsb-shell-search'); fallback.remove() }
      if (nativeForm !== node) home = { parent: nativeForm.parentNode, next: nativeForm.nextSibling }
      return mount(nativeForm, true)
    }
    const hostedLink = target.firstElementChild ? target.querySelector('a.search-page-link') : null
    if (hostedLink) return mount(hostedLink)
    const link = node?.matches('a.search-page-link') && panel?.contains(node) ? node
      : top?.getElementsByClassName('search-page-link')[0] || findSearchLinkInDoc()
    if (!(link instanceof Element) || targetHost.contains(link)) { if (canvas) targetHost.hidden = true; return }
    if (link !== node) home = { parent: link.parentNode, next: link.nextSibling }
    mount(link, true)
  }
  function restore() {
    reconcileReplacement()
    if (node) {
      node.classList.remove('lsb-shell-search')
      if (!home?.parent?.isConnected) node.remove()
      else if (home.next?.parentNode === home.parent) home.parent.insertBefore(node, home.next)
      else home.parent.append(node)
    }
    node = home = panel = null
  }
  function setOpen(targetHost, open, restoreFocus = false) {
    if (!(targetHost instanceof Element)) return false
    const trigger = targetHost.querySelector('[data-canvas-search-trigger]')
    const target = targetHost.querySelector('[data-canvas-search-panel]')
    if (!(trigger instanceof HTMLElement) || !(target instanceof HTMLElement)) return false
    const next = !!open && !!target.querySelector('form, .search-page-link')
    targetHost.dataset.searchOpen = String(next)
    target.hidden = !next
    trigger.setAttribute('aria-expanded', String(next))
    trigger.setAttribute('aria-label', next ? '关闭站点搜索' : '打开站点搜索')
    if (next) target.querySelector('input[type="search"], input[name="q"]')?.focus?.()
    else if (restoreFocus) trigger.focus?.()
    return next
  }
  return { host, adopt, restore, setOpen }
}
