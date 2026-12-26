/** 受限的氢壳令牌模型；不接受任意 CSS 文本。 */

const COLOR_RE = /^(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\(\s*[\d.%\s,+-]+\))$/i
const FONT_RE = /^(?=[^;\r\n]*[\p{L}\p{N}])[\p{L}\p{N}\s"'_,.+-]{1,160}$/u
const DENSITIES = new Set(['舒适', '紧凑'])

export const TOKEN_SCHEMA = Object.freeze({
  baseFontSize: { css: '--lsb-shell-font-size', kind: 'length', min: 12, max: 32 },
  fontFamily: { css: '--lsb-shell-font-family', kind: 'font' },
  textColor: { css: '--lsb-shell-text', kind: 'color' },
  panelColor: { css: '--lsb-shell-panel', kind: 'color' },
  accentColor: { css: '--lsb-shell-accent', kind: 'color' },
  glassOpacity: { css: '--lsb-shell-glass-opacity', kind: 'number', min: 0.35, max: 1 },
  glassBlur: { css: '--lsb-shell-glass-blur', kind: 'length', min: 0, max: 32 },
  density: { css: '--lsb-shell-density', kind: 'density' },
})

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null }
const clamp = (v, min, max) => Math.min(Math.max(v, min), max)
const cleanStr = (v, max = 160) => { const s = String(v ?? '').trim(); return s && s.length <= max ? s : null }

export function sanitizeTokenValue(name, value) {
  const spec = TOKEN_SCHEMA[name]
  if (!spec || value == null || value === '') return null
  if (spec.kind === 'length') {
    const n = num(String(value).replace(/px$/i, ''))
    return n == null ? null : `${Math.round(clamp(n, spec.min, spec.max) * 10) / 10}px`
  }
  if (spec.kind === 'number') {
    const n = num(value)
    return n == null ? null : String(Math.round(clamp(n, spec.min, spec.max) * 100) / 100)
  }
  if (spec.kind === 'color') { const s = cleanStr(value, 80); return s && COLOR_RE.test(s) ? s : null }
  if (spec.kind === 'font') { const s = cleanStr(value); return s && FONT_RE.test(s) && !/(?:url|expression|var\s*\()/i.test(s) ? s : null }
  if (spec.kind === 'density') return DENSITIES.has(String(value)) ? String(value) : null
  return null
}

export function mergeShellTokens(globalTokens = {}, overrides = {}) {
  const result = {}
  for (const name of Object.keys(TOKEN_SCHEMA)) {
    result[name] = sanitizeTokenValue(name, overrides?.[name]) ?? sanitizeTokenValue(name, globalTokens?.[name]) ?? null
  }
  return result
}

export function tokenCss(tokens = {}) {
  const out = []
  for (const [name, spec] of Object.entries(TOKEN_SCHEMA)) {
    const v = sanitizeTokenValue(name, tokens?.[name])
    if (v != null) out.push(`${spec.css}:${v}`)
  }
  return out.join(';')
}

export function moduleInspectorModel(layout = {}, id = '') {
  const state = layout?.windows?.[id] && typeof layout.windows[id] === 'object' ? layout.windows[id] : {}
  const overrides = state.overrides && typeof state.overrides === 'object' ? state.overrides : {}
  const values = {}, inherited = {}
  for (const name of Object.keys(TOKEN_SCHEMA)) {
    const v = sanitizeTokenValue(name, overrides[name])
    values[name] = v
    inherited[name] = v == null
  }
  return {
    id: String(id || ''), values, inherited, visible: state.visible !== false, collapsed: state.collapsed === true,
    rect: { x: Number(state.x) || 0, y: Number(state.y) || 0, width: Number(state.width) || 0, height: Number(state.height) || 0 },
  }
}
