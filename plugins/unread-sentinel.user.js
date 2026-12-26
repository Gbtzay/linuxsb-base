// ==UserScript==
// @name         LSB·未读哨兵
// @namespace    https://linux.sb/
// @version      1.0.17
// @description  后台低频巡检首页；新回复/新主题走标题角标与消息箱，左栏「我的通知」红点抄个人卡原生数字（不打开通知页）。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'unread-sentinel', name: '未读哨兵', version: '1.0.17',
    description: '低频巡检首页新动态；跨标签选主去重；标题角标 + 通知 + 消息箱；左栏通知红点跟个人卡走',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      intervalMin: { type: 'number', label: '巡检间隔 (分钟)', default: 3 },
      jitterMs: { type: 'number', label: '选主随机延迟 (ms)', default: 1200 },
      badgeInTitle: { type: 'switch', label: '标题栏未读角标', default: true },
      notifyDesktop: { type: 'switch', label: '桌面通知', default: false },
    },
  }

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:unread-sentinel', () => { cfg = api.config(); if (election.isLeader) scheduleNext() })
    const origTitle = document.title, probe = {}
    let timer = null, inflight = null, notifyFresh = false, nextAt = null, lastErr = null
    const JITTER = Number.isFinite(Number(cfg.jitterMs)) ? Math.max(0, Number(cfg.jitterMs)) : 1200

    const seenGet = () => api.store.get('seen', {}) || {}
    const seenSet = (m) => api.store.set('seen', m)
    const inboxGet = () => api.store.get('inbox', []) || []
    const inboxSet = (arr) => api.store.set('inbox', arr.slice(0, 100))
    const lastOpenTs = () => api.store.get('lastOpenTs', 0)
    const storedCount = () => Math.max(0, Number(api.store.get('notifyCount', 0)) || 0)

    api.ui.style('.lsb-notify-badge{display:none!important}')

    const isUserCardNotify = (a) => !a.classList.contains('nav-mine') && !a.classList.contains('tab') && !!a.closest('.user-card, .user-links, [data-lsb-shell-me]')
    const isKeywordFilterBadge = (el) => !!(el.classList.contains('home-keyword-filter-count') || el.closest('.home-keyword-filter-button'))
    function badgeEls(a) {
      if (!a.firstElementChild) return []
      const out = []
      const walk = (node) => {
        for (let c = node.firstElementChild; c; c = c.nextElementSibling) {
          const cl = c.classList
          if ((cl.contains('notify-badge') || cl.contains('notification-unread') || cl.contains('mobile-nav-unread')) && !isKeywordFilterBadge(c)) out.push(c)
          if (c.firstElementChild) walk(c)
        }
      }
      walk(a)
      return out
    }

    function notifyHosts() {
      const hosts = [...document.querySelectorAll('a[href*="tab=notifications"]')].filter((a) => !/[?&]p=/.test(a.getAttribute('href') || ''))
      const mine = document.getElementsByClassName('nav-mine')[0]
      if (mine && mine.tagName === 'A' && !hosts.includes(mine)) hosts.push(mine)
      return hosts
    }

    const rememberOrig = (el) => { if (!el.hasAttribute('data-lsb-notify-orig')) el.setAttribute('data-lsb-notify-orig', el.textContent || '') }
    function showNative(el, label) {
      rememberOrig(el); el.textContent = label; el.hidden = false
      el.removeAttribute('data-lsb-notify-hid'); el.style.removeProperty('display')
    }
    function hideNative(el) {
      rememberOrig(el); el.textContent = ''; el.setAttribute('data-lsb-notify-hid', '')
      el.style.setProperty('display', 'none', 'important')
    }

    function stripNotificationUnread(a) {
      if (!a.firstElementChild) return
      const els = a.getElementsByClassName('notification-unread')
      while (els.length) els[0].remove()
    }

    function paintNotify(n, preHosts = null) {
      const count = Math.max(0, Number(n) || 0), label = count > 9 ? '9+' : String(count)
      const oldBadges = document.getElementsByClassName('lsb-notify-badge')
      while (oldBadges.length) oldBadges[0].remove()
      const hosts = preHosts || notifyHosts()
      for (let i = 0; i < hosts.length; i++) {
        const a = hosts[i]
        if (isUserCardNotify(a)) stripNotificationUnread(a)
        const natives = badgeEls(a)
        if (count <= 0) {
          for (const el of natives) { if (el.hasAttribute('data-lsb-notify')) el.remove(); else hideNative(el) }
          continue
        }
        if (natives.length) { for (const el of natives) showNative(el, label); continue }
        if (a.classList.contains('nav-mine') || a.classList.contains('tab')) continue
        const el = document.createElement('span')
        el.className = 'notify-badge'; el.setAttribute('data-lsb-notify', ''); el.textContent = label
        a.append(el)
      }
    }

    function paintStored(preHosts = null) {
      const hosts = preHosts || notifyHosts()
      for (let i = 0; i < hosts.length; i++) if (isUserCardNotify(hosts[i])) stripNotificationUnread(hosts[i])
      const n = storedCount()
      if (n > 0 || notifyFresh) paintNotify(n, hosts)
    }

    function applyNotify(n, preHosts = null) {
      const count = Math.max(0, Number(n) || 0)
      notifyFresh = true; api.store.set('notifyCount', count); paintNotify(count, preHosts); api.tabs.post('notify', { count })
    }

    function countNativeNotify(root, preHosts = null) {
      const raw = preHosts || [...root.querySelectorAll('a[href*="tab=notifications"]')]
      const as = []
      for (let i = 0; i < raw.length; i++) {
        const a = raw[i]
        const href = a.getAttribute('href') || ''
        if (href.includes('tab=notifications') && !/[?&]p=/.test(href) && isUserCardNotify(a)) as.push(a)
      }
      if (!as.length) return null
      let max = 0, sawNative = false, sawOurs = false
      for (const a of as) {
        for (const el of badgeEls(a)) {
          if (el.hasAttribute('data-lsb-notify') || el.hasAttribute('data-lsb-notify-hid')) { sawOurs = true; continue }
          sawNative = true
          const rawTxt = (el.textContent || '').trim(), n = rawTxt === '9+' ? 10 : parseInt(rawTxt, 10)
          if (Number.isFinite(n) && n > max) max = n
        }
      }
      return sawNative ? max : sawOurs ? null : 0
    }

    const isOwnNotifyPage = (p = api.page) => p?.type === 'user' && p.tab === 'notifications' && !api.me.guest && api.me.uid != null && Number(p.id) === Number(api.me.uid)
    function applyNotifyFrom(root, preHosts = null) {
      if (isOwnNotifyPage() || api.me.guest || api.me.uid == null) { applyNotify(0, preHosts); return true }
      const n = countNativeNotify(root, preHosts)
      if (n != null) { applyNotify(n, preHosts); return true }
      return false
    }
    function refreshNotifyFromHere(preHosts = null) {
      const hosts = preHosts || notifyHosts()
      if (isOwnNotifyPage()) { applyNotify(0, hosts); return }
      if (!applyNotifyFrom(document, hosts)) paintStored(hosts)
    }

    const unreadCount = () => inboxGet().filter((x) => x.lastTs > lastOpenTs()).length
    function applyTitle() {
      if (!cfg.badgeInTitle) return
      const n = unreadCount()
      document.title = n > 0 ? `(${n}) ${origTitle}` : origTitle
    }

    api.tabs.on('events', ({ items, drop }) => {
      if (Array.isArray(drop) && drop.length) {
        const dropSet = new Set(drop.map(Number))
        inboxSet(inboxGet().filter((x) => !dropSet.has(Number(x.id))))
      }
      if (items?.length) mergeInbox(items)
      applyTitle()
    })
    api.tabs.on('notify', ({ count }) => {
      const next = isOwnNotifyPage() ? 0 : count
      notifyFresh = true; api.store.set('notifyCount', next); paintNotify(next)
    })
    api.on('route:changed', () => refreshNotifyFromHere())
    const initialHosts = []
    let initialScan = true
    api.dom.each('a[href*="tab=notifications"], a.nav-mine', (a) => {
      if (initialScan) {
        const href = a.getAttribute('href') || ''
        if (a.classList.contains('nav-mine') || !/[?&]p=/.test(href)) initialHosts.push(a)
        return
      }
      if (isOwnNotifyPage()) applyNotify(0); else paintStored()
    })
    initialScan = false

    applyTitle()
    refreshNotifyFromHere(initialHosts)

    const election = api.election({
      onPromote: () => cycle(),
      onDemote: () => { if (timer) clearTimeout(timer); timer = null; nextAt = null },
      jitter: JITTER,
    })

    async function cycle(force = false) {
      if (inflight || (election.role === 'follower' && !force)) return inflight
      inflight = (async () => {
        try {
          probe.at = Date.now()
          const doc = await api.net.doc('/')
          applyNotifyFrom(doc)
          const parsed = api.parse.list(doc)
          probe.parsed = parsed.length
          const items = parsed.filter((x) => x.id && x.lastActiveTs)
          probe.items = items.length
          const seen = seenGet()
          probe.seenBefore = Object.keys(seen).length
          const fresh = [], pinnedIds = new Set()
          for (const it of items) {
            const prev = seen[it.id]
            seen[it.id] = Math.max(prev || 0, it.lastActiveTs)
            if (it.pinned) { pinnedIds.add(it.id); continue }
            if (prev == null || it.lastActiveTs > prev) fresh.push({ id: it.id, title: it.title, lastTs: it.lastActiveTs, replies: it.replies })
          }
          seenSet(Object.fromEntries(Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 400)))
          if (pinnedIds.size) {
            const kept = inboxGet().filter((x) => !pinnedIds.has(Number(x.id)))
            if (kept.length !== inboxGet().length) { inboxSet(kept); applyTitle() }
          }
          probe.fresh = fresh.length
          if (fresh.length) {
            fresh.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0))
            mergeInbox(fresh); applyTitle()
            if (!force) announce(fresh)
          }
          if (fresh.length || pinnedIds.size) api.tabs.post('events', { items: fresh, drop: [...pinnedIds] })
        } catch (e) {
          lastErr = String(e?.message || e); api.log('sentinel 巡检失败', lastErr)
        } finally {
          inflight = null
          if (election.isLeader) scheduleNext()
        }
      })()
      return inflight
    }

    function mergeInbox(items) {
      const inbox = inboxGet()
      for (const it of items) {
        const ts = it.lastTs ?? it.ts ?? 0, exist = inbox.find((x) => x.id === it.id)
        if (exist) { exist.lastTs = Math.max(exist.lastTs || 0, ts); exist.count = (exist.count || 1) + 1; exist.title = it.title || exist.title }
        else inbox.unshift({ ...it, lastTs: ts, count: 1, firstTs: Date.now() })
      }
      inbox.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0))
      inboxSet(inbox)
    }

    function announce(items) {
      const names = items.slice(0, 3).map((x) => x.title).join('、')
      api.ui.toast(`${items.length} 个帖子有新动态：${names}${items.length > 3 ? ' 等' : ''}`, { title: '未读哨兵', timeout: 5000 })
      if (cfg.notifyDesktop && typeof Notification !== 'undefined') {
        try {
          if (Notification.permission === 'granted') new Notification(`linux.sb · ${items.length} 条新动态`, { body: names })
          else if (Notification.permission === 'default') Notification.requestPermission()
        } catch { /* ignore */ }
      }
    }

    function scheduleNext() {
      if (timer) clearTimeout(timer)
      nextAt = Date.now() + cfg.intervalMin * 60000
      timer = setTimeout(() => cycle(), cfg.intervalMin * 60000)
      timer.unref?.()
    }

    api.onDispose(() => {
      if (timer) clearTimeout(timer)
      timer = null; document.title = origTitle
      document.querySelectorAll('.lsb-notify-badge, [data-lsb-notify]').forEach((el) => el.remove())
      document.querySelectorAll('[data-lsb-notify-orig]').forEach((el) => {
        el.style.removeProperty('display'); el.hidden = false; el.removeAttribute('data-lsb-notify-hid')
        el.textContent = el.getAttribute('data-lsb-notify-orig') || ''; el.removeAttribute('data-lsb-notify-orig')
      })
    })

    api.ui.tab({
      id: 'unread-sentinel-inbox', name: '消息箱', order: 63,
      render(host) {
        api.store.set('lastOpenTs', Date.now()); applyTitle()
        const inbox = inboxGet(), head = document.createElement('div')
        head.className = 'lsb-row-desc'; head.style.marginBottom = '8px'
        head.textContent = `角色：${election.role === 'leader' ? '本标签负责巡检' : election.role === 'follower' ? '由其它标签巡检' : '待定'}${nextAt ? ` · 下次检查 ${Math.max(0, Math.round((nextAt - Date.now()) / 1000))}s 后` : ''}`
        host.appendChild(head)
        host.insertAdjacentHTML('beforeend', inbox.length
          ? inbox.slice(0, 30).map((x) => `<div class="lsb-row"><div class="lsb-row-main"><a class="lsb-row-name" href="${api.routes.topic(x.id)}">${api.util.esc(x.title)}</a><div class="lsb-row-desc">${new Date(x.lastTs * 1000).toLocaleString('zh-CN')} · ${x.count > 1 ? `更新 ${x.count} 次` : '新动态'}</div></div><a class="lsb-btn" href="${api.routes.topic(x.id)}">查看</a></div>`).join('')
          : '<div class="lsb-empty">还没有捕获到新动态。</div>')
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空消息箱'; clear.style.marginTop = '10px'
        clear.onclick = async () => { if (await api.ui.confirm('清空全部消息？')) { inboxSet([]); applyTitle(); api.ui.showTab('unread-sentinel-inbox') } }
        host.appendChild(clear)
      },
    })

    api.ui.configTab({ name: '哨兵设置', order: 55 })
    api.handle('unread-sentinel:debug', () => ({
      role: () => election.role, election: () => election.state(), lastError: () => lastErr, probe: () => probe,
      diag: () => ({ origTitle, badge: !!cfg.badgeInTitle, unread: unreadCount(), inboxLen: inboxGet().length, lastOpen: lastOpenTs(), firstTs: inboxGet()[0]?.lastTs, notifyCount: api.store.get('notifyCount', 0) }),
      tick: () => cycle(true), inbox: inboxGet, seen: seenGet,
      setSeenEntry: (id, ts) => { const s = seenGet(); s[id] = ts; seenSet(s) },
      title: () => document.title,
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
