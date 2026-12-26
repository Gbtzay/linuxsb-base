/**
 * Hardware-accelerated DPR <canvas> Chart Engine for linuxsb-extra.
 *
 * Supports:
 * - OHLCV K-line candlesticks + bottom volume histogram + SMA5/SMA20 + Bollinger Bands
 * - Multi-series line charts (4 market anchors / per-title hi-lo lines)
 * - Points-trend area/line charts with rolling average overlay
 *
 * Designed for <1ms per frame via batched path rendering, zero-allocation TypedArray
 * consumption, rAF coalescing, interactive hover crosshair + tooltip, zoom/pan,
 * and rich DOM data-* summary attributes for JSDOM/headless inspection.
 */

import { QUOTES_CONSTANTS, finiteNumber } from '../contracts.js'

const P2 = (n) => (n < 10 ? `0${n}` : `${n}`)

export function fmtPrice(v) {
  if (!Number.isFinite(v)) return '--'
  const abs = Math.abs(v)
  if (abs >= 10000) return `${Math.round(v)}`
  if (Number.isInteger(v)) return `${v}`
  if (abs >= 100) return v.toFixed(1).replace(/\.0$/, '')
  return v.toFixed(2).replace(/\.?0+$/, '')
}

export function fmtPct(v) {
  if (!Number.isFinite(v)) return '--'
  const pct = v * 100
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

export function fmtAxisTime(ts, rangeDays = 7) {
  if (!Number.isFinite(ts)) return ''
  const d = new Date(ts)
  if (rangeDays === 0) return `${P2(d.getHours())}:${P2(d.getMinutes())}`
  if (rangeDays <= 7) return `${d.getMonth() + 1}/${d.getDate()} ${P2(d.getHours())}:${P2(d.getMinutes())}`
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function fmtDateTime(ts) {
  if (!Number.isFinite(ts)) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${P2(d.getHours())}:${P2(d.getMinutes())}`
}

export function periodMsFor(rangeDays = 7, barMin = QUOTES_CONSTANTS.DEFAULT_BAR_MIN) {
  if (rangeDays === 0) return Math.max(1, Number(barMin) || 30) * 60e3
  if (rangeDays <= 7) return 4 * 3600e3
  if (rangeDays <= 30) return 24 * 3600e3
  return 3 * 24 * 3600e3
}

/**
 * Legacy-compatible multi-line candle hover tooltip formatter.
 * Preserves newline-separated 开/高/低/收 and conditional 均5/均20/上轨/下轨 lines.
 */
export function fmtBarTip(bar, rangeDays = 7, barMin = QUOTES_CONSTANTS.DEFAULT_BAR_MIN) {
  if (!bar) return ''
  const t = finiteNumber(bar.t ?? bar.ts, 0)
  const o = finiteNumber(bar.o ?? bar.open)
  const h = finiteNumber(bar.h ?? bar.high)
  const l = finiteNumber(bar.l ?? bar.low)
  const c = finiteNumber(bar.c ?? bar.close)
  const period = finiteNumber(bar.periodMs, periodMsFor(rangeDays, barMin))
  const d0 = new Date(t)
  const d1 = new Date(t + period)
  const head = rangeDays === 0
    ? `${d0.getMonth() + 1}/${d0.getDate()} ${P2(d0.getHours())}:${P2(d0.getMinutes())} ~ ${P2(d1.getHours())}:${P2(d1.getMinutes())}`
    : `${d0.getMonth() + 1}/${d0.getDate()} ${P2(d0.getHours())}:${P2(d0.getMinutes())}`
  const lines = [head]
  lines.push(`开 ${fmtPrice(o)}`)
  lines.push(`高 ${fmtPrice(h)}`)
  lines.push(`低 ${fmtPrice(l)}`)
  lines.push(`收 ${fmtPrice(c)}`)
  if (o != null && c != null) {
    const diff = c - o
    const sign = diff > 0 ? '+' : ''
    const pct = o !== 0 ? ` (${fmtPct(diff / o)})` : ''
    lines.push(`涨跌 ${sign}${fmtPrice(diff)}${pct}`)
  }
  const vol = finiteNumber(bar.v ?? bar.volume ?? bar.sold)
  const fills = finiteNumber(bar.fills)
  if (vol != null && vol > 0) {
    lines.push(fills != null && fills > 0 ? `估量 ${fmtPrice(vol)} 件 · ${fills} 笔` : `估量 ${fmtPrice(vol)}`)
  }
  const sma5 = finiteNumber(bar.sma5)
  const sma20 = finiteNumber(bar.sma20)
  const bbU = finiteNumber(bar.bbUpper)
  const bbL = finiteNumber(bar.bbLower)
  if (sma5 != null) lines.push(`均5 ${fmtPrice(sma5)}`)
  if (sma20 != null) lines.push(`均20 ${fmtPrice(sma20)}`)
  if (bbU != null) lines.push(`上轨 ${fmtPrice(bbU)}`)
  if (bbL != null) lines.push(`下轨 ${fmtPrice(bbL)}`)
  return lines.join('\n')
}

export function niceTicks(min, max, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (max <= min) return [min]
  const rawStep = (max - min) / Math.max(1, count)
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
  const start = Math.ceil(min / step) * step
  const ticks = []
  for (let v = start; v <= max + step * 1e-6 && ticks.length < count + 4; v += step) {
    ticks.push(Math.abs(v) < 1e-12 ? 0 : v)
  }
  return ticks.length ? ticks : [min, max]
}

/* ── Data Normalizers (Zero-copy for TypedArray Buffers) ─────────────────── */

function normalizeCandleSpec(spec) {
  const buf = spec.buffer || spec.candles
  if (buf && buf.ts instanceof Float64Array && buf.open instanceof Float64Array) {
    const length = Math.max(0, Math.min(buf.length | 0, buf.ts.length))
    return {
      kind: 'candles',
      length,
      periodMs: finiteNumber(spec.periodMs ?? buf.periodMs, periodMsFor(spec.rangeDays ?? 7, spec.barMin)),
      rangeDays: spec.rangeDays ?? 7,
      barMin: spec.barMin ?? QUOTES_CONSTANTS.DEFAULT_BAR_MIN,
      ts: buf.ts,
      open: buf.open,
      high: buf.high,
      low: buf.low,
      close: buf.close,
      volume: buf.volume || null,
      fills: buf.fills || null,
      sma5: spec.showOverlays === false ? null : (buf.sma5 || null),
      sma20: spec.showOverlays === false ? null : (buf.sma20 || null),
      bbUpper: spec.showOverlays === false ? null : (buf.bbUpper || null),
      bbLower: spec.showOverlays === false ? null : (buf.bbLower || null),
      emptyText: spec.emptyText || '暂无 K 线数据',
    }
  }
  const bars = Array.isArray(spec.bars) ? spec.bars : Array.isArray(buf) ? buf : []
  const overlays = Array.isArray(spec.overlays) ? spec.overlays : null
  const length = bars.length
  const ts = new Float64Array(length)
  const open = new Float64Array(length)
  const high = new Float64Array(length)
  const low = new Float64Array(length)
  const close = new Float64Array(length)
  const volume = new Float64Array(length)
  const fills = new Uint32Array(length)
  let hasOv = false
  const sma5 = new Float64Array(length)
  const sma20 = new Float64Array(length)
  const bbUpper = new Float64Array(length)
  const bbLower = new Float64Array(length)
  sma5.fill(NaN)
  sma20.fill(NaN)
  bbUpper.fill(NaN)
  bbLower.fill(NaN)
  for (let i = 0; i < length; i++) {
    const b = bars[i]
    ts[i] = Number(b.t ?? b.ts ?? 0)
    open[i] = Number(b.o ?? b.open ?? 0)
    high[i] = Number(b.h ?? b.high ?? 0)
    low[i] = Number(b.l ?? b.low ?? 0)
    close[i] = Number(b.c ?? b.close ?? 0)
    volume[i] = Number(b.v ?? b.volume ?? b.sold ?? 0) || 0
    fills[i] = Number(b.fills ?? 0) || 0
    const ov = overlays ? overlays[i] : b
    if (ov) {
      const s5 = finiteNumber(ov.sma5)
      const s20 = finiteNumber(ov.sma20)
      const bu = finiteNumber(ov.bbUpper)
      const bl = finiteNumber(ov.bbLower)
      if (s5 != null) { sma5[i] = s5; hasOv = true }
      if (s20 != null) { sma20[i] = s20; hasOv = true }
      if (bu != null) { bbUpper[i] = bu; hasOv = true }
      if (bl != null) { bbLower[i] = bl; hasOv = true }
    }
  }
  return {
    kind: 'candles',
    length,
    periodMs: finiteNumber(spec.periodMs, periodMsFor(spec.rangeDays ?? 7, spec.barMin)),
    rangeDays: spec.rangeDays ?? 7,
    barMin: spec.barMin ?? QUOTES_CONSTANTS.DEFAULT_BAR_MIN,
    ts,
    open,
    high,
    low,
    close,
    volume,
    fills,
    sma5: hasOv && spec.showOverlays !== false ? sma5 : null,
    sma20: hasOv && spec.showOverlays !== false ? sma20 : null,
    bbUpper: hasOv && spec.showOverlays !== false ? bbUpper : null,
    bbLower: hasOv && spec.showOverlays !== false ? bbLower : null,
    emptyText: spec.emptyText || '暂无 K 线数据',
  }
}

function normalizeLineSpec(spec) {
  let seriesList = []
  if (Array.isArray(spec.series) && spec.series.length) {
    seriesList = spec.series.map((s, idx) => {
      const len = s.length ?? (s.values?.length || 0)
      return {
        id: s.id || `s${idx}`,
        label: s.label || s.id || `系列 ${idx + 1}`,
        color: s.color || '#5eaaa0',
        ts: s.ts,
        values: s.values,
        length: len,
        dashed: !!s.dashed,
      }
    })
  } else if (Array.isArray(spec.points) && Array.isArray(spec.keys)) {
    const pts = spec.points
    const n = pts.length
    const sharedTs = new Float64Array(n)
    for (let i = 0; i < n; i++) sharedTs[i] = Number(pts[i]?.t ?? 0)
    seriesList = spec.keys.map((k) => {
      const vals = new Float64Array(n)
      for (let i = 0; i < n; i++) {
        const v = pts[i]?.[k.id]
        vals[i] = v == null ? NaN : Number(v)
      }
      return {
        id: k.id,
        label: k.label || k.id,
        color: k.color || '#5eaaa0',
        ts: sharedTs,
        values: vals,
        length: n,
        dashed: !!k.dashed,
      }
    })
  }
  let maxLen = 0
  for (let i = 0; i < seriesList.length; i++) {
    if (seriesList[i].length > maxLen) maxLen = seriesList[i].length
  }
  return {
    kind: 'line',
    series: seriesList,
    length: maxLen,
    rangeDays: spec.rangeDays ?? 7,
    emptyText: spec.emptyText || '数据不足，暂无法绘制折线',
  }
}

function normalizeAreaSpec(spec) {
  const buf = spec.buffer || spec.series
  let ts
  let values
  let delta = null
  let length = 0
  if (spec.ts instanceof Float64Array && (spec.values instanceof Float64Array || spec.points instanceof Float64Array)) {
    ts = spec.ts
    values = spec.values || spec.points
    delta = spec.delta instanceof Float64Array ? spec.delta : null
    length = Math.max(0, Math.min(spec.count ?? ts.length, ts.length, values.length))
  } else if (buf && buf.ts instanceof Float64Array && (buf.points instanceof Float64Array || buf.values instanceof Float64Array)) {
    const start = Math.max(0, spec.startIndex | 0)
    const rawLen = Math.max(0, buf.length | 0)
    const end = spec.endIndex != null ? Math.min(rawLen, spec.endIndex | 0) : rawLen
    const fullTs = buf.ts
    const fullVals = buf.points || buf.values
    const fullDelta = buf.delta || null
    length = Math.max(0, end - start)
    ts = start === 0 && end === fullTs.length ? fullTs : fullTs.subarray(start, end)
    values = start === 0 && end === fullVals.length ? fullVals : fullVals.subarray(start, end)
    if (fullDelta) delta = start === 0 && end === fullDelta.length ? fullDelta : fullDelta.subarray(start, end)
  } else {
    const rows = Array.isArray(spec.points) ? spec.points : Array.isArray(buf) ? buf : []
    length = rows.length
    ts = new Float64Array(length)
    values = new Float64Array(length)
    delta = new Float64Array(length)
    for (let i = 0; i < length; i++) {
      ts[i] = Number(rows[i]?.t ?? rows[i]?.ts ?? 0)
      values[i] = Number(rows[i]?.p ?? rows[i]?.value ?? rows[i]?.points ?? NaN)
      delta[i] = i > 0 && Number.isFinite(values[i]) && Number.isFinite(values[i - 1])
        ? values[i] - values[i - 1]
        : 0
    }
  }
  return {
    kind: 'area',
    length,
    ts,
    values,
    delta,
    sma: spec.sma || null,
    label: spec.label || '积分',
    unit: spec.unit ?? '积分',
    color: spec.color || null,
    rangeDays: spec.rangeDays ?? 90,
    emptyText: spec.emptyText || `至少两次快照后开始绘制（当前 ${length} 次）。`,
  }
}

/* ── Theme Color Resolution ──────────────────────────────────────────────── */

function readThemePalette(el, win) {
  let cs = null
  try {
    if (win?.getComputedStyle && el) cs = win.getComputedStyle(el)
  } catch { /* JSDOM or detached */ }
  const get = (prop, fallback) => {
    const v = cs?.getPropertyValue?.(prop)?.trim()
    return v || fallback
  }
  const docEl = el?.ownerDocument?.documentElement
  const darkAttr = docEl?.getAttribute?.('data-themes-color-mode') || docEl?.getAttribute?.('data-dark-mode-theme') || ''
  const isDark = darkAttr.toLowerCase() === 'dark'
  return {
    isDark,
    text: get('--lsb-shell-text', get('--text', isDark ? '#e6edf3' : '#222222')),
    muted: get('--text-muted', isDark ? '#9aa4b2' : '#777777'),
    brand: get('--brand', '#5eaaa0'),
    panel: get('--panel', isDark ? '#1c2026' : '#ffffff'),
    grid: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.09)',
    gridStrong: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.16)',
    crosshair: isDark ? 'rgba(255,255,255,0.38)' : 'rgba(15,23,42,0.34)',
    up: get('--lsb-extra-up', isDark ? '#f06a6a' : '#d94c4c'),
    down: get('--lsb-extra-down', isDark ? '#3dc49f' : '#2a9a7c'),
    flat: get('--lsb-extra-flat', '#8b8d9a'),
    sma5: get('--lsb-extra-sma5', '#6b8afd'),
    sma20: get('--lsb-extra-sma20', '#c9892e'),
    bb: get('--lsb-extra-bb', '#8b8d9a'),
    bbFill: isDark ? 'rgba(139,141,154,0.10)' : 'rgba(139,141,154,0.08)',
    upVol: isDark ? 'rgba(240,106,106,0.34)' : 'rgba(217,76,76,0.30)',
    downVol: isDark ? 'rgba(61,196,159,0.34)' : 'rgba(42,154,124,0.30)',
    flatVol: isDark ? 'rgba(139,141,154,0.30)' : 'rgba(139,141,154,0.28)',
  }
}

/* ── DPR Canvas Chart Engine ─────────────────────────────────────────────── */

let chartUidSeq = 0

export class CanvasChart {
  constructor(host, options = {}) {
    if (!host) throw new Error('CanvasChart requires a host element')
    this.host = host
    this.doc = options.doc || host.ownerDocument || globalThis.document
    this.win = options.win || this.doc?.defaultView || globalThis.window
    this.scheduler = options.scheduler || null
    this.onHeightChange = typeof options.onHeightChange === 'function' ? options.onHeightChange : null
    this.id = `extra-chart-${++chartUidSeq}`
    this.disposed = false

    this._data = null
    this._width = Math.max(240, finiteNumber(options.width, 640))
    this._height = Math.max(160, finiteNumber(options.height, 320))
    this._dpr = 1
    this._backingW = 0
    this._backingH = 0
    this._padding = { l: 54, r: 14, t: 14, b: 28 }

    // View window for zoom/pan in index space [start, end)
    this._viewStart = 0
    this._viewEnd = 0
    this._isZoomed = false

    // Hover & drag-pan state
    this._hoverIdx = -1
    this._hoverX = 0
    this._hoverY = 0
    this._panDrag = null
    this._lastRenderMs = 0
    this._lastSummary = {
      kind: 'empty',
      count: 0,
      seriesCount: 0,
      minPrice: NaN,
      maxPrice: NaN,
      lastOpen: NaN,
      lastClose: NaN,
      lastHigh: NaN,
      lastLow: NaN,
      hasVolume: false,
      hasOverlays: false,
    }
    this._rafId = null
    this._resizeObs = null
    this._resizeDebounce = null
    this._ctx = null
    this._ctxResolved = false
    this._paletteCache = null
    this._paletteThemeKey = ''

    this._mountDom(options)
    this._bindEvents()
  }

  _resolveContext2d() {
    if (this._ctxResolved) return this._ctx
    this._ctxResolved = true
    const fn = this.canvas?.getContext
    if (typeof fn !== 'function') {
      this._ctx = null
      return null
    }
    const ua = String(this.win?.navigator?.userAgent || '')
    if (/\bjsdom\b/i.test(ua)) {
      let src = ''
      try { src = Function.prototype.toString.call(fn) } catch { src = '' }
      if (src.includes('implSymbol')) {
        // Unmocked JSDOM WebIDL stub emits noisy stderr; skip cleanly while still updating DOM data-* metadata.
        this._ctx = null
        return null
      }
    }
    try {
      this._ctx = fn.call(this.canvas, '2d') || null
    } catch {
      this._ctx = null
    }
    return this._ctx
  }

  _getThemePalette() {
    const docEl = this.doc?.documentElement
    const themeKey = `${docEl?.getAttribute?.('data-themes-color-mode') || ''}|${docEl?.getAttribute?.('data-dark-mode-theme') || ''}`
    if (this._paletteCache && this._paletteThemeKey === themeKey) return this._paletteCache
    this._paletteThemeKey = themeKey
    this._paletteCache = readThemePalette(this.host, this.win)
    return this._paletteCache
  }

  _mountDom(options) {
    const doc = this.doc
    this.host.classList.add('lsb-extra-chart-host')
    if (options.compact) this.host.classList.add('is-compact')
    if (options.height) this.host.style.height = `${this._height}px`

    this.canvas = doc.createElement('canvas')
    this.canvas.className = 'lsb-extra-chart-canvas'
    this.canvas.setAttribute('role', 'img')
    this.canvas.setAttribute('aria-label', options.ariaLabel || '交互式行情图表')

    this.tip = doc.createElement('div')
    this.tip.className = 'lsb-title-quotes-tip'
    this.tip.setAttribute('aria-hidden', 'true')

    this.zoomBar = doc.createElement('div')
    this.zoomBar.className = 'lsb-extra-chart-zoom-bar'
    this.zoomBar.innerHTML =
      '<button type="button" class="lsb-extra-btn is-sm" data-chart-zoom="in" title="放大">+</button>' +
      '<button type="button" class="lsb-extra-btn is-sm" data-chart-zoom="out" title="缩小">−</button>' +
      '<button type="button" class="lsb-extra-btn is-sm" data-chart-zoom="reset" title="重置缩放">重置</button>'

    this.host.replaceChildren(this.canvas, this.zoomBar, this.tip)
  }

  _bindEvents() {
    this._onPointerMove = (e) => {
      if (this.disposed) return
      const box = this._canvasRect()
      const rx = (e.clientX ?? 0) - box.left
      const ry = (e.clientY ?? 0) - box.top
      if (this._panDrag) {
        const dx = rx - this._panDrag.startX
        const visCount = Math.max(1, this._panDrag.end - this._panDrag.start)
        const plotW = Math.max(1, this._width - this._padding.l - this._padding.r)
        const shift = Math.round((-dx / plotW) * visCount)
        this._setWindow(this._panDrag.start + shift, this._panDrag.end + shift)
        return
      }
      this._hoverX = rx
      this._hoverY = ry
      const idx = this._indexFromX(rx)
      if (idx !== this._hoverIdx) {
        this._hoverIdx = idx
        this._scheduleDraw()
      }
      this._updateTooltip(rx, ry, idx)
    }

    this._onPointerLeave = () => {
      if (this._panDrag) this._panDrag = null
      if (this._hoverIdx !== -1) {
        this._hoverIdx = -1
        this.tip.classList.remove('is-on')
        this.canvas.removeAttribute('data-hover-index')
        this._scheduleDraw()
      }
    }

    this._onPointerDown = (e) => {
      if (!this._isZoomed || (e.button != null && e.button !== 0)) return
      const box = this._canvasRect()
      this._panDrag = {
        startX: (e.clientX ?? 0) - box.left,
        start: this._viewStart,
        end: this._viewEnd,
      }
    }

    this._onPointerUp = () => {
      this._panDrag = null
    }

    this._onWheel = (e) => {
      if (!this._data || this._data.length < 6) return
      // Only capture wheel when user holds Ctrl/Meta or chart is already zoomed (preserves normal page scroll!)
      if (!e.ctrlKey && !e.metaKey && !this._isZoomed) return
      e.preventDefault()
      const box = this._canvasRect()
      const plotW = Math.max(1, this._width - this._padding.l - this._padding.r)
      const anchor = Math.max(0, Math.min(1, ((e.clientX ?? 0) - box.left - this._padding.l) / plotW))
      this.zoom(e.deltaY < 0 ? 0.78 : 1.28, anchor)
    }

    this._onDblClick = () => {
      if (this._isZoomed) this.resetZoom()
    }

    this._onZoomClick = (e) => {
      const btn = e.target?.closest?.('[data-chart-zoom]')
      if (!btn) return
      const act = btn.getAttribute('data-chart-zoom')
      if (act === 'in') this.zoom(0.72, 0.5)
      else if (act === 'out') this.zoom(1.38, 0.5)
      else this.resetZoom()
    }

    this.canvas.addEventListener('mousemove', this._onPointerMove)
    this.canvas.addEventListener('mouseleave', this._onPointerLeave)
    this.canvas.addEventListener('pointerdown', this._onPointerDown)
    this.doc.addEventListener('pointerup', this._onPointerUp)
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false })
    this.canvas.addEventListener('dblclick', this._onDblClick)
    this.zoomBar.addEventListener('click', this._onZoomClick)

    const RO = this.win?.ResizeObserver || globalThis.ResizeObserver
    if (typeof RO === 'function') {
      this._resizeObs = new RO((entries) => {
        if (this.disposed) return
        const rect = entries[0]?.contentRect
        if (!rect) return
        const nw = Math.round(rect.width)
        const nh = Math.round(rect.height)
        if (nw < 40 || nh < 40) return
        if (Math.abs(nw - this._width) < 4 && Math.abs(nh - this._height) < 4) return
        const heightChanged = Math.abs(nh - this._height) >= 8
        this._width = nw
        this._height = Math.min(QUOTES_CONSTANTS.MAX_CHART_H, Math.max(160, nh))
        this._scheduleDraw()
        if (heightChanged && this.onHeightChange) {
          if (this._resizeDebounce) clearTimeout(this._resizeDebounce)
          this._resizeDebounce = setTimeout(() => {
            this._resizeDebounce = null
            if (!this.disposed) this.onHeightChange(this._height)
          }, 260)
          this._resizeDebounce?.unref?.()
        }
      })
      this._resizeObs.observe(this.host)
    }
  }

  _canvasRect() {
    const r = this.canvas.getBoundingClientRect?.()
    if (r && r.width > 0 && r.height > 0) return r
    return { left: 0, top: 0, width: this._width, height: this._height }
  }

  _syncMetricsFromHost() {
    const cw = Math.round(this.host.clientWidth || 0)
    const ch = Math.round(this.host.clientHeight || 0)
    if (cw >= 40) this._width = cw
    if (ch >= 40) this._height = Math.min(QUOTES_CONSTANTS.MAX_CHART_H, Math.max(160, ch))
    const rawDpr = Number(this.win?.devicePixelRatio || 1)
    this._dpr = Math.min(3, Math.max(1, Number.isFinite(rawDpr) ? rawDpr : 1))
  }

  setData(spec, { sync = false } = {}) {
    if (this.disposed) return this
    const kind = spec?.kind || 'candles'
    const normalized = kind === 'candles'
      ? normalizeCandleSpec(spec)
      : kind === 'line'
        ? normalizeLineSpec(spec)
        : normalizeAreaSpec(spec)
    const prevLen = this._data?.length || 0
    this._data = normalized
    if (!this._isZoomed || prevLen === 0 || normalized.length <= 5) {
      this._viewStart = 0
      this._viewEnd = normalized.length
      this._isZoomed = false
    } else {
      this._setWindow(this._viewStart, this._viewEnd, false)
    }
    this.zoomBar.classList.toggle('is-zoomed', this._isZoomed)
    if (this._hoverIdx >= this._viewEnd || this._hoverIdx < this._viewStart) {
      this._hoverIdx = -1
      this.tip.classList.remove('is-on')
    }
    if (sync) this.renderNow()
    else this._scheduleDraw()
    return this
  }

  _setWindow(start, end, redraw = true) {
    const total = this._data?.length || 0
    if (total === 0) {
      this._viewStart = 0
      this._viewEnd = 0
      this._isZoomed = false
      return
    }
    const minSpan = Math.min(total, 5)
    let span = Math.max(minSpan, Math.min(total, Math.round(end - start)))
    let s = Math.round(start)
    if (s < 0) s = 0
    if (s + span > total) s = Math.max(0, total - span)
    this._viewStart = s
    this._viewEnd = Math.min(total, s + span)
    this._isZoomed = this._viewStart > 0 || this._viewEnd < total
    this.zoomBar.classList.toggle('is-zoomed', this._isZoomed)
    if (redraw) this._scheduleDraw()
  }

  zoom(factor = 0.75, anchorRatio = 0.5) {
    const total = this._data?.length || 0
    if (total <= 5) return
    const curSpan = Math.max(5, this._viewEnd - this._viewStart)
    const nextSpan = Math.max(5, Math.min(total, Math.round(curSpan * factor)))
    const anchorIdx = this._viewStart + curSpan * Math.max(0, Math.min(1, anchorRatio))
    const nextStart = Math.round(anchorIdx - nextSpan * anchorRatio)
    this._setWindow(nextStart, nextStart + nextSpan, true)
  }

  pan(deltaIndices = 0) {
    if (!this._isZoomed) return
    this._setWindow(this._viewStart + deltaIndices, this._viewEnd + deltaIndices, true)
  }

  resetZoom() {
    const total = this._data?.length || 0
    this._viewStart = 0
    this._viewEnd = total
    this._isZoomed = false
    this.zoomBar.classList.toggle('is-zoomed', false)
    this._scheduleDraw()
  }

  resize(width, height) {
    if (Number.isFinite(width) && width >= 40) this._width = Math.round(width)
    if (Number.isFinite(height) && height >= 120) {
      this._height = Math.min(QUOTES_CONSTANTS.MAX_CHART_H, Math.round(height))
      this.host.style.height = `${this._height}px`
    }
    this._scheduleDraw()
  }

  setHoverIndex(idx) {
    const d = this._data
    if (!d || idx < this._viewStart || idx >= this._viewEnd) {
      this.clearHover()
      return null
    }
    this._hoverIdx = idx
    const plotW = Math.max(1, this._width - this._padding.l - this._padding.r)
    const count = Math.max(1, this._viewEnd - this._viewStart)
    const localIdx = idx - this._viewStart
    const rx = this._padding.l + ((localIdx + 0.5) / count) * plotW
    const ry = this._padding.t + 24
    this._hoverX = rx
    this._hoverY = ry
    this._updateTooltip(rx, ry, idx)
    this._scheduleDraw()
    return this.tip.textContent
  }

  clearHover() {
    this._hoverIdx = -1
    this.tip.classList.remove('is-on')
    this.canvas.removeAttribute('data-hover-index')
    this._scheduleDraw()
  }

  _indexFromX(rx) {
    const d = this._data
    if (!d || d.length === 0) return -1
    const count = this._viewEnd - this._viewStart
    if (count <= 0) return -1
    const plotL = this._padding.l
    const plotW = Math.max(1, this._width - plotL - this._padding.r)
    if (rx < plotL - 8 || rx > plotL + plotW + 8) return -1
    const ratio = Math.max(0, Math.min(0.999999, (rx - plotL) / plotW))
    if (d.kind === 'candles') {
      return this._viewStart + Math.floor(ratio * count)
    }
    if (count === 1) return this._viewStart
    return this._viewStart + Math.round(ratio * (count - 1))
  }

  _tooltipTextForIndex(idx) {
    const d = this._data
    if (!d || idx < 0 || idx >= d.length) return ''
    if (d.kind === 'candles') {
      return fmtBarTip(
        {
          t: d.ts[idx],
          o: d.open[idx],
          h: d.high[idx],
          l: d.low[idx],
          c: d.close[idx],
          v: d.volume ? d.volume[idx] : 0,
          fills: d.fills ? d.fills[idx] : 0,
          periodMs: d.periodMs,
          sma5: d.sma5 ? d.sma5[idx] : NaN,
          sma20: d.sma20 ? d.sma20[idx] : NaN,
          bbUpper: d.bbUpper ? d.bbUpper[idx] : NaN,
          bbLower: d.bbLower ? d.bbLower[idx] : NaN,
        },
        d.rangeDays,
        d.barMin,
      )
    }
    if (d.kind === 'area') {
      const t = d.ts[idx]
      const v = d.values[idx]
      const lines = [fmtDateTime(t), `${d.label} ${fmtPrice(v)}${d.unit ? ` ${d.unit}` : ''}`]
      if (d.delta && idx > 0 && Number.isFinite(d.delta[idx])) {
        const dv = d.delta[idx]
        lines.push(`变化 ${dv > 0 ? '+' : ''}${fmtPrice(dv)}`)
      }
      if (d.sma && Number.isFinite(d.sma[idx])) {
        lines.push(`均值 ${fmtPrice(d.sma[idx])}`)
      }
      return lines.join('\n')
    }
    if (d.kind === 'line') {
      const firstSeries = d.series.find((s) => idx < s.length)
      if (!firstSeries) return ''
      const t = firstSeries.ts?.[idx]
      const lines = [fmtDateTime(t)]
      for (let i = 0; i < d.series.length; i++) {
        const s = d.series[i]
        if (idx >= s.length) continue
        const v = s.values[idx]
        if (Number.isFinite(v)) lines.push(`${s.label} ${fmtPrice(v)}`)
      }
      return lines.join('\n')
    }
    return ''
  }

  _updateTooltip(rx, ry, idx) {
    if (idx < 0) {
      this.tip.classList.remove('is-on')
      this.canvas.removeAttribute('data-hover-index')
      return
    }
    const text = this._tooltipTextForIndex(idx)
    if (!text) {
      this.tip.classList.remove('is-on')
      return
    }
    this.tip.textContent = text
    this.tip.classList.add('is-on')
    this.canvas.setAttribute('data-hover-index', String(idx))
    const tw = this.tip.offsetWidth || 136
    const th = this.tip.offsetHeight || 88
    let x = rx + 14
    let y = ry - th - 10
    if (x + tw > this._width - 6) x = Math.max(6, rx - tw - 14)
    if (x < 6) x = 6
    if (y < 6) y = Math.min(Math.max(6, this._height - th - 6), ry + 16)
    this.tip.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`
  }

  _scheduleDraw() {
    if (this.disposed) return
    if (this.scheduler) {
      this.scheduler.scheduleFrame(this.id, () => this.renderNow())
      return
    }
    if (this._rafId !== null) return
    const raf = this.win?.requestAnimationFrame
    if (typeof raf === 'function') {
      this._rafId = raf(() => {
        this._rafId = null
        this.renderNow()
      })
    } else {
      this.renderNow()
    }
  }

  renderNow() {
    if (this.disposed) return this._lastSummary
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()
    this._syncMetricsFromHost()

    const W = this._width
    const H = this._height
    const dpr = this._dpr
    const targetBW = Math.max(1, Math.round(W * dpr))
    const targetBH = Math.max(1, Math.round(H * dpr))
    if (this._backingW !== targetBW || this._backingH !== targetBH) {
      this.canvas.width = targetBW
      this.canvas.height = targetBH
      this._backingW = targetBW
      this._backingH = targetBH
    }

    const ctx = this._resolveContext2d()
    const palette = ctx ? this._getThemePalette() : null
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
    }

    const d = this._data
    let summary
    if (!d || d.length === 0) {
      summary = {
        kind: d?.kind || 'empty',
        count: 0,
        seriesCount: 0,
        minPrice: NaN,
        maxPrice: NaN,
        lastOpen: NaN,
        lastClose: NaN,
        lastHigh: NaN,
        lastLow: NaN,
        hasVolume: false,
        hasOverlays: false,
      }
      if (ctx) this._drawEmpty(ctx, W, H, palette, d?.emptyText || '暂无数据')
    } else if (d.kind === 'candles') {
      summary = this._drawCandles(ctx, W, H, palette, d)
    } else if (d.kind === 'line') {
      summary = this._drawLines(ctx, W, H, palette, d)
    } else {
      summary = this._drawArea(ctx, W, H, palette, d)
    }

    const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()
    this._lastRenderMs = Math.max(0, t1 - t0)
    this._lastSummary = summary
    this._syncMetaAttributes(summary, W, H, dpr)
    return summary
  }

  _syncMetaAttributes(summary, W, H, dpr) {
    const attrs = {
      'data-chart-kind': summary.kind,
      'data-rendered': 'true',
      'data-bar-count': summary.kind === 'candles' ? String(summary.count) : '0',
      'data-point-count': String(summary.count),
      'data-series-count': String(summary.seriesCount),
      'data-min-price': Number.isFinite(summary.minPrice) ? String(summary.minPrice) : '',
      'data-max-price': Number.isFinite(summary.maxPrice) ? String(summary.maxPrice) : '',
      'data-last-open': Number.isFinite(summary.lastOpen) ? String(summary.lastOpen) : '',
      'data-last-close': Number.isFinite(summary.lastClose) ? String(summary.lastClose) : '',
      'data-last-high': Number.isFinite(summary.lastHigh) ? String(summary.lastHigh) : '',
      'data-last-low': Number.isFinite(summary.lastLow) ? String(summary.lastLow) : '',
      'data-has-volume': summary.hasVolume ? 'true' : 'false',
      'data-has-overlays': summary.hasOverlays ? 'true' : 'false',
      'data-zoom-start': String(this._viewStart),
      'data-zoom-end': String(this._viewEnd),
      'data-width': String(W),
      'data-height': String(H),
      'data-dpr': String(dpr),
      'data-render-ms': this._lastRenderMs.toFixed(2),
    }
    for (const k in attrs) {
      this.canvas.setAttribute(k, attrs[k])
    }
    this.host.setAttribute('data-chart-kind', summary.kind)
    this.host.setAttribute('data-point-count', String(summary.count))
    this.host.setAttribute('data-rendered', 'true')
  }

  _drawEmpty(ctx, W, H, palette, message) {
    ctx.save()
    ctx.fillStyle = palette.muted
    ctx.font = '12px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(message, W / 2, H / 2)
    ctx.restore()
  }

  _drawGridAndAxes(ctx, W, H, P, priceH, yLo, yHi, ticks, tsArr, start, end, rangeDays, palette) {
    const plotW = W - P.l - P.r
    const ySpan = yHi - yLo || 1
    const toY = (v) => P.t + (1 - (v - yLo) / ySpan) * priceH

    ctx.save()
    // Horizontal grid lines (single batched path!)
    ctx.beginPath()
    for (let i = 0; i < ticks.length; i++) {
      const y = Math.round(toY(ticks[i])) + 0.5
      if (y < P.t - 1 || y > P.t + priceH + 1) continue
      ctx.moveTo(P.l, y)
      ctx.lineTo(W - P.r, y)
    }
    ctx.strokeStyle = palette.grid
    ctx.lineWidth = 1
    ctx.stroke()

    // Plot border baseline
    ctx.beginPath()
    ctx.moveTo(P.l, Math.round(P.t + priceH) + 0.5)
    ctx.lineTo(W - P.r, Math.round(P.t + priceH) + 0.5)
    ctx.strokeStyle = palette.gridStrong
    ctx.stroke()

    // Y-axis tick labels
    ctx.fillStyle = palette.muted
    ctx.font = '10.5px ui-monospace, SFMono-Regular, Consolas, monospace'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < ticks.length; i++) {
      const y = toY(ticks[i])
      if (y < P.t - 2 || y > P.t + priceH + 2) continue
      ctx.fillText(fmtPrice(ticks[i]), P.l - 7, y)
    }

    // X-axis time labels (start / mid / end)
    const count = end - start
    if (count > 0 && tsArr) {
      const idxList = count === 1
        ? [start]
        : count === 2
          ? [start, end - 1]
          : [start, start + ((count - 1) >> 1), end - 1]
      ctx.textBaseline = 'bottom'
      for (let i = 0; i < idxList.length; i++) {
        const idx = idxList[i]
        const ratio = count === 1 ? 0.5 : (idx - start) / (count - 1)
        const x = P.l + ratio * plotW
        ctx.textAlign = i === 0 ? 'left' : i === idxList.length - 1 ? 'right' : 'center'
        ctx.fillText(fmtAxisTime(tsArr[idx], rangeDays), x, H - 6)
      }
    }
    ctx.restore()
  }

  _drawCandles(ctx, W, H, palette, d) {
    const start = Math.max(0, Math.min(this._viewStart, d.length))
    const end = Math.max(start, Math.min(this._viewEnd || d.length, d.length))
    const count = end - start
    let minP = Infinity
    let maxP = -Infinity
    let maxVol = 0
    let hasOverlays = false

    for (let i = start; i < end; i++) {
      const lo = d.low[i]
      const hi = d.high[i]
      if (lo < minP) minP = lo
      if (hi > maxP) maxP = hi
      if (d.volume && d.volume[i] > maxVol) maxVol = d.volume[i]
      if (d.sma5 && Number.isFinite(d.sma5[i])) {
        hasOverlays = true
        if (d.sma5[i] < minP) minP = d.sma5[i]
        if (d.sma5[i] > maxP) maxP = d.sma5[i]
      }
      if (d.sma20 && Number.isFinite(d.sma20[i])) {
        hasOverlays = true
        if (d.sma20[i] < minP) minP = d.sma20[i]
        if (d.sma20[i] > maxP) maxP = d.sma20[i]
      }
      if (d.bbUpper && Number.isFinite(d.bbUpper[i])) {
        hasOverlays = true
        if (d.bbUpper[i] > maxP) maxP = d.bbUpper[i]
      }
      if (d.bbLower && Number.isFinite(d.bbLower[i])) {
        hasOverlays = true
        if (d.bbLower[i] < minP) minP = d.bbLower[i]
      }
    }

    const lastIdx = end - 1
    const summary = {
      kind: 'candles',
      count,
      seriesCount: 1 + (hasOverlays ? 1 : 0),
      minPrice: Number.isFinite(minP) ? minP : NaN,
      maxPrice: Number.isFinite(maxP) ? maxP : NaN,
      lastOpen: lastIdx >= start ? d.open[lastIdx] : NaN,
      lastClose: lastIdx >= start ? d.close[lastIdx] : NaN,
      lastHigh: lastIdx >= start ? d.high[lastIdx] : NaN,
      lastLow: lastIdx >= start ? d.low[lastIdx] : NaN,
      hasVolume: maxVol > 0,
      hasOverlays,
    }
    if (!ctx || count <= 0 || !Number.isFinite(minP)) return summary

    const P = this._padding
    const plotW = Math.max(1, W - P.l - P.r)
    const totalInnerH = Math.max(40, H - P.t - P.b)
    const volH = maxVol > 0 ? Math.max(28, Math.round(totalInnerH * 0.22)) : 0
    const volGap = volH > 0 ? 8 : 0
    const priceH = Math.max(30, totalInnerH - volH - volGap)

    const pad = (maxP - minP || Math.max(1, Math.abs(maxP) * 0.05)) * 0.1
    const yLo = minP - pad
    const yHi = maxP + pad
    const ySpan = yHi - yLo || 1
    const toY = (v) => P.t + (1 - (v - yLo) / ySpan) * priceH
    const slotW = plotW / count
    const bodyW = Math.max(2, Math.min(18, slotW * 0.64))
    const halfBody = bodyW * 0.5
    const ticks = niceTicks(minP, maxP, 4)

    this._drawGridAndAxes(ctx, W, H, P, priceH, yLo, yHi, ticks, d.ts, start, end, d.rangeDays, palette)

    // Volume histogram lane (batched by color)
    if (volH > 0 && d.volume) {
      const volBase = P.t + priceH + volGap + volH
      ctx.save()
      const drawVolBucket = (mode, fill) => {
        ctx.fillStyle = fill
        ctx.beginPath()
        for (let i = start; i < end; i++) {
          const v = d.volume[i]
          if (!(v > 0)) continue
          const dir = d.close[i] > d.open[i] ? 1 : d.close[i] < d.open[i] ? -1 : 0
          if (dir !== mode) continue
          const cx = P.l + (i - start + 0.5) * slotW
          const h = Math.max(1.5, (v / maxVol) * volH)
          ctx.rect(cx - halfBody, volBase - h, bodyW, h)
        }
        ctx.fill()
      }
      drawVolBucket(1, palette.upVol)
      drawVolBucket(-1, palette.downVol)
      drawVolBucket(0, palette.flatVol)
      ctx.restore()
    }

    // Clip to price plot region
    ctx.save()
    ctx.beginPath()
    ctx.rect(P.l, P.t - 2, plotW, priceH + 4)
    ctx.clip()

    // Bollinger Band translucent channel fill
    if (d.bbUpper && d.bbLower) {
      ctx.beginPath()
      let segStart = -1
      const flushBand = (segEnd) => {
        if (segStart < 0 || segEnd - segStart < 2) { segStart = -1; return }
        ctx.beginPath()
        for (let j = segStart; j < segEnd; j++) {
          const cx = P.l + (j - start + 0.5) * slotW
          const uy = toY(d.bbUpper[j])
          if (j === segStart) ctx.moveTo(cx, uy)
          else ctx.lineTo(cx, uy)
        }
        for (let j = segEnd - 1; j >= segStart; j--) {
          const cx = P.l + (j - start + 0.5) * slotW
          ctx.lineTo(cx, toY(d.bbLower[j]))
        }
        ctx.closePath()
        ctx.fillStyle = palette.bbFill
        ctx.fill()
        segStart = -1
      }
      for (let i = start; i < end; i++) {
        const ok = Number.isFinite(d.bbUpper[i]) && Number.isFinite(d.bbLower[i])
        const gap = i > start && d.periodMs > 0 && d.ts[i] - d.ts[i - 1] > d.periodMs * 1.5
        if (!ok || gap) {
          flushBand(i)
          if (ok) segStart = i
        } else if (segStart < 0) {
          segStart = i
        }
      }
      flushBand(end)
    }

    // Batched Candles: Up / Down / Flat (3 strokes + 3 fills total even for 1000 bars!)
    const drawCandleGroup = (mode, color) => {
      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.lineWidth = 1
      ctx.beginPath()
      // Wicks
      for (let i = start; i < end; i++) {
        const dir = d.close[i] > d.open[i] ? 1 : d.close[i] < d.open[i] ? -1 : 0
        if (dir !== mode) continue
        const cx = Math.round(P.l + (i - start + 0.5) * slotW) + 0.5
        ctx.moveTo(cx, toY(d.high[i]))
        ctx.lineTo(cx, toY(d.low[i]))
      }
      ctx.stroke()

      // Bodies
      ctx.beginPath()
      for (let i = start; i < end; i++) {
        const dir = d.close[i] > d.open[i] ? 1 : d.close[i] < d.open[i] ? -1 : 0
        if (dir !== mode) continue
        const cx = P.l + (i - start + 0.5) * slotW
        const yO = toY(d.open[i])
        const yC = toY(d.close[i])
        const top = Math.min(yO, yC)
        const bh = Math.max(1.5, Math.abs(yO - yC))
        ctx.rect(cx - halfBody, top, bodyW, bh)
      }
      ctx.fill()
    }
    drawCandleGroup(1, palette.up)
    drawCandleGroup(-1, palette.down)
    drawCandleGroup(0, palette.flat)

    // Overlay curves: SMA5, SMA20, BB Upper/Lower
    const drawOverlay = (arr, color, dashed) => {
      if (!arr) return
      ctx.save()
      ctx.strokeStyle = color
      ctx.lineWidth = 1.4
      if (dashed) ctx.setLineDash([4, 3])
      ctx.beginPath()
      let openPath = false
      for (let i = start; i < end; i++) {
        const v = arr[i]
        const gap = i > start && d.periodMs > 0 && d.ts[i] - d.ts[i - 1] > d.periodMs * 1.5
        if (!Number.isFinite(v) || gap) {
          openPath = false
          if (!Number.isFinite(v)) continue
        }
        const cx = P.l + (i - start + 0.5) * slotW
        const cy = toY(v)
        if (!openPath) {
          ctx.moveTo(cx, cy)
          openPath = true
        } else {
          ctx.lineTo(cx, cy)
        }
      }
      ctx.stroke()
      ctx.restore()
    }
    drawOverlay(d.bbUpper, palette.bb, true)
    drawOverlay(d.bbLower, palette.bb, true)
    drawOverlay(d.sma5, palette.sma5, false)
    drawOverlay(d.sma20, palette.sma20, false)
    ctx.restore()

    // Interactive Crosshair on hover
    if (this._hoverIdx >= start && this._hoverIdx < end) {
      const cx = Math.round(P.l + (this._hoverIdx - start + 0.5) * slotW) + 0.5
      const cy = Math.round(toY(d.close[this._hoverIdx])) + 0.5
      this._drawCrosshair(ctx, W, H, P, priceH + volGap + volH, cx, cy, d.close[this._hoverIdx], palette)
    }

    return summary
  }

  _drawLines(ctx, W, H, palette, d) {
    const start = Math.max(0, Math.min(this._viewStart, d.length))
    const end = Math.max(start, Math.min(this._viewEnd || d.length, d.length))
    const count = end - start
    let minP = Infinity
    let maxP = -Infinity
    let lastClose = NaN
    let firstTs = null

    for (let sIdx = 0; sIdx < d.series.length; sIdx++) {
      const s = d.series[sIdx]
      if (!firstTs && s.ts) firstTs = s.ts
      const lim = Math.min(end, s.length)
      for (let i = start; i < lim; i++) {
        const v = s.values[i]
        if (!Number.isFinite(v)) continue
        if (v < minP) minP = v
        if (v > maxP) maxP = v
        if (sIdx === 0) lastClose = v
      }
    }

    const summary = {
      kind: 'line',
      count,
      seriesCount: d.series.length,
      minPrice: Number.isFinite(minP) ? minP : NaN,
      maxPrice: Number.isFinite(maxP) ? maxP : NaN,
      lastOpen: NaN,
      lastClose,
      lastHigh: Number.isFinite(maxP) ? maxP : NaN,
      lastLow: Number.isFinite(minP) ? minP : NaN,
      hasVolume: false,
      hasOverlays: false,
    }
    if (!ctx || count < 2 || !Number.isFinite(minP)) {
      if (ctx && count < 2) this._drawEmpty(ctx, W, H, palette, d.emptyText)
      return summary
    }

    const P = this._padding
    const plotW = Math.max(1, W - P.l - P.r)
    const priceH = Math.max(40, H - P.t - P.b)
    const pad = (maxP - minP || Math.max(1, Math.abs(maxP) * 0.05)) * 0.12
    const yLo = minP - pad
    const yHi = maxP + pad
    const ySpan = yHi - yLo || 1
    const toX = (i) => P.l + ((i - start) / Math.max(1, count - 1)) * plotW
    const toY = (v) => P.t + (1 - (v - yLo) / ySpan) * priceH
    const ticks = niceTicks(minP, maxP, 4)

    this._drawGridAndAxes(ctx, W, H, P, priceH, yLo, yHi, ticks, firstTs, start, end, d.rangeDays, palette)

    ctx.save()
    ctx.beginPath()
    ctx.rect(P.l, P.t - 2, plotW, priceH + 4)
    ctx.clip()

    for (let sIdx = 0; sIdx < d.series.length; sIdx++) {
      const s = d.series[sIdx]
      const lim = Math.min(end, s.length)
      ctx.save()
      ctx.strokeStyle = s.color || palette.brand
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      if (s.dashed) ctx.setLineDash([4, 3])
      ctx.beginPath()
      let openPath = false
      let lastX = 0
      let lastY = 0
      for (let i = start; i < lim; i++) {
        const v = s.values[i]
        if (!Number.isFinite(v)) {
          openPath = false
          continue
        }
        const x = toX(i)
        const y = toY(v)
        if (!openPath) {
          ctx.moveTo(x, y)
          openPath = true
        } else {
          ctx.lineTo(x, y)
        }
        lastX = x
        lastY = y
      }
      ctx.stroke()
      if (openPath) {
        ctx.fillStyle = s.color || palette.brand
        ctx.beginPath()
        ctx.arc(lastX, lastY, 3, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
    ctx.restore()

    if (this._hoverIdx >= start && this._hoverIdx < end) {
      const cx = Math.round(toX(this._hoverIdx)) + 0.5
      let cy = P.t + priceH * 0.5
      let labelVal = NaN
      for (let sIdx = 0; sIdx < d.series.length; sIdx++) {
        const s = d.series[sIdx]
        if (this._hoverIdx < s.length && Number.isFinite(s.values[this._hoverIdx])) {
          labelVal = s.values[this._hoverIdx]
          cy = Math.round(toY(labelVal)) + 0.5
          break
        }
      }
      this._drawCrosshair(ctx, W, H, P, priceH, cx, cy, labelVal, palette)
      // Highlight active point on each series
      for (let sIdx = 0; sIdx < d.series.length; sIdx++) {
        const s = d.series[sIdx]
        if (this._hoverIdx < s.length && Number.isFinite(s.values[this._hoverIdx])) {
          ctx.save()
          ctx.fillStyle = s.color || palette.brand
          ctx.strokeStyle = palette.panel
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(toX(this._hoverIdx), toY(s.values[this._hoverIdx]), 4, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          ctx.restore()
        }
      }
    }

    return summary
  }

  _drawArea(ctx, W, H, palette, d) {
    const start = Math.max(0, Math.min(this._viewStart, d.length))
    const end = Math.max(start, Math.min(this._viewEnd || d.length, d.length))
    const count = end - start
    let minP = Infinity
    let maxP = -Infinity
    let firstValid = NaN
    let lastValid = NaN
    let hasOverlays = false

    for (let i = start; i < end; i++) {
      const v = d.values[i]
      if (Number.isFinite(v)) {
        if (!Number.isFinite(firstValid)) firstValid = v
        lastValid = v
        if (v < minP) minP = v
        if (v > maxP) maxP = v
      }
      if (d.sma && Number.isFinite(d.sma[i])) {
        hasOverlays = true
        if (d.sma[i] < minP) minP = d.sma[i]
        if (d.sma[i] > maxP) maxP = d.sma[i]
      }
    }

    const summary = {
      kind: 'area',
      count,
      seriesCount: 1 + (hasOverlays ? 1 : 0),
      minPrice: Number.isFinite(minP) ? minP : NaN,
      maxPrice: Number.isFinite(maxP) ? maxP : NaN,
      lastOpen: firstValid,
      lastClose: lastValid,
      lastHigh: Number.isFinite(maxP) ? maxP : NaN,
      lastLow: Number.isFinite(minP) ? minP : NaN,
      hasVolume: false,
      hasOverlays,
    }
    if (!ctx || count < 2 || !Number.isFinite(minP)) {
      if (ctx) this._drawEmpty(ctx, W, H, palette, d.emptyText)
      return summary
    }

    const P = this._padding
    const plotW = Math.max(1, W - P.l - P.r)
    const priceH = Math.max(40, H - P.t - P.b)
    const pad = (maxP - minP || Math.max(1, Math.abs(maxP) * 0.05)) * 0.14
    const yLo = minP - pad
    const yHi = maxP + pad
    const ySpan = yHi - yLo || 1
    const toX = (i) => P.l + ((i - start) / Math.max(1, count - 1)) * plotW
    const toY = (v) => P.t + (1 - (v - yLo) / ySpan) * priceH
    const ticks = niceTicks(minP, maxP, 4)
    const strokeColor = d.color || palette.brand

    this._drawGridAndAxes(ctx, W, H, P, priceH, yLo, yHi, ticks, d.ts, start, end, d.rangeDays, palette)

    ctx.save()
    ctx.beginPath()
    ctx.rect(P.l, P.t - 2, plotW, priceH + 4)
    ctx.clip()

    // Gradient area fill
    const grad = ctx.createLinearGradient(0, P.t, 0, P.t + priceH)
    grad.addColorStop(0, palette.isDark ? 'rgba(94,170,160,0.34)' : 'rgba(94,170,160,0.28)')
    grad.addColorStop(1, 'rgba(94,170,160,0.02)')

    ctx.beginPath()
    let started = false
    let firstX = P.l
    let lastX = P.l
    for (let i = start; i < end; i++) {
      const v = d.values[i]
      if (!Number.isFinite(v)) continue
      const x = toX(i)
      const y = toY(v)
      if (!started) {
        firstX = x
        ctx.moveTo(x, y)
        started = true
      } else {
        ctx.lineTo(x, y)
      }
      lastX = x
    }
    if (started) {
      ctx.lineTo(lastX, P.t + priceH)
      ctx.lineTo(firstX, P.t + priceH)
      ctx.closePath()
      ctx.fillStyle = grad
      ctx.fill()
    }

    // Main stroke
    ctx.beginPath()
    started = false
    let endY = P.t
    for (let i = start; i < end; i++) {
      const v = d.values[i]
      if (!Number.isFinite(v)) { started = false; continue }
      const x = toX(i)
      const y = toY(v)
      if (!started) { ctx.moveTo(x, y); started = true }
      else ctx.lineTo(x, y)
      endY = y
    }
    ctx.strokeStyle = strokeColor
    ctx.lineWidth = 2.2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()

    // Rolling average overlay
    if (d.sma) {
      ctx.save()
      ctx.strokeStyle = palette.sma20
      ctx.lineWidth = 1.4
      ctx.setLineDash([4, 3])
      ctx.beginPath()
      let open = false
      for (let i = start; i < end; i++) {
        const v = d.sma[i]
        if (!Number.isFinite(v)) { open = false; continue }
        const x = toX(i)
        const y = toY(v)
        if (!open) { ctx.moveTo(x, y); open = true }
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.restore()
    }

    // Subtle endpoint highlight
    if (started) {
      ctx.fillStyle = strokeColor
      ctx.strokeStyle = palette.panel
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(lastX, endY, 3.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()

    if (this._hoverIdx >= start && this._hoverIdx < end && Number.isFinite(d.values[this._hoverIdx])) {
      const cx = Math.round(toX(this._hoverIdx)) + 0.5
      const val = d.values[this._hoverIdx]
      const cy = Math.round(toY(val)) + 0.5
      this._drawCrosshair(ctx, W, H, P, priceH, cx, cy, val, palette)
      ctx.save()
      ctx.fillStyle = strokeColor
      ctx.strokeStyle = palette.panel
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }

    return summary
  }

  _drawCrosshair(ctx, W, H, P, laneH, cx, cy, value, palette) {
    ctx.save()
    ctx.strokeStyle = palette.crosshair
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(cx, P.t)
    ctx.lineTo(cx, P.t + laneH)
    if (Number.isFinite(cy)) {
      ctx.moveTo(P.l, cy)
      ctx.lineTo(W - P.r, cy)
    }
    ctx.stroke()
    ctx.setLineDash([])

    // Compact Y-axis readout pill
    if (Number.isFinite(value) && Number.isFinite(cy)) {
      const label = fmtPrice(value)
      ctx.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace'
      const tw = Math.min(P.l - 4, Math.max(28, ctx.measureText(label).width + 8))
      const rx = Math.max(1, P.l - tw - 2)
      const ry = Math.max(P.t, Math.min(P.t + laneH - 16, cy - 8))
      ctx.fillStyle = palette.brand
      ctx.fillRect(rx, ry, tw, 16)
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, rx + tw * 0.5, ry + 8.5)
    }
    ctx.restore()
  }

  inspect() {
    return {
      ...this._lastSummary,
      width: this._width,
      height: this._height,
      dpr: this._dpr,
      viewStart: this._viewStart,
      viewEnd: this._viewEnd,
      isZoomed: this._isZoomed,
      hoverIndex: this._hoverIdx,
      renderMs: this._lastRenderMs,
      tooltipVisible: this.tip.classList.contains('is-on'),
      tooltipText: this.tip.textContent,
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    if (this.scheduler) this.scheduler.cancelFrame(this.id)
    if (this._rafId !== null) {
      this.win?.cancelAnimationFrame?.(this._rafId)
      this._rafId = null
    }
    if (this._resizeDebounce) {
      clearTimeout(this._resizeDebounce)
      this._resizeDebounce = null
    }
    this._resizeObs?.disconnect?.()
    this._resizeObs = null
    this.canvas.removeEventListener('mousemove', this._onPointerMove)
    this.canvas.removeEventListener('mouseleave', this._onPointerLeave)
    this.canvas.removeEventListener('pointerdown', this._onPointerDown)
    this.doc.removeEventListener('pointerup', this._onPointerUp)
    this.canvas.removeEventListener('wheel', this._onWheel)
    this.canvas.removeEventListener('dblclick', this._onDblClick)
    this.zoomBar.removeEventListener('click', this._onZoomClick)
    this._data = null
    this._ctx = null
    this._paletteCache = null
  }
}

export function createCanvasChart(host, options = {}) {
  return new CanvasChart(host, options)
}
