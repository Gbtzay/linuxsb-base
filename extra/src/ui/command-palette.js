// Extra command palette: no DOM, listeners, or CSS until explicitly opened.
let sequence = 0
const STYLE = `
.lsb-extra-command-dialog{position:fixed;inset:0;margin:auto;width:min(560px,calc(100vw - 24px));max-height:min(80vh,680px);max-height:min(80dvh,680px);padding:0;border:1px solid var(--line,#bbb);border-radius:16px;background:var(--panel,#fff);color:var(--text,#222);box-shadow:0 12px 48px var(--shadow-medium,rgba(0,0,0,.24));z-index:100010;overflow:hidden;box-sizing:border-box}
.lsb-extra-command-dialog:not([open]){display:none!important}
.lsb-extra-command-dialog::backdrop{background:var(--backdrop,rgba(0,0,0,.45));touch-action:none}
.lsb-extra-command-overlay{position:fixed;inset:0;background:var(--backdrop,rgba(0,0,0,.45));z-index:100009;touch-action:none;overscroll-behavior:contain}
.lsb-extra-command-inner{display:flex;flex-direction:column;max-height:min(80vh,680px);max-height:min(80dvh,680px);min-height:0}
.lsb-extra-command-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px}
.lsb-extra-command-header h2{font-size:18px;margin:0;color:inherit}
.lsb-extra-command-close{flex:none;min-height:44px;padding:6px 12px;border:1px solid var(--line,#bbb);border-radius:8px;background:var(--panel,#fff);color:inherit;font:inherit}
.lsb-extra-command-search{display:block;margin:0 16px 8px;padding:10px 12px;border:1px solid var(--line,#bbb);border-radius:8px;min-height:44px;width:calc(100% - 32px);box-sizing:border-box;background:var(--panel,#fff);color:inherit;font:inherit;font-size:16px}
.lsb-extra-command-results{overflow:auto;overscroll-behavior:contain;min-height:0;padding:0 8px 8px}
.lsb-extra-command-option{display:block;width:100%;box-sizing:border-box;text-align:start;padding:10px 12px;min-height:44px;border:1px solid transparent;border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer;overflow-wrap:anywhere}
.lsb-extra-command-option[aria-selected=true]{border-color:var(--brand,#38867c);background:var(--brand-soft,#e6f3ee)}
.lsb-extra-command-option[aria-selected=true] .lsb-extra-command-sub{opacity:.9}
.lsb-extra-command-title{display:block;font-weight:600}
.lsb-extra-command-sub{display:block;font-size:12px;opacity:.75;margin-top:3px}
.lsb-extra-command-status{padding:6px 16px 10px;margin:0;font-size:12px;opacity:.8}
.lsb-extra-command-dialog :focus-visible{outline:2px solid var(--brand,#38867c);outline-offset:-2px}
@media(max-width:600px){.lsb-extra-command-dialog{inset:auto 0 0;margin:0 auto;width:100%;max-width:none;max-height:88vh;max-height:88dvh;border-radius:16px 16px 0 0}.lsb-extra-command-inner{max-height:88vh;max-height:88dvh;padding-bottom:env(safe-area-inset-bottom,0px)}}
@media(prefers-reduced-motion:reduce){.lsb-extra-command-dialog *{animation:none!important;transition:none!important}}
`

const normalize = (value) => String(value ?? '').toLowerCase().trim()
const labelOf = (value) => String(value ?? '').trim()
function node(doc, tag, className, text) {
  const el = doc.createElement(tag)
  if (className) el.className = className
  if (text !== undefined) el.textContent = text
  return el
}

