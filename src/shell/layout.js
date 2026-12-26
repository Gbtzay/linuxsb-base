export const GRID = 12
export const SNAP_THRESHOLD = 12
export const WINDOW_LIMIT = 12
export const LAYOUT_VERSION = 1

const DEFAULT_MIN = Object.freeze({ width: 240, height: 160 })
const WORKSPACE_MARGIN = 12, WORKSPACE_GAP = 12, FREE_DRAG_SPACE = 96

const finite = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb)
const positive = (v, fb) => { const n = finite(v, fb); return n > 0 ? n : fb }
const integer = (v, fb = 0) => Math.round(finite(v, fb))
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi))
const validId = (id) => /^[a-z][a-z0-9-]{0,63}$/.test(String(id || ''))
const snapValue = (v, g) => Math.round(v / g) * g

function copy(v) {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(copy)
  const out = {}
  for (const [k, item] of Object.entries(v)) out[k] = copy(item)
  return out
}

const normalizeViewport = (vp = {}) => ({ width: Math.max(1, integer(vp.width, 1)), height: Math.max(1, integer(vp.height, 1)) })
const normalizeMin = (item = {}) => {
  const s = item.min || item.defaultRect || {}
  return { width: Math.max(1, integer(s.width, DEFAULT_MIN.width)), height: Math.max(1, integer(s.height, DEFAULT_MIN.height)) }
}

function normalizeRegistry(registry = []) {
  const seen = new Set()
  return (Array.isArray(registry) ? registry : []).map((item, index) => {
    const id = String(item?.id || '')
    if (!validId(id) || seen.has(id)) return null
    seen.add(id)
    const min = normalizeMin(item), dr = item?.defaultRect || {}
    return {
      ...item, id, order: finite(item?.order, index), min,
      defaultRect: { x: finite(dr.x, 0), y: finite(dr.y, 0), width: positive(dr.width, min.width), height: positive(dr.height, min.height) },
    }
  }).filter(Boolean).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).slice(0, WINDOW_LIMIT)
}

const boundsFor = (vp) => { const s = normalizeViewport(vp); return { x: 0, y: 0, width: s.width, height: s.height } }
const preferredWindowHeight = (item, b) => {
  const min = normalizeMin(item).height
  return clamp(positive(item?.defaultRect?.height, b.height), min, Math.max(min, b.height - WORKSPACE_MARGIN * 2 - FREE_DRAG_SPACE))
}

function rectFrom(raw, item, b) {
  const min = item?.min || DEFAULT_MIN, s = raw || item?.defaultRect || {}
  const minW = Math.min(min.width, b.width), minH = Math.min(min.height, b.height)
  const width = clamp(integer(s.width, item?.defaultRect?.width || minW), minW, b.width)
  const height = clamp(integer(s.height, item?.defaultRect?.height || minH), minH, b.height)
  return {
    x: clamp(integer(s.x, item?.defaultRect?.x || 0), b.x, b.x + b.width - width),
    y: clamp(integer(s.y, item?.defaultRect?.y || 0), b.y, b.y + b.height - height),
    width, height,
  }
}

export function widthBucket(width) {
  const n = finite(width)
  return n >= 1100 ? 'wide' : n >= 700 ? 'medium' : 'narrow'
}

export function layoutStorageKey(origin, bucket) {
  const safe = bucket === 'wide' || bucket === 'medium' || bucket === 'narrow' ? bucket : widthBucket(0)
  return `layout:v${LAYOUT_VERSION}:${encodeURIComponent(String(origin || ''))}:${safe}`
}

