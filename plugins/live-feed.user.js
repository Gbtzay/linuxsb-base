// ==UserScript==
// @name         LSB·实时流
// @namespace    https://linux.sb/
// @version      1.2.28
// @description  免刷新获取新帖与新回复：同内容流跨标签共享轮询，切回前台及时补查；正文更新入口与视口锚点补偿；打字期间暂存，老帖新回复同步评论数。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'live-feed', name: '实时流', version: '1.2.28',
    description: '新帖/新回复免刷新送达：视口锚点无感插入 + 打字免打扰 + 新动态高亮并同步评论数',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      pollSec: { type: 'number', label: '前台轮询间隔 (秒)', default: 30 },
      bgSec: { type: 'number', label: '后台标签轮询间隔 (秒)', default: 150 },
      toastOnNew: { type: 'switch', label: '发现新内容时弹提示', default: true },
      notifyDesktop: { type: 'switch', label: '桌面通知', default: false },
      autoInsert: { type: 'switch', label: '自动插入（时机合适时免点击）', default: true },
      anchorScroll: { type: 'switch', label: '视口锚点补偿（插入时画面不跳动）', default: true, desc: '关闭后仅在页面顶部自动插入，其余情况出横幅' },
      pauseWhileTyping: { type: 'switch', label: '写回复期间不自动插入', default: true, desc: '仍会照常检查并出横幅，写完自动补上' },
      highlightBumped: { type: 'switch', label: '老帖有新回复时原地高亮', default: true },
      trackTopicReplies: { type: 'switch', label: '跟踪当前帖新回复', default: true },
      maxInsert: { type: 'number', label: '单次最多加载数', default: 30 },
      jitterMs: { type: 'number', label: '选主随机延迟 (ms)', default: 800 },
    },
  }

  const ANCHOR_FRAMES = 8, USER_SCROLL_TOLERANCE = 24, MAX_PAGE_CATCHUP = 3, MAX_PROMOTION_PAGES = 16
  const LIST_TYPES = new Set(['home', 'forum', 'featured', 'hot_discussions', 'footprint'])
  const EDITOR_FOCUS_SELECTOR = 'textarea,[contenteditable="true"],[contenteditable=""],input:not([type=radio]):not([type=checkbox]):not([type=submit]):not([type=button]):not([type=reset])'
  const DRAFT_SELECTOR = 'form.ajax-reply-form textarea,form[action="/reply_edit"] textarea,form[action="/topic_edit"] textarea,textarea[name="body"],textarea[name="content"]'

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:live-feed', () => {
      cfg = api.config()
      if ((api.page.type === 'topic') !== (mode === 'topic') || (!cfg.trackTopicReplies && mode === 'topic')) init()
      if (shouldPoll()) scheduleNext()
    })

    let msgBase = null
    async function msgDelta() {
      try {
        const n = (await api.request('unread-sentinel:debug')).inbox().length
        if (msgBase == null) msgBase = n
        return Math.max(0, n - msgBase)
      } catch { return 0 }
    }

    let mode = null, ctx = {}, pending = [], banner = null, bannerAction = null
    let navGen = 0, disposed = false, election = null, anchorEpoch = 0, anchorFrames = 0
    let loadedTarget = null, loadedCount = 0, insertedRows = [], sharedTail = null
    let publication = 0, publicationPage = 0
    const receivedPages = new Map(), bumpTimers = new Map()
    const publisherSession = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    let timer = null, nextAt = null, wakeTimer = null, catchupTimer = null, lastWake = 0
    let localWake = false, deferPromotion = false, inflight = null, promotionPoll = null
    let lastErr = null, lastFresh = 0, lastBumped = 0, failures = 0

    function currentRouteKey() {
      const url = new URL(location.href)
      url.pathname = url.pathname.replace(/\/+$/, '') || '/'
      if (url.pathname === '/index.php') url.pathname = '/'
      url.searchParams.sort()
      return url.pathname + url.search
    }

    const captureContext = () => ({ gen: navGen, mode, ul: ctx.ul || null, tid: mode === 'topic' ? Number(ctx.tid) || 0 : 0, routeKey: ctx.routeKey })
    const currentTopicUl = () => document.querySelector(api.sel?.topicUl || 'ul.topic-post-list, ul.post-list')
    const currentRoutePage = () => { try { return api.parse.detectPage(location) } catch { return api.page || {} } }
    const freshnessOf = (it) => `${it.replies ?? ''}#${it.lastActiveTs ?? 0}`

    function listRowId(li) {
      if (!li) return null
      const cl = li.classList
      if (cl.contains('notification-item') || cl.contains('post-entry')
        || cl.contains('user-follow-user-item') || cl.contains('topic-collections-collection-row')
        || cl.contains('node-node-row')) return null
      const pe = li.parentElement
      if (pe) {
        if (pe.classList.contains('node-node-list')) return null
        if (!pe.classList.contains('post-list') && li.closest('.node-node-list')) return null
      }
      const titles = li.getElementsByClassName('post-title')
      let href = ''
      for (let i = 0; i < titles.length; i++) {
        const a = titles[i]
        if (a.tagName === 'A' && !a.classList.contains('post-author')) { href = a.getAttribute('href') || ''; break }
      }
      if (!href) return null
      if (href.startsWith('/topic/')) {
        const fast = href.match(/^\/topic\/([1-9]\d*)\/?$/)
        if (fast) {
          const id = Number(fast[1])
          return Number.isSafeInteger(id) ? id : null
        }
      }
      try {
        const url = new URL(href, location.href)
        const m = url.pathname.match(/^\/topic\/([1-9]\d*)\/?$/)
        const id = m ? Number(m[1]) : null
        return url.origin === location.origin && Number.isSafeInteger(id) ? id : null
      } catch { return null }
    }
    const isListRow = (li) => listRowId(li) != null

    function currentListUl() {
      const sel = api.sel?.listUl || 'ul.post-list'
      const isNode = currentRoutePage().type === 'node'
      const checkUl = (ul) => {
        if (ul.tagName !== 'UL' || ul.classList.contains('topic-post-list') || ul.classList.contains('node-node-list')) return false
        if (isNode && !ul.classList.contains('node-topic-list')) return false
        for (let c = ul.firstElementChild; c; c = c.nextElementSibling) {
          const cl = c.classList
          if (cl.contains('post-entry') || (c.tagName === 'LI' && cl.contains('post-item') && !isListRow(c))) return false
        }
        return true
      }
      if (sel === 'ul.post-list') {
        const outlets = []
        const walkOutlets = (el) => {
          const tag = el.tagName
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
          if (tag === 'DIV' && el.id === 'lsb-shell') return
          if (tag === 'UL' && el.classList.contains('post-list')) return
          if (tag === 'LI' && el.classList.contains('post-item')) return
          const cl = el.classList
          if (cl.contains('lsb-canvas-content-root') || cl.contains('main-panel')) outlets.push(el)
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walkOutlets(c)
        }
        const winContent = document.getElementById('lsb-shell-window-content')
        if (winContent) for (const m of winContent.getElementsByTagName('main')) if (m.classList.contains('wrap')) outlets.push(m)
        if (document.body) walkOutlets(document.body)
        for (let i = 0; i < outlets.length; i++) {
          let found = null
          const walkUl = (el) => {
            if (found) return
            const tag = el.tagName
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
            if (tag === 'UL' && el.classList.contains('post-list')) {
              if (checkUl(el)) found = el
              return
            }
            if (tag === 'LI' && el.classList.contains('post-item')) return
            for (let c = el.firstElementChild; c; c = c.nextElementSibling) walkUl(c)
          }
          walkUl(outlets[i])
          if (found) return found
        }
        return null
      }
      for (const outlet of document.querySelectorAll('#lsb-shell-window-content main.wrap, .lsb-canvas-content-root, .main-panel')) {
        for (const ul of outlet.querySelectorAll(sel)) {
          if (checkUl(ul)) return ul
        }
      }
      return null
    }

    function listRowsById() {
      const rows = new Map()
      for (const li of ctx.ul.querySelectorAll(':scope > li.post-item')) {
        const id = listRowId(li)
        if (id && !rows.has(id)) rows.set(id, li)
      }
      return rows
    }

    function isSocialListPage() {
      const url = new URL(location.href)
      return ['/', '/index.php'].includes(url.pathname) && url.searchParams.get('sort') === 'following'
        && ['following', 'followers'].includes(url.searchParams.get('follow_view'))
    }
    const isUserTopicList = (p = api.page) => p?.type === 'user' && ['topics', 'replies'].includes(p.tab || 'topics')
    const isNodeTopicList = (p = api.page) =>
      p?.type === 'node' && Number.isSafeInteger(Number(p.id)) && Number(p.id) > 0 && Number(p.page || 1) === 1 && ['comment', 'new'].includes(p.sort || 'comment')
    const listSort = () => (api.page.type === 'node' ? api.page.sort : api.page.type === 'user' ? (api.page.tab === 'replies' ? 'comment' : 'post') : (api.page.sort === 'comment' ? 'comment' : 'post'))
    const isPublicationSort = () => ctx.sort === 'post' || ctx.sort === 'new'
    const shouldPoll = () => !disposed && !!mode && !!election?.isLeader
    const isTopicListPage = (p = api.page) => !isSocialListPage() && (LIST_TYPES.has(p?.type) || isNodeTopicList(p) || isUserTopicList(p))

    function contextActive(token) {
      if (disposed || !token || token.signal?.aborted || token.gen !== navGen || token.mode !== mode || token.routeKey !== currentRouteKey()) return false
      if (!(token.ul?.nodeType === 1) || !token.ul.isConnected || ctx.ul !== token.ul) return false
      const page = currentRoutePage()
      if (token.mode === 'topic') {
        return page.type === 'topic' && Number(page.id) === token.tid && api.page?.type === 'topic'
          && Number(api.page.id) === token.tid && Number(ctx.tid) === token.tid && currentTopicUl() === token.ul
      }
      return token.mode === 'list' && isTopicListPage(page) && currentListUl() === token.ul
    }

    function listUrl() {
      if (api.page.type === 'forum') return api.routes.forum(api.page.id, { sort: ctx.sort === 'post' ? 'post' : undefined })
      const q = new URLSearchParams(location.search)
      q.delete('p')
      const qs = q.toString()
      return location.pathname.replace(/\/+$/, '') + (qs ? '?' + qs : '') || '/'
    }

    function streamKey() {
      if (mode === 'topic') return `topic:${ctx.tid}`
      if (mode === 'list') {
        const url = new URL(listUrl(), location.origin)
        if (url.pathname === '/index.php') url.pathname = '/'
        url.searchParams.sort()
        return `list:${url.pathname}${url.search}`
      }
      return `inactive:${location.pathname}${location.search}`
    }

    function captureList() {
      const ul = currentListUl()
      if (!ul || ul.getElementsByClassName('notification-item').length) return false
      const seen = new Map()
      const capturedEls = new WeakSet()
      const byEl = api.snapshot?._listByEl
      let maxId = 0, maxTs = 0
      const items = ul.getElementsByClassName('post-item')
      for (let i = 0; i < items.length; i++) {
        const li = items[i]
        if (li.tagName !== 'LI' || !isListRow(li)) continue
        const it = byEl?.get(li) || api.parse.listItem(li)
        if (it?.id) {
          seen.set(it.id, freshnessOf(it))
          capturedEls.add(li)
          if (it.id > maxId) maxId = it.id
          if ((it.lastActiveTs || 0) > maxTs) maxTs = it.lastActiveTs || 0
        }
      }
      ctx = { ul, seen, capturedEls, maxId, maxTs, sort: listSort(), prime: listSort() === 'comment', routeKey: currentRouteKey() }
      mode = 'list'
      return true
    }

    function captureTopic() {
      const tid = api.page.type === 'topic' ? api.page.id : null
      const t = api.snapshot?.topic, ul = currentTopicUl()
      if (!tid || !t || !ul) return false
      const seenPosts = new Set()
      let maxPostId = 0
      const posts = api.dom.posts()
      for (let i = 0; i < posts.length; i++) {
        const li = posts[i]
        const id = Number((li.id || '').match(/^post-(\d+)/)?.[1] || 0)
        if (!id) continue
        seenPosts.add(id)
        if (id > maxPostId) maxPostId = id
      }
      ctx = { tid, ul, maxPostId, pages: t.pages || 1, seenPosts, routeKey: currentRouteKey() }
      mode = 'topic'
      return true
    }

    function ackLivePost(id) {
      if (!id || mode !== 'topic') return
      ;(ctx.seenPosts ||= new Set()).add(id)
    }
    const isKnownPost = (id) => !id || !!(ctx.seenPosts?.has(id) || document.getElementById('post-' + id))

    function clearBumps() {
      for (const [row, tid] of bumpTimers) { clearTimeout(tid); row.classList.remove('lsb-live-bumped') }
      bumpTimers.clear()
      document.querySelectorAll('li.post-item.lsb-live-bumped').forEach((r) => r.classList.remove('lsb-live-bumped'))
    }

    function teardown() {
      const op = inflight
      inflight = null; promotionPoll = null; op?.controller.abort()
      lastErr = null; lastFresh = 0; lastBumped = 0; failures = 0
      clearTimeout(wakeTimer); clearTimeout(catchupTimer); clearTimeout(timer)
      wakeTimer = catchupTimer = timer = nextAt = null; localWake = false
      anchorEpoch++; loadedTarget = null; loadedCount = 0; receivedPages.clear(); insertedRows = []; sharedTail = null
      clearBumps(); banner?.remove(); banner = null; bannerAction = null; pending = []; mode = null; ctx = {}
    }

    function init() {
      if (disposed) return
      teardown()
      navGen += 1
      if (api.page.type === 'topic' && cfg.trackTopicReplies) { if (!captureTopic()) mode = null }
      else if (!isTopicListPage() || !captureList()) mode = null
      election?.setScope(streamKey())
    }

    function pinnedCount() {
      if (!ctx.ul || mode !== 'list') return 0
      let c = 0
      for (const li of ctx.ul.children) {
        if (li.classList.contains('topic-pinned') || li.querySelector('.topic-badge.pinned')) c++
        else break
      }
      return c
    }

    api.ui.style(
      '.lsb-live-banner{cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;position:fixed;z-index:1200;top:var(--lsb-live-top,64px);left:var(--lsb-live-left,12px);width:var(--lsb-live-width,calc(100% - 24px));box-sizing:border-box;max-width:520px;margin:0;padding:9px 12px;border:1px solid var(--brand,#5eaaa0);border-radius:8px;background:var(--brand-soft,#eef7f5);color:var(--brand-hover,#3d7a72);list-style:none;font:600 13px/1.4 system-ui,sans-serif;text-align:center;white-space:normal;overflow-wrap:anywhere}' +
      '.lsb-live-banner:hover{border-style:solid}.lsb-live-banner:focus-visible{outline:2px solid var(--brand,#5eaaa0);outline-offset:2px}' +
      '.lsb-live-banner .lsb-live-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--brand,#5eaaa0);animation:lsb-live-pulse 1.6s ease-in-out infinite}' +
      '.lsb-live-banner.is-quiet{border-style:solid;opacity:.85;font-weight:500}' +
      '@media(prefers-reduced-motion:reduce){.lsb-live-banner .lsb-live-dot{animation:none}}' +
      '@keyframes lsb-live-pulse{50%{opacity:.25}}' +
      'li.post-item.lsb-live-bumped{animation:lsb-live-bump 2.4s ease-out;opacity:1}' +
      'li.post-item.lsb-seen.lsb-live-bumped{opacity:1}li.post-item.lsb-seen.lsb-live-bumped .post-title{color:inherit}li.post-item.lsb-seen.lsb-live-bumped img{filter:none}' +
      '@keyframes lsb-live-bump{0%,28%{background:var(--brand-soft,#eef7f5);box-shadow:inset 4px 0 0 var(--brand,#5eaaa0)}100%{background:transparent;box-shadow:none}}',
    )

    function scrollRoot() {
      const root = api.ui.shellScrollRoot?.()
      return root?.isConnected && root.contains(ctx.ul) ? root : null
    }
    const scrollTop = () => scrollRoot()?.scrollTop ?? window.scrollY ?? window.pageYOffset ?? 0
    const nearTop = () => scrollTop() < 240

    function placeBanner() {
      if (!banner || banner.style.display === 'none' || !ctx.ul?.isConnected) return
      const root = scrollRoot()
      const r = (root || ctx.ul.closest('.main-panel') || ctx.ul).getBoundingClientRect()
      const left = Math.max(12, r.left + 12), right = Math.min(window.innerWidth - 12, r.right - 12)
      const w = Math.max(0, Math.min(520, right - left))
      banner.style.setProperty('--lsb-live-left', `${left + Math.max(0, (right - left - w) / 2)}px`)
      banner.style.setProperty('--lsb-live-width', `${w}px`)
      banner.style.setProperty('--lsb-live-top', `${Math.max(56, root ? r.top : 0) + 8}px`)
    }

    function showBanner(text, onClick, { asTopic = false, quiet = false, token = null } = {}) {
      if (token && !contextActive(token)) return false
      bannerAction = onClick
      if (!banner) {
        banner = document.createElement('button')
        banner.type = 'button'
        banner.className = 'lsb-live-banner' + (asTopic ? ' is-topic' : '')
        banner.innerHTML = '<span class="lsb-live-dot" aria-hidden="true"></span><span class="lsb-live-txt" aria-live="polite"></span>'
        banner.addEventListener('click', () => bannerAction?.())
        document.body.appendChild(banner)
      }
      banner.classList.toggle('is-quiet', !!quiet)
      banner.querySelector('.lsb-live-txt').textContent = text
      banner.style.display = ''
      placeBanner()
    }
    const hideBanner = () => { if (banner) banner.style.display = 'none'; bannerAction = null }

    const anchorItems = () => (mode === 'topic' ? [...document.querySelectorAll('li.post-entry')] : (ctx.ul ? [...ctx.ul.querySelectorAll(':scope > li.post-item')] : []))
    function anchorKeyOf(el) {
      if (mode === 'topic') { const m = (el.id || '').match(/^post-(\d+)$/); return m ? 'post-' + m[1] : null }
      const id = listRowId(el)
      return id ? 'topic-' + id : null
    }
    function findAnchorHit(anchor) {
      let rows = null
      for (const c of anchor.cands) {
        let el = c.el
        if (c.key.startsWith('post-')) el = document.getElementById(c.key)
        else {
          const id = Number(c.key.slice(6))
          if (el?.parentElement !== anchor.token.ul || !el.matches('li.post-item') || listRowId(el) !== id) {
            rows ||= listRowsById()
            el = rows.get(id) || null
          }
        }
        c.el = el
        if (el) return { c, el }
      }
      return null
    }
    function captureAnchor() {
      if (!cfg.anchorScroll) return null
      const root = scrollRoot(), bounds = root?.getBoundingClientRect()
      const top = bounds?.top || 0, vh = bounds?.bottom || window.innerHeight || 0, cands = []
      for (const el of anchorItems()) {
        const r = el.getBoundingClientRect?.()
        if (r && r.bottom > top && r.top < vh) {
          const key = anchorKeyOf(el)
          if (key) cands.push({ key, top: r.top, el })
          if (cands.length >= 3) break
        }
      }
      return cands.length ? { cands, scrollY: scrollTop(), root, token: captureContext(), epoch: ++anchorEpoch } : null
    }
    function restoreAnchor(anchor) {
      if (!anchor || typeof window.requestAnimationFrame !== 'function') return
      let expected = anchor.scrollY, frame = 0
      const step = () => {
        if (anchor.epoch !== anchorEpoch || !contextActive(anchor.token) || scrollRoot() !== anchor.root) return
        if (Math.abs(scrollTop() - expected) > USER_SCROLL_TOLERANCE) return
        const hit = findAnchorHit(anchor)
        if (!hit) return
        const delta = hit.el.getBoundingClientRect().top - hit.c.top
        if (Math.abs(delta) > 1) {
          if (anchor.root) anchor.root.scrollTop += delta
          else window.scrollBy?.(0, delta)
          expected = scrollTop()
          anchorFrames++
        }
        if (++frame < ANCHOR_FRAMES) requestAnimationFrame(step)
      }
      requestAnimationFrame(() => requestAnimationFrame(step))
    }

    function isTyping() {
      if (!cfg.pauseWhileTyping) return false
      const a = document.activeElement
      if (a && a !== document.body && a.matches?.(EDITOR_FOCUS_SELECTOR)) return true
      for (const ta of document.querySelectorAll(DRAFT_SELECTOR)) {
        if (!ta.disabled && !ta.hidden && !ta.closest('[hidden]') && String(ta.value ?? '').trim() !== '') return true
      }
      return false
    }

    const liveDoc = (path, signal) => api.net.doc(path, { queue: false, signal })
    const numericMetaSpans = (root) => [...(root?.querySelectorAll?.('.post-meta span') || [])].filter((el) => /^\d[\d,]*$/.test(el.textContent.trim()))

    function syncReplyCount(row, src, replies) {
      if (replies == null) return
      const target = numericMetaSpans(row).at(-1)
      if (!target) return
      const display = numericMetaSpans(src).at(-1)?.textContent.trim() || String(replies)
      const walker = document.createTreeWalker(target, 4), nodes = []
      let node
      while ((node = walker.nextNode())) nodes.push(node)
      if (nodes.length) nodes.forEach((n, i) => { n.nodeValue = i === nodes.length - 1 ? display : '' })
      else target.appendChild(document.createTextNode(display))
    }

    function attachNativeUnread(row, src) {
      const from = src?.querySelector?.('a.unread-topic-notice')
      if (!row || !from || row.querySelector('a.unread-topic-notice')) return
      const node = document.importNode(from, true)
      const title = row.querySelector('a.post-title:not(.post-author)')
      if (title) title.after(node)
      else row.querySelector('.post-title-row')?.appendChild(node)
    }

    function markBumped(items, token = captureContext()) {
      if (!contextActive(token)) return false
      lastBumped = items.length
      if (!items.length || !ctx.ul) return
      const href = location.href, updated = [], rows = listRowsById()
      for (const it of items) {
        const row = rows.get(it.id)
        if (!row) continue
        syncReplyCount(row, it.el, it.replies)
        attachNativeUnread(row, it.el)
        if (cfg.highlightBumped) { clearTimeout(bumpTimers.get(row)); row.classList.remove('lsb-live-bumped') }
        updated.push({ row, id: it.id })
      }
      if (cfg.highlightBumped && updated.length) void ctx.ul.offsetWidth
      for (const { row, id } of updated) {
        if (disposed || token.gen !== navGen || token.mode !== mode || ctx.ul !== token.ul || !token.ul.isConnected || location.href !== href) return false
        if (cfg.highlightBumped) {
          row.classList.add('lsb-live-bumped')
          bumpTimers.set(row, setTimeout(() => { row.classList.remove('lsb-live-bumped'); bumpTimers.delete(row) }, 2600))
        }
        try { api.emitGlobal('live-feed:list-row-updated', { id }) } catch { /* ignore */ }
      }
      return location.href === href
    }

    function announceNew(kind, n) {
      if (!n) return
      if (cfg.toastOnNew) api.ui.toast(`发现 ${n} 条新${kind}`, { title: '实时流' })
      if (cfg.notifyDesktop && typeof Notification !== 'undefined') {
        try {
          if (Notification.permission === 'granted') new Notification(`linux.sb · ${n} 条新${kind}`)
          else if (Notification.permission === 'default') Notification.requestPermission()
        } catch { /* ignore */ }
      }
    }

    async function cycleList(sharedDoc = null, token = captureContext()) {
      const seen = ctx.seen
      if (!contextActive(token) || !seen) return 0
      const path = listUrl()
      const doc = sharedDoc || await liveDoc(path, token.signal)
      if (!contextActive(token) || ctx.seen !== seen) return 0
      const remoteList = api.page.type === 'node' ? doc.querySelector('ul.node-topic-list:not(.node-node-list)') : doc
      if (!remoteList) throw new Error('节点响应缺少主题列表')
      if (!sharedDoc) publishPage(doc, path, token)
      const isPost = isPublicationSort(), priming = !!ctx.prime && !isPost, bumped = []
      let added = 0
      for (const li of remoteList.querySelectorAll('li.post-item')) {
        if (!isListRow(li)) continue
        const it = api.parse.listItem(li)
        if (!it?.id) continue
        const fp = freshnessOf(it)
        if (it.pinned) { ctx.seen.set(it.id, fp); continue }
        const prev = ctx.seen.get(it.id)
        if (prev === undefined) {
          if (!priming && (isPost ? it.id > ctx.maxId : (it.lastActiveTs || 0) > ctx.maxTs)) { pending.push(it); added++ }
          ctx.seen.set(it.id, fp)
          if (priming) { ctx.maxTs = Math.max(ctx.maxTs, it.lastActiveTs || 0); ctx.maxId = Math.max(ctx.maxId, it.id) }
        } else if (prev !== fp) {
          const q = pending.findIndex((x) => x.id === it.id)
          if (q >= 0) pending[q] = it
          bumped.push(it)
          ctx.seen.set(it.id, fp)
        }
      }
      if (priming) ctx.prime = false
      if (markBumped(bumped, token) === false || !contextActive(token)) return 0
      if (!pending.length) {
        if (bumped.length) {
          const target = ctx.ul.querySelector(`a.post-title[href="/topic/${bumped[0].id}"]`)?.closest('li.post-item')
          if (target && !loadedTarget) {
            showBanner(`↑ ${bumped.length} 个帖子有新回复`, () => {
              if (!contextActive(token)) return
              hideBanner(); anchorEpoch++; target.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
            }, { token })
          }
        }
        return 0
      }
      if (!contextActive(token)) return 0
      announceNew('帖', added)
      ctx.maxId = Math.max(ctx.maxId, ...pending.map((x) => x.id))
      ctx.maxTs = Math.max(ctx.maxTs, ...pending.map((x) => x.lastActiveTs || 0))
      const n = pending.length
      if (!contextActive(token)) return 0
      await flushOrOffer(token)
      return n
    }

    const canFlushNow = () => !!(cfg.autoInsert && pending.length && document.visibilityState !== 'hidden' && !isTyping() && (cfg.anchorScroll || nearTop()))

    async function flushOrOffer(token) {
      if (!contextActive(token) || !pending.length) return
      if (canFlushNow()) { autoInsertList(token); return }
      const m = await msgDelta()
      if (!contextActive(token) || !pending.length) return
      showBanner(`▲ ${pending.length} 条新帖${m ? ` · ${m} 条新消息` : ''} — 点击加载${isTyping() ? '（写完自动加载）' : ''}`, () => loadList(token), { token })
    }

    function autoInsertList(token) {
      const away = !nearTop()
      const n = insertPending(true, token)
      if (n && contextActive(token) && away && !pending.length) {
        showBanner(`▲ 已加载 ${n} 条新帖 — 点击回到顶部`, () => {
          if (!contextActive(token)) return
          hideBanner(); anchorEpoch++; window.scrollTo?.({ top: 0, behavior: 'smooth' })
        }, { quiet: true, token })
      }
      return n
    }

    function insertPending(silent = false, token = captureContext()) {
      if (!contextActive(token) || !pending.length) return 0
      const anchor = captureAnchor()
      hideBanner()
      const limit = Math.max(1, Math.min(200, Math.floor(Number(cfg.maxInsert) || 30)))
      const order = (a, b) => (isPublicationSort() ? b.id - a.id : (b.lastActiveTs || 0) - (a.lastActiveTs || 0) || b.id - a.id)
      pending.sort(order)
      const batch = pending.splice(0, limit)
      insertedRows = insertedRows.filter((item) => item.node.parentNode === ctx.ul)
      const additions = [], rows = listRowsById()
      for (const it of batch) {
        if (rows.has(it.id)) continue
        const node = document.importNode(it.el, true)
        ;[...node.querySelectorAll('a.unread-topic-notice')].slice(1).forEach((n) => n.remove())
        additions.push({ ...it, node })
        rows.set(it.id, node)
      }
      for (const item of additions) {
        const next = insertedRows.find((o) => order(item, o) < 0), prev = insertedRows.at(-1)
        const ref = next?.node || prev?.node.nextSibling || ctx.ul.children[pinnedCount()]
        if (prev && !next && !prev.node.nextSibling) ctx.ul.appendChild(item.node)
        else ctx.ul.insertBefore(item.node, ref || null)
        insertedRows.push(item)
        insertedRows.sort(order)
      }
      restoreAnchor(anchor)
      if (!silent) api.ui.toast(`已加载 ${additions.length} 条新帖`, { title: '实时流', type: 'success' })
      if (pending.length) showBanner(`▲ 还有 ${pending.length} 条新帖 — 继续加载`, () => loadList(token), { token })
      return additions.length
    }

    function loadList(token) {
      const n = insertPending(false, token)
      if (n) { anchorEpoch++; window.scrollTo?.({ top: 0, behavior: 'smooth' }) }
      return n
    }

    function mergeTopic(t, page) {
      const fresh = new Map(pending.map((p) => [p.postId, p]))
      let added = 0
      for (const p of t.posts) {
        if (!p.postId || p.el?.classList?.contains('quote-threads-child') || isKnownPost(p.postId)) continue
        if (!fresh.has(p.postId)) added++
        fresh.set(p.postId, p)
      }
      pending = [...fresh.values()].sort((a, b) => (a.floor || a.postId) - (b.floor || b.postId))
      ctx.pages = Math.max(ctx.pages || 1, page)
      return added
    }

    function scheduleCatchup(token) {
      clearTimeout(catchupTimer)
      catchupTimer = setTimeout(() => { catchupTimer = null; if (contextActive(token)) void cycle() }, Math.min(30000, 1000 * 2 ** Math.min(failures, 5)))
    }

    async function cycleTopic(token = captureContext()) {
      const tid = token.tid
      if (!contextActive(token) || !tid) return 0
      let page = Math.max(1, ctx.pages || 1), added = 0, pausedForPromotion = false
      try {
        for (let i = 0; i <= MAX_PAGE_CATCHUP; i++) {
          const path = api.routes.topic(tid, page)
          const doc = await liveDoc(path, token.signal)
          if (!contextActive(token)) return 0
          const t = api.parse.topic(doc)
          if (!doc.querySelector('ul.topic-post-list, li.post-entry')) throw new Error('帖子响应缺少楼层容器')
          added += mergeTopic(t, page)
          ctx.targetPages = Math.max(1, t.pages)
          if (ctx.pages > ctx.targetPages) ctx.pages = ctx.targetPages
          publishPage(doc, path, token)
          if (page >= t.pages) break
          if (promotionPoll?.token === token && promotionPoll.pages.size >= MAX_PROMOTION_PAGES) { pausedForPromotion = true; break }
          page++
        }
      } finally {
        if (contextActive(token)) {
          announceNew('回复', added)
          await offerFloors(token)
          if (contextActive(token) && ctx.pages < ctx.targetPages && (!pausedForPromotion || shouldPoll())) scheduleCatchup(token)
        }
      }
      return added
    }

    async function offerFloors(token) {
      if (!contextActive(token) || !pending.length) return
      if (cfg.autoInsert && !isTyping() && document.visibilityState !== 'hidden') { insertFloors(true, token); return }
      const m = await msgDelta()
      if (!contextActive(token) || !pending.length) return 0
      showBanner(`↓ ${pending.length} 条新回复${m ? ` · ${m} 条新消息` : ''} — 点击加载${isTyping() ? '（写完自动加载）' : ''}`, () => insertFloors(false, token), { asTopic: true, token })
    }

    function insertFloors(silent = false, token = captureContext()) {
      if (!contextActive(token) || !pending.length) return 0
      const anchor = captureAnchor(), frag = document.createDocumentFragment()
      let n = 0, first = null
      for (const p of pending) {
        if (p.postId && document.getElementById('post-' + p.postId)) { ackLivePost(p.postId); ctx.maxPostId = Math.max(ctx.maxPostId || 0, p.postId); continue }
        if (p.el?.classList?.contains('quote-threads-child')) { ackLivePost(p.postId); continue }
        const node = document.importNode(p.el, true)
        if (!first) first = node
        frag.appendChild(node)
        if (p.postId) { ackLivePost(p.postId); ctx.maxPostId = Math.max(ctx.maxPostId || 0, p.postId) }
        n += 1
      }
      pending = []
      ctx.ul.appendChild(frag)
      hideBanner()
      if (silent) {
        restoreAnchor(anchor)
        if (first) {
          loadedTarget ||= first; loadedCount += n
          showBanner(`↓ 已加载 ${loadedCount} 条新回复 — 查看新回复`, () => {
            if (!contextActive(token)) return
            const t = loadedTarget
            loadedTarget = null; loadedCount = 0; anchorEpoch++; hideBanner()
            t?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
          }, { asTopic: true, quiet: true, token })
        }
      } else {
        loadedTarget = null; loadedCount = 0; anchorEpoch++
        first?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        if (n) api.ui.toast(`已加载 ${n} 条新回复`, { title: '实时流', type: 'success' })
      }
      return n
    }

    function tryFlush() {
      const token = captureContext()
      if (!contextActive(token) || !pending.length) return false
      if (token.mode === 'topic') return !!(cfg.autoInsert && !isTyping() && document.visibilityState !== 'hidden') && insertFloors(true, token) > 0
      return canFlushNow() && autoInsertList(token) > 0
    }

    const sharePage = (page) => api.tabs.post('page', { ...page, leader: election.id, session: publisherSession, seq: ++publicationPage })

    function publishPage(doc, path, token) {
      if (!contextActive(token)) return
      const queued = promotionPoll?.token === token ? promotionPoll : null
      if (!shouldPoll() && !queued) return
      const list = doc.querySelector(mode === 'topic' ? 'ul.topic-post-list' : api.page.type === 'node' ? 'ul.node-topic-list:not(.node-node-list)' : 'ul.post-list')
      if (!list) return
      const html = list.outerHTML + (doc.querySelector('.pagination')?.outerHTML || '')
      if (html.length > 2000000) return
      const page = { key: streamKey(), path, html, batch: publication }
      if (shouldPoll()) sharePage(page)
      else queued.pages.set(path, page)
    }

    api.tabs.on('page', (data) => {
      if (disposed || !mode || !data || data.key !== streamKey() || data.leader !== election?.leaderId) return
      if (typeof data.html !== 'string' || data.html.length > 2000000 || !Number.isSafeInteger(data.seq) || !Number.isSafeInteger(data.batch)) return
      if (typeof data.session !== 'string' || data.session.length > 100) return
      let url
      try { url = new URL(data.path, location.origin) } catch { return }
      if (url.origin !== location.origin) return
      const prev = receivedPages.get(url.href)
      if (prev?.leader === data.leader && prev.session === data.session && data.seq <= prev.seq) return
      const token = captureContext()
      if (!contextActive(token)) return
      receivedPages.set(url.href, { leader: data.leader, session: data.session, seq: data.seq })
      if (receivedPages.size > 16) receivedPages.delete(receivedPages.keys().next().value)
      const doc = new DOMParser().parseFromString(data.html, 'text/html')
      if (mode === 'list') {
        const cur = new URL(listUrl(), location.origin)
        for (const u of [url, cur]) { if (u.pathname === '/index.php') u.pathname = '/'; u.searchParams.sort() }
        if (url.href !== cur.href) return
        void cycleList(doc, token).catch((e) => api.log('实时流共享列表失败', String(e)))
      } else {
        if (url.pathname.replace(/\/$/, '') !== `/topic/${ctx.tid}`) return
        const page = Number(url.searchParams.get('p') || 1)
        if (!Number.isSafeInteger(page) || page < 1) return
        if (page > ctx.pages + 1 || (page > ctx.pages && (sharedTail?.page !== ctx.pages || sharedTail?.batch !== data.batch || sharedTail?.leader !== data.leader || sharedTail?.session !== data.session))) {
          requestWake(true); return
        }
        const added = mergeTopic(api.parse.topic(doc), page)
        sharedTail = { page, batch: data.batch, leader: data.leader, session: data.session }
        announceNew('回复', added)
        void offerFloors(token)
      }
    })

    function perfEmitCycle(ms) {
      try {
        if (!api.hasHandler('perf-probe:record')) return
        api.emitGlobal('perf:span', { name: 'cycle', plugin: 'live-feed', ms, href: location.pathname + location.search, t: Date.now() })
      } catch { /* ignore */ }
    }

    async function cycle() {
      if (disposed || navigator.onLine === false) return 0
      if (!mode) init()
      if (!mode) return 0
      const token = captureContext()
      if (!contextActive(token)) return 0
      if (inflight && contextActive(inflight.token)) return inflight.promise
      inflight?.controller.abort()
      const controller = new AbortController(), key = streamKey()
      const prev = promotionPoll?.key === key && contextActive(promotionPoll.token) ? promotionPoll : null
      const op = { token: { ...token, signal: controller.signal }, controller, promise: null, key, pages: prev?.pages || new Map(), completedAt: null }
      inflight = op
      promotionPoll = !shouldPoll() && !election?.leaderId ? op : null
      clearTimeout(catchupTimer); catchupTimer = null; publication++
      const timed = api.hasHandler('perf-probe:record'), t0 = timed ? performance.now() : 0
      op.promise = (async () => {
        try {
          const fresh = token.mode === 'list' ? await cycleList(null, op.token) : await cycleTopic(op.token)
          if (inflight !== op || !contextActive(op.token)) return 0
          lastFresh = fresh; failures = 0; lastErr = null; op.completedAt = Date.now()
          return lastFresh
        } catch (e) {
          if (inflight !== op || !contextActive(op.token)) return 0
          failures++; lastErr = String(e?.message || e); api.log('实时流巡检失败', lastErr)
          return 0
        } finally {
          if (inflight === op) {
            inflight = null
            if (contextActive(op.token)) { if (timed) perfEmitCycle(performance.now() - t0); if (shouldPoll()) scheduleNext() }
          }
        }
      })()
      return op.promise
    }

    const intervalMs = () => { const s = Number(document.hidden ? cfg.bgSec : cfg.pollSec); return Math.max(1, Number.isFinite(s) ? s : 30) * 1000 }
    function scheduleNext(since = Date.now()) {
      if (timer) clearTimeout(timer)
      timer = null; nextAt = null
      if (!shouldPoll()) return
      const delay = Math.min(600000, intervalMs() * 2 ** Math.min(failures, 4))
      nextAt = Math.max(Date.now(), since + delay)
      timer = setTimeout(() => { timer = null; nextAt = null; if (shouldPoll()) void cycle() }, Math.max(0, nextAt - Date.now()))
    }

    const JITTER = Number.isFinite(Number(cfg.jitterMs)) ? Math.max(0, Number(cfg.jitterMs)) : 800
    init()
    election = api.election({
      scope: streamKey(), jitter: JITTER,
      onPromote: () => {
        const prev = promotionPoll
        promotionPoll = null
        if (prev && prev.key === streamKey() && contextActive(prev.token)) {
          deferPromotion = false
          for (const page of prev.pages.values()) sharePage({ ...page, batch: publication })
          if (prev.completedAt != null) {
            scheduleNext(prev.completedAt)
            if (mode === 'topic' && ctx.pages < ctx.targetPages) scheduleCatchup(prev.token)
            return
          }
        }
        if (deferPromotion) { deferPromotion = false; scheduleNext() }
        else void cycle()
      },
      onDemote: () => { promotionPoll = null; if (timer) clearTimeout(timer); timer = null; nextAt = null },
    })
    if (shouldPoll()) cycle()

    function requestWake(local = false) {
      if (disposed || !mode || navigator.onLine === false) return
      localWake ||= local
      if (wakeTimer) return
      const token = captureContext()
      wakeTimer = setTimeout(async () => {
        wakeTimer = null
        const force = localWake; localWake = false
        if (!contextActive(token)) return
        lastWake = Date.now()
        if (inflight) await inflight.promise
        if (!contextActive(token)) return
        if (force || shouldPoll() || !election.leaderId) void cycle()
        else api.tabs.post('wake', { key: streamKey() })
      }, Math.max(80, lastWake + 1000 - Date.now()))
    }
    api.tabs.on('wake', (d) => { if (shouldPoll() && d?.key === streamKey()) requestWake() })

    const onFocusOut = () => setTimeout(tryFlush, 0)
    const onVisible = () => { if (document.visibilityState === 'visible') { tryFlush(); requestWake() } else if (shouldPoll()) scheduleNext() }
    const onOnline = () => requestWake()
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('resize', placeBanner)
    api.on('config:changed:skin', () => requestAnimationFrame(placeBanner))
    api.onDispose(() => {
      disposed = true; navGen++; teardown()
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('resize', placeBanner)
    })

    msgDelta().catch(() => {})
    api.on('route:changed', () => { deferPromotion = true; init(); if (shouldPoll() && !timer) scheduleNext() })
    api.on('spa:view-restored', () => {
      deferPromotion = false; init()
      const token = captureContext()
      if (!contextActive(token)) return
      if (shouldPoll() || !election.leaderId || election.leaderId === election.id) void cycle()
      else requestWake()
    })
    api.on('topic:posts-added', (posts) => {
      if (mode !== 'topic') return
      for (const p of posts) ackLivePost(p.postId)
      pending = pending.filter((p) => p.postId && !ctx.seenPosts.has(p.postId) && !document.getElementById('post-' + p.postId))
      if (!pending.length && !loadedTarget) hideBanner()
    })
    api.dom.each('li.post-entry', (li) => {
      if (mode !== 'topic') return
      const id = Number((li.id || '').match(/^post-(\d+)/)?.[1] || 0)
      if (id) ackLivePost(id)
    })
    api.dom.each(api.sel?.listItems || 'ul.post-list > li.post-item', (li) => {
      if (mode !== 'list' || !ctx.seen || ctx.capturedEls?.has(li) || !ctx.ul?.contains(li)) return
      const cl = li.classList
      if (cl.contains('notification-item') || cl.contains('post-entry') || cl.contains('user-follow-user-item')
        || cl.contains('topic-collections-collection-row') || cl.contains('node-node-row')) return
      const it = api.snapshot?._listByEl?.get(li) || api.parse.listItem(li)
      if (!it?.id) return
      if (it.url && !/^\/topic\/[1-9]\d*\/?$/.test(it.url) && !isListRow(li)) return
      ctx.seen.set(it.id, freshnessOf(it))
    })

    api.handle('live-feed:debug', () => ({
      role: () => election.role, election: () => election.state(), mode: () => mode, pending: () => pending.length,
      baseline: () => ({ ...ctx, seen: ctx.seen ? ctx.seen.size : undefined }), autoInsert: () => !!cfg.autoInsert,
      lastErr: () => lastErr, lastFresh: () => lastFresh, lastBumped: () => lastBumped, nextAt: () => nextAt,
      intervalFor: (hidden) => (hidden ? cfg.bgSec : cfg.pollSec) * 1000, pollOnce: () => cycle(), demote: () => election.demote(),
      load: () => { const t = captureContext(); return t.mode === 'topic' ? insertFloors(false, t) : insertPending(false, t) },
      bannerVisible: () => !!banner && banner.style.display !== 'none',
      bannerText: () => banner?.querySelector('.lsb-live-txt')?.textContent || '',
      clickBanner: () => bannerAction?.(), typing: () => isTyping(), canFlush: () => canFlushNow(), tryFlush,
      anchorFrames: () => anchorFrames, freshness: (id) => ctx.seen?.get(Number(id)),
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
