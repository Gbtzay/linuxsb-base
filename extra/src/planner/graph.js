/**
 * Precompiled integer-indexed CSR Recipe DAG, Reverse Dependency Index,
 * CSR Order-Book Index with Prefix Sums, Inventory Vector, and Gacha Pool Matrix
 * for linuxsb-extra UR Forge Planner.
 *
 * Uses shared TypedArray contracts from `../contracts.js` (`TitleInterner`,
 * `createRecipeGraphBuffer`, `createOrderBookBuffer`, `RARITY_CODE`).
 */

import {
  PLANNER_CONSTANTS,
  RARITY_CODE,
  createOrderBookBuffer,
  createRecipeGraphBuffer,
  createTitleInterner,
  encodeRarity,
  growTypedArray,
  splitKey,
} from '../contracts.js'

export const ISSUE_NONE = 0
export const ISSUE_FEE_MISSING = 1
export const ISSUE_RECIPE_CYCLE = 2

const ZH_COLLATOR = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('zh-CN') : null
const compareZh = (a, b) => (ZH_COLLATOR ? ZH_COLLATOR.compare(a, b) : a.localeCompare(b, 'zh-CN'))

export function issueCodeToReason(code) {
  if (code === ISSUE_FEE_MISSING) return 'fee-missing'
  if (code === ISSUE_RECIPE_CYCLE) return 'recipe-cycle'
  return null
}

/* ── In-Place Listing Slice Sorter (Zero Allocations) ────────────────────── */

function sortListingSlice(prices, qtys, listingIndices, left, right) {
  const len = right - left
  if (len <= 1) return
  if (len <= 24) {
    for (let i = left + 1; i < right; i++) {
      const p = prices[i]
      const q = qtys[i]
      const li = listingIndices[i]
      let j = i - 1
      while (j >= left && (prices[j] > p || (prices[j] === p && listingIndices[j] > li))) {
        prices[j + 1] = prices[j]
        qtys[j + 1] = qtys[j]
        listingIndices[j + 1] = listingIndices[j]
        j--
      }
      prices[j + 1] = p
      qtys[j + 1] = q
      listingIndices[j + 1] = li
    }
    return
  }

  // Iterative quicksort with median-of-three pivot
  const stackL = [left]
  const stackR = [right - 1]
  while (stackL.length > 0) {
    const lo = stackL.pop()
    const hi = stackR.pop()
    if (hi - lo < 24) {
      for (let i = lo + 1; i <= hi; i++) {
        const p = prices[i]
        const q = qtys[i]
        const li = listingIndices[i]
        let j = i - 1
        while (j >= lo && (prices[j] > p || (prices[j] === p && listingIndices[j] > li))) {
          prices[j + 1] = prices[j]
          qtys[j + 1] = qtys[j]
          listingIndices[j + 1] = listingIndices[j]
          j--
        }
        prices[j + 1] = p
        qtys[j + 1] = q
        listingIndices[j + 1] = li
      }
      continue
    }

    const mid = (lo + hi) >>> 1
    const pivotP = prices[mid]
    const pivotLi = listingIndices[mid]
    let i = lo
    let j = hi
    while (i <= j) {
      while (prices[i] < pivotP || (prices[i] === pivotP && listingIndices[i] < pivotLi)) i++
      while (prices[j] > pivotP || (prices[j] === pivotP && listingIndices[j] > pivotLi)) j--
      if (i <= j) {
        const tp = prices[i]; prices[i] = prices[j]; prices[j] = tp
        const tq = qtys[i]; qtys[i] = qtys[j]; qtys[j] = tq
        const tl = listingIndices[i]; listingIndices[i] = listingIndices[j]; listingIndices[j] = tl
        i++
        j--
      }
    }
    if (lo < j) { stackL.push(lo); stackR.push(j) }
    if (i < hi) { stackL.push(i); stackR.push(hi) }
  }
}

/* ── Module-Level Build Scratch Buffers (Zero Temporary TypedArray Churn) ── */

let _gLeafQty = new Float64Array(256)
let _gLeafStamp = new Int32Array(256)
let _gInTrail = new Uint8Array(256)
let _gDepStamp = new Int32Array(256)
let _gRevCounts = new Uint32Array(256)
let _gRevWrite = new Uint32Array(256)
let _gCraftStamp = new Int32Array(256)
let _gCraftTrail = new Uint8Array(256)
let _gStampSeq = 0
let _gDepSeq = 0
let _gCraftSeq = 0

function ensureGraphScratch(size) {
  if (_gLeafQty.length >= size) return
  let cap = _gLeafQty.length
  while (cap < size) cap *= 2
  _gLeafQty = new Float64Array(cap)
  _gLeafStamp = new Int32Array(cap)
  _gInTrail = new Uint8Array(cap)
  _gDepStamp = new Int32Array(cap)
  _gRevCounts = new Uint32Array(cap)
  _gRevWrite = new Uint32Array(cap)
  _gCraftStamp = new Int32Array(cap)
  _gCraftTrail = new Uint8Array(cap)
  _gStampSeq = 0
  _gDepSeq = 0
  _gCraftSeq = 0
}

let _obTids = new Uint32Array(1024)
let _obPrices = new Float64Array(1024)
let _obQtys = new Uint32Array(1024)
let _obIdx = new Int32Array(1024)
let _obCounts = new Uint32Array(256)
let _obWritePos = new Uint32Array(256)

function ensureObListingScratch(size) {
  if (_obTids.length >= size) return
  let cap = _obTids.length
  while (cap < size) cap *= 2
  _obTids = new Uint32Array(cap)
  _obPrices = new Float64Array(cap)
  _obQtys = new Uint32Array(cap)
  _obIdx = new Int32Array(cap)
}

let _gEdgeTids = new Uint32Array(256)
let _gEdgeQtys = new Float64Array(256)
let _gEdgeOffsets = new Uint32Array(65)
let _gTargetTids = new Uint32Array(64)
let _obTitleKeyTids = new Uint32Array(256)

function ensureGraphEdgeScratch(edges, recipes) {
  if (_gEdgeTids.length < edges) {
    let cap = _gEdgeTids.length
    while (cap < edges) cap *= 2
    _gEdgeTids = new Uint32Array(cap)
    _gEdgeQtys = new Float64Array(cap)
  }
  if (_gTargetTids.length < recipes) {
    let cap = _gTargetTids.length
    while (cap < recipes) cap *= 2
    _gTargetTids = new Uint32Array(cap)
  }
  if (_gEdgeOffsets.length < recipes + 1) {
    let cap = _gEdgeOffsets.length
    while (cap < recipes + 1) cap *= 2
    _gEdgeOffsets = new Uint32Array(cap)
  }
}

