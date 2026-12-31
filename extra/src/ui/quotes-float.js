/**
 * Draggable Glassmorphic Floating Quotes Widget for linuxsb-extra.
 *
 * Features:
 * - Compositor-only `translate3d` dragging (zero `left`/`top` layout thrash during pointermove)
 * - rAF-throttled drag & resize updates with immediate pointerup commit
 * - Collapsible mini-ticker header strip (keeps live anchor/index readout when collapsed)
 * - Persisted viewport-clamped coordinates (`floatRect`, `floatOpen`, `floatCollapsed`)
 * - Wheel scroll-chain containment & Escape handling (respects open `.lsb-panel`)
 * - Instant live updates via embedded virtualized `QuotesBoard`
 */

import { WORKBENCH_CONSTANTS, clampRect, finiteNumber } from '../contracts.js'
import { fmtPrice } from './chart-canvas.js'
import { createQuotesBoard } from './quotes-board.js'

const FLOAT_MIN = Object.freeze({ width: 340, height: 320, floorWidth: 260, floorHeight: 220 })

function defaultFloatRect(win) {
  const vw = Math.max(320, finiteNumber(win?.innerWidth, 1280))
  const vh = Math.max(240, finiteNumber(win?.innerHeight, 800))
  const w = Math.min(WORKBENCH_CONSTANTS.DEFAULT_FLOAT_RECT.width, Math.max(280, vw - 24))
  const h = Math.min(WORKBENCH_CONSTANTS.DEFAULT_FLOAT_RECT.height, Math.max(260, vh - 120))
  return {
    left: Math.max(8, vw - w - (WORKBENCH_CONSTANTS.DEFAULT_FLOAT_RECT.right ?? 16)),
    top: Math.max(12, vh - h - (WORKBENCH_CONSTANTS.DEFAULT_FLOAT_RECT.bottom ?? 90)),
    width: w,
    height: h,
  }
}

