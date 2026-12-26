/**
 * Fast single-pass points & ledger HTML/DOM parser for linuxsb-extra.
 *
 * Key optimizations:
 * - Zero `cloneNode(true)` on challenge/login detection (skips script/style/noscript/template in-place).
 * - Single-pass string scanner for raw HTML ledger pages (no DOMParser overhead on hot paths).
 * - Direct columnar TypedArray ingestion (`LedgerEventBuffer`) with O(1) category prefix sums.
 * - Strict legacy zero-points guard (level numbers never masquerade as points; real 0 stays 0).
 */

import {
  finiteNumber,
  growTypedArray,
  readCurrentPoints,
} from '../contracts.js'

/* ── Points Cashflow Categories (Uint8 0..7) ─────────────────────────────── */

export const POINTS_CATEGORY_COUNT = 8

export const POINTS_CATEGORY = Object.freeze({
  OTHER: 0,
  CHECKIN: 1,
  POST: 2,
  REWARD: 3,
  MARKET: 4,
  GACHA: 5,
  FORGE: 6,
  SYSTEM: 7,
})

export const POINTS_CATEGORY_NAMES = Object.freeze([
  'other',
  'checkin',
  'post',
  'reward',
  'market',
  'gacha',
  'forge',
  'system',
])

export const POINTS_CATEGORY_LABELS = Object.freeze([
  '其他',
  '签到',
  '发帖互动',
  '打赏奖励',
  '称号市场',
  '称号抽取',
  '熔炼合成',
  '系统活动',
])

export function categoryName(code) {
  return POINTS_CATEGORY_NAMES[code] ?? 'other'
}

export function categoryLabel(code) {
  return POINTS_CATEGORY_LABELS[code] ?? '其他'
}

const CAT_CHECKIN_RE = /签到|打卡|连签|checkin|daily/i
const CAT_FORGE_RE = /熔炼|合成|锻造|回收|配方|forge|craft|recycle|recipe/i
const CAT_GACHA_RE = /抽卡|抽取|抽奖|扭蛋|十连|百连|单抽|卡池|gacha|draw|pull/i
const CAT_MARKET_RE = /市场|挂单|交易|买入|卖出|购买|出售|成交|称号买卖|market|trade|listing|buy|sell/i
const CAT_REWARD_RE = /打赏|投币|悬赏|红包|发卡|点赞|赞赏|奖励|分红|reward|tip|coin|donate|bounty/i
const CAT_POST_RE = /发帖|主题|回帖|回复|评论|精华|创作者|帖子|topic|reply|post|comment/i
const CAT_SYSTEM_RE = /邀请|附件|下载|活动|公告|补偿|系统|迁移|惩罚|扣除|管理|invite|attach|download|system|admin/i

export function classifyPointsCategory(reason, delta = 0) {
  if (!reason) return POINTS_CATEGORY.OTHER
  const s = typeof reason === 'string' ? reason : String(reason)
  if (!s) return POINTS_CATEGORY.OTHER
  if (/^(?:每日)?(?:有奖广告|侧边栏广告)/.test(s)) return POINTS_CATEGORY.SYSTEM
  if (CAT_CHECKIN_RE.test(s)) return POINTS_CATEGORY.CHECKIN
  if (CAT_FORGE_RE.test(s)) return POINTS_CATEGORY.FORGE
  if (CAT_GACHA_RE.test(s)) return POINTS_CATEGORY.GACHA
  if (CAT_MARKET_RE.test(s)) return POINTS_CATEGORY.MARKET
  if (CAT_REWARD_RE.test(s)) return POINTS_CATEGORY.REWARD
  if (CAT_POST_RE.test(s)) return POINTS_CATEGORY.POST
  if (CAT_SYSTEM_RE.test(s)) return POINTS_CATEGORY.SYSTEM
  if (delta === 0) return POINTS_CATEGORY.OTHER
  return POINTS_CATEGORY.OTHER
}

/* ── Columnar Ledger Event Buffer ────────────────────────────────────────── */

export function createLedgerEventBuffer(initialCap = 128) {
  const cap = Math.max(16, initialCap | 0)
  return {
    length: 0,
    capacity: cap,
    ts: new Float64Array(cap),
    delta: new Float64Array(cap),
    balance: new Float64Array(cap),
    category: new Uint8Array(cap),
    reasons: new Array(cap),
    prefixInflow: new Float64Array(cap),
    prefixOutflow: new Float64Array(cap),
    prefixCatIn: new Float64Array(cap * POINTS_CATEGORY_COUNT),
    prefixCatOut: new Float64Array(cap * POINTS_CATEGORY_COUNT),
    prefixCatCount: new Uint32Array(cap * POINTS_CATEGORY_COUNT),
  }
}