function fastEncodeRarity(r) {
  if (r === 'UR') return RARITY_CODE.UR
  if (r === 'SSR') return RARITY_CODE.SSR
  if (r === 'SR') return RARITY_CODE.SR
  if (r === 'R') return RARITY_CODE.R
  if (r === 'N') return RARITY_CODE.N
  return encodeRarity(r)
}

// Module-level scalar accumulators for synchronous non-reentrant Pass 3 expansion (zero per-UR closures)
let _gExpFeeAcc = 0
let _gExpIssueCode = 0
let _gUsedSub = false
let _gTouchedLen = 0

function _graphExpandDfs(
  curRecipeIdx, scale, list, recipeIds, fee, edgeOffsets, edgeInputTitleId, edgeInputQty,
  recipeIndexByTarget, titleCount, interner, eStamp, depMark, deps, steps, expOrder, touchedBox,
) {
  const rFee = fee[curRecipeIdx]
  if (!(rFee >= 0)) {
    if (_gExpIssueCode === ISSUE_NONE) _gExpIssueCode = ISSUE_FEE_MISSING
    return
  }
  const curTarget = list[curRecipeIdx]?.target
  steps.push({
    kind: 'recipe',
    id: recipeIds[curRecipeIdx],
    target: curTarget,
    qty: scale,
    fee: rFee * scale,
  })
  _gExpFeeAcc += rFee * scale

  const s = edgeOffsets[curRecipeIdx]
  const e = edgeOffsets[curRecipeIdx + 1]
  const depStamp = _gDepStamp
  const leafStamp = _gLeafStamp
  const leafQtyScratch = _gLeafQty
  const inTrail = _gInTrail
  for (let edge = s; edge < e; edge++) {
    const inpTid = edgeInputTitleId[edge]
    const inpQty = edgeInputQty[edge] * scale
    if (depStamp[inpTid] !== depMark) {
      depStamp[inpTid] = depMark
      if (_gTouchedLen >= touchedBox.arr.length) touchedBox.arr = growU32(touchedBox.arr, _gTouchedLen + 1)
      touchedBox.arr[_gTouchedLen++] = inpTid
      if (deps) deps.push(inpTid)
    }
    const childIdx = inpTid < titleCount ? recipeIndexByTarget[inpTid] : -1
    if (childIdx < 0) {
      if (leafStamp[inpTid] !== eStamp) {
        leafStamp[inpTid] = eStamp
        leafQtyScratch[inpTid] = inpQty
        expOrder.push(inpTid)
      } else {
        leafQtyScratch[inpTid] += inpQty
      }
      continue
    }
    _gUsedSub = true
    if (inTrail[inpTid]) {
      if (_gExpIssueCode === ISSUE_NONE) _gExpIssueCode = ISSUE_RECIPE_CYCLE
      steps.push({
        kind: 'direct',
        key: interner.keys[inpTid],
        name: interner.names[inpTid],
        rarity: interner.rarities[inpTid],
        qty: inpQty,
      })
      if (leafStamp[inpTid] !== eStamp) {
        leafStamp[inpTid] = eStamp
        leafQtyScratch[inpTid] = inpQty
        expOrder.push(inpTid)
      } else {
        leafQtyScratch[inpTid] += inpQty
      }
      continue
    }
    inTrail[inpTid] = 1
    _graphExpandDfs(
      childIdx, inpQty, list, recipeIds, fee, edgeOffsets, edgeInputTitleId, edgeInputQty,
      recipeIndexByTarget, titleCount, interner, eStamp, depMark, deps, steps, expOrder, touchedBox,
    )
    inTrail[inpTid] = 0
  }
}

function _graphCollectCraft(tid, titleCount, recipeIndexByTarget, fee, edgeOffsets, edgeInputTitleId, cMark, localCraft) {
  const subIdx = tid < titleCount ? recipeIndexByTarget[tid] : -1
  if (subIdx < 0 || _gCraftTrail[tid] || !(fee[subIdx] >= 0)) return
  if (_gCraftStamp[tid] === cMark) return
  _gCraftStamp[tid] = cMark
  _gCraftTrail[tid] = 1
  const cs = edgeOffsets[subIdx]
  const ce = edgeOffsets[subIdx + 1]
  for (let edge = cs; edge < ce; edge++) {
    _graphCollectCraft(edgeInputTitleId[edge], titleCount, recipeIndexByTarget, fee, edgeOffsets, edgeInputTitleId, cMark, localCraft)
  }
  _gCraftTrail[tid] = 0
  localCraft.push(tid)
}

function ensureObTitleScratch(size) {
  if (_obCounts.length >= size) return
  let cap = _obCounts.length
  while (cap < size) cap *= 2
  _obCounts = new Uint32Array(cap)
  _obWritePos = new Uint32Array(cap)
  _obTitleKeyTids = new Uint32Array(cap)
}

function toU32(arr) {
  const n = arr.length
  const out = new Uint32Array(n)
  for (let i = 0; i < n; i++) out[i] = arr[i]
  return out
}

function toF64(arr) {
  const n = arr.length
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) out[i] = arr[i]
  return out
}

function toI32(arr) {
  const n = arr.length
  const out = new Int32Array(n)
  for (let i = 0; i < n; i++) out[i] = arr[i]
  return out
}

function growU32(arr, minLen) {
  if (arr && arr.length >= minLen) return arr
  let cap = arr ? arr.length : 64
  while (cap < minLen) cap *= 2
  const next = new Uint32Array(cap)
  if (arr) next.set(arr)
  return next
}

function growF64(arr, minLen) {
  if (arr && arr.length >= minLen) return arr
  let cap = arr ? arr.length : 64
  while (cap < minLen) cap *= 2
  const next = new Float64Array(cap)
  if (arr) next.set(arr)
  return next
}

function growI32(arr, minLen) {
  if (arr && arr.length >= minLen) return arr
  let cap = arr ? arr.length : 64
  while (cap < minLen) cap *= 2
  const next = new Int32Array(cap)
  if (arr) next.set(arr)
  return next
}

function growU8(arr, minLen) {
  if (arr && arr.length >= minLen) return arr
  let cap = arr ? arr.length : 64
  while (cap < minLen) cap *= 2
  const next = new Uint8Array(cap)
  if (arr) next.set(arr)
  return next
}

/* ── CSR Recipe DAG Compiler ─────────────────────────────────────────────── */

