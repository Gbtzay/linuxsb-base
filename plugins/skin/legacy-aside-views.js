/** Owns legacy sidebar tabs, selection preference and view lifecycles. */
export function createSkinAsideViewsController({ window, document, store, getContext, getViews, isEnabled, onSelect }) {
  const { Element } = document.defaultView
  const asideViews = new Map()
  const ASIDE_ACTIVE_KEY = 'aside-active'
  const storedAsideId = store.get(ASIDE_ACTIVE_KEY, 'site')
  let asidePreferredId = storedAsideId === 'site' || /^[a-z][a-z0-9-]{0,63}$/.test(String(storedAsideId || '')) ? String(storedAsideId || 'site') : 'site'
  let asideActiveId = 'site'
  let asideResizeBound = false
  function asideSetActive(id, aside = document.getElementById('lsb-shell-aside'), persist = false) {
    if (!(aside instanceof Element)) return 'site'
    const registered = getViews(getContext()).find((view) => view.id === id)
    const exists = id === 'site' || asideViews.has(id) || !!registered
    asideActiveId = exists ? id : 'site'
    if (persist && exists) {
      asidePreferredId = asideActiveId
      try { store.set(ASIDE_ACTIVE_KEY, asidePreferredId) } catch { /* ignore */ }
    }
    const tabsHost = aside.firstElementChild?.id === 'lsb-shell-aside-tabs' ? aside.firstElementChild : aside.querySelector('#lsb-shell-aside-tabs')
    const panesHost = tabsHost?.nextElementSibling?.classList?.contains('lsb-shell-aside-panes') ? tabsHost.nextElementSibling : aside.querySelector('.lsb-shell-aside-panes')
    if (tabsHost) {
      for (let tab = tabsHost.firstElementChild; tab; tab = tab.nextElementSibling) {
        const tabId = tab.getAttribute('data-lsb-shell-aside-tab')
        if (tabId === null) continue
        const active = tabId === asideActiveId
        const selected = active ? 'true' : 'false'
        if (tab.getAttribute('aria-selected') !== selected) tab.setAttribute('aria-selected', selected)
        if (tab.tabIndex !== (active ? 0 : -1)) tab.tabIndex = active ? 0 : -1
      }
    }
    if (panesHost) {
      for (let pane = panesHost.firstElementChild; pane; pane = pane.nextElementSibling) {
        const paneId = pane.getAttribute('data-lsb-shell-aside-pane')
        if (paneId === null) continue
        const hidden = paneId !== asideActiveId
        if (pane.hidden !== hidden) pane.hidden = hidden
      }
    }
    onSelect(asideActiveId, asideViews.get(asideActiveId)?.view || (registered?.id === asideActiveId ? registered : undefined))
    return asideActiveId
  }
  function removeAsideView(id) {
    const rec = asideViews.get(id)
    if (!rec) return
    try { rec.dispose?.() } catch (e) { console.error('[LSB skin] 右栏视图清理失败', id, e) }
    rec.tab?.remove(); rec.pane?.remove()
    asideViews.delete(id)
    if (asideActiveId === id) asideActiveId = 'site'
  }
  function syncAsideViews(el = document.getElementById('lsb-shell')) {
    const aside = document.getElementById('lsb-shell-aside') || el?.querySelector?.('#lsb-shell-aside')
    if (!(aside instanceof Element)) return
    const tabs = aside.firstElementChild?.id === 'lsb-shell-aside-tabs' ? aside.firstElementChild : aside.querySelector('#lsb-shell-aside-tabs')
    const panes = tabs?.nextElementSibling?.classList?.contains('lsb-shell-aside-panes') ? tabs.nextElementSibling : aside.querySelector('.lsb-shell-aside-panes')
    const site = panes?.firstElementChild?.getAttribute?.('data-lsb-shell-aside-pane') === 'site' ? panes.firstElementChild : panes?.querySelector('[data-lsb-shell-aside-pane="site"]')
    if (!(tabs instanceof Element) || !(panes instanceof Element) || !(site instanceof Element)) return
    const context = getContext(), wide = context.wide, visible = wide ? getViews(context) : []
    const next = new Map(visible.map((v) => [v.id, v]))
    for (const id of [...asideViews.keys()]) if (!next.get(id) || asideViews.get(id).view !== next.get(id)) removeAsideView(id)
    let siteTab = tabs.firstElementChild?.getAttribute?.('data-lsb-shell-aside-tab') === 'site' ? tabs.firstElementChild : tabs.querySelector('[data-lsb-shell-aside-tab="site"]')
    if (!siteTab) {
      siteTab = document.createElement('button')
      siteTab.type = 'button'; siteTab.setAttribute('role', 'tab'); siteTab.setAttribute('data-lsb-shell-aside-tab', 'site'); siteTab.textContent = '站点'
      siteTab.addEventListener('click', () => asideSetActive('site', aside, true))
      tabs.append(siteTab)
    }
    const orderedTabs = [siteTab], orderedPanes = [site]
    for (const view of visible) {
      let rec = asideViews.get(view.id)
      if (!rec) {
        const tab = document.createElement('button')
        tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.setAttribute('data-lsb-shell-aside-tab', view.id); tab.textContent = view.label
        tab.addEventListener('click', () => asideSetActive(view.id, aside, true))
        const pane = document.createElement('section')
        pane.setAttribute('role', 'tabpanel'); pane.setAttribute('data-lsb-shell-aside-pane', view.id); pane.setAttribute('aria-label', view.label); pane.tabIndex = 0
        panes.append(pane)
        let dispose = null
        if (view.windowId && view.windowId !== 'site') {
          pane.textContent = `${view.label}已在独立窗口打开`
          pane.setAttribute('data-lsb-shell-window-proxy', view.windowId)
        } else {
          try { dispose = view.render(pane, context) }
          catch (e) { pane.textContent = 'AI 视图加载失败'; console.error('[LSB skin] 右栏视图渲染失败', view.id, e) }
        }
        rec = { view, tab, pane, dispose: typeof dispose === 'function' ? dispose : null }
        asideViews.set(view.id, rec)
      }
      orderedTabs.push(rec.tab); orderedPanes.push(rec.pane)
    }
    for (const [container, nodes] of [[tabs, orderedTabs], [panes, orderedPanes]]) {
      let cursor = container.firstChild
      for (const node of nodes) { if (node !== cursor) container.insertBefore(node, cursor); cursor = node.nextSibling }
    }
    const hidden = !wide || visible.length === 0
    if (tabs.hidden !== hidden) tabs.hidden = hidden
    asideSetActive(wide ? asidePreferredId : 'site', aside)
  }
  const onAsideResize = () => { if (isEnabled()) syncAsideViews() }
  return {
    setActive: asideSetActive, sync: syncAsideViews,
    destroy: () => { for (const id of [...asideViews.keys()]) removeAsideView(id); asideActiveId = 'site' },
    bindResize: () => { if (!asideResizeBound) { asideResizeBound = true; window.addEventListener('resize', onAsideResize) } },
    unbindResize: () => { if (asideResizeBound) { window.removeEventListener('resize', onAsideResize); asideResizeBound = false } },
    get activeId() { return asideActiveId }, get preferredId() { return asidePreferredId },
  }
}
