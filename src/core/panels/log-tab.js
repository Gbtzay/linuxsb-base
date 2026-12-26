import { esc, uid } from '../../util.js'
import { sanitizeLogText } from '../../logging/sanitize.js'

const CSS = `
.lsb-log-panel{min-width:0;color:var(--text,#222)}
.lsb-log-heading{font-size:14px;margin:0 0 10px;font-weight:600}
.lsb-log-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.lsb-log-field{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:11px;color:var(--text-muted,#777)}
.lsb-log-field select,.lsb-log-field input{box-sizing:border-box;width:100%;min-width:0;height:30px;padding:4px 6px;border:1px solid var(--line,#ddd);border-radius:6px;background:var(--bg,#fff);color:var(--text,#222);font:12px system-ui,sans-serif}
.lsb-log-search{grid-column:1/-1}
.lsb-log-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:10px 0 8px}
.lsb-log-actions .lsb-btn{min-height:30px;white-space:nowrap;padding:4px 7px}
.lsb-log-actions [aria-pressed=true]{border-color:var(--brand,#5eaaa0);color:var(--brand,#5eaaa0)}
.lsb-log-status{font-size:11px;line-height:1.5;color:var(--text-muted,#777);padding:0 0 8px;overflow-wrap:anywhere}
.lsb-log-rows{max-height:46vh;overflow:auto;overscroll-behavior:contain;border-top:1px solid var(--line-soft,#eee);overflow-anchor:none}
.lsb-log-record{border-bottom:1px solid var(--line-soft,#eee);min-width:0;content-visibility:auto;contain-intrinsic-size:auto 56px}
.lsb-log-record summary{display:grid;grid-template-columns:14px minmax(0,1fr);gap:6px;padding:9px 0;cursor:pointer;list-style:none}
.lsb-log-record summary::-webkit-details-marker{display:none}
.lsb-log-record summary::before{content:'\u203a';color:var(--text-muted,#777);font-size:16px;line-height:20px}
.lsb-log-record[open] summary::before{content:'\u2304'}
.lsb-log-summary{min-width:0}
.lsb-log-meta{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px;font-size:10px;color:var(--text-muted,#777)}
.lsb-log-meta time{font-variant-numeric:tabular-nums}
.lsb-log-level{font-weight:600;color:var(--brand,#3b9286)}
.lsb-log-level[data-level=warn]{color:var(--warning,#b7821a)}
.lsb-log-level[data-level=error]{color:var(--danger,#d55)}
.lsb-log-level[data-level=debug]{color:var(--text-muted,#777)}
.lsb-log-scope{overflow-wrap:anywhere}
.lsb-log-message{font-size:12px;line-height:1.5;overflow-wrap:anywhere;margin-top:3px;white-space:pre-wrap}
.lsb-log-detail{margin:0 0 10px 20px;min-width:0;font-size:11px}
.lsb-log-detail dl{display:grid;grid-template-columns:72px minmax(0,1fr);gap:4px 8px;margin:0}
.lsb-log-detail dt{color:var(--text-muted,#777)}
.lsb-log-detail dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.lsb-log-detail pre{font:11px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0;padding:0;color:var(--text,#222);background:transparent}
@media(min-width:700px){.lsb-log-filters{grid-template-columns:repeat(4,minmax(0,1fr))}}
`

const LEVEL_NAMES = { debug: '调试', info: '信息', warn: '警告', error: '错误' }
const TIME_WINDOWS = { hour: 3600000, day: 86400000, week: 604800000 }
const INVALID_DATE = Object.freeze({ text: '无效时间', iso: '' })
const dateCache = new Map()
const pad2 = (n) => (n < 10 ? '0' + n : '' + n)

const date = (ts) => {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return INVALID_DATE
  const cached = dateCache.get(ts)
  if (cached) return cached
  try {
    const v = new Date(ts)
    if (Number.isFinite(v.getTime())) {
      const result = { text: `${v.getFullYear()}/${v.getMonth() + 1}/${v.getDate()} ${pad2(v.getHours())}:${pad2(v.getMinutes())}:${pad2(v.getSeconds())}`, iso: v.toISOString() }
      if (dateCache.size > 2048) dateCache.clear()
      dateCache.set(ts, result)
      return result
    }
  } catch { /* ignore */ }
  return INVALID_DATE
}