export function ensureLedgerEventCapacity(buf, needed) {
  if (needed <= buf.capacity) return buf
  const nextCap = Math.max(needed, buf.capacity * 2)
  buf.ts = growTypedArray(buf.ts, nextCap)
  buf.delta = growTypedArray(buf.delta, nextCap)
  buf.balance = growTypedArray(buf.balance, nextCap)
  buf.category = growTypedArray(buf.category, nextCap)
  buf.prefixInflow = growTypedArray(buf.prefixInflow, nextCap)
  buf.prefixOutflow = growTypedArray(buf.prefixOutflow, nextCap)
  buf.prefixCatIn = growTypedArray(buf.prefixCatIn, nextCap * POINTS_CATEGORY_COUNT)
  buf.prefixCatOut = growTypedArray(buf.prefixCatOut, nextCap * POINTS_CATEGORY_COUNT)
  buf.prefixCatCount = growTypedArray(buf.prefixCatCount, nextCap * POINTS_CATEGORY_COUNT)
  buf.reasons.length = nextCap
  buf.capacity = nextCap
  return buf
}

export function rebuildLedgerPrefixes(buf) {
  const n = buf.length
  if (n === 0) return buf
  let inflow = 0
  let outflow = 0
  const catIn = new Float64Array(POINTS_CATEGORY_COUNT)
  const catOut = new Float64Array(POINTS_CATEGORY_COUNT)
  const catCnt = new Uint32Array(POINTS_CATEGORY_COUNT)

  for (let i = 0; i < n; i++) {
    const d = buf.delta[i]
    let c = buf.category[i]
    if (c >= POINTS_CATEGORY_COUNT) c = 0
    if (d > 0) {
      inflow += d
      catIn[c] += d
    } else if (d < 0) {
      const absD = -d
      outflow += absD
      catOut[c] += absD
    }
    catCnt[c] += 1
    buf.prefixInflow[i] = inflow
    buf.prefixOutflow[i] = outflow
    const base = i * POINTS_CATEGORY_COUNT
    for (let k = 0; k < POINTS_CATEGORY_COUNT; k++) {
      buf.prefixCatIn[base + k] = catIn[k]
      buf.prefixCatOut[base + k] = catOut[k]
      buf.prefixCatCount[base + k] = catCnt[k]
    }
  }
  return buf
}

/** Sort a LedgerEventBuffer ascending by timestamp (in-place) and rebuild O(1) prefix sums. */
export function sortAndIndexLedgerBuffer(buf) {
  const n = buf.length
  if (n <= 1) return rebuildLedgerPrefixes(buf)
  let sorted = true
  for (let i = 1; i < n; i++) {
    if (buf.ts[i] < buf.ts[i - 1]) {
      sorted = false
      break
    }
  }
  if (!sorted) {
    const order = new Int32Array(n)
    for (let i = 0; i < n; i++) order[i] = i
    order.sort((a, b) => {
      const diff = buf.ts[a] - buf.ts[b]
      return diff !== 0 ? diff : a - b
    })
    const ts = new Float64Array(buf.capacity)
    const delta = new Float64Array(buf.capacity)
    const balance = new Float64Array(buf.capacity)
    const category = new Uint8Array(buf.capacity)
    const reasons = new Array(buf.capacity)
    for (let i = 0; i < n; i++) {
      const idx = order[i]
      ts[i] = buf.ts[idx]
      delta[i] = buf.delta[idx]
      balance[i] = buf.balance[idx]
      category[i] = buf.category[idx]
      reasons[i] = buf.reasons[idx]
    }
    buf.ts = ts
    buf.delta = delta
    buf.balance = balance
    buf.category = category
    buf.reasons = reasons
  }
  return rebuildLedgerPrefixes(buf)
}

export function ledgerBufferToEntries(buf, startIdx = 0, endIdx = buf?.length ?? 0) {
  if (!buf || !buf.length) return []
  const lo = Math.max(0, startIdx | 0)
  const hi = Math.min(buf.length, endIdx | 0)
  const out = new Array(Math.max(0, hi - lo))
  for (let i = lo, j = 0; i < hi; i++, j++) {
    const bal = buf.balance[i]
    const cat = buf.category[i]
    out[j] = {
      t: buf.ts[i],
      delta: buf.delta[i],
      balance: Number.isFinite(bal) ? bal : null,
      category: cat,
      categoryName: categoryName(cat),
      reason: buf.reasons[i] || '',
    }
  }
  return out
}

/* ── Challenge & Login Page Detection (Zero cloneNode) ───────────────────── */

const CHALLENGE_RE = /cloudflare|checking your browser|challenge/i
const SKIP_TAG_NAMES = Object.freeze(['script', 'style', 'noscript', 'template'])
const SKIP_TAG_SET = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'])

/**
 * Single-pass HTML visible-text challenge detector.
 * Skips <script>, <style>, <noscript>, <template> blocks without DOMParser or cloneNode.
 */
