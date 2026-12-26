// ==UserScript==
// @name         LSB·机会监控
// @namespace    https://linux.sb/
// @version      1.1.0
// @description  监听指定版块的新主题，标题命中关键词立即提醒（如「求助问答」里出现 k8s/tauri）。跨标签自动选主，只有一个标签在巡检。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'forum-watch', name: '机会监控', version: '1.1.0',
    description: '版块新帖关键词命中提醒；多标签选主去重',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      forums: { type: 'text', label: '监听版块 id（逗号分隔）', default: '5' },
      keywords: { type: 'textarea', label: '关键词（每行一个，不区分大小写）', default: '', rows: 4 },
      intervalMin: { type: 'number', label: '巡检间隔 (分钟)', default: 5 },
      jitterMs: { type: 'number', label: '选主随机延迟 (ms)', default: 1000 },
      silentFirst: { type: 'switch', label: '首次巡检只建立基线，从下次新帖开始提醒', default: false },
      skipPinned: { type: 'switch', label: '跳过置顶主题', default: false },
      notifyDesktop: { type: 'switch', label: '桌面通知', default: false },
      watchRedPacket: { type: 'switch', label: '盯红包（列表标记为活着）', default: false },
      watchVirtualCard: { type: 'switch', label: '盯发卡（列表标记为活着）', default: false },
    },
  }

  function setup(api) {
    let cfg = api.config(), timer = null, inflight = null, nextAt = null, disposed = false
    let refreshPanel = null
    const probeData = {}
    const status = new Map(), recapture = new Set()
    const forumIds = () => [...new Set(String(cfg.forums || '').split(/[,，\s]+/).map(Number).filter((x) => Number.isSafeInteger(x) && x > 0))]
    const keywords = () => String(cfg.keywords || '').split(/\n+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
    const lastError = () => [...status.values()].filter((s) => s.error).map((s) => `版块 ${s.id} · ${s.error}`).join('，') || null
    // 同次写入水位和命中，兼容旧版两份记录。
    function inbox() {
      const state = api.store.get('inbox')
      if (state?.seen && Array.isArray(state.hits)) return state
      return { seen: api.store.get('seen') || {}, hits: api.store.get('hits') || [] }
    }
    const hitsGet = () => inbox().hits
    function cancel() {
      clearTimeout(timer)
      timer = nextAt = null
      inflight?.controller.abort()
      inflight = null
    }
    const election = api.election({
      onPromote: () => cycle(),
      onDemote: cancel,
      jitter: Number.isFinite(Number(cfg.jitterMs)) ? Math.max(0, Number(cfg.jitterMs)) : 1200,
    })
    function reload() {
      cancel()
      cfg = api.config()
      status.clear()
      if (election.isLeader) cycle()
      refreshPanel?.()
    }
    api.on('config:changed:forum-watch', () => { api.tabs.post('settings'); reload() })
    api.tabs.on('settings', reload)
    api.tabs.on('hits', () => refreshPanel?.())
    api.onDispose(() => { disposed = true; cancel(); refreshPanel = null })

    function commitForum(fid, items, kws) {
      const state = inbox()
      const firstRun = !Object.hasOwn(state.seen, fid)
      const per = { ...state.seen[fid] }, fresh = [], inInbox = new Set(state.hits.map((hit) => String(hit.tid)))
      const now = Date.now()
      for (const it of items) {
        if (!it.id || (cfg.skipPinned && it.pinned)) continue
        const known = Object.hasOwn(per, it.id)
        per[it.id] = now
        const id = String(it.id)
        if (known || (inInbox.has(id) && !recapture.has(id)) || (cfg.silentFirst && firstRun)) continue
        const reasons = [], kw = kws.find((k) => String(it.title).toLowerCase().includes(k))
        if (kw) reasons.push(kw)
        if (cfg.watchRedPacket && it.marks?.redPacket === 'live') reasons.push('红包')
        if (cfg.watchVirtualCard && it.marks?.virtualCard === 'live') reasons.push('发卡')
        if (reasons.length) { inInbox.add(id); recapture.delete(id); fresh.push({ tid: it.id, title: it.title, forumId: fid, reasons, kw: reasons.join(' · '), author: it.authorName, ts: now }) }
      }
      const recent = Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, 400)
      api.store.set('inbox', { seen: { ...state.seen, [fid]: Object.fromEntries(recent) }, hits: [...fresh, ...state.hits].slice(0, 200) })
      probeData.lastFresh = fresh.length
      status.set(fid, { id: fid, ts: now, items: items.length, fresh: fresh.length, silent: firstRun && cfg.silentFirst })
      if (fresh.length) { api.tabs.post('hits'); announce(fresh) }
    }
    async function scan(signal, ids, kws) {
      if (!kws.length && !cfg.watchRedPacket && !cfg.watchVirtualCard) return
      for (const fid of ids) {
        if (signal.aborted) return
        try {
          const doc = await api.net.doc(api.routes.forum(fid, { sort: 'post' }), { signal })
          if (signal.aborted) return
          const items = api.parse.list(doc)
          if (!items.length && !doc.querySelector('ul.post-list')) throw new Error('未识别到主题列表')
          probeData.fetches = (probeData.fetches || 0) + 1
          probeData.lastItems = items.length
          probeData.lastTitles = items.slice(0, 3).map((x) => x.title)
          commitForum(fid, items, kws)
        } catch (e) {
          if (signal.aborted) return
          const error = String(e?.message || e)
          status.set(fid, { id: fid, ts: Date.now(), error })
          api.log('机会监控巡检失败', fid, error)
        }
      }
    }
    function cycle(force = false) {
      if (disposed || (!force && !election.isLeader)) return Promise.resolve()
      if (inflight) return inflight.promise
      clearTimeout(timer)
      nextAt = null
      const controller = new AbortController()
      const promise = scan(controller.signal, forumIds(), keywords()).finally(() => {
        if (controller.signal.aborted) return
        inflight = null
        if (election.isLeader) {
          const delay = Math.min(1440, Math.max(1, Number(cfg.intervalMin) || 5)) * 60000
          nextAt = Date.now() + delay
          timer = setTimeout(() => cycle(), delay)
          timer.unref?.()
        }
        refreshPanel?.()
      })
      inflight = { controller, promise }
      refreshPanel?.()
      return promise
    }

    function announce(items) {
      const first = items[0]
      api.ui.toast(`${first.title}${items.length > 1 ? ` 等 ${items.length} 条` : ''}`, { title: `🎯 命中「${first.kw}」`, timeout: 6000 })
      if (cfg.notifyDesktop && typeof Notification !== 'undefined') {
        try {
          if (Notification.permission === 'granted') new Notification('linux.sb · 机会命中', { body: first.title })
          else if (Notification.permission === 'default') Notification.requestPermission()
        } catch { /* ignore */ }
      }
    }

    api.ui.configTab({
      name: '机会监控', order: 66,
      render(host) {
        const head = document.createElement('div'), entries = document.createElement('div')
        head.className = 'lsb-row-desc'; head.style.margin = '10px 0 6px'
        host.append(head, entries)
        refreshPanel = () => {
          if (!head.isConnected && !entries.isConnected && host.isConnected) return
          const hits = hitsGet(), lastErr = lastError()
          head.textContent = `角色：${election.role === 'leader' ? '本标签巡检中' : election.role === 'follower' ? '由其它标签巡检' : '待定'}${lastErr ? ' · 最近错误：' + lastErr : ''}`
          entries.replaceChildren()
          entries.insertAdjacentHTML('beforeend', hits.length
          ? hits.slice(0, 30).map((h) => `<div class="lsb-row"><div class="lsb-row-main"><a class="lsb-row-name" href="${api.routes.topic(h.tid)}">${api.util.esc(h.title)}</a><div class="lsb-row-desc">命中「${api.util.esc(h.kw)}」 · ${h.author ? api.util.esc(h.author) + ' · ' : ''}${new Date(h.ts).toLocaleString('zh-CN')}</div></div><a class="lsb-btn" href="${api.routes.topic(h.tid)}">查看</a></div>`).join('')
          : '<div class="lsb-empty">还没有命中记录。</div>')
        }
        refreshPanel()
        const bar = document.createElement('div'), test = document.createElement('button'), clear = document.createElement('button')
        bar.style.cssText = 'display:flex;gap:8px;margin-top:10px'
        test.className = 'lsb-btn'; test.textContent = '立即巡检'; test.onclick = () => cycle(true)
        clear.className = 'lsb-btn'; clear.textContent = '清空命中'
        clear.onclick = async () => { if (await api.ui.confirm('清空全部命中记录？')) { api.store.set('inbox', { ...inbox(), hits: [] }); api.tabs.post('hits'); refreshPanel?.() } }
        bar.append(test, clear); host.appendChild(bar)
      },
    })

    api.handle('forum-watch:debug', () => ({
      role: () => election.role, election: () => election.state(), tick: () => cycle(true), lastError, hits: hitsGet,
      forget: (tid) => {
        const state = inbox()
        const seen = Object.fromEntries(Object.entries(state.seen).map(([fid, ids]) => {
          const copy = { ...ids }; delete copy[tid]; return [fid, copy]
        }))
        if (state.hits.some((hit) => String(hit.tid) === String(tid))) {
          recapture.add(String(tid))
          if (recapture.size > 200) recapture.delete(recapture.values().next().value)
        }
        api.store.set('inbox', { seen, hits: state.hits })
        api.tabs.post('hits'); refreshPanel?.()
      },
      probe: () => ({ forums: forumIds(), kws: keywords(), watchRedPacket: !!cfg.watchRedPacket, watchVirtualCard: !!cfg.watchVirtualCard, ...probeData }),
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