function arrangeRects(registry, viewport) {
  const b = boundsFor(viewport), visible = registry.filter((i) => i.visible !== false), result = {}
  if (!visible.length) return result
  const byId = new Map(visible.map((i) => [i.id, i]))
  const nav = byId.get('nav'), content = byId.get('content'), site = byId.get('site')
  const navW = nav ? clamp(integer(nav.defaultRect.width, 240), nav.min.width, b.width) : 0
  const siteW = site ? clamp(integer(site.defaultRect.width, 280), site.min.width, b.width) : 0
  const baseY = b.y + WORKSPACE_MARGIN, baseX = b.x + WORKSPACE_MARGIN, right = b.x + b.width - WORKSPACE_MARGIN
  if (nav) result.nav = { x: baseX, y: baseY, width: navW, height: preferredWindowHeight(nav, b) }
  const contentX = nav ? baseX + navW + WORKSPACE_GAP : baseX, siteX = site ? right - siteW : right
  const availW = Math.max(content?.min.width || DEFAULT_MIN.width, (site ? siteX - WORKSPACE_GAP : right) - contentX)
  if (content) result.content = { x: contentX, y: baseY, width: Math.min(availW, Math.max(content.min.width, site ? siteX - WORKSPACE_GAP - contentX : availW)), height: preferredWindowHeight(content, b) }
  if (site) result.site = { x: siteX, y: baseY, width: siteW, height: preferredWindowHeight(site, b) }
  let nextY = baseY + Math.min(Math.max(1, b.height - WORKSPACE_MARGIN * 2), 240) + WORKSPACE_GAP
  for (const item of visible.filter((i) => !['nav', 'content', 'site'].includes(i.id))) {
    const width = clamp(integer(item.defaultRect.width, Math.min(360, b.width - WORKSPACE_MARGIN * 2)), item.min.width, b.width)
    const height = clamp(integer(item.defaultRect.height, 240), item.min.height, b.height)
    const x = clamp(integer(item.defaultRect.x, baseX), b.x, b.x + b.width - width)
    const y = clamp(integer(item.defaultRect.y, nextY), b.y, b.y + b.height - height)
    result[item.id] = { x, y, width, height }
    nextY = y + height + WORKSPACE_GAP
  }
  return result
}

export function defaultShellLayout({ width, height, registry = [] } = {}) {
  const viewport = normalizeViewport({ width, height }), normalized = normalizeRegistry(registry)
  const rects = arrangeRects(normalized, viewport), b = boundsFor(viewport), windows = {}
  for (const item of normalized) {
    if (item.visible !== false && rects[item.id]) windows[item.id] = { ...rectFrom(rects[item.id], item, b), visible: true, collapsed: false, overrides: {} }
  }
  return { version: LAYOUT_VERSION, viewport, windows, zOrder: Object.keys(windows), updatedAt: 0 }
}

export function sanitizeShellLayout(raw, { width, height, registry = [] } = {}) {
  const viewport = normalizeViewport({ width, height }), normalized = normalizeRegistry(registry)
  const byId = new Map(normalized.map((i) => [i.id, i])), b = boundsFor(viewport), windows = {}
  for (const [id, st] of Object.entries(raw && typeof raw.windows === 'object' ? raw.windows : {})) {
    const item = byId.get(id)
    if (!item || item.visible === false) continue
    const s = st && typeof st === 'object' ? st : {}
    windows[id] = { ...rectFrom(s, item, b), visible: s.visible !== false, collapsed: s.collapsed === true, overrides: s.overrides && typeof s.overrides === 'object' ? copy(s.overrides) : {} }
  }
  const zOrder = []
  for (const id of Array.isArray(raw?.zOrder) ? raw.zOrder : []) if (Object.prototype.hasOwnProperty.call(windows, id) && !zOrder.includes(id)) zOrder.push(id)
  for (const id of Object.keys(windows)) if (!zOrder.includes(id) && windows[id].visible) zOrder.push(id)
  return { version: LAYOUT_VERSION, viewport, windows, zOrder, updatedAt: finite(raw?.updatedAt, 0), ...(raw?.compat && typeof raw.compat === 'object' ? { compat: copy(raw.compat) } : {}) }
}