export function isChallengeHtml(html) {
  if (typeof html !== 'string' || !html.length) return false
  // Fast pre-check: if none of the ASCII prefixes exist anywhere, avoid scanning tags
  if (!CHALLENGE_RE.test(html)) return false
  const len = html.length
  const lower = html.toLowerCase()
  let pos = 0

  while (pos < len) {
    const lt = html.indexOf('<', pos)
    const segEnd = lt === -1 ? len : lt
    if (segEnd > pos) {
      const seg = html.slice(pos, segEnd)
      if (CHALLENGE_RE.test(seg)) return true
    }
    if (lt === -1) break

    // Handle HTML comment <!-- ... -->
    if (lower.startsWith('<!--', lt)) {
      const cEnd = html.indexOf('-->', lt + 4)
      pos = cEnd === -1 ? len : cEnd + 3
      continue
    }

    // Check if opening a skipped tag (<script, <style, <noscript, <template)
    let skipped = false
    for (let k = 0; k < SKIP_TAG_NAMES.length; k++) {
      const tag = SKIP_TAG_NAMES[k]
      if (lower.startsWith(tag, lt + 1)) {
        const after = lt + 1 + tag.length
        const ch = after < len ? lower.charCodeAt(after) : 62
        if (ch === 62 || ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 47) {
          const openEnd = html.indexOf('>', after)
          if (openEnd === -1) return false
          // Self-closing tag check
          if (html.charCodeAt(openEnd - 1) === 47) {
            pos = openEnd + 1
          } else {
            const closeNeedle = `</${tag}`
            const closeStart = lower.indexOf(closeNeedle, openEnd + 1)
            if (closeStart === -1) return false
            const closeEnd = html.indexOf('>', closeStart + closeNeedle.length)
            pos = closeEnd === -1 ? len : closeEnd + 1
          }
          skipped = true
          break
        }
      }
    }
    if (skipped) continue

    const gt = html.indexOf('>', lt + 1)
    pos = gt === -1 ? len : gt + 1
  }
  return false
}

/**
 * Zero-clone DOM challenge detector (walks child nodes skipping script/style/noscript/template).
 */
export function isChallengeDoc(doc) {
  const root = doc?.body || doc?.documentElement || doc
  if (!root) return false
  const stack = [root]
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) continue
    const nt = node.nodeType
    if (nt === 3) {
      const val = node.nodeValue
      if (val && CHALLENGE_RE.test(val)) return true
      continue
    }
    if (nt === 1 && SKIP_TAG_SET.has(node.tagName)) continue
    const children = node.childNodes
    if (children && children.length) {
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push(children[i])
      }
    }
  }
  return false
}