export function createCommandPalette({ doc, win = doc?.defaultView, getCommands, onClose, onError } = {}) {
  let dialog = null, overlay = null, style = null, input = null, list = null, closeButton = null, status = null
  let previousFocus = null, lockedOverflow = [], commands = [], filtered = [], selected = -1, disposed = false
  const uid = 'lsb-extra-command-' + (++sequence)
  const isOpen = () => !!dialog
  function restoreFocus(target) {
    if (target?.isConnected && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }) } catch { target.focus() }
    }
  }
  function report(error) {
    if (typeof onError === 'function') { try { onError(error) } catch { /* no effect */ } }
    else win?.console?.warn?.('[LSB Extra] command failed', error)
  }
  function close() {
    if (!dialog) return false
    const old = dialog, prior = previousFocus
    dialog = null; previousFocus = null
    try { if (old.open && typeof old.close === 'function') old.close() } catch { /* fallback */ }
    old.remove(); overlay?.remove(); style?.remove()
    for (const { target, value, priority } of lockedOverflow) {
      if (target.style.getPropertyValue('overflow') === 'hidden' && target.style.getPropertyPriority('overflow') === 'important') {
        if (value) target.style.setProperty('overflow', value, priority)
        else target.style.removeProperty('overflow')
      }
    }
    lockedOverflow = []
    overlay = style = input = list = status = closeButton = null
    commands = []; filtered = []; selected = -1
    restoreFocus(prior)
    try { onClose?.() } catch (error) { report(error) }
    return true
  }
  function execute(index) {
    const command = filtered[index]
    if (!command) return
    close()
    try { Promise.resolve(command.run()).catch(report) } catch (error) { report(error) }
  }
  function choose(index, scroll = false) {
    selected = filtered.length ? Math.max(0, Math.min(filtered.length - 1, index)) : -1
    const rows = [...list.children]
    for (let i = 0; i < rows.length; i++) rows[i].setAttribute('aria-selected', String(i === selected))
    if (selected < 0) input.removeAttribute('aria-activedescendant')
    else {
      input.setAttribute('aria-activedescendant', rows[selected].id)
      if (scroll) rows[selected].scrollIntoView?.({ block: 'nearest' })
    }
  }
  function paint() {
    const terms = normalize(input.value).split(/\s+/).filter(Boolean)
    filtered = terms.length ? commands.filter((c) => terms.every((term) => c.search.includes(term))) : commands
    list.replaceChildren()
    for (const [index, c] of filtered.entries()) {
      const option = node(doc, 'div', 'lsb-extra-command-option')
      option.id = uid + '-option-' + index; option.setAttribute('role', 'option')
      option.dataset.commandIndex = String(index); option.dataset.commandId = c.id
      option.append(node(doc, 'span', 'lsb-extra-command-title', c.title))
      const sub = [c.group, c.description].filter(Boolean).join(' · ')
      if (sub) option.append(node(doc, 'span', 'lsb-extra-command-sub', sub))
      list.append(option)
    }
    status.textContent = filtered.length ? filtered.length + ' 项操作' : '没有匹配的操作'
    choose(0)
  }
  function keydown(e) {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return }
    if (e.key === 'Tab') {
      e.preventDefault(); e.stopPropagation()
      const target = doc.activeElement === closeButton ? input : closeButton
      target.focus(); return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation()
      if (filtered.length) choose((selected + (e.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length, true)
      input.focus(); return
    }
    if (e.key === 'Enter' && doc.activeElement === input) {
      e.preventDefault(); e.stopPropagation(); execute(selected)
    }
  }
  function open(options = {}) {
    if (disposed || !doc?.body) return false
    if (dialog) { input.focus(); return true }
    try {
      const seen = new Set()
      commands = (getCommands?.() || []).flatMap((command) => {
        if (!command || typeof command.run !== 'function') return []
        const id = labelOf(command.id), title = labelOf(command.title)
        if (!id || !title || seen.has(id)) return []
        seen.add(id)
        const group = labelOf(command.group), description = labelOf(command.description)
        const keywords = Array.isArray(command.keywords) ? command.keywords.join(' ') : command.keywords
        return [{ id, title, group, description, search: normalize([id, title, group, description, keywords].join(' ')), run: command.run }]
      })
    } catch (error) { report(error); commands = [] }
    previousFocus = options?.trigger || doc.activeElement
    style = node(doc, 'style'); style.dataset.extraCommandStyle = ''; style.textContent = STYLE
    ;(doc.head || doc.body).append(style)
    dialog = node(doc, 'dialog', 'lsb-extra-root lsb-extra-command-dialog')
    dialog.dataset.extraCommandPalette = ''; dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-labelledby', uid + '-heading')
    const inner = node(doc, 'div', 'lsb-extra-command-inner')
    const header = node(doc, 'div', 'lsb-extra-command-header')
    const heading = node(doc, 'h2', '', '命令面板'); heading.id = uid + '-heading'
    closeButton = node(doc, 'button', 'lsb-extra-command-close', '关闭'); closeButton.type = 'button'
    header.append(heading, closeButton); inner.append(header)
    input = node(doc, 'input', 'lsb-extra-command-search')
    input.type = 'search'; input.placeholder = '搜索操作'; input.autocomplete = 'off'
    input.setAttribute('aria-label', '搜索操作'); input.setAttribute('role', 'combobox')
    input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'true')
    input.setAttribute('aria-controls', uid + '-list'); inner.append(input)
    list = node(doc, 'div', 'lsb-extra-command-results'); list.id = uid + '-list'
    list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', '可用操作'); inner.append(list)
    status = node(doc, 'p', 'lsb-extra-command-status'); status.setAttribute('role', 'status'); inner.append(status)
    dialog.append(inner); doc.body.append(dialog)
    closeButton.addEventListener('click', close)
    input.addEventListener('input', paint)
    list.addEventListener('click', (event) => {
      const row = event.target.closest?.('[data-command-index]')
      if (row) execute(Number(row.dataset.commandIndex))
    })
    dialog.addEventListener('keydown', keydown)
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); event.stopPropagation(); close() })
    const mounted = dialog
    dialog.addEventListener('close', () => { if (dialog === mounted) close() })
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close() })
    try {
      if (typeof dialog.showModal !== 'function') throw new Error('dialog unsupported')
      dialog.showModal()
    } catch {
      overlay = node(doc, 'div', 'lsb-extra-command-overlay')
      overlay.addEventListener('click', close); doc.body.insertBefore(overlay, dialog)
      for (const target of [doc.documentElement, doc.body]) {
        lockedOverflow.push({ target, value: target.style.getPropertyValue('overflow'), priority: target.style.getPropertyPriority('overflow') })
        target.style.setProperty('overflow', 'hidden', 'important')
      }
      dialog.setAttribute('open', '')
    }
    paint(); input.focus()
    return true
  }
  function dispose() { if (!disposed) { disposed = true; close() } }
  return { open, close, dispose, isOpen }
}
