/** 双界面的导航数据；每次读取当前路由、站点目录与 DOM，渲染和生命周期由调用方管理。 */
export function createSkinNavigation({ document, getPage, getForums, readForums, getLocation, store, homeSorted }) {
  const appDirectory = '/forum_oauth_apps?view=directory'
  const TYPE_LABELS = {
    identity: '认证中心', promotions: '我的广告', app_directory: '应用广场', messages: '我的私信',
    user_block: '屏蔽名单', login: '登录', register: '注册', site_plugins: '站点插件',
    hot_topics_rss: '每日热帖', user_moderation: '用户审核', donate_feed: '打赏动态', essence_review: '申精',
    topic: 'LINUX SB', user: '用户', featured: '精华', hot_discussions: '热议', resource_vote_ranking: '优选', footprint: '足迹',
    gacha: '称号抽取', gacha_market: '称号交易', gacha_profile: '我的称号', wallet: '我的烧饼', invite: '邀请中心', search: '站内搜索',
  }
  const PATH_LABELS = {
    '/identity_center': '认证中心', '/promotions': '我的广告', '/direct_messages': '我的私信',
    '/user_block': '屏蔽名单', '/login': '登录', '/register': '注册', '/runtime_info_plugins': '站点插件',
    '/daily_hot_topics_rss': '每日热帖', '/user_moderation': '用户审核', '/donate_feed': '打赏动态',
    '/topic_essence_review_list': '申精', '/hot_discussions': '热议', '/resource_vote_ranking': '优选', '/search': '站内搜索',
  }
  const NODE_TABS = { topics: '节点主题', mine: '我的节点', followed: '管理的节点', popular: '热门节点', everyone: '热门节点', recommended: '推荐节点', latest: '最新节点' }
  const HOME_SORTS = { lucky: '抽奖', card: '发卡', red_packet: '红包', comment: '新评论' }
  function collectBoards() {
    const snapshotForums = getForums() || []
    const forums = snapshotForums.length ? snapshotForums : readForums?.(document) || []
    const cached = store.get('boardCounts') || {}
    const live = {}
    for (const f of forums) if (Number.isFinite(f.topics)) live[f.id] = f.topics
    const counts = { ...cached, ...live }
    if (Object.keys(live).some((id) => cached[id] !== live[id])) store.set('boardCounts', counts)
    if (forums.length) return forums.map((f) => ({ href: `/forum/${f.id}`, label: f.name, count: counts[f.id] }))
    const seen = new Set(), out = []
    for (const a of document.querySelectorAll('.forum-nav a[href^="/forum/"]')) {
      const href = a.getAttribute('href')
      if (!href || seen.has(href)) continue
      seen.add(href)
      out.push({ href, label: (a.textContent || '').trim(), count: counts[Number((href.match(/\/forum\/(\d+)/) || [])[1])] })
    }
    return out
  }
  const pagePath = () => { try { return getLocation().pathname.replace(/\/+$/, '') || '/' } catch { return '' } }
  const queryParam = (key) => { try { return new URL(getLocation().href).searchParams.get(key) } catch { return null } }
  const homeSort = () => queryParam('sort') ?? getPage()?.sort ?? 'comment'
  function locationText() {
    const p = getPage() || {}, path = pagePath(), type = p.type
    if (type === 'nodes' || path === '/nodes') return NODE_TABS[queryParam('tab') || p.tab || 'mine'] || '节点'
    if (type === 'node' || /^\/node\/\d+$/.test(path)) return (document.querySelector('h1.post-content-title, h1')?.textContent || '').trim() || '节点'
    if (type === 'collections' || path === '/topic_collections') {
      const tab = (type === 'collections' ? p.tab : null) ?? queryParam('tab')
      return !tab || tab === 'mine' ? '我的淘帖' : '淘帖中心'
    }
    if (type === 'collection' || /^\/topic_collection\/\d+$/.test(path)) return (document.querySelector('h1.post-content-title, h1')?.textContent || '').trim() || '淘帖'
    if (type === 'search' || ((path === '/' || path === '/index.php') && (queryParam('q') || '').trim())) return '站内搜索'
    if ((type === 'home' || path === '/' || path === '/index.php') && (path === '/' || path === '/index.php')) {
      const sort = homeSort()
      if (sort === 'following') return { topics: '关注帖子', following: '关注用户', followers: '粉丝' }[queryParam('follow_view')] || '我的关注'
      return HOME_SORTS[sort] || '新帖子'
    }
    if (type === 'forum') return (getForums() || []).find((x) => x.id === p.id)?.name || '版块'
    return TYPE_LABELS[type] || PATH_LABELS[path] || 'LINUX SB'
  }
  function isActiveHref(href) {
    const p = getPage() || {}
    if (pagePath() === '/' || pagePath() === '/index.php') {
      if (href === '/' || href === '') return homeSort() === 'comment'
      try {
        const url = new URL(href, getLocation().href)
        if (url.origin !== getLocation().origin || !['/', '/index.php'].includes(url.pathname)) return false
        const sort = url.searchParams.get('sort')
        return (sort === 'post' || sort === 'following') && sort === homeSort()
      } catch { return false }
    }
    if (p.type === 'forum') return href === `/forum/${p.id}`
    return p.type === 'app_directory' && href === appDirectory
  }
  function canvasPageType() {
    const type = String(getPage()?.type || '')
    if (['home', 'forum', 'topic', 'user', 'settings'].includes(type)) return type
    const path = pagePath()
    if (path === '/' || path === '/index.php') return 'home'
    if (/^\/(?:forum|category)\/\d+/.test(path)) return 'forum'
    if (/^\/topic\/\d+/.test(path)) return 'topic'
    if (/^\/user(?:\/|$)/.test(path)) return 'user'
    return /settings|preferences|config/i.test(path) ? 'settings' : 'page'
  }
  const siteEntries = () => [
    { href: '/', label: '全部主题', group: '站点' },
    { href: homeSorted('post'), label: '新帖子', group: '站点' },
    { href: homeSorted('following'), label: '我的关注', group: '站点' },
    { href: appDirectory, label: '应用广场', group: '站点' },
  ]
  function findFavoriteHref() {
    const check = (root) => {
      for (const a of root.getElementsByTagName('a')) {
        const href = a.getAttribute('href')
        if (href && href.includes('favorites')) return href
      }
      return ''
    }
    for (const card of document.getElementsByClassName('user-card')) {
      const hit = check(card)
      if (hit) return hit
    }
    return check(document)
  }
  function navigationEntries() {
    const loc = getLocation()
    const currentHref = `${loc.pathname}${loc.search}${loc.hash}`
    const favoriteHref = findFavoriteHref()
    const search = document.getElementsByClassName('search-form')[0]
    const searchAction = search?.tagName === 'FORM' ? search.getAttribute('action') : ''
    const entries = [
      ...siteEntries(),
      ...(currentHref !== '/' ? [{ href: currentHref, label: '当前页面', group: '最近访问' }] : []),
      ...(favoriteHref ? [{ href: favoriteHref, label: '我的收藏', group: '收藏' }] : []),
      { href: searchAction || '/search', label: '站内搜索', group: '搜索' },
      ...collectBoards().slice(0, 80).map((item) => ({ href: item.href, label: item.label, group: '版块' })),
    ]
    const out = [], seen = new Set()
    for (const item of entries) { if (item?.href && item.label && !seen.has(item.href)) { seen.add(item.href); out.push(item) } }
    return out
  }
  return { collectBoards, pagePath, locationText, isActiveHref, canvasPageType, siteEntries, navigationEntries }
}
