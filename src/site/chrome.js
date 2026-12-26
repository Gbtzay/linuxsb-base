import { num, text, idFrom } from '../util.js'

const KNOWN_STATIC_ROUTES = Object.assign(Object.create(null), {
  '/profile': 'profile', '/topic_edit': 'topic_edit', '/daily_checkin': 'checkin', '/leaderboard': 'leaderboard',
  '/invite_center': 'invite', '/invite_code': 'invite', '/forum_list': 'forum_list', '/search': 'search',
  '/donate': 'donate', '/gacha': 'gacha', '/gacha_market': 'gacha_market', '/gacha_profile': 'gacha_profile',
  '/gacha_forge_center': 'gacha_forge', '/gacha_recycle_center': 'gacha_recycle', '/gacha_recipes': 'gacha_recipes',
  '/community_wallet': 'wallet', '/topic_featured': 'featured', '/hot_discussions': 'hot_discussions',
  '/resource_vote_ranking': 'resource_vote_ranking',
  '/unread_topic_notice_footprint': 'footprint', '/identity_center': 'identity', '/promotions': 'promotions',
  '/topic_essence_review_list': 'essence_review', '/color_scheme': 'color_scheme',
  '/home_keyword_filter_settings': 'keyword_filter', '/direct_messages': 'messages', '/user_block': 'user_block',
  '/login': 'login', '/register': 'register', '/runtime_info_plugins': 'site_plugins',
  '/daily_hot_topics_rss': 'hot_topics_rss', '/user_moderation': 'user_moderation', '/donate_feed': 'donate_feed',
})

function hasClassToken(cn, tok) {
  if (typeof cn !== 'string') return false
  const len = tok.length
  if (cn.length < len) return false
  let pos = cn.indexOf(tok)
  while (pos !== -1) {
    if ((pos === 0 || cn.charCodeAt(pos - 1) <= 32) && (pos + len === cn.length || cn.charCodeAt(pos + len) <= 32)) return true
    pos = cn.indexOf(tok, pos + 1)
  }
  return false
}

function parseTrailingUint(path, prefixLen) {
  const len = path.length
  if (len <= prefixLen) return -1
  let acc = 0
  for (let i = prefixLen; i < len; i++) {
    const d = path.charCodeAt(i) - 48
    if (d < 0 || d > 9) return -1
    acc = acc * 10 + d
  }
  return len - prefixLen <= 15 ? acc : Number(path.slice(prefixLen))
}

function makeQueryReader(search) {
  if (!search || search.length <= 1) return () => null
  let usp = null
  return (key) => {
    if (usp !== null) return usp.get(key)
    const kLen = key.length
    let pos = search.charCodeAt(0) === 63 ? 1 : 0
    const len = search.length
    while (pos <= len) {
      let amp = search.indexOf('&', pos)
      if (amp === -1) amp = len
      const eq = search.indexOf('=', pos)
      const nameEnd = eq !== -1 && eq < amp ? eq : amp
      if (nameEnd - pos === kLen && search.startsWith(key, pos)) {
        if (eq === -1 || eq >= amp) return ''
        const val = search.slice(eq + 1, amp)
        if (val.indexOf('%') === -1 && val.indexOf('+') === -1) return val
        usp = new URLSearchParams(search)
        return usp.get(key)
      }
      if (amp === len) break
      pos = amp + 1
    }
    return null
  }
}

export function detectPage(loc = location) {
  let path = loc.pathname || '/'
  let end = path.length
  while (end > 0 && path.charCodeAt(end - 1) === 47) end--
  path = end === 0 ? '/' : (end === path.length ? path : path.slice(0, end))

  const staticType = KNOWN_STATIC_ROUTES[path]
  if (staticType !== undefined) return { type: staticType }

  const qp = makeQueryReader(loc.search)
  const pRaw = qp('p')
  const page = pRaw ? Number(pRaw) : 1

  if (path === '/' || path === '/index.php') {
    const query = qp('q')
    if (query != null && query.trim() !== '') return { type: 'search', query, field: qp('field') || 'title', page }
    return { type: 'home', page, sort: qp('sort') || 'post' }
  }

  const ch1 = path.charCodeAt(1)
  if (ch1 === 116) { // 't'
    if (path.startsWith('/topic/')) {
      const id = parseTrailingUint(path, 7)
      if (id >= 0) return { type: 'topic', id, page }
    } else if (path.startsWith('/topic_collection/')) {
      const id = parseTrailingUint(path, 18)
      if (id >= 0) return { type: 'collection', id }
    } else if (path === '/topic_collections') {
      return { type: 'collections', tab: qp('tab') || 'mine' }
    }
  } else if (ch1 === 102) { // 'f'
    if (path.startsWith('/forum/')) {
      const id = parseTrailingUint(path, 7)
      if (id >= 0) return { type: 'forum', id, page, sort: qp('sort') || 'comment' }
    } else if (path === '/forum_oauth_apps' && qp('view') === 'directory') {
      return { type: 'app_directory' }
    }
  } else if (ch1 === 117) { // 'u'
    if (path.startsWith('/user/')) {
      const id = parseTrailingUint(path, 6)
      if (id >= 0) return { type: 'user', id, tab: qp('tab') || 'topics' }
    }
  } else if (ch1 === 110) { // 'n'
    if (path === '/nodes') {
      const tab = qp('tab') || 'mine'
      return { type: 'nodes', tab: tab === 'everyone' ? 'popular' : tab, page }
    }
    if (path.startsWith('/node/')) {
      if (path.charCodeAt(6) >= 49 && path.charCodeAt(6) <= 57) {
        const id = parseTrailingUint(path, 6)
        if (id > 0 && Number.isSafeInteger(id)) return { type: 'node', id, sort: qp('sort') || 'comment', page }
      }
    } else if (path.startsWith('/notify/')) {
      const id = parseTrailingUint(path, 8)
      if (id >= 0) return { type: 'notify', id }
    }
  } else if (ch1 === 99 && path.startsWith('/content_report/')) { // 'c'
    const id = parseTrailingUint(path, 16)
    if (id >= 0) return { type: 'report', id }
  }
  return { type: 'unknown', path }
}