export function createQuotesFloat(options = {}) {
  const doc = options.doc || globalThis.document
  const win = options.win || doc?.defaultView || globalThis.window
  const scheduler = options.scheduler || null
  const storage = options.storage || null
  const onOpenChange = typeof options.onOpenChange === 'function' ? options.onOpenChange : null
  const onSelectTitle = typeof options.onSelectTitle === 'function' ? options.onSelectTitle : null

  let provider = options.provider || options.quotesEngine || null
  let rootEl = null
  let bodyEl = null
  let tickerEl = null
  let collapseBtn = null
  let board = null
  let isOpen = false
  let collapsed = false
  let disposed = false
  let rect = null
  let drag = null
  let pendingMove = null
  let rafHandle = null

  function viewport() {
    return {
      width: Math.max(1, finiteNumber(win?.innerWidth, 1280)),
      height: Math.max(1, finiteNumber(win?.innerHeight, 800)),
    }
  }

  function loadPersistedState() {
    const saved = storage?.get?.('quotes-float:v1', null)
    const legacyRect = options.legacyRect || null
    const base = saved?.rect || legacyRect || defaultFloatRect(win)
    rect = clampRect(base, viewport(), defaultFloatRect(win), FLOAT_MIN)
    collapsed = saved?.collapsed === true || options.legacyCollapsed === true
  }

  function persistState({ open = isOpen } = {}) {
    try {
      storage?.set?.('quotes-float:v1', {
        open: !!open,
        collapsed: !!collapsed,
        rect: rect ? { ...rect } : null,
      })
    } catch { /* ignore */ }
  }

  function applyTransformRect(r = rect) {
    if (!rootEl || !r) return
    const x = Math.round(r.left)
    const y = Math.round(r.top)
    rootEl.style.setProperty('--lsb-tx', `${x}px`)
    rootEl.style.setProperty('--lsb-ty', `${y}px`)
    rootEl.style.transform = `translate3d(${x}px,${y}px,0)`
    rootEl.style.width = `${Math.round(r.width)}px`
    if (!collapsed) {
      rootEl.style.height = `${Math.round(r.height)}px`
    }
  }

  function applyCollapsed(next, persist = true) {
    collapsed = !!next
    if (rootEl) {
      rootEl.classList.toggle('is-collapsed', collapsed)
      rootEl.style.minHeight = collapsed ? '0px' : `${FLOAT_MIN.height}px`
      if (!collapsed && rect) rootEl.style.height = `${Math.round(rect.height)}px`
    }
    if (collapseBtn) collapseBtn.textContent = collapsed ? '展开' : '收起'
    if (persist) persistState()
    if (!collapsed) board?.update(provider,{sync:true})
  }

  function updateMiniTicker(stateObj = null) {
    if (!tickerEl) return
    let anchors = []
    let count = 0
    const status = provider?.status?.()
    const remote = status?.source === 'server'
    if (provider && typeof provider.getLatestAnchors === 'function') {
      anchors = provider.getLatestAnchors() || []
      count = provider.status?.()?.titleCount || 0
    } else {
      const src = stateObj || (typeof provider?.getBoardState === 'function' ? provider.getBoardState({ rangeDays: 7 }) : null)
      anchors = src?.anchors || []
      count = src?.rows?.length || 0
    }
    if (!anchors.length && !count) {
      tickerEl.textContent = remote ? '等待服务器行情…' : '等待行情…'
      return
    }
    const parts = remote ? [`服务器挂单${status.stale ? ' · 陈旧' : ''}`] : []
    const hi = anchors.find((a) => a.role === 'hi')
    const lo = anchors.find((a) => a.role === 'lo')
    if (hi) parts.push(`高 ${hi.name} ${fmtPrice(hi.price)}`)
    if (lo && lo.name !== hi?.name) parts.push(`低 ${lo.name} ${fmtPrice(lo.price)}`)
    if (count) parts.push(`${count} 称号`)
    tickerEl.textContent = parts.join(' · ')
  }

  function commitDragAt(clientX, clientY) {
    if (!drag || !rootEl) return
    const dx = clientX - drag.startX
    const dy = clientY - drag.startY
    const vp = viewport()
    if (drag.kind === 'move') {
      const next = {
        ...drag.base,
        left: Math.min(Math.max(0, drag.base.left + dx), Math.max(0, vp.width - Math.min(drag.base.width, vp.width))),
        top: Math.min(Math.max(0, drag.base.top + dy), Math.max(0, vp.height - 40)),
      }
      rect = next
      applyTransformRect(next)
    } else {
      const next = clampRect(
        {
          left: drag.base.left,
          top: drag.base.top,
          width: drag.base.width + dx,
          height: drag.base.height + dy,
        },
        vp,
        defaultFloatRect(win),
        FLOAT_MIN,
      )
      rect = next
      applyTransformRect(next)
    }
  }

  function flushPendingMove() {
    rafHandle = null
    if (!pendingMove || !drag) return
    const { x, y } = pendingMove
    pendingMove = null
    commitDragAt(x, y)
  }

  const onPointerMove = (e) => {
    if (!drag || !rootEl) return
    pendingMove = { x: finiteNumber(e.clientX, drag.startX), y: finiteNumber(e.clientY, drag.startY) }
    if (scheduler) {
      scheduler.scheduleFrame('quotes-float:drag', flushPendingMove)
    } else if (typeof win?.requestAnimationFrame === 'function') {
      if (rafHandle === null) rafHandle = win.requestAnimationFrame(flushPendingMove)
    } else {
      flushPendingMove()
    }
  }

  const onPointerUp = (e) => {
    if (!drag || !rootEl) return
    if (pendingMove) {
      commitDragAt(pendingMove.x, pendingMove.y)
      pendingMove = null
    } else if (e && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      commitDragAt(e.clientX, e.clientY)
    }
    rootEl.removeAttribute('data-dragging')
    rect = clampRect(rect, viewport(), defaultFloatRect(win), FLOAT_MIN)
    applyTransformRect(rect)
    persistState()
    drag = null
  }

  const onWinResize = () => {
    if (!rootEl || !isOpen) return
    const run = () => {
      if (!rootEl || !isOpen) return
      rect = clampRect(rect, viewport(), defaultFloatRect(win), FLOAT_MIN)
      applyTransformRect(rect)
    }
    if (scheduler) scheduler.scheduleFrame('quotes-float:resize', run)
    else run()
  }

  const onKeyDown = (e) => {
    if (!isOpen || e.key !== 'Escape') return
    if (doc.querySelector('.lsb-panel')) return
    close()
  }

  const onWheel = (e) => {
    const dy = e.deltaY || 0
    const scroller = e.target?.closest?.('.lsb-title-quotes-float-body, .lsb-extra-vlist-viewport')
    if (scroller && rootEl?.contains(scroller)) {
      const top = scroller.scrollTop || 0
      const max = (scroller.scrollHeight || 0) - (scroller.clientHeight || 0)
      if ((dy < 0 && top > 0) || (dy > 0 && top < max - 0.5)) return
    }
    e.preventDefault()
  }

  function mountDom() {
    if (rootEl && rootEl.isConnected) return rootEl
    rootEl = doc.createElement('section')
    rootEl.className = 'lsb-title-quotes-float'
    rootEl.setAttribute('data-quotes-float', '')
    rootEl.setAttribute('role', 'dialog')
    rootEl.setAttribute('aria-label', '称号行情浮窗')
    rootEl.innerHTML =
      `<div class="lsb-title-quotes-float-head">` +
        `<strong>称号行情</strong>` +
        `<div class="lsb-title-quotes-float-ticker" data-float-ticker></div>` +
        `<button type="button" class="lsb-extra-btn is-sm" data-float-collapse>收起</button>` +
        `<button type="button" class="lsb-extra-btn is-sm is-ghost" data-float-close title="关闭" aria-label="关闭">×</button>` +
      `</div>` +
      `<div class="lsb-title-quotes-float-body"></div>` +
      `<div class="lsb-title-quotes-float-resize" aria-hidden="true"></div>`

    bodyEl = rootEl.querySelector('.lsb-title-quotes-float-body')
    tickerEl = rootEl.querySelector('[data-float-ticker]')
    collapseBtn = rootEl.querySelector('[data-float-collapse]')

    const head = rootEl.querySelector('.lsb-title-quotes-float-head')
    const resizeHandle = rootEl.querySelector('.lsb-title-quotes-float-resize')

    head.addEventListener('pointerdown', (e) => {
      if (e.target?.closest?.('button')) return
      drag = { kind: 'move', startX: e.clientX, startY: e.clientY, base: { ...rect } }
      rootEl.setAttribute('data-dragging', 'true')
      e.preventDefault?.()
    })
    resizeHandle.addEventListener('pointerdown', (e) => {
      drag = { kind: 'resize', startX: e.clientX, startY: e.clientY, base: { ...rect } }
      rootEl.setAttribute('data-dragging', 'true')
      e.preventDefault?.()
      e.stopPropagation?.()
    })
    collapseBtn.addEventListener('click', () => applyCollapsed(!collapsed, true))
    rootEl.querySelector('[data-float-close]').addEventListener('click', () => close())
    rootEl.addEventListener('wheel', onWheel, { passive: false })

    doc.body.appendChild(rootEl)

    board = createQuotesBoard(bodyEl, {
      doc,
      win,
      scheduler,
      storage,
      provider,
      compact: true,
      showHeader: false,
      isHistoryVisible: () => !collapsed,
      onSelectTitle,
    })

    return rootEl
  }

  function open({ expand = true } = {}) {
    if (disposed || !doc?.body) return null
    if (!rect) loadPersistedState()
    if (expand) collapsed = false
    mountDom()
    rect = clampRect(rect, viewport(), defaultFloatRect(win), FLOAT_MIN)
    applyTransformRect(rect)
    applyCollapsed(collapsed, false)
    if (!isOpen) {
      isOpen = true
      doc.addEventListener('pointermove', onPointerMove)
      doc.addEventListener('pointerup', onPointerUp)
      win?.addEventListener?.('resize', onWinResize)
      doc.addEventListener('keydown', onKeyDown)
      persistState({ open: true })
      try { provider?.setFloatWatching?.(true) } catch { /* ignore */ }
      onOpenChange?.(true)
    } else {
      persistState({ open: true })
    }
    update(provider, { sync: true })
    return rootEl
  }

  function close() {
    if (!isOpen && !rootEl) return
    isOpen = false
    drag = null
    pendingMove = null
    if (rafHandle !== null) {
      win?.cancelAnimationFrame?.(rafHandle)
      rafHandle = null
    }
    scheduler?.cancelFrame?.('quotes-float:drag')
    scheduler?.cancelFrame?.('quotes-float:resize')
    doc?.removeEventListener?.('pointermove', onPointerMove)
    doc?.removeEventListener?.('pointerup', onPointerUp)
    win?.removeEventListener?.('resize', onWinResize)
    doc?.removeEventListener?.('keydown', onKeyDown)
    board?.dispose()
    board = null
    rootEl?.remove()
    rootEl = bodyEl = tickerEl = collapseBtn = null
    persistState({ open: false })
    try { provider?.setFloatWatching?.(false) } catch { /* ignore */ }
    onOpenChange?.(false)
  }

  function toggle() {
    if (isOpen) close()
    else open({ expand: true })
    return isOpen
  }

  function update(nextProvider = null, opts = {}) {
    if (nextProvider) provider = nextProvider
    if (!isOpen || !board) return
    board.update(provider, opts)
    const state = typeof provider?.getBoardState === 'function' ? provider.getBoardState({ rangeDays: 7 }) : null
    updateMiniTicker(state)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    close()
  }

  return {
    open,
    close,
    toggle,
    update,
    setCollapsed: (v) => applyCollapsed(v, true),
    getState: () => ({
      open: isOpen,
      collapsed,
      rect: rect ? { ...rect } : null,
      board: board?.getState() || null,
    }),
    get element() { return rootEl },
    get board() { return board },
    dispose,
  }
}