export function arrangeShellWindows(layout, registry = [], viewport = {}) {
  const normalized = normalizeRegistry(registry), size = normalizeViewport(viewport)
  const clean = sanitizeShellLayout(layout, { ...size, registry: normalized })
  const defaults = defaultShellLayout({ ...size, registry: normalized }), windows = {}
  for (const item of normalized) {
    const fallback = defaults.windows[item.id], prev = clean.windows[item.id]
    if (fallback) windows[item.id] = { ...fallback, ...(prev ? { visible: prev.visible, collapsed: prev.collapsed, overrides: copy(prev.overrides) } : {}) }
  }
  return { ...defaults, windows, zOrder: Object.keys(windows), updatedAt: clean.updatedAt }
}

function candidatesFor(value, candidates, threshold) {
  let best = value, distance = threshold + 1
  for (const c of candidates) { const d = Math.abs(c - value); if (d <= threshold && d < distance) { best = c; distance = d } }
  return best
}

export function snapRect(rect, { bounds, others = [], grid = GRID, threshold = SNAP_THRESHOLD, min = DEFAULT_MIN } = {}) {
  const sb = { x: finite(bounds?.x, 0), y: finite(bounds?.y, 0), width: Math.max(1, finite(bounds?.width, 1)), height: Math.max(1, finite(bounds?.height, 1)) }
  const minW = Math.min(Math.max(1, integer(min.width, DEFAULT_MIN.width)), sb.width)
  const minH = Math.min(Math.max(1, integer(min.height, DEFAULT_MIN.height)), sb.height)
  const width = clamp(integer(rect?.width, minW), minW, sb.width)
  const height = clamp(integer(rect?.height, minH), minH, sb.height)
  const xC = [sb.x, sb.x + sb.width - width], yC = [sb.y, sb.y + sb.height - height]
  for (const o of Array.isArray(others) ? others : []) {
    if (!o || typeof o !== 'object') continue
    xC.push(finite(o.x, 0) - width, finite(o.x, 0) + finite(o.width, 0))
    yC.push(finite(o.y, 0) - height, finite(o.y, 0) + finite(o.height, 0))
  }
  return {
    x: clamp(candidatesFor(snapValue(finite(rect?.x, sb.x), grid), xC.map((c) => snapValue(c, grid)), threshold), sb.x, sb.x + sb.width - width),
    y: clamp(candidatesFor(snapValue(finite(rect?.y, sb.y), grid), yC.map((c) => snapValue(c, grid)), threshold), sb.y, sb.y + sb.height - height),
    width, height,
  }
}

export function migrateLegacyShellLayout({ viewport = {}, legacy = {}, registry = [] } = {}) {
  const size = normalizeViewport(viewport), normalized = normalizeRegistry(registry)
  const initial = defaultShellLayout({ ...size, registry: normalized }), b = boundsFor(size)
  const byId = new Map(normalized.map((i) => [i.id, i]))
  const rail = Math.max(0, finite(legacy.rail, 240)), aside = Math.max(0, finite(legacy.aside, 280))
  if (byId.has('nav')) initial.windows.nav = { ...initial.windows.nav, ...rectFrom({ x: WORKSPACE_MARGIN, y: WORKSPACE_MARGIN, width: rail, height: preferredWindowHeight(byId.get('nav'), b) }, byId.get('nav'), b) }
  if (byId.has('site')) initial.windows.site = { ...initial.windows.site, ...rectFrom({ x: b.width - aside - WORKSPACE_MARGIN, y: WORKSPACE_MARGIN, width: aside, height: preferredWindowHeight(byId.get('site'), b) }, byId.get('site'), b) }
  if (byId.has('content')) {
    const left = initial.windows.nav?.x + initial.windows.nav?.width + WORKSPACE_GAP || WORKSPACE_MARGIN
    const right = initial.windows.site?.x - WORKSPACE_GAP || b.width - WORKSPACE_MARGIN
    initial.windows.content = { ...initial.windows.content, ...rectFrom({ x: left, y: WORKSPACE_MARGIN, width: Math.max(1, right - left), height: preferredWindowHeight(byId.get('content'), b) }, byId.get('content'), b) }
  }
  initial.compat = { ...(initial.compat || {}), asideActiveId: validId(legacy.asideActiveId) ? String(legacy.asideActiveId) : 'site' }
  return initial
}