/** CSRF token：取页面内首个 _csrf 隐藏域 */
export function readCsrf(doc = document) {
  const forms = doc?.forms
  if (forms && forms.length) {
    for (let i = 0; i < forms.length; i++) {
      const el = forms[i].elements?.['_csrf']
      if (!el) continue
      if (el.tagName === 'INPUT') return el.value ?? null
      if (el.length) {
        for (let j = 0; j < el.length; j++) if (el[j].tagName === 'INPUT') return el[j].value ?? null
      }
    }
  }
  return doc?.querySelector?.('input[name="_csrf"]')?.value ?? null
}

const MY_MENU_RE = /^我的(主题|回帖|收藏|通知|积分|称号)/

/** 当前登录用户（按可靠性分层探测，他人主页不把被访问者当自己） */
export function readCurrentUser(doc = document) {
  const uidOf = (a) => (a ? idFrom(a.getAttribute('href'), 'user') : null)
  let myUid = null
  let fallbackB = null
  const inspectLinks = (links) => {
    for (let i = 0; i < links.length; i++) {
      const a = links[i]
      const href = a.getAttribute('href')
      if (!href || href.indexOf('/user/') === -1) continue
      const fc = a.firstChild
      const rawText = fc && fc.nodeType === 3 && !fc.nextSibling ? fc.nodeValue : a.textContent
      if (!rawText || rawText.indexOf('我的') === -1) continue
      const s = text(a)
      if (s === '我的主页') {
        const uid = uidOf(a)
        if (uid != null) { myUid = uid; return true }
      } else if (fallbackB == null && MY_MENU_RE.test(s)) {
        fallbackB = uidOf(a)
      }
    }
    return false
  }
  try {
    // Fast path: check #mobile-menu-drawer (~15 links) & .user-links (~5 links) before scanning full document
    const drawer = doc.getElementById?.('mobile-menu-drawer')
    let found = drawer ? inspectLinks(drawer.getElementsByTagName('a')) : false
    if (!found && doc.getElementsByClassName) {
      const userLinks = doc.getElementsByClassName('user-links')
      for (let i = 0; i < userLinks.length && !found; i++) found = inspectLinks(userLinks[i].getElementsByTagName('a'))
    }
    if (!found && fallbackB == null) {
      inspectLinks(doc.querySelectorAll('a[href*="/user/"]'))
    }
    if (myUid == null) myUid = fallbackB
  } catch { myUid = null }

  let card = null
  if (doc.getElementsByClassName) {
    const cards = doc.getElementsByClassName('user-card')
    for (let i = 0; i < cards.length; i++) {
      if (hasClassToken(cards[i].className, 'sidebar-card')) { card = cards[i]; break }
    }
  } else {
    card = doc.querySelector('.sidebar-card.user-card')
  }

  let cardLink = null
  if (card) {
    if (card.getElementsByClassName) {
      const names = card.getElementsByClassName('user-name')
      for (let i = 0; i < names.length; i++) if (names[i].tagName === 'A') { cardLink = names[i]; break }
    } else {
      cardLink = card.querySelector('a.user-name')
    }
  }

  if (myUid == null) {
    try {
      if (doc.querySelector('a[href="/profile"], a.btn-post[href="/topic_edit"], a[href="/daily_checkin"]')) {
        myUid = uidOf(cardLink)
      }
    } catch { /* ignore */ }
  }

  const isSelf = myUid != null && uidOf(cardLink) === myUid
  const rankEl = card ? (card.getElementsByClassName ? card.getElementsByClassName('user-rank')[0] : card.querySelector('.user-rank')) : null
  const rank = text(rankEl)
  const sep = rank.indexOf('·')
  const avatarEl = isSelf && card ? (card.getElementsByClassName ? card.getElementsByClassName('avatar-img')[0] : card.querySelector('.avatar-img')) : null
  return {
    guest: myUid == null,
    uid: myUid,
    name: isSelf ? text(cardLink) : null,
    rank: isSelf ? rank : null,
    points: isSelf ? num(sep !== -1 ? rank.slice(sep + 1) : '') : null,
    group: isSelf ? (sep !== -1 ? rank.slice(0, sep) : rank).trim() || null : null,
    avatar: avatarEl ? avatarEl.getAttribute('src') || null : null,
  }
}

