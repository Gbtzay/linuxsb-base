// ==UserScript==
// @name         LSB·阅读中心
// @namespace    https://linux.sb/
// @version      1.1.3
// @description  最近阅读、稍后阅读与按楼层继续阅读，数据保存在本地。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'reading-center', name: '阅读中心', version: '1.1.3',
    description: '统一最近阅读、稍后阅读与继续阅读', author: 'you',
    requires: { base: '^2.4.2' }, permissions: ['read', 'storage', 'ui', 'events'],
  }
  const CAP = 500, BATCH = 50
  const validId = (v) => Number.isSafeInteger(Number(v)) && Number(v) > 0

  const hasObservedReplies = (record) => record.latest > record.baseline

  function setup(api) {
    let alive = true, generation = 0, view = null, viewRefs = null
    let history = [], sourceStatus = 'unavailable', activeTab = 'recent', query = '', limit = BATCH
    let laterRaw = null, laterParsed = null, onlyObserved = false
    let replyUid = null, replies = [], replyStatus = '', replyTicket = 0
    const currentUid = () => !api.me?.guest && validId(api.me?.uid) ? Number(api.me.uid) : null
    const EMPTY_LATER = Object.freeze({})
    const PRIORITIES = ['normal','high','low']
    let groupFilter = '*', priorityFilter = '*', historyIds = new Set(), editingId = null, editingBaseline=null, batchingObservations=false
    const metaKey = id => 'reading-meta:' + id
    const groupName = value => typeof value === 'string' && value.trim()!=='*' ? value.trim().slice(0,40) : ''
    function meta(id) {
      const x = api.store.get(metaKey(id), null)
      return {group:groupName(x?.group),priority:PRIORITIES.includes(x?.priority)?x.priority:'normal',
        replies:Number.isSafeInteger(x?.replies)&&x.replies>=0?x.replies:null, observedAt:Number.isFinite(x?.observedAt)?x.observedAt:null}
    }
    function updateMeta(id,patch) {
      if (!validId(id)) return
      const old=meta(id),next={...old,...patch}
      if (JSON.stringify(old)!==JSON.stringify(next)) api.store.set(metaKey(id),next)
    }
    function observeReplies(id,replies) {
      if (!validId(id)||!Number.isSafeInteger(replies)||replies<0) return
      if (readHolds()[id] || (!loadLater()[id]&&!historyIds.has(Number(id)))) return
      const m=meta(id)
      if (m.replies!==replies) updateMeta(id,{replies,observedAt:Date.now()})
    }
    function progressText(x,m) {
      if (!Number.isSafeInteger(x.floor)||x.floor<0) return '未记录阅读位置'
      const replies=Number.isSafeInteger(x.latest)?x.latest:Number.isSafeInteger(x.observedReplies)&&x.observedReplies>=0&&(x.observedAt||0)>(m.observedAt||0)?x.observedReplies:m.replies
      if (replies===null || x.floor>replies) return '#'+x.floor+' | 总回复数未观察或已变更'
      return '#'+x.floor+' / '+replies+' 最近观察回复（位置非完读率）'
    }
    function groupOptions(list) {
      return [...new Set(list.map(x=>x.org.group).filter(Boolean))].sort((a,b)=>a.localeCompare(b))
    }
    async function clearGroup() {
      const group=groupFilter
      if (group==='*'||group==='') return
      if (!await api.ui.confirm('将本地分组“'+group+'”中的项目移至未分组？阅读记录和优先级保留。')) return
      const keys=api.store.keys?.()||[]
      for (const key of keys) {
        const id=key.match(/^reading-meta:([1-9]\d*)$/)?.[1]
        if (id&&meta(id).group===group) updateMeta(id,{group:''})
      }
      groupFilter='*';paint()
    }
    const holdRows = new Map()
    let holdRaw = null, holdParsed = EMPTY_LATER
    const readHolds = () => {
      const raw = api.store.get('held-topics', EMPTY_LATER)
      if (raw === holdRaw) return holdParsed
      holdRaw = raw
      holdParsed = Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([id, x]) =>
        validId(id) && x && typeof x.title === 'string' && Number.isSafeInteger(x.baseline) && x.baseline >= 0 &&
        Number.isSafeInteger(x.latest) && x.latest >= x.baseline && Number.isFinite(x.addedAt)))
      return holdParsed
    }
    function changeHold(id, record) {
      const holds = { ...readHolds() }
      if (record) {
        if (!holds[id] && Object.keys(holds).length >= CAP) return api.ui.toast('已收起 500 帖，请先恢复一些条目。')
        holds[id] = record
      } else delete holds[id]
      api.store.set('held-topics', holds)
      for (const [li, entry] of holdRows) {
        if (entry.id === id) li.classList.toggle('lsb-reading-held', !!holds[id] && holds[id].latest === holds[id].baseline)
      }
      paint()
    }
    function trackListItem(li, host, item) {
      if (!item || !validId(item.id) || !Number.isSafeInteger(item.replies) || item.replies < 0) return
      const id = Number(item.id), record = readHolds()[id]
      observeReplies(id,item.replies)
      let entry = holdRows.get(li)
      if (entry && entry.id !== id) { entry.button.remove(); holdRows.delete(li); entry = null }
      if (!entry) {
        const button = document.createElement('button')
        button.type = 'button'; button.className = 'lsb-reading-toggle'; button.dataset.readingHold = String(id)
        button.textContent = '收起至有新回复'
        button.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation()
          const current = api.parse.listItem(li)
          if (!current || Number(current.id) !== id || !Number.isSafeInteger(current.replies) || current.replies < 0) return
          changeHold(id, { title: String(current.title || ('#' + id)).slice(0, 500), baseline: current.replies, latest: current.replies, addedAt: Date.now() })
        })
        host.append(button); entry = { id, button }; holdRows.set(li, entry)
      }
      if (record && item.replies > record.latest) changeHold(id, { ...record, latest: item.replies })
      else li.classList.toggle('lsb-reading-held', !!record && record.latest === record.baseline)
    }
    function refreshHolds() {
      const holds = readHolds()
      for (const [li, entry] of holdRows) {
        if (!li.isConnected) { if (li.getRootNode?.().nodeType !== 11) holdRows.delete(li); continue }
        const record = holds[entry.id]
        li.classList.toggle('lsb-reading-held', !!record && record.latest === record.baseline)
      }
    }
    const buttons = new Set(), timeCache = new Map(), esc = api.util.esc
    const pad2 = (n) => (n < 10 ? '0' + n : '' + n)

    function loadLater() {
      const raw = api.store.get('later', null)
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_LATER
      if (raw === laterRaw && laterParsed) return laterParsed
      const out = Object.fromEntries(Object.entries(raw)
        .filter(([id, x]) => validId(id) && x && typeof x.title === 'string' && Number.isFinite(x.addedAt) && x.addedAt > 0)
        .map(([id, x]) => [Number(id), { title: x.title.slice(0, 500), addedAt: x.addedAt }]))
      laterRaw = raw; laterParsed = out
      return out
    }

    function saveLater(topicId, title, remove = false) {
      if (!alive || !validId(topicId)) return false
      const all = { ...loadLater() }
      if (remove) delete all[topicId]
      else if (!all[topicId]) {
        if (Object.keys(all).length >= CAP) { api.ui.toast('稍后阅读已满 500 帖，请先移除一些条目。', { type: 'error' }); return false }
        all[topicId] = { title: String(title || `帖子 #${topicId}`).slice(0, 500), addedAt: Date.now() }
      }
      try { api.store.set('later', all) }
      catch { api.ui.toast('保存失败，请检查本地存储后重试。', { type: 'error' }); return false }
      paintButtons(); paint()
      return true
    }

    function href(r) {
      const p = Number.isSafeInteger(r?.page) && r.page > 0 ? r.page : 1
      const f = Number.isSafeInteger(r?.floor) && r.floor > 0 ? r.floor : 0
      return api.routes.topic(r.topicId, p) + (f ? `${p > 1 ? '&' : '?'}floor=${f}` : '')
    }

    function formatTime(ts) {
      const hit = timeCache.get(ts)
      if (hit !== undefined) return hit
      const d = new Date(ts)
      const val = Number.isFinite(d.getTime()) ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` : String(d)
      if (timeCache.size > 1024) timeCache.clear()
      timeCache.set(ts, val)
      return val
    }

    function rows(later, tracked) {
      const byId = new Map(history.map((x) => [x.topicId, x]))
      const list = activeTab === 'recent' ? history : activeTab === 'held'
        ? tracked.filter(([, record]) => !onlyObserved || hasObservedReplies(record)).map(([id, x]) => ({ ...byId.get(Number(id)), ...x, topicId: Number(id) })).sort((a, b) => b.addedAt - a.addedAt)
        : Object.entries(later)
        .map(([id, x]) => ({ ...byId.get(Number(id)), topicId: Number(id), title: byId.get(Number(id))?.title || x.title, addedAt: x.addedAt }))
        .sort((a, b) => b.addedAt - a.addedAt || b.topicId - a.topicId)
      const needle = query.trim().toLowerCase()
      return needle ? list.filter((x) => `${x.title} ${x.topicId}`.toLowerCase().includes(needle)) : list
    }

    function paintReplies() {
      const uid = currentUid(), needle = query.trim().toLowerCase(), sameAccount = replyUid === uid
      const available = sameAccount ? replies : []
      const list = needle ? available.filter(x => `${x.title} ${x.topicId} ${x.postId || ''}`.toLowerCase().includes(needle)) : available
      const status = !uid ? '请登录后查看本账号的本地回帖存档。' : !sameAccount ? '正在切换账号…' : replyStatus || `${available.length} 条已存档回帖（仅本地）`
      if (viewRefs.status.textContent !== status) viewRefs.status.textContent = status
      viewRefs.rows.innerHTML = list.length ? list.slice(0, limit).map(({topicId, title, postId}) => {
        const exact = postId && api.routes.topicReply
        const url = exact ? api.routes.topicReply(topicId, postId) : api.routes.topic(topicId)
        return `<article class="lsb-reading-row"><a class="lsb-reading-title" href="${url}">${esc(title || '帖子 #' + topicId)}</a><p>${exact ? '回帖 ID ' + postId : '旧记录，仅定位主题'}</p></article>`
      }).join('') : needle && available.length ? '<p class="lsb-empty">没有匹配的回帖记录。</p>' : ''
      viewRefs.more.hidden = list.length <= limit
      viewRefs.more.textContent = `加载更多（已显示 ${Math.min(limit, list.length)} / ${list.length}）`
      viewRefs.nativeReplies.hidden = !uid
      if (uid) viewRefs.nativeReplies.href = api.routes.user(uid, 'replies')
      else viewRefs.nativeReplies.removeAttribute('href')
    }

    async function refreshReplies() {
      if (!view?.isConnected) return
      const ticket = ++replyTicket, uid = currentUid()
      if (replyUid !== uid) { query = ''; limit = BATCH; viewRefs.search.value = '' }
      replyUid = uid; replies = []; replyStatus = !uid ? '' : '正在读取本地回帖存档…'
      paint()
      if (uid && api.hasHandler('my-archive:participation')) {
        let data
        try { data = await api.request('my-archive:participation', null, { timeout: 2000 }) } catch { /* status below */ }
        if (ticket !== replyTicket || !alive || activeTab !== 'replies' || uid !== currentUid()) return
        if (data?.uid === uid && Array.isArray(data.topics)) {
          replies = data.topics.flatMap(entry => {
            const { topicId, title, postIds } = entry || {}
            if (!validId(topicId) || typeof title !== 'string') return []
            const row = { topicId: Number(topicId), title }
            const ids = Array.isArray(postIds) ? [...new Set(postIds.filter(validId).map(Number))] : []
            return ids.length ? ids.map(postId => ({ ...row, postId })) : [row]
          })
          replyStatus = replies.length ? '' : '本账号没有已存档的回帖。'
        } else replyStatus = '本地回帖存档暂时无法读取。'
      } else if (uid) replyStatus = '启用「个人存档」后可查看已备份的回帖。'
      paint()
      if (view?.isConnected) view.dataset.ready = 'true'
    }

    function paint() {
      if (!alive || !view?.isConnected) return
      for (const b of viewRefs.tabs) {
        const sel = b.dataset.readingTab === activeTab
        if (b.getAttribute('aria-selected') !== String(sel)) b.setAttribute('aria-selected', String(sel))
        if (b.classList.contains('is-primary') !== sel) b.classList.toggle('is-primary', sel)
      }
      const showReplies = activeTab === 'replies'
      if (viewRefs.filters.hidden !== showReplies) viewRefs.filters.hidden = showReplies
      if (viewRefs.note.hidden !== showReplies) viewRefs.note.hidden = showReplies
      const placeholder = showReplies ? '标题、主题或回帖 ID' : '标题或主题 ID'
      if (viewRefs.search.placeholder !== placeholder) viewRefs.search.placeholder = placeholder
      if (showReplies) { if (!viewRefs.heldFilter.hidden) viewRefs.heldFilter.hidden = true; paintReplies(); return }
      if (!viewRefs.nativeReplies.hidden) viewRefs.nativeReplies.hidden = true
      const editorInput=view.querySelector('[data-reading-group]'),editorPriority=view.querySelector('[data-reading-priority]')
      const draft=editingId&&editorInput?.closest('[data-reading-topic]')?.dataset.readingTopic===String(editingId)?{group:editorInput.value,priority:editorPriority.value}:null
      const later = loadLater(), tracked = activeTab === 'held' ? Object.entries(readHolds()) : []
      const baseList = rows(later, tracked).map(x=>({...x,org:meta(x.topicId)}))
      const groups=groupOptions(baseList), select=view.querySelector('[data-reading-group-filter]')
      const key=JSON.stringify(groups)
      if (select.dataset.groups!==key) {
        const want=groupFilter; select.replaceChildren(new Option('全部分组','*'),new Option('未分组',''),...groups.map(g=>new Option(g,g)))
        select.dataset.groups=key;groupFilter=groups.includes(want)||want==='*'||want===''?want:'*'
      }
      select.value=groupFilter
      view.querySelector('[data-reading-priority-filter]').value=priorityFilter
      view.querySelector('[data-reading-delete-group]').disabled=groupFilter==='*'||groupFilter===''
      const list=baseList.filter(x=>(groupFilter==='*'||x.org.group===groupFilter)&&(priorityFilter==='*'||x.org.priority===priorityFilter))
      const rank={high:0,normal:1,low:2}
      list.sort((a,b)=>rank[a.org.priority]-rank[b.org.priority])
      viewRefs.heldFilter.hidden = activeTab !== 'held'
      if (activeTab === 'held') {
        const observedCount = tracked.filter(([, record]) => hasObservedReplies(record)).length
        viewRefs.observed.setAttribute('aria-pressed', String(onlyObserved))
        const count = '已观察到新回复：' + observedCount + ' / ' + tracked.length
        if (viewRefs.heldCount.textContent !== count) viewRefs.heldCount.textContent = count
      }
      const statusEl = viewRefs?.status || view.querySelector('[data-reading-status]')
      const nextStatus = sourceStatus === 'ok'
        ? `${history.length} 帖有阅读记录 · ${Object.keys(later).length} / ${CAP} 帖稍后阅读`
        : sourceStatus === 'error' ? '阅读记录暂时无法读取，请刷新重试；稍后阅读仍可使用。'
          : '未启用断点续读，暂不能显示最近阅读；稍后阅读仍可使用。'
      if (statusEl.textContent !== nextStatus) statusEl.textContent = nextStatus
      const rowsEl = viewRefs?.rows || view.querySelector('[data-reading-rows]')
      if (draft && view.contains(document.activeElement) && (document.activeElement===editorInput||document.activeElement===editorPriority)) return
      rowsEl.innerHTML = list.length ? list.slice(0, limit).map((x) => {
        const pos = Number.isSafeInteger(x.floor) ? `读到 #${x.floor} · 第 ${x.page || 1} 页` : '尚无阅读位置'
        const saved = !!later[x.topicId], url = href(x)
        const org = x.org
        const extra = '<p data-reading-progress>'+esc(progressText(x,org))+'</p><div class="lsb-reading-org-meta">'+esc(org.group||'未分组')+' | '+esc(({high:'高',normal:'普通',low:'低'})[org.priority])+' <button type="button" class="lsb-btn" data-reading-organize>编辑</button></div>'
        const editor = editingId===x.topicId ? '<div class="lsb-reading-org-edit"><label>分组 <input maxlength="40" data-reading-group value="'+esc(draft?.group??org.group)+'"></label><label>优先级 <select data-reading-priority>'+PRIORITIES.map(p=>'<option value="'+p+'" '+(p===(draft?.priority??org.priority)?'selected':'')+'>'+({high:'高',normal:'普通',low:'低'})[p]+'</option>').join('')+'</select></label><button type="button" class="lsb-btn" data-reading-save-org>保存</button><button type="button" class="lsb-btn" data-reading-cancel-org>取消</button></div>' : ''
        if (activeTab === 'held') {
          const status = hasObservedReplies(x) ? '净增 ' + (x.latest - x.baseline) + ' 条回复' : '等待新回复'
          return '<article class="lsb-reading-row" data-reading-topic="' + x.topicId + '"><div class="lsb-reading-main"><a class="lsb-reading-title" href="' + url + '">' + esc(x.title) + '</a><p>' + status + ' · ' + pos + '</p>'+extra+editor+'</div><div class="lsb-reading-actions"><button type="button" class="lsb-btn" data-reading-unhold>停止追踪并恢复</button></div></article>'
        }
        return `<article class="lsb-reading-row" data-reading-topic="${x.topicId}"><div class="lsb-reading-main"><a class="lsb-reading-title" href="${url}">${esc(x.title || `帖子 #${x.topicId}`)}</a><p>${pos} · ${esc(formatTime(activeTab === 'later' ? x.addedAt : x.updatedAt))}</p>${extra}${editor}</div><div class="lsb-reading-actions"><a class="lsb-btn" href="${url}">${x.floor > 0 ? '继续阅读' : '打开帖子'}</a><button type="button" class="lsb-btn" ${saved ? 'data-reading-remove' : 'data-reading-save'}>${saved ? '移出稍后阅读' : '稍后阅读'}</button></div></article>`
      }).join('') : `<p class="lsb-empty">${query.trim() ? '没有匹配的帖子。' : activeTab === 'held' ? (onlyObserved ? '暂未观察到追踪帖的新回复。' : '没有收起的帖子。在列表点击「收起至有新回复」。') : activeTab === 'later' ? '还没有稍后阅读。在帖子标题旁或最近阅读中点击「稍后阅读」。' : sourceStatus === 'ok' ? '还没有阅读记录，打开一篇帖子开始阅读。' : '启用「断点续读」后可查看已有记录。'}</p>`
      const more = viewRefs?.more || view.querySelector('[data-reading-more]')
      more.hidden = list.length <= limit
      more.textContent = `加载更多（已显示 ${Math.min(limit, list.length)} / ${list.length}）`
    }

    async function refresh() {
      if (!alive) return
      const ticket = ++generation
      if (activeTab === 'replies') return refreshReplies()
      let records = [], status = 'unavailable'
      if (api.hasHandler('resume-reading:list')) {
        try {
          const res = await api.request('resume-reading:list', null, { timeout: 2000 })
          records = Array.isArray(res) ? res.filter((r) => r && validId(r.topicId) && Number.isSafeInteger(r.floor) && r.floor >= 0 && Number.isSafeInteger(r.page) && r.page > 0 && Number.isFinite(r.updatedAt)) : []
          status = Array.isArray(res) ? 'ok' : 'error'
        } catch { status = 'error' }
      }
      if (!alive || ticket !== generation) return
      history = records; historyIds = new Set(records.map(r=>r.topicId)); sourceStatus = status;
      batchingObservations=true
      try { for (const li of api.dom.items?.() || []) { const x=api.snapshot?._listByEl?.get(li)||api.parse.listItem(li); if(x) observeReplies(x.id,x.replies) } } finally { batchingObservations=false }
      paintButtons(); paint()
      if (view?.isConnected) view.dataset.ready = 'true'
    }

    function render(host) {
      view = document.createElement('section'); view.dataset.readingCenter = ''; view.className = 'lsb-reading-center'
      query = ''; limit = BATCH; onlyObserved = false; groupFilter='*';priorityFilter='*';editingId=null
      view.innerHTML =
        '<header><h2>阅读中心</h2><p>找回读过的帖子，也留一些给下次。</p></header>' +
        '<div class="lsb-reading-toolbar"><div role="tablist" aria-label="阅读列表"><button type="button" role="tab" class="lsb-btn" data-reading-tab="recent">最近阅读</button><button type="button" role="tab" class="lsb-btn" data-reading-tab="later">稍后阅读</button><button type="button" role="tab" class="lsb-btn" data-reading-tab="held">收起的帖子</button><button type="button" role="tab" class="lsb-btn" data-reading-tab="replies">我回过的</button></div><button type="button" class="lsb-btn" data-reading-refresh>刷新</button></div>' +
        '<div class="lsb-reading-held-filter" data-reading-held-filter hidden><button type="button" class="lsb-btn" data-reading-observed aria-pressed="false">只看已观察到的新回复</button><span data-reading-held-count role="status"></span></div>' +
        '<label class="lsb-reading-search">搜索本地记录<input type="search" placeholder="标题或主题 ID" aria-label="搜索本地阅读记录"></label>' +
        '<div class="lsb-reading-org-filter"><label>分组 <select data-reading-group-filter><option value="*">全部分组</option></select></label><label>优先级 <select data-reading-priority-filter><option value="*">全部</option><option value="high">高</option><option value="normal">普通</option><option value="low">低</option></select></label><button type="button" class="lsb-btn" data-reading-delete-group disabled>解散分组</button></div>' +
        '<p class="lsb-reading-status" data-reading-status role="status" aria-live="polite">正在读取本地记录…</p>' +
        '<div data-reading-rows></div><button type="button" class="lsb-btn" data-reading-more hidden>加载更多</button>' +
        '<p class="lsb-reading-note">稍后阅读仅保存在本地，不会加入站点收藏。阅读记录的保留时间由「断点续读」设置决定。</p>' +
        '<a class="lsb-btn" data-reading-native-replies hidden>在站点个人主页查看回帖</a>'
      viewRefs = { status: view.querySelector('[data-reading-status]'), tabs: [...view.querySelectorAll('[data-reading-tab]')], rows: view.querySelector('[data-reading-rows]'), more: view.querySelector('[data-reading-more]'),
        filters: view.querySelector('.lsb-reading-org-filter'), note: view.querySelector('.lsb-reading-note'), search: view.querySelector('input[type=search]'), nativeReplies: view.querySelector('[data-reading-native-replies]'),
        heldFilter: view.querySelector('[data-reading-held-filter]'), observed: view.querySelector('[data-reading-observed]'), heldCount: view.querySelector('[data-reading-held-count]') }
      view.addEventListener('input', (e) => { if (alive && e.target.type === 'search') { query = e.target.value; limit = BATCH; paint() } })
      view.addEventListener('change',e=>{
        if (e.target.matches('[data-reading-group-filter]')) groupFilter=e.target.value
        else if(e.target.matches('[data-reading-priority-filter]')) priorityFilter=e.target.value
        else return
        limit=BATCH;editingId=null;paint()
      })
      view.addEventListener('click', (e) => {
        if (!alive) return
        const btn = e.target.closest('button')
        if (btn?.hasAttribute('data-reading-tab')) {
          const next = btn.dataset.readingTab
          if (next === activeTab) return
          const enteringReplies = next === 'replies', leavingReplies = activeTab === 'replies'
          activeTab = next; limit = BATCH
          if (enteringReplies || leavingReplies) {
            query = ''; viewRefs.search.value = ''; editingId = null
            if (leavingReplies) { replyTicket++; replies = []; replyUid = null }
            void refresh()
          } else paint()
        }
        else if (btn === viewRefs?.observed && activeTab === 'held') { onlyObserved = !onlyObserved; limit = BATCH; paint() }
        else if (btn?.hasAttribute('data-reading-delete-group')) void clearGroup()
        else if (btn?.hasAttribute('data-reading-refresh')) refresh()
        else if (btn?.hasAttribute('data-reading-more')) { limit += BATCH; paint() }
        else if (btn) {
          const row = btn.closest('[data-reading-topic]')
          if (row && btn.hasAttribute('data-reading-organize')) {editingId=Number(row.dataset.readingTopic);editingBaseline=meta(editingId);paint()}
          else if (row && btn.hasAttribute('data-reading-cancel-org')) {editingId=null;paint()}
          else if (row && btn.hasAttribute('data-reading-save-org')) {
            const id=Number(row.dataset.readingTopic),group=groupName(row.querySelector('[data-reading-group]').value),priority=row.querySelector('[data-reading-priority]').value
            const current=meta(id),base=editingBaseline||current, patch={}
            if(group!==base.group){if(current.group!==base.group&&current.group!==group){api.ui.toast('其他标签页已修改分组，请取消后重试');return}patch.group=group}
            if(PRIORITIES.includes(priority)&&priority!==base.priority){if(current.priority!==base.priority&&current.priority!==priority){api.ui.toast('其他标签页已修改优先级，请取消后重试');return}patch.priority=priority}
            editingId=null;editingBaseline=null;updateMeta(id,patch);paint()
          }
          else if (row && btn.hasAttribute('data-reading-unhold')) changeHold(Number(row.dataset.readingTopic), null)
          else if (row) saveLater(Number(row.dataset.readingTopic), row.querySelector('a').textContent, btn.hasAttribute('data-reading-remove'))
        }
        if (e.target.closest('a[href]') && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
          view.closest('.lsb-panel')?.querySelector('.lsb-panel-close')?.click()
        }
      })
      host.append(view); refresh()
      return () => { replyTicket++; replies = []; replyUid = null; view = null; viewRefs = null }
    }

    function paintButton(b, all) {
      const saved = !!all[b.dataset.readingToggle], label = saved ? '已加入稍后阅读' : '稍后阅读', tip = saved ? '移出稍后阅读' : '加入稍后阅读'
      if (b.textContent !== label) b.textContent = label
      if (b.getAttribute('aria-pressed') !== String(saved)) b.setAttribute('aria-pressed', String(saved))
      if (b.title !== tip) b.title = tip
    }

    function paintButtons() {
      const all = loadLater()
      for (const b of buttons) {
        if (!b.isConnected) { if (b.getRootNode?.().nodeType === 11) continue; b.remove(); buttons.delete(b); continue }
        paintButton(b, all)
      }
    }

    function hasToggleChild(host) {
      for (let c = host.lastElementChild; c; c = c.previousElementSibling) if (c.hasAttribute('data-reading-toggle')) return true
      return false
    }

    function addButton(host, topicId, title, preChecked = false) {
      if (!alive || !validId(topicId) || (!preChecked && (hasToggleChild(host) || host.querySelector('[data-reading-toggle]')))) return
      const b = document.createElement('button')
      b.type = 'button'; b.className = 'lsb-reading-toggle'
      b.dataset.readingToggle = String(topicId); b.dataset.readingTitle = String(title || '').slice(0, 500)
      paintButton(b, loadLater()); host.append(b); buttons.add(b)
    }

    function decorateList(li) {
      if (!alive || !li.isConnected) return
      const host = li.getElementsByClassName('post-title-row')[0] || li.getElementsByClassName('post-body')[0] || li
      const cached = api.snapshot?._listByEl?.get(li)
      trackListItem(li, host, cached ?? api.parse.listItem(li))
      if (hasToggleChild(host)) return
      if (cached?.id) { addButton(host, cached.id, cached.title, true); return }
      if (li.parentElement?.classList?.contains('node-node-list')) return
      const titles = li.getElementsByClassName('post-title')
      for (let i = 0; i < titles.length; i++) {
        const a = titles[i]
        if (a.tagName !== 'A' || a.classList.contains('post-author')) continue
        const href = a.getAttribute('href') || ''
        if (href.indexOf('/topic_collection/') !== -1) return
        const m = href.match(/\/topic\/(\d+)/)
        if (m) {
          const id = Number(m[1])
          if (id) addButton(host, id, topicTitle(a), true)
        }
        return
      }
      const item = api.parse.listItem(li)
      if (item?.id) addButton(host, item.id, item.title, true)
    }

    function topicTitle(heading) {
      if (api.parse.topicTitle) return api.parse.topicTitle(heading)
      const copy = heading.cloneNode(true)
      copy.querySelectorAll('.resource_vote-rate').forEach((b) => b.remove())
      return copy.textContent.replace(/\s+/g, ' ').trim()
    }

    function decorateTopic() {
      if (api.page.type !== 'topic') return
      const heading = document.querySelector('.post-content-title')
      if (!heading) return
      let host = heading.nextElementSibling
      if (!host?.matches('[data-reading-topic-actions]')) { host = document.createElement('div'); host.dataset.readingTopicActions = ''; heading.after(host) }
      if (host.firstElementChild?.dataset.readingToggle !== String(api.page.id)) host.replaceChildren()
      addButton(host, api.page.id, topicTitle(heading))
    }

    const syncPage = () => { paintButtons(); api.dom.items().forEach(decorateList); decorateTopic(); if (view?.isConnected) refresh() }
    const onToggle = (e) => {
      const b = e.target.closest?.('[data-reading-toggle]')
      if (!alive || !b || !buttons.has(b)) return
      e.preventDefault()
      const id = Number(b.dataset.readingToggle)
      saveLater(id, b.dataset.readingTitle, !!loadLater()[id])
      const li=b.closest('li.post-item');const item=li&&(api.snapshot?._listByEl?.get(li)||api.parse.listItem(li));if(item)observeReplies(id,item.replies)
    }
    const onFocus = () => { if (alive) { paintButtons(); if (view?.isConnected) refresh() } }
    const onVisible = () => { if (!document.hidden) onFocus() }

    document.addEventListener('click', onToggle)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    api.dom.each(api.sel.listItems, decorateList)
    api.on('route:changed', () => { refreshHolds(); syncPage() })
    api.on('live-feed:list-row-updated', ({ id } = {}) => {
      for (const [li, entry] of holdRows) if (li.isConnected && entry.id === Number(id)) {
        trackListItem(li, entry.button.parentElement, api.parse.listItem(li))
      }
    })
    api.on('plugin:resume-reading:changed', () => { if (view?.isConnected && activeTab !== 'replies') refresh() })
    for (const ev of ['plugin:activated', 'plugin:disabled']) api.on(ev, ({ id } = {}) => {
      if (view?.isConnected && id === (activeTab === 'replies' ? 'my-archive' : 'resume-reading')) refresh()
    })
    api.on('plugin:my-archive:changed', ({ uid } = {}) => {
      if (view?.isConnected && activeTab === 'replies' && uid === currentUid()) void refresh()
    })
    api.store.watch(() => { if (alive&&!batchingObservations) { paintButtons(); refreshHolds(); paint() } })
    api.ui.tab({ name: '阅读中心', order: 59, render })
    api.handle('reading-center:open', (opts) => {
      if (!alive) return
      const tab = opts?.tab
      if (['recent', 'later', 'held', 'replies'].includes(tab)) activeTab = tab
      api.ui.openPanel('reading-center')
    })
    api.handle('reading-center:debug', () => ({ refresh, state: () => ({ activeTab, sourceStatus, recentCount: history.length, laterCount: Object.keys(loadLater()).length }) }))
    api.ui.style(
      '.lsb-reading-held{display:none!important}.lsb-reading-center{color:var(--text,#222);min-width:0}.lsb-reading-center h2{margin:0 0 6px;font-size:22px}' +
      '.lsb-reading-center header p,.lsb-reading-status,.lsb-reading-note,.lsb-reading-main p{color:var(--text,#222);opacity:.72;font-size:12px;line-height:1.6}' +
      '.lsb-reading-toolbar,.lsb-reading-toolbar [role=tablist],.lsb-reading-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}' +
      '.lsb-reading-held-filter{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 12px;font-size:12px}.lsb-reading-held-filter .lsb-btn{min-height:44px}.lsb-reading-held-filter .lsb-btn[aria-pressed=true]{color:var(--brand,#38867c);border-color:currentColor}' +
      '.lsb-reading-org-filter,.lsb-reading-org-edit,.lsb-reading-org-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;font-size:12px}.lsb-reading-org-edit input,.lsb-reading-org-edit select,.lsb-reading-org-filter select{max-width:100%;min-width:0;background:var(--panel,#fff);color:inherit;border:1px solid var(--line,#ddd);border-radius:5px;padding:6px}.lsb-reading-toolbar{justify-content:space-between;margin:18px 0 14px}.lsb-reading-search{display:block;font-size:12px}' +
      '.lsb-reading-search input{display:block;box-sizing:border-box;width:100%;min-width:0;padding:10px;margin-top:6px;border:1px solid var(--line,#ddd);border-radius:8px;background:var(--panel,#fff);color:inherit;font:inherit;font-size:14px}' +
      '.lsb-reading-row{padding:16px 0;border-bottom:1px solid var(--line,#ddd)}' +
      '.lsb-reading-title{font-size:15px;font-weight:600;line-height:1.6;overflow-wrap:anywhere;color:inherit;text-decoration:none}.lsb-reading-title:hover{text-decoration:underline}' +
      '.lsb-reading-main p{margin:6px 0 10px}.lsb-reading-actions .lsb-btn,.lsb-reading-toolbar .lsb-btn{min-height:36px}.lsb-reading-note{margin:18px 0 0}.lsb-reading-center [hidden]{display:none!important}' +
      '.lsb-reading-toggle{font:inherit;font-size:11px;line-height:1.5;flex:0 0 auto;margin:4px 0 4px 8px;padding:4px 8px;border:1px solid var(--line,#ddd);border-radius:999px;background:var(--panel,#fff);color:var(--muted,#666);cursor:pointer}' +
      '.lsb-reading-toggle[aria-pressed=true]{color:var(--brand,#38867c);border-color:currentColor}[data-reading-topic-actions] .lsb-reading-toggle{margin-left:0}' +
      '@media(max-width:600px){.lsb-panel:has([data-reading-center]) .lsb-panel-body{flex-direction:column}.lsb-panel:has([data-reading-center]) .lsb-tabs{display:flex;flex:0 0 auto;border-right:0;border-bottom:1px solid var(--line,#ddd);max-width:100%;gap:4px}.lsb-panel:has([data-reading-center]) .lsb-tab{flex:0 0 auto;width:auto;white-space:nowrap;min-height:44px}.lsb-reading-toolbar .lsb-btn,.lsb-reading-actions .lsb-btn,.lsb-reading-toggle{min-height:44px}.lsb-reading-toolbar{gap:12px}.lsb-reading-actions{gap:6px}.lsb-reading-toggle{margin-left:0}}',
    )
    decorateTopic()
    api.onDispose(() => {
      alive = false; generation++
      document.removeEventListener('click', onToggle); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisible)
      for (const b of buttons) b.remove(); buttons.clear()
      for (const [li, entry] of holdRows) { li.classList.remove('lsb-reading-held'); entry.button.remove() }
      holdRows.clear()
      document.querySelectorAll('[data-reading-topic-actions]').forEach((h) => h.remove())
      view?.remove(); view = null; document.getElementById('lsb-style-reading-center')?.remove()
    })
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
