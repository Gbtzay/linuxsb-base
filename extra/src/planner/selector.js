/**
 * High-performance Forge Material Selector for `/gacha_forge_center` (`api.page.type === 'gacha_forge'`).
 *
 * Features:
 * - Single-pass `getElementsByTagName('input')` scan (replaces 5x `querySelectorAll`)
 * - WeakMap-cached material metadata (`forgeMaterialMeta`) with precompiled RegExps
 * - O(1) Set-based exclusion checks + native lock preservation (`:disabled` / `[aria-disabled="true"]`)
 * - Clean coexistence with standalone `plugins/title-forge-select.user.js` via `runtime.coexistence`
 *   (never mounts duplicate `[data-lsb-forge-controls]`, reacts to runtime enable/disable)
 * - Plan material highlight & selective toggle helpers for the UR Forge Planner UI
 */

import { PLANNER_CONSTANTS, STORAGE_KEYS } from '../contracts.js'
import { keyOf } from './parser.js'

const FORGE_PREFERENCES_VERSION = PLANNER_CONSTANTS.FORGE_PREFERENCES_VERSION
const FORGE_EXCLUSION_HINT_ID = PLANNER_CONSTANTS.FORGE_EXCLUSION_HINT_ID

/* ── Precompiled Patterns ────────────────────────────────────────────────── */

const RE_CLASS_RARITY = /(?:^|\s)gacha-(?:title|pool-rarity)-(ur|ssr|sr|r|n)(?:\s|$)/i
const RE_RARITY_STRIP = /\b(?:UR|SSR|SR|R|N)\b/gi
const RE_SLASH_STRIP = /\b[\d,]+\s*\/\s*[\d,]+\b/g
const RE_MULT_STRIP = /[×x]\s*[\d,]+(?:\.\d+)?/gi
const RE_WS = /\s+/g
const RE_RARITY_WORD = /\b(UR|SSR|SR|R|N)\b/i

const HOST_SELECTOR = '[data-gacha-forge-material], .gacha-forge-select, [data-gacha-forge-item], [data-gacha-forge-title]'
const INPUT_ATTR_SELECTOR = '[data-gacha-forge-rarity], [data-gacha-forge-material], [data-gacha-forge-title]'
const INPUT_HOST_SELECTOR = '.gacha-forge-select, [data-gacha-forge-item], [data-gacha-forge-material]'

const NAME_ATTRS = ['data-gacha-forge-title', 'data-title', 'data-title-name', 'data-name']
const RARITY_ATTRS = ['data-gacha-forge-rarity', 'data-rarity', 'data-title-rarity']
const ID_ATTRS = ['data-gacha-forge-title-id', 'data-title-id', 'data-gacha-title-id', 'data-id']

const META_CACHE = new WeakMap()

/* ── Pure Material Helpers ───────────────────────────────────────────────── */

function toRoot(input) {
  if (typeof input === 'string' && typeof DOMParser === 'function') {
    return new DOMParser().parseFromString(input, 'text/html')
  }
  if (input?.querySelectorAll || input?.getElementsByTagName) return input
  return typeof document !== 'undefined' ? document : null
}

function textOf(el) {
  return (el?.textContent || '').trim()
}

function classRarity(el) {
  const cls = String(el?.className || '')
  if (!cls) return ''
  const m = cls.match(RE_CLASS_RARITY)
  return m ? m[1].toUpperCase() : ''
}

function titleParts(el) {
  if (!el) return { name: '', rarity: '' }
  const badge = el.matches?.('.gacha-title-badge') ? el : el.querySelector?.('.gacha-title-badge')
  const name = textOf(badge?.querySelector?.('.gacha-title-name')) || textOf(el.querySelector?.('.gacha-title-name')) || ''
  const rarity = (
    textOf(badge?.querySelector?.('.gacha-title-rarity'))
    || textOf(el.querySelector?.('.gacha-title-rarity'))
    || classRarity(badge)
    || classRarity(el)
  ).toUpperCase()
  return { name, rarity }
}

function firstAttr(el1, el2, names) {
  for (let i = 0; i < names.length; i++) {
    const v = el1?.getAttribute?.(names[i])
    if (v != null && String(v).trim()) return String(v).trim()
  }
  if (el2 && el2 !== el1) {
    for (let i = 0; i < names.length; i++) {
      const v = el2.getAttribute?.(names[i])
      if (v != null && String(v).trim()) return String(v).trim()
    }
  }
  return ''
}

