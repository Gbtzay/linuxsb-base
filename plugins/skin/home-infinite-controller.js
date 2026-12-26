// Owns homepage infinite loading, per-list records and route-aware cleanup.
export function createSkinHomeInfiniteController({ window, document, getConfig, request, cacheKey, containsTopicPostContent, getScrollRoot, nativeListOwned = () => false, nativeListConfig = () => null }) {
  let homeInf = null
  const homeInfRecords = new WeakMap()
  function isHomeInfPath(urlLike = window.location.href) {
    try {
      const url = new window.URL(urlLike, window.location.href)
      const path = url.pathname.replace(/\/{2,}/g, '/') || '/'
      if ((path !== '/' && path !== '/index.php') || url.searchParams.get('q')) return false
      return !(url.searchParams.get('sort') === 'following' && ['following', 'followers'].includes(url.searchParams.get('follow_view')))
    } catch { return false }
  }
  function homeInfEnabled() {
    if ((document.cookie.match(/(?:^|; )sb_infinite_scroll_enabled=([^;]*)/) || [])[1] === '0') return false
    return (nativeListConfig?.() || window.__sbInfiniteScrollConfig || window.__infiniteScrollConfig || {}).enabled !== false
  }
  function homeInfTopicKey(item) {
    if (!item || item.classList.contains('user-follow-user-item')) return ''
    const title = item.getElementsByClassName('post-title')[0]
    if (!title) return ''
    const anchor = title.tagName === 'A' && title.hasAttribute('href') ? title : title.getElementsByTagName('a')[0]
    const href = anchor?.getAttribute('href')
    if (!href) return ''
    const fast = href.match(/^\/topic\/([1-9]\d*)\/?$/)
    if (fast) return Number.isSafeInteger(Number(fast[1])) ? fast[1] : ''
    try {
      const url = new window.URL(href, window.location.href)
      const m = url.pathname.match(/^\/topic\/([1-9]\d*)\/?$/)
      return url.origin === window.location.origin && m && Number.isSafeInteger(Number(m[1])) ? m[1] : ''
    } catch { return '' }
  }
  function homeInfHasNext(root) {
    const pag = root?.classList?.contains('pagination-bar') ? root : (root?.getElementsByClassName?.('pagination-bar')?.[0] || root)
    if (!pag) return false
    const anchors = pag.getElementsByTagName ? pag.getElementsByTagName('a') : (pag.querySelectorAll?.('a') || [])
    const page = homeInf?.page || 1
    for (let i = 0; i < anchors.length; i++) {
      const txt = (anchors[i].textContent || '').trim()
      if (txt === '下一页' || parseInt(txt, 10) > page) return true
    }
    const spans = pag.getElementsByTagName ? pag.getElementsByTagName('span') : (pag.querySelectorAll?.('span') || [])
    for (let i = 0; i < spans.length; i++) {
      if (parseInt(spans[i].textContent, 10) > page) return true
    }
    return false
  }
  const rememberHomeInfState = (s) => { if (s?.list) homeInfRecords.set(s.list, { page: s.page, loaded: s.loaded, seen: s.seen, hasMore: s.hasMore }) }
  function unbindHomeInfiniteScroll() {
    if (!homeInf) return
    const state = homeInf
    rememberHomeInfState(state)
    for (const target of state.scrollTargets || [window]) target.removeEventListener?.('scroll', state.onScroll)
    if (state.scrollTimer) { window.clearTimeout(state.scrollTimer); state.scrollTimer = 0 }
    state.status?.remove()
    state.controller?.abort()
    const pag = state.pagination
    if (pag?.getAttribute('data-lsb-shell-inf') === '1') {
      if (!nativeListOwned()) {
        if (!state.paginationBefore.hidden) pag.classList.remove('sb-infinite-scroll-pagination-hidden')
        if (pag.getAttribute('aria-hidden') === 'true') {
          if (state.paginationBefore.aria === null) pag.removeAttribute('aria-hidden')
          else pag.setAttribute('aria-hidden', state.paginationBefore.aria)
        }
      }
      if (state.paginationBefore.marker === null) pag.removeAttribute('data-lsb-shell-inf')
      else pag.setAttribute('data-lsb-shell-inf', state.paginationBefore.marker)
    }
    homeInf = null
  }
  function findHomeChrome() {
    let list = null, pagination = null
    if (!document.body) return { list, pagination }
    const walk = (el) => {
      if (list && pagination) return
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
      const cl = el.classList
      if (!pagination && cl.contains('pagination-bar')) pagination = el
      if (!list && cl.contains('main-panel')) {
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          if (c.tagName === 'UL' && c.classList.contains('post-list')
            && !c.classList.contains('topic-post-list') && !c.classList.contains('node-node-list')) {
            list = c
            break
          }
        }
      }
      if (tag === 'UL' && cl.contains('post-list')) return
      if (tag === 'LI' && cl.contains('post-item')) return
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(document.body)
    return { list, pagination }
  }
  function findHomeList() { return findHomeChrome().list }
  function homeInfStateActive(state) {
    if (!state || homeInf !== state || !isHomeInfPath() || nativeListOwned()) return false
    try {
      const { list, pagination } = findHomeChrome()
      return state.routeKey === cacheKey(window.location.href) && state.list?.isConnected && state.list === list
        && state.pagination?.isConnected && state.pagination === pagination
    } catch { return false }
  }
  function hideHomePagination(pag) {
    if (!(pag instanceof window.Element)) return
    pag.classList.add('sb-infinite-scroll-pagination-hidden')
    pag.setAttribute('aria-hidden', 'true')
    pag.setAttribute('data-lsb-shell-inf', '1')
  }
  function setHomeInfStatus(kind, text) {
    if (!homeInf?.pagination?.parentNode) return
    homeInf.status?.remove()
    if (!kind) { homeInf.status = null; return }
    const el = document.createElement('div')
    el.className = kind === 'end' ? 'infinite-scroll-end' : 'infinite-scroll-loader'
    el.setAttribute('data-lsb-inf-status', kind)
    el.textContent = text
    homeInf.pagination.parentNode.insertBefore(el, homeInf.pagination)
    homeInf.status = el
  }
  async function loadHomeInfPage() {
    const state = homeInf
    if (!homeInfStateActive(state) || state.loading || !state.hasMore) return
    state.loading = true
    setHomeInfStatus('loading', '加载中...')
    let next = state.page + 1
    while (state.loaded[next]) next += 1
    const url = new window.URL(window.location.href)
    url.searchParams.set('p', String(next))
    try {
      const res = await request(`${url.pathname}${url.search}`, { queue: false, timeout: 15000, retry: 0, ...(state.controller?.signal ? { signal: state.controller.signal } : {}) })
      if (!homeInfStateActive(state)) return
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const doc = new window.DOMParser().parseFromString(res.text, 'text/html')
      const remoteList = doc.querySelector('.main-panel > ul.post-list, ul.post-list')
      const items = remoteList ? [...remoteList.children].filter((item) => item.matches?.('.post-item') && !item.classList.contains('post-entry') && homeInfTopicKey(item)) : []
      if (!items.length) { state.hasMore = false; rememberHomeInfState(state); setHomeInfStatus('end', '没有更多内容了'); return }
      for (const item of state.list.children) {
        if (!item.matches?.('.post-item')) continue
        const key = homeInfTopicKey(item)
        if (key) state.seen[key] = true
      }
      const fresh = []
      for (const item of items) {
        const key = homeInfTopicKey(item)
        if (key && state.seen[key]) continue
        if (key) state.seen[key] = true
        fresh.push(document.importNode(item, true))
      }
      if (fresh.length) state.list.append(...fresh)
      const pagHtml = doc.querySelector('.pagination-bar')?.innerHTML
      if (pagHtml) state.pagination.innerHTML = pagHtml
      hideHomePagination(state.pagination)
      state.loaded[next] = true
      state.page = Math.max(state.page, next)
      if (!homeInfHasNext(doc)) { state.hasMore = false; setHomeInfStatus('end', '没有更多内容了') }
      else setHomeInfStatus(null)
      rememberHomeInfState(state)
      document.dispatchEvent(new window.CustomEvent('sb:topic-list-updated', { detail: { list: state.list, items: fresh, page: next, source: 'lsb_shell' } }))
    } catch { if (homeInf === state) setHomeInfStatus('end', '加载失败，继续滚动或点分页重试') } finally { if (homeInf === state) state.loading = false }
  }
  function bindHomeInfiniteScroll(list, pagination, precomputedSeen = null) {
    const paginationBefore = {
      hidden: pagination.classList.contains('sb-infinite-scroll-pagination-hidden'),
      aria: pagination.getAttribute('aria-hidden'),
      marker: pagination.getAttribute('data-lsb-shell-inf'),
    }
    const prior = homeInfRecords.get(list)
    const seen = prior?.seen || precomputedSeen || {}
    if (!prior && !precomputedSeen) {
      for (let item = list.firstElementChild; item; item = item.nextElementSibling) {
        if (item.classList.contains('post-item')) { const key = homeInfTopicKey(item); if (key) seen[key] = true }
      }
    }
    const pageFromUrl = parseInt(new window.URL(window.location.href).searchParams.get('p'), 10) || 1
    const loaded = prior?.loaded || {}
    loaded[pageFromUrl] = true
    const scrollRoot = getScrollRoot()
    const scrollTargets = scrollRoot ? [scrollRoot, window] : [window]
    const onScroll = () => {
      if (!homeInfStateActive(homeInf) || homeInf.loading || !homeInf.hasMore || homeInf.scrollTimer) return
      homeInf.scrollTimer = window.setTimeout(() => {
        if (homeInf) homeInf.scrollTimer = 0
        if (!homeInfStateActive(homeInf) || homeInf.list !== list) return
        const root = homeInf.scrollRoot instanceof window.Element ? homeInf.scrollRoot : null
        const rootRect = root?.getBoundingClientRect?.()
        const viewportBottom = root ? (Number(rootRect?.bottom) || Number(rootRect?.top || 0) + Number(root.clientHeight || 0)) : (window.innerHeight || 0)
        if (list.getBoundingClientRect().bottom - viewportBottom <= 100) void loadHomeInfPage()
      }, 80)
    }
    hideHomePagination(pagination)
    homeInf = {
      list, pagination, paginationBefore, routeKey: cacheKey(window.location.href), seen, loaded,
      page: Math.max(pageFromUrl, Number(prior?.page) || pageFromUrl), loading: false,
      hasMore: prior ? prior.hasMore : homeInfHasNext(pagination), onScroll, scrollRoot, scrollTargets,
      scrollTimer: 0, status: null, lastChildCount: list.childElementCount,
      controller: typeof window.AbortController === 'function' ? new window.AbortController() : null,
    }
    rememberHomeInfState(homeInf)
    if (!homeInf.hasMore) { setHomeInfStatus('end', '没有更多内容了'); return }
    for (const target of scrollTargets) target.addEventListener?.('scroll', onScroll, { passive: true })
  }
  function syncHomeInfiniteScroll() {
    if (!getConfig().shell || !isHomeInfPath() || !homeInfEnabled() || nativeListOwned()) { unbindHomeInfiniteScroll(); return }
    const { list, pagination } = findHomeChrome()
    if (!list || !pagination) { unbindHomeInfiniteScroll(); return }
    const routeKey = cacheKey(window.location.href)
    const scrollRoot = getScrollRoot()
    const sameBinding = homeInf?.list === list && homeInf.pagination === pagination && homeInf.routeKey === routeKey && homeInf.scrollRoot === scrollRoot
    if (sameBinding && homeInf.lastChildCount === list.childElementCount) return
    if (containsTopicPostContent(list)) { unbindHomeInfiniteScroll(); return }
    const precomputedSeen = {}
    for (let item = list.firstElementChild; item; item = item.nextElementSibling) {
      if (!item.classList.contains('post-item')) continue
      const key = homeInfTopicKey(item)
      if (!key) { unbindHomeInfiniteScroll(); return }
      precomputedSeen[key] = true
    }
    if (sameBinding) { homeInf.lastChildCount = list.childElementCount; return }
    unbindHomeInfiniteScroll()
    if (pagination.classList.contains('sb-infinite-scroll-pagination-hidden') && !pagination.hasAttribute('data-lsb-shell-inf')
      && (nativeListConfig?.() || window.__sbInfiniteScrollConfig || window.__infiniteScrollConfig)?.enabled === true) return
    bindHomeInfiniteScroll(list, pagination, precomputedSeen)
  }
  return { sync: syncHomeInfiniteScroll, unbind: unbindHomeInfiniteScroll }
}
