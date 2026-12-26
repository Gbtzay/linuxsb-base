// Compatibility stub: windowed shell mode is retired (`enabled()` is always false).
export function createSkinWindowController({ window, document, contentController } = {}) {
  const externalViews = new Map()
  const registry = []
  const workspace = (el = document?.getElementById?.('lsb-shell')) => el?.querySelector?.('[data-lsb-shell-workspace]') || null
  const viewport = (ws) => ({
    width: Math.max(1, Number(ws?.clientWidth || window?.innerWidth || document?.documentElement?.clientWidth || 1)),
    height: Math.max(1, Number(ws?.clientHeight || (window?.innerHeight || document?.documentElement?.clientHeight || 1) - 48)),
  })
  return {
    enabled: () => false,
    workspace,
    viewport,
    host: () => null,
    focus: () => false,
    arrange: () => null,
    reset: () => null,
    unbind() {},
    mount() {},
    unmount() { contentController?.release?.() },
    get layout() { return null },
    get registry() { return registry },
    get externalViews() { return externalViews },
  }
}