export function isForgeRogueR(meta) {
  return meta?.rarity === 'R' && String(meta?.name || '').replace(RE_WS, '') === '反贼'
}

export function forgeMaterialLocked(input) {
  if (!input) return false
  if (input.disabled) return true
  if (typeof input.matches === 'function') {
    try {
      if (input.matches(':disabled')) return true
    } catch { /* ignore */ }
  }
  return !!input.closest?.('[aria-disabled="true" i]')
}

export function normalizeForgePreferences(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const selection = {}
  if (src.selection && typeof src.selection === 'object') {
    const entries = Object.entries(src.selection)
    for (let i = 0; i < entries.length; i++) {
      const [k, v] = entries[i]
      if (k && typeof v === 'boolean') selection[k] = v
    }
  }
  const excludedSet = new Set()
  if (Array.isArray(src.excludedTitles)) {
    for (let i = 0; i < src.excludedTitles.length; i++) {
      const s = String(src.excludedTitles[i] || '').trim()
      if (s) excludedSet.add(s)
    }
  }
  return {
    version: FORGE_PREFERENCES_VERSION,
    selection,
    excludeSsr: src.excludeSsr === true,
    excludeRogueR: src.excludeRogueR !== false,
    excludedTitles: Array.from(excludedSet),
  }
}

export function forgeMaterialHost(input) {
  return input?.closest?.(HOST_SELECTOR) || input?.closest?.('label') || input?.parentElement || input
}

/**
 * WeakMap-cached material metadata extractor.
 * Invalidates automatically if host reference or textContent changes.
 */
export function forgeMaterialMeta(input) {
  if (!input) return { key: '', name: '', rarity: '', id: '' }
  const host = forgeMaterialHost(input)
  const hostText = textOf(host)
  const cached = META_CACHE.get(input)
  if (cached && cached.host === host && cached.hostText === hostText && cached.val === input.value) {
    return cached.meta
  }

  const parts = titleParts(host)
  const attrName = firstAttr(input, host, NAME_ATTRS)
  let name = attrName
    || textOf(host?.querySelector?.('[data-gacha-forge-title-name], .gacha-title-name'))
    || parts.name
  if (!name) {
    name = hostText
      .replace(RE_RARITY_STRIP, '')
      .replace(RE_SLASH_STRIP, '')
      .replace(RE_MULT_STRIP, '')
      .replace(RE_WS, ' ')
      .trim()
  }

  const attrRarity = firstAttr(input, host, RARITY_ATTRS)
  const rarity = (
    attrRarity
    || textOf(host?.querySelector?.('[data-gacha-forge-title-rarity], .gacha-title-rarity'))
    || parts.rarity
    || hostText.match(RE_RARITY_WORD)?.[1]
    || ''
  ).toUpperCase()

  const id = firstAttr(input, host, ID_ATTRS)
  const fallbackName = name || id || input.value || ''
  const meta = {
    key: fallbackName ? keyOf(fallbackName, rarity) : '',
    name: fallbackName,
    rarity,
    id,
  }
  META_CACHE.set(input, { host, hostText, val: input.value, meta })
  return meta
}

export function isForgeMaterialInput(input) {
  if (!input || String(input.type || '').toLowerCase() !== 'checkbox') return false
  if (input.hasAttribute?.('data-gacha-forge-rarity')
    || input.hasAttribute?.('data-gacha-forge-material')
    || input.hasAttribute?.('data-gacha-forge-title')) {
    return true
  }
  if (input.matches?.(INPUT_ATTR_SELECTOR)) return true
  return !!input.closest?.(INPUT_HOST_SELECTOR)
}

/**
 * Single-pass DOM scan for forge material checkboxes (replaces 5x querySelectorAll + Set dedup).
 */
export function findForgeMaterialInputs(input = typeof document !== 'undefined' ? document : null) {
  const root = toRoot(input)
  if (!root) return []
  const nodes = []

  if (typeof root.getElementsByTagName === 'function') {
    const allInputs = root.getElementsByTagName('input')
    for (let i = 0; i < allInputs.length; i++) {
      const el = allInputs[i]
      if (!isForgeMaterialInput(el)) continue
      if (el.closest?.('[data-lsb-forge-controls]')) continue
      nodes.push(el)
    }
    return nodes
  }

  const allInputs = root.querySelectorAll?.('input[type="checkbox"]') || []
  for (let i = 0; i < allInputs.length; i++) {
    const el = allInputs[i]
    if (!isForgeMaterialInput(el)) continue
    if (el.closest?.('[data-lsb-forge-controls]')) continue
    nodes.push(el)
  }
  return nodes
}

