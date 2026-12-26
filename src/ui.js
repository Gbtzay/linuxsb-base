import { esc, uid } from './util.js'

const MAX_SHELL_WINDOWS = 12
const CSS = `
@keyframes lsb-ui-mask-in{from{opacity:0}to{opacity:1}}
@keyframes lsb-ui-panel-in{from{opacity:0;transform:translate(-50%,calc(-50% + 8px)) scale(.975)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes lsb-ui-view-in{from{opacity:.72}to{opacity:1}}
@keyframes lsb-ui-view-in-alt{from{opacity:.72}to{opacity:1}}
.lsb-toast-host{position:fixed;right:16px;bottom:16px;z-index:99999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.lsb-toast{pointer-events:auto;min-width:180px;max-width:320px;padding:9px 12px;border:1px solid var(--line,#ddd);border-radius:8px;background:var(--panel,#fff);color:var(--text,#222);font-size:13px;box-shadow:0 6px 18px var(--shadow-medium,rgba(0,0,0,.18));opacity:0;transform:translateY(8px) scale(.97);transition:opacity 180ms cubic-bezier(.4,0,1,1),transform 180ms cubic-bezier(.4,0,1,1)}
.lsb-toast.is-in{opacity:1;transform:none;transition:opacity 240ms cubic-bezier(.16,1,.3,1),transform 260ms cubic-bezier(.16,1,.3,1)}
.lsb-toast.is-err{border-color:var(--danger,#e07a7a)}
.lsb-toast.is-ok{border-color:var(--success,#7bc4b8)}
.lsb-toast-title{font-weight:600;margin-bottom:2px}
.lsb-launcher{position:fixed;right:16px;bottom:74px;z-index:99998;width:38px;height:38px;border-radius:50%;border:1px solid var(--line,#ddd);background:var(--panel,#fff);color:var(--brand,#5eaaa0);cursor:pointer;font-size:15px;font-weight:700;box-shadow:0 4px 12px var(--shadow-base,rgba(0,0,0,.15));transition:border-color 160ms cubic-bezier(.22,1,.36,1),box-shadow 200ms cubic-bezier(.16,1,.3,1),transform 160ms cubic-bezier(.16,1,.3,1)}
.lsb-launcher:hover{border-color:var(--brand,#5eaaa0);transform:translateY(-1px)}
.lsb-launcher:active{transform:scale(.94)}
.lsb-launcher:focus-visible,.lsb-btn:focus-visible,.lsb-tab:focus-visible,.lsb-op:focus-visible,.lsb-panel-close:focus-visible{outline:0;box-shadow:0 0 0 3px var(--focus-ring,rgba(94,170,160,.28))}
.lsb-mask{position:fixed;inset:0;z-index:99998;background:var(--backdrop,rgba(0,0,0,.45));overscroll-behavior:contain;animation:lsb-ui-mask-in 200ms cubic-bezier(.16,1,.3,1) both}
.lsb-panel{position:fixed;z-index:99999;left:50%;top:50%;transform:translate(-50%,-50%);width:min(720px,94vw);max-height:82vh;display:flex;flex-direction:column;border:1px solid var(--line,#ddd);border-radius:10px;background:var(--panel,#fff);color:var(--text,#222);font-size:13px;overflow:hidden;overscroll-behavior:contain;box-shadow:0 18px 48px var(--shadow-medium,rgba(0,0,0,.3));animation:lsb-ui-panel-in 240ms cubic-bezier(.16,1,.3,1) both}
.lsb-panel-settings{height:min(640px,82vh)}
.lsb-panel-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line-soft,#eee)}
.lsb-panel-head strong{font-size:14px}
.lsb-panel-head .lsb-ver{color:var(--text-muted,#888);font-size:11px}
.lsb-panel-close{margin-left:auto;border:0;background:transparent;color:var(--text-muted,#888);font-size:18px;cursor:pointer;line-height:1;transition:color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-panel-close:hover{color:var(--text,#222)}
.lsb-panel-close:active{transform:scale(.9)}
.lsb-panel-body{display:flex;min-height:0;flex:1}
.lsb-tabs{flex:0 0 168px;border-right:1px solid var(--line-soft,#eee);overflow:auto;overscroll-behavior:contain;padding:6px}
.lsb-tab{display:block;width:100%;text-align:left;padding:7px 9px;margin-bottom:2px;border:0;border-radius:6px;background:transparent;color:var(--text,#222);cursor:pointer;font-size:13px;transition:background-color 150ms cubic-bezier(.22,1,.36,1),color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-tab:active{transform:scale(.98)}
.lsb-tab:hover{background:var(--bg,#f6f6f6)}
.lsb-tab.is-active{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-weight:600}
.lsb-view{flex:1;min-width:0;overflow:auto;overscroll-behavior:contain;padding:12px 14px}
.lsb-view[data-lsb-view-enter]{animation:lsb-ui-view-in 160ms cubic-bezier(.16,1,.3,1) both}
.lsb-view[data-lsb-view-enter="b"]{animation-name:lsb-ui-view-in-alt}
.lsb-row{display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line-soft,#f0f0f0)}
.lsb-row:last-child{border-bottom:0}
.lsb-row-main{min-width:0;flex:1}
.lsb-row-name{font-weight:600}
.lsb-row-desc{color:var(--text-muted,#888);font-size:12px;margin-top:2px;word-break:break-word}
.lsb-badge{display:inline-block;padding:0 5px;border-radius:4px;background:var(--bg,#eee);color:var(--text-muted,#888);font-size:11px;margin-left:6px}
.lsb-badge.is-on{background:var(--success-soft,#e6f6f3);color:var(--success,#3aa08f)}
.lsb-badge.is-err{background:var(--danger-soft,#fdecec);color:var(--danger,#d55)}
.lsb-btn{padding:4px 10px;border:1px solid var(--line,#ddd);border-radius:6px;background:var(--bg,#fafafa);color:var(--text,#222);cursor:pointer;font-size:12px;transition:background-color 150ms cubic-bezier(.22,1,.36,1),border-color 150ms cubic-bezier(.22,1,.36,1),color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-btn:active{transform:scale(.97)}
.lsb-btn:hover{border-color:var(--brand,#5eaaa0);color:var(--brand,#5eaaa0)}
.lsb-btn.is-primary{background:var(--brand,#5eaaa0);border-color:var(--brand,#5eaaa0);color:#fff}
.lsb-field{display:block;margin-bottom:10px}
.lsb-field>span{display:block;margin-bottom:4px;color:var(--text-muted,#888);font-size:12px}
.lsb-field input[type=text],.lsb-field input[type=number],.lsb-field select,.lsb-field textarea{width:100%;box-sizing:border-box;padding:5px 7px;border:1px solid var(--line,#ddd);border-radius:6px;background:var(--bg,#fff);color:var(--text,#222);font-size:13px;transition:border-color 150ms cubic-bezier(.22,1,.36,1)}
.lsb-actions{display:flex;gap:8px;justify-content:flex-end;padding:10px 12px;border-top:1px solid var(--line-soft,#eee)}
.lsb-ops{display:inline-flex;gap:6px;align-items:center;margin-left:6px}
.lsb-op{border:0;background:transparent;color:var(--text-muted,#888);cursor:pointer;font-size:12px;padding:1px 4px;border-radius:4px;transition:background-color 150ms cubic-bezier(.22,1,.36,1),color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-op:active{transform:scale(.95)}
.lsb-op:hover{color:var(--brand,#5eaaa0);background:var(--brand-soft,#eef6f5)}
.lsb-empty{color:var(--text-muted,#888);padding:14px 0}
@media(max-width:600px){.lsb-panel-settings .lsb-panel-body{flex-direction:column}.lsb-panel-settings .lsb-tabs:not([hidden]){flex:0 0 auto;display:flex;gap:4px;border-right:0;border-bottom:1px solid var(--line-soft,#eee);overflow-x:auto;padding:5px}.lsb-panel-settings .lsb-tab{flex:0 0 auto;width:auto;margin:0;white-space:nowrap}.lsb-panel-settings .lsb-view{padding:10px;min-height:0}.lsb-panel-head strong{min-width:0;overflow-wrap:anywhere}}
@media(prefers-reduced-motion:reduce){.lsb-mask,.lsb-panel,.lsb-view[data-lsb-view-enter],.lsb-toast,.lsb-launcher,.lsb-panel-close,.lsb-tab,.lsb-btn,.lsb-op,.lsb-field input,.lsb-field select,.lsb-field textarea{animation:none!important;transition:none!important}}
`