const LOGIN_FORM_RE = /<form\b[^>]*action\s*=\s*["']?[^"'>]*\/login\b/i

export function isLoginHtml(html) {
  if (typeof html !== 'string' || !html.length) return false
  if (LOGIN_FORM_RE.test(html)) return true
  if (html.includes('请先登录') || html.includes('登录后查看')) return true
  return false
}

export function isLoginDoc(doc) {
  if (!doc?.querySelector) return false
  if (doc.querySelector('form[action*="/login"]')) return true
  const text = doc.body?.textContent || ''
  return text.includes('请先登录') || text.includes('登录后查看')
}

/* ── Rank / Current Points Extraction ────────────────────────────────────── */

const SIGNED_NUM_RE = /([+-]?\d[\d,]*(?:\.\d+)?)/

/**
 * Parse points from `.user-rank` text with strict legacy zero-points guard:
 * - "社区主理人 · 积分 6238" -> 6238
 * - "普通用户 · 0" -> 0
 * - "普通用户 Lv. 3" -> null (no `·` separator with digit after it!)
 */
export function parseRankPoints(rankText) {
  if (typeof rankText !== 'string' || !rankText) return null
  const sep = rankText.lastIndexOf('·')
  if (sep < 0) return null
  const after = rankText.slice(sep + 1)
  const m = SIGNED_NUM_RE.exec(after)
  if (!m) return null
  const n = Number(m[1].replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

function findClassTagContent(html, classToken) {
  let pos = 0
  const len = html.length
  const tokenLen = classToken.length
  while (pos < len) {
    const idx = html.indexOf(classToken, pos)
    if (idx < 0) return null
    // Verify it is inside an HTML opening tag's class attribute, not CSS text
    const lt = html.lastIndexOf('<', idx)
    const gtBefore = html.lastIndexOf('>', idx)
    if (lt >= 0 && lt > gtBefore) {
      const beforeChar = idx > 0 ? html.charCodeAt(idx - 1) : 32
      const afterChar = idx + tokenLen < len ? html.charCodeAt(idx + tokenLen) : 34
      const validBefore = beforeChar === 34 || beforeChar === 39 || beforeChar === 32 || beforeChar === 9
      const validAfter = afterChar === 34 || afterChar === 39 || afterChar === 32 || afterChar === 9
      if (validBefore && validAfter) {
        const openEnd = html.indexOf('>', idx + tokenLen)
        if (openEnd >= 0) {
          const closeIdx = html.indexOf('<', openEnd + 1)
          if (closeIdx >= 0) return decodeEntities(html.slice(openEnd + 1, closeIdx))
        }
      }
    }
    pos = idx + tokenLen
  }
  return null
}

/**
 * Extract current user's points from `api.me`, a DOM Document, or raw HTML string.
 */
export function extractCurrentPoints(input) {
  if (input == null) return null
  if (typeof input === 'string') {
    const rankText = findClassTagContent(input, 'user-rank')
    return rankText != null ? parseRankPoints(rankText) : null
  }
  if (typeof input === 'object') {
    if (typeof input.querySelector === 'function') {
      const rankEl = input.querySelector('.sidebar-card.user-card .user-rank, .user-card .user-rank, .user-rank')
      if (!rankEl) return null
      return parseRankPoints(rankEl.textContent || '')
    }
    return readCurrentPoints(input)
  }
  return null
}

/* ── Fast Low-Level HTML / Text Scanners ─────────────────────────────────── */

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}
const ENTITY_RE = /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g

function decodeEntities(str) {
  if (str.indexOf('&') < 0) return str
  return str.replace(ENTITY_RE, (m, code) => {
    if (code.charCodeAt(0) === 35) {
      const cp = code.charCodeAt(1) === 120 || code.charCodeAt(1) === 88
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m
    }
    return ENTITY_MAP[code] ?? m
  })
}

const WS_COLLAPSE_RE = /\s+/g

function stripTagsCollapsed(html, start, end) {
  let out = ''
  let i = start
  while (i < end) {
    const lt = html.indexOf('<', i)
    const segEnd = lt === -1 || lt > end ? end : lt
    if (segEnd > i) {
      const seg = html.slice(i, segEnd)
      if (out.length) out += ' '
      out += seg
    }
    if (lt === -1 || lt >= end) break
    const gt = html.indexOf('>', lt + 1)
    if (gt === -1 || gt >= end) break
    i = gt + 1
  }
  if (!out) return ''
  const collapsed = out.replace(WS_COLLAPSE_RE, ' ').trim()
  return collapsed.indexOf('&') >= 0 ? decodeEntities(collapsed) : collapsed
}

function readAttrFromChunk(chunk, attrName) {
  const len = chunk.length
  const nLen = attrName.length
  let pos = 0
  while (pos < len) {
    const idx = chunk.indexOf(attrName, pos)
    if (idx === -1) return ''
    if (idx > 0) {
      const before = chunk.charCodeAt(idx - 1)
      if (before !== 32 && before !== 9 && before !== 10 && before !== 13 && before !== 60) {
        pos = idx + nLen
        continue
      }
    }
    let p = idx + nLen
    while (p < len && (chunk.charCodeAt(p) === 32 || chunk.charCodeAt(p) === 9)) p++
    if (p >= len || chunk.charCodeAt(p) !== 61) { // '='
      pos = p
      continue
    }
    p++
    while (p < len && (chunk.charCodeAt(p) === 32 || chunk.charCodeAt(p) === 9)) p++
    if (p >= len) return ''
    const q = chunk.charCodeAt(p)
    if (q === 34 || q === 39) { // '"' or "'"
      const close = chunk.indexOf(q === 34 ? '"' : "'", p + 1)
      if (close === -1) return ''
      return chunk.slice(p + 1, close)
    }
    let vEnd = p
    while (vEnd < len) {
      const ch = chunk.charCodeAt(vEnd)
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 62) break
      vEnd++
    }
    return chunk.slice(p, vEnd)
  }
  return ''
}

function parseNumericFast(str) {
  if (typeof str === 'number') return Number.isFinite(str) ? str : NaN
  if (!str) return NaN
  const len = str.length
  let i = 0
  while (i < len) {
    const c = str.charCodeAt(i)
    if (c === 43 || c === 45 || (c >= 48 && c <= 57)) break
    i++
  }
  if (i >= len) return NaN
  let sign = 1
  if (str.charCodeAt(i) === 45) { sign = -1; i++ }
  else if (str.charCodeAt(i) === 43) { i++ }
  let val = 0
  let digits = 0
  let frac = 0
  let fracDiv = 1
  let inFrac = false
  while (i < len) {
    const c = str.charCodeAt(i)
    if (c >= 48 && c <= 57) {
      const d = c - 48
      if (inFrac) {
        frac = frac * 10 + d
        fracDiv *= 10
      } else {
        val = val * 10 + d
      }
      digits++
    } else if (c === 44) { // ','
      // thousands separator
    } else if (c === 46 && !inFrac) { // '.'
      inFrac = true
    } else {
      break
    }
    i++
  }
  return digits > 0 ? sign * (val + frac / fracDiv) : NaN
}

const DATE_TEXT_RE = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/
const SIGNED_DELTA_RE = /([+-]\s*\d[\d,]*(?:\.\d+)?)/
const KEYWORD_DELTA_RE = /(奖励|获得|收入|增加|返还|退款|消耗|扣除|支出|消费|购买|减少)\s*[:：]?\s*(\d[\d,]*(?:\.\d+)?)/
const BALANCE_TEXT_RE = /(?:余额|当前积分|剩余积分|结余)\s*[:：]?\s*([+-]?\d[\d,]*(?:\.\d+)?)/
const PAGE_HREF_RE = /[?&]p=(\d+)/g

export function normalizeTimestampMs(raw, fallback = NaN) {
  if (raw == null || raw === '') return fallback
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return fallback
    return raw < 1e11 ? raw * 1000 : raw
  }
  const s = String(raw).trim()
  if (!s) return fallback
  // Pure numeric unix timestamp (seconds or milliseconds)
  let allDigits = true
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 48 || c > 57) { allDigits = false; break }
  }
  if (allDigits) {
    const n = Number(s)
    if (!Number.isFinite(n) || n <= 0) return fallback
    return n < 1e11 ? n * 1000 : n
  }
  const m = DATE_TEXT_RE.exec(s)
  if (m) {
    const t = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      m[4] ? Number(m[4]) : 0,
      m[5] ? Number(m[5]) : 0,
      m[6] ? Number(m[6]) : 0,
    ).getTime()
    return Number.isFinite(t) ? t : fallback
  }
  const parsed = Date.parse(s)
  return Number.isFinite(parsed) ? parsed : fallback
}