const rowTemplates = new WeakMap()
function getRowTemplate(doc) {
  let tpl = rowTemplates.get(doc)
  if (!tpl) {
    tpl = doc.createElement('details'); tpl.className = 'lsb-log-record'
    tpl.innerHTML = '<summary><div class="lsb-log-summary"><div class="lsb-log-meta"><time></time><span class="lsb-log-level"></span><span class="lsb-log-scope"></span></div><div class="lsb-log-message" data-log-message></div></div></summary>'
    rowTemplates.set(doc, tpl)
  }
  return tpl
}

function buildDetailHtml(row, timeText) {
  const firstText = row.firstTs === row.ts ? timeText : date(row.firstTs).text
  const fields = [['事件', row.event], ['会话', row.sessionId], ['页面', row.page], ['关联 ID', row.correlationId], ['分类', row.kind], ['阶段', row.phase], ['位置', row.where], ['首次记录', firstText], ['重复次数', row.count]]
  const dl = fields.filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v))}</dd>`).join('')
  return `<dl>${dl}</dl>${row.data !== undefined ? `<pre aria-label="结构化数据">${esc(JSON.stringify(row.data, null, 2))}</pre>` : ''}${row.stack ? `<pre aria-label="错误堆栈">${esc(row.stack)}</pre>` : ''}`
}

export function renderLogTab(host, core) {
  core.ui.injectStyle(CSS, 'lsb-log-style')
  host.replaceChildren()
  const doc = host.ownerDocument
  const st = core._logViewState ||= { level: '', scope: '', time: '', session: '', q: '', paused: false }
  const root = doc.createElement('section')
  root.className = 'lsb-log-panel'; root.setAttribute('data-log-panel', ''); root.setAttribute('aria-label', '运行日志')
  root.innerHTML = `<h2 class="lsb-log-heading">运行日志</h2><div class="lsb-log-filters">` +
    `<label class="lsb-log-field">级别<select data-log-level aria-label="日志级别"><option value="">全部级别</option>${Object.entries(LEVEL_NAMES).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>` +
    `<label class="lsb-log-field">模块<select data-log-scope aria-label="日志模块"></select></label>` +
    `<label class="lsb-log-field">时间<select data-log-time aria-label="日志时间"><option value="">全部时间</option><option value="hour">最近 1 小时</option><option value="day">最近 24 小时</option><option value="week">最近 7 天</option></select></label>` +
    `<label class="lsb-log-field">会话<select data-log-session aria-label="日志会话"></select></label>` +
    `<label class="lsb-log-field lsb-log-search">搜索<input type="search" data-q aria-label="搜索日志" placeholder="搜索日志"></label></div>` +
    `<div class="lsb-log-actions"><button type="button" class="lsb-btn" data-log-pause title="暂停实时更新" aria-label="暂停实时更新" aria-pressed="false">\u23f8</button>` +
    `<button type="button" class="lsb-btn" data-export title="导出当前筛选的 JSON">\u2193 JSON</button>` +
    `<button type="button" class="lsb-btn" data-log-diagnostic title="导出当前筛选与运行环境的诊断 JSON">\u2193 诊断</button>` +
    `<button type="button" class="lsb-btn" data-clear title="清空所有会话的错误记录">清空错误</button>` +
    `<button type="button" class="lsb-btn" data-log-clear-all title="清空所有会话的全部日志">清空全部</button></div>` +
    `<div class="lsb-log-status" data-log-status role="status" aria-live="polite"></div><div class="lsb-log-rows" data-log-rows aria-label="日志记录"></div>`
  host.appendChild(root)
  const controls = { level: root.querySelector('[data-log-level]'), scope: root.querySelector('[data-log-scope]'), time: root.querySelector('[data-log-time]'), session: root.querySelector('[data-log-session]'), q: root.querySelector('[data-q]') }
  const rows = root.querySelector('[data-log-rows]'), status = root.querySelector('[data-log-status]'), pause = root.querySelector('[data-log-pause]')
  const expanded = new Set(), urls = new Map(), rowPool = new Map(), template = getRowTemplate(doc)
  let disposed = false, timer = null, dataDirty = true, cachedAll = null, cachedLogger = null, cachedQueryFn = null
  let lastDropdownAll = null, lastScopeSel = null, lastSessionSel = null, lastSessionId = null, lastPluginCount = -1, lastRenderedNodes = null, showingEmpty = false

  const filters = () => ({
    ...(st.level ? { levels: [st.level] } : {}), ...(st.scope ? { scope: st.scope } : {}),
    ...(st.session ? { sessionId: st.session } : {}), ...(TIME_WINDOWS[st.time] ? { since: Date.now() - TIME_WINDOWS[st.time] } : {}), q: st.q,
  })
  const options = (select, entries, value) => {
    const html = entries.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')
    if (select._logOptions !== html) { select.innerHTML = html; select._logOptions = html }
    if (select.value !== value) select.value = value
  }
  const ensureDetail = (entry) => {
    const stamp = `${entry.ts}:${entry.count}`
    if (entry.detailEl && entry.detailStamp === stamp) return
    if (!entry.detailEl) { entry.detailEl = doc.createElement('div'); entry.detailEl.className = 'lsb-log-detail'; entry.el.appendChild(entry.detailEl) }
    entry.detailEl.innerHTML = buildDetailHtml(entry.row, entry.timeText)
    entry.detailStamp = stamp
  }
  const getOrUpdateEntry = (row) => {
    let entry = rowPool.get(row.id)
    if (!entry) {
      const el = template.cloneNode(true)
      el.setAttribute('data-log-row', row.id)
      const summary = el.firstChild.firstChild, metaEl = summary.firstChild
      const timeEl = metaEl.firstChild, levelEl = timeEl.nextSibling, scopeEl = levelEl.nextSibling, msgEl = summary.lastChild
      const time = date(row.ts)
      if (time.iso) timeEl.setAttribute('datetime', time.iso)
      timeEl.textContent = time.text; levelEl.setAttribute('data-level', row.level); levelEl.textContent = LEVEL_NAMES[row.level] || ''
      scopeEl.textContent = row.scope; msgEl.textContent = row.message
      let countEl = null, detailEl = null
      if (row.count > 1) { countEl = doc.createElement('span'); countEl.textContent = `\u00d7${row.count}`; metaEl.appendChild(countEl) }
      if (row.kind) { detailEl = doc.createElement('div'); detailEl.className = 'lsb-log-detail'; detailEl.innerHTML = `<dl><dt>分类</dt><dd>${esc(String(row.kind))}</dd></dl>`; el.appendChild(detailEl) }
      entry = { el, timeEl, levelEl, scopeEl, msgEl, metaEl, countEl, detailEl, row, ts: row.ts, count: row.count, timeText: time.text, haystack: null, detailStamp: '' }
      rowPool.set(row.id, entry)
    } else if (entry.ts !== row.ts || entry.count !== row.count || entry.row.message !== row.message) {
      const time = date(row.ts)
      if (time.iso) entry.timeEl.setAttribute('datetime', time.iso); else entry.timeEl.removeAttribute('datetime')
      entry.timeEl.textContent = time.text
      if (row.count > 1) {
        if (!entry.countEl) { entry.countEl = doc.createElement('span'); entry.metaEl.appendChild(entry.countEl) }
        entry.countEl.textContent = `\u00d7${row.count}`
      } else if (entry.countEl) { entry.countEl.remove(); entry.countEl = null }
      if (entry.row.message !== row.message) entry.msgEl.textContent = row.message
      Object.assign(entry, { row, ts: row.ts, count: row.count, timeText: time.text, haystack: null })
    } else entry.row = row
    const isOpen = expanded.has(row.id)
    if (entry.el.open !== isOpen) entry.el.open = isOpen
    if (isOpen) ensureDetail(entry)
    return entry
  }
  const matchesQuery = (row, q) => {
    const entry = rowPool.get(row.id)
    if (entry?.haystack !== null && entry?.haystack !== undefined) return entry.haystack.includes(q)
    const haystack = JSON.stringify([row.message, row.scope, row.event, row.data, row.stack]).toLowerCase()
    if (entry) entry.haystack = haystack
    return haystack.includes(q)
  }
  const filterAll = (all) => {
    const since = TIME_WINDOWS[st.time] ? Date.now() - TIME_WINDOWS[st.time] : null
    const q = st.q ? sanitizeLogText(st.q, 1600).toLowerCase() : ''
    if (!st.level && !st.scope && !st.session && since === null && !q) return all
    return all.filter((row) => (!st.level || row.level === st.level) && (!st.scope || row.scope === st.scope)
      && (!st.session || row.sessionId === st.session) && (since === null || row.ts >= since) && (!q || matchesQuery(row, q)))
  }

  const render = () => {
    if (disposed) return
    if (timer !== null) { clearTimeout(timer); timer = null }
    const logger = core.logger, queryFn = logger.query
    if (dataDirty || cachedAll === null || logger !== cachedLogger || queryFn !== cachedQueryFn) {
      cachedAll = logger.query(); cachedLogger = logger; cachedQueryFn = queryFn; dataDirty = false
      if (rowPool.size > cachedAll.length + 64) {
        const liveIds = new Set(cachedAll.map((r) => r.id))
        for (const id of rowPool.keys()) if (!liveIds.has(id)) rowPool.delete(id)
      }
    }
    const all = cachedAll, shown = filterAll(all), health = logger.status()
    if (all !== lastDropdownAll || st.scope !== lastScopeSel || st.session !== lastSessionSel || health.sessionId !== lastSessionId || core.plugins.size !== lastPluginCount) {
      const scopeSet = new Set(core.plugins.keys()), sessionSet = new Set([health.sessionId])
      for (const r of all) { scopeSet.add(r.scope); sessionSet.add(r.sessionId) }
      if (st.scope) scopeSet.add(st.scope)
      if (st.session) sessionSet.add(st.session)
      options(controls.scope, [['', '全部模块'], ...[...scopeSet].sort().map((s) => [s, s])], st.scope)
      options(controls.session, [['', '全部会话'], ...[...sessionSet].map((s) => [s, s === health.sessionId ? '当前会话' : s === 'legacy' ? '历史迁移' : s])], st.session)
      lastDropdownAll = all; lastScopeSel = st.scope; lastSessionSel = st.session; lastSessionId = health.sessionId; lastPluginCount = core.plugins.size
    }
    const nextStatus = `${shown.length} / ${all.length} 条 · ${st.paused ? '已暂停' : '实时'} · 存储${health.persistence === 'ok' ? '正常' : '不可用'} · 丢弃 ${health.dropped} 条`
    if (status.textContent !== nextStatus) status.textContent = nextStatus
    if (!shown.length) {
      if (!showingEmpty) {
        const empty = doc.createElement('div'); empty.className = 'lsb-empty'; empty.textContent = '暂无记录。'
        rows.replaceChildren(empty); lastRenderedNodes = null; showingEmpty = true
      }
      return
    }
    const nextNodes = new Array(shown.length)
    let same = !showingEmpty && lastRenderedNodes !== null && lastRenderedNodes.length === shown.length
    for (let i = 0; i < shown.length; i++) {
      const el = getOrUpdateEntry(shown[i]).el
      nextNodes[i] = el
      if (same && lastRenderedNodes[i] !== el) same = false
    }
    if (same) return
    const scrollTop = rows.scrollTop, hostScroll = host.scrollTop
    if (showingEmpty || !rows.firstChild) {
      const frag = doc.createDocumentFragment()
      for (const node of nextNodes) frag.appendChild(node)
      rows.replaceChildren(frag)
    } else {
      const keep = new Set(nextNodes)
      for (let child = rows.firstChild; child;) { const next = child.nextSibling; if (!keep.has(child)) rows.removeChild(child); child = next }
      let cursor = rows.firstChild
      for (const node of nextNodes) { if (node === cursor) cursor = cursor.nextSibling; else rows.insertBefore(node, cursor) }
    }
    lastRenderedNodes = nextNodes; showingEmpty = false; rows.scrollTop = scrollTop; host.scrollTop = hostScroll
  }

  const schedule = () => {
    dataDirty = true
    if (!disposed && !st.paused && timer === null) timer = setTimeout(() => { timer = null; render() }, 150)
  }
  for (const [key, input] of Object.entries(controls)) {
    input.value = st[key] || ''
    input.addEventListener(key === 'q' ? 'input' : 'change', () => { if (!disposed) { st[key] = input.value; render() } })
  }
  rows.addEventListener('toggle', (event) => {
    const detail = event.target
    if (disposed || !rows.contains(detail) || !detail.hasAttribute('data-log-row')) return
    const id = detail.dataset.logRow
    if (detail.open) { expanded.add(id); const e = rowPool.get(id); if (e) ensureDetail(e) } else expanded.delete(id)
  }, true)
  const pauseLabel = () => {
    const label = st.paused ? '恢复实时更新' : '暂停实时更新'
    pause.title = label; pause.setAttribute('aria-label', label); pause.setAttribute('aria-pressed', String(st.paused)); pause.textContent = st.paused ? '\u25b6' : '\u23f8'
  }
  pause.onclick = () => {
    if (disposed) return
    st.paused = !st.paused; pauseLabel()
    if (st.paused) { if (timer !== null) { clearTimeout(timer); timer = null } status.textContent = status.textContent.replace('实时', '已暂停') }
    else { dataDirty = true; render() }
  }
  const clear = async (errorsOnly) => {
    if (disposed || !await core.ui.confirm(errorsOnly ? '清空所有会话的错误记录？' : '清空所有会话的全部日志记录？') || disposed) return
    if (errorsOnly) core.clearErrors(); else core.logger.clear()
    dataDirty = true; render()
  }
  root.querySelector('[data-clear]').onclick = () => clear(true)
  root.querySelector('[data-log-clear-all]').onclick = () => clear(false)
  const revoke = (url) => { clearTimeout(urls.get(url)); urls.delete(url); URL.revokeObjectURL(url) }
  const download = (diagnostic) => {
    if (disposed) return
    try {
      const data = core.logger.export({
        filters: filters(), diagnostic,
        environment: { baseVersion: core.version, product: typeof __LSB_BUILD_PROFILE__ === 'undefined' ? 'dev' : __LSB_BUILD_PROFILE__, plugins: [...core.plugins.values()].map(({ id, version, state }) => ({ id, version, state })) },
      })
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      urls.set(url, setTimeout(() => revoke(url), 4000))
      const a = doc.createElement('a'); a.href = url; a.download = `lsb-${diagnostic ? 'diagnostic' : 'logs'}-${Date.now()}.json`; a.click()
    } catch { core.ui.toast('日志导出失败', { type: 'error' }) }
  }
  root.querySelector('[data-export]').onclick = () => download(false)
  root.querySelector('[data-log-diagnostic]').onclick = () => download(true)
  let off = () => {}
  const storageChanged = (e) => { if (e.key === null || e.key?.startsWith('lsb_base:__core:logs:v1:')) schedule() }
  const win = doc.defaultView
  const dispose = () => {
    if (disposed) return
    disposed = true; off(); win?.removeEventListener('storage', storageChanged)
    if (timer !== null) clearTimeout(timer); timer = null
    rowPool.clear(); cachedAll = lastRenderedNodes = null
    for (const url of [...urls.keys()]) revoke(url)
  }
  try {
    pauseLabel(); render()
    off = core.bus.on('core:log-changed', schedule, { owner: uid('__core_log_view') })
    win?.addEventListener('storage', storageChanged)
  } catch (error) { dispose(); throw error }
  return dispose
}
