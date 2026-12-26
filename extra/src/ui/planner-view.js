/**
 * Interactive UR Forge Planner View for linuxsb-extra.
 *
 * Features:
 * - Interactive UR target selector pills & mode switcher (both / inventory / no-inventory)
 * - Live KPI cards: optimal target, min cost, shortfall/remaining, savings vs gacha (ROI), Days-to-UR ETA
 * - Expandable recipe tree & route comparison cards (market-low, market-median, gacha) with optimal buy/craft/gacha badges
 * - Exact multi-tier order-book step merging (`1 个 × 100 + 1 个 × 120（合计 2 个，220 积分）`)
 * - One-click material highlight / jump to title quote in Market view
 * - Single delegated event listener & full legacy `data-workbench-*` attribute parity
 */

import { finiteNumber } from '../contracts.js'
import { fmtPrice } from './chart-canvas.js'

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

export function formatRouteText(route, kind) {
  if (!route || route.status === 'unavailable') {
    if (route?.reason === 'market-insufficient' && Array.isArray(route.missing) && route.missing.length) {
      const missing = route.missing
        .map((item) => `${item.name || item.key}还缺${round2(finiteNumber(item.qty, 0))}个`)
        .join('、')
      return `挂单不足：${missing}`
    }
    return kind === 'gacha' ? '数据不足' : '不可用'
  }
  const cost = round2(route.cost)
  if (route.status === 'insufficient') {
    return `预计 ${cost} 积分 · 还差 ${round2(route.shortfall)} 积分`
  }
  if (route.currentPoints != null && route.remaining != null) {
    return `预计 ${cost} 积分 · 剩余 ${round2(route.remaining)} 积分`
  }
  return `预计 ${cost} 积分`
}

function bestRouteKind(routes) {
  if (!routes) return null
  const candidates = [
    ['market-low', routes.marketLow],
    ['market-median', routes.marketMedian],
    ['gacha', routes.gacha],
  ].filter(([, r]) => r && r.status !== 'unavailable' && Number.isFinite(Number(r.cost)))
  if (!candidates.length) return null
  candidates.sort((a, b) => Number(a[1].cost) - Number(b[1].cost))
  return candidates[0][0]
}

function routeActionBadge(kind, route) {
  if (!route || route.status === 'unavailable') {
    return '<span class="lsb-extra-badge is-unavailable">不可用</span>'
  }
  const hasCraft = Array.isArray(route.steps) && route.steps.some((s) => s.kind === 'craft' || s.kind === 'recipe' || s.expanded)
  if (kind === 'gacha') return '<span class="lsb-extra-badge is-gacha">抽</span>'
  if (hasCraft) return '<span class="lsb-extra-badge is-craft">买+合</span>'
  return '<span class="lsb-extra-badge is-buy">买</span>'
}

