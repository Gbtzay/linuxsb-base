// ==UserScript==
// @name         LSB·个人存档
// @namespace    https://linux.sb/
// @version      1.1.0
// @description  按登录账号增量保存主题和回帖，支持逐楼直达与 JSON / Markdown 导出。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'my-archive', name: '个人存档', version: '1.1.0',
    description: '按账号备份主题和回帖，在阅读中心直达原楼，导出 JSON / Markdown',
    author: 'you', requires: { base: '^2.4.2' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      includeReplies: { type: 'switch', label: '同时备份回帖页', default: true },
      maxPages: { type: 'number', label: '每类最多翻页数', default: 50 },
    },
  }
  const validId = n => Number.isSafeInteger(n) && n > 0
  const labels = { topics: '主题', replies: '回帖' }
  const today = () => {
    const d = new Date(), pad = n => String(n).padStart(2, '0')
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
  }
  const archiveKey = uid => 'archive:' + uid
  const stamp = ts => new Date(ts).toLocaleString('zh-CN')
  const mdLabel = title => String(title || '').replace(/\s+/g, ' ').replace(/[\\[\]<>*_`]/g, '\\$&')

  function setup(api) {
    let active = true, inflight = null, lastDownload = null, panel = null
    const currentUid = () => !api.me.guest && validId(api.me.uid) ? api.me.uid : null

    function archGet() {
      const uid = currentUid()
      if (!uid) return null
      const data = api.store.get(archiveKey(uid))
      return data?.uid === uid ? data : null
    }

    function assertCurrent(uid) {
      if (!active || api.signal?.aborted || !uid || currentUid() !== uid) throw new Error('登录账号已变化或备份已停止。')
    }

    function editableArchive(uid) {
      assertCurrent(uid)
      const a = archGet()
      return {
        uid, name: api.me.name || a?.name || null,
        firstBackupAt: a?.firstBackupAt || Date.now(), lastBackupAt: a?.lastBackupAt || null,
        topics: { ...a?.topics }, replies: { ...a?.replies }, coverage: { ...a?.coverage },
      }
    }

    function persist(a) {
      assertCurrent(a.uid)
      const key = archiveKey(a.uid)
      a.lastBackupAt = Math.max(Date.now(), (Number(a.lastBackupAt) || 0) + 1)
      api.store.set(key, a)
      if (api.store.get(key)?.lastBackupAt !== a.lastBackupAt) throw new Error('本地空间不足，请先导出存档后重试。')
    }

    function announce(uid) {
      if (!active || !uid) return
      api.emit('changed', { uid })
      api.tabs.post('changed', { uid })
    }

    function summaryOf(a) {
      return {
        uid: a.uid, topicCount: Object.keys(a.topics || {}).length,
        replyCount: Object.keys(a.replies || {}).length,
        firstBackupAt: a.firstBackupAt, lastBackupAt: a.lastBackupAt,
      }
    }

    function participation() {
      const a = archGet(), groups = new Map()
      for (const reply of Object.values(a?.replies || {})) {
        if (!validId(reply?.id) || typeof reply.title !== 'string') continue
        let topic = groups.get(reply.id)
        if (!topic) {
          topic = { topicId: reply.id, title: reply.title, postIds: [] }
          groups.set(reply.id, topic)
        }
        if (validId(reply.postId)) topic.postIds.push(reply.postId)
      }
      const topics = [...groups.values()]
      for (const r of topics) r.postIds.sort((a, b) => b - a)
      topics.sort((a, b) => (b.postIds[0] || 0) - (a.postIds[0] || 0) || b.topicId - a.topicId)
      return { uid: currentUid(), topics, lastBackupAt: a?.lastBackupAt || null, coverage: a?.coverage?.replies ? { ...a.coverage.replies } : null }
    }

    function userUrl(href, uid, tab) {
      try {
        const url = new URL(href, new URL(api.routes.user(uid, tab), location.origin))
        const tabs = url.searchParams.getAll('tab')
        if (url.origin !== location.origin || url.pathname !== '/user/' + uid) return null
        if (!tabs.length ? tab !== 'topics' : tabs.length !== 1 || tabs[0] !== tab) return null
        return url
      } catch { return null }
    }

    function readPageNumber(url) {
      const params = url.searchParams
      const values = [...params.getAll('p'), ...params.getAll('page')]
      if (!values.length) return 1
      return values.length === 1 && /^\d+$/.test(values[0]) && validId(Number(values[0])) ? Number(values[0]) : null
    }

    function discoverPagination(doc, uid, tab, paging) {
      for (const a of doc.querySelectorAll('a[href*="p="], a[href*="page="]')) {
        const url = userUrl(a.getAttribute('href'), uid, tab)
        if (!url) continue
        const page = readPageNumber(url)
        if (page > paging.total) {
          paging.total = page
          paging.param = url.searchParams.has('page') ? 'page' : 'p'
        }
      }
    }

    async function fetchPage(uid, tab, page, param) {
      assertCurrent(uid)
      const path = api.routes.user(uid, tab) + (page > 1 ? `&${param}=${page}` : '')
      const res = await api.net.raw(path, { purpose: '个人存档 · ' + labels[tab] })
      assertCurrent(uid)
      if (!res.ok) throw new Error(`${labels[tab]}第 ${page} 页读取失败（HTTP ${res.status}）`)
      const url = userUrl(res.url || path, uid, tab)
      if (!url || readPageNumber(url) !== page) throw new Error('备份地址已重定向，请检查登录账号。')
      const doc = new DOMParser().parseFromString(res.text, 'text/html')
      const activeTab = doc.querySelector('.tab-bar a.tab.active[href]')
      const activeUrl = activeTab && userUrl(activeTab.getAttribute('href'), uid, tab)
      if (activeTab && !activeUrl) throw new Error('用户或活动页签不匹配，已停止备份。')
      if (!activeTab && !doc.querySelector('ul.post-list')) throw new Error('没有识别到个人列表，请检查登录状态。')
      // DOMParser 文档没有站点地址，让公共解析器按已验证的活动页签解析。
      if (activeUrl) activeTab.setAttribute('href', activeUrl.pathname + activeUrl.search)
      const profile = api.parse.snapshot(doc, url)
      if ((profile.me?.uid && profile.me.uid !== uid) || (profile.user?.uid && profile.user.uid !== uid)) {
        throw new Error('返回页面的账号与当前用户不匹配。')
      }
      return { doc, activeTab, items: profile.user?.items || [] }
    }

    function addRecords(a, tab, data) {
      const { doc, activeTab, items } = data
      let saved = 0
      const rows = doc.querySelectorAll('.forum-main ul.post-list > li.post-item')
      if (tab === 'replies' && activeTab && api.parse.userReplies) {
        for (const { topicId, postId, topicTitle } of api.parse.userReplies(doc, a.uid)) {
          delete a.replies[topicId]
          a.replies[`${topicId}:${postId}`] = { id: topicId, postId, title: topicTitle }
          saved++
        }
        return Math.max(0, rows.length - saved)
      }
      // 旧版个人页可能只有主题级地址。只有合法的本地链接能进入档案。
      const known = new Set(Object.values(a.replies).filter(x => x?.postId).map(x => x.id))
      for (const it of items) {
        if (!validId(it.id) || !it.title) continue
        let url
        try { url = new URL(it.url, location.origin) } catch { continue }
        if (url.origin !== location.origin || url.pathname !== '/topic/' + it.id) continue
        if (tab === 'topics') {
          if (it.authorId && it.authorId !== a.uid) continue
          a.topics[it.id] = {
            id: it.id, title: it.title, forumId: it.forumId, forumName: it.forumName,
            replies: it.replies, lastTs: it.lastActiveTs, pinned: it.pinned,
          }
        } else if (url.searchParams.size === 0) {
          if (!known.has(it.id)) a.replies[it.id] = { id: it.id, title: it.title }
        } else {
          const postId = Number(url.searchParams.get('replyid'))
          if (url.searchParams.size !== 1 || !validId(postId)) continue
          delete a.replies[it.id]
          known.add(it.id)
          a.replies[`${it.id}:${postId}`] = { id: it.id, postId, title: it.title }
        }
        saved++
      }
      return Math.max(0, (rows.length || items.length) - saved)
    }

    async function runBackup(uid, silent) {
      const cfg = api.config(), cap = validId(Number(cfg.maxPages)) ? Number(cfg.maxPages) : 50
      const categories = cfg.includeReplies ? ['topics', 'replies'] : ['topics']
      let pagesDone = 0
      for (const tab of categories) {
        const paging = { total: 1, param: 'p' }
        let skipped = 0
        for (let page = 1; page <= Math.min(paging.total, cap); page++) {
          if (panel?.uid === uid) panel.status.textContent = `正在备份${labels[tab]} · 第 ${page} 页`
          const data = await fetchPage(uid, tab, page, paging.param)
          discoverPagination(data.doc, uid, tab, paging)
          // 每一页重新读本账号最近的档案。后续页中断时，已核对的页仍可用。
          const a = editableArchive(uid)
          if (!pagesDone && cfg.includeReplies) a.coverage.replies = { pages: 0, total: null, complete: false }
          skipped += addRecords(a, tab, data)
          a.coverage[tab] = { pages: page, total: paging.total, complete: page >= paging.total, skipped, checkedAt: Date.now() }
          persist(a)
          pagesDone++
        }
      }
      assertCurrent(uid)
      const summary = { ...summaryOf(archGet()), pagesDone }
      if (!silent) api.ui.toast(`已保存 ${summary.topicCount} 篇主题、${summary.replyCount} 条回帖记录`, { title: '个人存档', type: 'success' })
      return summary
    }

    function backup({ silent = false } = {}) {
      const uid = currentUid()
      if (!uid) return Promise.reject(new Error('请先登录再备份'))
      if (inflight?.uid === uid) return inflight.job
      const job = runBackup(uid, silent).finally(() => {
        if (inflight?.job === job) inflight = null
        announce(uid)
        if (active && panel?.uid === uid) api.ui.showTab('my-archive')
      })
      inflight = { uid, job }
      return job
    }

    function coverageOf(a, tab) {
      const c = a.coverage?.[tab]
      if (!c?.pages) return labels[tab] + '尚未核对'
      const status = c.complete ? '' : '，仅部分页'
      const skipped = c.skipped ? `，${c.skipped} 条跳过或重复` : ''
      return `${labels[tab]} ${c.pages}/${c.total} 页${status}${skipped}`
    }

    function toMarkdown(a) {
      if (!a) return ''
      const s = summaryOf(a)
      const topics = Object.values(a.topics || {}).filter(t => validId(t?.id)).sort((x, y) => (y.lastTs || 0) - (x.lastTs || 0))
      const replies = Object.values(a.replies || {}).filter(t => validId(t?.id)).sort((x, y) => (y.postId || 0) - (x.postId || 0))
      return [
        `# linux.sb 个人存档 · ${mdLabel(a.name || 'UID ' + a.uid)}`, '',
        `- 导出时间：${stamp(Date.now())}`, `- 首次备份：${stamp(s.firstBackupAt)}`,
        `- 主题 ${s.topicCount} 篇 · 回帖记录 ${s.replyCount} 条`,
        `- ${coverageOf(a, 'topics')} · ${coverageOf(a, 'replies')}`, '', '## 主题', '',
        ...topics.map(t => {
          const date = t.lastTs ? ' · 最后活跃 ' + new Date(t.lastTs * 1000).toLocaleDateString('zh-CN') : ''
          return `- [${mdLabel(t.title)}](${api.routes.topic(t.id)}) ${mdLabel(t.forumName)}${t.replies != null ? ` · ${t.replies} 回复` : ''}${date}${t.pinned ? ' · 📌' : ''}`
        }),
        '', '## 回帖', '',
        ...replies.map(t => {
          const exact = validId(t.postId) && api.routes.topicReply
          const url = exact ? api.routes.topicReply(t.id, t.postId) : api.routes.topic(t.id)
          return `- [${mdLabel(t.title)}](${url}) · ${exact ? '回帖 ID ' + t.postId : '旧记录，仅定位主题'}`
        }),
      ].join('\n')
    }

    function renderLegacy(host, uid, old) {
      if (!old || Number(old.uid) !== uid) return
      // 旧档的 uid 只表示最后一次执行备份的账号，单条记录的归属需要用户核对。
      const candidates = []
      const current = archGet(), grouped = new Set(Object.values(current?.replies || {}).map(r => r?.id))
      for (const [tab, label] of Object.entries(labels)) {
        for (const t of Object.values(old[tab] || {})) {
          if (!validId(t?.id) || typeof t.title !== 'string') continue
          if (tab === 'topics' ? current?.topics[t.id] : grouped.has(t.id)) continue
          candidates.push({ tab, label, id: t.id, title: t.title.slice(0, 500) })
        }
      }
      if (!candidates.length && !old.repliesUnparsed) return
      const box = document.createElement('details')
      box.dataset.archiveLegacy = ''
      box.innerHTML = '<summary>核对旧档</summary><p>旧版曾在不同账号间合并记录。请只勾选属于当前账号的项目，原始副本仍保存在本机。</p>'
      if (old.repliesUnparsed) {
        const note = document.createElement('p')
        note.textContent = `旧档另有 ${Number(old.repliesUnparsed) || 0} 条未解析计数，请重新备份核对。`
        box.append(note)
      }
      const group = document.createElement('div')
      group.style.cssText = 'max-height:35vh;overflow:auto;overflow-wrap:anywhere'
      const more = document.createElement('button'), recover = document.createElement('button')
      more.type = recover.type = 'button'; more.className = recover.className = 'lsb-btn'
      more.textContent = '再显示 50 条'; recover.textContent = '并入已核对条目'
      recover.dataset.archiveRecover = ''; recover.disabled = true
      let shown = 0
      function load() {
        const limit = Math.min(shown + 50, candidates.length)
        while (shown < limit) {
          const entry = candidates[shown++]
          const label = document.createElement('label'), checkbox = document.createElement('input')
          checkbox.type = 'checkbox'; checkbox.value = entry.tab + ':' + entry.id
          label.style.cssText = 'display:block;padding:7px 0;cursor:pointer'
          label.append(checkbox, ' ' + entry.label + ' · ' + entry.title)
          group.append(label)
        }
        more.hidden = shown === candidates.length
      }
      group.onchange = () => { recover.disabled = !group.querySelector(':checked') }
      more.onclick = load
      recover.onclick = () => {
        if (!active || currentUid() !== uid || !box.isConnected || inflight?.uid === uid) return
        const a = editableArchive(uid), chosen = new Set([...group.querySelectorAll(':checked')].map(x => x.value))
        const currentReplies = new Set(Object.values(a.replies).map(r => r.id))
        for (const { tab, id, title } of candidates) {
          if (!chosen.has(tab + ':' + id)) continue
          if (tab === 'replies' && currentReplies.has(id)) continue
          a[tab][id] ??= { id, title, recovered: true }
        }
        try { persist(a) } catch (e) { api.ui.toast(e.message, { type: 'error' }); return }
        announce(uid)
        api.ui.showTab('my-archive')
      }
      load()
      if (shown) box.append(group, more, recover)
      host.append(box)
    }

    function render(host) {
      const uid = currentUid()
      const status = document.createElement('p'), bar = document.createElement('div')
      panel = { uid, status }
      const live = () => active && uid && uid === currentUid() && panel?.status === status
      const downloads = new Map()
      function disposeUrl(url) {
        clearTimeout(downloads.get(url))
        URL.revokeObjectURL(url)
        downloads.delete(url)
      }
      function save(ext) {
        if (!live()) return
        const a = archGet()
        if (!a) return
        const name = `linuxsb-my-${uid}-${today()}.${ext}`
        const contents = ext === 'json' ? JSON.stringify(a, null, 2) : toMarkdown(a)
        const type = ext === 'json' ? 'application/json' : 'text/markdown'
        try {
          const link = document.createElement('a')
          const url = URL.createObjectURL(new Blob([contents], { type }))
          downloads.set(url, setTimeout(() => disposeUrl(url), 4000))
          link.href = url; link.download = name; link.click()
        } catch {
          lastDownload = { name, size: contents.length }
          api.ui.toast('下载失败，请检查浏览器下载设置。', { type: 'error' })
        }
      }
      function button(label, fn, primary = false) {
        const b = document.createElement('button')
        b.type = 'button'; b.className = primary ? 'lsb-btn is-primary' : 'lsb-btn'
        b.textContent = label
        b.onclick = () => { if (live()) fn(b) }
        bar.append(b)
        return b
      }
      status.className = 'lsb-row-desc'; status.setAttribute('role', 'status')
      bar.className = 'lsb-actions'; bar.style.cssText = 'border:0;padding:8px 0;flex-wrap:wrap;justify-content:flex-start'
      host.append(status, bar)
      const a = archGet(), busy = inflight?.uid === uid
      if (!uid) status.textContent = '请登录后打开本账号的存档。'
      else if (busy) status.textContent = '正在备份，已读取的页面会逐页保存。'
      else if (a) {
        const s = summaryOf(a)
        status.textContent = `UID ${uid} · 主题 ${s.topicCount} 篇 · 回帖记录 ${s.replyCount} 条 · 上次保存 ${stamp(a.lastBackupAt)}`
        const info = document.createElement('p')
        info.textContent = [coverageOf(a, 'topics'), coverageOf(a, 'replies')].join(' · ')
        host.insertBefore(info, bar)
      } else status.textContent = `UID ${uid} · 还没有备份过。`
      if (uid) {
        const start = button('开始 / 增量备份', b => {
          b.disabled = true; b.textContent = '正在备份…'
          bar.querySelector('[data-archive-clear]')?.setAttribute('disabled', '')
          backup().catch(e => { if (active && currentUid() === uid) api.ui.toast(e.message, { type: 'error' }) })
        }, true)
        start.disabled = busy
        if (a) {
          button('下载 JSON', () => save('json'))
          button('下载 Markdown', () => save('md'))
          if (api.hasHandler('reading-center:open')) button('我回过的', () => api.request('reading-center:open', { tab: 'replies' }).catch(() => {}))
          const clear = button('清空本账号存档', async () => {
            const accepted = await api.ui.confirm(`清空 UID ${uid} 的本地备份？线上内容与旧档副本将保留。`)
            if (!accepted || !live() || inflight?.uid === uid) return
            api.store.del(archiveKey(uid))
            announce(uid)
            api.ui.showTab('my-archive')
          })
          clear.dataset.archiveClear = ''; clear.disabled = busy
        }
        if (!busy) renderLegacy(host, uid, api.store.get('archive'))
      }
      return () => {
        if (panel?.status === status) panel = null
        for (const url of downloads.keys()) disposeUrl(url)
      }
    }

    api.ui.tab({ name: '个人存档', order: 69, render })
    api.on('route:changed', () => {
      if (panel && panel.uid !== currentUid()) api.ui.showTab('my-archive')
    })
    api.tabs.on('changed', ({ uid } = {}) => {
      if (uid !== currentUid()) return
      if (panel && !inflight) api.ui.showTab('my-archive')
      api.emit('changed', { uid })
    })
    api.handle('my-archive:participation', participation)
    api.handle('my-archive:summary', () => {
      const a = archGet()
      return a ? summaryOf(a) : { topicCount: 0, replyCount: 0, lastBackupAt: null, empty: true }
    })
    api.handle('my-archive:debug', () => ({
      backup, archive: archGet, markdown: () => toMarkdown(archGet()), lastDownload: () => lastDownload,
      forget: id => {
        if (!archGet() || !validId(Number(id))) return
        const a = editableArchive(currentUid())
        delete a.topics[id]
        for (const [key, reply] of Object.entries(a.replies)) if (reply.id === Number(id)) delete a.replies[key]
        persist(a); announce(a.uid)
      },
    }))
    api.onDispose(() => { active = false; panel = null })
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
