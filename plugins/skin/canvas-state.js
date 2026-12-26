export const CANVAS_STATE_VERSION = 2
export const CANVAS_STATE_KEY = 'canvas-state:v2'
export const CANVAS_WIDTH_CLASSES = ['wide', 'mid', 'narrow']

export const CANVAS_DEFAULT_APPEARANCE = Object.freeze({
  background: 'static', backgroundVideoUrl: '', backgroundVideoLocalKey: '', backgroundImageUrl: '', backgroundImageLocalKey: '',
  opacity: 0.72, blur: 18, fontFamily: '', fontUrl: '', fontLocalKey: '',
  fontSize: 14, textColor: '', panelColor: '', accentColor: '', radius: 16, motion: 'auto', transparency: 'auto',
})
export const CANVAS_DEFAULT_SURFACES = Object.freeze({ siteCard: { width: 360, height: 560 }, evidenceCard: { width: 420, height: 320 }, })

export const canvasFinite = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)

export function canvasCopy(value) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(canvasCopy)
  const out = {}
  for (const [k, v] of Object.entries(value)) out[k] = canvasCopy(v)
  return out
}

export function canvasMerge(left, right) {
  const a = left && typeof left === 'object' ? left : {}
  const b = right && typeof right === 'object' ? right : {}
  const out = canvasCopy(a)
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])
      ? canvasMerge(a[k], v) : canvasCopy(v)
  }
  return out
}

export const widthClass = (width) => { const n = canvasFinite(width, 0); return n >= 1100 ? 'wide' : n >= 700 ? 'mid' : 'narrow' }

export function siteKeyFromLocation(locationLike) {
  try {
    return (locationLike instanceof URL ? locationLike : new URL(String(locationLike?.href || locationLike || ''), 'https://linux.sb/')).origin
  } catch { return '' }
}

export function defaultCanvasState() {
  return {
    version: CANVAS_STATE_VERSION, enabled: true,
    global: {
      preset: 'balanced-glass', appearance: canvasCopy(CANVAS_DEFAULT_APPEARANCE),
      surfaceDefaults: canvasCopy(CANVAS_DEFAULT_SURFACES), layout: { wide: {}, mid: {}, narrow: {} },
    },
    sites: {}, legacyLayoutSnapshot: null,
  }
}

export function mergeCanvasState(globalState, siteOverride = {}) {
  const pick = (src) => { const s = src && typeof src === 'object' ? src : {}; return s.global && typeof s.global === 'object' ? s.global : s }
  const merged = canvasMerge(pick(globalState), pick(siteOverride))
  if (!merged.preset) merged.preset = 'balanced-glass'
  merged.appearance = canvasMerge(CANVAS_DEFAULT_APPEARANCE, merged.appearance)
  merged.surfaceDefaults = canvasMerge(CANVAS_DEFAULT_SURFACES, merged.surfaceDefaults)
  merged.layout = canvasMerge({ wide: {}, mid: {}, narrow: {} }, merged.layout)
  return merged
}

export function clampSurfaceRect(rect = {}, viewport = {}, minimum = {}) {
  const vw = Math.max(1, Math.round(canvasFinite(viewport.width, 1)))
  const vh = Math.max(1, Math.round(canvasFinite(viewport.height, 1)))
  const minW = Math.max(1, Math.round(canvasFinite(minimum.width, 240)))
  const minH = Math.max(1, Math.round(canvasFinite(minimum.height, 160)))
  const width = Math.min(vw, Math.max(minW, Math.round(canvasFinite(rect.width, minW))))
  const height = Math.min(vh, Math.max(minH, Math.round(canvasFinite(rect.height, minH))))
  return {
    x: Math.min(Math.max(0, Math.round(canvasFinite(rect.x, 0))), Math.max(0, vw - width)),
    y: Math.min(Math.max(0, Math.round(canvasFinite(rect.y, 0))), Math.max(0, vh - height)),
    width, height,
  }
}

export function migrateLegacySkinState(rawConfig = {}, mediaMeta = {}) {
  const raw = rawConfig && typeof rawConfig === 'object' ? rawConfig : {}
  const next = defaultCanvasState()
  next.enabled = raw.shell !== false
  const appearance = {}
  for (const key of ['backgroundVideoUrl', 'backgroundVideoLocalKey', 'backgroundImageUrl', 'backgroundImageLocalKey', 'fontUrl', 'fontLocalKey', 'fontFamily', 'textColor', 'panelColor', 'accentColor']) {
    if (raw[key]) appearance[key] = String(raw[key])
  }
  if (raw.baseFontSize != null) appearance.fontSize = canvasFinite(raw.baseFontSize, 14)
  if (raw.glassOpacity != null) appearance.opacity = canvasFinite(raw.glassOpacity, 0.72)
  if (raw.glassBlur != null) appearance.blur = canvasFinite(raw.glassBlur, 18)
  if (raw.backgroundVideoEnabled === true) appearance.background = 'video'
  else if (raw.backgroundImageUrl || raw.backgroundImageLocalKey) appearance.background = 'image'
  if (Object.keys(appearance).length) next.global.appearance = canvasMerge(next.global.appearance, appearance)
  if (mediaMeta && typeof mediaMeta === 'object') {
    next.global.appearance = canvasMerge(next.global.appearance, {
      ...(mediaMeta.videoId || mediaMeta.videoKey ? { backgroundVideoLocalKey: mediaMeta.videoId || mediaMeta.videoKey } : {}),
      ...(mediaMeta.fontId || mediaMeta.fontKey ? { fontLocalKey: mediaMeta.fontId || mediaMeta.fontKey } : {}),
    })
  }
  next.legacyLayoutSnapshot = {
    version: 1, shell: raw.shell, layoutMode: raw.layoutMode, header: raw.header, rail: raw.rail, aside: raw.aside,
    wallpaperUrl: raw.wallpaperUrl, backgroundVideoUrl: raw.backgroundVideoUrl, backgroundVideoLocalKey: raw.backgroundVideoLocalKey,
    backgroundImageUrl: raw.backgroundImageUrl, backgroundImageLocalKey: raw.backgroundImageLocalKey,
    fontFamily: raw.fontFamily, fontUrl: raw.fontUrl, fontLocalKey: raw.fontLocalKey, glassOpacity: raw.glassOpacity, glassBlur: raw.glassBlur,
  }
  return next
}

export function resolveSurfaceMode(widthValue, surfaceKind = '') {
  const bucket = CANVAS_WIDTH_CLASSES.includes(widthValue) ? widthValue : 'wide'
  const kind = String(surfaceKind || '')
  if (kind === 'top-status' || kind === 'tool-capsule') return 'fixed'
  if (bucket === 'wide') return kind === 'site-card' ? 'rail' : kind.endsWith('sheet') ? 'sheet' : 'floating'
  return bucket === 'mid' ? 'sheet' : 'fullscreen'
}
