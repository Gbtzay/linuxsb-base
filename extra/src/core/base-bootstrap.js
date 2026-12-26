/**
 * Self-contained accelerated Hydrogen base bootstrap for `dist/linuxsb-extra.user.js`.
 *
 * - If a Hydrogen or LTS base (`W.LSB && W.LSB.__core`) is already installed, adopts it
 *   cleanly without overwriting or duplicating Core.
 * - Otherwise installs the full accelerated Hydrogen runtime (`src/*`) at `document-start`,
 *   draining any pre-queued `W.LSB_PLUGINS` (e.g. Oxygen loaded before Extra) and firing
 *   `lsb:ready` once the document body is ready.
 * - Side-effect-free on Node ESM import; skips iframes cleanly.
 */

import { Core, VERSION, PERMISSIONS } from '../../../src/core.js'
import { applyShellBoot, watchShellBoot } from '../../../src/shell/boot.js'
import { ownValue } from '../../../src/logging/sanitize.js'
import { installNativeListCompatibility } from '../../../src/site/native-list.js'
import { getHostWindow, inIframe } from './runtime.js'

function applyQueued(LSB, item) {
  try {
    if (typeof item === 'function') item(LSB)
    else if (item?.manifest && item.setup) LSB.register(item.manifest, item.setup)
  } catch (e) {
    LSB.__core._reportError(ownValue(ownValue(item, 'manifest'), 'id') || 'core', e, 'plugin-error', 'queue-registration')
  }
}

/**
 * Ensure an active Hydrogen base (`window.LSB`) exists on the host window.
 * Returns `{ lsb, owned, mode }` where `mode` is `'booted' | 'adopted' | 'skipped-iframe'`.
 */
export function ensureHydrogenBase({ win = null, doc = null, allowIframe = false, deferBoot = false } = {}) {
  const noopBoot = () => {}
  if (!allowIframe && inIframe(win)) {
    return { lsb: null, owned: false, mode: 'skipped-iframe', boot: noopBoot }
  }
  const W = getHostWindow(win)
  if (!W) return { lsb: null, owned: false, mode: 'no-window', boot: noopBoot }
  const D = doc || W.document || (typeof globalThis.document !== 'undefined' ? globalThis.document : null)

  if (W.LSB && W.LSB.__core) {
    return { lsb: W.LSB, owned: false, mode: 'adopted', boot: noopBoot }
  }

  if (D) applyShellBoot(D)
  const releaseNativeListCompatibility = installNativeListCompatibility(W)

  const core = new Core()
  watchShellBoot(core.bus)

  const LSB = {
    __core: core,
    __extraBase: true,
    version: VERSION,
    PERMISSIONS,
    register: (manifest, setup) => core.register(manifest, setup),
    get ready() { return core.ready },
    info: () => core.info(),
    logs: () => core.logs(),
    errors: () => core.errors(),
    clearErrors: () => core.clearErrors(),
    logging: Object.freeze({
      query: (filters) => core.logger.query(filters),
      status: () => core.logger.status(),
      export: (options = {}) => core.logger.export({
        filters: ownValue(options, 'filters'),
        diagnostic: ownValue(options, 'diagnostic') === true,
        environment: {
          baseVersion: core.version,
          product: typeof __LSB_BUILD_PROFILE__ === 'undefined' ? 'release' : __LSB_BUILD_PROFILE__,
          plugins: [...core.plugins.values()].map(({ id, version, state }) => ({ id, version, state })),
        },
      }),
      clear: (options) => (ownValue(options, 'errorsOnly') === true ? core.clearErrors() : core.logger.clear(options)),
    }),
    open: (tab) => core.ui.openPanel(tab),
    enable: (id) => core.enable(id),
    disable: (id) => core.disable(id),
    shutdown: () => core.shutdown(),
    bus: core.bus,
  }

  const queue = Array.isArray(W.LSB_PLUGINS) ? W.LSB_PLUGINS.slice() : []
  W.__LSB_EXTRA_BASE__ = true
  W.LSB = LSB
  W.LSB_PLUGINS = {
    push(...items) {
      for (let i = 0; i < items.length; i++) applyQueued(LSB, items[i])
      return 0
    },
    length: 0,
  }

  const deferred = []
  for (let i = 0; i < queue.length; i++) {
    const it = queue[i]
    if (it?.manifest && it.setup) applyQueued(LSB, it)
    else deferred.push(it)
  }

  let started = false
  const start = () => {
    if (started) return
    started = true
    core.boot()
    if (releaseNativeListCompatibility) core._bootOff.push(releaseNativeListCompatibility)
    for (let i = 0; i < deferred.length; i++) applyQueued(LSB, deferred[i])
    try {
      const EventCtor = W.CustomEvent || globalThis.CustomEvent
      if (typeof EventCtor === 'function') {
        W.dispatchEvent?.(new EventCtor('lsb:ready', { detail: { version: VERSION, extraBase: true } }))
      }
    } catch { /* ignore */ }
  }

  let scheduled = false
  const boot = () => {
    if (scheduled || started) return
    scheduled = true
    if (D && D.body) start()
    else if (D && typeof D.addEventListener === 'function') D.addEventListener('DOMContentLoaded', start, { once: true })
    else start()
  }

  if (!deferBoot) boot()

  return { lsb: LSB, owned: true, mode: 'booted', boot }
}
