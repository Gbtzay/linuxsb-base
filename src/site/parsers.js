import { num, text, idFrom } from '../util.js'
import { SEL } from './selectors.js'
import { ROUTES } from './routes.js'

const RED_PACKET_ENDED = /结束|已抢|抢完|已领|ended|expired/i
const VIRTUAL_CARD_ENDED = /结束|已结束|已发完|ended|expired/i
const COUNT_RE = /^\d[\d,]*$/
const WS_RUN = /\s+/g
const blobOf = (el) => el.className + ' ' + text(el)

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

const redPacketState = (els) => els.length ? (els.some((el) => hasClassToken(el.className, 'is-ended') || RED_PACKET_ENDED.test(blobOf(el))) ? 'ended' : 'live') : null
function virtualCardState(els) {
  if (!els.length) return null
  if (els.some((el) => hasClassToken(el.className, 'finished') || VIRTUAL_CARD_ENDED.test(blobOf(el)))) return 'ended'
  return els.some((el) => hasClassToken(el.className, 'active') || /发卡中|发放中/.test(text(el))) ? 'live' : 'ended'
}

function docBaseUrl(root) {
  const doc = root?.ownerDocument || root
  const href = doc?.location?.href || doc?.defaultView?.location?.href || ''
  try { return /^https?:\/\//i.test(href) ? new URL(href) : new URL('https://linux.sb/') } catch { return null }
}

function collectTextSkipping(root, skipFn) {
  let out = ''
  const walk = (node) => {
    for (let c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) out += c.nodeValue || ''
      else if (c.nodeType === 1 && !skipFn(c)) walk(c)
    }
  }
  walk(root)
  return out ? out.replace(WS_RUN, ' ').trim() : ''
}

function parseNodeIdFromHref(href, base) {
  if (!href) return 0
  if (href.startsWith('/node/')) {
    const len = href.length
    if (len <= 6) return 0
    const first = href.charCodeAt(6)
    if (first < 49 || first > 57) return 0
    let acc = first - 48
    for (let i = 7; i < len; i++) {
      const d = href.charCodeAt(i) - 48
      if (d < 0 || d > 9) return 0
      acc = acc * 10 + d
    }
    const id = len - 6 <= 15 ? acc : Number(href.slice(6))
    return Number.isSafeInteger(id) && id > 0 ? id : 0
  }
  try {
    const url = new URL(href, base)
    if (url.origin !== base.origin || url.search || url.hash) return 0
    const m = url.pathname.match(/^\/node\/([1-9]\d*)$/)
    const id = m ? Number(m[1]) : 0
    return Number.isSafeInteger(id) && id > 0 ? id : 0
  } catch { return 0 }
}

function skipNodeTagDecor(el) {
  const tag = el.tagName
  return tag === 'SVG' || tag === 'svg' || tag === 'IMG' || el.getAttribute('aria-hidden') === 'true'
}

function nodeAssociationsFromAnchors(anchors, base) {
  if (!base || !anchors?.length) return []
  const nodes = new Map()
  for (let i = 0; i < anchors.length; i++) {
    const anchor = anchors[i]
    const href = anchor.getAttribute('href')
    if (!href) continue
    const id = parseNodeIdFromHref(href, base)
    if (!id || nodes.has(id)) continue
    const name = anchor.firstElementChild ? collectTextSkipping(anchor, skipNodeTagDecor) : text(anchor)
    if (name) nodes.set(id, { id, name, url: `/node/${id}` })
  }
  return [...nodes.values()]
}

function nodeAssociations(root, selector) {
  const base = root ? docBaseUrl(root) : null
  if (!base) return []
  return nodeAssociationsFromAnchors(root.querySelectorAll(selector), base)
}

function isVoteRateBadge(el) { return hasClassToken(el.className, 'resource_vote-rate') }

export function readTopicTitle(heading) {
  if (!heading) return ''
  if (!heading.firstElementChild) return text(heading)
  if (heading.getElementsByClassName) {
    if (heading.getElementsByClassName('resource_vote-rate').length === 0) return text(heading)
  } else if (!heading.querySelector('.resource_vote-rate')) {
    return text(heading)
  }
  return collectTextSkipping(heading, isVoteRateBadge)
}

