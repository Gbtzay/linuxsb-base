/**
 * Points Trend, Net Worth & Cashflow Analytics View for linuxsb-extra.
 *
 * Features:
 * - Instant timeframe switcher (7d / 30d / 90d / 365d / All)
 * - KPI cards: current balance, period net change, daily earn/burn rate, max drawdown,
 *   title-portfolio valuation & total net worth, Days-to-UR ETA
 * - Hardware-accelerated DPR <canvas> area/line chart with rolling average overlay & hover crosshair
 * - Inflow / Outflow ratio bar and recent delta ledger feed
 * - Single delegated event listener & zero full-DOM rebuilds
 */

import { finiteNumber } from '../contracts.js'
import { CanvasChart, fmtDateTime, fmtPrice } from './chart-canvas.js'

const RANGES = Object.freeze([
  { days: 7, label: '7天' },
  { days: 30, label: '30天' },
  { days: 90, label: '90天' },
  { days: 365, label: '365天' },
  { days: 0, label: '全部' },
])

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100
}

function daysToTimeframe(days) {
  if (days === 7) return '7d'
  if (days === 30) return '30d'
  if (days === 90) return '90d'
  if (days === 365) return '365d'
  return 'all'
}

function resolveAnalytics(payload, rangeDays) {
  const engine = payload?.pointsEngine
  if (engine && typeof engine.getViewModel === 'function') {
    const vm = engine.getViewModel({
      timeframe: daysToTimeframe(rangeDays),
      recentLimit: 12,
      inventory: payload.inventory || null,
      inventoryCounts: payload.inventoryCounts || null,
      orderBook: payload.orderBook || null,
      market: payload.market || null,
      plans: payload.plans || null,
    })
    return {
      zeroCopyChart: vm.chart,
      sma: vm.chart?.sma7?.length ? vm.chart.sma7 : (vm.chart?.ema7 || null),
      inflow: vm.summary?.inflow || 0,
      outflow: vm.summary?.outflow || 0,
      netDelta: vm.summary?.netDelta || 0,
      dailyRate: vm.summary?.netRatePerDay || 0,
      maxDrawdown: vm.summary?.maxDrawdown || 0,
      changes: vm.recentChanges || [],
      totalSnapshots: vm.chart?.buffer?.length ?? vm.summary?.count ?? 0,
      portfolioMid: finiteNumber(vm.netWorth?.portfolioMid),
      netWorthMid: finiteNumber(vm.netWorth?.netWorthMid),
      primaryEta: vm.primaryEta || null,
      vmPoints: finiteNumber(vm.points),
    }
  }
  return computeFallbackAnalytics(payload, rangeDays)
}

