// Owns canvas text selection, native context actions, and dismissal lifecycle.
export function createSkinSelectionController({ window, document, ui, getPill, getSurfaceHost, getActiveSheet, restoreFocus, getViewport, nextZIndex }) {
  const { Element, HTMLElement, SVGElement, navigator } = window
  let bound = false, handler = null, selectionPost = null, selectionText = '', dismissTimer = 0
  const ACTIONS = {
    reply: ['.reply-box', '.post-reply', '[data-reply-action]', '.reply-panel textarea[name="body"]', '.reply-panel textarea', 'textarea[name="body"]', '.btn-post[href="#reply"]'],
    quote: ['.quote-reply', '[data-quote-action]', 'a[href="#reply"]'],
    favorite: ['.favorite-action', '[data-favorite-action]', '.topic-favorites-action .fav-btn', '.topic-favorites-action button'],
  }
  function close(restore = false) {
    const pill = getPill()
    if (pill) {
      pill.hidden = true
      pill.setAttribute('aria-hidden', 'true')
      pill.setAttribute('data-canvas-surface-state', 'closed')
    }
    selectionPost = null; selectionText = ''
    if (dismissTimer) { window.clearTimeout(dismissTimer); dismissTimer = 0 }
    if (restore) restoreFocus()
  }
  function act(action) {
    const post = selectionPost, text = selectionText
    if (!(post instanceof Element)) return
    if (ACTIONS[action]) {
      for (const sel of ACTIONS[action]) {
        const target = post.querySelector(sel) || document.querySelector(sel)
        if (target instanceof HTMLElement || target instanceof SVGElement) { target.click?.(); target.focus?.(); return }
      }
      return
    }
    if (action === 'copy' && text) {
      try {
        if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text)
        else {
          const area = document.createElement('textarea')
          area.value = text; area.setAttribute('aria-hidden', 'true'); area.style.cssText = 'position:fixed;left:-9999px;top:0'
          document.body.append(area); area.select(); document.execCommand?.('copy'); area.remove()
        }
        ui.toast?.('已复制选中文本', { type: 'success' })
      } catch { ui.toast?.('复制失败，请手动选择文本', { type: 'error' }) }
    }
  }
  function showPill(post, range) {
    const pill = getPill()
    if (!(pill instanceof Element) || !(post instanceof Element)) return
    const text = String(window.getSelection?.()?.toString?.() || '').trim()
    if (!text) return close()
    const rect = range?.getBoundingClientRect?.() || post.getBoundingClientRect?.()
    selectionPost = post; selectionText = text.slice(0, 2000)
    pill.hidden = false
    pill.setAttribute('aria-hidden', 'false')
    pill.style.zIndex = String(8020 + nextZIndex())
    const vp = getViewport(), box = pill.getBoundingClientRect?.()
    const w = Math.min(260, Math.max(180, box?.width || 220)), h = Math.max(36, box?.height || 42)
    pill.style.left = `${Math.round(Math.min(Math.max(8, Number(rect?.left || 0)), Math.max(8, vp.width - w - 8)))}px`
    pill.style.top = `${Math.round(Math.min(Math.max(8, Number(rect?.bottom || 0) + 8), Math.max(8, vp.height - h - 8)))}px`
    pill.style.right = pill.style.bottom = 'auto'
    if (dismissTimer) window.clearTimeout(dismissTimer)
    dismissTimer = window.setTimeout(() => { dismissTimer = 0; if (!pill.matches(':focus-within')) close() }, 8000)
  }
  function sync() {
    if (!getSurfaceHost() || getActiveSheet() === 'context-pill') return
    const sel = window.getSelection?.()
    const text = String(sel?.toString?.() || '').trim()
    const node = sel?.anchorNode
    const post = (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.post-entry, .post-item')
    if (!text || !(post instanceof Element) || !document.documentElement.contains(post)) {
      if (!getPill()?.matches(':focus-within')) close()
      return
    }
    showPill(post, sel.getRangeAt?.(0))
  }
  function bind() {
    if (bound) return
    bound = true
    handler = () => (window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0)))(sync)
    document.addEventListener('selectionchange', handler, { passive: true })
    document.addEventListener('pointerup', handler, { passive: true })
  }
  function unbind() {
    if (!bound) return
    bound = false
    if (handler) { document.removeEventListener('selectionchange', handler); document.removeEventListener('pointerup', handler) }
    handler = null; close()
  }
  return { close, act, bind, unbind }
}