function parseListItemInternal(li, skipAncestorCheck) {
  const cn0 = li.className
  if (typeof cn0 === 'string') {
    if (hasClassToken(cn0, 'post-entry') || hasClassToken(cn0, 'topic-collections-collection-row') || hasClassToken(cn0, 'node-node-row')) return null
  } else {
    const cl = li.classList
    if (cl.contains('post-entry') || cl.contains('topic-collections-collection-row') || cl.contains('node-node-row')) return null
  }
  if (!skipAncestorCheck) {
    for (let p = li.parentElement; p; p = p.parentElement) if (hasClassToken(p.className, 'node-node-list')) return null
  }
  let titleA = null, avatarAuthorA = null, metaAuthorA = null, forumA = null, stamp = null, replies = null
  let pinned = hasClassToken(cn0, 'topic-pinned'), badges = null, redEls = null, vcEls = null, nodeTagsEl = null

  const walk = (parent, inAvatar, inMeta, inForumMeta) => {
    for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
      const tag = el.tagName
      if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'BR' || tag === 'HR') continue
      const cn = el.className
      const hasCls = typeof cn === 'string' && cn.length > 0
      if (tag === 'A') {
        if (!titleA && hasCls && hasClassToken(cn, 'post-title') && !hasClassToken(cn, 'post-author')) titleA = el
        if (inAvatar || inMeta || inForumMeta) {
          const href = el.getAttribute('href')
          if (href) {
            if (href.startsWith('/user/')) { if (inAvatar && !avatarAuthorA) avatarAuthorA = el; else if (inMeta && !metaAuthorA) metaAuthorA = el }
            else if (!forumA && (inForumMeta || inMeta) && href.startsWith('/forum/')) forumA = el
          }
        }
      } else if (tag === 'SPAN') {
        if (!stamp && el.hasAttribute('data-performance-time')) { stamp = el }
        else if (inMeta) {
          const fc = el.firstChild
          if (fc && fc.nodeType === 3 && !fc.nextSibling) {
            const raw = fc.nodeValue
            if (raw && raw.length > 0) {
              const t = raw.trim()
              if (t && t.charCodeAt(0) >= 48 && t.charCodeAt(0) <= 57 && COUNT_RE.test(t)) replies = num(t)
            }
          } else {
            const t = text(el)
            if (t && t.charCodeAt(0) >= 48 && t.charCodeAt(0) <= 57 && COUNT_RE.test(t)) replies = num(t)
          }
        }
      }
      let nextAvatar = inAvatar, nextMeta = inMeta, nextForumMeta = inForumMeta
      if (hasCls) {
        if (cn.indexOf('badge') !== -1 || cn.indexOf('status') !== -1 || cn.indexOf('node-') !== -1) {
          const isStamp = hasClassToken(cn, 'topic-stamp-badge')
          const isRed = hasClassToken(cn, 'red-packet-title-status')
          const isVc = hasClassToken(cn, 'virtual-card-title-status')
          if (isStamp || isRed || isVc) {
            (badges || (badges = [])).push(text(el))
            if (isRed) (redEls || (redEls = [])).push(el)
            if (isVc) (vcEls || (vcEls = [])).push(el)
          }
          if (!pinned && hasClassToken(cn, 'topic-badge') && hasClassToken(cn, 'pinned')) pinned = true
          if (!nodeTagsEl && hasClassToken(cn, 'node-list-tags')) nodeTagsEl = el
        }
        if (!nextAvatar && cn.indexOf('post-avatar') !== -1 && hasClassToken(cn, 'post-avatar')) nextAvatar = true
        if (!nextMeta && cn.indexOf('post-meta') !== -1 && hasClassToken(cn, 'post-meta')) nextMeta = true
        if (!nextForumMeta && cn.indexOf('post-forum-meta') !== -1 && hasClassToken(cn, 'post-forum-meta')) nextForumMeta = true
      }
      if (el.firstElementChild) walk(el, nextAvatar, nextMeta, nextForumMeta)
    }
  }
  walk(li, false, false, false)

  if (!titleA) return null
  const titleHref = titleA.getAttribute('href')
  if (titleHref && titleHref.indexOf('/topic_collection/') !== -1) return null
  const authorA = avatarAuthorA || metaAuthorA
  let authorName = null
  if (authorA) {
    authorName = text(authorA)
    if (!authorName) {
      const img = authorA.getElementsByTagName ? authorA.getElementsByTagName('img')[0] : authorA.querySelector('img')
      authorName = img?.getAttribute('alt') || null
    }
  }
  return {
    id: idFrom(titleHref, 'topic'), title: readTopicTitle(titleA), url: titleHref,
    authorId: authorA ? idFrom(authorA.getAttribute('href'), 'user') : null,
    authorName,
    forumId: forumA ? idFrom(forumA.getAttribute('href'), 'forum') : null, forumName: forumA ? text(forumA) : null,
    nodes: nodeTagsEl ? nodeAssociationsFromAnchors(nodeTagsEl.getElementsByTagName('a'), docBaseUrl(li)) : [],
    replies, lastActiveTs: stamp ? num(stamp.getAttribute('data-performance-time')) : null, pinned,
    badges: badges || [], marks: { redPacket: redEls ? redPacketState(redEls) : null, virtualCard: vcEls ? virtualCardState(vcEls) : null }, el: li,
  }
}