export function readForgeSelection(inputs = [], previous = {}) {
  const retained = { ...(previous && typeof previous === 'object' ? previous : {}) }
  const selection = {}
  for (let i = 0; i < (inputs || []).length; i++) {
    const input = inputs[i]
    const meta = forgeMaterialMeta(input)
    if (!meta.key) continue
    if (forgeMaterialLocked(input)) delete retained[meta.key]
    else selection[meta.key] = !!input.checked
  }
  return { ...retained, ...selection }
}

function isExcludedFast(meta, norm, excludedSet) {
  return (norm.excludeSsr && meta.rarity === 'SSR')
    || (norm.excludeRogueR && isForgeRogueR(meta))
    || excludedSet.has(meta.key)
}

export function markForgeExcluded(input, excluded) {
  if (!input) return
  if (typeof input.toggleAttribute === 'function') {
    input.toggleAttribute('data-lsb-forge-excluded', excluded)
  } else if (excluded) {
    input.setAttribute?.('data-lsb-forge-excluded', '')
  } else {
    input.removeAttribute?.('data-lsb-forge-excluded')
  }
  const rawDesc = input.getAttribute?.('aria-describedby') || ''
  const descs = rawDesc ? rawDesc.split(RE_WS).filter(Boolean) : []
  const hasHint = descs.includes(FORGE_EXCLUSION_HINT_ID)
  if (hasHint === excluded) return
  const next = excluded
    ? [...descs, FORGE_EXCLUSION_HINT_ID]
    : descs.filter((id) => id !== FORGE_EXCLUSION_HINT_ID)
  if (next.length) input.setAttribute?.('aria-describedby', next.join(' '))
  else input.removeAttribute?.('aria-describedby')
}

export function applyForgeSelection(inputs = [], preferences = {}, { dispatch = false, selectAll = false } = {}) {
  const norm = normalizeForgePreferences(preferences)
  const excludedSet = new Set(norm.excludedTitles)
  const EventCtor = inputs?.[0]?.ownerDocument?.defaultView?.Event || globalThis.Event

  for (let i = 0; i < (inputs || []).length; i++) {
    const input = inputs[i]
    const meta = forgeMaterialMeta(input)
    if (!meta.key) continue
    const locked = forgeMaterialLocked(input)
    const excluded = !locked && isExcludedFast(meta, norm, excludedSet)
    markForgeExcluded(input, excluded)
    if (locked) continue
    const desired = selectAll
      ? true
      : Object.prototype.hasOwnProperty.call(norm.selection, meta.key)
        ? norm.selection[meta.key]
        : !!input.checked
    const checked = desired && !excluded
    if (input.checked === checked) continue
    input.checked = checked
    if (dispatch && EventCtor) {
      input.dispatchEvent(new EventCtor('change', { bubbles: true }))
    }
  }
  return readForgeSelection(inputs)
}

export function selectAllForgeMaterials(inputs = [], prefs = {}, { dispatch = false } = {}) {
  return applyForgeSelection(inputs, prefs, { dispatch, selectAll: true })
}

/* ── Plan Material Highlight & One-Click Select Helpers (UI Integration) ─── */

/**
 * Highlight forge material rows matching a UR plan's required/missing title keys.
 * Safe to invoke even when standalone `title-forge-select` owns `[data-lsb-forge-controls]`.
 */
export function highlightPlanMaterials(keys, root = typeof document !== 'undefined' ? document : null) {
  const doc = toRoot(root)
  if (!doc) return 0
  const keySet = new Set(Array.isArray(keys) ? keys : [])
  const inputs = findForgeMaterialInputs(doc)
  let matched = 0

  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i]
    const meta = forgeMaterialMeta(input)
    const host = forgeMaterialHost(input)
    const hit = !!meta.key && keySet.has(meta.key)
    if (host && typeof host.toggleAttribute === 'function') {
      host.toggleAttribute('data-lsb-extra-plan-highlight', hit)
    } else if (host) {
      if (hit) host.setAttribute?.('data-lsb-extra-plan-highlight', '')
      else host.removeAttribute?.('data-lsb-extra-plan-highlight')
    }
    if (hit) matched++
  }
  return matched
}

/**
 * Select or protect materials based on a list of title keys.
 * - `mode: 'only'`: check unlocked non-excluded inputs matching `keys`, uncheck others.
 * - `mode: 'protect'`: uncheck inputs matching `keys` (e.g., protect UR recipe materials while forging fodder).
 */