/**
 * Compile recipe objects into a flat integer-indexed CSR Recipe DAG with:
 * - Pre-aggregated direct inputs CSR (`directOffsets`, `directTitleId`, `directQty`)
 * - Pre-expanded leaf inputs CSR (`expandedOffsets`, `expandedTitleId`, `expandedQty`, `expandedFee`, `expandedIssue`)
 * - Reverse dependency CSR (`revOffsets`, `revUrPos`) for O(deg) incremental re-solve
 * - Pre-sorted UR recipe index list (`urIndices`)
 */
export function compileRecipeGraph(recipes, interner = createTitleInterner(), { buildReverseDeps = true, reuseGraph = null } = {}) {
  const list = Array.isArray(recipes) ? recipes : []
  const recipeCount = list.length

  // Single merged pass: intern all targets & inputs into scratch buffers (zero redundant idOf or second input scan)
  ensureGraphEdgeScratch(Math.max(16, recipeCount * 4), Math.max(16, recipeCount))
  const keyMap = interner && interner._keyToId instanceof Map ? interner._keyToId : null
  let edgeCount = 0
  for (let r = 0; r < recipeCount; r++) {
    const rec = list[r]
    const target = rec?.target
    const tk = target?.key
    if (tk) {
      let tid = keyMap && typeof tk === 'string' ? keyMap.get(tk) : undefined
      if (tid === undefined) tid = interner.intern(tk)
      _gTargetTids[r] = tid
    } else if (target?.name) {
      _gTargetTids[r] = interner.intern(target.name, target.rarity || '')
    } else {
      _gTargetTids[r] = 0xffffffff
    }
    _gEdgeOffsets[r] = edgeCount
    const ins = rec?.inputs
    if (Array.isArray(ins)) {
      const iLen = ins.length
      if (edgeCount + iLen > _gEdgeTids.length) {
        ensureGraphEdgeScratch(edgeCount + iLen, recipeCount)
      }
      for (let j = 0; j < iLen; j++) {
        const inp = ins[j]
        if (!inp) continue
        const ik = inp.key
        if (!ik) continue
        const qty = Number(inp.qty)
        if (!Number.isFinite(qty) || qty <= 0) continue
        let tid = keyMap && typeof ik === 'string' ? keyMap.get(ik) : undefined
        if (tid === undefined) tid = interner.intern(ik)
        _gEdgeTids[edgeCount] = tid
        _gEdgeQtys[edgeCount] = qty
        edgeCount++
      }
    }
  }
  _gEdgeOffsets[recipeCount] = edgeCount

  const titleCount = Math.max(1, interner.size)
  let buf
  const recipeIds = new Array(recipeCount)
  if (reuseGraph && reuseGraph.buffer) {
    // Only reuse pure numeric TypedArrays (zero JS object references -> zero V8 old-to-new write barriers!)
    const prevBuf = reuseGraph.buffer
    const targetTitleId = growU32(prevBuf.targetTitleId, Math.max(1, recipeCount))
    const targetRarityCode = growU8(prevBuf.targetRarityCode, Math.max(1, recipeCount))
    const fee = growF64(prevBuf.fee, Math.max(1, recipeCount))
    const edgeOffsets = growU32(prevBuf.edgeOffsets, recipeCount + 1)
    const edgeInputTitleId = growU32(prevBuf.edgeInputTitleId, Math.max(1, edgeCount))
    const edgeInputQty = growF64(prevBuf.edgeInputQty, Math.max(1, edgeCount))
    const recipeIndexByTarget = growI32(prevBuf.recipeIndexByTarget, titleCount)
    recipeIndexByTarget.fill(-1, 0, titleCount)
    buf = {
      recipeCount,
      edgeCount,
      titleCount,
      recipeIds,
      targetTitleId,
      targetRarityCode,
      fee,
      edgeOffsets,
      edgeInputTitleId,
      edgeInputQty,
      recipeIndexByTarget,
    }
  } else {
    buf = createRecipeGraphBuffer(recipeCount, edgeCount, titleCount)
    buf.recipeIds = recipeIds
  }
  const {
    targetTitleId,
    targetRarityCode,
    fee,
    edgeOffsets,
    edgeInputTitleId,
    edgeInputQty,
    recipeIndexByTarget,
  } = buf

  edgeOffsets.set(_gEdgeOffsets.subarray(0, recipeCount + 1))
  edgeInputTitleId.set(_gEdgeTids.subarray(0, edgeCount))
  edgeInputQty.set(_gEdgeQtys.subarray(0, edgeCount))

  // Pass 2: populate recipe metadata (zero Map lookups, zero input re-scans!)
  const urList = []

  for (let r = 0; r < recipeCount; r++) {
    const rec = list[r]
    const rawId = rec?.id
    recipeIds[r] = rawId != null ? (typeof rawId === 'string' ? rawId : String(rawId)) : `recipe-${r + 1}`
    const rawTid = _gTargetTids[r]
    const hasTarget = rawTid !== 0xffffffff
    const tid = hasTarget ? rawTid : 0
    const target = rec?.target
    const rCode = target?.rarity ? fastEncodeRarity(target.rarity) : (hasTarget ? interner.rarityCodes[tid] : 0)
    targetTitleId[r] = tid
    targetRarityCode[r] = rCode
    const rawFee = rec?.fee
    const f = typeof rawFee === 'number'
      ? rawFee
      : (rawFee == null || (typeof rawFee === 'string' && !rawFee.trim()) ? NaN : Number(rawFee))
    fee[r] = Number.isFinite(f) && f >= 0 ? f : NaN

    if (hasTarget && tid < recipeIndexByTarget.length && recipeIndexByTarget[tid] === -1) {
      recipeIndexByTarget[tid] = r
    }
    if (hasTarget && rCode === RARITY_CODE.UR) {
      urList.push(r)
    }
  }

  // Sort UR recipe indices in deterministic legacy order once at compile time
  urList.sort((a, b) => {
    const ka = interner.keys[targetTitleId[a]] || ''
    const kb = interner.keys[targetTitleId[b]] || ''
    return compareZh(ka, kb) || (recipeIds[a] < recipeIds[b] ? -1 : recipeIds[a] > recipeIds[b] ? 1 : 0)
  })
  const urIndices = toI32(urList)

  // Pass 3: Precompute aggregated direct inputs CSR, expanded leaf CSR, compact touchedTids CSR,
  // and topologically ordered craftable intermediate nodes CSR per recipe.
  const finalTitleCount = Math.max(1, interner.size)
  ensureGraphScratch(finalTitleCount)
  if (_gStampSeq > 0x70000000) { _gLeafStamp.fill(0); _gStampSeq = 0 }
  if (_gDepSeq > 0x70000000) { _gDepStamp.fill(0); _gDepSeq = 0 }
  if (_gCraftSeq > 0x70000000) { _gCraftStamp.fill(0); _gCraftSeq = 0 }
  const leafQtyScratch = _gLeafQty
  const leafStamp = _gLeafStamp
  const inTrail = _gInTrail
  const depStamp = _gDepStamp
  const craftStamp = _gCraftStamp
  const craftTrail = _gCraftTrail

  const directOffsets = reuseGraph ? growU32(reuseGraph.directOffsets, recipeCount + 1) : new Uint32Array(recipeCount + 1)
  let directTitleId = reuseGraph ? growU32(reuseGraph.directTitleId, Math.max(16, edgeCount)) : new Uint32Array(Math.max(16, edgeCount))
  let directQty = reuseGraph ? growF64(reuseGraph.directQty, Math.max(16, edgeCount)) : new Float64Array(Math.max(16, edgeCount))
  let directLen = 0

  const expandedOffsets = reuseGraph ? growU32(reuseGraph.expandedOffsets, recipeCount + 1) : new Uint32Array(recipeCount + 1)
  let expandedTitleId = reuseGraph ? growU32(reuseGraph.expandedTitleId, Math.max(16, edgeCount * 2)) : new Uint32Array(Math.max(16, edgeCount * 2))
  let expandedQty = reuseGraph ? growF64(reuseGraph.expandedQty, Math.max(16, edgeCount * 2)) : new Float64Array(Math.max(16, edgeCount * 2))
  let expandedLen = 0
  const expandedFee = reuseGraph ? growF64(reuseGraph.expandedFee, Math.max(1, recipeCount)) : new Float64Array(recipeCount)
  const expandedIssue = reuseGraph ? growU8(reuseGraph.expandedIssue, Math.max(1, recipeCount)) : new Uint8Array(recipeCount)
  const expandedHasSub = reuseGraph ? growU8(reuseGraph.expandedHasSub, Math.max(1, recipeCount)) : new Uint8Array(recipeCount)
  const expandedSteps = new Array(recipeCount)

  const touchedOffsets = reuseGraph ? growU32(reuseGraph.touchedOffsets, recipeCount + 1) : new Uint32Array(recipeCount + 1)
  let touchedTids = reuseGraph ? growU32(reuseGraph.touchedTids, Math.max(16, edgeCount * 2)) : new Uint32Array(Math.max(16, edgeCount * 2))
  let touchedLen = 0
  const craftOffsets = reuseGraph ? growU32(reuseGraph.craftOffsets, recipeCount + 1) : new Uint32Array(recipeCount + 1)
  let craftTids = reuseGraph ? growU32(reuseGraph.craftTids, Math.max(16, recipeCount)) : new Uint32Array(Math.max(16, recipeCount))
  let craftLen = 0

  const urDepSets = buildReverseDeps ? new Array(urIndices.length) : null
  const urPosByRecipe = buildReverseDeps ? new Int32Array(recipeCount) : null
  if (buildReverseDeps) {
    urPosByRecipe.fill(-1)
    for (let u = 0; u < urIndices.length; u++) {
      urPosByRecipe[urIndices[u]] = u
      urDepSets[u] = []
    }
  }

  let hasAnySubRecipe = false
  const directOrder = []
  const expOrder = []
  const localCraft = []

  for (let r = 0; r < recipeCount; r++) {
    // In one-shot planning (`!buildReverseDeps`), non-UR recipes are only traversed as
    // sub-recipes via forward CSR (`edgeOffsets`), never queried as UR targets.
    if (!buildReverseDeps && targetRarityCode[r] !== RARITY_CODE.UR) {
      directOffsets[r] = directLen
      expandedOffsets[r] = expandedLen
      touchedOffsets[r] = touchedLen
      craftOffsets[r] = craftLen
      expandedFee[r] = fee[r] >= 0 ? fee[r] : 0
      expandedIssue[r] = fee[r] >= 0 ? ISSUE_NONE : ISSUE_FEE_MISSING
      expandedHasSub[r] = 0
      expandedSteps[r] = null
      continue
    }

    const uPos = buildReverseDeps ? urPosByRecipe[r] : -1
    const deps = uPos >= 0 ? urDepSets[uPos] : null
    touchedOffsets[r] = touchedLen
    const depMark = ++_gDepSeq

    // 3a. Aggregate direct inputs preserving first-seen order
    directOffsets[r] = directLen
    const dStamp = ++_gStampSeq
    directOrder.length = 0
    const eStart = edgeOffsets[r]
    const eEnd = edgeOffsets[r + 1]
    for (let e = eStart; e < eEnd; e++) {
      const tid = edgeInputTitleId[e]
      const qty = edgeInputQty[e]
      if (depStamp[tid] !== depMark) {
        depStamp[tid] = depMark
        if (touchedLen >= touchedTids.length) touchedTids = growU32(touchedTids, touchedLen + 1)
        touchedTids[touchedLen++] = tid
        if (deps) deps.push(tid)
      }
      if (leafStamp[tid] !== dStamp) {
        leafStamp[tid] = dStamp
        leafQtyScratch[tid] = qty
        directOrder.push(tid)
      } else {
        leafQtyScratch[tid] += qty
      }
    }
    const dOrdLen = directOrder.length
    if (directLen + dOrdLen > directTitleId.length) {
      directTitleId = growU32(directTitleId, directLen + dOrdLen)
      directQty = growF64(directQty, directLen + dOrdLen)
    }
    for (let k = 0; k < dOrdLen; k++) {
      const tid = directOrder[k]
      directTitleId[directLen] = tid
      directQty[directLen] = leafQtyScratch[tid]
      directLen++
    }

    // Check fast whether any direct input has a sub-recipe
    let hasSubEdge = false
    for (let k = 0; k < dOrdLen; k++) {
      const tid = directOrder[k]
      if (tid < titleCount && recipeIndexByTarget[tid] >= 0) {
        hasSubEdge = true
        break
      }
    }

    expandedOffsets[r] = expandedLen
    craftOffsets[r] = craftLen

    if (!hasSubEdge) {
      const rFee = fee[r]
      expandedFee[r] = rFee >= 0 ? rFee : 0
      expandedIssue[r] = rFee >= 0 ? ISSUE_NONE : ISSUE_FEE_MISSING
      expandedHasSub[r] = 0
      expandedSteps[r] = null
      if (expandedLen + dOrdLen > expandedTitleId.length) {
        expandedTitleId = growU32(expandedTitleId, expandedLen + dOrdLen)
        expandedQty = growF64(expandedQty, expandedLen + dOrdLen)
      }
      for (let k = 0; k < dOrdLen; k++) {
        const tid = directOrder[k]
        expandedTitleId[expandedLen] = tid
        expandedQty[expandedLen] = leafQtyScratch[tid]
        expandedLen++
      }
      continue
    }

    // 3b. Expand sub-recipes using hoisted DFS & bitset trail (zero Set/closure allocations)
    const eStamp = ++_gStampSeq
    expOrder.length = 0
    const steps = []
    _gExpFeeAcc = 0
    _gExpIssueCode = ISSUE_NONE
    _gUsedSub = false
    _gTouchedLen = touchedLen
    const touchedBox = { arr: touchedTids }

    const rootTid = targetTitleId[r]
    inTrail[rootTid] = 1
    _graphExpandDfs(
      r, 1, list, recipeIds, fee, edgeOffsets, edgeInputTitleId, edgeInputQty,
      recipeIndexByTarget, titleCount, interner, eStamp, depMark, deps, steps, expOrder, touchedBox,
    )
    inTrail[rootTid] = 0
    touchedTids = touchedBox.arr
    touchedLen = _gTouchedLen

    const eOrdLen = expOrder.length
    if (expandedLen + eOrdLen > expandedTitleId.length) {
      expandedTitleId = growU32(expandedTitleId, expandedLen + eOrdLen)
      expandedQty = growF64(expandedQty, expandedLen + eOrdLen)
    }
    for (let k = 0; k < eOrdLen; k++) {
      const tid = expOrder[k]
      expandedTitleId[expandedLen] = tid
      expandedQty[expandedLen] = leafQtyScratch[tid]
      expandedLen++
    }
    expandedFee[r] = _gExpFeeAcc
    expandedIssue[r] = _gExpIssueCode
    expandedHasSub[r] = _gUsedSub ? 1 : 0
    expandedSteps[r] = steps
    if (_gUsedSub) {
      hasAnySubRecipe = true
      localCraft.length = 0
      const cMark = ++_gCraftSeq
      craftTrail[rootTid] = 1
      for (let edge = eStart; edge < eEnd; edge++) {
        _graphCollectCraft(edgeInputTitleId[edge], titleCount, recipeIndexByTarget, fee, edgeOffsets, edgeInputTitleId, cMark, localCraft)
      }
      craftTrail[rootTid] = 0
      if (craftLen + localCraft.length > craftTids.length) {
        craftTids = growU32(craftTids, craftLen + localCraft.length)
      }
      for (let k = localCraft.length - 1; k >= 0; k--) {
        craftTids[craftLen++] = localCraft[k]
      }
    }
  }
  directOffsets[recipeCount] = directLen
  expandedOffsets[recipeCount] = expandedLen
  touchedOffsets[recipeCount] = touchedLen
  craftOffsets[recipeCount] = craftLen

  // Pass 4: Build reverse dependency CSR (only when needed for incremental updates)
  let revOffsets = null
  let revUrPos = null
  if (buildReverseDeps) {
    const revCounts = _gRevCounts
    for (let t = 0; t < finalTitleCount; t++) revCounts[t] = 0
    let totalRevEdges = 0
    for (let u = 0; u < urIndices.length; u++) {
      const deps = urDepSets[u]
      for (let k = 0; k < deps.length; k++) {
        revCounts[deps[k]]++
        totalRevEdges++
      }
    }
    revOffsets = new Uint32Array(finalTitleCount + 1)
    const revWrite = _gRevWrite
    let revAcc = 0
    for (let t = 0; t < finalTitleCount; t++) {
      revOffsets[t] = revAcc
      revWrite[t] = revAcc
      revAcc += revCounts[t]
    }
    revOffsets[finalTitleCount] = revAcc

    revUrPos = new Int32Array(totalRevEdges)
    for (let u = 0; u < urIndices.length; u++) {
      const deps = urDepSets[u]
      for (let k = 0; k < deps.length; k++) {
        const tid = deps[k]
        revUrPos[revWrite[tid]++] = u
      }
    }
  }

  return {
    buffer: buf,
    interner,
    recipes: list,
    recipeCount,
    edgeCount,
    titleCount: finalTitleCount,
    recipeIds,
    targetTitleId,
    targetRarityCode,
    fee,
    edgeOffsets,
    edgeInputTitleId,
    edgeInputQty,
    recipeIndexByTarget,
    directOffsets,
    directTitleId,
    directQty,
    expandedOffsets,
    expandedTitleId,
    expandedQty,
    expandedFee,
    expandedIssue,
    expandedHasSub,
    expandedSteps,
    touchedOffsets,
    touchedTids,
    craftOffsets,
    craftTids,
    urIndices,
    revOffsets,
    revUrPos,
    hasAnySubRecipe,
  }
}