function computeFallbackAnalytics(payload, rangeDays) {
  if (typeof payload?.getRangeAnalytics === 'function') {
    return payload.getRangeAnalytics({ days: rangeDays })
  }
  const now = Date.now()
  const cutoff = rangeDays > 0 ? now - rangeDays * 864e5 : 0
  const buf = payload?.buffer
  let rows = []
  if (buf && buf.ts instanceof Float64Array && buf.points instanceof Float64Array) {
    const len = buf.length | 0
    for (let i = 0; i < len; i++) {
      if (buf.ts[i] >= cutoff) rows.push({ t: buf.ts[i], p: buf.points[i] })
    }
    if (rows.length < 2 && len >= 2) {
      rows = []
      for (let i = 0; i < len; i++) rows.push({ t: buf.ts[i], p: buf.points[i] })
    }
  } else {
    const raw = Array.isArray(payload?.series) ? payload.series : []
    const clean = []
    for (let i = 0; i < raw.length; i++) {
      const t = finiteNumber(raw[i]?.t ?? raw[i]?.ts)
      const p = finiteNumber(raw[i]?.p ?? raw[i]?.points)
      if (t != null && p != null) clean.push({ t, p })
    }
    rows = clean.filter((r) => r.t >= cutoff)
    if (rows.length < 2 && clean.length >= 2) rows = clean
  }

  let inflow = 0
  let outflow = 0
  let peak = -Infinity
  let maxDrawdown = 0
  const changes = []
  const sma = new Float64Array(rows.length)
  let winSum = 0
  const winN = 7

  for (let i = 0; i < rows.length; i++) {
    const p = rows[i].p
    if (p > peak) peak = p
    const dd = peak - p
    if (dd > maxDrawdown) maxDrawdown = dd
    winSum += p
    if (i >= winN) winSum -= rows[i - winN].p
    sma[i] = i >= winN - 1 ? winSum / winN : NaN
    if (i > 0) {
      const delta = p - rows[i - 1].p
      if (delta > 0) inflow += delta
      else if (delta < 0) outflow += -delta
      if (delta !== 0) changes.push({ t: rows[i].t, delta, balance: p })
    }
  }

  const netDelta = rows.length >= 2 ? rows[rows.length - 1].p - rows[0].p : 0
  const spanDays = rows.length >= 2 ? Math.max(1 / 24, (rows[rows.length - 1].t - rows[0].t) / 864e5) : 0
  const dailyRate = spanDays > 0 ? netDelta / spanDays : 0

  return {
    rows,
    sma,
    inflow,
    outflow,
    netDelta,
    dailyRate,
    maxDrawdown,
    changes: changes.slice(-12).reverse(),
    totalSnapshots: Array.isArray(payload?.series) ? payload.series.length : (buf?.length || rows.length),
  }
}