export function selectPlanMaterials(
  keys,
  root = typeof document !== 'undefined' ? document : null,
  { mode = 'only', preferences = null, dispatch = true } = {},
) {
  const doc = toRoot(root)
  if (!doc) return { matched: 0, changed: 0 }
  const keySet = new Set(Array.isArray(keys) ? keys : [])
  const norm = preferences ? normalizeForgePreferences(preferences) : null
  const excludedSet = norm ? new Set(norm.excludedTitles) : null
  const inputs = findForgeMaterialInputs(doc)
  const EventCtor = inputs?.[0]?.ownerDocument?.defaultView?.Event || globalThis.Event

  let matched = 0
  let changed = 0
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i]
    if (forgeMaterialLocked(input)) continue
    const meta = forgeMaterialMeta(input)
    if (!meta.key) continue
    const hit = keySet.has(meta.key)
    if (hit) matched++
    const excluded = norm ? isExcludedFast(meta, norm, excludedSet) : input.hasAttribute?.('data-lsb-forge-excluded')
    let nextChecked = input.checked
    if (mode === 'only') nextChecked = hit && !excluded
    else if (mode === 'protect') nextChecked = !hit && !excluded
    if (input.checked !== nextChecked) {
      input.checked = nextChecked
      changed++
      if (dispatch && EventCtor) {
        input.dispatchEvent(new EventCtor('change', { bubbles: true }))
      }
    }
  }
  return { matched, changed }
}

/* ── Managed Forge Selector Controller (Coexistence-Aware) ───────────────── */

const FORGE_STYLE_ID = 'lsb-extra-forge-select-style'
const FORGE_STYLE_CSS =
  '.lsb-title-forge-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px;padding:8px 10px;border:1px solid var(--line-soft,#eee);border-radius:7px;background:var(--panel,var(--bg,#fafafa));color:var(--text,#222);font-size:13px}'
  + '.lsb-title-forge-controls button{margin:0}'
  + '.lsb-title-forge-exclude{display:inline-flex;align-items:center;gap:5px}'
  + '.lsb-title-forge-selection-count{color:var(--text-muted,var(--muted,#777));font-size:12px}'
  + '[data-lsb-forge-excluded]{opacity:.5;cursor:not-allowed}'
  + '[data-lsb-extra-plan-highlight]{outline:2px solid var(--brand,#5eaaa0);outline-offset:2px;border-radius:6px}'