/* ── CSR Order-Book Compiler (With Prefix-Sum Cost/Qty Arrays) ───────────── */

function buildOrderBookPrefixes(book) {
  const count = book.count
  if (!book.prefixQty || book.prefixQty.length < count) {
    book.prefixQty = new Float64Array(Math.max(16, count))
    book.prefixCost = new Float64Array(Math.max(16, count))
  }
  const { titleCount, titleOffsets, price, qty, prefixQty, prefixCost } = book
  for (let tid = 0; tid < titleCount; tid++) {
    const start = titleOffsets[tid]
    const end = titleOffsets[tid + 1]
    let qAcc = 0
    let cAcc = 0
    for (let i = start; i < end; i++) {
      const q = qty[i]
      qAcc += q
      cAcc += q * price[i]
      prefixQty[i] = qAcc
      prefixCost[i] = cAcc
    }
  }
  book._prefixBuiltCount = count
  book._prefixBuiltFetchedAt = book.fetchedAt
  return book
}

/**
 * Compile market data `{ fetchedAt, listings, titles }` OR adopt an existing
 * `OrderBookBuffer` from `@quotes-eng` zero-copy, attaching CSR `prefixQty` and `prefixCost`.
 */
export function compileOrderBook(market, interner = createTitleInterner(), reuseBook = null, { knownTitlesOnly = false } = {}) {
  // Fast-path: adopt an already-compiled OrderBookBuffer from `@quotes-eng`
  if (
    market
    && market.titleOffsets instanceof Uint32Array
    && market.price instanceof Float64Array
    && market.qty instanceof Uint32Array
    && market.midPriceByTitle instanceof Float64Array
  ) {
    return buildOrderBookPrefixes(market)
  }

  const listings = Array.isArray(market?.listings) ? market.listings : []
  const titles = market?.titles && typeof market.titles === 'object' ? market.titles : null
  const fetchedAt = Number.isFinite(Number(market?.fetchedAt)) ? Number(market.fetchedAt) : 0
  const keyMap = interner && interner._keyToId instanceof Map ? interner._keyToId : null

  // Pass 1: intern title keys (or skip unknown titles when `knownTitlesOnly`) & filter valid listings
  let titleKeys = null
  let tKeyLen = 0
  if (!knownTitlesOnly && titles) {
    titleKeys = Object.keys(titles)
    tKeyLen = titleKeys.length
    if (tKeyLen > _obTitleKeyTids.length) ensureObTitleScratch(tKeyLen)
    for (let i = 0; i < tKeyLen; i++) {
      const k = titleKeys[i]
      let tid = keyMap ? keyMap.get(k) : undefined
      if (tid === undefined) tid = interner.intern(k)
      _obTitleKeyTids[i] = tid
    }
  }

  const rawLen = listings.length
  ensureObListingScratch(rawLen)
  const validTids = _obTids
  const validPrices = _obPrices
  const validQtys = _obQtys
  const validIdx = _obIdx
  let validCount = 0

  if (knownTitlesOnly) {
    for (let i = 0; i < rawLen; i++) {
      const row = listings[i]
      if (!row) continue
      const k = row.key
      if (!k) continue
      const tid = keyMap ? keyMap.get(typeof k === 'string' ? k : String(k)) : interner.idOf(k)
      if (tid === undefined || tid < 0) continue
      const p = Number(row.price)
      const q = Number(row.qty)
      if (!Number.isFinite(p) || p < 0 || !Number.isFinite(q) || q <= 0) continue
      validTids[validCount] = tid
      validPrices[validCount] = p
      validQtys[validCount] = q
      validIdx[validCount] = i
      validCount++
    }
  } else {
    for (let i = 0; i < rawLen; i++) {
      const row = listings[i]
      if (!row) continue
      const k = row.key
      if (!k) continue
      const p = Number(row.price)
      const q = Number(row.qty)
      if (!Number.isFinite(p) || p < 0 || !Number.isFinite(q) || q <= 0) continue
      let tid = keyMap && typeof k === 'string' ? keyMap.get(k) : undefined
      if (tid === undefined) tid = interner.intern(k)
      validTids[validCount] = tid
      validPrices[validCount] = p
      validQtys[validCount] = q
      validIdx[validCount] = i
      validCount++
    }
  }

  const titleCount = Math.max(1, interner.size)
  let book
  if (
    reuseBook
    && reuseBook.capacity >= validCount
    && reuseBook.midPriceByTitle.length >= titleCount
    && reuseBook.titleOffsets.length >= titleCount + 1
  ) {
    book = reuseBook
    book.fetchedAt = fetchedAt
    book.count = validCount
    book.titleCount = titleCount
    book.midPriceByTitle.fill(NaN, 0, titleCount)
    book.loPriceByTitle.fill(NaN, 0, titleCount)
    book.hiPriceByTitle.fill(NaN, 0, titleCount)
    book.supplyByTitle.fill(0, 0, titleCount)
    book._overrides = null
  } else {
    book = createOrderBookBuffer(Math.max(16, validCount), titleCount)
    book.fetchedAt = fetchedAt
    book.count = validCount
    book.titleCount = titleCount
  }

  // Pass 2: counting sort into CSR offsets (zero temporary TypedArray allocations)
  ensureObTitleScratch(titleCount)
  const counts = _obCounts
  const writePos = _obWritePos
  for (let t = 0; t < titleCount; t++) counts[t] = 0
  for (let i = 0; i < validCount; i++) {
    counts[validTids[i]]++
  }
  const { titleOffsets, titleId, price, qty, listingIndex, midPriceByTitle, loPriceByTitle, hiPriceByTitle, supplyByTitle } = book
  let acc = 0
  for (let t = 0; t < titleCount; t++) {
    titleOffsets[t] = acc
    writePos[t] = acc
    acc += counts[t]
  }
  titleOffsets[titleCount] = acc

  // Pass 3: scatter into CSR arrays
  for (let i = 0; i < validCount; i++) {
    const tid = validTids[i]
    const pos = writePos[tid]++
    titleId[pos] = tid
    price[pos] = validPrices[i]
    qty[pos] = validQtys[i]
    listingIndex[pos] = validIdx[i]
  }

  // Pass 4: sort each title's slice & build prefix sums + lo/hi/supply
  if (!book.prefixQty || book.prefixQty.length < validCount) {
    book.prefixQty = new Float64Array(Math.max(16, validCount))
    book.prefixCost = new Float64Array(Math.max(16, validCount))
  }
  const prefixQty = book.prefixQty
  const prefixCost = book.prefixCost

  for (let t = 0; t < titleCount; t++) {
    const start = titleOffsets[t]
    const end = titleOffsets[t + 1]
    if (end - start > 1) {
      sortListingSlice(price, qty, listingIndex, start, end)
    }
    let qAcc = 0
    let cAcc = 0
    for (let i = start; i < end; i++) {
      const q = qty[i]
      qAcc += q
      cAcc += q * price[i]
      prefixQty[i] = qAcc
      prefixCost[i] = cAcc
    }
    if (end > start) {
      loPriceByTitle[t] = price[start]
      hiPriceByTitle[t] = price[end - 1]
      supplyByTitle[t] = qAcc
    }
  }

  // Pass 5: populate mid / lo / hi / supply from `market.titles` (zero redundant idOf lookups)
  if (titles) {
    if (knownTitlesOnly) {
      const keys = interner.keys
      const lim = interner.size
      for (let tid = 0; tid < lim; tid++) {
        const k = keys[tid]
        const row = titles[k]
        if (!row || typeof row !== 'object' || !Object.prototype.hasOwnProperty.call(titles, k)) continue
        const mid = Number(row.mid)
        if (Number.isFinite(mid) && mid >= 0) midPriceByTitle[tid] = mid
        const lo = Number(row.lo)
        if (Number.isFinite(lo) && lo >= 0 && Number.isNaN(loPriceByTitle[tid])) loPriceByTitle[tid] = lo
        const hi = Number(row.hi)
        if (Number.isFinite(hi) && hi >= 0 && Number.isNaN(hiPriceByTitle[tid])) hiPriceByTitle[tid] = hi
        const n = Number(row.n)
        if (Number.isFinite(n) && n >= 0 && supplyByTitle[tid] === 0) supplyByTitle[tid] = n | 0
      }
    } else {
      for (let i = 0; i < tKeyLen; i++) {
        const row = titles[titleKeys[i]]
        if (!row || typeof row !== 'object') continue
        const tid = _obTitleKeyTids[i]
        if (tid >= titleCount) continue
        const mid = Number(row.mid)
        if (Number.isFinite(mid) && mid >= 0) midPriceByTitle[tid] = mid
        const lo = Number(row.lo)
        if (Number.isFinite(lo) && lo >= 0 && Number.isNaN(loPriceByTitle[tid])) loPriceByTitle[tid] = lo
        const hi = Number(row.hi)
        if (Number.isFinite(hi) && hi >= 0 && Number.isNaN(hiPriceByTitle[tid])) hiPriceByTitle[tid] = hi
        const n = Number(row.n)
        if (Number.isFinite(n) && n >= 0 && supplyByTitle[tid] === 0) supplyByTitle[tid] = n | 0
      }
    }
  }

  book._prefixBuiltCount = validCount
  book._prefixBuiltFetchedAt = fetchedAt
  book._overrides = null
  return book
}