function trapOverscroll(root) {
  root.addEventListener('wheel', (e) => {
    const scroller = e.target?.closest?.('.lsb-view, .lsb-tabs')
    if (scroller && root.contains(scroller)) {
      const top = scroller.scrollTop, max = scroller.scrollHeight - scroller.clientHeight
      if ((e.deltaY < 0 && top > 0) || (e.deltaY > 0 && top < max - 0.5)) return
    }
    e.preventDefault()
  }, { passive: false })
}

export class UI {
  constructor({ title = 'LINUX.SB · 氢', version = '', onError } = {}) {
    this.title = title
    this.version = version
    this._onError = typeof onError === 'function' ? onError : null
    this._tabs = []
    this._tabsById = new Map()
    this._tabsVersion = 0
    this._shellAsideViews = []
    this._shellAsideController = null
    this._shellWindows = []
    this._shellWindowController = null
    this._shellScrollRootController = null
    this._panel = this._active = this._renderDisposer = this._renderOwner = this._toastHost = this._launcher = null
    this._renderTransition = 0
    this._closingPanel = this._styleDone = false
    this._postOpsCache = new WeakMap()
    this._postHostCache = new WeakMap()
  }

  injectStyle(css, id) {
    const key = id || uid('lsb-style')
    if (document.getElementById(key)) return
    const el = document.createElement('style')
    el.id = key; el.textContent = css
    document.head.appendChild(el)
  }

