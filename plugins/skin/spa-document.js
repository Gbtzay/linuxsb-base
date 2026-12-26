// Validates and commits SPA documents; event and request ownership stays with the caller.
export function createSkinSpaDocumentController({ window, document, getConfig, findRouteOutlet, nativeLeftRails, lifecycle, applyHistory }) {
  const { canvasStopSidebarWatch, canvasRestoreSiteSidebar, canvasRestoreProfile, restoreDetachedNativeSidebars, canvasStagePersistentSiteCardOrigins, canvasRebindPersistentSiteCardOrigins, markNative, syncOnlineBoot } = lifecycle
  let contentEnterAlternate = false
  let freshOnlineRoster = false
  const nativeControls = [
    '.user-follow-action-marker', '.user-block-action-marker', '.user-privacy-item input[type="checkbox"]',
    '[data-resource-vote-recent]', '.red-packet-compose', '.red-packet-topup-form',
    '[data-jubaopen-publish-url]', '[data-jubaopen-reply]',
    '[data-node-icon-editor]', '[data-node-composer-root]',
    '[data-topic-management-locked]', '[data-topic-management-closed]',
    '[data-topic-management][data-topic-locked="1"]', '[data-topic-management][data-topic-closed="1"]',
    '[data-human-verification-unavailable]', '[data-human-verification][data-human-refresh-failed]',
  ].join(', ')
  const HEAD_FIELDS = [
    ['link[rel="canonical"]', 'href', 'canonical'],
    ['meta[name="description"]', 'content', 'description'],
    ['meta[property="og:title"]', 'content', 'ogTitle'],
  ]
  const SPA_STATIC_PATHS = new Set(['/', '/index.php', '/topic_featured', '/hot_discussions', '/resource_vote_ranking', '/unread_topic_notice_footprint', '/topic_collections', '/topic_essence_review_list'])
  function requiresNativeLifecycle(root) {
    if (root?.matches?.(nativeControls) || root?.querySelector?.(nativeControls)) return true
    const verification = root?.matches?.('[data-human-verification]') || root?.querySelector?.('[data-human-verification]')
    return !!verification && !['ready', 'append', 'reset', 'register'].every((name) => typeof window.bbsHumanVerification?.[name] === 'function')
  }
  function socialListUrl(urlLike) {
    try {
      const url = new window.URL(urlLike, window.location.href)
      return ['/', '/index.php'].includes(url.pathname) && url.searchParams.get('sort') === 'following'
        && ['following', 'followers'].includes(url.searchParams.get('follow_view'))
    } catch { return false }
  }
  function canCommit(root, options = {}) {
    if (lifecycle.nativeListOwned?.() || requiresNativeLifecycle(document) || requiresNativeLifecycle(root)
      || socialListUrl(window.location.href) || socialListUrl(options.target?.href || options.target || window.location.href)) return false
    if (lifecycle.preparePersistentSiteCards?.() === true) return true
    const promotion = '.sidebar-promotions-card'
    return !root?.querySelector(`${promotion} [data-sidebar-promotions-ad-link], ${promotion}[data-sidebar-promotions-board], [data-lsb-canvas-site-origin="promotions"]`)
      && !document.querySelector(`${promotion} [data-sidebar-promotions-ad-link], ${promotion}[data-sidebar-promotions-board]`)
  }
  const containsTopicPostContent = (root) => {
    if (!root) return false
    const cl = root.classList
    if (cl && ((root.tagName === 'UL' && cl.contains('topic-post-list')) || (root.tagName === 'LI' && cl.contains('post-entry')))) return true
    if (typeof root.getElementsByClassName === 'function') {
      const posts = root.getElementsByClassName('post-entry')
      for (let i = 0; i < posts.length; i++) if (posts[i].tagName === 'LI') return true
      const lists = root.getElementsByClassName('topic-post-list')
      for (let i = 0; i < lists.length; i++) if (lists[i].tagName === 'UL') return true
      return false
    }
    return !!root.querySelector?.('ul.topic-post-list, li.post-entry')
  }
  function hideNativeSidebars(root) {
    if (!root?.querySelectorAll) return
    for (const el of root.querySelectorAll('aside.sidebar, [data-slot~="sidebar.stack"]')) {
      if (el.id !== 'mobile-menu-drawer' && !el.classList.contains('mobile-menu-drawer')) el.classList.add('lsb-native-sidebar-hidden')
    }
    for (const el of nativeLeftRails(root)) el.classList.add('lsb-native-left-hidden')
  }
  function topicSpaUrl(urlLike) {
    if (!getConfig().shell || getConfig().topicSpa !== true) return null
    let url
    try { url = new URL(urlLike, window.location.href) } catch { return null }
    if (url.origin !== window.location.origin) return null
    const match = (url.pathname.replace(/\/{2,}/g, '/') || '/').match(/^\/topic\/([1-9]\d*)\/?$/)
    return match && Number.isSafeInteger(Number(match[1])) ? url : null
  }
  function isSpaUrl(urlLike) {
    if (!getConfig().shell || lifecycle.nativeListOwned?.() || requiresNativeLifecycle(document)
      || socialListUrl(window.location.href) || socialListUrl(urlLike)) return false
    let url
    try { url = new URL(urlLike, window.location.href) } catch { return false }
    if (url.origin !== window.location.origin) return false
    const path = url.pathname.replace(/\/{2,}/g, '/') || '/'
    const cleanPath = path.length > 1 ? path.replace(/\/+$/, '') : path
    if (topicSpaUrl(url.href)) return true
    if (/^\/topic(?:\/|$)/.test(path) || /^\/topic_collection\/\d+\/?$/.test(path)) return false
    const node = path.match(/^\/node\/([1-9]\d*)\/?$/)
    if (node) return Number.isSafeInteger(Number(node[1]))
    return SPA_STATIC_PATHS.has(cleanPath) || /^\/(?:nodes\/?$|forum\/\d+|category\/\d+)/.test(path)
  }
  function viewCacheKey(href) {
    const u = new URL(href, window.location.href)
    let path = u.pathname.replace(/\/{2,}/g, '/') || '/'
    return (path === '/index.php' ? '/' : path) + u.search
  }
  const snapshotOutletAttrs = (el) => el instanceof window.Element ? [...el.attributes].map((a) => [a.name, a.value]) : []
  function routeHeadSnapshot(source = document) {
    const read = (sel, attr) => source.querySelector(sel)?.getAttribute(attr) ?? null
    return {
      title: source.title || '',
      canonical: read('link[rel="canonical"]', 'href'),
      description: read('meta[name="description"]', 'content'),
      ogTitle: read('meta[property="og:title"]', 'content'),
    }
  }
  function applyRouteHeadSnapshot(snapshot) {
    if (!snapshot) return
    document.title = String(snapshot.title || '')
    for (const [sel, attr, key] of HEAD_FIELDS) {
      const node = document.querySelector(sel)
      if (!node) continue
      const value = snapshot[key]
      if (value == null) node.removeAttribute(attr)
      else node.setAttribute(attr, String(value))
    }
  }
  function markRouteContentEnter(outlet) {
    if (!outlet) return
    contentEnterAlternate = !contentEnterAlternate
    outlet.setAttribute('data-lsb-route-content-enter', contentEnterAlternate ? 'a' : 'b')
  }
  function applyView(entry, outlet) {
    if (!outlet || !entry?.frag) return
    freshOnlineRoster = false
    canvasRestoreSiteSidebar(); canvasRestoreProfile(); restoreDetachedNativeSidebars()
    if (entry.attrs) {
      const attrs = new Map(entry.attrs.filter(([name]) => !name.startsWith('data-lsb-')))
      for (const name of outlet.getAttributeNames()) if (!attrs.has(name)) outlet.removeAttribute(name)
      for (const [name, value] of attrs) if (outlet.getAttribute(name) !== value) outlet.setAttribute(name, value)
    }
    outlet.replaceChildren(entry.frag)
    canvasRebindPersistentSiteCardOrigins(outlet)
    outlet.setAttribute('tabindex', '-1')
    markRouteContentEnter(outlet)
    if (entry.head) applyRouteHeadSnapshot(entry.head)
    else if (entry.title) document.title = entry.title
    outlet.removeAttribute('aria-busy')
    markNative(true)
  }
  function parseOutletFrag(html) {
    const pageDoc = html instanceof window.Document ? html : new window.DOMParser().parseFromString(html, 'text/html')
    const remote = findRouteOutlet(pageDoc)
    if (!remote) return null
    remote.querySelectorAll('script').forEach((node) => node.remove())
    hideNativeSidebars(remote)
    canvasStagePersistentSiteCardOrigins(remote)
    const frag = document.createDocumentFragment()
    for (const node of [...remote.childNodes]) frag.appendChild(document.importNode(node, true))
    canvasRebindPersistentSiteCardOrigins(frag)
    return { frag, title: pageDoc.title || '', head: routeHeadSnapshot(pageDoc), attrs: snapshotOutletAttrs(remote) }
  }
  function topicResponseMatches(pageDoc, finalUrl) {
    const target = topicSpaUrl(finalUrl)
    if (!target) return true
    const targetId = Number((target.pathname.match(/^\/topic\/(\d+)/) || [])[1])
    if (!Number.isSafeInteger(targetId) || targetId <= 0) return false
    const canonical = pageDoc.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''
    if (!canonical) return false
    let canonicalUrl
    try { canonicalUrl = new URL(canonical, finalUrl) } catch { return false }
    const canonicalTopic = topicSpaUrl(canonicalUrl.href)
    if (!canonicalTopic || Number((canonicalTopic.pathname.match(/^\/topic\/(\d+)/) || [])[1]) !== targetId) return false
    const remote = findRouteOutlet(pageDoc)
    const list = remote?.querySelector('ul.topic-post-list')
    return !!remote && !!list && !!list.querySelectorAll('li.post-entry:not(.reply-pin-duplicate)')?.length
  }
  function commitRoute(pageDoc, remoteOutlet, targetUrl, historyMode) {
    const outlet = findRouteOutlet()
    if (!outlet || !remoteOutlet) throw new Error('no outlet')
    markNative(true)
    canvasStopSidebarWatch(); canvasRestoreSiteSidebar(); canvasRestoreProfile(); restoreDetachedNativeSidebars()
    remoteOutlet.querySelectorAll('script').forEach((node) => node.remove())
    hideNativeSidebars(remoteOutlet)
    canvasStagePersistentSiteCardOrigins(remoteOutlet)
    const kids = [...remoteOutlet.childNodes].map((node) => document.importNode(node, true))
    applyHistory(targetUrl, historyMode)
    applyRouteHeadSnapshot(routeHeadSnapshot(pageDoc))
    for (const attr of [...outlet.attributes]) {
      if (!attr.name.startsWith('data-lsb-') && attr.name !== 'aria-busy') outlet.removeAttribute(attr.name)
    }
    for (const attr of [...remoteOutlet.attributes]) { if (!attr.name.startsWith('data-lsb-')) outlet.setAttribute(attr.name, attr.value) }
    outlet.replaceChildren(...kids)
    freshOnlineRoster = syncOnlineBoot(pageDoc) === true
    canvasRebindPersistentSiteCardOrigins(outlet)
    outlet.setAttribute('tabindex', '-1')
    markRouteContentEnter(outlet)
    outlet.removeAttribute('aria-busy')
    markNative(true)
  }
  return {
    topicUrl: topicSpaUrl, accepts: isSpaUrl, cacheKey: viewCacheKey,
    containsTopicPostContent, snapshotOutletAttrs, captureHead: () => routeHeadSnapshot(document),
    parse: parseOutletFrag, matchesTopic: topicResponseMatches, canCommit, commit: commitRoute, applyView,
    get freshOnlineRoster() { return freshOnlineRoster },
  }
}
