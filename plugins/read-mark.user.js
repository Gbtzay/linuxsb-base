// ==UserScript==
// @name         LSB·已读置灰
// @namespace    https://linux.sb/
// @version      1.0.7
// @description  列表里看过的帖子整行变灰。已读到当前评论数时清理站点未读提示。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'read-mark', name: '已读置灰', version: '1.0.7',
    description: '看过的帖子在列表中变灰；读到当前评论数后清理站点未读提示',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      dim: { type: 'select', label: '置灰强度', default: '中', options: ['轻', '中', '重'] },
      keepDays: { type: 'number', label: '记录保留天数', default: 180 },
      cap: { type: 'number', label: '最多保存帖子数', default: 3000 },
    },
  }

  function setup(api) {
    let cfg = api.config(), topicSeenPosts = new Set(), repaintTimer = null
    api.on('config:changed:read-mark', () => { cfg = api.config(); restyle() })

    const loadAll = () => api.store.get('marks', {}) || {}
    function prune(all) {
      const deadline = Date.now() - cfg.keepDays * 864e5
      return Object.fromEntries(Object.entries(all).filter(([, r]) => r.ts > deadline).sort((a, b) => b[1].ts - a[1].ts).slice(0, Math.max(100, cfg.cap)))
    }
    const save = (all) => api.store.set('marks', prune(all))
    function markSeen(tid, w, r) {
      if (tid == null) return null
      const all = loadAll(), prev = all[tid] || {}
      const rec = { ts: Date.now(), w: Math.max(prev.w || 0, w || 0), r: r != null ? r : prev.r }
      all[tid] = rec; save(all)
      return rec
    }

    function markOpenTopic(useSnapshot = false) {
      if (api.page.type !== 'topic') { topicSeenPosts = new Set(); return }
      const tid = api.page.id
      const posts = api.dom.posts()
      topicSeenPosts = new Set()
      for (let i = 0; i < posts.length; i++) {
        const pid = Number((posts[i].id || '').match(/^post-(\d+)$/)?.[1] || 0)
        if (pid) topicSeenPosts.add(pid)
      }
      let topic = useSnapshot && api.snapshot?.topic && api.snapshot.page?.type === 'topic' && api.snapshot.page?.id === tid ? api.snapshot.topic : null
      if (!topic) {
        try { topic = api.parse.topic(document) } catch { /* fallback */ }
        if (!topic) topic = api.snapshot?.topic || null
      }
      markSeen(tid, Math.max(0, ...(topic?.posts || []).map((p) => p.ts || 0)), topic?.replies != null ? topic.replies : null)
    }
    markOpenTopic(true)
    api.on('topic:posts-added', (posts) => {
      if (api.page.type !== 'topic' || !posts.length) return
      const tid = api.page.id, fresh = posts.filter((p) => p.postId && !topicSeenPosts.has(p.postId))
      for (const p of posts) if (p.postId) topicSeenPosts.add(p.postId)
      if (!fresh.length) return
      const prev = loadAll()[tid]
      markSeen(tid, Math.max(0, ...fresh.map((p) => p.ts || 0)), prev?.r != null ? prev.r + fresh.length : null)
    })

    const DIM = { 轻: 0.7, 中: 0.55, 重: 0.35 }
    const LIST_ITEMS = api.sel?.listItems || 'ul.post-list > li.post-item:not(.post-entry):not(.topic-collections-collection-row)'
    const isReadAt = (rec, it) => (it.replies != null && rec.r != null ? it.replies <= rec.r : it.lastActiveTs != null && rec.w != null ? it.lastActiveTs <= rec.w : true)

    function restyle() {
      let el = document.getElementById('lsb-read-mark-style')
      if (!el) { el = document.createElement('style'); el.id = 'lsb-read-mark-style'; document.head.appendChild(el) }
      el.textContent = `li.post-item.lsb-seen{opacity:${DIM[cfg.dim] ?? 0.55}}li.post-item.lsb-seen .post-title{color:var(--text-soft,#6b7280)}li.post-item.lsb-seen img{filter:grayscale(.8)}`
    }
    restyle()

    function paint(li, all) {
      let href = ''
      const titles = li.getElementsByClassName('post-title')
      for (let i = 0; i < titles.length; i++) {
        const a = titles[i]
        if (a.tagName === 'A' && !a.classList.contains('post-author')) { href = a.getAttribute('href') || ''; break }
      }
      const id = /\/topic_collection\//.test(href) ? null : Number(href.match(/\/topic\/(\d+)/)?.[1])
      const rec = id && all[id], it = rec && api.parse.listItem(li), seen = !!it && it.id === id
      li.classList.toggle('lsb-seen', seen)
      if (seen && isReadAt(rec, it)) {
        const notices = li.getElementsByClassName('unread-topic-notice')
        for (let i = notices.length - 1; i >= 0; i--) if (notices[i].tagName === 'A') notices[i].remove()
        li.classList.remove('lsb-live-bumped')
      }
    }

    function paintTopic(id) {
      const tid = Number(id)
      if (!Number.isSafeInteger(tid) || tid <= 0) return
      let all
      for (const title of document.querySelectorAll(`a.post-title:not(.post-author)[href*="/topic/${tid}"]`)) {
        const li = title.closest('li.post-item')
        if (!li?.matches(LIST_ITEMS) || li.querySelector('a.post-title:not(.post-author)') !== title) continue
        if (Number(title.getAttribute('href').match(/\/topic\/(\d+)/)?.[1]) === tid) paint(li, all ||= loadAll())
      }
    }

    function hasAnyMark(all) {
      for (const k in all) if (Object.prototype.hasOwnProperty.call(all, k)) return true
      return false
    }

    function paintRows(items, preFiltered = false) {
      const all = loadAll()
      if (!hasAnyMark(all) && document.getElementsByClassName('lsb-seen').length === 0) return
      for (let i = 0; i < items.length; i++) {
        const li = items[i]
        if (li.isConnected && (preFiltered || li.matches(LIST_ITEMS))) paint(li, all)
      }
    }
    const paintAll = () => paintRows(api.dom.items(), true)

    api.on('dom:list-added', paintRows)
    paintAll()
    api.on('route:changed', () => {
      markOpenTopic()
      if (repaintTimer !== null) clearTimeout(repaintTimer)
      repaintTimer = setTimeout(() => { repaintTimer = null; paintAll() }, 50)
    })
    api.onDispose(() => { if (repaintTimer !== null) clearTimeout(repaintTimer); repaintTimer = null })
    api.on('live-feed:list-row-updated', ({ id } = {}) => paintTopic(id))

    api.ui.configTab({
      name: '已读置灰', order: 40,
      render(host) {
        const total = Object.keys(loadAll()).length
        host.insertAdjacentHTML('beforeend', '<div style="height:10px"></div>')
        const info = document.createElement('div')
        info.className = 'lsb-row-desc'; info.style.marginBottom = '10px'
        info.textContent = `本地已记录 ${total} 帖。已读到当前评论数时清理站点未读提示；置灰只改外观。`
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空全部已读记录（全部恢复原色）'
        clear.onclick = async () => {
          if (await api.ui.confirm('清空全部已读记录？列表将恢复未读外观。')) { api.store.set('marks', {}); paintAll(); api.ui.showTab('read-mark') }
        }
        host.append(info, clear)
      },
    })

    api.handle('read-mark:debug', () => ({
      all: loadAll, seen: (id) => !!loadAll()[Number(id)], rec: (id) => loadAll()[Number(id)] || null,
      mark: (id, w, r) => markSeen(Number(id), w, r),
      forget: (id) => { const a = loadAll(); delete a[Number(id)]; save(a) },
      clear: () => api.store.set('marks', {}),
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