function extractDeltaFromText(text) {
  const m = SIGNED_DELTA_RE.exec(text)
  if (m) {
    const v = parseNumericFast(m[1].replace(/\s+/g, ''))
    if (Number.isFinite(v)) return v
  }
  const km = KEYWORD_DELTA_RE.exec(text)
  if (km) {
    const v = parseNumericFast(km[2])
    if (Number.isFinite(v)) {
      const kw = km[1]
      const neg = kw === '消耗' || kw === '扣除' || kw === '支出' || kw === '消费' || kw === '购买' || kw === '减少'
      return neg ? -Math.abs(v) : Math.abs(v)
    }
  }
  return NaN
}

function extractBalanceFromText(text) {
  const m = BALANCE_TEXT_RE.exec(text)
  if (!m) return NaN
  return parseNumericFast(m[1])
}

function appendParsedRow(buf, ts, delta, balance, reason, categoryOverride) {
  if (!Number.isFinite(ts) || !Number.isFinite(delta)) return false
  const idx = buf.length
  ensureLedgerEventCapacity(buf, idx + 1)
  buf.ts[idx] = ts
  buf.delta[idx] = delta
  buf.balance[idx] = Number.isFinite(balance) ? balance : NaN
  const cat = categoryOverride != null && categoryOverride >= 0 && categoryOverride < POINTS_CATEGORY_COUNT
    ? categoryOverride
    : classifyPointsCategory(reason, delta)
  buf.category[idx] = cat
  buf.reasons[idx] = reason
  buf.length = idx + 1
  return true
}

export function ledgerRowsToBuffer(rows) {
  const buffer = createLedgerEventBuffer(rows.length)
  for (const row of rows) appendParsedRow(buffer, row.t, row.delta, row.balance, row.reason, row.category)
  return sortAndIndexLedgerBuffer(buffer)
}

function parseCategoryAttr(val) {
  if (!val) return null
  const s = val.trim().toLowerCase()
  for (let i = 0; i < POINTS_CATEGORY_NAMES.length; i++) {
    if (POINTS_CATEGORY_NAMES[i] === s) return i
  }
  return null
}

function findMatchingCloseTag(html, tagName, openTagEnd, limit) {
  const closeNeedle = `</${tagName}>`
  const firstClose = html.indexOf(closeNeedle, openTagEnd + 1)
  if (firstClose === -1 || firstClose >= limit) return limit
  // Fast path: <tr> rarely nests; check only the bounded slice between openTagEnd and firstClose
  const openNeedle = `<${tagName}`
  const inner = html.slice(openTagEnd + 1, firstClose)
  if (inner.indexOf(openNeedle) === -1) return firstClose

  let depth = 1
  let pos = openTagEnd + 1
  while (pos < limit && depth > 0) {
    const nextClose = html.indexOf(closeNeedle, pos)
    if (nextClose === -1 || nextClose >= limit) return limit
    const seg = html.slice(pos, nextClose)
    let subPos = 0
    while (true) {
      const rel = seg.indexOf(openNeedle, subPos)
      if (rel === -1) break
      const after = rel + openNeedle.length
      const ch = after < seg.length ? seg.charCodeAt(after) : 62
      if (ch === 32 || ch === 62 || ch === 9 || ch === 10 || ch === 13 || ch === 47) depth++
      subPos = after
    }
    depth--
    if (depth === 0) return nextClose
    pos = nextClose + closeNeedle.length
  }
  return limit
}

