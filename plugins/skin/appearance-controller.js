// Coordinates canvas appearance controls with the existing config and media controllers.
export function createSkinAppearanceController({
  window, document, ui, configController, mediaController,
  getSurfaceHost, getSurface, getShell, locationText,
  saveState, applyTokens, syncMedia, applySurfaceModes,
}) {
  const { Element } = window
  const PRESET_LABELS = { 'native-site': 'D 原生站点', 'balanced-glass': 'A 平衡玻璃', 'immersive-video': 'B 沉浸视频', 'static-readable': 'C 静态可读' }
  const sheetRefs = new WeakMap()
  function getSheetRefs(sheet) {
    if (!(sheet instanceof Element)) return null
    let refs = sheetRefs.get(sheet)
    if (!refs) {
      refs = {
        status: sheet.querySelector('[data-canvas-appearance-status]'),
        presets: [...sheet.querySelectorAll('[data-canvas-preset]')],
        backgrounds: [...sheet.querySelectorAll('[data-canvas-background]')],
        controls: [...sheet.querySelectorAll('[data-canvas-appearance]')],
        mediaInputs: [...sheet.querySelectorAll('[data-canvas-media-file]')],
        saveBtn: sheet.querySelector('[data-canvas-save-appearance]'),
        resetAppearanceBtn: sheet.querySelector('[data-canvas-reset-appearance]'),
        resetLayoutBtn: sheet.querySelector('[data-canvas-reset-layout]'),
      }
      sheetRefs.set(sheet, refs)
    }
    return refs
  }
  function canvasSyncAppearance(feedback = '') {
    if (!(getSurfaceHost() instanceof Element)) return
    const appearance = configController.effective?.appearance || {}
    const refs = getSheetRefs(getSurface('appearance-sheet'))
    if (refs) {
      const preset = configController.effective?.preset || 'balanced-glass'
      const nextStatus = feedback || `当前预设：${PRESET_LABELS[preset] || PRESET_LABELS['balanced-glass']}`
      if (refs.status && refs.status.textContent !== nextStatus) refs.status.textContent = nextStatus
      for (const btn of refs.presets) {
        const pressed = btn.getAttribute('data-canvas-preset') === preset ? 'true' : 'false'
        if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
      }
      const rawBg = String(appearance.background || 'static')
      const bgMode = rawBg === 'image' ? 'image' : rawBg === 'video' ? 'video' : 'original'
      for (const btn of refs.backgrounds) {
        const pressed = btn.getAttribute('data-canvas-background') === bgMode ? 'true' : 'false'
        if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
      }
      for (const input of refs.controls) {
        const key = input.getAttribute('data-canvas-appearance')
        if (!key || document.activeElement === input || appearance[key] == null) continue
        const val = String(appearance[key])
        if (input.value !== val) input.value = val
      }
    }
    const siteSummary = getSurface('site-card')?.querySelector('[data-canvas-site-summary]')
    if (siteSummary) {
      const text = `${configController.siteKey.replace(/^https?:\/\//, '')} · ${locationText()}`
      if (siteSummary.textContent !== text) siteSummary.textContent = text
    }
    const shell = getShell()
    if (shell) {
      const nextOpacity = String(appearance.opacity ?? .72)
      if (shell._lsbCanvasOpacity !== nextOpacity) {
        shell.style.setProperty('--lsb-canvas-current-opacity', nextOpacity)
        shell._lsbCanvasOpacity = nextOpacity
      }
    }
  }
  const refreshAll = () => { applyTokens(); canvasSyncAppearance(); syncMedia() }
  function canvasSaveAppearance() {
    if (!configController.state) return
    const refs = getSheetRefs(getSurface('appearance-sheet'))
    for (const input of refs?.controls || []) {
      const key = input.getAttribute('data-canvas-appearance')
      if (key && String(configController.effective?.appearance?.[key] ?? '') !== String(input.value ?? '')) {
        configController.setAppearance(key, input.value, { defer: true })
      }
    }
    saveState(); refreshAll(); canvasSyncAppearance('\u5916\u89c2\u5df2\u4fdd\u5b58')
  }
  async function canvasSaveMediaFile(kind, file) {
    if (!file || !ui.shellMedia?.validateMediaFile) return
    if (!ui.shellMedia.validateMediaFile(file, { kind }).ok) {
      ui.toast?.(kind === 'video' ? '视频文件超过 50MB 或类型不受支持' : kind === 'image' ? '图片文件超过 20MB 或类型不受支持' : '字体文件超过 10MB 或类型不受支持', { type: 'error' })
      return
    }
    try {
      const key = await mediaController.saveFile(kind, file)
      if (!configController.setMediaKey(kind, key)) return
      canvasSyncAppearance(); syncMedia()
      ui.toast?.('本地资源已保存并应用', { type: 'success' })
    } catch (error) { if (error?.name !== 'AbortError') ui.toast?.('本地资源保存失败，已保留当前外观', { type: 'error' }) }
  }
  function bindOnce(el, event, fn) {
    if (!el || el.dataset.canvasBound === '1') return
    el.dataset.canvasBound = '1'
    el.addEventListener(event, fn)
  }
  function bindAppearanceControls() {
    const sheet = getSurface('appearance-sheet')
    if (!(sheet instanceof Element) || sheet.dataset.appearanceControlsBound === '1') return
    sheet.dataset.appearanceControlsBound = '1'
    const refs = getSheetRefs(sheet)
    if (!refs) return
    for (const btn of refs.presets) bindOnce(btn, 'click', () => { if (configController.choosePreset(btn.getAttribute('data-canvas-preset'))) refreshAll() })
    for (const btn of refs.backgrounds) bindOnce(btn, 'click', () => { if (configController.setBackgroundMode(btn.getAttribute('data-canvas-background'))) { canvasSyncAppearance(); syncMedia() } })
    for (const input of refs.controls) bindOnce(input, input.type === 'range' ? 'input' : 'change', () => { if (configController.setAppearance(input.getAttribute('data-canvas-appearance'), input.value)) refreshAll() })
    for (const input of refs.mediaInputs) bindOnce(input, 'change', () => { void canvasSaveMediaFile(input.getAttribute('data-canvas-media-file'), input.files?.[0]).finally(() => { input.value = '' }) })
    bindOnce(refs.saveBtn, 'click', canvasSaveAppearance)
    bindOnce(refs.resetAppearanceBtn, 'click', () => { if (configController.resetAppearance()) refreshAll() })
    bindOnce(refs.resetLayoutBtn, 'click', () => { if (configController.resetLayout()) applySurfaceModes() })
  }
  return { sync: canvasSyncAppearance, bind: bindAppearanceControls }
}