  ensureBase() {
    if (this._styleDone) return
    this.injectStyle(CSS, 'lsb-base-style')
    this._styleDone = true
  }

  toast(message, { type = 'info', title = '', timeout = 2600 } = {}) {
    this.ensureBase()
    if (!this._toastHost) {
      this._toastHost = document.createElement('div')
      this._toastHost.className = 'lsb-toast-host'
      document.body.appendChild(this._toastHost)
    }
    const el = document.createElement('div')
    el.className = `lsb-toast${type === 'error' ? ' is-err' : type === 'success' ? ' is-ok' : ''}`
    if (title) {
      const titleEl = document.createElement('div')
      titleEl.className = 'lsb-toast-title'; titleEl.textContent = title
      el.appendChild(titleEl)
    }
    const bodyEl = document.createElement('div')
    bodyEl.textContent = message
    el.appendChild(bodyEl)
    this._toastHost.appendChild(el)
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')))
    const close = () => { el.classList.remove('is-in'); setTimeout(() => el.remove(), 240) }
    if (timeout) setTimeout(close, timeout)
    el.addEventListener('click', close)
    return close
  }

  confirm(message, { title = '确认' } = {}) {
    return new Promise((resolve) => {
      this.ensureBase()
      const mask = document.createElement('div'); mask.className = 'lsb-mask'
      const box = document.createElement('div'); box.className = 'lsb-panel'; box.style.width = 'min(400px,92vw)'
      box.innerHTML = `<div class="lsb-panel-head"><strong>${esc(title)}</strong></div><div class="lsb-view">${esc(message)}</div><div class="lsb-actions"><button class="lsb-btn" data-no>取消</button><button class="lsb-btn is-primary" data-yes>确定</button></div>`
      const done = (v) => { mask.remove(); box.remove(); resolve(v) }
      box.querySelector('[data-yes]').onclick = () => done(true)
      box.querySelector('[data-no]').onclick = mask.onclick = () => done(false)
      document.body.append(mask, box)
    })
  }