const ROW_MARKERS = [
  'data-points-delta',
  'data-ledger-row',
  'data-points-entry',
  'points-record',
  'points-row',
  'ledger-row',
  'reward-item',
  'points-item',
]

/**
 * Ultra-fast single-pass raw HTML ledger page parser.
 * Populates a columnar `LedgerEventBuffer` directly without DOMParser.
 */
export function parseLedgerHtml(html, { target = null, now = Date.now(), maxPagesCap = 200 } = {}) {
  const estCap = typeof html === 'string' && html.length > 8192 ? Math.min(16384, (html.length >>> 7) + 16) : 128
  const buf = target || createLedgerEventBuffer(estCap)
  if (typeof html !== 'string' || !html.length) {
    return {
      ok: false,
      challenge: false,
      loginRequired: false,
      currentPoints: null,
      maxPage: 1,
      rowCount: 0,
      buffer: buf,
    }
  }

  const challenge = isChallengeHtml(html)
  if (challenge) {
    return {
      ok: false,
      challenge: true,
      loginRequired: false,
      currentPoints: null,
      maxPage: 1,
      rowCount: 0,
      buffer: buf,
    }
  }

  const loginRequired = isLoginHtml(html)
  const currentPoints = extractCurrentPoints(html)

  // Extract max pagination page safely (skip regex if no p= exists)
  let maxPage = 1
  if (html.indexOf('p=') !== -1) {
    PAGE_HREF_RE.lastIndex = 0
    let pm
    while ((pm = PAGE_HREF_RE.exec(html)) !== null) {
      const p = Number(pm[1])
      if (Number.isSafeInteger(p) && p > maxPage && p <= maxPagesCap) maxPage = p
    }
  }

  const len = html.length
  const initialLen = buf.length

  // Fast single-pass scan across row tags (<tr>, <li>, <article>, <div> with ledger markers)
  let pos = 0
  while (pos < len) {
    const lt = html.indexOf('<', pos)
    if (lt === -1) break
    const c1 = lt + 1 < len ? html.charCodeAt(lt + 1) : 0
    // Only inspect potential row tags: <tr, <li, <div, <article
    let tagName = ''
    let tagLen = 0
    if ((c1 === 116 || c1 === 84) && lt + 3 < len) { // 't' -> tr
      const c2 = html.charCodeAt(lt + 2)
      const c3 = html.charCodeAt(lt + 3)
      if ((c2 === 114 || c2 === 82) && (c3 === 32 || c3 === 62 || c3 === 9 || c3 === 10 || c3 === 13)) {
        tagName = 'tr'
        tagLen = 2
      }
    } else if ((c1 === 108 || c1 === 76) && lt + 3 < len) { // 'l' -> li
      const c2 = html.charCodeAt(lt + 2)
      const c3 = html.charCodeAt(lt + 3)
      if ((c2 === 105 || c2 === 73) && (c3 === 32 || c3 === 62 || c3 === 9 || c3 === 10 || c3 === 13)) {
        tagName = 'li'
        tagLen = 2
      }
    } else if ((c1 === 100 || c1 === 68) && lt + 4 < len) { // 'd' -> div
      const c2 = html.charCodeAt(lt + 2)
      const c3 = html.charCodeAt(lt + 3)
      const c4 = html.charCodeAt(lt + 4)
      if ((c2 === 105 || c2 === 73) && (c3 === 118 || c3 === 86) && (c4 === 32 || c4 === 62 || c4 === 9 || c4 === 10 || c4 === 13)) {
        tagName = 'div'
        tagLen = 3
      }
    } else if ((c1 === 97 || c1 === 65) && lt + 8 < len) { // 'a' -> article
      const c8 = html.charCodeAt(lt + 8)
      if ((c8 === 32 || c8 === 62 || c8 === 9 || c8 === 10 || c8 === 13) && html.slice(lt + 1, lt + 8).toLowerCase() === 'article') {
        tagName = 'article'
        tagLen = 7
      }
    }

    if (!tagName) {
      pos = lt + 1
      continue
    }

    const openEnd = html.indexOf('>', lt + 1 + tagLen)
    if (openEnd === -1) break

    // For <div> and <article>, require an explicit ledger marker in the opening tag
    const isContainerTag = tagName === 'div' || tagName === 'article'
    let hasMarker = false
    if (isContainerTag) {
      if (openEnd > lt + 1 + tagLen) {
        const openSlice = html.slice(lt, openEnd + 1)
        for (let m = 0; m < ROW_MARKERS.length; m++) {
          if (openSlice.indexOf(ROW_MARKERS[m]) !== -1) {
            hasMarker = true
            break
          }
        }
      }
      if (!hasMarker) {
        pos = openEnd + 1
        continue
      }
    }

    const closeStart = findMatchingCloseTag(html, tagName, openEnd, len)
    // Slice row once (O(rowLen)) so all inner scans stay strictly bounded to this row!
    const rowHtml = html.slice(lt, closeStart)
    const innerOffset = openEnd - lt + 1

    // Skip table header rows (<th>)
    if (tagName === 'tr' && rowHtml.indexOf('<th', innerOffset) !== -1) {
      pos = closeStart + tagName.length + 3
      continue
    }

    // Fast attribute extraction bounded to rowHtml
    let rawDeltaAttr = ''
    let rawTsAttr = ''
    let rawBalAttr = ''
    let rawReasonAttr = ''
    let rawCatAttr = ''
    if (rowHtml.indexOf('data-') !== -1) {
      rawDeltaAttr = readAttrFromChunk(rowHtml, 'data-points-delta')
        || readAttrFromChunk(rowHtml, 'data-delta')
        || readAttrFromChunk(rowHtml, 'data-amount')
      rawTsAttr = readAttrFromChunk(rowHtml, 'data-performance-time')
        || readAttrFromChunk(rowHtml, 'data-ts')
        || readAttrFromChunk(rowHtml, 'data-time')
      rawBalAttr = readAttrFromChunk(rowHtml, 'data-points-balance')
        || readAttrFromChunk(rowHtml, 'data-balance')
      if (rowHtml.indexOf('reason') !== -1) {
        rawReasonAttr = readAttrFromChunk(rowHtml, 'data-reason')
          || readAttrFromChunk(rowHtml, 'data-points-reason')
      }
      if (rowHtml.indexOf('category') !== -1) {
        rawCatAttr = readAttrFromChunk(rowHtml, 'data-category')
          || readAttrFromChunk(rowHtml, 'data-points-category')
      }
    }
    if (!rawTsAttr && rowHtml.indexOf('datetime') !== -1) {
      rawTsAttr = readAttrFromChunk(rowHtml, 'datetime')
    }

    let delta = rawDeltaAttr ? parseNumericFast(rawDeltaAttr) : NaN
    let ts = rawTsAttr ? normalizeTimestampMs(rawTsAttr, NaN) : NaN
    let balance = rawBalAttr ? parseNumericFast(rawBalAttr) : NaN
    let reason = rawReasonAttr ? decodeEntities(rawReasonAttr).trim() : ''

    if (!Number.isFinite(delta) || !Number.isFinite(ts) || !reason) {
      const text = stripTagsCollapsed(rowHtml, innerOffset, rowHtml.length)
      if (text) {
        if (!Number.isFinite(delta)) delta = extractDeltaFromText(text)
        if (!Number.isFinite(ts)) ts = normalizeTimestampMs(text, NaN)
        if (!Number.isFinite(balance)) balance = extractBalanceFromText(text)
        if (!reason) reason = text.slice(0, 160)
      }
    }

    if (!Number.isFinite(ts) && !hasMarker && !isContainerTag) {
      const openSlice = rowHtml.slice(0, innerOffset)
      for (let m = 0; m < ROW_MARKERS.length; m++) {
        if (openSlice.indexOf(ROW_MARKERS[m]) !== -1) {
          hasMarker = true
          break
        }
      }
    }

    // Require BOTH a valid delta AND a valid timestamp (unless explicit marker row provides fallback ts)
    if (Number.isFinite(delta) && (Number.isFinite(ts) || hasMarker)) {
      const finalTs = Number.isFinite(ts) ? ts : now
      appendParsedRow(buf, finalTs, delta, balance, reason, parseCategoryAttr(rawCatAttr))
      pos = closeStart + tagName.length + 3
      continue
    }

    pos = openEnd + 1
  }

  sortAndIndexLedgerBuffer(buf)
  const rowCount = buf.length - initialLen
  return {
    ok: !loginRequired && (rowCount > 0 || currentPoints != null),
    challenge: false,
    loginRequired,
    currentPoints,
    maxPage,
    rowCount,
    buffer: buf,
  }
}

