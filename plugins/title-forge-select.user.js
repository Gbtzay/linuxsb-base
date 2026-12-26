// ==UserScript==
// @name         LSB·熔炼材料筛选
// @namespace    https://linux.sb/
// @version      1.0.0
// @description  称号熔炼页增强：一键全选材料、排除 SSR、默认排除 R 级“反贼”，并恢复本地保存的勾选状态。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'title-forge-select', name: '熔炼材料筛选', version: '1.0.0',
    description: '熔炼页支持一键全选材料、排除 SSR、默认排除 R 级“反贼”，并在本地缓存中恢复勾选状态',
    author: 'you', requires: { base: '^2.4.2' }, permissions: ['read', 'storage', 'ui', 'events'],
  }

  const FORGE_PREFERENCES_KEY = 'forge-preferences', FORGE_PREFERENCES_VERSION = 1, FORGE_EXCLUSION_HINT_ID = 'lsb-title-forge-exclusion-hint'
  const toDocument = (input) => (typeof input === 'string' ? new DOMParser().parseFromString(input, 'text/html') : input?.querySelectorAll ? input : document)
  const textOf = (el) => (el?.textContent || '').trim()
  const classRarity = (el) => (String(el?.className || '').match(/(?:^|\s)gacha-(?:title|pool-rarity)-(ur|ssr|sr|r|n)(?:\s|$)/i)?.[1] || '').toUpperCase()
  const keyOf = (name, rarity) => `${name}@${rarity || ''}`
  const isForgeRogueR = (meta) => meta?.rarity === 'R' && String(meta?.name || '').replace(/\s+/g, '') === '反贼'
  const forgeMaterialLocked = (input) => input.matches(':disabled') || !!input.closest('[aria-disabled="true" i]')

  function titleParts(el) {
    const badge = el?.matches?.('.gacha-title-badge') ? el : el?.querySelector?.('.gacha-title-badge')
    const name = textOf(badge?.querySelector?.('.gacha-title-name')) || textOf(el?.querySelector?.('.gacha-title-name')) || ''
    const rarity = (textOf(badge?.querySelector?.('.gacha-title-rarity')) || textOf(el?.querySelector?.('.gacha-title-rarity')) || classRarity(badge) || classRarity(el)).toUpperCase()
    return { name, rarity }
  }

  function normalizeForgePreferences(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}, selection = {}
    if (src.selection && typeof src.selection === 'object') {
      for (const [k, v] of Object.entries(src.selection)) if (k && typeof v === 'boolean') selection[k] = v
    }
    const excludedTitles = [...new Set((Array.isArray(src.excludedTitles) ? src.excludedTitles : []).map((k) => String(k || '').trim()).filter(Boolean))]
    return { version: FORGE_PREFERENCES_VERSION, selection, excludeSsr: src.excludeSsr === true, excludeRogueR: src.excludeRogueR !== false, excludedTitles }
  }

  const forgeMaterialHost = (input) =>
    input?.closest?.('[data-gacha-forge-material], .gacha-forge-select, [data-gacha-forge-item], [data-gacha-forge-title]') || input?.closest?.('label') || input?.parentElement || input

  function firstAttr(els, names) {
    for (const el of els) for (const n of names) { const v = el?.getAttribute?.(n); if (v != null && String(v).trim()) return String(v).trim() }
    return ''
  }

  function forgeMaterialMeta(input) {
    const host = forgeMaterialHost(input), els = [input, host], parts = titleParts(host)
    const rawText = textOf(host).replace(/\b(?:UR|SSR|SR|R|N)\b/gi, '').replace(/\b[\d,]+\s*\/\s*[\d,]+\b/g, '').replace(/[×x]\s*[\d,]+(?:\.\d+)?/gi, '').replace(/\s+/g, ' ').trim()
    const name = firstAttr(els, ['data-gacha-forge-title', 'data-title', 'data-title-name', 'data-name'])
      || textOf(host?.querySelector?.('[data-gacha-forge-title-name], .gacha-title-name')) || parts.name || rawText
    const rarity = (firstAttr(els, ['data-gacha-forge-rarity', 'data-rarity', 'data-title-rarity'])
      || textOf(host?.querySelector?.('[data-gacha-forge-title-rarity], .gacha-title-rarity')) || parts.rarity || textOf(host).match(/\b(UR|SSR|SR|R|N)\b/i)?.[1] || '').toUpperCase()
    const id = firstAttr(els, ['data-gacha-forge-title-id', 'data-title-id', 'data-gacha-title-id', 'data-id'])
    const fallbackName = name || id || input?.value || ''
    return { key: fallbackName ? keyOf(fallbackName, rarity) : '', name: fallbackName, rarity, id }
  }

  function isForgeMaterialInput(input) {
    if (!input || String(input.type || '').toLowerCase() !== 'checkbox') return false
    return !!(input.matches?.('[data-gacha-forge-rarity], [data-gacha-forge-material], [data-gacha-forge-title]')
      || input.closest?.('.gacha-forge-select, [data-gacha-forge-item], [data-gacha-forge-material]'))
  }

  const INPUT_SELECTORS = [
    'input[type="checkbox"][data-gacha-forge-rarity]', '[data-gacha-forge-material] input[type="checkbox"]',
    '[data-gacha-forge-title] input[type="checkbox"]', '.gacha-forge-select input[type="checkbox"]', '[data-gacha-forge-item] input[type="checkbox"]',
  ]
  function findForgeMaterialInputs(input = document) {
    const root = toDocument(input), seen = new Set(), nodes = []
    for (const sel of INPUT_SELECTORS) {
      for (const el of root.querySelectorAll?.(sel) || []) {
        if (seen.has(el) || !isForgeMaterialInput(el) || el.closest?.('[data-lsb-forge-controls]')) continue
        seen.add(el); nodes.push(el)
      }
    }
    return nodes
  }

  function readForgeSelection(inputs = [], previous = {}) {
    const retained = { ...previous }, selection = {}
    for (const input of inputs || []) {
      const meta = forgeMaterialMeta(input)
      if (!meta.key) continue
      if (forgeMaterialLocked(input)) delete retained[meta.key]
      else selection[meta.key] = !!input.checked
    }
    return { ...retained, ...selection }
  }

  function forgeExcluded(meta, prefs) {
    return (prefs?.excludeSsr && meta.rarity === 'SSR') || (prefs?.excludeRogueR && isForgeRogueR(meta)) || (prefs?.excludedTitles || []).includes(meta.key)
  }

  function markForgeExcluded(input, excluded) {
    input.toggleAttribute('data-lsb-forge-excluded', excluded)
    const descs = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
    if (descs.includes(FORGE_EXCLUSION_HINT_ID) === excluded) return
    const next = excluded ? [...descs, FORGE_EXCLUSION_HINT_ID] : descs.filter((id) => id !== FORGE_EXCLUSION_HINT_ID)
    if (next.length) input.setAttribute('aria-describedby', next.join(' '))
    else input.removeAttribute('aria-describedby')
  }

  function applyForgeSelection(inputs = [], preferences = {}, { dispatch = false, selectAll = false } = {}) {
    const norm = normalizeForgePreferences(preferences)
    for (const input of inputs || []) {
      const meta = forgeMaterialMeta(input)
      if (!meta.key) continue
      const locked = forgeMaterialLocked(input), excluded = !locked && forgeExcluded(meta, norm)
      markForgeExcluded(input, excluded)
      if (locked) continue
      const checked = (selectAll || (norm.selection[meta.key] ?? input.checked)) && !excluded
      if (input.checked === checked) continue
      input.checked = checked
      if (dispatch) input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    return readForgeSelection(inputs)
  }
  const selectAllForgeMaterials = (inputs = [], prefs = {}, { dispatch = false } = {}) => applyForgeSelection(inputs, prefs, { dispatch, selectAll: true })

  function setup(api) {
    let prefs = normalizeForgePreferences(api.store.get(FORGE_PREFERENCES_KEY, null))
    let controls = null, mount = null, syncTimer = null

    const active = () => api.page?.type === 'gacha_forge'
    const mountFor = (inputs) => inputs[0]?.closest?.('form') || document.querySelector('[data-gacha-forge-page], .gacha-forge-page, .gacha-center-page') || inputs[0]?.parentElement || document.body
    const save = (inputs) => {
      prefs = normalizeForgePreferences({ ...prefs, selection: readForgeSelection(inputs, prefs.selection) })
      api.store.set(FORGE_PREFERENCES_KEY, prefs)
      return prefs
    }
    const updateSummary = (inputs) => {
      const el = controls?.querySelector?.('[data-lsb-forge-selection-count]')
      if (el) el.textContent = `已选 ${(inputs || []).reduce((n, i) => n + (i.checked && !forgeMaterialLocked(i) ? 1 : 0), 0)} 项`
    }
    const collectExcluded = (inputs) => {
      const set = new Set(prefs.excludedTitles)
      for (const input of inputs) {
        const meta = forgeMaterialMeta(input)
        if (!meta.key) continue
        if ((prefs.excludeSsr && meta.rarity === 'SSR') || (prefs.excludeRogueR && isForgeRogueR(meta))) set.add(meta.key)
      }
      prefs = normalizeForgePreferences({ ...prefs, excludedTitles: [...set] })
    }
    const removeControls = () => {
      if (controls) for (const el of document.querySelectorAll('[data-lsb-forge-excluded]')) markForgeExcluded(el, false)
      controls?.remove?.(); controls = null; mount = null
    }

    function createControls(host) {
      const el = document.createElement('div')
      el.className = 'lsb-title-forge-controls'; el.setAttribute('data-lsb-forge-controls', '')
      el.innerHTML =
        '<button type="button" class="lsb-btn" data-lsb-forge-select-all>全选材料</button>' +
        '<label class="lsb-title-forge-exclude"><input type="checkbox" data-lsb-forge-exclude-ssr> 排除 SSR</label>' +
        '<label class="lsb-title-forge-exclude"><input type="checkbox" data-lsb-forge-exclude-rogue-r> 排除 R 级反贼</label>' +
        `<span hidden id="${FORGE_EXCLUSION_HINT_ID}">此材料已被熔炼筛选排除，取消对应筛选后即可选择。</span>` +
        '<span class="lsb-title-forge-selection-count" data-lsb-forge-selection-count></span>'
      host.insertBefore(el, host.firstChild)
      el.querySelector('[data-lsb-forge-exclude-ssr]').checked = prefs.excludeSsr
      el.querySelector('[data-lsb-forge-exclude-rogue-r]').checked = prefs.excludeRogueR

      el.querySelector('[data-lsb-forge-select-all]').addEventListener('click', (e) => {
        e.preventDefault()
        const inputs = findForgeMaterialInputs(document)
        if (!inputs.length) return
        collectExcluded(inputs)
        selectAllForgeMaterials(inputs, prefs, { dispatch: true })
        save(inputs); updateSummary(inputs)
      })
      const bindExclude = (sel, key, matchFn, clearKeyFn) => {
        el.querySelector(sel).addEventListener('change', (e) => {
          const inputs = findForgeMaterialInputs(document), checked = !!e.currentTarget.checked, set = new Set(prefs.excludedTitles)
          if (!checked && clearKeyFn) for (const k of set) if (clearKeyFn(k)) set.delete(k)
          for (const input of inputs) {
            const meta = forgeMaterialMeta(input)
            if (!meta.key || !matchFn(meta)) continue
            if (checked) set.add(meta.key)
            else set.delete(meta.key)
          }
          prefs = normalizeForgePreferences({ ...prefs, [key]: checked, excludedTitles: [...set] })
          applyForgeSelection(inputs, prefs, { dispatch: true })
          save(inputs); updateSummary(inputs)
        })
      }
      bindExclude('[data-lsb-forge-exclude-rogue-r]', 'excludeRogueR', isForgeRogueR)
      bindExclude('[data-lsb-forge-exclude-ssr]', 'excludeSsr', (m) => m.rarity === 'SSR', (k) => String(k).endsWith('@SSR'))
      return el
    }

    function sync() {
      syncTimer = null
      if (!active()) { removeControls(); return }
      const inputs = findForgeMaterialInputs(document)
      if (!inputs.length) { removeControls(); return }
      const target = mountFor(inputs)
      if (!target) return
      if (!controls || mount !== target || !controls.isConnected) { removeControls(); mount = target; controls = createControls(target) }
      collectExcluded(inputs)
      applyForgeSelection(inputs, prefs, { dispatch: true })
      save(inputs)
      const exSsr = controls.querySelector('[data-lsb-forge-exclude-ssr]')
      if (exSsr) exSsr.checked = prefs.excludeSsr
      const exRogue = controls.querySelector('[data-lsb-forge-exclude-rogue-r]')
      if (exRogue) exRogue.checked = prefs.excludeRogueR
      updateSummary(inputs)
    }
    const scheduleSync = () => { if ((active() || controls) && syncTimer == null) syncTimer = setTimeout(sync, 0) }

    const style = document.createElement('style')
    style.id = 'lsb-title-forge-select-style'
    style.textContent =
      '.lsb-title-forge-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px;padding:8px 10px;border:1px solid var(--line-soft,#eee);border-radius:7px;background:var(--panel,var(--bg,#fafafa));color:var(--text,#222);font-size:13px}' +
      '.lsb-title-forge-controls button{margin:0}.lsb-title-forge-exclude{display:inline-flex;align-items:center;gap:5px}' +
      '.lsb-title-forge-selection-count{color:var(--text-muted,var(--muted,#777));font-size:12px}[data-lsb-forge-excluded]{opacity:.5;cursor:not-allowed}'
    ;(document.head || document.documentElement).appendChild(style)

    api.on('route:changed', scheduleSync)
    api.on('dom:changed', scheduleSync)
    const onClick = (e) => { if (active() && e.target.matches?.('[data-lsb-forge-excluded]')) { e.preventDefault(); e.stopImmediatePropagation() } }
    const onChange = (e) => { if (!active() || !isForgeMaterialInput(e.target)) return; const inputs = findForgeMaterialInputs(document); save(inputs); updateSummary(inputs) }
    document.addEventListener('click', onClick, true)
    document.addEventListener('change', onChange)
    api.onDispose(() => {
      if (syncTimer != null) clearTimeout(syncTimer); syncTimer = null
      document.removeEventListener('click', onClick, true); document.removeEventListener('change', onChange)
      style.remove(); removeControls()
    })
    sync()

    api.handle('title-forge-select:debug', () => ({
      keyOf, normalizeForgePreferences, forgeMaterialMeta, findForgeMaterialInputs, readForgeSelection, applyForgeSelection, selectAllForgeMaterials,
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
