/** Fixed, conservative keyboard shortcuts shared by both skin entry points. */
export const DEFAULT_COMMAND_SHORTCUT = 'ctrl+alt+shift+k'
export const COMMAND_SHORTCUT_OPTIONS = Object.freeze([
  Object.freeze({ value: DEFAULT_COMMAND_SHORTCUT, label: 'Ctrl + Alt + Shift + K（默认）' }),
  Object.freeze({ value: 'ctrl+alt+shift+p', label: 'Ctrl + Alt + Shift + P' }),
  Object.freeze({ value: 'alt+shift+k', label: 'Alt + Shift + K（可能与系统输入法冲突）' }),
  Object.freeze({ value: 'off', label: '关闭快捷键' }),
])
const chords = new Map([
  [DEFAULT_COMMAND_SHORTCUT, { ctrl: true, key: 'k' }],
  ['ctrl+alt+shift+p', { ctrl: true, key: 'p' }],
  ['alt+shift+k', { ctrl: false, key: 'k' }],
])
const interactive = 'input, textarea, select, button, [role="button"], [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"], [role="listbox"], [contenteditable]:not([contenteditable="false"]), iframe'
const dialogs = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], .lsb-mask, .modal-backdrop, #notify-modal'
export const normalizeCommandShortcut = value => chords.has(value) ? value : 'off'

export function matchesCommandShortcut(event, value) {
  const chord = chords.get(normalizeCommandShortcut(value))
  if (!chord || event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || event.getModifierState?.('AltGraph')) return false
  if (!!event.ctrlKey !== chord.ctrl || !event.altKey || !event.shiftKey || event.metaKey) return false
  if (event.code && event.code !== 'Unidentified') return event.code === 'Key' + chord.key.toUpperCase()
  return String(event.key || '').toLowerCase() === chord.key
}

function isInteractive(element) {
  return !!(element?.isContentEditable || element?.closest?.(interactive))
}

function visibleDialog(element, win) {
  for (let node = element; node; node = node.parentElement) {
    if (node.hidden || node.getAttribute?.('aria-hidden') === 'true' || node.inert) return false
    const style = win.getComputedStyle?.(node)
    if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse') return false
  }
  return true
}

export function createCommandShortcut({ doc, win, getShortcut, onOpen, isOpen = () => false }) {
  let started = false, composing = false
  const compositionStart = () => { composing = true }
  const compositionEnd = () => { composing = false }
  function keydown(event) {
    if (!event.altKey || !event.shiftKey || composing || isOpen() || !matchesCommandShortcut(event, getShortcut?.())) return
    if (doc.designMode?.toLowerCase() === 'on' || isInteractive(doc.activeElement) || (event.composedPath?.() || [event.target]).some(isInteractive)) return
    if ([...doc.querySelectorAll(dialogs)].some(node => visibleDialog(node, win))) return
    // Bubble at window so site and other plugin handlers run first. No stopPropagation.
    if (event.cancelable) event.preventDefault()
    onOpen?.()
  }
  return {
    start() {
      if (started || !doc?.addEventListener || !win?.addEventListener) return
      started = true
      win.addEventListener('keydown', keydown)
      doc.addEventListener('compositionstart', compositionStart, true)
      doc.addEventListener('compositionend', compositionEnd, true)
      win.addEventListener('blur', compositionEnd)
    },
    dispose() {
      if (!started) return
      started = false; composing = false
      win.removeEventListener('keydown', keydown)
      doc.removeEventListener('compositionstart', compositionStart, true)
      doc.removeEventListener('compositionend', compositionEnd, true)
      win.removeEventListener('blur', compositionEnd)
    },
  }
}
