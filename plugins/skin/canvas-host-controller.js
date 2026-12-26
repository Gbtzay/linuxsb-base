// Owns the canvas host, panel presentation and delegated interactions.
export function createSkinCanvasHostController({ window, document, configController, pluginCatalog, siteCardsController, hooks }) {
  const { Element, HTMLElement, MutationObserver, history, queueMicrotask } = window
  const h = hooks
  const PAGE_NAMES = ['home', 'forum', 'topic', 'user', 'settings', 'page']
  const STATE_LABELS = { disabled: '已停用', skipped: '当前页面未启用', error: '异常', registered: '等待启用' }
  let canvasShell = null
  let canvasSurfaceHost = null
  const canvasSurfaceCache = new Map()
  let canvasChromeRefs = null
  let canvasActiveSheet = ''
  let canvasFocusReturn = null
  let canvasSearchOutsideHandler = null
  let canvasZIndex = 0
  let canvasSiteStatusLocked = false
  let canvasSidebarObserver = null
  let observedSidebars = []
  let lastCanvasPageType = ''
  const elOf = (tag, cls, text) => {
    const el = document.createElement(tag)
    if (cls) el.className = cls
    if (text != null) el.textContent = text
    return el
  }
  function renderPluginFeatureEntries() {
    const host = canvasSurface('plugin-features-sheet')?.querySelector('[data-plugin-feature-list]')
    if (!(host instanceof Element)) return
    host.replaceChildren()
    const entries = pluginCatalog.features()
    if (!entries.length) { host.append(elOf('p', 'lsb-empty', '目前没有可用的插件功能。')); return }
    for (const entry of entries) {
      const row = elOf('div', 'lsb-plugin-entry')
      row.setAttribute('data-plugin-feature-entry', entry.plugin)
      const action = elOf('button', 'lsb-plugin-entry-main', entry.label)
      action.type = 'button'
      action.setAttribute('data-plugin-feature-action', entry.plugin)
      row.append(action)
      if (entry.hasSettings) {
        const settings = elOf('button', 'lsb-plugin-entry-settings', '⚙')
        settings.type = 'button'
        settings.setAttribute('data-plugin-settings-open', entry.plugin)
        settings.setAttribute('aria-label', `打开${entry.label}设置`)
        settings.title = `${entry.label}设置`
        row.append(settings)
      }
      host.append(row)
    }
  }
  function renderPluginSettingsEntries() {
    const host = canvasSurface('plugin-settings-sheet')?.querySelector('[data-plugin-settings-list]')
    if (!(host instanceof Element)) return
    host.replaceChildren()
    const entries = pluginCatalog.settings()
    if (!entries.length) { host.append(elOf('p', 'lsb-empty', '没有声明配置项的插件。')); return }
    for (const entry of entries) {
      const button = elOf('button', 'lsb-plugin-settings-entry')
      button.type = 'button'
      button.setAttribute('data-plugin-settings-entry', entry.id)
      button.append(elOf('span', '', entry.name || entry.id))
      const state = STATE_LABELS[entry.state] || ''
      if (state) button.append(elOf('small', '', state))
      host.append(button)
    }
  }
  function canvasRestoreSiteSidebar(options) {
    siteCardsController.restore(options)
    canvasSiteStatusLocked = false
  }
  const canvasSiteStatusBody = () =>
    canvasChromeRefs?.siteStatusBody || canvasSurface('site-status')?.querySelector('[data-canvas-site-status-body]') || null
  function canvasSiteStatusSetExpanded(host, expanded, locked = canvasSiteStatusLocked) {
    if (!(host instanceof Element)) return
    const next = !!expanded
    canvasSiteStatusLocked = !!locked
    host.dataset.expanded = String(next)
    host.dataset.locked = String(canvasSiteStatusLocked)
    const label = host.querySelector('[data-canvas-site-status-label]')
    if (label instanceof HTMLElement) label.setAttribute('aria-expanded', String(next))
    const button = host.querySelector('[data-canvas-site-status-expand]')
    if (button instanceof HTMLElement) {
      const tip = next ? '收起站点信息' : '展开站点信息'
      button.setAttribute('aria-expanded', String(next))
      button.setAttribute('title', tip)
      button.setAttribute('aria-label', tip)
    }
  }
  function resolveSiteTarget(surface) {
    const statusSurface = canvasSurface('site-status')
    const statusHost = statusSurface?.querySelector('[data-canvas-site-status-host]')
    const useStatusHost = configController.widthClass === 'wide' && statusHost instanceof Element
    const host = useStatusHost ? canvasSiteStatusBody() : surface?.querySelector?.('[data-canvas-site-sidebar]')
    return { statusSurface, statusHost, useStatusHost, host }
  }
  function canvasSyncPersistentSiteCards(surface = canvasSurface('site-card')) {
    const { host } = resolveSiteTarget(surface)
    if (host instanceof Element) siteCardsController.sync(host, { persistentOnly: true })
  }
  function canvasSyncSiteSidebar(surface = canvasSurface('site-card')) {
    const { statusSurface, statusHost, useStatusHost, host } = resolveSiteTarget(surface)
    if (!(host instanceof Element)) return
    if (statusSurface instanceof HTMLElement) statusSurface.hidden = !useStatusHost
    if (statusHost instanceof HTMLElement) {
      statusHost.hidden = !useStatusHost
      if (!useStatusHost) canvasSiteStatusSetExpanded(statusHost, false, false)
    }
    siteCardsController.sync(host)
  }
  function canvasOpenSiteStatus(trigger = null) {
    const host = canvasSurface('site-status')?.querySelector('[data-canvas-site-status-host]')
    if (!(host instanceof Element)) return null
    if (canvasActiveSheet && canvasActiveSheet !== 'site-card') canvasCloseSurface(canvasActiveSheet, false)
    canvasFocusReturn = trigger instanceof Element ? trigger : (document.activeElement instanceof Element ? document.activeElement : null)
    canvasSyncSiteSidebar()
    host.hidden = false
    canvasSiteStatusSetExpanded(host, true, true)
    canvasActiveSheet = 'site-card'
    canvasSetBackdrop(false)
    host.style.zIndex = String(8010 + ++canvasZIndex)
    return host
  }
  function canvasWatchSidebar() {
    const sides = h.nativeSidebars()
    if (canvasSidebarObserver && sides.length === observedSidebars.length && sides.every((s, i) => s === observedSidebars[i])) return
    canvasStopSidebarWatch()
    if (!sides.length || typeof MutationObserver !== 'function') return
    canvasSidebarObserver = new MutationObserver(() => {
      if (!configController.config.shell) return
      h.canvasMountProfile(h.findRouteOutlet())
      const site = canvasSurface('site-card')
      canvasSyncPersistentSiteCards(site)
      if (canvasActiveSheet === 'site-card' || site?.dataset.surfaceMode === 'rail') canvasSyncSiteSidebar(site)
    })
    observedSidebars = sides
    for (const side of sides) canvasSidebarObserver.observe(side, { childList: true, subtree: true })
  }
  function canvasStopSidebarWatch() {
    canvasSidebarObserver?.disconnect?.()
    canvasSidebarObserver = null
    observedSidebars = []
  }
  function canvasApplyPageClass(knownOutlet = null) {
    const root = document.documentElement
    const pageType = h.canvasPageType()
    if (lastCanvasPageType !== pageType || !root.classList.contains(`lsb-canvas-page-${pageType}`)) {
      for (const name of PAGE_NAMES) if (name !== pageType) root.classList.remove(`lsb-canvas-page-${name}`)
      root.classList.add(`lsb-canvas-page-${pageType}`)
      lastCanvasPageType = pageType
    }
    const outlet = knownOutlet || h.findRouteOutlet()
    if (outlet && !outlet.classList.contains('lsb-canvas-content-root')) outlet.classList.add('lsb-canvas-content-root')
    configController.refreshContext()
    if (h.isCanvasScrollBound()) h.canvasSyncScrollTarget()
  }
  function canvasSurface(id) {
    const wanted = String(id || '')
    if (!wanted || !canvasSurfaceHost) return null
    if (canvasSurfaceCache.has(wanted)) {
      const cached = canvasSurfaceCache.get(wanted)
      if (!cached || cached.parentNode === canvasSurfaceHost) return cached
    }
    const found = canvasSurfaceHost.querySelector?.(`[data-surface="${wanted.replace(/"/g, '')}"]`) || null
    canvasSurfaceCache.set(wanted, found)
    return found
  }
  function canvasSetBackdrop(visible) {
    const backdrop = canvasChromeRefs?.backdrop || canvasSurfaceHost?.querySelector?.('[data-canvas-backdrop]')
    if (!(backdrop instanceof HTMLElement)) return
    if (backdrop.hidden !== !visible) backdrop.hidden = !visible
    const hiddenStr = String(!visible)
    if (backdrop.getAttribute('aria-hidden') !== hiddenStr) backdrop.setAttribute('aria-hidden', hiddenStr)
  }
  function canvasCloseSurface(id = canvasActiveSheet, restore = true) {
    if (id === 'site-card' && configController.widthClass === 'wide') {
      canvasSiteStatusSetExpanded(canvasSurface('site-status')?.querySelector('[data-canvas-site-status-host]'), false, false)
    } else {
      const surface = canvasSurface(id)
      if (surface) {
        surface.setAttribute('data-canvas-surface-state', 'closing')
        surface.hidden = true
        surface.setAttribute('aria-hidden', 'true')
        surface.setAttribute('data-canvas-surface-state', 'closed')
      }
      if (id === 'site-card') canvasRestoreSiteSidebar({ restorePersistent: true })
    }
    if (canvasActiveSheet === id) canvasActiveSheet = ''
    if (!canvasActiveSheet) canvasSetBackdrop(false)
    const trigger = canvasFocusReturn
    canvasFocusReturn = null
    if (restore && trigger?.isConnected) trigger.focus?.()
  }
  const closePluginMenuSurfaces = () => {
    for (const id of ['plugin-features-sheet', 'plugin-settings-sheet', 'tool-sheet']) canvasCloseSurface(id, false)
  }
  const openPluginFeature = (id) => { closePluginMenuSurfaces(); void pluginCatalog.openFeature(id) }
  const openPluginSettings = (id) => { closePluginMenuSurfaces(); pluginCatalog.openSettings(id) }
  function canvasOpenSurface(id, trigger = null) {
    const wanted = String(id || '')
    if (wanted === 'site-card' && configController.widthClass === 'wide') return canvasOpenSiteStatus(trigger)
    const surface = canvasSurface(wanted)
    if (!(surface instanceof Element)) return null
    if (wanted === 'plugin-features-sheet') renderPluginFeatureEntries()
    if (wanted === 'plugin-settings-sheet') renderPluginSettingsEntries()
    if (wanted !== 'context-pill') h.canvasCloseContextPill()
    if (canvasActiveSheet && canvasActiveSheet !== wanted) canvasCloseSurface(canvasActiveSheet, false)
    canvasFocusReturn = trigger instanceof Element ? trigger : (document.activeElement instanceof Element ? document.activeElement : null)
    surface.hidden = false
    surface.setAttribute('aria-hidden', 'false')
    surface.setAttribute('data-canvas-surface-state', 'opening')
    canvasActiveSheet = wanted
    if (wanted !== 'context-pill') canvasSetBackdrop(!(wanted === 'site-card' && surface.dataset.surfaceMode === 'rail'))
    if (wanted === 'site-card') canvasSyncSiteSidebar(surface)
    surface.style.zIndex = String(8010 + ++canvasZIndex)
    surface.querySelector('button:not([disabled]),a[href],input,textarea,select,[tabindex]:not([tabindex="-1"])')?.focus?.()
    const raf = window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0))
    const openSerial = String(++canvasZIndex)
    surface.dataset.canvasOpenSerial = openSerial
    raf(() => raf(() => {
      if (!surface.hidden && surface.getAttribute('aria-hidden') === 'false' && surface.dataset.canvasOpenSerial === openSerial) {
        surface.setAttribute('data-canvas-surface-state', 'open')
      }
    }))
    return surface
  }
  function canvasRenderNavigation(surface) {
    if (!(surface instanceof Element)) return
    const list = canvasChromeRefs?.navigationList || surface.querySelector('[data-canvas-navigation-list]')
    if (!(list instanceof Element)) return
    if (list.dataset.navClickBound !== '1') {
      list.dataset.navClickBound = '1'
      list.addEventListener('click', (event) => {
        if (event.target?.closest?.('[data-canvas-navigation-link]')) canvasCloseSurface('navigation-sheet', false)
      })
    }
    const entries = h.navigationEntries()
    let sig = ''
    for (let i = 0; i < entries.length; i++) sig += `${entries[i].href}\x1f${entries[i].label}\x1f${entries[i].group || ''}\x1e`
    if (list.dataset.navSig === sig) {
      let selected = false
      for (let link = list.firstElementChild; link; link = link.nextElementSibling) {
        const active = !selected && !!h.isActiveHref?.(link.getAttribute('href'))
        if (active) selected = true
        if (link.classList.contains('is-active') !== active) link.classList.toggle('is-active', active)
        if (active) { if (link.getAttribute('aria-current') !== 'page') link.setAttribute('aria-current', 'page') }
        else if (link.hasAttribute('aria-current')) link.removeAttribute('aria-current')
      }
      return
    }
    list.dataset.navSig = sig
    const frag = document.createDocumentFragment()
    let selected = false
    for (const item of entries) {
      const link = document.createElement('a')
      link.href = item.href
      link.textContent = item.label
      link.title = item.group || ''
      link.setAttribute('data-canvas-navigation-link', '')
      if (!selected && h.isActiveHref?.(item.href)) {
        link.classList.add('is-active')
        link.setAttribute('aria-current', 'page')
        selected = true
      }
      frag.appendChild(link)
    }
    list.replaceChildren(frag)
  }
  function canvasSyncText() {
    const title = canvasChromeRefs?.statusTitle || canvasSurface('top-status')?.querySelector('[data-canvas-status-title]')
    const currentPage = h.canvasPageType()
    const next = String((currentPage === 'topic' ? 'LINUX SB' : h.locationText()) ?? '')
    if (title instanceof HTMLElement && title.textContent !== next) {
      const prevTimer = Number(title.dataset.routeTransitionTimer || 0)
      if (prevTimer) { window.clearTimeout(prevTimer); delete title.dataset.routeTransitionTimer }
      title.removeAttribute('data-route-transition')
      title.textContent = next
      const raf = window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0))
      raf(() => {
        if (!title.isConnected || title.textContent !== next) return
        title.setAttribute('data-route-transition', 'in')
        const clear = () => {
          const id = Number(title.dataset.routeTransitionTimer || 0)
          if (id) { window.clearTimeout(id); delete title.dataset.routeTransitionTimer }
          if (title.isConnected && title.textContent === next) title.removeAttribute('data-route-transition')
        }
        title.addEventListener('animationend', clear, { once: true })
        title.dataset.routeTransitionTimer = String(window.setTimeout(clear, 260))
      })
    }
    canvasRenderNavigation(canvasSurface('navigation-sheet'))
    h.renderCanvasTopLinks()
    if (canvasSurfaceHost && canvasSurfaceHost.getAttribute('data-canvas-page') !== currentPage) {
      canvasSurfaceHost.setAttribute('data-canvas-page', currentPage)
    }
  }
  function canvasUnbindEvents() {
    if (!canvasSearchOutsideHandler) return
    document.removeEventListener('click', canvasSearchOutsideHandler, true)
    canvasSearchOutsideHandler = null
  }
  function canvasBindEvents() {
    if (!(canvasSurfaceHost instanceof Element) || canvasSurfaceHost.dataset.canvasEventsBound === '1') return
    canvasSurfaceHost.dataset.canvasEventsBound = '1'
    canvasSurfaceHost.addEventListener('click', (event) => {
      const hit = (sel) => event.target.closest?.(sel)
      let el
      if ((el = hit('[data-canvas-search-trigger]'))) {
        event.preventDefault()
        const host = el.closest('[data-canvas-search-host]')
        h.canvasSearchSetOpen(host, host?.dataset.searchOpen !== 'true')
      } else if (hit('[data-canvas-backdrop]')) { event.preventDefault(); canvasCloseSurface() }
      else if (hit('[data-canvas-back]')) { event.preventDefault(); if (history.length > 1) history.back() }
      else if ((el = hit('[data-canvas-close]'))) { event.preventDefault(); canvasCloseSurface(el.closest('[data-surface]')?.getAttribute('data-surface') || canvasActiveSheet) }
      else if ((el = hit('[data-context-action]'))) { event.preventDefault(); h.canvasNativeAction(el.getAttribute('data-context-action') || ''); h.canvasCloseContextPill(true) }
      else if ((el = hit('[data-canvas-site-status-host]')) && !hit('[data-canvas-site-status-body]')) {
        event.preventDefault()
        const next = el.dataset.locked !== 'true'
        canvasSiteStatusSetExpanded(el, next, next)
        canvasActiveSheet = next ? 'site-card' : ''
      } else if ((el = hit('[data-plugin-settings-open], [data-plugin-settings-entry]'))) {
        event.preventDefault()
        openPluginSettings(el.getAttribute('data-plugin-settings-open') || el.getAttribute('data-plugin-settings-entry') || '')
      } else if ((el = hit('[data-plugin-feature-action]'))) { event.preventDefault(); openPluginFeature(el.getAttribute('data-plugin-feature-action') || '') }
      else if ((el = hit('[data-plugin-settings-directory]'))) { event.preventDefault(); canvasOpenSurface('plugin-settings-sheet', el) }
      else if ((el = hit('[data-plugin-settings-back]'))) { event.preventDefault(); canvasOpenSurface('plugin-features-sheet', el) }
      else if ((el = hit('[data-canvas-open]'))) { event.preventDefault(); canvasOpenSurface(el.getAttribute('data-canvas-open'), el) }
      else if ((el = hit('[data-tool-action]'))) { event.preventDefault(); canvasCloseSurface('tool-sheet', false); canvasOpenSurface(el.getAttribute('data-tool-action'), el) }
    })
    canvasSearchOutsideHandler = (event) => {
      const host = canvasSurfaceHost?.querySelector('[data-canvas-search-host]')
      if (host?.dataset.searchOpen === 'true' && !host.contains(event.target)) h.canvasSearchSetOpen(host, false)
    }
    document.addEventListener('click', canvasSearchOutsideHandler, true)
    canvasSurfaceHost.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const searchHost = canvasSurfaceHost.querySelector('[data-canvas-search-host]')
        if (searchHost?.dataset.searchOpen === 'true') { event.preventDefault(); event.stopPropagation(); h.canvasSearchSetOpen(searchHost, false, true); return }
        if (h.isSurfaceDragging()) { event.preventDefault(); h.canvasEndDrag(false); return }
        if (canvasActiveSheet) { event.preventDefault(); canvasCloseSurface(canvasActiveSheet) }
      }
      const surface = event.target.closest?.('[data-surface]')
      if (surface) h.canvasKeyboardMove(event, surface)
    })
    canvasSurfaceHost.addEventListener('pointerdown', (event) => {
      const surface = event.target.closest?.('[data-surface]')
      if (!surface) return
      if (event.target.closest?.('[data-canvas-resize-handle]')) h.canvasBeginResize(event, surface)
      else if (event.target.closest?.('[data-canvas-sheet-head]')) h.canvasBeginDrag(event, surface)
    })
  }
  function ensureCanvasShell() {
    let el = document.getElementById('lsb-shell')
    if (el && el.getAttribute('data-lsb-canvas-shell') !== 'true') { el.remove(); el = null }
    if (!el) {
      const head = (id, title) => `<div data-canvas-sheet-head><span data-canvas-sheet-grabber aria-hidden="true"></span><h2 id="${id}">${title}</h2><button type="button" data-canvas-close aria-label="关闭">×</button></div>`
      el = document.createElement('div')
      el.id = 'lsb-shell'
      el.setAttribute('data-lsb-canvas-shell', 'true')
      el.innerHTML =
        `<div id="lsb-shell-surfaces" data-lsb-canvas-surfaces>` +
        `<div data-canvas-backdrop hidden aria-hidden="true"></div>` +
        `<div data-canvas-profile-host hidden aria-label="当前用户资料"><button type="button" data-canvas-profile-expand aria-expanded="false" aria-label="展开个人资料卡" title="展开个人资料卡">⌄</button></div>` +
        `<section data-surface="top-status" role="status" aria-live="polite"><button type="button" data-canvas-action data-canvas-back aria-label="返回">‹</button><a class="lsb-shell-brand" data-canvas-home href="/" aria-label="回到首页">⌂</a><strong data-canvas-status-title>LINUX SB</strong><nav data-canvas-status-links aria-label="站点快捷入口"></nav><nav data-canvas-pinned-links aria-label="认证与导航"></nav><div data-canvas-search-host hidden aria-label="站点搜索"><button type="button" data-canvas-search-trigger aria-label="打开站点搜索" aria-expanded="false" aria-controls="lsb-canvas-search-panel"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.6"></circle><path d="m16 16 4.5 4.5"></path></svg></button><div id="lsb-canvas-search-panel" data-canvas-search-panel role="dialog" aria-label="站点搜索" hidden></div></div><button type="button" data-canvas-open="tool-sheet" data-canvas-action aria-label="打开工具">⋯</button></section>` +
        `<section data-surface="site-status" aria-label="站点信息栏" hidden><div data-canvas-site-status-host aria-label="站点信息" data-expanded="false" data-locked="false"><button type="button" data-canvas-site-status-label aria-expanded="false">站点信息</button><div data-canvas-site-status-body data-canvas-site-sidebar aria-label="原站右侧栏"><p data-canvas-site-empty-state hidden>当前页面没有原生站点信息栏内容</p></div><button type="button" data-canvas-site-status-expand aria-expanded="false" aria-label="展开站点信息" title="展开站点信息">⌄</button></div></section>` +
        `<section data-surface="tool-capsule" aria-label="工具入口"><button type="button" data-canvas-open="tool-sheet" aria-label="更多工具">⋯</button></section>` +
        `<section data-surface="tool-sheet" role="dialog" aria-modal="false" aria-hidden="true" aria-labelledby="lsb-canvas-tool-title" hidden>${head('lsb-canvas-tool-title', '工具')}<div data-tool-grid><button type="button" data-tool-action="site-card">站点信息</button><button type="button" data-tool-action="appearance-sheet">外观</button><button type="button" data-tool-action="plugin-features-sheet">插件功能</button></div></section>` +
        `<section data-surface="plugin-features-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-plugin-features-title" hidden>${head('lsb-canvas-plugin-features-title', '插件功能')}<section aria-labelledby="lsb-canvas-plugin-feature-list-title"><h3 id="lsb-canvas-plugin-feature-list-title">功能入口</h3><div data-plugin-feature-list></div></section><section aria-labelledby="lsb-canvas-plugin-settings-title"><h3 id="lsb-canvas-plugin-settings-title">插件设置</h3><p class="lsb-row-desc">浏览所有已声明设置项的插件。</p><button type="button" data-plugin-settings-directory>全部插件设置</button></section></section>` +
        `<section data-surface="plugin-settings-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-plugin-settings-sheet-title" hidden>${head('lsb-canvas-plugin-settings-sheet-title', '全部插件设置')}<button type="button" data-plugin-settings-back>返回插件功能</button><div data-plugin-settings-list></div></section>` +
        `<section data-surface="navigation-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-navigation-title" hidden>${head('lsb-canvas-navigation-title', '导航')}<nav data-canvas-navigation-list aria-label="站点板块"></nav></section>` +
        `<section data-surface="site-card" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-site-title" hidden>${head('lsb-canvas-site-title', '站点信息')}<div data-canvas-site-sidebar aria-label="原站右侧栏"><p data-canvas-site-empty-state hidden>当前页面没有原生站点信息栏内容</p></div><span data-canvas-resize-handle role="separator" aria-label="调整站点卡片大小"></span></section>` +
        `<section data-surface="context-pill" role="toolbar" aria-label="选中文本操作" aria-hidden="true" hidden><button type="button" data-context-action="reply">回复</button><button type="button" data-context-action="quote">引用</button><button type="button" data-context-action="favorite">收藏</button><button type="button" data-context-action="copy">复制</button></section>` +
        `<section data-surface="appearance-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-appearance-title" hidden>${head('lsb-canvas-appearance-title', '外观')}` +
        `<div data-canvas-presets role="group" aria-label="外观预设"><button type="button" data-canvas-preset="native-site">D 原生站点</button><button type="button" data-canvas-preset="balanced-glass">A 平衡玻璃</button><button type="button" data-canvas-preset="immersive-video">B 沉浸视频</button><button type="button" data-canvas-preset="static-readable">C 静态可读</button></div>` +
        `<div data-canvas-background-modes role="group" aria-label="背景模式"><strong>背景</strong><button type="button" data-canvas-background="original" aria-pressed="false">原始背景</button><button type="button" data-canvas-background="image" aria-pressed="false">静态图片</button><button type="button" data-canvas-background="video" aria-pressed="false">视频背景</button></div>` +
        `<div data-canvas-appearance-controls><label>透明度 <input type="range" min="0.35" max="1" step="0.01" data-canvas-appearance="opacity"></label><label>模糊 <input type="range" min="0" max="32" step="1" data-canvas-appearance="blur"></label><label>字号 <input type="range" min="12" max="32" step="1" data-canvas-appearance="fontSize"></label><label>圆角 <input type="range" min="8" max="32" step="1" data-canvas-appearance="radius"></label><label>系统字体 <select data-canvas-appearance="fontFamily"><option value="">站点默认</option><option value="system-ui">System UI</option><option value="'PingFang SC'">苹方</option><option value="'Microsoft YaHei'">微软雅黑</option><option value="'Segoe UI'">Segoe UI</option></select></label><label>视频 URL（HTTPS） <input type="url" data-canvas-appearance="backgroundVideoUrl"></label><label>图片 URL（HTTPS） <input type="url" data-canvas-appearance="backgroundImageUrl"></label><label>字体 URL（HTTPS） <input type="url" data-canvas-appearance="fontUrl"></label><label>本地视频（≤50MB） <input type="file" accept="video/*" data-canvas-media-file="video"></label><label>本地图片（≤20MB） <input type="file" accept="image/*" data-canvas-media-file="image"></label><label>本地字体（≤10MB） <input type="file" accept=".woff2,.woff,.ttf,.otf,font/*" data-canvas-media-file="font"></label></div>` +
        `<div data-canvas-appearance-actions><button type="button" data-canvas-save-appearance>保存外观</button><button type="button" data-canvas-reset-appearance>恢复默认外观</button><button type="button" data-canvas-reset-layout>恢复默认布局</button></div><p data-canvas-appearance-status aria-live="polite"></p></section></div>`
      document.body.append(el)
    }
    const hostChanged = canvasShell !== el || !canvasSurfaceHost?.isConnected
    canvasShell = el
    if (hostChanged) {
      canvasSurfaceHost = el.querySelector('#lsb-shell-surfaces')
      canvasSurfaceCache.clear()
      if (canvasSurfaceHost) {
        for (let child = canvasSurfaceHost.firstElementChild; child; child = child.nextElementSibling) {
          const sid = child.getAttribute('data-surface')
          if (sid) canvasSurfaceCache.set(sid, child)
        }
        const q = (s) => canvasSurfaceHost.querySelector(s)
        canvasChromeRefs = {
          backdrop: q('[data-canvas-backdrop]'), profileHost: q('[data-canvas-profile-host]'),
          searchHost: q('[data-canvas-search-host]'), themeHost: q('[data-lsb-shell-theme]'),
          siteStatusHost: q('[data-canvas-site-status-host]'), siteStatusBody: q('[data-canvas-site-status-body]'),
          statusTitle: q('[data-canvas-status-title]'), navigationList: q('[data-canvas-navigation-list]'),
        }
      } else canvasChromeRefs = null
    }
    const statusHost = canvasChromeRefs?.siteStatusHost || canvasSurfaceHost?.querySelector('[data-canvas-site-status-host]')
    if (statusHost instanceof Element && statusHost.dataset.canvasSiteStatusBound !== '1') {
      statusHost.dataset.canvasSiteStatusBound = '1'
      canvasSiteStatusSetExpanded(statusHost, false, false)
    }
    canvasBindEvents()
    h.canvasBindSelection()
    return el
  }
  function mountCanvas({ nativeMarked = false } = {}) {
    const outlet = h.findRouteOutlet()
    if (!(outlet instanceof Element)) return null
    canvasApplyPageClass(outlet)
    if (!nativeMarked) h.markNative(true)
    const el = ensureCanvasShell()
    if (!(el instanceof Element) || !(canvasSurfaceHost instanceof Element)) return null
    h.adoptSearch(canvasChromeRefs?.searchHost || el.querySelector('[data-canvas-search-host]'))
    h.adoptThemeToggle(canvasChromeRefs ? canvasChromeRefs.themeHost : el.querySelector('[data-lsb-shell-theme]'))
    h.canvasMountProfile(outlet)
    canvasWatchSidebar()
    canvasSyncText()
    h.canvasSyncAppearance()
    h.canvasApplySurfaceModes()
    if (configController.widthClass !== 'wide') {
      if (canvasActiveSheet === 'site-card') canvasSyncSiteSidebar()
      else canvasSyncPersistentSiteCards()
    }
    h.canvasBindWindow()
    h.canvasScheduleScroll()
    h.bindAppearance()
    document.documentElement.classList.remove('lsb-canvas-boot')
    document.getElementById('lsb-shell-boot-frame')?.remove()
    return el
  }
  function unmountCanvas() {
    h.canvasEndDrag(false)
    h.canvasUnbindWindow()
    h.canvasUnbindSelection()
    canvasUnbindEvents()
    canvasStopSidebarWatch()
    canvasCloseSurface(canvasActiveSheet, false)
    canvasRestoreSiteSidebar({ releasePersistent: true })
    h.canvasRestoreProfile()
    h.restoreCanvasTopLinks()
    canvasSurfaceHost = null
    canvasSurfaceCache.clear()
    canvasChromeRefs = null
    lastCanvasPageType = ''
    h.restoreSearch()
    canvasShell?.remove()
    canvasShell = null
    canvasActiveSheet = ''
    canvasFocusReturn = null
    document.getElementsByClassName('lsb-canvas-content-root')[0]?.classList.remove('lsb-canvas-content-root')
    document.documentElement.classList.remove('canvas-mode', ...PAGE_NAMES.map((n) => `lsb-canvas-page-${n}`))
  }
  return {
    mount: mountCanvas, unmount: unmountCanvas, surface: canvasSurface, applyPageClass: canvasApplyPageClass,
    syncText: canvasSyncText, closeSurface: canvasCloseSurface, openPluginFeature,
    restoreSiteSidebar: canvasRestoreSiteSidebar, syncSiteSidebar: canvasSyncSiteSidebar,
    syncPersistentSiteCards: canvasSyncPersistentSiteCards, setSiteStatusExpanded: canvasSiteStatusSetExpanded,
    stopSidebarWatch: canvasStopSidebarWatch, watchSidebar: canvasWatchSidebar,
    nextZIndex: () => ++canvasZIndex,
    restoreFocus: () => { if (canvasFocusReturn?.isConnected) canvasFocusReturn.focus?.() },
    get shell() { return canvasShell },
    get surfaceHost() { return canvasSurfaceHost },
    get activeSheet() { return canvasActiveSheet },
    get selfProfileHost() { return canvasChromeRefs?.profileHost || canvasSurfaceHost?.querySelector('[data-canvas-profile-host]') || null },
  }
}
