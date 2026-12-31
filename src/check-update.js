import { parseVersion, compareVersion } from './util.js'

export const SCRIPTS = [
  { id: 'hydrogen', gfId: 592914, label: '氢', installUrl: 'https://greasyfork.org/zh-CN/scripts/592914-linux-sb-%E6%B0%A2-beta' },
  { id: 'oxygen', gfId: 592915, label: '氧', installUrl: 'https://greasyfork.org/zh-CN/scripts/592915-linux-sb-%E6%B0%A7-beta' },
  { id: 'lts', gfId: 593319, label: 'LTS', installUrl: 'https://greasyfork.org/zh-CN/scripts/593319-linux-sb-lts' },
]

export const gfJsonUrl = (gfId) => `https://greasyfork.org/zh-CN/scripts/${gfId}.json`

export function parseStoreScript(json) {
  if (!json || typeof json !== 'object') return null
  const version = typeof json.version === 'string' ? json.version.trim() : ''
  return version ? { version, url: typeof json.url === 'string' ? json.url.trim() : '' } : null
}

export function classifyVersion(local, store) {
  if (!parseVersion(local) || !parseVersion(store)) return 'invalid'
  const cmp = compareVersion(local, store)
  return cmp < 0 ? 'behind' : cmp > 0 ? 'ahead' : 'equal'
}

export function localOxygenVersion(plugins) {
  const suite = (plugins || []).find((p) => p.id === 'suite')
  return suite?.version ? String(suite.version) : null
}

export const installHref = (parsed, fallback) => parsed?.url || fallback
export const hostWindow = () => (typeof unsafeWindow !== 'undefined' ? unsafeWindow : typeof window !== 'undefined' ? window : globalThis)
export const isLtsChannel = (win = hostWindow()) => !!win && win.__LSB_CHANNEL__ === 'lts'
export const ltsDisplayVersion = (win = hostWindow()) => (typeof win?.__LSB_LTS_VERSION__ === 'string' ? win.__LSB_LTS_VERSION__.trim() : '')
export const isExtraChannel = (win = hostWindow()) => win?.__LSB_EXTRA_ALL_IN_ONE__ === true
export const extraDisplayVersion = (pluginVersion) => (
  typeof __LSB_EXTRA_VERSION__ === 'string' ? __LSB_EXTRA_VERSION__ : typeof pluginVersion === 'string' ? pluginVersion.trim() : ''
)