export function createForgeSelector(runtime, { onPreferencesChange = null } = {}) {
  const api = runtime?.api
  const doc = runtime?.doc || (typeof document !== 'undefined' ? document : null)
  const storage = runtime?.storage
  const scheduler = runtime?.scheduler
  const coexistence = runtime?.coexistence

  // Load persisted preferences or migrate from legacy forge-select / title-forge-planner
  function loadInitialPrefs() {
    const saved = storage?.get?.(STORAGE_KEYS.FORGE_PREFS, null)
    if (saved && typeof saved === 'object') return normalizeForgePreferences(saved)
    const mig = runtime?.legacyMigration?.()?.planner?.forgePreferences
    if (mig && typeof mig === 'object') return normalizeForgePreferences(mig)
    return normalizeForgePreferences(null)
  }

  let prefs = loadInitialPrefs()
  let controls = null
  let mount = null
  let styleEl = null
  let started = false
  let disposed = false
  let fallbackTimer = null, interactionsBound = false, hasHighlights = false
  const cleanups = []

  function isForgePageActive() {
    if (api?.page?.type === 'gacha_forge') return true
    const path = doc?.location?.pathname || ''
    return path === '/gacha_forge_center'
  }

  function isEnabled() {
    try {
      const cfg = runtime?.config?.()
      if (cfg && cfg.enableForgeSelect === false) return false
    } catch { /* ignore */ }
    return true
  }

  function canMountControls() {
    if (!isForgePageActive() || !isEnabled()) return false
    if (coexistence && typeof coexistence.shouldMountForgeControls === 'function') {
      return coexistence.shouldMountForgeControls(doc)
    }
    return true
  }

  function mountTargetFor(inputs) {
    return inputs[0]?.closest?.('form')
      || doc?.querySelector?.('[data-gacha-forge-page], .gacha-forge-page, .gacha-center-page')
      || inputs[0]?.parentElement
      || doc?.body
      || null
  }

  function save(inputs) {
    prefs = normalizeForgePreferences({ ...prefs, selection: readForgeSelection(inputs, prefs.selection) })
    storage?.set?.(STORAGE_KEYS.FORGE_PREFS, prefs)
    onPreferencesChange?.(prefs)
    return prefs
  }

  function updateSummary(inputs) {
    const el = controls?.querySelector?.('[data-lsb-forge-selection-count]')
    if (!el) return
    let count = 0
    for (let i = 0; i < (inputs || []).length; i++) {
      if (inputs[i].checked && !forgeMaterialLocked(inputs[i])) count++
    }
    el.textContent = `已选 ${count} 项`
  }

  function collectExcluded(inputs) {
    const set = new Set(prefs.excludedTitles)
    let changed = false
    for (let i = 0; i < inputs.length; i++) {
      const meta = forgeMaterialMeta(inputs[i])
      if (!meta.key) continue
      if ((prefs.excludeSsr && meta.rarity === 'SSR') || (prefs.excludeRogueR && isForgeRogueR(meta))) {
        if (!set.has(meta.key)) {
          set.add(meta.key)
          changed = true
        }
      }
    }
    if (changed) {
      prefs = normalizeForgePreferences({ ...prefs, excludedTitles: Array.from(set) })
    }
  }

  function removeControls() {
    unbindInteractions()
    if (controls && doc?.querySelectorAll) {
      for (const el of doc.querySelectorAll('[data-lsb-forge-excluded]')) {
        markForgeExcluded(el, false)
      }
    }
    controls?.remove?.()
    controls = null
    mount = null
  }

  function createControls(host) {
    const el = doc.createElement('div')
    el.className = 'lsb-title-forge-controls'
    el.setAttribute('data-lsb-forge-controls', '')
    el.setAttribute('data-lsb-extra-forge-controls', '')
    el.innerHTML =
      '<button type="button" class="lsb-btn" data-lsb-forge-select-all>全选材料</button>'
      + '<label class="lsb-title-forge-exclude"><input type="checkbox" data-lsb-forge-exclude-ssr> 排除 SSR</label>'
      + '<label class="lsb-title-forge-exclude"><input type="checkbox" data-lsb-forge-exclude-rogue-r> 排除 R 级反贼</label>'
      + `<span hidden id="${FORGE_EXCLUSION_HINT_ID}">此材料已被熔炼筛选排除，取消对应筛选后即可选择。</span>`
      + '<span class="lsb-title-forge-selection-count" data-lsb-forge-selection-count></span>'
    host.insertBefore(el, host.firstChild)

    const ssrBox = el.querySelector('[data-lsb-forge-exclude-ssr]')
    const rogueBox = el.querySelector('[data-lsb-forge-exclude-rogue-r]')
    const selectAllBtn = el.querySelector('[data-lsb-forge-select-all]')
    if (ssrBox) ssrBox.checked = prefs.excludeSsr
    if (rogueBox) rogueBox.checked = prefs.excludeRogueR

    selectAllBtn?.addEventListener('click', (e) => {
      e.preventDefault()
      const inputs = findForgeMaterialInputs(doc)
      if (!inputs.length) return
      collectExcluded(inputs)
      selectAllForgeMaterials(inputs, prefs, { dispatch: true })
      save(inputs)
      updateSummary(inputs)
    })

    const bindExclude = (box, key, matchFn, clearKeyFn) => {
      box?.addEventListener('change', (e) => {
        const inputs = findForgeMaterialInputs(doc)
        const checked = !!e.currentTarget.checked
        const set = new Set(prefs.excludedTitles)
        if (!checked && clearKeyFn) {
          for (const k of set) if (clearKeyFn(k)) set.delete(k)
        }
        for (let i = 0; i < inputs.length; i++) {
          const meta = forgeMaterialMeta(inputs[i])
          if (!meta.key || !matchFn(meta)) continue
          if (checked) set.add(meta.key)
          else set.delete(meta.key)
        }
        prefs = normalizeForgePreferences({ ...prefs, [key]: checked, excludedTitles: Array.from(set) })
        applyForgeSelection(inputs, prefs, { dispatch: true })
        save(inputs)
        updateSummary(inputs)
      })
    }

    bindExclude(rogueBox, 'excludeRogueR', isForgeRogueR)
    bindExclude(ssrBox, 'excludeSsr', (m) => m.rarity === 'SSR', (k) => String(k).endsWith('@SSR'))
    return el
  }

  function sync() {
    fallbackTimer = null
    if (disposed || !doc) return
    if (!canMountControls()) {
      removeControls()
      if (!isForgePageActive()) {clearHighlights();styleEl?.remove?.();styleEl=null}
      return
    }
    const inputs = findForgeMaterialInputs(doc)
    if (!inputs.length) {
      removeControls()
      return
    }
    const target = mountTargetFor(inputs)
    if (!target) return
    ensureStyle()
    if (!controls || mount !== target || !controls.isConnected) {
      removeControls()
      mount = target
      controls = createControls(target)
    }
    bindInteractions()
    collectExcluded(inputs)
    applyForgeSelection(inputs, prefs, { dispatch: true })
    save(inputs)
    const exSsr = controls.querySelector('[data-lsb-forge-exclude-ssr]')
    if (exSsr) exSsr.checked = prefs.excludeSsr
    const exRogue = controls.querySelector('[data-lsb-forge-exclude-rogue-r]')
    if (exRogue) exRogue.checked = prefs.excludeRogueR
    updateSummary(inputs)
  }

  function scheduleSync() {
    if (disposed || !started) return
    if (!isForgePageActive() && !controls && !hasHighlights && !styleEl) return
    if (scheduler) {
      scheduler.scheduleFrame('planner:forge-sync', sync)
    } else if (fallbackTimer === null) {
      fallbackTimer = setTimeout(sync, 0)
      fallbackTimer?.unref?.()
    }
  }

  function ensureStyle() {
    if (!doc.getElementById(FORGE_STYLE_ID)) {
      styleEl = doc.createElement('style')
      styleEl.id = FORGE_STYLE_ID
      styleEl.textContent = FORGE_STYLE_CSS
      ;(doc.head || doc.documentElement)?.appendChild(styleEl)
    }

  }
  const onClick = (e) => {
      if (!controls || !isForgePageActive()) return
      if (e.target?.matches?.('[data-lsb-forge-excluded]')) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    const onChange = (e) => {
      if (!controls || !isForgePageActive() || !isForgeMaterialInput(e.target)) return
      const inputs = findForgeMaterialInputs(doc)
      save(inputs)
      updateSummary(inputs)
    }

  function bindInteractions() {
    if(interactionsBound)return
    interactionsBound=true
    doc.addEventListener('click',onClick,true);doc.addEventListener('change',onChange)
  }
  function unbindInteractions() {
    if(!interactionsBound)return
    interactionsBound=false
    doc.removeEventListener('click',onClick,true);doc.removeEventListener('change',onChange)
  }
  function start() {
    if(started||disposed||!doc)return
    started=true

    if (typeof api?.on === 'function') {
      const offRoute = api.on('route:changed', scheduleSync)
      const offDom = api.on('dom:changed', scheduleSync)
      if (typeof offRoute === 'function') cleanups.push(offRoute)
      if (typeof offDom === 'function') cleanups.push(offDom)
    }
    if (typeof coexistence?.onChange === 'function') {
      cleanups.push(coexistence.onChange(() => scheduleSync()))
    }

    if (isForgePageActive()) sync()
  }

  function clearHighlights() {
    if ((!hasHighlights && !isForgePageActive()) || !doc?.querySelectorAll) return
    hasHighlights=false
    for (const el of doc.querySelectorAll('[data-lsb-extra-plan-highlight]')) {
      el.removeAttribute('data-lsb-extra-plan-highlight')
    }
  }

  function stop() {
    started = false
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }
    scheduler?.cancelFrame?.('planner:forge-sync')
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i]() } catch { /* ignore */ }
    }
    cleanups.length = 0
    clearHighlights()
    removeControls()
    styleEl?.remove?.()
    styleEl = null
  }
  function dispose() {
    if(disposed)return
    stop(); disposed=true
  }

  return {
    start,stop,
    sync,
    scheduleSync,
    dispose,
    getPreferences: () => prefs,
    setPreferences: (next) => {
      prefs = normalizeForgePreferences(next)
      storage?.set?.(STORAGE_KEYS.FORGE_PREFS, prefs)
      scheduleSync()
      return prefs
    },
    highlightMaterials: (keys) => { const count=highlightPlanMaterials(keys,doc);hasHighlights=count>0;if(count)ensureStyle();return count },
    selectMaterials: (keys, opts) => selectPlanMaterials(keys, doc, { preferences: prefs, ...opts }),
    clearHighlights,
    isMounted: () => !!(controls && controls.isConnected),
  }
}