export function parseListItem(li) { return parseListItemInternal(li, false) }

function hasNodeListAncestor(el) {
  for (let p = el; p; p = p.parentElement) if (hasClassToken(p.className, 'node-node-list')) return true
  return false
}

const FAST_WALK_SKIP = new Set(['HEAD', 'SCRIPT', 'STYLE', 'SVG', 'svg', 'NOSCRIPT', 'TEMPLATE'])

function findPostLists(root) {
  const out = []
  const start = root?.nodeType === 9 ? (root.body || root.documentElement) : root
  if (!start || start.nodeType !== 1) return out
  const walk = (el) => {
    const tag = el.tagName
    if (FAST_WALK_SKIP.has(tag)) return
    if (tag === 'DIV' && el.id === 'lsb-shell') return
    if (tag === 'UL' && hasClassToken(el.className, 'post-list')) { out.push(el); return }
    if (tag === 'LI' && hasClassToken(el.className, 'post-item')) return
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
  }
  walk(start)
  return out
}

function fastListItems(root) {
  if (!root || (root.nodeType !== 1 && root.nodeType !== 9)) return root?.querySelectorAll ? [...root.querySelectorAll(SEL.listItems)] : []
  const out = []
  const uls = findPostLists(root)
  for (let i = 0; i < uls.length; i++) {
    const ul = uls[i]
    if (hasNodeListAncestor(ul)) continue
    for (let el = ul.firstElementChild; el; el = el.nextElementSibling) {
      if (el.tagName !== 'LI') continue
      const cn = el.className
      if (hasClassToken(cn, 'post-item') && !hasClassToken(cn, 'post-entry') && !hasClassToken(cn, 'topic-collections-collection-row')) out.push(el)
    }
  }
  return out
}

function fastTopicPosts(doc) {
  if (!doc || (doc.nodeType !== 1 && doc.nodeType !== 9)) return doc?.querySelectorAll ? [...doc.querySelectorAll(SEL.topicPosts)] : []
  const out = []
  const start = doc.nodeType === 9 ? (doc.body || doc.documentElement) : doc
  if (!start || start.nodeType !== 1) return out
  const walk = (el) => {
    const tag = el.tagName
    if (FAST_WALK_SKIP.has(tag)) return
    if (tag === 'DIV' && el.id === 'lsb-shell') return
    if (tag === 'LI') {
      const cn = el.className
      if (hasClassToken(cn, 'post-entry')) {
        if (!hasClassToken(cn, 'reply-pin-duplicate')) out.push(el)
        return
      }
      if (hasClassToken(cn, 'post-item')) return
    }
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
  }
  walk(start)
  return out
}