/** 原生导航里的版块清单（合并去重；左栏/侧栏/导航页带主题数） */
export function readForums(doc = document) {
  const out = new Map()
  const addNavLink = (a) => {
    const href = a.getAttribute('href')
    if (!href || !href.startsWith('/forum/')) return
    const id = idFrom(href, 'forum')
    if (id && !out.has(id)) out.set(id, { id, name: text(a) })
  }
  const addCountLink = (a) => {
    const href = a.getAttribute('href')
    if (!href || !href.startsWith('/forum/')) return
    const id = idFrom(href, 'forum')
    if (!id) return
    let nameEl = null, countEl = null
    const stack = [a]
    while (stack.length) {
      const parent = stack.pop()
      for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
        const cn = el.className
        if (typeof cn === 'string' && cn.length > 0 && cn.indexOf('forum-enhancements-') !== -1) {
          if (!nameEl && (hasClassToken(cn, 'forum-enhancements-left-name') || hasClassToken(cn, 'forum-enhancements-sidebar-name') || hasClassToken(cn, 'forum-enhancements-name'))) nameEl = el
          if (!countEl && (hasClassToken(cn, 'forum-enhancements-left-count') || hasClassToken(cn, 'forum-enhancements-sidebar-count') || hasClassToken(cn, 'forum-enhancements-count'))) countEl = el
        }
        if (el.firstElementChild) stack.push(el)
      }
    }
    const rec = out.get(id) || { id, name: nameEl ? text(nameEl) : text(a) }
    if (nameEl) rec.name = text(nameEl)
    if (countEl) {
      const n = num(text(countEl))
      if (Number.isFinite(n)) rec.topics = n
    }
    out.set(id, rec)
  }

  if (doc?.body && doc.body.nodeType === 1) {
    const scanContainer = (el, fn) => {
      if (!el) return
      const links = el.getElementsByTagName('a')
      for (let i = 0; i < links.length; i++) fn(links[i])
    }
    const navContainers = []
    const countContainers = []
    const directCountLinks = []
    const drawer = doc.getElementById?.('mobile-menu-drawer') || null
    const walk = (el) => {
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || tag === 'HEAD') return
      const cn = el.className
      if (typeof cn === 'string' && cn.length > 0) {
        if (tag === 'UL' && hasClassToken(cn, 'post-list')) return
        if (tag === 'LI' && hasClassToken(cn, 'post-item')) return
        if (cn.indexOf('forum-') !== -1) {
          if (hasClassToken(cn, 'forum-nav') || hasClassToken(cn, 'forum-more-region')) { navContainers.push(el); return }
          if (hasClassToken(cn, 'forum-enhancements-left-navigation') || hasClassToken(cn, 'forum-enhancements-sidebar-list')) { countContainers.push(el); return }
          if (tag === 'A' && hasClassToken(cn, 'forum-enhancements-link')) { directCountLinks.push(el); return }
        }
      }
      if (el === drawer) return
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(doc.body)
    for (let i = 0; i < navContainers.length; i++) scanContainer(navContainers[i], addNavLink)
    scanContainer(drawer, addNavLink)
    for (let i = 0; i < countContainers.length; i++) scanContainer(countContainers[i], addCountLink)
    for (let i = 0; i < directCountLinks.length; i++) addCountLink(directCountLinks[i])
  } else {
    const navSel = '.forum-nav a[href^="/forum/"], #mobile-menu-drawer a[href^="/forum/"], .forum-more-region a[href^="/forum/"]'
    for (const a of doc.querySelectorAll(navSel)) addNavLink(a)
    const cntSel = '.forum-enhancements-left-navigation a[href^="/forum/"], .forum-enhancements-sidebar-list a[href^="/forum/"], a.forum-enhancements-link[href^="/forum/"]'
    for (const a of doc.querySelectorAll(cntSel)) addCountLink(a)
  }

  return [...out.values()].sort((a, b) => a.id - b.id)
}