/**
 * O(1) / O(L_tid log L_tid) single-title incremental update on a compiled OrderBookBuffer.
 * Avoids rebuilding the entire CSR order book when a single title's quote or listings change.
 */
export function updateOrderBookTitle(book, tid, { mid, lo, hi, supply, listings } = {}) {
  if (!book || tid < 0) return book
  if (tid >= book.midPriceByTitle.length) {
    const prevLen = book.midPriceByTitle.length
    const nextCap = Math.max(tid + 1, prevLen * 2)
    book.midPriceByTitle = growTypedArray(book.midPriceByTitle, nextCap)
    book.loPriceByTitle = growTypedArray(book.loPriceByTitle, nextCap)
    book.hiPriceByTitle = growTypedArray(book.hiPriceByTitle, nextCap)
    book.supplyByTitle = growTypedArray(book.supplyByTitle, nextCap)
    book.midPriceByTitle.fill(NaN, prevLen)
    book.loPriceByTitle.fill(NaN, prevLen)
    book.hiPriceByTitle.fill(NaN, prevLen)
  }

  if (mid !== undefined) {
    const m = Number(mid)
    book.midPriceByTitle[tid] = Number.isFinite(m) && m >= 0 ? m : NaN
  }
  if (lo !== undefined) {
    const v = Number(lo)
    book.loPriceByTitle[tid] = Number.isFinite(v) && v >= 0 ? v : NaN
  }
  if (hi !== undefined) {
    const v = Number(hi)
    book.hiPriceByTitle[tid] = Number.isFinite(v) && v >= 0 ? v : NaN
  }
  if (supply !== undefined) {
    const v = Number(supply)
    book.supplyByTitle[tid] = Number.isFinite(v) && v >= 0 ? (v | 0) : 0
  }

  if (Array.isArray(listings)) {
    const len = listings.length
    const prices = new Float64Array(len)
    const qtys = new Uint32Array(len)
    const idxs = new Int32Array(len)
    let cnt = 0
    for (let i = 0; i < len; i++) {
      const row = listings[i]
      const p = Number(row?.price)
      const q = Number(row?.qty)
      if (!Number.isFinite(p) || p < 0 || !Number.isFinite(q) || q <= 0) continue
      prices[cnt] = p
      qtys[cnt] = q
      idxs[cnt] = i
      cnt++
    }
    if (cnt > 1) sortListingSlice(prices, qtys, idxs, 0, cnt)
    const prefixQty = new Float64Array(cnt)
    const prefixCost = new Float64Array(cnt)
    let qAcc = 0
    let cAcc = 0
    for (let i = 0; i < cnt; i++) {
      const q = qtys[i]
      qAcc += q
      cAcc += q * prices[i]
      prefixQty[i] = qAcc
      prefixCost[i] = cAcc
    }
    if (!book._overrides) book._overrides = new Map()
    book._overrides.set(tid, { count: cnt, prices, qtys, prefixQty, prefixCost, totalQty: qAcc })
    book.supplyByTitle[tid] = qAcc
    book.loPriceByTitle[tid] = cnt > 0 ? prices[0] : NaN
    book.hiPriceByTitle[tid] = cnt > 0 ? prices[cnt - 1] : NaN
  }
  return book
}

