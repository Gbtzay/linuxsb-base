/** Owns skin configuration and persisted canvas preferences; no DOM or resources. */
export function createSkinConfigController({ getConfig, saveConfig, store, getLocation, getViewport, stateApi, sanitizeTokenValue, isHttpsUrl }) {
  const { CANVAS_STATE_KEY, CANVAS_STATE_VERSION, CANVAS_WIDTH_CLASSES, CANVAS_DEFAULT_APPEARANCE, defaultCanvasState, migrateLegacySkinState, canvasMerge, canvasCopy, mergeCanvasState, siteKeyFromLocation, widthClass } = stateApi
  const CLEAR_BG = { backgroundVideoUrl: '', backgroundVideoLocalKey: '', backgroundImageUrl: '', backgroundImageLocalKey: '' }
  const CLEAR_COLORS = { textColor: '', panelColor: '', accentColor: '' }
  const PRESETS = {
    'native-site': { opacity: 1, blur: 0, background: 'static', ...CLEAR_BG, fontFamily: '', fontUrl: '', fontLocalKey: '', fontSize: 14, ...CLEAR_COLORS, radius: 16, motion: 'auto', transparency: 'reduced' },
    'balanced-glass': { opacity: .72, blur: 18, background: 'static', ...CLEAR_BG, ...CLEAR_COLORS, motion: 'auto', transparency: 'auto' },
    'immersive-video': { opacity: .56, blur: 22, background: 'video', ...CLEAR_BG, ...CLEAR_COLORS, motion: 'auto', transparency: 'auto' },
    'static-readable': { opacity: .94, blur: 0, background: 'static', ...CLEAR_BG, ...CLEAR_COLORS, motion: 'reduced', transparency: 'reduced' },
  }
  const BOUNDS = { opacity: [.35, 1], blur: [0, 32], fontSize: [12, 32], radius: [8, 32] }
  let cfg = getConfig()
  const effectiveUiMode = () => (cfg?.uiMode === 'ios27' ? 'ios27' : 'legacy')
  try {
    if (store.get('topicSpaNewWorldDefaultMigrationV1') !== true) {
      saveConfig({ topicSpa: true })
      cfg = { ...cfg, topicSpa: true }
      store.set('topicSpaNewWorldDefaultMigrationV1', true)
    }
  } catch { /* keep resolved config */ }
  let canvasState = null
  let canvasEffective = null
  let canvasSiteKey = siteKeyFromLocation(getLocation())
  let canvasWidthClass = widthClass(getViewport().width)
  const saveCanvasState = () => { if (canvasState) try { store.set(CANVAS_STATE_KEY, canvasCopy(canvasState)) } catch { /* non-fatal */ } }
  const syncEffective = () => { canvasEffective = mergeCanvasState(canvasState, canvasState.sites?.[canvasSiteKey] || {}) }
  function readCanvasState() {
    let stored = null
    try { stored = store.get(CANVAS_STATE_KEY, null) } catch { stored = null }
    if (!stored || typeof stored !== 'object' || Number(stored.version) !== CANVAS_STATE_VERSION) {
      canvasState = migrateLegacySkinState(cfg)
      saveCanvasState()
    } else {
      canvasState = canvasMerge(defaultCanvasState(), stored)
      canvasState.version = CANVAS_STATE_VERSION
      canvasState.sites = stored.sites && typeof stored.sites === 'object' ? canvasCopy(stored.sites) : {}
    }
    canvasSiteKey = siteKeyFromLocation(getLocation())
    canvasWidthClass = widthClass(getViewport().width)
    syncEffective()
    return canvasEffective
  }
  function refreshContext() {
    canvasSiteKey = siteKeyFromLocation(getLocation())
    canvasWidthClass = widthClass(getViewport().width)
    if (canvasState) syncEffective()
  }
  function patchSiteAppearance(appearancePatch, defer = false) {
    canvasState.sites[canvasSiteKey] = canvasMerge(canvasState.sites[canvasSiteKey] || {}, { appearance: appearancePatch })
    syncEffective()
    if (!defer) saveCanvasState()
    return true
  }
  function deleteSiteKey(field) {
    const site = canvasState.sites?.[canvasSiteKey]
    if (site?.[field]) { const next = { ...site }; delete next[field]; canvasState.sites[canvasSiteKey] = next }
  }
  function tokenValues() {
    const a = canvasEffective?.appearance || {}
    return {
      baseFontSize: a.fontSize ?? cfg.baseFontSize, fontFamily: a.fontFamily || cfg.fontFamily,
      textColor: a.textColor, panelColor: a.panelColor, accentColor: a.accentColor,
      glassOpacity: a.opacity ?? (cfg.glass ? (cfg.glassOpacity ?? 0.72) : 0.72),
      glassBlur: a.blur ?? (cfg.glass ? (cfg.glassBlur ?? 18) : 18), density: cfg.density,
    }
  }
  function canvasSetAppearance(name, value, options = {}) {
    const key = String(name || '')
    if (!CANVAS_DEFAULT_APPEARANCE.hasOwnProperty(key) || !canvasState) return false
    let next = value
    if (BOUNDS[key]) {
      const n = Number(value)
      if (!Number.isFinite(n)) return false
      next = Math.min(BOUNDS[key][1], Math.max(BOUNDS[key][0], n))
    } else if (['textColor', 'panelColor', 'accentColor'].includes(key)) {
      const text = String(value || '').trim()
      if (text && !sanitizeTokenValue(key, text)) return false
      next = text
    } else if (key === 'fontFamily') {
      if (value && !sanitizeTokenValue('fontFamily', value)) return false
      next = value ? String(value) : ''
    } else if (['backgroundVideoUrl', 'backgroundImageUrl', 'fontUrl'].includes(key)) {
      if (value && !isHttpsUrl(value)) return false
      next = String(value || '').trim()
    }
    const patch = { [key]: next }
    if (key === 'backgroundVideoUrl') Object.assign(patch, next ? { background: 'video', backgroundImageUrl: '', backgroundImageLocalKey: '' } : { background: 'static' })
    if (key === 'backgroundImageUrl') Object.assign(patch, next ? { background: 'image', backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : { background: 'static' })
    return patchSiteAppearance(patch, options.defer)
  }
  function canvasSetBackgroundMode(mode) {
    if (!canvasState) return false
    const nextMode = ['image', 'video'].includes(String(mode)) ? String(mode) : 'static'
    return patchSiteAppearance({
      background: nextMode,
      ...(nextMode !== 'image' ? { backgroundImageUrl: '', backgroundImageLocalKey: '' } : {}),
      ...(nextMode !== 'video' ? { backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : {}),
    })
  }
  function canvasChoosePreset(preset) {
    if (!canvasState || !PRESETS[preset]) return false
    deleteSiteKey('appearance')
    canvasState.global = canvasMerge(canvasState.global, { preset, appearance: PRESETS[preset] })
    syncEffective(); saveCanvasState()
    return true
  }
  function canvasResetAppearance() {
    if (!canvasState) return false
    deleteSiteKey('appearance')
    canvasState.global = canvasMerge(canvasState.global, { preset: 'balanced-glass', appearance: canvasCopy(CANVAS_DEFAULT_APPEARANCE) })
    syncEffective(); saveCanvasState()
    return true
  }
  function canvasResetLayout() {
    if (!canvasState) return false
    deleteSiteKey('layout')
    syncEffective(); saveCanvasState()
    return true
  }
  function canvasPersistSurfaceRect(id, rect) {
    if (!canvasState || !canvasSiteKey || !CANVAS_WIDTH_CLASSES.includes(canvasWidthClass)) return false
    const site = canvasState.sites[canvasSiteKey] || {}
    const layout = site.layout && typeof site.layout === 'object' ? site.layout : {}
    const bucket = layout[canvasWidthClass] && typeof layout[canvasWidthClass] === 'object' ? layout[canvasWidthClass] : {}
    canvasState.sites[canvasSiteKey] = canvasMerge(site, { layout: { [canvasWidthClass]: { ...bucket, [id]: canvasCopy(rect) } } })
    syncEffective(); saveCanvasState()
    return true
  }
  function setMediaKey(kind, key) {
    if (!canvasState) return false
    const field = kind === 'video' ? 'backgroundVideoLocalKey' : kind === 'image' ? 'backgroundImageLocalKey' : 'fontLocalKey'
    return patchSiteAppearance({
      [field]: key,
      ...(kind === 'video' ? { background: 'video', backgroundVideoUrl: '', backgroundImageUrl: '', backgroundImageLocalKey: '' } : {}),
      ...(kind === 'image' ? { background: 'image', backgroundImageUrl: '', backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : {}),
    })
  }
  function saveLegacyMedia(kind, key) {
    const configKey = kind === 'video' ? 'backgroundVideoLocalKey' : kind === 'image' ? 'backgroundImageLocalKey' : 'fontLocalKey'
    saveConfig({
      [configKey]: key,
      ...(kind === 'video' ? { backgroundVideoEnabled: true, backgroundVideoUrl: '', backgroundImageUrl: '', backgroundImageLocalKey: '' } : {}),
      ...(kind === 'image' ? { backgroundVideoEnabled: false, backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : {}),
    })
    return (cfg = getConfig())
  }
  return {
    reload: () => (cfg = getConfig()), read: readCanvasState, save: saveCanvasState, refreshContext, effectiveUiMode, tokenValues,
    setAppearance: canvasSetAppearance, setBackgroundMode: canvasSetBackgroundMode, setMediaKey,
    choosePreset: canvasChoosePreset, resetAppearance: canvasResetAppearance,
    resetLayout: canvasResetLayout, persistSurfaceRect: canvasPersistSurfaceRect, saveLegacyMedia,
    get config() { return cfg }, get state() { return canvasState }, get effective() { return canvasEffective },
    get siteKey() { return canvasSiteKey }, get widthClass() { return canvasWidthClass },
  }
}
