/** 氢壳正文窗口的滚动桥：将 window 滚动读写与事件代理到独立滚动根。 */

const finite = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb }
const readAxis = (root, axis) => (root ? finite(root[axis], 0) : 0)
const writeAxis = (root, axis, v) => {
  if (!root) return
  try { root[axis] = Math.max(0, finite(v, 0)) } catch { /* read-only test double */ }
}

function dispatchScroll(win) {
  try {
    const ev = typeof win.Event === 'function' ? new win.Event('scroll', { bubbles: false, cancelable: false }) : { type: 'scroll' }
    win.dispatchEvent?.(ev)
  } catch { /* ignore */ }
}

export const readShellScroll = (root) => ({ x: readAxis(root, 'scrollLeft'), y: readAxis(root, 'scrollTop') })

export function writeShellScroll(root, x = 0, y = 0) {
  writeAxis(root, 'scrollLeft', x)
  writeAxis(root, 'scrollTop', y)
  return readShellScroll(root)
}

export function installShellScrollBridge(options = {}) {
  const win = options.win || options.windowRef || globalThis.window
  const root = options.root
  const shouldDispatch = options.dispatch !== false
  if (!win || !root) {
    return {
      root: root || null, read: () => readShellScroll(root), scrollTo: (x, y) => writeShellScroll(root, x, y),
      dispose: () => {}, restore: () => {}, getRoot: () => root || null, getTop: () => readAxis(root, 'scrollTop'), patched: false,
    }
  }

  const initX = finite(win.scrollX ?? win.pageXOffset, 0)
  const initY = finite(win.scrollY ?? win.pageYOffset, 0)
  let carried = false
  if (initX > 0 && readAxis(root, 'scrollLeft') === 0) { writeAxis(root, 'scrollLeft', initX); carried = true }
  if (initY > 0 && readAxis(root, 'scrollTop') === 0) { writeAxis(root, 'scrollTop', initY); carried = true }

  const origTo = win.scrollTo
  const origBy = win.scrollBy
  const origX = Object.getOwnPropertyDescriptor(win, 'scrollX')
  const origY = Object.getOwnPropertyDescriptor(win, 'scrollY')
  let disposed = false

  const defineAxis = (name, axis, desc) => {
    try {
      Object.defineProperty(win, name, { configurable: true, enumerable: desc?.enumerable ?? true, get: () => readAxis(root, axis) })
      return true
    } catch { return false }
  }
  const ownX = defineAxis('scrollX', 'scrollLeft', origX)
  const ownY = defineAxis('scrollY', 'scrollTop', origY)

  const onRootScroll = () => { if (!disposed && shouldDispatch) dispatchScroll(win) }
  root.addEventListener?.('scroll', onRootScroll)

  const scrollTo = (xOrOpt = 0, y = 0) => {
    if (disposed) return readShellScroll(root)
    const obj = xOrOpt && typeof xOrOpt === 'object'
    const left = obj ? (xOrOpt.left ?? xOrOpt.x ?? 0) : xOrOpt
    const top = obj ? (xOrOpt.top ?? xOrOpt.y ?? 0) : y
    writeAxis(root, 'scrollLeft', left)
    writeAxis(root, 'scrollTop', top)
    if (shouldDispatch) dispatchScroll(win)
    return readShellScroll(root)
  }
  const scrollBy = (xOrOpt = 0, y = 0) => {
    const cur = readShellScroll(root)
    const obj = xOrOpt && typeof xOrOpt === 'object'
    const dx = finite(obj ? (xOrOpt.left ?? xOrOpt.x) : xOrOpt, 0)
    const dy = finite(obj ? (xOrOpt.top ?? xOrOpt.y) : y, 0)
    return scrollTo(cur.x + dx, cur.y + dy)
  }
  try { win.scrollTo = scrollTo } catch { /* read-only host */ }
  try { win.scrollBy = scrollBy } catch { /* read-only host */ }
  if (carried && shouldDispatch) dispatchScroll(win)

  const restoreAxis = (own, name, desc) => {
    if (!own) return
    try {
      if (desc) Object.defineProperty(win, name, desc)
      else delete win[name]
    } catch { /* ignore */ }
  }

  return {
    root, read: () => readShellScroll(root), getRoot: () => root, getTop: () => readAxis(root, 'scrollTop'),
    scrollTo, scrollBy, patched: ownX || ownY,
    dispose() {
      if (disposed) return
      disposed = true
      root.removeEventListener?.('scroll', onRootScroll)
      try { if (win.scrollTo === scrollTo) win.scrollTo = origTo } catch { /* ignore */ }
      try { if (win.scrollBy === scrollBy) win.scrollBy = origBy } catch { /* ignore */ }
      restoreAxis(ownX, 'scrollX', origX)
      restoreAxis(ownY, 'scrollY', origY)
    },
    restore() { this.dispose() },
  }
}
