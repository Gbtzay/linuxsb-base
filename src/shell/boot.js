import { rawGet } from '../store.js'

export const SHELL_BOOT_STYLE_ID = 'lsb-shell-boot-style'
export const SHELL_BOOT_CLASS = 'lsb-canvas-boot'
export const SHELL_BOOT_FRAME_ID = 'lsb-shell-boot-frame'
export const SHELL_NAVIGATING_CLASS = 'lsb-canvas-navigating'
const CF_ATTR = 'data-lsb-cloudflare-challenge'
const CF_OBS_KEY = '__lsbCloudflareChallengeObserver'
const CF_DATA_KEY = '__lsbCloudflareDataCfIndex'
const CF_TITLE = /(?:just a moment|attention required|checking your browser|checking if (?:the )?site connection is secure)/i
const CF_BODY = /(?:checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue|performing (?:a )?security (?:check|verification)|complete (?:the )?security check|请完成.{0,12}验证|请进行.{0,12}验证|正在验证|人机验证)/i
const NAV_ATTR = 'data-lsb-navigation'
const NAV_GUARD_KEY = '__lsbShellNavigationGuard'

const BOOT_CSS = `
html.lsb-canvas-boot{background:var(--bg,#f4f5f7)}
#lsb-shell-boot-frame{pointer-events:none}
#lsb-shell-boot-frame > [data-boot="canvas"]{position:fixed;inset:0;z-index:7990;background:var(--bg,#f4f5f7)}
html.lsb-canvas-boot .forum-enhancements-left-fixed,html.lsb-canvas-boot > body > .top,html.lsb-canvas-boot .forum-more-region,html.lsb-canvas-boot aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-canvas-boot .lsb-launcher{display:none!important}
html.lsb-canvas-boot .forum-layout.forum-layout-has-sidebar{display:block!important;grid-template-columns:1fr!important}
html.lsb-canvas-boot main.wrap{max-width:none!important;margin-left:0!important;margin-right:0!important;width:auto!important}
html.lsb-canvas-navigating .forum-enhancements-left-fixed,html.lsb-canvas-navigating > body > .top,html.lsb-canvas-navigating .forum-more-region,html.lsb-canvas-navigating aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-canvas-navigating .lsb-launcher{display:none!important}
`