export function renderRouteStepsHtml(route) {
  const steps = Array.isArray(route?.steps) ? route.steps : []
  if (!steps.length) return ''
  const rows = []
  const marketGroups = new Map()

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    if (!step) continue
    if (step.kind === 'market') {
      let group = marketGroups.get(step.key)
      if (!group) {
        group = { key: step.key, qty: 0, cost: 0, tiers: [] }
        marketGroups.set(step.key, group)
        rows.push({ kind: 'market', group })
      }
      const price = finiteNumber(step.price)
      const qty = finiteNumber(step.qty, 0)
      if (price == null || qty <= 0) continue
      let tier = group.tiers.find((item) => item.price === price)
      if (!tier) {
        tier = { price, qty: 0 }
        group.tiers.push(tier)
      }
      tier.qty += qty
      group.qty += qty
      group.cost += finiteNumber(step.cost, price * qty)
      continue
    }
    if (step.kind === 'median') {
      rows.push({
        kind: 'median',
        key: step.key,
        badge: '<span class="lsb-extra-badge is-buy">买</span>',
        text: `中位价 ${finiteNumber(step.price, '未知')} × ${finiteNumber(step.qty, 0)}`,
      })
    } else if (step.kind === 'inventory') {
      rows.push({
        kind: 'inventory',
        key: step.key,
        badge: '<span class="lsb-extra-badge is-inv">库存</span>',
        text: `库存抵扣 ${finiteNumber(step.qty, 0)}`,
      })
    } else if (step.kind === 'craft' || step.kind === 'recipe') {
      rows.push({
        kind: 'craft',
        key: step.key || step.targetKey,
        badge: '<span class="lsb-extra-badge is-craft">合成</span>',
        text: `子配方合成 × ${finiteNumber(step.qty, 1)}${step.fee ? `（手续费 ${round2(step.fee)}）` : ''}`,
      })
    } else if (step.kind === 'gacha') {
      rows.push({
        kind: 'gacha',
        key: null,
        badge: '<span class="lsb-extra-badge is-gacha">抽取</span>',
        text: `期望抽取 ${round2(step.expectedDraws)} 次`,
      })
    }
  }

  if (!rows.length) return ''
  const items = rows.map((row) => {
    if (row.kind === 'market') {
      const g = row.group
      const tiers = g.tiers.map((t) => `${t.qty} 个 × ${t.price}`).join(' + ')
      const keyBtn = `<button type="button" class="lsb-extra-mat-btn" data-planner-material-key="${escHtml(g.key)}" title="查看该材料市场行情">${escHtml(g.key)}</button>`
      return `<li><span class="lsb-extra-badge is-buy">买</span>${keyBtn}：${escHtml(tiers)}（合计 ${escHtml(g.qty)} 个，${escHtml(round2(g.cost))} 积分）</li>`
    }
    if (row.key) {
      const keyBtn = `<button type="button" class="lsb-extra-mat-btn" data-planner-material-key="${escHtml(row.key)}" title="查看该材料市场行情">${escHtml(row.key)}</button>`
      return `<li>${row.badge}${keyBtn}：${escHtml(row.text)}</li>`
    }
    return `<li>${row.badge}<span>${escHtml(row.text)}</span></li>`
  })

  return `<details data-workbench-route-steps><summary>查看步骤 (${items.length})</summary><ul>${items.join('')}</ul></details>`
}

