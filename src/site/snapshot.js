import { parseList, parseTopic, parseUser } from './parsers.js'
import { detectPage, readCsrf, readCurrentUser, readForums } from './chrome.js'

const LIST_PAGES = new Set(['home', 'forum', 'featured', 'hot_discussions', 'resource_vote_ranking', 'footprint', 'node', 'nodes', 'search'])

function readSiteVersion(doc) {
  const scanLinks = (links) => {
    for (let i = 0; i < links.length; i++) {
      const href = links[i].getAttribute('href')
      if (!href) continue
      const idx = href.indexOf('index.css?v=')
      if (idx === -1) continue
      const m = href.slice(idx + 10).match(/v=v?([\d.]+)/)
      return m ? m[1] : null
    }
    return null
  }
  if (doc?.head?.getElementsByTagName) {
    const found = scanLinks(doc.head.getElementsByTagName('link'))
    if (found) return found
  }
  if (doc?.getElementsByTagName) return scanLinks(doc.getElementsByTagName('link'))
  return doc?.querySelector?.('link[href*="index.css?v="]')?.getAttribute('href')?.match(/v=v?([\d.]+)/)?.[1] || null
}

export function snapshot(doc = document, loc = location, prev = null) {
  const page = detectPage(loc)
  const same = prev?.page?.type === page.type && (prev.page.id ?? null) === (page.id ?? null)
  const snap = {
    page,
    csrf: readCsrf(doc),
    me: readCurrentUser(doc),
    forums: same && prev.forums ? prev.forums : readForums(doc),
    version: same && prev.version ? prev.version : readSiteVersion(doc),
  }
  if (page.type === 'topic') {
    snap.topic = same && prev.topic ? prev.topic : parseTopic(doc)
    const posts = snap.topic?.posts
    if (posts?.length) {
      const map = new WeakMap()
      for (let i = 0; i < posts.length; i++) if (posts[i]?.el) map.set(posts[i].el, posts[i])
      Object.defineProperty(snap, '_postByEl', { value: map, enumerable: false, configurable: true })
    }
  }
  if (page.type === 'user') snap.user = same && prev.user ? prev.user : parseUser(doc)
  if (LIST_PAGES.has(page.type)) {
    const sameNodeList = same && prev.page.sort === page.sort && prev.page.tab === page.tab && prev.page.page === page.page
    if (page.type === 'nodes' && page.tab !== 'topics') snap.list = []
    else snap.list = (page.type === 'node' || page.type === 'nodes' ? sameNodeList : same) && prev.list ? prev.list : parseList(doc)
    if (snap.list?.length) {
      const map = new WeakMap()
      for (let i = 0; i < snap.list.length; i++) if (snap.list[i]?.el) map.set(snap.list[i].el, snap.list[i])
      Object.defineProperty(snap, '_listByEl', { value: map, enumerable: false, configurable: true })
    }
  }
  return snap
}