function bootVideoCss(cfg) {
  const conf = cfg || rawGet('lsb_base:skin:__config') || {}
  const url = String(conf.backgroundVideoUrl || '').trim()
  if (conf.backgroundVideoEnabled !== true || !/^https:\/\//i.test(url)) return ''
  try { if (new URL(url).protocol !== 'https:') return '' } catch { return '' }
  return `\nhtml.lsb-canvas-boot{background-image:url(${JSON.stringify(url)});background-size:cover;background-position:center;background-attachment:fixed}`
}

function isVisibleChallengeCopy(node, doc) {
  const view = doc.defaultView
  for (let cur = node; cur?.nodeType === 1; cur = cur.parentElement) {
    if (cur.hidden || cur.getAttribute?.('aria-hidden') === 'true') return false
    const st = view?.getComputedStyle?.(cur)
    if (st && (st.display === 'none' || st.visibility === 'hidden' || st.visibility === 'collapse' || st.opacity === '0')) return false
    if (cur === doc.body || !cur.parentElement) break
  }
  return true
}

function scanCfSubtree(root, set, verSet) {
  const stack = [root]
  while (stack.length) {
    const cur = stack.pop()
    if (cur.hasAttributes?.()) {
      if (cur.hasAttribute('data-cf-challenge')) set.add(cur)
      if (cur.classList?.contains('cf-browser-verification')) verSet.add(cur)
    }
    for (let c = cur.firstElementChild; c; c = c.nextElementSibling) stack.push(c)
  }
}

function applyDataCfRecords(state, records) {
  const { set, verSet } = state
  for (let i = 0; i < records.length; i++) {
    const rec = records[i]
    if (rec.type === 'attributes') {
      if (rec.attributeName === 'data-cf-challenge') {
        if (rec.target.hasAttribute('data-cf-challenge')) set.add(rec.target); else set.delete(rec.target)
      } else if (rec.attributeName === 'class') {
        if (rec.target.classList?.contains('cf-browser-verification')) verSet.add(rec.target); else verSet.delete(rec.target)
      }
      continue
    }
    if (rec.type === 'childList') {
      const next = records[i + 1]
      if (rec.removedNodes.length === 1 && rec.addedNodes.length === 0 && next?.type === 'childList'
        && next.addedNodes.length === 1 && next.removedNodes.length === 0 && rec.removedNodes[0] === next.addedNodes[0]) { i++; continue }
      if (rec.removedNodes.length > 0) {
        for (const el of set) if (!el.isConnected) set.delete(el)
        for (const el of verSet) if (!el.isConnected) verSet.delete(el)
      }
      for (const node of rec.addedNodes) {
        if (node.nodeType === 1 && node.id !== 'lsb-shell' && node.id !== SHELL_BOOT_FRAME_ID) scanCfSubtree(node, set, verSet)
      }
    }
  }
}

function hasDynamicChallengeMarker(doc) {
  let state = doc[CF_DATA_KEY]
  if (!state) {
    const Observer = doc.defaultView?.MutationObserver
    if (!doc.documentElement || typeof Observer !== 'function') {
      return (doc.getElementsByClassName?.('cf-browser-verification')?.length > 0) || !!doc.querySelector?.('[data-cf-challenge]')
    }
    const set = new Set(), verSet = new Set()
    scanCfSubtree(doc.documentElement, set, verSet)
    state = { set, verSet, observer: null }
    state.observer = new Observer((records) => applyDataCfRecords(state, records))
    state.observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-cf-challenge', 'class'] })
    doc[CF_DATA_KEY] = state
    return set.size > 0 || verSet.size > 0
  }
  const pending = state.observer.takeRecords()
  if (pending.length) applyDataCfRecords(state, pending)
  return state.set.size > 0 || state.verSet.size > 0
}

function hasChallengeMarker(doc) {
  if (!doc) return false
  if (doc.getElementById?.('challenge-stage') || doc.getElementById?.('challenge-form') || doc.getElementById?.('challenge-running') || doc.getElementById?.('cf-challenge-running')) return true
  return hasDynamicChallengeMarker(doc)
}

function isCloudflareChallengePage(doc) {
  if (!hasChallengeMarker(doc)) return false
  if (CF_TITLE.test(String(doc.title || ''))) return true
  for (const node of doc.querySelectorAll('h1, h2, h3, p, [role="heading"], #challenge-error-text, #challenge-body-text, [data-cf-challenge-message]')) {
    if (isVisibleChallengeCopy(node, doc) && CF_BODY.test(node.textContent || '')) return true
  }
  return false
}

function readBootConfig() {
  if (rawGet('lsb_base:__core:disabled:skin') === true) return null
  const cfg = rawGet('lsb_base:skin:__config')
  return cfg && cfg.shell !== false && cfg.uiMode === 'ios27' ? cfg : null
}

function ensureBootStyle(doc, cfg = null) {
  const root = doc.documentElement
  if (!root) return null
  let style = doc.getElementById(SHELL_BOOT_STYLE_ID)
  if (!style) {
    style = doc.createElement('style'); style.id = SHELL_BOOT_STYLE_ID
    const parent = doc.head || root
    parent.insertBefore(style, parent.firstChild)
  }
  const content = BOOT_CSS + bootVideoCss(cfg)
  if (style.textContent !== content) style.textContent = content
  return style
}

function releaseBootVisualsForChallenge(doc) {
  ensureBootStyle(doc)
  doc.documentElement?.classList.remove(SHELL_BOOT_CLASS)
  doc.getElementById(SHELL_BOOT_FRAME_ID)?.remove()
}

function bindCloudflareChallengeObserver(doc) {
  if (!doc?.documentElement || doc[CF_OBS_KEY]) return
  const Observer = doc.defaultView?.MutationObserver
  if (typeof Observer !== 'function') return
  const observer = new Observer((records) => {
    const root = doc.documentElement, was = root.getAttribute(CF_ATTR) === 'true'
    if (!was) {
      const relevant = records.some((r) => (r.type === 'childList' && r.addedNodes.length > 0) || (r.type === 'attributes' && ['id', 'class', 'data-cf-challenge'].includes(r.attributeName)))
      if (!relevant || !hasChallengeMarker(doc)) return
    }
    if (!readBootConfig()) return
    if (isCloudflareChallengePage(doc)) {
      if (!was) root.setAttribute(CF_ATTR, 'true')
      releaseBootVisualsForChallenge(doc)
      return
    }
    if (was) { root.removeAttribute(CF_ATTR); applyShellBoot(doc) }
  })
  observer.observe(doc.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['id', 'class', 'hidden', 'style', 'aria-hidden', 'data-cf-challenge'] })
  doc[CF_OBS_KEY] = observer
}

