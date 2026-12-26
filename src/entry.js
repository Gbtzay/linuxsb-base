import { Core, VERSION, PERMISSIONS } from './core.js'
import { applyShellBoot, watchShellBoot } from './shell/boot.js'
import { ownValue } from './logging/sanitize.js'
import { installNativeListCompatibility } from './site/native-list.js'

const inIframe = () => { try { return window.self !== window.top } catch { return true } }
if (!inIframe()) applyShellBoot()

const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
const releaseNativeListCompatibility = inIframe() ? null : installNativeListCompatibility(W)

function applyQueued(LSB, item) {
  try {
    if (typeof item === 'function') item(LSB)
    else if (item?.manifest && item.setup) LSB.register(item.manifest, item.setup)
  } catch (e) {
    LSB.__core._reportError(ownValue(ownValue(item, 'manifest'), 'id') || 'core', e, 'plugin-error', 'queue-registration')
  }
}

function install() {
  if (W.LSB && W.LSB.__core) return W.LSB
  const core = new Core()
  watchShellBoot(core.bus)

  const LSB = {
    __core: core, version: VERSION, PERMISSIONS,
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
          product: typeof __LSB_BUILD_PROFILE__ === 'undefined' ? 'dev' : __LSB_BUILD_PROFILE__,
          plugins: [...core.plugins.values()].map(({ id, version, state }) => ({ id, version, state })),
        },
      }),
      clear: (options) => (ownValue(options, 'errorsOnly') === true ? core.clearErrors() : core.logger.clear(options)),
    }),
    open: (tab) => core.ui.openPanel(tab),
    enable: (id) => core.enable(id),
    disable: (id) => core.disable(id),
    bus: core.bus,
  }

  const queue = Array.isArray(W.LSB_PLUGINS) ? W.LSB_PLUGINS.slice() : []
  W.LSB = LSB
  W.LSB_PLUGINS = { push(...items) { for (const it of items) applyQueued(LSB, it); return 0 }, length: 0 }

  const deferred = []
  for (const it of queue) {
    if (it?.manifest && it.setup) applyQueued(LSB, it)
    else deferred.push(it)
  }

  const start = () => {
    core.boot()
    if (releaseNativeListCompatibility) core._bootOff.push(releaseNativeListCompatibility)
    for (const it of deferred) applyQueued(LSB, it)
    W.dispatchEvent(new W.CustomEvent('lsb:ready', { detail: { version: VERSION } }))
  }

  if (document.body) start()
  else document.addEventListener('DOMContentLoaded', start, { once: true })
  return LSB
}

export default inIframe() ? null : install()