export function parseList(root = document) {
  const items = fastListItems(root), out = []
  const canSkipAncestor = typeof root?.getElementsByClassName === 'function'
  for (let i = 0; i < items.length; i++) {
    const item = parseListItemInternal(items[i], canSkipAncestor)
    if (item?.id) out.push(item)
  }
  return out
}

export function parsePost(li) {
  const idStr = li.id || ''
  let postId = null
  if (idStr.startsWith('post-') && idStr.length > 5) {
    let acc = 0, ok = true
    for (let i = 5; i < idStr.length; i++) {
      const d = idStr.charCodeAt(i) - 48
      if (d < 0 || d > 9) { ok = false; break }
      acc = acc * 10 + d
    }
    if (ok) postId = idStr.length - 5 <= 15 ? acc : Number(idStr.slice(5))
  }
  const rawFloor = li?.getAttribute ? li.getAttribute('data-floor') : li?.dataset?.floor
  let floor = rawFloor != null && rawFloor !== '' && Number.isSafeInteger(Number(rawFloor)) && Number(rawFloor) >= 0 ? Number(rawFloor) : null
  let authorTitleA = null, avatarAuthorA = null, stamp = null, likeBtn = null, likeCountEl = null, donateEl = null, floorEl = null, contentEl = null
  const groups = []

  const walk = (parent, inAvatar) => {
    for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
      const tag = el.tagName
      if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'BR' || tag === 'HR') continue
      const cn = el.className
      const hasCls = typeof cn === 'string' && cn.length > 0
      if (tag === 'A') {
        if (!authorTitleA && hasCls && hasClassToken(cn, 'post-title') && hasClassToken(cn, 'post-author')) authorTitleA = el
        if (inAvatar && !avatarAuthorA) {
          const href = el.getAttribute('href')
          if (href && href.startsWith('/user/')) avatarAuthorA = el
        }
      } else if (tag === 'SPAN' && !stamp && el.hasAttribute('data-performance-time')) {
        stamp = el
      }
      if (!likeBtn && (tag === 'BUTTON' || tag === 'A' || tag === 'SPAN' || tag === 'DIV') && el.hasAttribute('data-like-coin-action')) likeBtn = el
      if (hasCls) {
        if (!contentEl && cn.indexOf('post-content') !== -1 && hasClassToken(cn, 'post-content')) {
          contentEl = el
          continue
        }
        if (!likeCountEl && cn.indexOf('like-coin-count') !== -1 && hasClassToken(cn, 'like-coin-count')) likeCountEl = el
        if (floor === null && !floorEl && cn.indexOf('post-floor') !== -1 && hasClassToken(cn, 'post-floor')) floorEl = el
        if (!likeBtn && !donateEl && ((cn.indexOf('donate-topic-reaction-count') !== -1 && hasClassToken(cn, 'donate-topic-reaction-count')) || ((tag === 'SPAN' || tag === 'BUTTON' || tag === 'A' || tag === 'DIV') && el.hasAttribute('data-donate-topic-like-count')))) donateEl = el
        if (cn.indexOf('post-user-group') !== -1 && hasClassToken(cn, 'post-user-group') && !hasClassToken(cn, 'gacha-title-post-badge') && !hasClassToken(cn, 'user-uid-badge')) {
          const t = text(el); if (t && !t.startsWith('UID')) groups.push(t)
        }
      } else if (!likeBtn && !donateEl && (tag === 'SPAN' || tag === 'BUTTON' || tag === 'A' || tag === 'DIV') && el.hasAttribute('data-donate-topic-like-count')) {
        donateEl = el
      }
      if (el.firstElementChild) walk(el, inAvatar || (hasCls && cn.indexOf('post-avatar') !== -1 && hasClassToken(cn, 'post-avatar')))
    }
  }
  walk(li, false)

  if (floor === null) {
    const fTxt = floorEl ? text(floorEl) : ''
    const m = fTxt ? fTxt.match(/#?\s*(\d+)\s*$/) : null
    floor = m ? Number(m[1]) : 0
  }
  const authorA = authorTitleA || avatarAuthorA
  let authorName = null
  if (authorA) {
    authorName = text(authorA)
    if (!authorName) {
      const img = authorA.getElementsByTagName ? authorA.getElementsByTagName('img')[0] : authorA.querySelector('img')
      authorName = img?.getAttribute('alt') || null
    }
  }
  let likes = null
  if (likeBtn) likes = num(text(likeCountEl))
  else if (donateEl) { const n = num(text(donateEl)); likes = Number.isFinite(n) ? n : num(donateEl.getAttribute('data-donate-topic-like-count')) }
  const post = {
    postId, floor,
    authorId: authorA ? idFrom(authorA.getAttribute('href'), 'user') : null,
    authorName,
    groups, ts: stamp ? num(stamp.getAttribute('data-performance-time')) : null,
    likes,
    liked: likeBtn ? likeBtn.getAttribute('data-like-coin-liked') === '1' : null,
    coined: likeBtn ? num(likeBtn.getAttribute('data-like-coin-coined')) : null, el: li,
  }
  Object.defineProperties(post, {
    html: {
      enumerable: true, configurable: true,
      get() {
        const v = contentEl ? contentEl.innerHTML : ''
        Object.defineProperty(this, 'html', { value: v, writable: true, enumerable: true, configurable: true })
        return v
      },
      set(v) { Object.defineProperty(this, 'html', { value: v, writable: true, enumerable: true, configurable: true }) },
    },
    content: {
      enumerable: true, configurable: true,
      get() {
        const v = text(contentEl)
        Object.defineProperty(this, 'content', { value: v, writable: true, enumerable: true, configurable: true })
        return v
      },
      set(v) { Object.defineProperty(this, 'content', { value: v, writable: true, enumerable: true, configurable: true }) },
    },
  })
  return post
}