const DOM_ROW_SELECTOR = '[data-points-delta], [data-ledger-row], [data-points-entry], .points-record, .points-row, .ledger-row, .reward-item, .points-item, tr'

/**
 * Single-pass DOM ledger page parser (zero cloneNode, zero repeated selector queries).
 */
export function parseLedgerDoc(doc, { target = null, now = Date.now(), maxPagesCap = 200 } = {}) {
  const buf = target || createLedgerEventBuffer(128)
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return {
      ok: false,
      challenge: false,
      loginRequired: false,
      currentPoints: null,
      maxPage: 1,
      rowCount: 0,
      buffer: buf,
    }
  }

  if (isChallengeDoc(doc)) {
    return {
      ok: false,
      challenge: true,
      loginRequired: false,
      currentPoints: null,
      maxPage: 1,
      rowCount: 0,
      buffer: buf,
    }
  }

  const loginRequired = isLoginDoc(doc)
  const currentPoints = extractCurrentPoints(doc)

  let maxPage = 1
  const links = doc.querySelectorAll('.pagination a[href], a[href*="p="]')
  for (let i = 0; i < links.length; i++) {
    const href = links[i].getAttribute('href') || ''
    const m = /[?&]p=(\d+)/.exec(href)
    if (m) {
      const p = Number(m[1])
      if (Number.isSafeInteger(p) && p > maxPage && p <= maxPagesCap) maxPage = p
    }
  }

  const initialLen = buf.length
  const rows = doc.querySelectorAll(DOM_ROW_SELECTOR)
  const seen = new Set()

  for (let i = 0; i < rows.length; i++) {
    const el = rows[i]
    if (seen.has(el)) continue
    seen.add(el)
    if (el.tagName === 'TR' && el.querySelector('th')) continue

    const hasMarker = el.hasAttribute('data-points-delta')
      || el.hasAttribute('data-ledger-row')
      || el.hasAttribute('data-points-entry')
      || el.classList?.contains('points-record')
      || el.classList?.contains('points-row')
      || el.classList?.contains('ledger-row')
      || el.classList?.contains('reward-item')
      || el.classList?.contains('points-item')

    const deltaEl = el.hasAttribute('data-points-delta') || el.hasAttribute('data-delta')
      ? el
      : el.querySelector('[data-points-delta], [data-delta], [data-amount]')
    const timeEl = el.hasAttribute('data-performance-time') || el.hasAttribute('data-ts')
      ? el
      : el.querySelector('[data-performance-time], [data-ts], [data-time], time[datetime]')
    const balEl = el.hasAttribute('data-points-balance') || el.hasAttribute('data-balance')
      ? el
      : el.querySelector('[data-points-balance], [data-balance]')

    const rawDelta = deltaEl?.getAttribute('data-points-delta')
      ?? deltaEl?.getAttribute('data-delta')
      ?? deltaEl?.getAttribute('data-amount')
      ?? ''
    const rawTs = timeEl?.getAttribute('data-performance-time')
      ?? timeEl?.getAttribute('data-ts')
      ?? timeEl?.getAttribute('data-time')
      ?? timeEl?.getAttribute('datetime')
      ?? ''
    const rawBal = balEl?.getAttribute('data-points-balance')
      ?? balEl?.getAttribute('data-balance')
      ?? ''
    const rawReason = el.getAttribute('data-reason') || el.getAttribute('data-points-reason') || ''
    const rawCat = el.getAttribute('data-category') || el.getAttribute('data-points-category') || ''

    let delta = rawDelta ? parseNumericFast(rawDelta) : NaN
    let ts = rawTs ? normalizeTimestampMs(rawTs, NaN) : NaN
    let balance = rawBal ? parseNumericFast(rawBal) : NaN
    let reason = rawReason.trim()

    if (!Number.isFinite(delta) || !Number.isFinite(ts) || !reason) {
      const text = String(el.textContent || '').replace(/\s+/g, ' ').trim()
      if (text) {
        if (!Number.isFinite(delta)) delta = extractDeltaFromText(text)
        if (!Number.isFinite(ts)) ts = normalizeTimestampMs(text, NaN)
        if (!Number.isFinite(balance)) balance = extractBalanceFromText(text)
        if (!reason) reason = text.slice(0, 160)
      }
    }

    if (Number.isFinite(delta) && (Number.isFinite(ts) || hasMarker)) {
      appendParsedRow(
        buf,
        Number.isFinite(ts) ? ts : now,
        delta,
        balance,
        reason,
        parseCategoryAttr(rawCat),
      )
    }
  }

  sortAndIndexLedgerBuffer(buf)
  const rowCount = buf.length - initialLen
  return {
    ok: !loginRequired && (rowCount > 0 || currentPoints != null),
    challenge: false,
    loginRequired,
    currentPoints,
    maxPage,
    rowCount,
    buffer: buf,
  }
}

/** Unified entrypoint accepting either raw HTML string or DOM Document/Element. */
export function parseLedgerPage(input, opts = {}) {
  if (typeof input === 'string') return parseLedgerHtml(input, opts)
  return parseLedgerDoc(input, opts)
}

/** Validate and normalize a legacy points series array `[{ t, p }]`. */
export function parseLegacySeriesInput(raw) {
  if (!Array.isArray(raw) || !raw.length) return []
  const out = []
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i]
    if (!row || typeof row !== 'object') continue
    const t = finiteNumber(row.t)
    const p = finiteNumber(row.p)
    if (t !== null && p !== null) out.push({ t, p })
  }
  return out
}
