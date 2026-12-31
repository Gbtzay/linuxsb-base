// ==UserScript==
// @name         LSB·断点续读
// @namespace    https://linux.sb/
// @version      1.0.9
// @description  记住每个帖子读到的楼层；再次进入时提示「继续阅读」，并把没读过的楼层标为 NEW。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'resume-reading', name: '断点续读', version: '1.0.9',
    description: '记住每帖读到哪层，回来一键续读，未读楼层标 NEW',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      minAsk: { type: 'number', label: '至少读到第几楼才提示续读', default: 3 },
      autoJump: { type: 'switch', label: '同一页时自动跳转（不再弹条）', default: false },
      keepDays: { type: 'number', label: '记录保留天数', default: 120 },
      cap: { type: 'number', label: '最多保存帖子数', default: 500 },
    },
  }

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:resume-reading', () => { cfg = api.config() })
    const tidOf = () => api.page.id
    const clearMarker = () => api.store.get('positions-cleared', '')
    const validPoint = (f, p) => Number.isSafeInteger(f) && f >= 0 && Number.isSafeInteger(p) && p >= 1
    const floorOf = (li) => {
      const raw = li.getAttribute('data-floor')
      if (raw && /^\d+$/.test(raw)) return Number(raw)
      const m = (li.querySelector('.post-floor')?.textContent || '').match(/#?\s*(\d+)\s*$/)
      return m ? Number(m[1]) : 0
    }

    function loadAll() {
      const all = api.store.get('positions', {})
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {}
    }
    function prune(all) {
      const deadline = Date.now() - cfg.keepDays * 864e5
      const list = Object.entries(all).filter(([, r]) => r?.ts > deadline).sort((a, b) => b[1].ts - a[1].ts).slice(0, Math.max(50, cfg.cap))
      return Object.fromEntries(list)
    }
    function saveRec(rec, tidArg) {
      const t = tidArg || tidOf()
      if (!Number.isSafeInteger(Number(t)) || Number(t) <= 0) return null
      const all = loadAll()
      const old = all[t]
      const oldFloor = Number(old?.f), oldPage = Number(old?.p || 1), floor = Number(rec.f), page = Number(rec.p || 1)
      const keep = validPoint(oldFloor, oldPage) && (!validPoint(floor, page) || oldFloor >= floor)
      if (!keep && !validPoint(floor, page)) return null
      const next = { ...old, ...rec, f: keep ? oldFloor : floor, p: keep ? oldPage : page, ts: Math.max(Number(old?.ts) || 0, rec.ts || Date.now()) }
      if (!next.title && old?.title) next.title = old.title
      if ((old?.observedAt || 0) > (rec.observedAt || 0)) {
        next.observedAt = old.observedAt; next.observedReplies = old.observedReplies
      }
      api.store.set('positions', prune({ ...all, [t]: next }))
      api.emit('changed', { topicId: Number(t) })
      return next
    }
    const load = () => loadAll()[tidOf()] || null

    function records() {
      return Object.entries(prune(loadAll())).flatMap(([id, r]) => {
        const topicId = Number(id), floor = Number(r.f), page = Number(r.p || 1)
        if (!Number.isSafeInteger(topicId) || topicId <= 0 || !Number.isSafeInteger(floor) || floor < 0
          || !Number.isSafeInteger(page) || page < 1 || !Number.isFinite(Number(r.ts))) return []
        const href = api.routes.topic(topicId, page) + (floor > 0 ? `${page > 1 ? '&' : '?'}floor=${floor}` : '')
        return [{ topicId, title: typeof r.title === 'string' ? r.title : '', floor, page, updatedAt: Number(r.ts), source: 'resume-reading', href, ...(Number.isSafeInteger(r.observedReplies)&&r.observedReplies>=0&&Number.isFinite(r.observedAt)?{observedReplies:r.observedReplies,observedAt:r.observedAt}:{}) }]
      }).sort((a, b) => b.updatedAt - a.updatedAt || b.topicId - a.topicId)
    }
    api.handle('resume-reading:list', records)
    api.handle('resume-reading:get', ({ topicId } = {}) => records().find((r) => r.topicId === Number(topicId)) || null)

    function startTopic() {
      const topicId = api.page.id, page = api.page.page || 1, title = api.snapshot?.topic?.title || ''
      const marker = clearMarker(), disposers = [], own = (fn) => disposers.push(fn), hideTimers = new Set(), hiding = new WeakSet()
      let alive = true, curFloor = 0, dirty = false
      const saveHere = rec => marker === clearMarker() ? saveRec({ title, ...rec }, topicId) : null

      function throttle(fn, wait) {
        let t = null, last = 0
        own(() => clearTimeout(t))
        return () => {
          if (!alive) return
          const rem = wait - (Date.now() - last)
          if (rem <= 0) { clearTimeout(t); t = null; last = Date.now(); fn() }
          else if (!t) t = setTimeout(() => { t = null; last = Date.now(); if (alive) fn() }, rem)
        }
      }
      const flush = () => { if (!dirty) return; dirty = false; saveHere({ f: curFloor, p: page }) }
      const flushLater = throttle(flush, 1200)

      function lastVisibleFloor() {
        let max = 0
        for (const li of document.querySelectorAll('li.post-entry')) {
          const r = li.getBoundingClientRect?.() || { top: 0, height: 0, width: 0 }
          if (!r.height && !r.width) continue
          if (r.top <= window.innerHeight * 0.72) { const f = floorOf(li); if (f > max) max = f }
          else break
        }
        return max
      }
      const onScroll = throttle(() => {
        const f = lastVisibleFloor()
        if (f > curFloor) { curFloor = f; dirty = true; flushLater() }
        if (valid && f > 0) scheduleHideUpTo(f)
      }, 600)
      const onVisibility = () => { if (document.hidden) flush() }

      const saved = loadAll()[topicId] || null
      const valid = saved && saved.f >= (cfg.minAsk || 3)
      curFloor = Number(saved?.f) || 0
      const observedTopic=api.snapshot?.topic
      const observed=Number(observedTopic?.id)===Number(topicId)?observedTopic.replies:null
      const observation=Number.isSafeInteger(observed)&&observed>=0?{observedReplies:observed,observedAt:Date.now()}:{}
      saveHere({ f: saved?.f || 0, p: saved?.p || page, ...observation })

      api.ui.style(
        '.lsb-new{display:inline-block;margin-left:6px;font-size:10px;font-weight:700;color:#fff;background:var(--brand,#5eaaa0);border-radius:4px;padding:1px 5px;vertical-align:middle;line-height:1.3}' +
        'li.post-entry.lsb-flash{background:var(--warning-soft,#fff3d6)!important;transition:background 1.4s ease}' +
        '.lsb-resume-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:64px;z-index:99997;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:var(--panel,#fff);border:1px solid var(--line,#ddd);color:var(--text,#222);font-size:13px;box-shadow:0 6px 20px var(--shadow-medium,rgba(0,0,0,.2))}' +
        '.lsb-resume-bar .lsb-btn{white-space:nowrap}',
      )

      const newAnchor = (li) => [...li.querySelectorAll('.post-user-group')].find((g) => g.classList.contains('user-uid-badge') || /^UID\b/i.test((g.textContent || '').trim())) || li.querySelector('a.post-title.post-author')
      function setUnread(li, unread) {
        li.classList.toggle('lsb-unread', unread)
        let badge = li.querySelector('.lsb-new')
        if (!unread) { badge?.remove(); return }
        if (!badge) { badge = document.createElement('span'); badge.className = 'lsb-new'; badge.textContent = 'NEW' }
        const anchor = newAnchor(li)
        if (anchor) { if (badge.previousElementSibling !== anchor) anchor.after(badge) }
        else if (!li.contains(badge)) li.appendChild(badge)
      }
      function scheduleHideUpTo(readFloor) {
        for (const li of document.querySelectorAll('li.post-entry.lsb-unread')) {
          const f = floorOf(li)
          if (!(f > 0) || f > readFloor || hiding.has(li)) continue
          hiding.add(li)
          const t = setTimeout(() => { hideTimers.delete(t); setUnread(li, false) }, 5000)
          hideTimers.add(t)
        }
      }
      function markUnread(fromFloor) {
        let n = 0
        for (const li of document.querySelectorAll(api.sel.topicPosts)) {
          const unread = floorOf(li) > fromFloor
          setUnread(li, unread)
          if (unread) n++
        }
        return n
      }
      const markNode = (li) => { if (valid) setUnread(li, floorOf(li) > saved.f) }
      const unreadCount = valid ? markUnread(saved.f) : 0
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('pagehide', flush)
      document.addEventListener('visibilitychange', onVisibility)
      own(() => {
        window.removeEventListener('scroll', onScroll)
        window.removeEventListener('pagehide', flush)
        document.removeEventListener('visibilitychange', onVisibility)
        for (const t of hideTimers) clearTimeout(t)
        hideTimers.clear(); flush()
        for (const li of document.querySelectorAll('li.post-entry.lsb-unread, li.post-entry.lsb-flash')) { setUnread(li, false); li.classList.remove('lsb-flash') }
      })
      onScroll()

      function floorEl(floor) {
        const n = Number(floor)
        if (!Number.isFinite(n) || n <= 0) return document.querySelector('li.post-entry:not([data-floor])') || document.querySelector(`${api.sel.postEntry}:first-child`) || document.querySelector(api.sel.postEntry)
        return document.querySelector(`${api.sel.postEntry}[data-floor="${n}"]`) || [...document.querySelectorAll(api.sel.postEntry)].find((li) => floorOf(li) === n) || null
      }
      function jump(floor) {
        const el = floorEl(floor)
        if (!el) { api.ui.toast(`#${floor} 楼不在当前页`, { type: 'error' }); return false }
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }) } catch { /* jsdom */ }
        el.classList.add('lsb-flash')
        const t = setTimeout(() => { hideTimers.delete(t); el.classList.remove('lsb-flash') }, 1800)
        hideTimers.add(t)
        return true
      }

      if (valid) {
        const samePage = saved.p === page
        if (samePage && cfg.autoJump) jump(saved.f)
        else {
          const bar = document.createElement('div'), info = document.createElement('span'), go = document.createElement('button'), no = document.createElement('button')
          bar.className = 'lsb-resume-bar'
          info.textContent = `上次读到 #${saved.f}${unreadCount ? ` · 还有 ${unreadCount} 层没看` : ''}${samePage ? '' : ` · 在第 ${saved.p} 页`}`
          go.className = 'lsb-btn is-primary'; go.textContent = samePage ? '接着看' : `去第 ${saved.p} 页`
          go.onclick = () => { if (marker === clearMarker()) { if (samePage) jump(saved.f); else window.location.assign(api.routes.topic(topicId, saved.p)) } bar.remove() }
          no.className = 'lsb-btn'; no.textContent = '忽略'; no.onclick = () => bar.remove()
          bar.append(info, go, no); document.body.appendChild(bar)
          const autoHide = setTimeout(() => bar.remove(), 15000)
          own(() => { clearTimeout(autoHide); bar.remove() })
        }
      }

      return {
        marker, jump, markNode, unreadCount,
        saveFloor: (f) => { if (!alive) return null; curFloor = Math.max(curFloor, f); return saveHere({ f, p: page }) },
        markCount: () => markUnread(curFloor || (saved ? saved.f : 0)),
        dispose() { alive = false; for (const fn of disposers.splice(0)) fn() },
      }
    }

    let session = null, sessionKey = ''
    function syncTopic() {
      const key = api.page.type === 'topic' ? `${api.page.id}:${api.page.page || 1}` : ''
      if (key === sessionKey) return
      session?.dispose(); session = null; sessionKey = key
      if (key) session = startTopic()
    }
    syncTopic()
    api.on('route:changed', syncTopic)
    api.dom.each('li.post-entry', (li) => session?.markNode(li))
    api.onDispose(() => { session?.dispose(); session = null })
    let seenClear
    function observeClear({ marker } = {}) {
      if (!marker || marker === seenClear || marker !== clearMarker()) return
      seenClear = marker
      if (session && session.marker !== marker) { session.dispose(); session = null }
      api.emit('changed', {})
    }
    api.tabs?.on?.('cleared', observeClear)

    const timeAgo = (ts) => {
      const s = Math.max(1, (Date.now() - ts) / 1000)
      return s < 3600 ? `${Math.floor(s / 60)} 分钟前` : s < 86400 ? `${Math.floor(s / 3600)} 小时前` : `${Math.floor(s / 86400)} 天前`
    }

    api.ui.tab({
      name: '阅读历史', order: 60,
      render(host) {
        const all = loadAll(), rows = Object.entries(all).sort((a, b) => b[1].ts - a[1].ts).slice(0, 30)
        if (!rows.length) { host.innerHTML = '<div class="lsb-empty">还没有阅读记录。</div>'; return }
        host.innerHTML = `<div class="lsb-row-desc" style="margin-bottom:8px">共 ${Object.keys(all).length} 帖有记录（上限 ${cfg.cap}）</div>` +
          rows.map(([id, r]) => `<div class="lsb-row"><div class="lsb-row-main"><a class="lsb-row-name" href="${api.routes.topic(Number(id), r.p || 1)}">${api.util.esc(r.title || '帖子 #' + id)}</a><div class="lsb-row-desc">读到 #${r.f} · ${r.p > 1 ? `第 ${r.p} 页 · ` : ''}${timeAgo(r.ts)}</div></div></div>`).join('')
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空全部记录'; clear.style.marginTop = '10px'
        clear.onclick = async () => {
          if (!await api.ui.confirm('确定清空所有阅读记录？不可恢复。重新打开帖子后才会记录新位置。')) return
          if (api.signal?.aborted) return
          const marker = Date.now().toString(36) + ':' + Math.random().toString(36).slice(2)
          try {
            api.store.set('positions-cleared', marker)
            if (clearMarker() !== marker) throw new Error('clear marker not saved')
            api.store.set('positions', {})
            if (Object.keys(loadAll()).length) throw new Error('positions not cleared')
          } catch {
            api.ui.toast('无法清空阅读记录，请检查本地存储后重试。', { type: 'error' })
            return
          }
          observeClear({ marker }); api.tabs?.post?.('cleared', { marker })
          api.ui.toast('已清空', { type: 'success' })
          if (host.isConnected) api.ui.showTab('resume-reading')
        }
        host.appendChild(clear)
      },
    })

    api.handle('resume-reading:debug', () => ({
      load, saveRec, all: loadAll, saveFloor: (f) => session?.saveFloor(f),
      barVisible: () => !!document.querySelector('.lsb-resume-bar'),
      markCount: () => session?.markCount() || 0, unreadCount: session?.unreadCount || 0,
      jump: (floor) => session?.jump(floor) || false,
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