export function parseTopic(doc = document) {
  const stats = []
  let crumbForum = null
  let rawPosts = null
  let pages = 1, activePageHref = ''
  let hasReplyForm = false
  let repliesGated = false
  let titleHeading = null

  const scanStatsBox = (box) => {
    const spans = box.getElementsByTagName('span')
    for (let j = 0; j < spans.length; j++) stats.push(num(text(spans[j])))
  }
  const scanBreadcrumb = (crumb) => {
    const as = crumb.getElementsByTagName('a')
    for (let j = 0; j < as.length; j++) {
      const href = as[j].getAttribute('href')
      if (href && href.startsWith('/forum/')) crumbForum = as[j]
    }
  }
  const scanPagination = (pager) => {
    const as = pager.getElementsByTagName('a')
    for (let j = 0; j < as.length; j++) {
      const a = as[j], href = a.getAttribute('href')
      if (!href) continue
      if (href.indexOf('p=') !== -1) {
        const m = href.match(/[?&]p=(\d+)/)
        if (m) { const p = num(m[1]); if (p > pages) pages = p }
      }
      if (!activePageHref) {
        const pe = a.parentElement
        if (pe && pe.tagName === 'LI' && hasClassToken(pe.className, 'active')) activePageHref = href
      }
    }
  }

  const start = doc?.nodeType === 9 ? (doc.body || doc.documentElement) : doc
  if (start && start.nodeType === 1) {
    rawPosts = []
    const walk = (el) => {
      const tag = el.tagName
      if (FAST_WALK_SKIP.has(tag)) return
      if (tag === 'DIV' && el.id === 'lsb-shell') return
      const cn = el.className
      const hasCls = typeof cn === 'string' && cn.length > 0
      if (hasCls) {
        if (tag === 'LI') {
          if (hasClassToken(cn, 'post-entry')) {
            if (!hasClassToken(cn, 'reply-pin-duplicate')) rawPosts.push(el)
            return
          }
          if (hasClassToken(cn, 'post-item')) return
        }
        if (tag === 'H1' && !titleHeading && hasClassToken(cn, 'post-content-title')) titleHeading = el
        if (tag === 'FORM' && !hasReplyForm && hasClassToken(cn, 'ajax-reply-form')) hasReplyForm = true
        if (!repliesGated && cn.indexOf('replies-login-visible') !== -1 && hasClassToken(cn, 'replies-login-visible')) repliesGated = true
        if (cn.indexOf('post-content-stats') !== -1 && hasClassToken(cn, 'post-content-stats')) scanStatsBox(el)
        if (cn.indexOf('breadcrumb') !== -1 && hasClassToken(cn, 'breadcrumb')) scanBreadcrumb(el)
        if (cn.indexOf('pagination') !== -1 && hasClassToken(cn, 'pagination')) scanPagination(el)
      }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(start)
    // OP post (rawPosts[0]) may host h1.post-content-title and .post-content-stats
    if (rawPosts.length && (!titleHeading || !stats.length)) {
      const opEl = rawPosts[0]
      if (!titleHeading && opEl.getElementsByClassName) {
        const heads = opEl.getElementsByClassName('post-content-title')
        for (let i = 0; i < heads.length; i++) if (heads[i].tagName === 'H1') { titleHeading = heads[i]; break }
      }
      if (!stats.length && opEl.getElementsByClassName) {
        const statBoxes = opEl.getElementsByClassName('post-content-stats')
        for (let i = 0; i < statBoxes.length; i++) scanStatsBox(statBoxes[i])
      }
    }
  } else {
    for (const s of doc.querySelectorAll('.post-content-stats span')) stats.push(num(text(s)))
    const crumbForums = doc.querySelectorAll('.breadcrumb a[href^="/forum/"]')
    crumbForum = crumbForums.length ? crumbForums[crumbForums.length - 1] : null
    rawPosts = fastTopicPosts(doc)
    pages = [...doc.querySelectorAll('.pagination a[href*="p="]')].reduce((mx, a) => Math.max(mx, num((a.getAttribute('href').match(/[?&]p=(\d+)/) || [])[1])), 1)
    activePageHref = doc.querySelector('.pagination li.active a[href]')?.getAttribute('href') || ''
    hasReplyForm = !!doc.querySelector('form.ajax-reply-form')
    repliesGated = !!doc.querySelector('section.replies-login-visible, .replies-login-visible')
    titleHeading = doc.querySelector('h1.post-content-title')
  }

  const posts = new Array(rawPosts.length)
  for (let i = 0; i < rawPosts.length; i++) posts[i] = parsePost(rawPosts[i])

  const docHref = doc.location?.href || doc.defaultView?.location?.href || 'https://linux.sb/'
  let baseUrl = null
  try { baseUrl = new URL(docHref) } catch { /* ignore */ }
  const parsePage = (href) => {
    if (!baseUrl || !href || href.indexOf('p=') === -1) return null
    try {
      const url = new URL(href, baseUrl), values = url.searchParams.getAll('p'), page = Number(values[0])
      return url.origin === baseUrl.origin && values.length === 1 && /^\d+$/.test(values[0]) && Number.isSafeInteger(page) && page > 0 ? page : null
    } catch { return null }
  }
  const currentPage = parsePage(docHref) ?? parsePage(activePageHref) ?? 1

  let canonicalHref = ''
  const findCanonical = (links) => {
    for (let i = 0; i < links.length; i++) if (links[i].getAttribute('rel') === 'canonical') return links[i].getAttribute('href') || ''
    return ''
  }
  if (doc.head?.getElementsByTagName) canonicalHref = findCanonical(doc.head.getElementsByTagName('link'))
  else if (doc.getElementsByTagName) canonicalHref = findCanonical(doc.getElementsByTagName('link'))
  else if (doc.querySelector) canonicalHref = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''

  let nodes = []
  if (posts[0]?.el?.getElementsByClassName) {
    const tagEls = posts[0].el.getElementsByClassName('node-topic-tags')
    if (tagEls.length) {
      const base = docBaseUrl(posts[0].el)
      const anchors = []
      for (let i = 0; i < tagEls.length; i++) {
        const te = tagEls[i]
        if (te.parentElement && hasClassToken(te.parentElement.className, 'post-content')) {
          const as = te.getElementsByTagName('a')
          for (let j = 0; j < as.length; j++) anchors.push(as[j])
        }
      }
      nodes = nodeAssociationsFromAnchors(anchors, base)
    }
  }

  return {
    id: idFrom(canonicalHref, 'topic') ?? posts[0]?.postId ?? null,
    title: readTopicTitle(titleHeading),
    forumId: crumbForum ? idFrom(crumbForum.getAttribute('href'), 'forum') : null, forumName: crumbForum ? text(crumbForum) : null,
    nodes,
    views: stats[0] ?? null, replies: stats[1] ?? null, pages, currentPage, op: posts[0] || null, posts,
    replyForm: hasReplyForm, loginRequired: !hasReplyForm, repliesGated, repliesVisible: !repliesGated,
  }
}

export function parseUser(doc = document) {
  const card = doc.querySelector('.sidebar-card.user-card'), link = card?.querySelector('a.user-name'), rank = text(card?.querySelector('.user-rank'))
  return {
    uid: link ? idFrom(link.getAttribute('href'), 'user') : null, name: text(link), rank,
    group: (rank.split('·')[0] || '').trim() || null, points: num(rank.split('·')[1] || ''),
    avatar: card?.querySelector('.avatar-img')?.getAttribute('src') || null,
    tabs: [...doc.querySelectorAll('.tab[href*="tab="]')].map((a) => ({ key: (a.getAttribute('href').match(/tab=(\w+)/) || [])[1], name: text(a), active: a.classList.contains('active') })),
    items: parseList(doc),
  }
}

export function parseUserReplies(root = document, expectedUserId = null) {
  const doc = root?.nodeType === 9 ? root : root?.ownerDocument
  const activeTab = doc && root.querySelector('.tab-bar a.tab.active[href]')
  if (!activeTab) return []
  const activeHref = activeTab.getAttribute('href') || ''
  let pageUrl
  try {
    const href = doc.location?.href || doc.defaultView?.location?.href
    if (href && /^https?:\/\//i.test(href)) pageUrl = new URL(href)
    else if (/^\/(?!\/)/.test(activeHref)) pageUrl = new URL(activeHref, 'https://linux.sb/')
    else return []
  } catch { return [] }
  const userPath = pageUrl.pathname.match(/^\/user\/(\d+)$/)
  if (expectedUserId != null && (!Number.isSafeInteger(Number(expectedUserId)) || Number(expectedUserId) <= 0 || Number(userPath?.[1]) !== Number(expectedUserId))) return []
  if (!userPath || pageUrl.searchParams.getAll('tab').length !== 1 || pageUrl.searchParams.get('tab') !== 'replies') return []
  try {
    const activeUrl = new URL(activeHref, pageUrl)
    if (activeUrl.origin !== pageUrl.origin || activeUrl.pathname !== pageUrl.pathname || activeUrl.searchParams.getAll('tab').length !== 1 || activeUrl.searchParams.get('tab') !== 'replies') return []
  } catch { return [] }

  const replies = [], seen = new Set()
  for (const row of root.querySelectorAll('.forum-main ul.post-list > li.post-item')) {
    const anchor = row.querySelector('a.post-title[href]')
    if (!anchor) continue
    try {
      const url = new URL(anchor.getAttribute('href'), pageUrl), topicMatch = url.pathname.match(/^\/topic\/(\d+)$/)
      const postValues = url.searchParams.getAll('replyid'), topicId = Number(topicMatch?.[1]), postId = Number(postValues[0])
      if (url.origin !== pageUrl.origin || !topicMatch || url.searchParams.size !== 1 || postValues.length !== 1
        || !Number.isSafeInteger(topicId) || topicId <= 0 || !Number.isSafeInteger(postId) || postId <= 0) continue
      const key = `${topicId}:${postId}`, topicTitle = text(anchor).slice(0, 240)
      if (topicTitle && !seen.has(key)) { seen.add(key); replies.push({ postId, topicId, topicTitle }) }
    } catch { /* ignore */ }
  }
  return replies
}

export function parseNotifications(root = document) {
  return [...root.querySelectorAll('li.notification-item')].map((el) => {
    const href = el.querySelector('a[href*="/topic/"]')?.getAttribute('href') || ''
    const content = el.querySelector('.notification-content')
    return { id: href ? idFrom(href, 'topic') : null, title: content ? text(content) : text(el), href, unread: el.classList.contains('unread') }
  })
}

export function parseLikeTargets(doc = document) {
  const coins = [...doc.querySelectorAll('[data-like-coin-action]')].map((btn) => {
    const tiers = [...new Set((btn.getAttribute('data-like-coin-tiers') || '').split(',').map((v) => v.trim()).filter((v) => /^\d+$/.test(v)).map(Number).filter((v) => Number.isSafeInteger(v) && v > 0))]
    const likedValue = btn.getAttribute('data-like-coin-liked')
    return {
      type: btn.getAttribute('data-like-coin-type'), id: num(btn.getAttribute('data-like-coin-id')), tiers,
      liked: likedValue === '1' ? true : likedValue === '0' ? false : null,
      coined: num(btn.getAttribute('data-like-coin-coined')), count: num(text(btn.parentElement?.querySelector('.like-coin-count'))), el: btn,
    }
  })
  if (coins.length) return coins
  const targets = new Map()
  for (const btn of doc.querySelectorAll('[data-donate-btn], [data-donate-reaction]')) {
    const replyRaw = btn.getAttribute('data-donate-reply-id') ?? btn.getAttribute('data-reply-id')
    const targetType = replyRaw != null && replyRaw !== '' ? 'reply' : 'topic'
    const id = num(targetType === 'reply' ? replyRaw : (btn.getAttribute('data-donate-topic-id') ?? btn.getAttribute('data-topic-id')))
    const countEl = btn.querySelector('.donate-reaction-count, .donate-topic-reaction-count, [data-donate-topic-like-count]') || btn
    const likedRaw = btn.getAttribute('data-liked'), coinedRaw = btn.getAttribute('data-coined')
    const row = {
      type: 'donate', targetType, id, tiers: [],
      liked: likedRaw === '1' ? true : likedRaw === '0' ? false : btn.classList.contains('active') ? true : null,
      coined: coinedRaw === '1' ? true : coinedRaw === '0' ? false : null, count: num(text(countEl)), el: btn,
    }
    const key = `${targetType}:${id}`, prev = targets.get(key)
    if (!prev) targets.set(key, row)
    else {
      if (row.liked != null) prev.liked = row.liked
      if (row.coined != null) prev.coined = row.coined
      if (Number.isFinite(row.count) && (!Number.isFinite(prev.count) || row.count > prev.count)) prev.count = row.count
    }
  }
  return [...targets.values()]
}

export function parseTopicFavoriteState(doc = document) {
  if (!doc?.querySelectorAll) return null
  const base = docBaseUrl(doc) || new URL('https://linux.sb/')
  const forms = [...doc.querySelectorAll('form.topic-favorites-action, form[action]')].filter((form) => {
    if (String(form.method || '').toLowerCase() !== 'post') return false
    try {
      const action = new URL(form.getAttribute('action') || base.href, base)
      return action.origin === base.origin && action.pathname === ROUTES.post.favorite && !action.search && !action.hash
    } catch { return false }
  })
  if (forms.length !== 1) return null
  const buttons = forms[0].querySelectorAll('button.fav-btn, input[type="submit"].fav-btn')
  if (buttons.length !== 1 || buttons[0].disabled) return null
  const btn = buttons[0]
  const state = String(btn.getAttribute('data-favorite-state') || btn.getAttribute('data-favorited') || '').trim().toLowerCase()
  if (['1', 'true', 'favorited', 'saved'].includes(state)) return true
  if (['0', 'false', 'not-favorited', 'unsaved'].includes(state)) return false
  const pressed = btn.getAttribute('aria-pressed')
  if (pressed === 'true') return true
  if (pressed === 'false') return false
  if (btn.classList.contains('active') || btn.classList.contains('is-favorited')) return true
  const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${text(btn)}`.trim()
  if (/取消收藏|已收藏/.test(label)) return true
  return /^收藏(?:主题)?(?:\s+收藏(?:主题)?)?$/.test(label) ? false : null
}