  _insertSorted(list, item, labelKey) {
    let lo = 0, hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1, cur = list[mid]
      // Chinese UI labels use consistent pinyin collation regardless of the host locale.
      if ((cur.order - item.order || cur[labelKey].localeCompare(item[labelKey], 'zh-CN')) <= 0) lo = mid + 1
      else hi = mid
    }
    list.splice(lo, 0, item)
  }

  registerTab({ id, name, order = 100, render, owner = 'core' }) {
    const tid = id || uid('tab')
    let tab = this._tabsById.get(tid)
    if (tab) {
      const orderChanged = tab.order !== order || tab.name !== name
      Object.assign(tab, { name, order, render, owner })
      if (orderChanged) {
        const idx = this._tabs.indexOf(tab)
        if (idx !== -1) this._tabs.splice(idx, 1)
        this._insertSorted(this._tabs, tab, 'name')
        this._tabsVersion++
      }
    } else {
      tab = { id: tid, name, order, render, owner }
      this._insertSorted(this._tabs, tab, 'name')
      this._tabsById.set(tid, tab)
      this._tabsVersion++
    }
    if (this._panel) { if (this._activeTab === tab) this.showTab(tab); else this._renderTabs() }
    return () => {
      const idx = this._tabs.indexOf(tab)
      if (idx === -1) return
      const active = this._activeTab === tab
      this._tabs.splice(idx, 1)
      if (this._tabsById.get(tid) === tab) this._tabsById.delete(tid)
      this._tabsVersion++
      if (this._panel) { if (active) this.showTab(this._tabs[0]?.id); else this._renderTabs() }
    }
  }

  panelCatalog() { return this._tabs.map((tab) => ({ id: String(tab.id), label: String(tab.name || tab.id) })) }

  registerShellAsideView({ id, label, order = 100, visible, render, windowId = 'site' }) {
    if (!id || typeof render !== 'function') throw new Error('侧栏视图需要 id/render')
    const record = {
      id: String(id), label: String(label || id), order: Number.isFinite(Number(order)) ? Number(order) : 100,
      visible: typeof visible === 'function' ? visible : () => true, render, windowId: String(windowId || 'site'),
    }
    const oldIdx = this._shellAsideViews.findIndex((item) => item.id === record.id)
    if (oldIdx !== -1) this._shellAsideViews.splice(oldIdx, 1)
    this._insertSorted(this._shellAsideViews, record, 'label')
    return () => { this._shellAsideViews = this._shellAsideViews.filter((item) => item !== record) }
  }

  shellAsideViews(context = {}) {
    return this._shellAsideViews.filter((item) => { try { return item.visible(context) !== false } catch { return false } })
  }

  registerShellAsideController(fn) {
    if (typeof fn !== 'function') throw new Error('侧栏控制器需要函数')
    this._shellAsideController = fn
    return () => { if (this._shellAsideController === fn) this._shellAsideController = null }
  }

  shellAsideSelect(id) {
    const wanted = String(id || '')
    const next = wanted === 'site' || this._shellAsideViews.some((v) => v.id === wanted) ? wanted : 'site'
    if (typeof this._shellAsideController !== 'function') return next
    try {
      const selected = this._shellAsideController(next)
      return selected === 'site' || this._shellAsideViews.some((v) => v.id === selected) ? String(selected) : next
    } catch { return next }
  }

  registerShellWindow({ id, label, order = 100, visible, render, host, defaultRect, windowId } = {}) {
    const wid = String(id || '')
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(wid)) throw new Error('氢壳窗口需要有效 id')
    if (typeof render !== 'function' && !host) throw new Error('氢壳窗口需要 render 或 host')
    const record = {
      id: wid, label: String(label || wid), order: Number.isFinite(Number(order)) ? Number(order) : 100,
      visible: typeof visible === 'function' ? visible : () => true,
      render: typeof render === 'function' ? render : null, host: host || null,
      defaultRect: defaultRect && typeof defaultRect === 'object' ? { ...defaultRect } : null, windowId: String(windowId || wid),
    }
    const oldIdx = this._shellWindows.findIndex((item) => item.id === wid)
    if (oldIdx !== -1) this._shellWindows.splice(oldIdx, 1)
    if (oldIdx === -1 && this._shellWindows.length >= MAX_SHELL_WINDOWS) throw new Error('氢壳窗口数量超过上限')
    this._insertSorted(this._shellWindows, record, 'label')
    return () => { this._shellWindows = this._shellWindows.filter((item) => item !== record) }
  }

  shellWindows(context = {}) {
    return this._shellWindows
      .filter((item) => { try { return item.visible(context) !== false } catch { return false } })
      .map((item) => ({ ...item, defaultRect: item.defaultRect ? { ...item.defaultRect } : null }))
  }

  registerShellWindowController(fn) {
    if (typeof fn !== 'function') throw new Error('氢壳窗口控制器需要函数')
    this._shellWindowController = fn
    return () => { if (this._shellWindowController === fn) this._shellWindowController = null }
  }

  _shellWindowCall(action, value) {
    if (typeof this._shellWindowController !== 'function') return null
    try { return this._shellWindowController(action, value) } catch { return null }
  }

  shellWindowFocus(id) { const r = this._shellWindowCall('focus', String(id || '')); return r == null ? '' : String(r) }
  shellWindowArrange() { return this._shellWindowCall('arrange') }
  shellWindowReset(id) { return this._shellWindowCall('reset', id == null ? '' : String(id)) }
  shellWindowLayout() { return this._shellWindowCall('layout') }

  registerShellScrollRoot(fn) {
    if (typeof fn !== 'function') throw new Error('氢壳滚动根控制器需要函数')
    this._shellScrollRootController = fn
    return () => { if (this._shellScrollRootController === fn) this._shellScrollRootController = null }
  }

  registerShellScrollRootController(fn) { return this.registerShellScrollRoot(fn) }

  shellScrollRoot() {
    if (typeof this._shellScrollRootController !== 'function') return null
    try { return this._shellScrollRootController() || null } catch { return null }
  }

  mountLauncher() {
    this.ensureBase()
    if (this._launcher) return
    const btn = document.createElement('button')
    btn.className = 'lsb-launcher'; btn.type = 'button'; btn.title = this.title; btn.textContent = 'H'
    btn.onclick = () => this.openPanel()
    document.body.appendChild(btn)
    this._launcher = btn
  }

  menuCommand(title, fn) {
    const reg = (typeof GM_registerMenuCommand === 'function' && GM_registerMenuCommand) || (typeof globalThis.GM_registerMenuCommand === 'function' && globalThis.GM_registerMenuCommand)
    if (typeof reg !== 'function') return () => {}
    const id = reg(String(title), fn)
    return () => {
      const unreg = (typeof GM_unregisterMenuCommand === 'function' && GM_unregisterMenuCommand) || (typeof globalThis.GM_unregisterMenuCommand === 'function' && globalThis.GM_unregisterMenuCommand)
      if (typeof unreg === 'function' && id != null) try { unreg(id) } catch { /* ignore */ }
    }
  }

  _mountPanel(title = this.title) {
    this.ensureBase()
    const mask = document.createElement('div'); mask.className = 'lsb-mask'
    const panel = document.createElement('div'); panel.className = 'lsb-panel lsb-panel-settings'
    panel.innerHTML = `<div class="lsb-panel-head"><strong>${esc(title)}</strong><span class="lsb-ver">v${esc(this.version)}</span><button class="lsb-panel-close" title="关闭">×</button></div><div class="lsb-panel-body"><div class="lsb-tabs"></div><div class="lsb-view"></div></div>`
    const close = () => this.closePanel()
    panel.querySelector('.lsb-panel-close').onclick = mask.onclick = close
    const onKey = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    this._panel = {
      mask, panel, tabsHost: panel.querySelector('.lsb-tabs'), view: panel.querySelector('.lsb-view'),
      onKey, tabButtons: new Map(), tabsVersion: -1, activeBtn: null,
    }
    document.body.append(mask, panel)
    trapOverscroll(mask); trapOverscroll(panel)
  }

  openPanel(tabId) {
    if (this._closingPanel) return
    if (this._panel) { if (tabId) this.showTab(tabId); return }
    this._mountPanel()
    this.showTab(tabId || this._tabs[0]?.id)
  }

  openSettingsPanel({ id, name, render, owner = 'core' }) {
    if (this._closingPanel) return
    if (!id || typeof render !== 'function') throw new Error('插件设置面板需要 id/render')
    const transition = ++this._renderTransition
    this._closePanel(transition)
    if (transition !== this._renderTransition) return
    this._mountPanel(`${name || id} · 设置`)
    const panel = this._panel
    panel.tabsHost.hidden = true
    this._active = `__settings__:${id}`; this._activeTab = null
    const heading = document.createElement('h2')
    heading.textContent = `${name || id} 设置`; heading.style.margin = '0 0 12px'
    panel.view.appendChild(heading)
    try { this._keepRenderCleanup(render(panel.view), owner, transition, panel) }
    catch (e) {
      if (transition === this._renderTransition && panel === this._panel) panel.view.innerHTML = '<div class="lsb-empty">面板渲染失败。</div>'
      this._reportRenderError(e, owner, 'ui-settings-render')
    }
  }

  closePanel() {
    if (this._closingPanel) return
    this._closingPanel = true
    try { this._closePanel(++this._renderTransition) }
    finally { this._closingPanel = false }
  }

  _closePanel(transition) {
    const panel = this._panel
    this._disposeRender()
    if (!panel || transition !== this._renderTransition || panel !== this._panel) return
    document.removeEventListener('keydown', panel.onKey)
    panel.mask.remove(); panel.panel.remove()
    this._panel = this._activeTab = null
  }

  _disposeRender() {
    const cleanup = this._renderDisposer, owner = this._renderOwner
    this._renderDisposer = this._renderOwner = null
    this._runRenderCleanup(cleanup, owner)
  }

  _runRenderCleanup(cleanup, owner) {
    try { cleanup?.() } catch (error) { this._reportRenderError(error, owner, 'ui-render-dispose') }
  }

  _keepRenderCleanup(cleanup, owner, transition, panel) {
    if (typeof cleanup !== 'function') return
    if (transition !== this._renderTransition || panel !== this._panel) this._runRenderCleanup(cleanup, owner)
    else { this._renderDisposer = cleanup; this._renderOwner = owner }
  }

  _reportRenderError(error, owner, phase) {
    try { this._onError?.(error, { owner: owner || 'core', phase }) } catch { /* ignore */ }
  }

  _renderTabs() {
    const p = this._panel, host = p?.tabsHost
    if (!host) return
    if (p.tabsVersion !== this._tabsVersion) {
      p.tabsVersion = this._tabsVersion; p.tabButtons.clear(); p.activeBtn = null
      const frag = document.createDocumentFragment()
      for (const t of this._tabs) {
        const b = document.createElement('button'), active = t === this._activeTab
        b.className = active ? 'lsb-tab is-active' : 'lsb-tab'; b.type = 'button'; b.textContent = t.name
        b.onclick = () => this.showTab(t)
        if (active) p.activeBtn = b
        p.tabButtons.set(t, b); frag.appendChild(b)
      }
      host.replaceChildren(frag)
      return
    }
    const nextBtn = p.tabButtons.get(this._activeTab) || null
    if (p.activeBtn !== nextBtn) {
      p.activeBtn?.classList.remove('is-active')
      nextBtn?.classList.add('is-active')
      p.activeBtn = nextBtn
    }
  }

  showTab(idOrTab) {
    if (this._closingPanel) return
    const byObj = typeof idOrTab === 'object' && idOrTab && this._tabsById.get(idOrTab.id) === idOrTab
    const id = byObj ? idOrTab.id : idOrTab
    if (!this._panel) return this.openPanel(id)
    const transition = ++this._renderTransition, panel = this._panel
    const tab = byObj ? idOrTab : this._tabsById.get(id) || this._tabs[0]
    this._disposeRender()
    if (transition !== this._renderTransition || panel !== this._panel) return
    panel.view.replaceChildren()
    panel.view.dataset.lsbViewEnter = panel.view.dataset.lsbViewEnter === 'a' ? 'b' : 'a'
    this._active = tab?.id || null; this._activeTab = tab || null
    this._renderTabs()
    if (!tab) { panel.view.innerHTML = '<div class="lsb-empty">还没有插件注册设置页。</div>'; return }
    const { render, owner } = tab
    try { this._keepRenderCleanup(render(panel.view), owner, transition, panel) }
    catch (e) {
      if (transition === this._renderTransition && panel === this._panel) panel.view.innerHTML = '<div class="lsb-empty">面板渲染失败。</div>'
      this._reportRenderError(e, owner, 'ui-tab-render')
    }
  }

  buildForm(container, schema, values, onSave) {
    const form = document.createElement('div'), inputs = {}
    for (const key in schema || {}) {
      if (!Object.prototype.hasOwnProperty.call(schema, key)) continue
      const rawSpec = schema[key], spec = typeof rawSpec === 'object' && rawSpec ? rawSpec : { default: rawSpec }
      const cur = values?.[key] ?? spec.default, label = document.createElement('label')
      label.className = 'lsb-field'
      const labelText = spec.label || key
      let input
      if (spec.type === 'switch' || typeof cur === 'boolean') {
        input = document.createElement('input'); input.type = 'checkbox'; input.checked = !!cur
        label.style.cssText = 'display:flex;align-items:center;gap:8px'
        const t = document.createElement('span'); t.textContent = labelText; t.style.margin = '0'
        label.append(input, t)
      } else {
        const span = document.createElement('span'); span.textContent = labelText; label.appendChild(span)
        if (spec.type === 'select') {
          input = document.createElement('select')
          const curStr = String(cur)
          for (const opt of spec.options || []) {
            const o = document.createElement('option'), isObj = typeof opt === 'object' && opt !== null
            const val = isObj ? opt.value : opt
            o.value = val; o.textContent = isObj ? opt.label : opt
            if (String(val) === curStr) o.selected = true
            input.appendChild(o)
          }
        } else if (spec.type === 'textarea') {
          input = document.createElement('textarea'); input.rows = spec.rows || 4; input.value = cur ?? ''
        } else {
          input = document.createElement('input')
          input.type = spec.type === 'number' ? 'number' : spec.type === 'password' ? 'password' : 'text'
          input.value = cur ?? ''
        }
        label.appendChild(input)
      }
      if (spec.desc) {
        const d = document.createElement('div'); d.className = 'lsb-row-desc'; d.textContent = spec.desc
        label.appendChild(d)
      }
      inputs[key] = { input, spec }
      form.appendChild(label)
    }
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:8px;justify-content:flex-end'
    const save = document.createElement('button'); save.className = 'lsb-btn is-primary'; save.textContent = '保存'
    save.onclick = () => {
      const out = {}
      for (const k in inputs) {
        if (!Object.prototype.hasOwnProperty.call(inputs, k)) continue
        const { input, spec } = inputs[k]
        out[k] = input.type === 'checkbox' ? input.checked : spec.type === 'number' ? Number(input.value) : input.value
      }
      onSave(out); this.toast('已保存', { type: 'success' })
    }
    bar.appendChild(save); container.append(form, bar)
    return inputs
  }

  addPostAction(postEl, { label, title, onClick, icon = '' }) {
    let ops = this._postOpsCache.get(postEl)
    if (!ops || ops.parentNode === null || !postEl.contains(ops)) {
      ops = postEl.getElementsByClassName ? postEl.getElementsByClassName('post-ops')[0] : postEl.querySelector('.post-ops')
      if (!ops) return null
      this._postOpsCache.set(postEl, ops)
    }
    let host = this._postHostCache.get(ops)
    if (!host || host.parentNode !== ops) {
      const last = ops.lastElementChild
      host = last && last.classList.contains('lsb-ops') ? last : (ops.getElementsByClassName ? ops.getElementsByClassName('lsb-ops')[0] : ops.querySelector('.lsb-ops'))
      if (!host) { host = document.createElement('span'); host.className = 'lsb-ops'; ops.appendChild(host) }
      this._postHostCache.set(ops, host)
    }
    const btn = document.createElement('button')
    btn.type = 'button'; btn.className = 'lsb-op'; btn.title = title || label
    if (icon) btn.innerHTML = `${icon}${esc(label)}`
    else btn.textContent = label
    btn.onclick = (e) => { e.preventDefault(); onClick(e) }
    host.appendChild(btn)
    return btn
  }

  addTopLink({ label, href = '#', onClick, title }) {
    const topMenus = document.getElementsByClassName('themes-top-menu')
    const nav = (topMenus.length ? topMenus[0].getElementsByClassName('forum-nav')[0] : null)
      || document.getElementsByClassName('forum-nav')[0] || null
    if (!nav) return null
    const a = document.createElement('a')
    a.className = 'forum-link forum-enhancements-custom-top-link lsb-top-link'
    a.href = href; a.textContent = label
    if (title) a.title = title
    if (onClick) a.onclick = (e) => { e.preventDefault(); onClick(e) }
    nav.appendChild(a)
    return a
  }
}
