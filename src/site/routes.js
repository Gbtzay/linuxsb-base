export const USER_TABS = ['topics', 'replies', 'attachments', 'notifications', 'points_rewards', 'favorites']
const NODE_TABS = ['topics', 'mine', 'followed', 'popular', 'recommended', 'latest']
const NODE_SORTS = ['comment', 'new', 'joined', 'hot']

const posInt = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0 }
const querySuffix = (entries) => {
  const q = new URLSearchParams()
  for (const [k, v] of entries) if (v != null && v !== '') q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}

export const ROUTES = {
  home: '/',
  homeSorted: (sort = 'post', p = 1) => `/index.php?sort=${sort}${p > 1 ? `&p=${p}` : ''}`,
  forum: (id, { sort, p } = {}) => `/forum/${id}${querySuffix([['sort', sort || null], ['p', p > 1 ? p : null]])}`,
  topic: (id, p = 1) => `/topic/${id}${p > 1 ? `?p=${p}` : ''}`,
  topicReply: (topicId, postId) => {
    const topic = posInt(topicId), post = posInt(postId)
    if (!topic || !post) throw new Error('主题或回帖路由 ID 无效')
    return `/topic/${topic}?replyid=${post}`
  },
  user: (id, tab, p = 1) => {
    const uid = posInt(id), page = posInt(p)
    if (!uid || !page) throw new Error('用户路由 ID 或页码无效')
    if (tab != null && !USER_TABS.includes(String(tab))) throw new Error('用户路由 tab 无效')
    return `/user/${uid}${querySuffix([['tab', tab], ['p', page > 1 ? page : null]])}`
  },
  forumList: '/forum_list', profile: '/profile', topicEdit: '/topic_edit', search: '/search',
  searchResults: (query, field, p = 1) => {
    const q = String(query || '').trim(), page = posInt(p)
    if (!q || !['title', 'body', 'reply'].includes(String(field))) throw new Error('搜索结果路由参数无效')
    if (!page) throw new Error('搜索结果页码无效')
    return `/index.php${querySuffix([['q', q], ['field', field], ['p', page > 1 ? page : null]])}`
  },
  checkin: '/daily_checkin',
  leaderboard: (type = 'points') => `/leaderboard?type=${type}`,
  invite: '/invite_center', inviteLegacy: '/invite_code',
  gacha: '/gacha', gachaMarket: '/gacha_market', gachaProfile: '/gacha_profile',
  gachaForge: '/gacha_forge_center', gachaRecycle: '/gacha_recycle_center', gachaRecipes: '/gacha_recipes',
  wallet: '/community_wallet', featured: '/topic_featured', hotDiscussions: '/hot_discussions',
  resourceVoteRanking: '/resource_vote_ranking',
  footprint: '/unread_topic_notice_footprint', collections: '/topic_collections',
  collection: (id) => `/topic_collection/${id}`,
  nodes: (tab, p = 1) => {
    const page = posInt(p)
    const key = tab === 'everyone' ? 'popular' : tab == null ? null : String(tab)
    if (!page || (key != null && !NODE_TABS.includes(key))) throw new Error('节点目录 tab 或页码无效')
    return `/nodes${querySuffix([['tab', key], ['p', page > 1 ? page : null]])}`
  },
  node: (id, { sort, p = 1 } = {}) => {
    const nodeId = posInt(id), page = posInt(p)
    if (!nodeId || !page) throw new Error('节点路由 ID 或页码无效')
    if (sort != null && !NODE_SORTS.includes(String(sort))) throw new Error('节点路由排序无效')
    return `/node/${nodeId}${querySuffix([['sort', sort], ['p', page > 1 ? page : null]])}`
  },
  identity: '/identity_center', promotions: '/promotions', essenceReview: '/topic_essence_review_list',
  colorScheme: '/color_scheme', keywordFilter: '/home_keyword_filter_settings', messages: '/direct_messages',
  userBlock: '/user_block', login: '/login', register: '/register', sitePlugins: '/runtime_info_plugins',
  dailyHotTopicsRss: '/daily_hot_topics_rss', userModeration: '/user_moderation',
  donate: (topicId) => `/donate${topicId ? `?topic_id=${topicId}` : ''}`,
  donateFeed: '/donate_feed',
  notify: (id) => `/notify/${id}`,
  report: (id) => `/content_report/${id}`,
  post: {
    reply: '/reply_edit', topic: '/topic_edit', favorite: '/topic_favorite', likeCoin: '/lsb_like_coin',
    attachment: '/attachment_upload', preview: '/nb_editor_preview', featured: '/topic_featured', search: '/search',
  },
}

export function listPages(root = document) {
  const doc = root?.nodeType === 9 ? root : root?.ownerDocument
  const baseHref = doc?.location?.href || doc?.defaultView?.location?.href || 'https://linux.sb/'
  let origin = 'https://linux.sb'
  try { origin = new URL(baseHref).origin } catch { /* fallback */ }
  const pages = new Set([1])
  for (const a of root?.querySelectorAll?.('.pagination a[href]') || []) {
    try {
      const url = new URL(a.getAttribute('href'), baseHref)
      if (url.origin !== origin) continue
      const page = posInt(url.searchParams.get('p'))
      if (page) pages.add(page)
    } catch { /* ignore invalid pagination href */ }
  }
  return [...pages].sort((a, b) => a - b)
}