export function createPointsView(host, options = {}) {
  if (!host) throw new Error('createPointsView requires a host element')
  const doc = options.doc || host.ownerDocument || globalThis.document
  const win = options.win || doc?.defaultView || globalThis.window
  const scheduler = options.scheduler || null
  const onSnapshot = typeof options.onSnapshot === 'function' ? options.onSnapshot : null

  let rangeDays = options.initialRangeDays ?? 90
  let lastPayload = null
  let disposed = false

  host.classList.add('lsb-extra-root')
  const root = doc.createElement('div')
  root.className = 'lsb-extra-points-view'
  root.innerHTML =
    `<div class="lsb-extra-toolbar">` +
      `<strong style="font-size:14px">积分趋势与净值</strong>` +
      `<span class="lsb-row-desc lsb-extra-num" data-points-headline></span>` +
      `<div class="lsb-extra-toolbar-spacer">` +
        `<div class="lsb-extra-seg" data-points-range-seg>` +
          RANGES.map((r) => `<button type="button" data-points-range="${r.days}"${r.days === rangeDays ? ' class="is-primary"' : ''}>${r.label}</button>`).join('') +
        `</div>` +
        `<button type="button" class="lsb-extra-btn" data-points-snap>立即快照</button>` +
      `</div>` +
    `</div>` +
    `<div class="lsb-extra-kpi-grid" data-points-kpis></div>` +
    `<div class="lsb-points-title-workbench-chart">` +
      `<div class="lsb-extra-chart-host is-compact" data-points-chart-host></div>` +
      `<div class="lsb-extra-chart-legend">` +
        `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:var(--brand,#5eaaa0)"></i>积分余额</span>` +
        `<span class="lsb-extra-chart-legend-item"><i class="lsb-extra-chart-dot" style="background:var(--lsb-extra-sma20)"></i>7期均值</span>` +
      `</div>` +
    `</div>` +
    `<div class="lsb-extra-section" data-points-flow-card>` +
      `<div class="lsb-extra-section-head"><h3>收支概况与最近变化</h3><span class="lsb-row-desc lsb-extra-num" data-points-flow-summary></span></div>` +
      `<div class="lsb-extra-flow-bar"><div class="lsb-extra-flow-in" data-flow-in style="width:50%"></div><div class="lsb-extra-flow-out" data-flow-out style="width:50%"></div></div>` +
      `<div class="lsb-extra-points-feed" data-points-feed></div>` +
    `</div>`

  host.replaceChildren(root)

  const els = {
    headline: root.querySelector('[data-points-headline]'),
    rangeSeg: root.querySelector('[data-points-range-seg]'),
    snapBtn: root.querySelector('[data-points-snap]'),
    kpis: root.querySelector('[data-points-kpis]'),
    chartHost: root.querySelector('[data-points-chart-host]'),
    flowSummary: root.querySelector('[data-points-flow-summary]'),
    flowIn: root.querySelector('[data-flow-in]'),
    flowOut: root.querySelector('[data-flow-out]'),
    feed: root.querySelector('[data-points-feed]'),
  }

  const chart = new CanvasChart(els.chartHost, {
    doc,
    win,
    scheduler,
    height: 220,
    compact: true,
    ariaLabel: '积分余额趋势图',
  })

  function render(payload, { sync = true } = {}) {
    if (disposed) return
    lastPayload = payload || {}
    const analytics = resolveAnalytics(lastPayload, rangeDays)
    const curPoints = finiteNumber(lastPayload.points, analytics.vmPoints)
    const portfolioVal = finiteNumber(lastPayload.portfolioValue, analytics.portfolioMid)
    const netWorth = finiteNumber(analytics.netWorthMid, curPoints != null && portfolioVal != null ? curPoints + portfolioVal : curPoints)
    const shortfall = finiteNumber(lastPayload.targetShortfall, analytics.primaryEta?.shortfall)

    els.rangeSeg.querySelectorAll('[data-points-range]').forEach((b) => {
      b.classList.toggle('is-primary', Number(b.getAttribute('data-points-range')) === rangeDays)
    })

    els.headline.textContent = `当前积分：${curPoints == null ? '未知' : fmtPrice(curPoints)} · 快照 ${analytics.totalSnapshots} 次`

    const netSign = analytics.netDelta > 0 ? '+' : ''
    const rateSign = analytics.dailyRate > 0 ? '+' : ''
    let etaText = '—'
    let etaSub = '关联 UR 规划进度'
    if (analytics.primaryEta?.status === 'feasible' || (shortfall != null && shortfall <= 0)) {
      etaText = '已可达成'
      etaSub = analytics.primaryEta?.targetName ? `目标 ${analytics.primaryEta.targetName}` : '当前积分充足'
    } else if (Number.isFinite(analytics.primaryEta?.days)) {
      etaText = `约 ${Math.ceil(analytics.primaryEta.days)} 天`
      etaSub = analytics.primaryEta.targetName
        ? `${analytics.primaryEta.targetName} · 缺 ${fmtPrice(round2(analytics.primaryEta.shortfall || 0))}`
        : `按日均速率估算`
    } else if (shortfall != null && shortfall > 0 && analytics.dailyRate > 0) {
      etaText = `约 ${Math.ceil(shortfall / analytics.dailyRate)} 天`
      etaSub = `距离最优目标还差 ${fmtPrice(round2(shortfall))}`
    } else if (shortfall != null && shortfall > 0) {
      etaSub = `距离最优目标还差 ${fmtPrice(round2(shortfall))}`
    }

    els.kpis.innerHTML =
      `<div class="lsb-extra-kpi-card"><small>当前积分</small><strong class="lsb-extra-num">${curPoints == null ? '未知' : escHtml(fmtPrice(curPoints))}</strong><span class="lsb-extra-kpi-sub">${portfolioVal != null && portfolioVal > 0 ? `称号估值 ${escHtml(fmtPrice(round2(portfolioVal)))} · 总净值 ${escHtml(fmtPrice(round2(netWorth)))}` : '仅统计可用余额'}</span></div>` +
      `<div class="lsb-extra-kpi-card"><small>区间净变化</small><strong class="lsb-extra-num lsb-extra-delta ${analytics.netDelta > 0 ? 'is-down' : analytics.netDelta < 0 ? 'is-up' : 'is-flat'}">${netSign}${escHtml(fmtPrice(round2(analytics.netDelta)))}</strong><span class="lsb-extra-kpi-sub">流入 +${escHtml(fmtPrice(round2(analytics.inflow)))} · 流出 -${escHtml(fmtPrice(round2(analytics.outflow)))}</span></div>` +
      `<div class="lsb-extra-kpi-card"><small>日均净增速</small><strong class="lsb-extra-num">${rateSign}${escHtml(fmtPrice(round2(analytics.dailyRate)))}/天</strong><span class="lsb-extra-kpi-sub">最大回撤 ${escHtml(fmtPrice(round2(analytics.maxDrawdown)))} 积分</span></div>` +
      `<div class="lsb-extra-kpi-card"><small>UR 目标 ETA</small><strong class="lsb-extra-num">${escHtml(etaText)}</strong><span class="lsb-extra-kpi-sub">${escHtml(etaSub)}</span></div>`

    // Render DPR canvas area chart (zero-copy when backed by pointsEngine viewModel!)
    const zc = analytics.zeroCopyChart
    const pointCount = zc ? zc.count : (analytics.rows?.length ?? 0)
    chart.setData(
      {
        kind: 'area',
        ts: zc?.ts,
        values: zc?.values,
        delta: zc?.delta,
        count: zc?.count,
        buffer: zc ? null : analytics.buffer,
        points: zc ? null : analytics.rows,
        sma: analytics.sma,
        label: '积分',
        unit: '积分',
        rangeDays: rangeDays || 365,
        emptyText: `至少两次快照后开始绘制（当前 ${pointCount} 次）。`,
      },
      { sync },
    )

    // Cashflow ratio bar
    const totalFlow = analytics.inflow + analytics.outflow
    const inPct = totalFlow > 0 ? Math.round((analytics.inflow / totalFlow) * 100) : 50
    els.flowIn.style.width = `${inPct}%`
    els.flowOut.style.width = `${100 - inPct}%`
    els.flowSummary.textContent = `总流入 +${fmtPrice(round2(analytics.inflow))} · 总流出 -${fmtPrice(round2(analytics.outflow))}`

    // Recent changes feed
    const changes = Array.isArray(analytics.changes) ? analytics.changes : []
    if (!changes.length) {
      els.feed.innerHTML = '<div class="lsb-empty">暂无变化记录。</div>'
    } else {
      els.feed.innerHTML = changes.map((c) => {
        const sign = c.delta > 0 ? '+' : ''
        const cls = c.delta > 0 ? 'is-down' : 'is-up'
        return `<div class="lsb-extra-points-feed-row lsb-row">` +
          `<span>${escHtml(fmtDateTime(c.t))}</span>` +
          `<strong class="lsb-extra-num lsb-extra-delta ${cls}">${sign}${escHtml(fmtPrice(round2(c.delta)))}</strong>` +
        `</div>`
      }).join('')
    }
  }

  const onClick = (e) => {
    const rBtn = e.target?.closest?.('[data-points-range]')
    if (rBtn) {
      rangeDays = Number(rBtn.getAttribute('data-points-range')) || 0
      render(lastPayload, { sync: true })
      return
    }
    if (e.target?.closest?.('[data-points-snap]')) {
      onSnapshot?.()
    }
  }

  root.addEventListener('click', onClick)

  function dispose() {
    if (disposed) return
    disposed = true
    root.removeEventListener('click', onClick)
    chart.dispose()
    root.remove()
  }

  return {
    root,
    chart,
    update: render,
    setRange(days) {
      rangeDays = Number(days) || 0
      render(lastPayload, { sync: true })
    },
    getState: () => ({ rangeDays }),
    dispose,
  }
}