/* ── Dense Inventory Vector Compiler ─────────────────────────────────────── */

export function compileInventoryVector(inventory, interner, reuseVec = null, { knownTitlesOnly = false } = {}) {
  if (inventory instanceof Float64Array) {
    if (inventory.length >= interner.size) return inventory
    const grown = new Float64Array(Math.max(16, interner.size))
    grown.set(inventory)
    return grown
  }
  const src = inventory && typeof inventory === 'object' ? inventory : null
  if (knownTitlesOnly) {
    const needed = Math.max(16, interner.size)
    let vec
    if (reuseVec instanceof Float64Array && reuseVec.length >= needed) {
      vec = reuseVec
      vec.fill(0, 0, needed)
    } else {
      vec = new Float64Array(needed)
    }
    if (src) {
      const keys = interner.keys
      const lim = interner.size
      for (let tid = 0; tid < lim; tid++) {
        const k = keys[tid]
        const raw = src[k]
        if (raw === undefined || !Object.prototype.hasOwnProperty.call(src, k)) continue
        const val = Number(raw)
        if (Number.isFinite(val) && val > 0) vec[tid] = val
      }
    }
    return vec
  }
  const keys = src ? Object.keys(src) : []
  const kLen = keys.length
  if (kLen > _obTitleKeyTids.length) ensureObTitleScratch(kLen)
  if (kLen > _obPrices.length) ensureObListingScratch(kLen)
  let validLen = 0
  for (let i = 0; i < kLen; i++) {
    const val = Number(src[keys[i]])
    if (Number.isFinite(val) && val > 0) {
      _obTitleKeyTids[validLen] = interner.intern(keys[i])
      _obPrices[validLen] = val
      validLen++
    }
  }
  const needed = Math.max(16, interner.size)
  let vec
  if (reuseVec instanceof Float64Array && reuseVec.length >= needed) {
    vec = reuseVec
    vec.fill(0, 0, needed)
  } else {
    vec = new Float64Array(needed)
  }
  for (let i = 0; i < validLen; i++) {
    vec[_obTitleKeyTids[i]] = _obPrices[i]
  }
  return vec
}

