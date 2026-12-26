import { rawGet } from '../store.js'

const documents = new WeakMap()
const ownedDocuments = new WeakSet()
const CONFIG_NAMES = ['__sbInfiniteScrollConfig', '__infiniteScrollConfig']
const defaultWin = () => (typeof unsafeWindow !== 'undefined' ? unsafeWindow : globalThis.window)

function homeUrl(win) {
  try {
    const url = new URL(win.location.href)
    if (!['/', '/index.php'].includes(url.pathname) || url.searchParams.get('q')) return null
    if (url.searchParams.get('a') && url.searchParams.get('a') !== 'home') return null
    return url
  } catch { return null }
}

const socialList = (url) =>
  url?.searchParams.get('sort') === 'following' && ['following', 'followers'].includes(url.searchParams.get('follow_view'))

function skinOwnsList(win) {
  if (rawGet('lsb_base:__core:disabled:skin') === true) return false
  const cfg = rawGet('lsb_base:skin:__config')
  if (cfg && cfg.shell === false) return false
  if (cfg != null || rawGet('lsb_base:skin:canvas-state:v2') != null || rawGet('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1') != null || win?.__LSB_CHANNEL__ === 'lts') return true
  try {
    return Boolean(win?.LSB?.__core?.plugins?.has?.('skin') || (Array.isArray(win?.LSB_PLUGINS) && win.LSB_PLUGINS.some((x) => x?.manifest?.id === 'skin')))
  } catch { return false }
}

export function nativeListConfig(win = defaultWin()) {
  const state = documents.get(win)
  if (state?.readConfig) return state.readConfig()
  const raw = win?.__sbInfiniteScrollConfig || win?.__infiniteScrollConfig
  return raw && typeof raw === 'object' ? { ...raw } : null
}

export function nativeListOwned(win = defaultWin()) {
  if (win?.document && ownedDocuments.has(win.document)) return true
  const state = documents.get(win)
  if (!state) return false
  state.check()
  return state.owned
}

/** 在原生列表脚本初始化前观测并接管其配置（文档级锁定）。 */
export function installNativeListCompatibility(win) {
  const prior = documents.get(win)
  if (prior) return prior.dispose
  const readers = [], restorers = []
  const state = {
    owned: false, candidate: null, queued: false, check: () => {}, dispose: () => {},
    readConfig: () => {
      for (const read of readers) {
        const v = read()
        if (v && typeof v === 'object') return { ...v }
      }
      return null
    },
  }
  documents.set(win, state)

  state.check = () => {
    if (state.owned || !state.candidate) return
    const { pagination, key } = state.candidate
    if (win.history.state?.sbInfiniteScrollEntry === key && pagination.classList.contains('sb-infinite-scroll-pagination-hidden')) {
      state.owned = true
      ownedDocuments.add(win.document)
    }
  }

  const consumed = (value) => {
    const url = homeUrl(win)
    if (socialList(url) || (skinOwnsList(win) && url && !state.owned)) return value ? { ...value, enabled: false } : value
    if (value?.enabled !== true || !url || state.owned) return value
    const list = win.document.querySelector('.main-panel > ul.post-list')
    const pagination = win.document.querySelector('.pagination-bar')
    if (!list || !pagination) return value
    url.searchParams.delete('p')
    state.candidate = { pagination, key: `sb_infinite_scroll_state_v1:${url.pathname}?${url.searchParams.toString()}` }
    state.check()
    if (!state.queued) {
      state.queued = true
      win.queueMicrotask(() => { state.queued = false; if (documents.get(win) === state) state.check() })
    }
    return value
  }

  for (const name of CONFIG_NAMES) {
    const desc = Object.getOwnPropertyDescriptor(win, name)
    if (desc?.configurable === false) continue
    let value = desc?.value
    const read = () => (desc?.get ? desc.get.call(win) : value)
    readers.push(read)
    const get = () => consumed(read())
    const set = (next) => { if (desc?.set) desc.set.call(win, next); else value = next }
    Object.defineProperty(win, name, { configurable: true, enumerable: desc?.enumerable ?? true, get, set })
    restorers.push(() => {
      if (Object.getOwnPropertyDescriptor(win, name)?.get !== get) return
      if (desc?.get || desc?.set) Object.defineProperty(win, name, desc)
      else if (desc) Object.defineProperty(win, name, { ...desc, value })
      else if (value === undefined) delete win[name]
      else Object.defineProperty(win, name, { configurable: true, enumerable: true, writable: true, value })
    })
    consumed(read())
  }

  state.dispose = () => {
    if (documents.get(win) !== state) return
    state.check()
    for (const restore of restorers) restore()
    documents.delete(win)
  }
  return state.dispose
}