function unbindCloudflareChallengeObserver(doc) {
  if (doc?.[CF_OBS_KEY]) { doc[CF_OBS_KEY].disconnect(); try { delete doc[CF_OBS_KEY] } catch { /* sealed */ } }
  const dataCf = doc?.[CF_DATA_KEY]
  if (dataCf) { dataCf.observer?.disconnect(); dataCf.set?.clear(); dataCf.verSet?.clear(); try { delete doc[CF_DATA_KEY] } catch { /* sealed */ } }
}

function isTopicNavigation(anchor, doc) {
  const ElementCtor = doc.defaultView?.Element
  if (!ElementCtor || !(anchor instanceof ElementCtor)) return false
  if (anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self') || /\bexternal\b/i.test(anchor.rel || '') || anchor.matches('[data-method], [data-confirm]')) return false
  const view = doc.defaultView
  let target
  try { target = new URL(anchor.getAttribute('href') || anchor.href, view?.location?.href || 'https://linux.sb/') } catch { return false }
  return !!view?.location && target.origin === view.location.origin && /^\/topic\/\d+(?:\/|$)/.test(target.pathname) && target.href !== view.location.href
}

function bindNavigationGuard(doc) {
  if (!doc || doc[NAV_GUARD_KEY]) return
  const onClick = (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const anchor = event.target?.closest?.('a[href]')
    if (!anchor || !isTopicNavigation(anchor, doc)) return
    doc.documentElement?.classList.add(SHELL_NAVIGATING_CLASS)
    doc.documentElement?.setAttribute(NAV_ATTR, 'leaving')
    const clear = () => { if (event.defaultPrevented) { doc.documentElement?.classList.remove(SHELL_NAVIGATING_CLASS); doc.documentElement?.removeAttribute(NAV_ATTR) } }
    if (typeof queueMicrotask === 'function') queueMicrotask(clear); else Promise.resolve().then(clear)
  }
  doc.addEventListener('click', onClick, true)
  doc[NAV_GUARD_KEY] = onClick
}

export function clearShellBoot(doc = document) {
  if (doc?.[NAV_GUARD_KEY]) { doc.removeEventListener('click', doc[NAV_GUARD_KEY], true); try { delete doc[NAV_GUARD_KEY] } catch { /* sealed */ } }
  unbindCloudflareChallengeObserver(doc)
  doc.getElementById(SHELL_BOOT_STYLE_ID)?.remove()
  doc.getElementById(SHELL_BOOT_FRAME_ID)?.remove()
  doc.documentElement?.classList.remove(SHELL_BOOT_CLASS, SHELL_NAVIGATING_CLASS)
  doc.documentElement?.removeAttribute(CF_ATTR)
  doc.documentElement?.removeAttribute(NAV_ATTR)
}

export function applyShellBoot(doc = document) {
  const root = doc.documentElement
  if (!root) return
  const cfg = readBootConfig()
  if (!cfg) { clearShellBoot(doc); return }
  bindNavigationGuard(doc); bindCloudflareChallengeObserver(doc)
  if (isCloudflareChallengePage(doc)) { root.setAttribute(CF_ATTR, 'true'); releaseBootVisualsForChallenge(doc); return }
  root.removeAttribute(CF_ATTR)
  if (doc.getElementById('lsb-shell')?.getAttribute('data-lsb-canvas-shell') === 'true') {
    root.classList.remove(SHELL_BOOT_CLASS)
    doc.getElementById(SHELL_BOOT_FRAME_ID)?.remove()
    ensureBootStyle(doc, cfg)
    return
  }
  root.classList.add(SHELL_BOOT_CLASS)
  ensureBootStyle(doc, cfg)
  if (!doc.getElementById(SHELL_BOOT_FRAME_ID)) {
    const frame = doc.createElement('div')
    frame.id = SHELL_BOOT_FRAME_ID; frame.setAttribute('aria-hidden', 'true'); frame.innerHTML = '<div data-boot="canvas"></div>'
    root.appendChild(frame)
  }
}

export function watchShellBoot(bus) {
  if (!bus?.on) return
  const sync = () => applyShellBoot()
  const syncSkin = (p) => { if (!p || !p.id || p.id === 'skin') applyShellBoot() }
  bus.on('config:changed:skin', sync, { owner: '__shell-boot' })
  bus.on('plugin:disabled', syncSkin, { owner: '__shell-boot' })
  bus.on('plugin:activated', syncSkin, { owner: '__shell-boot' })
}