/* ── Precompiled Gacha Pool Matrix ───────────────────────────────────────── */

const MAX_DENSE_POOL_MATRIX = 65536

export function compileGachaPools(gachaPools, interner = createTitleInterner(), reuseMatrix = null, { knownTitlesOnly = false } = {}) {
  const validPools = []
  let sawIncomplete = false
  const keyMap = interner && interner._keyToId instanceof Map ? interner._keyToId : null
  let gpLen = 0

  for (let i = 0; i < (gachaPools || []).length; i++) {
    const pool = gachaPools[i]
    const drawCost = Number(pool?.drawCost)
    if (!Number.isFinite(drawCost) || drawCost <= 0 || !Array.isArray(pool?.outcomes) || pool.outcomes.length === 0) {
      sawIncomplete = true
      continue
    }
    let total = 0
    let ok = true
    const rawOutcomes = pool.outcomes
    const oLen = rawOutcomes.length
    if (gpLen + oLen > _obTids.length) ensureObListingScratch(gpLen + oLen)
    const poolStart = gpLen

    for (let j = 0; j < oLen; j++) {
      const o = rawOutcomes[j]
      const k = o?.key
      const p = Number(o?.probability)
      if (!k || !Number.isFinite(p) || p < 0 || p > 1) {
        ok = false
        break
      }
      total += p
      if (p > 0) {
        let tid
        if (knownTitlesOnly) {
          tid = keyMap ? keyMap.get(typeof k === 'string' ? k : String(k)) : interner.idOf(k)
          if (tid !== undefined && tid >= 0) {
            _obTids[gpLen] = tid
            _obPrices[gpLen] = p
            gpLen++
          }
        } else {
          tid = keyMap && typeof k === 'string' ? keyMap.get(k) : undefined
          if (tid === undefined) tid = interner.intern(k)
          _obTids[gpLen] = tid
          _obPrices[gpLen] = p
          gpLen++
        }
      }
    }
    if (!ok || Math.abs(total - 1) > PLANNER_CONSTANTS.PROB_EPSILON || pool.probabilityComplete === false) {
      gpLen = poolStart
      sawIncomplete = true
      continue
    }
    validPools.push({
      id: pool.id || null,
      label: pool.label || pool.id || '',
      drawCost,
      outcomes: rawOutcomes,
      _s: poolStart,
      _e: gpLen,
    })
  }

  const poolCount = validPools.length
  const titleCount = Math.max(1, interner.size)
  const drawCosts = new Float64Array(poolCount)
  const ids = new Array(poolCount)
  const labels = new Array(poolCount)

  const matrixLen = poolCount * titleCount
  const useDense = poolCount > 0 && matrixLen <= MAX_DENSE_POOL_MATRIX
  let probMatrix = null
  if (useDense) {
    if (reuseMatrix instanceof Float64Array && reuseMatrix.length >= matrixLen) {
      probMatrix = reuseMatrix
      probMatrix.fill(0, 0, matrixLen)
    } else {
      probMatrix = new Float64Array(matrixLen)
    }
  }
  const probMaps = useDense ? null : new Array(poolCount)

  for (let p = 0; p < poolCount; p++) {
    const vp = validPools[p]
    drawCosts[p] = vp.drawCost
    ids[p] = vp.id
    labels[p] = vp.label
    const base = p * titleCount
    const map = useDense ? null : new Map()
    if (!useDense) probMaps[p] = map
    const s = vp._s
    const e = vp._e
    for (let j = s; j < e; j++) {
      const tid = _obTids[j]
      const prob = _obPrices[j]
      if (useDense) probMatrix[base + tid] += prob
      else map.set(tid, (map.get(tid) || 0) + prob)
    }
  }

  return {
    poolCount,
    titleCount,
    sawIncomplete,
    drawCosts,
    ids,
    labels,
    probMatrix,
    probMaps,
    pools: validPools,
  }
}