export function createPlannerView(host, options = {}) {
  if (!host) throw new Error('createPlannerView requires a host element')
  const doc = options.doc || host.ownerDocument || globalThis.document
  const onSelectMaterial = typeof options.onSelectMaterial === 'function' ? options.onSelectMaterial : null
  const onHighlightMaterials = typeof options.onHighlightMaterials === 'function' ? options.onHighlightMaterials : null
  const onSelectMaterials = typeof options.onSelectMaterials === 'function' ? options.onSelectMaterials : null
  const onSelectTarget = typeof options.onSelectTarget === 'function' ? options.onSelectTarget : null

  let modeFilter = options.initialMode || 'both' // 'both' | 'inventory' | 'no-inventory'
  let selectedTargetId = 'ALL'
  let lastPayload = null
  let disposed = false

  host.classList.add('lsb-extra-root')
  const root = doc.createElement('div')
  root.className = 'lsb-extra-planner-view'
  root.innerHTML =
    `<div class="lsb-extra-kpi-grid" data-planner-kpis></div>` +
    `<div class="lsb-extra-toolbar" data-planner-toolbar>` +
      `<div class="lsb-title-quotes-chips" data-planner-targets style="margin:0;flex:1 1 auto"></div>` +
      `<div class="lsb-extra-seg" data-planner-mode-seg>` +
        `<button type="button" data-planner-mode-opt="both" class="is-primary">双模式</button>` +
        `<button type="button" data-planner-mode-opt="inventory">计入库存</button>` +
        `<button type="button" data-planner-mode-opt="no-inventory">不计库存</button>` +
      `</div>` +
    `</div>` +
    `<div data-planner-warning class="lsb-row-desc" hidden style="padding:8px 10px;border:1px solid var(--warning,#c90);border-radius:8px;margin-bottom:8px"></div>` +
    `<div data-planner-modes-host></div>`

  host.replaceChildren(root)

  const els = {
    kpis: root.querySelector('[data-planner-kpis]'),
    targets: root.querySelector('[data-planner-targets]'),
    modeSeg: root.querySelector('[data-planner-mode-seg]'),
    warning: root.querySelector('[data-planner-warning]'),
    modesHost: root.querySelector('[data-planner-modes-host]'),
  }

  function extractTargets(plans) {
    const inv = plans?.modes?.inventory?.targets
    const noInv = plans?.modes?.noInventory?.targets
    const list = Array.isArray(inv) && inv.length ? inv : Array.isArray(noInv) ? noInv : []
    return list
  }

  function computeBestSummary(payload) {
    const plans = payload?.plans
    const invAvail = payload?.inventoryAvailable === true
    const primaryMode = invAvail && plans?.modes?.inventory ? plans.modes.inventory : plans?.modes?.noInventory
    const summary = primaryMode?.summary || null
    const bestTarget = summary?.bestFeasible || summary?.nearest || null
    const bestCost = finiteNumber(bestTarget?.route?.cost ?? bestTarget?.cost)
    const shortfall = finiteNumber(bestTarget?.route?.shortfall ?? bestTarget?.shortfall, 0)
    const remaining = finiteNumber(bestTarget?.route?.remaining)
    const dailyEarnRate = finiteNumber(payload?.dailyEarnRate)

    // Compare best market cost vs gacha cost for ROI savings
    let gachaSavingText = '—'
    let gachaSavingSub = '暂无抽取对比'
    const allTargets = extractTargets(plans)
    const focusObj = selectedTargetId !== 'ALL'
      ? allTargets.find((t) => (t.recipe?.id || t.target?.key) === selectedTargetId)
      : (bestTarget ? allTargets.find((t) => t.target?.key === bestTarget.target?.key) : allTargets[0])
    if (focusObj?.routes) {
      const ml = finiteNumber(focusObj.routes.marketLow?.cost)
      const gc = finiteNumber(focusObj.routes.gacha?.cost)
      if (ml != null && gc != null && gc > 0) {
        const diff = gc - ml
        const pct = Math.round((diff / gc) * 100)
        gachaSavingText = diff >= 0 ? `省 ${fmtPrice(round2(diff))}` : `贵 ${fmtPrice(round2(-diff))}`
        gachaSavingSub = diff >= 0 ? `市场较抽取省 ${pct}%` : `抽取期望低 ${-pct}%`
      }
    }

    let etaText = '—'
    let etaSub = '需要积分速率数据'
    if (summary?.state === 'feasible') {
      etaText = '立即达成'
      etaSub = remaining != null ? `合成后余 ${fmtPrice(round2(remaining))} 积分` : '当前积分充足'
    } else if (shortfall > 0) {
      if (dailyEarnRate != null && dailyEarnRate > 0) {
        const days = Math.ceil(shortfall / dailyEarnRate)
        etaText = `约 ${days} 天`
        etaSub = `按日均 +${fmtPrice(round2(dailyEarnRate))} 积分估算`
      } else {
        etaText = `缺 ${fmtPrice(round2(shortfall))}`
        etaSub = '日均净增速不足以估算'
      }
    }

    return {
      primaryMode,
      summary,
      bestName: bestTarget?.target?.name || '暂无目标',
      bestCost,
      shortfall,
      remaining,
      gachaSavingText,
      gachaSavingSub,
      etaText,
      etaSub,
    }
  }

  function renderKpis(payload) {
    const info = computeBestSummary(payload)
    const stateLabel = info.summary?.state === 'feasible'
      ? '当前可行'
      : info.summary?.state === 'insufficient'
        ? '积分不足'
        : '等待数据'
    els.kpis.innerHTML =
      `<div class="lsb-extra-kpi-card"><small>推荐 UR 目标</small><strong>${escHtml(info.bestName)}</strong><span class="lsb-extra-kpi-sub">${escHtml(stateLabel)}</span></div>` +
      `<div class="lsb-extra-kpi-card"><small>最优路径成本</small><strong class="lsb-extra-num">${info.bestCost != null ? `${escHtml(fmtPrice(round2(info.bestCost)))} 积分` : '未知'}</strong><span class="lsb-extra-kpi-sub">${payload?.inventoryAvailable ? '已计入当前库存' : '未计入库存'}</span></div>` +
      `<div class="lsb-extra-kpi-card"><small>相对抽取 ROI</small><strong class="lsb-extra-num">${escHtml(info.gachaSavingText)}</strong><span class="lsb-extra-kpi-sub">${escHtml(info.gachaSavingSub)}</span></div>` +
      `<div class="lsb-extra-kpi-card"><small>达成 ETA</small><strong class="lsb-extra-num">${escHtml(info.etaText)}</strong><span class="lsb-extra-kpi-sub">${escHtml(info.etaSub)}</span></div>`
  }

  function renderTargetPills(payload) {
    const targets = extractTargets(payload?.plans)
    if (!targets.length) {
      els.targets.replaceChildren()
      return
    }
    if (selectedTargetId !== 'ALL' && !targets.some((t) => (t.recipe?.id || t.target?.key) === selectedTargetId)) {
      selectedTargetId = 'ALL'
    }
    const frag = doc.createDocumentFragment()
    const allBtn = doc.createElement('button')
    allBtn.type = 'button'
    allBtn.className = `lsb-title-quotes-chip${selectedTargetId === 'ALL' ? ' is-primary' : ''}`
    allBtn.setAttribute('data-planner-target-id', 'ALL')
    allBtn.textContent = `全部 UR (${targets.length})`
    frag.appendChild(allBtn)

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]
      const tid = t.recipe?.id || t.target?.key || String(i)
      const btn = doc.createElement('button')
      btn.type = 'button'
      btn.className = `lsb-title-quotes-chip${selectedTargetId === tid ? ' is-primary' : ''}`
      btn.setAttribute('data-planner-target-id', tid)
      btn.textContent = t.target?.name || t.target?.key || '未知 UR'
      frag.appendChild(btn)
    }
    els.targets.replaceChildren(frag)
  }

  function renderModeSection(modeKey, label, result) {
    const summary = result?.summary
    const summaryText = summary?.state === 'feasible'
      ? `当前可行：${summary.bestFeasible?.target?.name || '未知目标'}`
      : summary?.state === 'insufficient'
        ? `全部不足：${summary.nearest?.target?.name || '未知目标'}`
        : '无法判断'
    const badgeCls = summary?.state === 'feasible' ? 'is-ok' : summary?.state === 'insufficient' ? 'is-warn' : 'is-unavailable'

    const rawTargets = Array.isArray(result?.targets) ? result.targets : []
    const visibleTargets = selectedTargetId === 'ALL'
      ? rawTargets
      : rawTargets.filter((t) => (t.recipe?.id || t.target?.key) === selectedTargetId)

    const cardsHtml = visibleTargets.map((target) => {
      const routes = target.routes || {}
      const best = bestRouteKind(routes)
      const routeRows = [
        ['market-low', '市场最低挂单', routes.marketLow],
        ['market-median', '市场中位价估算', routes.marketMedian],
        ['gacha', '抽取路线', routes.gacha],
      ].map(([kind, rLabel, route]) => {
        const isOpt = best === kind
        const status = route?.status || 'unavailable'
        const note = kind === 'gacha'
          ? (route?.approximate ? '近似期望值，不保证实际结果' : '期望值，不保证实际结果')
          : ''
        return `<div class="lsb-extra-route-row${isOpt ? ' is-optimal' : ''}" data-workbench-route="${kind}" data-status="${escHtml(status)}">` +
          `<b>${escHtml(rLabel)}${isOpt ? ' <span class="lsb-extra-badge is-best">最优</span>' : ''}</b>` +
          `<span class="lsb-extra-num">${escHtml(formatRouteText(route, kind))}</span>` +
          `<span>${routeActionBadge(kind, route)}</span>` +
          (note ? `<em>${escHtml(note)}</em>` : '') +
          renderRouteStepsHtml(route) +
        `</div>`
      }).join('')

      const targetMatKeys = []
      const seenMats = new Set()
      const prefRoute = routes.marketLow || routes.marketMedian
      for (const st of Array.isArray(prefRoute?.steps) ? prefRoute.steps : []) {
        if (st?.key && !seenMats.has(st.key)) { seenMats.add(st.key); targetMatKeys.push(st.key) }
      }
      for (const inp of Array.isArray(target.recipe?.inputs) ? target.recipe.inputs : []) {
        if (inp?.key && !seenMats.has(inp.key)) { seenMats.add(inp.key); targetMatKeys.push(inp.key) }
      }
      const matAttr = escHtml(targetMatKeys.join(','))

      return `<article class="lsb-extra-planner-target-card" data-workbench-target data-target-key="${escHtml(target.target?.key || '')}">` +
        `<div class="lsb-extra-planner-target-head">` +
          `<h4><span class="lsb-extra-pill" data-rarity="UR">UR</span>${escHtml(target.target?.name || target.target?.key || '未知 UR')}</h4>` +
          `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">` +
            (target.recipe?.id ? `<span class="lsb-row-desc lsb-extra-num">#${escHtml(target.recipe.id)}${target.recipe?.fee ? ` · 手续费 ${escHtml(target.recipe.fee)}` : ''}</span>` : '') +
            (targetMatKeys.length ? `<button type="button" class="lsb-extra-btn is-sm" data-planner-highlight-materials="${matAttr}" title="在熔炼页高亮所需材料">高亮材料</button>` : '') +
            (targetMatKeys.length ? `<button type="button" class="lsb-extra-btn is-sm" data-planner-select-materials="${matAttr}" title="在熔炼页一键勾选所需材料">勾选材料</button>` : '') +
          `</div>` +
        `</div>` +
        routeRows +
      `</article>`
    }).join('')

    return `<section class="lsb-extra-section" data-workbench-mode="${escHtml(modeKey)}">` +
      `<div class="lsb-extra-section-head">` +
        `<h3>${escHtml(label)}</h3>` +
        `<span class="lsb-extra-badge ${badgeCls}">${escHtml(summaryText)}</span>` +
      `</div>` +
      `<p class="lsb-row-desc" style="margin:0 0 6px">${escHtml(summaryText)}</p>` +
      (cardsHtml || '<div class="lsb-empty">暂无可解析的 UR 配方数据。</div>') +
    `</section>`
  }

  function render(payload) {
    if (disposed) return
    lastPayload = payload || {}
    renderKpis(lastPayload)
    renderTargetPills(lastPayload)

    els.modeSeg.querySelectorAll('[data-planner-mode-opt]').forEach((b) => {
      b.classList.toggle('is-primary', b.getAttribute('data-planner-mode-opt') === modeFilter)
    })

    const invAvail = lastPayload.inventoryAvailable === true
    const invStatus = lastPayload.sources?.inventory?.status
    if (!invAvail && (invStatus === 'unavailable' || invStatus === 'stale')) {
      els.warning.hidden = false
      els.warning.textContent = `计入当前库存：${lastPayload.sources?.inventory?.error || '无法确认库存数据'}。`
    } else {
      els.warning.hidden = true
    }

    const parts = []
    if (modeFilter === 'both' || modeFilter === 'no-inventory') {
      parts.push(renderModeSection('no-inventory', '不计库存', lastPayload.plans?.modes?.noInventory))
    }
    if (modeFilter === 'both' || modeFilter === 'inventory') {
      parts.push(renderModeSection('inventory', '计入当前库存', invAvail ? lastPayload.plans?.modes?.inventory : null))
    }
    els.modesHost.innerHTML = parts.join('')
  }

  const onClick = (e) => {
    const modeBtn = e.target?.closest?.('[data-planner-mode-opt]')
    if (modeBtn) {
      modeFilter = modeBtn.getAttribute('data-planner-mode-opt') || 'both'
      render(lastPayload)
      return
    }
    const targetBtn = e.target?.closest?.('[data-planner-target-id]')
    if (targetBtn) {
      selectedTargetId = targetBtn.getAttribute('data-planner-target-id') || 'ALL'
      render(lastPayload)
      if (selectedTargetId !== 'ALL') onSelectTarget?.(selectedTargetId)
      return
    }
    const matBtn = e.target?.closest?.('[data-planner-material-key]')
    if (matBtn) {
      const key = matBtn.getAttribute('data-planner-material-key')
      if (key) onSelectMaterial?.(key)
      return
    }
    const hlBtn = e.target?.closest?.('[data-planner-highlight-materials]')
    if (hlBtn) {
      const keys = (hlBtn.getAttribute('data-planner-highlight-materials') || '').split(',').filter(Boolean)
      if (keys.length) onHighlightMaterials?.(keys)
      return
    }
    const selBtn = e.target?.closest?.('[data-planner-select-materials]')
    if (selBtn) {
      const keys = (selBtn.getAttribute('data-planner-select-materials') || '').split(',').filter(Boolean)
      if (keys.length) onSelectMaterials?.(keys)
    }
  }

  root.addEventListener('click', onClick)

  function dispose() {
    if (disposed) return
    disposed = true
    root.removeEventListener('click', onClick)
    root.remove()
  }

  return {
    root,
    update: render,
    selectTarget(id) {
      selectedTargetId = id || 'ALL'
      render(lastPayload)
    },
    setMode(mode) {
      modeFilter = ['both', 'inventory', 'no-inventory'].includes(mode) ? mode : 'both'
      render(lastPayload)
    },
    getState: () => ({ modeFilter, selectedTargetId }),
    dispose,
  }
}
