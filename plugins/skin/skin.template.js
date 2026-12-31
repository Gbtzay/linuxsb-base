// ==UserScript==
// @name         LSB·界面精修
// @namespace    https://linux.sb/
// @version      2.0.86
// @description  旧三段式与 iOS 27 单画布双模式界面：连续正文、工具浮层、外观与布局自定义。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-start
// @noframes
// ==/UserScript==
(function () {
  'use strict'
  const manifest = {
    id: 'skin',
    name: '界面精修',
    version: '2.0.86',
    description: '旧三段式与 iOS 27 单画布双模式，保留正文排版与站内安全链',
    author: 'you',
    requires: { base: '^0.2.3' },
    permissions: ['ui', 'storage', 'events', 'read'],
    config: {
      shell: { type: 'switch', label: '氢壳', desc: '同时控制旧三段式和 iOS 27 单画布；关闭后恢复站点原生页面。', default: true },
      uiMode: { type: 'select', label: '界面模式', default: 'legacy', options: [{ value: 'legacy', label: '旧三段式' }, { value: 'ios27', label: 'iOS 27 单画布' }] },
      topicSpa: { type: 'switch', label: '帖子页同文档软跳', desc: '默认开启；可关闭以恢复站点原生帖子生命周期与交互。', default: true },
      glass: { type: 'switch', label: '玻璃材料', default: false },
      glassOpacity: { type: 'number', label: '玻璃透明度（0.35–1）', default: 0.72 },
      glassBlur: { type: 'number', label: '玻璃模糊（0–32px）', default: 18 },
      baseFontSize: { type: 'number', label: '基础字号（12–32px）', default: 14 },
      fontFamily: { type: 'text', label: '界面字体', default: '' },
      fontUrl: { type: 'text', label: '字体 URL（HTTPS）', default: '' },
      backgroundVideoEnabled: { type: 'switch', label: '启用视频背景', default: false },
      backgroundVideoUrl: { type: 'text', label: '视频 URL（HTTPS）', default: '' },
      backgroundVideoLocalKey: { type: 'text', label: '本地视频资源键', default: '' },
      backgroundImageUrl: { type: 'text', label: '静态图片 URL（HTTPS）', default: '' },
      backgroundImageLocalKey: { type: 'text', label: '本地图片资源键', default: '' },
      fontLocalKey: { type: 'text', label: '本地字体资源键', default: '' },
      typography: { type: 'switch', label: '正文排版（行高 1.75 · 中文字体栈）', default: true },
      compactPostImages: { type: 'switch', label: '小图预览（正文与回复）', desc: '未点击的普通内容图片限制至最大 540×340px，点击仍用站点原生灯箱；关闭恢复原大小。', default: true },
      density: { type: 'select', label: '列表密度', default: '舒适', options: ['紧凑', '舒适'] },
      codeblock: { type: 'switch', label: '代码块样式强化', default: true },
      floors: { type: 'switch', label: '楼层优化（分隔线）', default: true },
      measure: { type: 'switch', label: '宽屏限宽阅读（≥1280px 生效）', default: false },
    },
  }
  // @LSB_SKIN_CANVAS_STATE
  // @LSB_SKIN_STYLES
  // @LSB_SKIN_MEDIA
  // @LSB_SKIN_PLUGIN_CATALOG
  // @LSB_SKIN_SEARCH
  // @LSB_SKIN_NAVIGATION
  // @LSB_SKIN_CONTENT
  // @LSB_SKIN_HISTORY
  // @LSB_SKIN_PROFILE
  // @LSB_SKIN_SITE_CARDS
  // @LSB_SKIN_ONLINE
  // @LSB_SKIN_ASIDE_CARDS
  // @LSB_SKIN_ASIDE_VIEWS
  // @LSB_SKIN_CONFIG
  // @LSB_SKIN_SPA_DOCUMENT
  // @LSB_SKIN_VIEW_CACHE
  // @LSB_SKIN_SPA
  // @LSB_SKIN_HOME_INFINITE
  // @LSB_SKIN_NATIVE_ENHANCEMENTS
  // @LSB_SKIN_SETTINGS
  // @LSB_SKIN_TOPBAR
  // @LSB_SKIN_TIMELINE
  // @LSB_SKIN_SELECTION
  // @LSB_SKIN_APPEARANCE
  // @LSB_SKIN_SURFACE_LAYOUT
  // @LSB_SKIN_CANVAS_SCROLL
  // @LSB_SKIN_WINDOWS
  // @LSB_SKIN_CANVAS_HOST
  // @LSB_SKIN_RUNTIME
  const CLOUDFLARE_CHALLENGE_ATTR = 'data-lsb-cloudflare-challenge'
  const SPA_ROUTE_PENDING_CLASS = 'lsb-canvas-route-pending'
  const SPA_ROUTE_COMMITTED_EVENT = 'lsb:route-committed'
  const CLOUDFLARE_CHALLENGE_TITLE_COPY = /(?:just a moment|attention required|checking your browser|checking if (?:the )?site connection is secure)/i
  const CLOUDFLARE_CHALLENGE_BODY_COPY = /(?:checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue|performing (?:a )?security (?:check|verification)|complete (?:the )?security check|请完成.{0,12}验证|请进行.{0,12}验证|正在验证|人机验证)/i
  const CLOUDFLARE_CHALLENGE_COPY_SELECTOR = 'h1, h2, h3, p, [role="heading"], #challenge-error-text, #challenge-body-text, [data-cf-challenge-message]'
  const STATIC_MARKER_ATTRS = ['data-cf-challenge', 'data-slot', 'data-native-captcha', 'data-cap-verification', 'data-online-users-ids', 'data-themes-mode-toggle']
  const STATIC_CHROME_CLASSES = ['cf-browser-verification', 'sidebar', 'forum-enhancements-left-fixed', 'user-card']
  const MARKER_SKIP_TAGS = new Set(['HEAD', 'SCRIPT', 'STYLE', 'SVG', 'svg', 'NOSCRIPT', 'IMG', 'BR', 'HR', 'LINK', 'META', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'G'])
  function hasSpaceToken(value, token) {
    if (!value) return false
    if (value === token) return true
    return value.includes(token) && value.split(/[\t\n\f\r ]+/).includes(token)
  }
  function isNativeAdoptedTrigger(node) {
    const cl = node.classList
    if (
      cl.contains('dark-mode-control') || cl.contains('color-scheme-top-link')
      || cl.contains('search-page-link') || cl.contains('search-form')
      || cl.contains('meilisearch-search-top-form') || (cl.contains('user-card') && cl.contains('sidebar-card'))
      || (node.tagName === 'ASIDE' && cl.contains('sidebar') && node.id !== 'mobile-menu-drawer' && !cl.contains('mobile-menu-drawer'))
      || cl.contains('forum-enhancements-left-fixed')
      || (cl.contains('sidebar-card') && !node.hasAttribute('data-lsb-aside-keep') && !cl.contains('lsb-shell-aside-card') && !cl.contains('lsb-canvas-site-card') && !cl.contains('lsb-shell-user-card'))
      || node.hasAttribute('data-themes-mode-toggle')
    ) return true
    return node.tagName === 'FORM' && node.getAttribute('role') === 'search' && node.getAttribute('aria-label') === '站内搜索'
  }
  function subtreeHasNativeTrigger(root) {
    if (isNativeAdoptedTrigger(root)) return true
    for (let el = root.firstElementChild; el; el = el.nextElementSibling) { if (subtreeHasNativeTrigger(el)) return true }
    return false
  }
  function createDomMarkerIndex(doc, onNativeAdded) {
    const sets = new Map()
    const classSets = new Map()
    let initialized = false
    let disposed = false
    let obs = null
    let nativeQueued = false
    const queueNative = () => {
      if (nativeQueued || disposed || typeof onNativeAdded !== 'function') return
      nativeQueued = true
      const run = () => { nativeQueued = false; if (!disposed) onNativeAdded() }
      if (typeof queueMicrotask === 'function') queueMicrotask(run)
      else Promise.resolve().then(run)
    }
    const addElementMarkers = (el) => {
      for (let i = 0; i < STATIC_MARKER_ATTRS.length; i++) {
        const attr = STATIC_MARKER_ATTRS[i]
        if (el.hasAttribute(attr)) sets.get(attr).add(el)
      }
      const cn = el.className
      if (typeof cn === 'string' && cn.length > 0) {
        for (let i = 0; i < STATIC_CHROME_CLASSES.length; i++) {
          const cls = STATIC_CHROME_CLASSES[i]
          if (hasSpaceToken(cn, cls)) classSets.get(cls).add(el)
        }
      }
    }
    const scanElementTree = (root) => {
      if (!root) return
      const walk = (el) => {
        const tag = el.tagName
        if (MARKER_SKIP_TAGS.has(tag)) return
        if (tag === 'DIV' && el.id === 'lsb-shell') return
        const cn = el.className
        if (typeof cn === 'string' && cn.length > 0) {
          if (tag === 'UL' && hasSpaceToken(cn, 'post-list')) return
          if (tag === 'LI' && cn.includes('post-item')) return
          if (cn.includes('post-content') || cn.includes('post-meta') || cn.includes('post-ops') || cn.includes('post-avatar')) return
        }
        if (el.hasAttributes?.()) addElementMarkers(el)
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(root)
    }
    const applyRecords = (records) => {
      let sawNative = false
      for (let i = 0; i < records.length; i++) {
        const rec = records[i]
        if (rec.type === 'attributes') {
          const set = sets.get(rec.attributeName)
          if (set) rec.target.hasAttribute(rec.attributeName) ? set.add(rec.target) : set.delete(rec.target)
          continue
        }
        if (rec.type !== 'childList') continue
        const next = records[i + 1]
        if (
          rec.removedNodes.length === 1 && !rec.addedNodes.length
          && next?.type === 'childList' && next.addedNodes.length === 1 && !next.removedNodes.length
          && rec.removedNodes[0] === next.addedNodes[0]
        ) { i++; continue }
        if (rec.removedNodes.length) {
          for (const set of sets.values()) { if (set.size) for (const el of set) if (!el.isConnected) set.delete(el) }
          for (const set of classSets.values()) { if (set.size) for (const el of set) if (!el.isConnected) set.delete(el) }
        }
        for (let j = 0; j < rec.addedNodes.length; j++) {
          const node = rec.addedNodes[j]
          if (node.nodeType !== 1 || node.id === 'lsb-shell') continue
          addElementMarkers(node)
          if (node.firstElementChild) scanElementTree(node)
          if (!sawNative && subtreeHasNativeTrigger(node)) sawNative = true
        }
      }
      if (sawNative) queueNative()
    }
    const ensureInit = () => {
      if (initialized || disposed) return
      initialized = true
      for (const attr of STATIC_MARKER_ATTRS) sets.set(attr, new Set())
      for (const cls of STATIC_CHROME_CLASSES) classSets.set(cls, new Set())
      if (doc.documentElement) {
        if (doc.documentElement.hasAttributes?.()) addElementMarkers(doc.documentElement)
        if (doc.body) scanElementTree(doc.body)
        else scanElementTree(doc.documentElement)
      }
      const Observer = doc.defaultView?.MutationObserver
      if (doc.documentElement && typeof Observer === 'function') {
        obs = new Observer(applyRecords)
        obs.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: STATIC_MARKER_ATTRS })
      }
    }
    const syncPending = () => {
      if (!obs) return false
      const pending = obs.takeRecords()
      if (pending.length) applyRecords(pending)
      return true
    }
    const get = (attr) => {
      if (disposed) return new Set(doc.querySelectorAll?.(`[${attr}]`) || [])
      ensureInit()
      if (!syncPending()) return new Set(doc.querySelectorAll?.(`[${attr}]`) || [])
      return sets.get(attr) || new Set()
    }
    const getClass = (cls) => {
      if (disposed) return new Set(doc.getElementsByClassName?.(cls) || [])
      ensureInit()
      if (!syncPending()) return new Set(doc.getElementsByClassName?.(cls) || [])
      return classSets.get(cls) || new Set()
    }
    const findSlots = (token) => {
      const slotSet = get('data-slot')
      if (!slotSet.size) return []
      const out = []
      for (const el of slotSet) if (hasSpaceToken(el.getAttribute('data-slot'), token)) out.push(el)
      return out
    }
    const dispose = () => { disposed = true; obs?.disconnect(); obs = null; sets.clear(); classSets.clear(); initialized = false }
    return { get, getClass, findSlots, ensureInit, dispose }
  }
  function hasChallengeMarkerDoc(doc, markerIndex) {
    if (doc.getElementById?.('challenge-stage') || doc.getElementById?.('challenge-form')
      || doc.getElementById?.('challenge-running') || doc.getElementById?.('cf-challenge-running')) return true
    if (markerIndex && doc === document) {
      return markerIndex.getClass('cf-browser-verification').size > 0 || markerIndex.get('data-cf-challenge').size > 0
    }
    if (doc.getElementsByClassName?.('cf-browser-verification')?.length > 0) return true
    return !!doc.querySelector?.('[data-cf-challenge]')
  }
  function isCloudflareChallengeDocument(doc, markerIndex = null) {
    if (!doc?.querySelector) return false
    if (doc.documentElement?.getAttribute(CLOUDFLARE_CHALLENGE_ATTR) === 'true') return true
    if (!hasChallengeMarkerDoc(doc, markerIndex)) return false
    if (CLOUDFLARE_CHALLENGE_TITLE_COPY.test(String(doc.title || ''))) return true
    const view = doc.defaultView
    for (const node of doc.querySelectorAll(CLOUDFLARE_CHALLENGE_COPY_SELECTOR)) {
      if (!CLOUDFLARE_CHALLENGE_BODY_COPY.test(node.textContent || '')) continue
      let visible = true
      for (let cur = node; cur?.nodeType === 1; cur = cur.parentElement) {
        if (cur.hidden || cur.getAttribute('aria-hidden') === 'true') { visible = false; break }
        const st = view?.getComputedStyle?.(cur)
        if (st && (st.display === 'none' || st.visibility === 'hidden' || st.visibility === 'collapse' || st.opacity === '0')) { visible = false; break }
        if (cur === doc.body || !cur.parentElement) break
      }
      if (visible) return true
    }
    return false
  }
  function setup(api) {
    let runtimeControllerRef = null
    const markerIndex = createDomMarkerIndex(document, () => runtimeControllerRef?.onNativeNode())
    const isChallengeDoc = (doc) => isCloudflareChallengeDocument(doc, markerIndex)
    const esc = (s) => api.util.esc(String(s ?? ''))
    const setClass = (el, name, enabled) => { if (el.classList.contains(name) !== enabled) el.classList.toggle(name, enabled) }
    const canvasViewport = () => ({
      width: Math.max(1, Number(window.innerWidth || document.documentElement?.clientWidth || 1)),
      height: Math.max(1, Number(window.innerHeight || document.documentElement?.clientHeight || 1)),
    })
    const configController = createSkinConfigController({
      getConfig: () => api.config(), saveConfig: (patch) => api.saveConfig(patch), store: api.store,
      getLocation: () => location, getViewport: canvasViewport,
      stateApi: { CANVAS_STATE_KEY, CANVAS_STATE_VERSION, CANVAS_WIDTH_CLASSES, CANVAS_DEFAULT_APPEARANCE, defaultCanvasState, migrateLegacySkinState, canvasMerge, canvasCopy, mergeCanvasState, siteKeyFromLocation, widthClass },
      sanitizeTokenValue: (name, value) => api.ui.shellStyle?.sanitizeTokenValue?.(name, value),
      isHttpsUrl: (value) => api.ui.shellMedia?.isHttpsUrl?.(value),
    })
    const { effectiveUiMode, read: readCanvasState, save: saveCanvasState, persistSurfaceRect: canvasPersistSurfaceRect } = configController
    const { collectBoards, pagePath, locationText, isActiveHref, canvasPageType, siteEntries, navigationEntries } = createSkinNavigation({
      document, getPage: () => api.page, getForums: () => api.forums, readForums: (doc) => api.parse.forums?.(doc),
      getLocation: () => location, parseTopic: (doc) => api.parse.topic(doc), store: api.store,
      homeSorted: (sort) => api.routes.homeSorted(sort),
    })
    const canvasDebugSnapshot = () => {
      const host = document.getElementById('lsb-shell-surfaces')
      const selfHost = document.querySelector('[data-canvas-profile-host]')
      const profHost = document.querySelector('[data-lsb-canvas-profile]')
      return {
        enabled: configController.state?.enabled !== false && configController.config.shell !== false,
        version: CANVAS_STATE_VERSION, siteKey: configController.siteKey, widthClass: configController.widthClass,
        preset: configController.effective?.preset || 'balanced-glass',
        legacyLayoutSnapshot: canvasCopy(configController.state?.legacyLayoutSnapshot || null),
        surfaces: [...(host?.querySelectorAll?.('[data-surface]') || [])]
          .filter((n) => !n.hidden && !['top-status', 'tool-capsule'].includes(n.getAttribute('data-surface')))
          .map((n) => String(n.getAttribute('data-surface') || '')).filter(Boolean),
        user: {
          enabled: canvasPageType() === 'user',
          selfProfile: { mounted: !!selfHost?.querySelector('.lsb-canvas-self-user-card'), expanded: selfHost?.dataset.expanded === 'true', locked: selfHost?.dataset.locked === 'true' },
          profile: { scrollMode: profHost?.dataset.scrollMode || 'full', expanded: profHost?.dataset.expanded === 'true', mounted: !!profHost?.querySelector('.sidebar-card.user-card') },
          listMounted: !!document.querySelector('[data-lsb-canvas-list]'),
          topLinks: [...(host?.querySelectorAll?.('[data-canvas-status-links] a, [data-canvas-pinned-links] a') || [])].map((n) => String(n.textContent || '').trim()).filter(Boolean),
          gap: 12,
        },
      }
    }
    readCanvasState()
    const shellStyleApi = api.ui.shellStyle || null
    const contentController = createSkinContentController({
      window, document, isChallengeDocument: isChallengeDoc, findLeftRails: nativeLeftRails,
      createScrollBridge: api.ui.shellScrollBridge, findSlots: (token) => markerIndex.findSlots(token),
    })
    const { findOutlet: findRouteOutlet, restoreSidebars: restoreDetachedNativeSidebars, syncScrollBridge: syncShellScrollBridge } = contentController
    const historyController = createSkinHistoryController({
      window, document, getScrollRoot: currentScrollRoot,
      readScroll: () => ({ x: currentScrollX(), y: currentScrollY() }), scrollTo: scrollCurrentRootTo,
    })
    const { apply: applyHistory } = historyController
    const windowController = createSkinWindowController({ window, document, contentController })
    const { workspace: shellWorkspace, unbind: unbindWindowInteractions, unmount: unmountShellWindows } = windowController
    const shellTokenProps = new Set()
    const shellTokenValues = new Map()
    const canvasHostController = createSkinCanvasHostController({
      window, document, configController,
      pluginCatalog: {
        features: () => pluginCatalog.features(), settings: () => pluginCatalog.settings(),
        openFeature: (id) => pluginCatalog.openFeature(id), openSettings: (id) => pluginCatalog.openSettings(id),
      },
      siteCardsController: {
        sync: (host, options) => siteCardsController.sync(host, options),
        restore: (options) => siteCardsController.restore(options),
      },
      hooks: {
        canvasPageType, locationText, navigationEntries, isActiveHref, findRouteOutlet, nativeSidebars, markNative,
        renderCanvasTopLinks: () => renderCanvasTopLinks(), restoreCanvasTopLinks: () => restoreCanvasTopLinks(),
        canvasMountProfile: (outlet) => canvasMountProfile(outlet), canvasRestoreProfile: () => canvasRestoreProfile(),
        canvasSearchSetOpen: (host, open, restore) => canvasSearchSetOpen(host, open, restore),
        adoptSearch: (host) => adoptSearch(host), restoreSearch: () => restoreSearch(),
        adoptThemeToggle: (host) => adoptThemeToggle(host),
        canvasCloseContextPill: (restore) => canvasCloseContextPill(restore),
        canvasNativeAction: (action) => canvasNativeAction(action),
        canvasBindSelection: () => canvasBindSelection(), canvasUnbindSelection: () => canvasUnbindSelection(),
        canvasEndDrag: (commit) => canvasEndDrag(commit),
        canvasBeginDrag: (event, surface) => canvasBeginDrag(event, surface),
        canvasBeginResize: (event, surface) => canvasBeginResize(event, surface),
        canvasKeyboardMove: (event, surface) => canvasKeyboardMove(event, surface),
        canvasApplySurfaceModes: () => canvasApplySurfaceModes(),
        canvasSyncAppearance: () => canvasSyncAppearance(),
        bindAppearance: () => appearanceController.bind(),
        canvasBindWindow: () => canvasBindWindow(), canvasUnbindWindow: () => canvasUnbindWindow(),
        canvasScheduleScroll: () => canvasScheduleScroll(), canvasSyncScrollTarget: () => canvasSyncScrollTarget(),
        isCanvasScrollBound: () => canvasScrollController.bound,
        isSurfaceDragging: () => surfaceLayoutController.dragging,
      },
    })
    const {
      mount: mountCanvas, unmount: unmountCanvas, surface: canvasSurface, applyPageClass: canvasApplyPageClass,
      syncText: canvasSyncText, closeSurface: canvasCloseSurface, openPluginFeature,
      restoreSiteSidebar: canvasRestoreSiteSidebar, syncSiteSidebar: canvasSyncSiteSidebar,
      syncPersistentSiteCards: canvasSyncPersistentSiteCards, setSiteStatusExpanded: canvasSiteStatusSetExpanded,
      stopSidebarWatch: canvasStopSidebarWatch, watchSidebar: canvasWatchSidebar,
    } = canvasHostController
    const canvasScrollController = createSkinCanvasScrollController({
      window, document, getSurface: canvasSurface, getViewport: canvasViewport,
      isAsideWide: asideWide, getContentScroller: () => contentController.scroller,
      syncScrollBridge: syncShellScrollBridge, updateProfileScroll: (y, prev) => canvasUpdateProfileScroll(y, prev),
      applyPageClass: canvasApplyPageClass, applySurfaceModes: () => canvasApplySurfaceModes(),
    })
    const { homeRoot: canvasHomeScrollRoot, syncTarget: canvasSyncScrollTarget, schedule: canvasScheduleScroll, bind: canvasBindWindow, unbind: canvasUnbindWindow } = canvasScrollController
    if (typeof api.ui.shellWindowController === 'function') {
      api.ui.shellWindowController((action, value) => (
        action === 'focus' ? windowController.focus(value) : action === 'arrange' ? windowController.arrange()
            : action === 'reset' ? windowController.reset(value) : null
      ))
    }
    if (typeof api.ui.shellScrollRootController === 'function') api.ui.shellScrollRootController(currentScrollRoot)
    if (typeof api.ui.shellAsideController === 'function') {
      api.ui.shellAsideController((id) => asideSetActive(id, document.getElementById('lsb-shell-aside'), true))
    }
    const { host: shellSearchHost, adopt: adoptSearch, restore: restoreSearch, setOpen: canvasSearchSetOpen } = createSkinSearchController({ document })
    const onlineController = createSkinOnlineController({
      window, document, request: (path, options) => api.net.raw(path, options),
      isEnabled: () => configController.config.shell, isChallengeDocument: isChallengeDoc,
      findMarkerNodes: (attr) => markerIndex.get(attr),
    })
    const asideCardsController = createSkinAsideCardsController({
      window, document, store: api.store, getSidebars: nativeSidebars, getLeftRails: nativeLeftRails, getPage: () => api.page,
      isSelfUserCard: (card) => profileController.isSelfUserCard(card),
      isEnabled: () => configController.config.shell, syncOnlineDots: () => onlineController.syncDots(),
    })
    const { adopt: adoptAsideCards, restore: restoreAsideCards, restorePersistent: restoreAsidePersistentCards,
      pruneDetached: pruneDetachedAsideCards, watch: watchOnlineCard, stop: stopOnlineWatch } = asideCardsController
    const asideViewsController = createSkinAsideViewsController({
      window, document, store: api.store, getContext: asideContext,
      getViews: (context) => api.ui.shellAsideViews(context), isEnabled: () => configController.config.shell,
      onSelect() {},
    })
    const { setActive: asideSetActive, sync: syncAsideViews, destroy: destroyAsideViews, bindResize: bindAsideResize, unbindResize: unbindAsideResize } = asideViewsController
    const spaDocumentController = createSkinSpaDocumentController({
      window, document, getConfig: () => configController.config, findRouteOutlet, nativeLeftRails, applyHistory,
      lifecycle: {
        canvasStopSidebarWatch, canvasRestoreSiteSidebar, restoreDetachedNativeSidebars, markNative, preparePersistentSiteCards,
        nativeListOwned: () => api.runtime?.nativeListOwned?.() === true,
        canvasRestoreProfile: () => canvasRestoreProfile(),
        canvasStagePersistentSiteCardOrigins: (root) => canvasStagePersistentSiteCardOrigins(root),
        canvasRebindPersistentSiteCardOrigins: (root) => canvasRebindPersistentSiteCardOrigins(root),
        syncOnlineBoot: (pageDoc) => onlineController.syncBoot(pageDoc),
      },
    })
    const { topicUrl: topicSpaUrl, accepts: isSpaUrl, cacheKey: viewCacheKey, containsTopicPostContent, snapshotOutletAttrs, captureHead: captureRouteHead, parse: parseOutletFrag } = spaDocumentController
    const { refresh: refreshNativeRouteEnhancements, clear: clearNativeRouteEnhancements } = createSkinNativeEnhancementsController({
      window, document, topicUrl: topicSpaUrl, startOnline: () => onlineController.start(),
      findMarkerNodes: (attr) => markerIndex.get(attr),
    })
    const { sync: syncHomeInfiniteScroll, unbind: unbindHomeInfiniteScroll } = createSkinHomeInfiniteController({
      window, document, getConfig: () => configController.config,
      request: (path, options) => api.net.raw(path, options), cacheKey: viewCacheKey,
      containsTopicPostContent, getScrollRoot: canvasHomeScrollRoot,
      nativeListOwned: () => api.runtime?.nativeListOwned?.() === true,
      nativeListConfig: () => api.runtime?.nativeListConfig?.() || null,
    })
    const viewCacheController = createSkinViewCache({
      window, document, request: (path, options) => api.net.raw(path, options), online: onlineController,
      getContext: () => ({ enabled: spaController.bound && configController.config.shell, viewKey: spaController.viewKey, href: location.href }),
      parse: parseOutletFrag, isTopic: topicSpaUrl, cacheKey: viewCacheKey,
    })
    const { remember: rememberView } = viewCacheController
    const spaController = createSkinSpaController({
      window, document, getConfig: () => configController.config,
      request: (path, options) => api.net.raw(path, options), routeDocument: spaDocumentController,
      viewCacheController, historyController, pendingClass: SPA_ROUTE_PENDING_CLASS,
      hooks: {
        findRouteOutlet, stashView, markNative, applyMarkers, fillShell, refreshRouteEnhancements,
        scrollToTopicTarget, refreshNativeRouteEnhancements, unbindHomeInfiniteScroll, syncHomeInfiniteScroll,
        cancelRefresh: () => runtimeController.cancelRefresh(),
      },
      perf: {
        enabled: () => api.hasHandler('perf-probe:record'), now: () => performance.now(),
        span: perfSpan, spanAsync: perfSpanAsync, emit: perfEmit,
        emitGlobal: (name, detail) => api.emitGlobal(name, detail),
      },
    })
    const themesPresent = [...document.getElementsByTagName('style')].some((el) => el.hasAttribute('data-themes-plugin'))
    function applyShellTokens() {
      const root = document.documentElement
      const appearance = configController.effective?.appearance || {}
      const canvasOn = !!configController.config.shell && effectiveUiMode() === 'ios27'
      const shellOn = shellUiActive()
      setClass(root, 'lsb-canvas-reduced-motion', canvasOn && appearance.motion === 'reduced')
      setClass(root, 'lsb-canvas-reduced-transparency', canvasOn && appearance.transparency === 'reduced')
      if (!shellStyleApi) return
      if (!shellOn) {
        for (const prop of shellTokenProps) root.style.removeProperty(prop)
        shellTokenProps.clear()
        shellTokenValues.clear()
        root.classList.remove('lsb-skin-glass-on', 'lsb-canvas-reduced-motion', 'lsb-canvas-reduced-transparency')
        return
      }
      if (!shellTokenProps.size && shellTokenValues.size) shellTokenValues.clear()
      const cssText = shellStyleApi.tokenCss(shellStyleApi.mergeShellTokens(configController.tokenValues(), {}))
      const nextProps = new Set()
      const writeProp = (prop, value) => {
        if (!shellTokenProps.has(prop) || shellTokenValues.get(prop) !== value) {
          root.style.setProperty(prop, value)
          shellTokenValues.set(prop, value)
        }
        nextProps.add(prop)
      }
      for (const declaration of cssText.split(';')) {
        const index = declaration.indexOf(':')
        if (index <= 0) continue
        const prop = declaration.slice(0, index).trim()
        const value = declaration.slice(index + 1).trim()
        if (prop.startsWith('--lsb-shell-') && value) writeProp(prop, value)
      }
      writeProp('--lsb-shell-radius', `${Math.max(8, Math.min(32, canvasFinite(appearance.radius, 16)))}px`)
      for (const prop of shellTokenProps) { if (!nextProps.has(prop)) { root.style.removeProperty(prop); shellTokenValues.delete(prop) } }
      shellTokenProps.clear()
      for (const prop of nextProps) shellTokenProps.add(prop)
      setClass(root, 'lsb-skin-glass-on', shellOn)
    }
    const mediaController = createSkinMediaController({
      window, document, media: api.ui.shellMedia, style: shellStyleApi,
      getContext: () => {
        const canvasMode = canvasHostController.shell instanceof Element && canvasHostController.shell.getAttribute('data-lsb-canvas-shell') === 'true'
        return { config: configController.config, appearance: configController.effective?.appearance || {}, workspace: canvasMode ? document.body : shellWorkspace(), canvasMode }
      },
      toast: (message, options) => api.ui.toast?.(message, options),
    })
    const syncShellMedia = () => { void mediaController.sync() }
    function applyMarkers() {
      const root = document.documentElement
      const cfg = configController.config
      const shellOn = shellUiActive()
      const path = pagePath()
      setClass(root, 'lsb-skin-type-on', !!cfg.typography)
      setClass(root, 'lsb-skin-preview-images', cfg.compactPostImages === true)
      setClass(root, 'lsb-skin-density-compact', cfg.density === '紧凑')
      setClass(root, 'lsb-skin-code-on', !!cfg.codeblock)
      setClass(root, 'lsb-skin-floors-on', !!cfg.floors)
      setClass(root, 'lsb-skin-measure-on', !!cfg.measure)
      setClass(root, 'lsb-skin-shell-on', shellOn)
      setClass(root, 'lsb-skin-shell-home', shellOn && (path === '/' || path === '/index.php'))
      setClass(root, 'lsb-canvas-mode', !!cfg.shell && effectiveUiMode() === 'ios27')
      setClass(root, 'lsb-skin-shell-topic', shellOn && api.page?.type === 'topic')
      setClass(root, 'lsb-skin-shell-user', shellOn && api.page?.type === 'user')
      if (root.classList.contains('lsb-skin-shell-windowed')) root.classList.remove('lsb-skin-shell-windowed')
      if (root.hasAttribute('data-lsb-shell-mode')) root.removeAttribute('data-lsb-shell-mode')
    }
    let lastStyleEl = null
    let lastStyleCss = null
    function restyle() {
      applyMarkers()
      applyShellTokens()
      let el = lastStyleEl?.isConnected && lastStyleEl.id === 'lsb-skin-style' ? lastStyleEl : document.getElementById('lsb-skin-style')
      const css = skinCss(configController.config, { shellActive: shellUiActive(), uiMode: effectiveUiMode() })
      if (!el) {
        el = document.createElement('style')
        el.id = 'lsb-skin-style'
        el.textContent = css
        document.head.appendChild(el)
        lastStyleEl = el
        lastStyleCss = css
        return
      }
      lastStyleEl = el
      if (lastStyleCss !== css) {
        if (el.textContent !== css) el.textContent = css
        lastStyleCss = css
      }
    }
    function nativeHeaders() {
      const headers = new Set()
      const body = document.body
      if (!body) return []
      for (let el = body.firstElementChild; el; el = el.nextElementSibling) {
        const cl = el.classList
        if (el.tagName === 'HEADER' || cl.contains('top') || cl.contains('site-header') || el.hasAttribute('data-site-header')) headers.add(el)
      }
      for (const menu of markerIndex.findSlots('top.menu_links')) {
        if (menu.closest('#mobile-menu, #mobile-menu-drawer, .mobile-menu-drawer')) continue
        let header = menu
        while (header.parentElement && header.parentElement !== body) header = header.parentElement
        if (header.parentElement === body) headers.add(header)
      }
      return [...headers]
    }
    function nativeSidebars() {
      const seen = new Set()
      const out = []
      const push = (el, requireAside) => {
        if (!el.isConnected || (requireAside && el.tagName !== 'ASIDE') || el.id === 'mobile-menu-drawer' || el.classList.contains('mobile-menu-drawer') || seen.has(el)) return
        seen.add(el)
        out.push(el)
      }
      for (const el of markerIndex.getClass('sidebar')) push(el, true)
      for (const el of markerIndex.findSlots('sidebar.stack')) push(el, false)
      return out
    }
    function nativeLeftRails(scope = document) {
      if (scope === document) {
        const out = []
        for (const el of markerIndex.getClass('forum-enhancements-left-fixed')) if (el.isConnected) out.push(el)
        return out
      }
      return typeof scope?.getElementsByClassName === 'function' ? [...scope.getElementsByClassName('forum-enhancements-left-fixed')]
        : [...(scope?.querySelectorAll?.('.forum-enhancements-left-fixed') || [])]
    }
    function markNative(on) {
      for (const el of nativeHeaders()) setClass(el, 'lsb-native-header-hidden', on)
      for (const el of nativeSidebars()) setClass(el, 'lsb-native-sidebar-hidden', on)
      for (const el of nativeLeftRails()) setClass(el, 'lsb-native-left-hidden', on)
      for (const el of markerIndex.getClass('user-card')) {
        if (el.isConnected && el.classList.contains('sidebar-card') && el.hasAttribute('data-lsb-shell-me') !== on) el.toggleAttribute('data-lsb-shell-me', on)
      }
    }
    function asideWide() {
      try { if (typeof window.matchMedia === 'function') return !!window.matchMedia('(min-width: 1100px)').matches } catch { /* noop */ }
      return Number(window.innerWidth || document.documentElement?.clientWidth || 0) >= 1100
    }
    const shellUiActive = () => !!configController.config.shell && (effectiveUiMode() === 'ios27' || asideWide())
    function asideContext() { return { page: api.page, route: api.page, snapshot: api.snapshot, wide: asideWide() } }
    const pluginCatalog = createSkinPluginCatalog({
      getInfo: () => (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).LSB?.info?.(),
      ui: api.ui, request: (name) => api.request(name),
    })
    const profileController = createSkinProfileController({
      window, document, getPage: () => api.page, getMe: () => api.me, getSidebars: nativeSidebars,
      getSelfHost: () => canvasHostController.selfProfileHost, getViewport: canvasViewport,
    })
    const { adoptUserCard, restoreUserCard, mount: canvasMountProfile, restore: canvasRestoreProfile, updateScroll: canvasUpdateProfileScroll } = profileController
    const siteCardsController = createSkinSiteCardsController({ document, getSidebars: nativeSidebars, getLeftRails: nativeLeftRails })
    const { stageOrigins: canvasStagePersistentSiteCardOrigins, rebindOrigins: canvasRebindPersistentSiteCardOrigins } = siteCardsController
    const {
      renderCanvasTopLinks, restoreCanvasTopLinks, adoptTopExtras, restoreTopExtras,
      adoptThemeToggle, restoreThemeToggle, watchTopExtras, stopExtrasWatch,
    } = createSkinTopbarController({
      window, document, store: api.store, isEnabled: () => configController.config.shell,
      getWidthClass: () => configController.widthClass, getTopStatus: () => canvasSurface('top-status'),
      findMarkerNodes: (attr) => markerIndex.get(attr),
    })
    function renderLinks(links) {
      return links.map((link) => {
        const feature = link.plugin ? ` data-lsb-plugin-feature="${esc(link.plugin)}"` : ''
        if (link.rpc || link.panel) {
          const attr = link.rpc ? `data-lsb-rpc="${esc(link.rpc)}"` : `data-lsb-panel="${esc(link.panel)}"`
          return `<button type="button" class="lsb-shell-link" ${attr}${feature}><span class="lsb-shell-link-label">${esc(link.label)}</span></button>`
        }
        const active = isActiveHref(link.href) ? ' is-active' : ''
        const count = Number.isFinite(link.count) ? `<span class="lsb-shell-count">${esc(String(link.count))}</span>` : ''
        return `<a class="lsb-shell-link${active}" href="${esc(link.href)}"${active ? ' aria-current="page"' : ''}><span class="lsb-shell-link-label">${esc(link.label)}</span>${count}</a>`
      }).join('')
    }
    function paintActive(host) {
      if (!(host instanceof Element)) return
      const links = host.getElementsByClassName('lsb-shell-link')
      for (let i = 0; i < links.length; i++) {
        const a = links[i]
        if (a.tagName !== 'A') continue
        const active = isActiveHref(a.getAttribute('href'))
        a.classList.toggle('is-active', active)
        if (active) a.setAttribute('aria-current', 'page')
        else a.removeAttribute('aria-current')
      }
    }
    function setSection(host, title, links, collapsible = false) {
      if (!(host instanceof Element)) return
      const sig = `${collapsible}${title}${JSON.stringify(links)}`
      if (host.dataset.sig === sig) { paintActive(host); return }
      host.dataset.sig = sig
      host.hidden = collapsible && !links.length
      if (!links.length) {
        if (collapsible) host.querySelector('.lsb-shell-nav')?.replaceChildren()
        else host.innerHTML = ''
        return
      }
      if (collapsible) {
        let details = host.querySelector('details.lsb-shell-nav-section')
        if (!details) {
          details = document.createElement('details')
          details.className = 'lsb-shell-nav-section'
          details.innerHTML = '<summary class="lsb-shell-tools-toggle"></summary><div class="lsb-shell-nav"></div>'
          host.replaceChildren(details)
        }
        details.querySelector('summary').textContent = title
        details.querySelector('.lsb-shell-nav').innerHTML = renderLinks(links)
        return
      }
      host.innerHTML = `<section class="lsb-shell-nav-section">${title ? `<h2>${esc(title)}</h2>` : ''}<div class="lsb-shell-nav">${renderLinks(links)}</div></section>`
    }
    const timelineController = createSkinTimelineController({
      window, document, getPage: () => api.page, getPostSelector: () => api.sel?.topicPosts,
      getScrollRoot: currentScrollRoot, isEnabled: () => configController.config.shell,
      hasPerfProbe: () => api.hasHandler('perf-probe:record'), emitPerf: perfEmit,
    })
    const { ensure: ensureTimeline, schedule: scheduleTimeline, bind: bindWindow, unbind: unbindWindow } = timelineController
    const { close: canvasCloseContextPill, act: canvasNativeAction, bind: canvasBindSelection, unbind: canvasUnbindSelection } = createSkinSelectionController({
      window, document, ui: api.ui, getPill: () => canvasSurface('context-pill'),
      getSurfaceHost: () => canvasHostController.surfaceHost, getActiveSheet: () => canvasHostController.activeSheet,
      getViewport: canvasViewport, nextZIndex: () => canvasHostController.nextZIndex(), restoreFocus: () => canvasHostController.restoreFocus(),
    })
    const surfaceLayoutController = createSkinSurfaceLayoutController({
      window, configController, getSurfaceHost: () => canvasHostController.surfaceHost,
      getSurface: canvasSurface, getViewport: canvasViewport,
      stateApi: { CANVAS_DEFAULT_SURFACES, resolveSurfaceMode, clampSurfaceRect },
      persistRect: canvasPersistSurfaceRect, setSiteStatusExpanded: canvasSiteStatusSetExpanded,
      syncSiteSidebar: canvasSyncSiteSidebar, nextZIndex: () => canvasHostController.nextZIndex(), closeSurface: canvasCloseSurface,
    })
    const { applyModes: canvasApplySurfaceModes, endDrag: canvasEndDrag, beginDrag: canvasBeginDrag, beginResize: canvasBeginResize, keyboardMove: canvasKeyboardMove } = surfaceLayoutController
    const appearanceController = createSkinAppearanceController({
      window, document, ui: api.ui, configController, mediaController,
      getSurfaceHost: () => canvasHostController.surfaceHost, getSurface: canvasSurface,
      getShell: () => canvasHostController.shell, locationText, saveState: saveCanvasState,
      applyTokens: applyShellTokens, syncMedia: syncShellMedia, applySurfaceModes: canvasApplySurfaceModes,
    })
    const { sync: canvasSyncAppearance } = appearanceController
    function shellPartsOf(el) {
      if (el._lsbParts) return el._lsbParts
      const header = el.firstElementChild?.id === 'lsb-shell-header' ? el.firstElementChild : null
      const workspace = header?.nextElementSibling?.id === 'lsb-shell-workspace' ? header.nextElementSibling : null
      const rail = workspace?.firstElementChild?.id === 'lsb-shell-rail' ? workspace.firstElementChild : null
      const aside = rail?.nextElementSibling?.id === 'lsb-shell-aside' ? rail.nextElementSibling : null
      const railScroll = rail?.firstElementChild
      if (header && workspace && rail && aside && railScroll) {
        const h1 = header.firstElementChild
        const searchHost = h1?.nextElementSibling || null
        const extras = searchHost?.nextElementSibling || null
        const where = extras?.nextElementSibling || null
        const theme = where?.nextElementSibling || null
        const me = railScroll.firstElementChild || null
        const secHome = me?.nextElementSibling || null
        const secBoards = secHome?.nextElementSibling || null
        const secTools = secBoards?.nextElementSibling || null
        const site = aside.lastElementChild?.firstElementChild || null
        if (searchHost && extras && where && theme && me && secHome && secBoards && secTools && site) {
          return (el._lsbParts = { searchHost, extras, theme, me, site, where, secHome, secBoards, secTools })
        }
      }
      return (el._lsbParts = {
        searchHost: el.querySelector('.lsb-shell-search-host'),
        extras: el.querySelector('[data-lsb-shell-extras]'),
        theme: el.querySelector('[data-lsb-shell-theme]'),
        me: el.querySelector('[data-lsb-shell-me]'),
        site: el.querySelector('[data-lsb-shell-site]'),
        where: el.querySelector('[data-lsb-shell-where]'),
        secHome: el.querySelector('[data-lsb-shell-section="home"]'),
        secBoards: el.querySelector('[data-lsb-shell-section="boards"]'),
        secTools: el.querySelector('[data-lsb-shell-section="tools"]'),
      })
    }
    function findHeadIconHref() {
      const links = document.head?.getElementsByTagName?.('link')
      if (!links) return ''
      for (let i = 0; i < links.length; i++) {
        const rel = links[i].getAttribute('rel') || ''
        if (rel === 'icon' || hasSpaceToken(rel, 'icon')) return links[i].getAttribute('href') || ''
      }
      return ''
    }
    function ensureShell() {
      let el = document.getElementById('lsb-shell')
      if (el) {
        if (el.parentNode !== document.body) document.body.append(el)
        return el
      }
      el = document.createElement('div')
      el.id = 'lsb-shell'
      let bodyTop = null
      for (let c = document.body?.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('top')) { bodyTop = c; break }
      const nativeBrand = bodyTop?.getElementsByClassName('brand')[0]
      const nativeLogo = nativeBrand?.tagName === 'A' ? nativeBrand.querySelector('img[src], source[src]') : null
      const logoSrc = (nativeLogo instanceof Element && nativeLogo.getAttribute('src'))
        || findHeadIconHref() || '/app/assets/index.svg'
      el.innerHTML =
        `<header id="lsb-shell-header"><a class="lsb-shell-brand" href="/"><img class="lsb-shell-logo" src="${esc(logoSrc)}" alt="" width="22" height="22">LINUX SB</a>` +
        `<div class="lsb-shell-search-host"></div><nav class="lsb-shell-extras" data-lsb-shell-extras aria-label="站点入口"></nav><div class="lsb-shell-where" data-lsb-shell-where></div><div class="lsb-shell-theme" data-lsb-shell-theme></div></header>` +
        `<div id="lsb-shell-workspace" data-lsb-shell-workspace><aside id="lsb-shell-rail" aria-label="氢导航"><div class="lsb-shell-rail-scroll"><div class="lsb-shell-me" data-lsb-shell-me></div><div data-lsb-shell-section="home"></div><div data-lsb-shell-section="boards"></div><div data-lsb-shell-section="tools"></div></div>` +
        `<div class="lsb-shell-rail-foot"><button type="button" class="lsb-shell-settings" data-lsb-shell-settings>设置</button></div></aside>` +
        `<aside id="lsb-shell-aside" aria-label="站点信息"><nav id="lsb-shell-aside-tabs" role="tablist" aria-label="右栏视图" hidden></nav><div class="lsb-shell-aside-panes"><section data-lsb-shell-aside-pane="site" data-lsb-shell-site aria-label="站点" tabindex="0"></section></div></aside></div>`
      el.querySelector('[data-lsb-shell-settings]').addEventListener('click', () => api.ui.openPanel('skin'))
      el.querySelector('#lsb-shell-rail').addEventListener('click', (e) => {
        const featureBtn = e.target.closest('[data-lsb-plugin-feature]')
        if (featureBtn) { e.preventDefault(); openPluginFeature(featureBtn.getAttribute('data-lsb-plugin-feature')); return }
        const rpcBtn = e.target.closest('[data-lsb-rpc]')
        if (rpcBtn) { e.preventDefault(); api.request(rpcBtn.getAttribute('data-lsb-rpc')); return }
        const btn = e.target.closest('[data-lsb-panel]')
        if (btn) { e.preventDefault(); api.ui.openPanel(btn.getAttribute('data-lsb-panel')) }
      })
      shellPartsOf(el)
      document.body.append(el)
      return el
    }
    function syncShellRoute(el = document.getElementById('lsb-shell')) {
      if (configController.config.shell && el?.getAttribute?.('data-lsb-canvas-shell') === 'true') {
        canvasApplyPageClass(); markNative(true); canvasSyncText(); canvasSyncAppearance(); canvasApplySurfaceModes(); canvasWatchSidebar()
        return
      }
      applyMarkers()
      if (!(el instanceof Element)) return
      const parts = shellPartsOf(el)
      if (parts.where) {
        const text = locationText()
        if (parts.where.textContent !== text) parts.where.textContent = text
      }
      paintActive(parts.secHome)
      paintActive(parts.secBoards)
      if (ensureTimeline(el)) { bindWindow(); scheduleTimeline() } else unbindWindow()
      syncAsideViews(el)
    }
    let filledRouteShell = null
    function syncShellContent(el, { skipOnlineDots = false } = {}) {
      const parts = shellPartsOf(el)
      pruneDetachedAsideCards()
      adoptSearch(parts.searchHost)
      adoptTopExtras(parts.extras)
      adoptThemeToggle(parts.theme)
      adoptUserCard(parts.me)
      adoptAsideCards(parts.site, { skipOnlineDots })
      watchOnlineCard()
      watchTopExtras()
      setSection(parts.secHome, '', siteEntries())
      setSection(parts.secBoards, '版块', collectBoards())
      setSection(parts.secTools, '工具', pluginCatalog.tools(), true)
      syncShellRoute(el)
    }
    function fillShell({ skipPostSync = false } = {}) {
      if (!(findRouteOutlet() instanceof Element)) return null
      const el = ensureShell()
      syncShellContent(el, { skipOnlineDots: skipPostSync })
      syncShellScrollBridge(currentScrollRoot())
      if (!skipPostSync) { syncHomeInfiniteScroll(); syncShellMedia() }
      filledRouteShell = el
      return el
    }
    function refreshShellAfterNotify() {
      if (!(findRouteOutlet() instanceof Element)) return
      const el = document.getElementById('lsb-shell')
      if (el !== filledRouteShell || el?.parentNode !== document.body) { fillShell(); return }
      syncShellContent(el)
      syncShellScrollBridge(currentScrollRoot())
      syncHomeInfiniteScroll()
    }
    function refreshRouteEnhancements(serial) {
      if (!spaController.isCurrent(serial)) return false
      applyMarkers()
      refreshShellAfterNotify()
      refreshNativeRouteEnhancements()
      onlineController.scheduleRefresh(0, true, !spaDocumentController.freshOnlineRoster)
      if (!spaController.isCurrent(serial)) return false
      try {
        const EventCtor = window.CustomEvent || CustomEvent
        document.dispatchEvent(new EventCtor(SPA_ROUTE_COMMITTED_EVENT, { detail: { href: location.href, serial } }))
      } catch { /* optional hook */ }
      spaController.markFilled(serial)
      return true
    }
    function preparePersistentSiteCards() {
      canvasSyncPersistentSiteCards()
      const host = document.querySelector('#lsb-shell-aside [data-lsb-shell-site]')
      if (host) adoptAsideCards(host)
      return asideCardsController.hasReadyPromotion() || siteCardsController.hasReadyPromotion()
    }
    function stashView(key) {
      if (!key) return
      try {
        const normalized = new URL(key, location.origin).href
        if (!isSpaUrl(normalized)) return
        preparePersistentSiteCards()
        if (topicSpaUrl(normalized)) return
      } catch { return }
      restoreAsideCards()
      canvasStopSidebarWatch()
      canvasRestoreSiteSidebar()
      canvasRestoreProfile()
      restoreDetachedNativeSidebars()
      const outlet = findRouteOutlet()
      if (!outlet?.firstChild || containsTopicPostContent(outlet)) return
      const frag = document.createDocumentFragment()
      while (outlet.firstChild) frag.appendChild(outlet.firstChild)
      rememberView(key, {
        frag, title: document.title, head: captureRouteHead(),
        scrollX: currentScrollX(), scrollY: currentScrollY(), live: true, attrs: snapshotOutletAttrs(outlet),
      })
    }
    function scrollToTopicTarget(urlLike = location.href) {
      const url = topicSpaUrl(urlLike)
      const replyid = url?.searchParams.get('replyid') || ''
      const floor = url?.searchParams.get('floor') || ''
      const selector = /^[1-9]\d*$/.test(replyid) ? `#post-${replyid}` : /^[1-9]\d*$/.test(floor) ? `[data-floor="${floor}"]` : ''
      let node = null
      if (selector) { try { node = document.querySelector(selector) } catch { node = null } }
      if (node) { node.scrollIntoView?.({ block: 'center' }); return true }
      let hash = ''
      try { hash = new URL(urlLike, location.href).hash } catch { return false }
      if (!hash) return false
      try { node = document.getElementById(decodeURIComponent(hash.slice(1))) || document.querySelector(hash) } catch { return false }
      node?.scrollIntoView?.()
      return !!node
    }
    function currentScrollRoot() { return canvasScrollController.root() }
    function currentScrollY() {
      const rootY = Number(currentScrollRoot()?.scrollTop || 0)
      return rootY > 0 ? rootY : Number(window.scrollY || window.pageYOffset || 0)
    }
    function currentScrollX() {
      const rootX = Number(currentScrollRoot()?.scrollLeft || 0)
      return rootX > 0 ? rootX : Number(window.scrollX || window.pageXOffset || 0)
    }
    function scrollCurrentRootTo(x = 0, y = 0) {
      const root = currentScrollRoot()
      if (root) {
        const nextX = Math.max(0, Number(x) || 0)
        const nextY = Math.max(0, Number(y) || 0)
        root.scrollLeft = nextX
        root.scrollTop = nextY
        window.scrollTo(nextX, nextY)
        canvasScheduleScroll()
        return
      }
      window.scrollTo(x, y)
    }
    function perfEmit(name, ms) {
      try {
        if (!api.hasHandler('perf-probe:record')) return
        let href = ''
        try { href = location.pathname + location.search } catch { /* noop */ }
        api.emitGlobal('perf:span', { name, plugin: 'skin', ms, href, t: Date.now() })
      } catch { /* noop */ }
    }
    function perfSpan(name, fn) {
      if (!api.hasHandler('perf-probe:record')) return fn()
      const t0 = performance.now()
      try { return fn() } finally { perfEmit(name, performance.now() - t0) }
    }
    async function perfSpanAsync(name, fn) {
      if (!api.hasHandler('perf-probe:record')) return fn()
      const t0 = performance.now()
      try { return await fn() } finally { perfEmit(name, performance.now() - t0) }
    }
    const runtimeController = createSkinRuntimeController({
      window, document, configController, timelineController, mediaController,
      onlineController, viewCacheController, spaController, canvasHostController, shellTokenProps,
      getSettingsController: () => settingsController,
      challengeAttr: CLOUDFLARE_CHALLENGE_ATTR, isChallengeDocument: isChallengeDoc,
      hooks: {
        asideWide, restyle, markNative, currentScrollX, currentScrollY, scrollCurrentRootTo,
        clearNativeRouteEnhancements, unbindWindow, unbindWindowInteractions, unbindAsideResize,
        stopOnlineWatch, stopExtrasWatch, destroyAsideViews, unmountCanvas, unmountShellWindows,
        restoreAsideCards, restoreAsidePersistentCards, restoreUserCard, restoreTopExtras,
        restoreThemeToggle, restoreSearch, unbindHomeInfiniteScroll, refreshNativeRouteEnhancements,
        bindAsideResize, mountCanvas, fillShell, syncHomeInfiniteScroll, syncShellMedia,
        adoptSearch, shellSearchHost, adoptThemeToggle, adoptUserCard, adoptAsideCards, watchOnlineCard, findRouteOutlet,
        canvasMountProfile, canvasSurface, canvasSyncSiteSidebar, canvasSyncAppearance,
        syncLegacyTools: () => {
          const el = document.getElementById('lsb-shell')
          if (el) setSection(shellPartsOf(el).secTools, '工具', pluginCatalog.tools(), true)
        },
        syncAsideViews: (el) => syncAsideViews(el),
        disposeMarkers: () => { markerIndex.dispose(); shellTokenValues.clear(); lastStyleEl = null; lastStyleCss = null },
      },
    })
    runtimeControllerRef = runtimeController
    const { applyAll, scheduleRefresh } = runtimeController
    const settingsController = createSkinSettingsController({
      document, ui: api.ui, getConfig: () => api.config(), saveConfig: (patch) => api.saveConfig(patch),
      configController, mediaController, applyAll,
    })
    api.ui.configTab({ name: '界面精修', order: 80, render: settingsController.render })
    settingsController.syncMenu()
    api.on('config:changed:skin', runtimeController.onConfigChanged)
    api.on('route:changed', () => {
      // Let the native lightbox release its gallery, gesture and focus state on a soft navigation.
      document.querySelector('.image-lightbox-overlay:not([hidden]) .image-lightbox-close')?.click()
      scheduleRefresh(true)
    })
    api.on('plugin:activated', () => runtimeController.schedulePluginSync())
    api.on('plugin:disabled', () => runtimeController.schedulePluginSync())
    api.on('topic:posts-added', scheduleTimeline)
    markerIndex.ensureInit()
    const onDomReady = () => scheduleRefresh(false)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onDomReady, { once: true })
    api.onDispose(() => {
      document.removeEventListener('DOMContentLoaded', onDomReady)
      filledRouteShell = null
      runtimeController.dispose()
    })
    api.handle('skin:debug', () => ({
      active: { ...configController.config },
      markers: [...document.documentElement.classList].filter((c) => c.startsWith('lsb-skin-')),
      styleBytes: (document.getElementById('lsb-skin-style')?.textContent || '').length,
      themesPluginDetected: themesPresent,
      canvas: canvasDebugSnapshot(),
      shell: {
        on: !!configController.config.shell,
        mounted: !!document.getElementById('lsb-shell'),
        boards: collectBoards().length,
        location: locationText(),
        timeline: !!document.getElementById('lsb-shell-timeline'),
        me: !!document.querySelector('#lsb-shell .sidebar-card.user-card'),
        extras: document.querySelectorAll('.lsb-shell-extras a').length,
        aside: document.querySelectorAll('#lsb-shell-aside .sidebar-card').length,
        spa: spaController.bound,
        windows: [],
        layoutKey: '',
        scrollBridge: !!contentController.bridge,
      },
    }))
    applyAll()
    return {}
  }
  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