export function getPoolProb(compiledPools, poolIdx, tid) {
  if (tid < 0 || tid >= compiledPools.titleCount) return 0
  if (compiledPools.probMatrix !== null) {
    return compiledPools.probMatrix[poolIdx * compiledPools.titleCount + tid]
  }
  return compiledPools.probMaps[poolIdx].get(tid) || 0
}

/* ── Standalone Legacy-Compatible `expandRequirements` ───────────────────── */

export function expandRequirements(targetRecipe, recipes, inventory = {}, seen = new Set()) {
  const list = Array.isArray(recipes) ? recipes : []
  const byTarget = new Map()
  for (let i = 0; i < list.length; i++) {
    const k = list[i]?.target?.key
    if (k && !byTarget.has(k)) byTarget.set(k, list[i])
  }

  const leaves = new Map()
  const steps = []
  const trail = new Set(seen || [])
  if (targetRecipe?.target?.key) trail.add(targetRecipe.target.key)

  let totalFee = 0
  let issueReason = null

  const expandNode = (recipe, scale) => {
    const recipeFee = Number(recipe?.fee)
    if (!Number.isFinite(recipeFee) || recipeFee < 0) {
      if (!issueReason) issueReason = 'fee-missing'
      return
    }
    steps.push({ kind: 'recipe', id: recipe.id, target: recipe.target, qty: scale, fee: recipeFee * scale })
    totalFee += recipeFee * scale

    const ins = recipe.inputs || []
    for (let i = 0; i < ins.length; i++) {
      const input = ins[i]
      const qty = Number(input.qty) * scale
      const child = byTarget.get(input.key)
      if (!child) {
        const cur = leaves.get(input.key)
        if (cur) cur.qty += qty
        else leaves.set(input.key, { ...input, qty })
        continue
      }
      if (trail.has(child.target.key)) {
        if (!issueReason) issueReason = 'recipe-cycle'
        steps.push({ kind: 'direct', key: input.key, name: input.name, rarity: input.rarity, qty })
        const cur = leaves.get(input.key)
        if (cur) cur.qty += qty
        else leaves.set(input.key, { ...input, qty })
        continue
      }
      trail.add(child.target.key)
      expandNode(child, qty)
      trail.delete(child.target.key)
    }
  }

  expandNode(targetRecipe, 1)

  const owned = inventory && typeof inventory === 'object' ? inventory : {}
  const requirements = []
  for (const input of leaves.values()) {
    const rawHave = Number(owned[input.key])
    const have = Number.isFinite(rawHave) && rawHave > 0 ? rawHave : 0
    const used = Math.min(input.qty, have)
    if (used > 0) {
      steps.push({
        kind: 'inventory',
        key: input.key,
        name: input.name || splitKey(input.key).name,
        rarity: input.rarity || splitKey(input.key).rarity,
        qty: used,
      })
    }
    const rem = input.qty - used
    if (rem > 0) requirements.push({ ...input, qty: rem })
  }

  return {
    requirements,
    fee: totalFee,
    steps,
    issue: issueReason,
    reason: issueReason,
  }
}
