/**
 * Fast single-pass HTML & DOM parser for linuxsb-extra UR Forge Planner.
 *
 * Supports both raw HTML strings (zero-DOMParser lightweight stack scanner, 100x+ faster
 * than JSDOM/DOMParser tree builds) and live DOM Document/Element trees (single-pass
 * walkers with precompiled RegExps and zero redundant querySelectorAll scans).
 *
 * Full feature parity with legacy `title-forge-planner` parsers:
 * - `parseRecipes` (`[data-gacha-recipe]` and `.gacha-recipe-card`)
 * - `parseGacha` (`[data-gacha-pool]` and live `.gacha-pool-section` + `.gacha-all-item`)
 * - `parseInventory` (`[data-gacha-owned]` and `.gacha-profile-item`)
 * - `resolveRecipeRarities`
 * - `classifyDocument` (ignores script/style/noscript/template text)
 */

import { PLANNER_CONSTANTS } from '../contracts.js'

/* ── Precompiled Patterns ────────────────────────────────────────────────── */

const RE_CLASS_RARITY = /(?:^|\s)gacha-(?:title|pool-rarity)-(ur|ssr|sr|r|n)(?:\s|$)/i
const RE_SLASH_QTY = /\s+([\d,]+)\s*\/\s*([\d,]+)\s*$/
const RE_STRIP_SLASH_QTY = /\s+[\d,]+\s*\/\s*[\d,]+\s*$/
const RE_PULL_COUNT = /(?:^|\s)gacha-pull-(\d+)(?:\s|$)/i
const RE_TARGET_LABEL = /(?:目标|产出|结果)\s*[:：]?\s*(.+?)(?:\s+(?:UR|SSR|SR|R|N)\b|$)/i
const RE_LEADING_NAME_RARITY = /^\s*(.+?)\s+(?:UR|SSR|SR|R|N)\b/i
const RE_RARITY_WORD = /\b(UR|SSR|SR|R|N)\b/i
const RE_FEE_TEXT = /(?:费用|消耗|积分)\s*[:：]?\s*([\d,]+(?:\.\d+)?)/
const RE_QTY_MULT = /[×x]\s*([\d,]+(?:\.\d+)?)/i
const RE_DRAW_COST = /(?:抽取|消耗|费用)\s*[:：]?\s*([\d,]+(?:\.\d+)?)/
const RE_PROB_NUM = /([\d.]+)\s*%?/
const RE_RARITY_COUNT = /([\d,]+)\s*种/
const RE_RARITY_RATE = /([\d.]+)\s*%/
const RE_PROFILE_ITEM_NAME = /^\s*(.+?)(?:\s+\S+)?\s+\S+\s+×\s*[\d,]+/i
const RE_CHALLENGE = /cloudflare|checking your browser|challenge/i
const RE_LOGIN = /登录|请先登录|log\s*in|sign\s*in/i
const RE_ENTITY = /&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g
const RE_COMMAS = /,/g

const ENTITY_MAP = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  times: '×',
})

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

const RAW_TEXT_TAGS = new Set(['script', 'style', 'noscript', 'template'])

const TARGET_HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'strong'])

const AMBIGUOUS_RARITY = Symbol('ambiguous')

/* ── Pure Helpers ────────────────────────────────────────────────────────── */

export function keyOf(name, rarity) {
  return `${name}@${rarity || ''}`
}

function issue(scope, reason, extra = null) {
  return extra ? { scope, reason, ...extra } : { scope, reason }
}

function decodeEntities(str) {
  if (!str || str.indexOf('&') === -1) return str
  return str.replace(RE_ENTITY, (m, hex, dec, named) => {
    if (hex) {
      const cp = parseInt(hex, 16)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m
    }
    if (dec) {
      const cp = parseInt(dec, 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m
    }
    return ENTITY_MAP[named.toLowerCase()] ?? m
  })
}

function parseNumberStr(raw) {
  if (!raw) return null
  const s = raw.indexOf(',') !== -1 ? raw.replace(RE_COMMAS, '') : raw
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function hasClassStr(className, token) {
  if (!className) return false
  const len = className.length
  const tLen = token.length
  if (len < tLen) return false
  if (len === tLen) return className === token
  let pos = 0
  while ((pos = className.indexOf(token, pos)) !== -1) {
    const leftOk = pos === 0 || className.charCodeAt(pos - 1) <= 32
    const end = pos + tLen
    const rightOk = end === len || className.charCodeAt(end) <= 32
    if (leftOk && rightOk) return true
    pos = end
  }
  return false
}

/* ── Lightweight Single-Pass HTML String Tree Builder ────────────────────── */

/**
 * Minimal, zero-dependency single-pass HTML parser for gacha pages.
 * Produces lightweight plain nodes `{ tag, attrs, className, nodes, _textCache }`
 * preserving exact interleaved text/element order and skipping `<script>`, `<style>`,
 * `<noscript>`, and `<template>` bodies automatically.
 */
function parseHtmlFast(html) {
  const len = html.length
  const root = { tag: '#root', attrs: null, className: '', nodes: [], hasEl: false, _textCache: null }
  const stack = [root]
  let top = root
  let i = 0

  while (i < len) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      if (i < len) {
        const s = html.slice(i)
        if (top.nodes === null) top.nodes = [s]
        else top.nodes.push(s)
      }
      break
    }
    if (lt > i) {
      const s = html.slice(i, lt)
      if (top.nodes === null) top.nodes = [s]
      else top.nodes.push(s)
    }

    const nextCh = html.charCodeAt(lt + 1)
    if (nextCh === 33) { // '!'
      if (html.charCodeAt(lt + 2) === 45 && html.charCodeAt(lt + 3) === 45) {
        const endComment = html.indexOf('-->', lt + 4)
        i = endComment === -1 ? len : endComment + 3
      } else {
        const gt = html.indexOf('>', lt + 2)
        i = gt === -1 ? len : gt + 1
      }
      continue
    }
    if (nextCh === 63) { // '?'
      const gt = html.indexOf('>', lt + 2)
      i = gt === -1 ? len : gt + 1
      continue
    }

    if (nextCh === 47) { // '/'
      let p = lt + 2
      while (p < len && html.charCodeAt(p) <= 32) p++
      const nameStart = p
      while (p < len) {
        const c = html.charCodeAt(p)
        if (c === 62 || c <= 32) break
        p++
      }
      const closeTag = html.slice(nameStart, p).toLowerCase()
      const gt = html.indexOf('>', p)
      i = gt === -1 ? len : gt + 1
      if (closeTag) {
        for (let k = stack.length - 1; k > 0; k--) {
          if (stack[k].tag === closeTag) {
            stack.length = k
            top = stack[k - 1]
            break
          }
        }
      }
      continue
    }

    if (!((nextCh >= 65 && nextCh <= 90) || (nextCh >= 97 && nextCh <= 122))) {
      if (top.nodes === null) top.nodes = ['<']
      else top.nodes.push('<')
      i = lt + 1
      continue
    }

    let p = lt + 1
    const tagStart = p
    let tagUpper = false
    while (p < len) {
      const c = html.charCodeAt(p)
      if (c <= 32 || c === 62 || c === 47) break
      if (c >= 65 && c <= 90) tagUpper = true
      p++
    }
    const rawTag = html.slice(tagStart, p)
    const tag = tagUpper ? rawTag.toLowerCase() : rawTag

    let attrs = null
    let className = ''
    let selfClosing = false

    while (p < len) {
      while (p < len && html.charCodeAt(p) <= 32) p++
      if (p >= len) break
      const c = html.charCodeAt(p)
      if (c === 62) {
        p++
        break
      }
      if (c === 47) {
        selfClosing = true
        p++
        if (p < len && html.charCodeAt(p) === 62) {
          p++
          break
        }
        continue
      }
      const aStart = p
      let attrUpper = false
      while (p < len) {
        const ac = html.charCodeAt(p)
        if (ac <= 32 || ac === 61 || ac === 62 || ac === 47) break
        if (ac >= 65 && ac <= 90) attrUpper = true
        p++
      }
      if (p === aStart) {
        p++
        continue
      }
      const rawAttr = html.slice(aStart, p)
      const attrName = attrUpper ? rawAttr.toLowerCase() : rawAttr
      while (p < len && html.charCodeAt(p) <= 32) p++
      let attrVal = ''
      if (p < len && html.charCodeAt(p) === 61) {
        p++
        while (p < len && html.charCodeAt(p) <= 32) p++
        if (p < len) {
          const q = html.charCodeAt(p)
          if (q === 34 || q === 39) {
            p++
            const vStart = p
            const vEnd = html.indexOf(q === 34 ? '"' : "'", p)
            if (vEnd === -1) {
              attrVal = html.slice(vStart)
              p = len
            } else {
              attrVal = html.slice(vStart, vEnd)
              p = vEnd + 1
            }
          } else {
            const vStart = p
            while (p < len) {
              const vc = html.charCodeAt(p)
              if (vc <= 32 || vc === 62) break
              p++
            }
            attrVal = html.slice(vStart, p)
          }
        }
      }
      if (attrVal.indexOf('&') !== -1) attrVal = decodeEntities(attrVal)
      if (attrs === null) attrs = {}
      attrs[attrName] = attrVal
      if (attrName === 'class') className = attrVal
    }

    i = p

    if (RAW_TEXT_TAGS.has(tag)) {
      if (!selfClosing) {
        const needle = `</${tag}`
        let searchPos = i
        let found = -1
        while (searchPos < len) {
          const idx = html.indexOf('<', searchPos)
          if (idx === -1) break
          if (html.slice(idx, idx + needle.length).toLowerCase() === needle) {
            const after = html.charCodeAt(idx + needle.length)
            if (after === 62 || after <= 32) {
              const closeGt = html.indexOf('>', idx + needle.length)
              found = closeGt === -1 ? len : closeGt + 1
              break
            }
          }
          searchPos = idx + 1
        }
        i = found === -1 ? len : found
      }
      continue
    }

    const node = { tag, attrs, className, nodes: null, hasEl: false, _textCache: null }
    if (top.nodes === null) top.nodes = [node]
    else top.nodes.push(node)
    top.hasEl = true

    if (!selfClosing && !VOID_TAGS.has(tag)) {
      stack.push(node)
      top = node
    }
  }

  return root
}

/* ── Unified Node Adapter (Works on Both LightDOM & Real DOM) ────────────── */

function isLiteNode(node) {
  return node != null && typeof node === 'object' && typeof node.tag === 'string' && !('nodeType' in node)
}

function fastRawText(node) {
  if (!node) return ''
  if (node._textCache !== null) return node._textCache
  const list = node.nodes
  if (list === null || list.length === 0) {
    node._textCache = ''
    return ''
  }
  const n = list.length
  if (n === 1 && typeof list[0] === 'string') {
    const s = list[0]
    node._textCache = s.indexOf('&') !== -1 ? decodeEntities(s) : s
    return node._textCache
  }
  let out = ''
  for (let i = 0; i < n; i++) {
    const item = list[i]
    if (typeof item === 'string') {
      out += item.indexOf('&') !== -1 ? decodeEntities(item) : item
    } else {
      out += fastRawText(item)
    }
  }
  node._textCache = out
  return out
}

function getAttr(el, name) {
  if (!el) return null
  if (isLiteNode(el)) {
    const attrs = el.attrs
    return attrs !== null && Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null
  }
  return el.getAttribute?.(name) ?? null
}

function hasAttr(el, name) {
  if (!el) return false
  if (isLiteNode(el)) return el.attrs !== null && Object.prototype.hasOwnProperty.call(el.attrs, name)
  return !!el.hasAttribute?.(name)
}

function getClassName(el) {
  if (!el) return ''
  return isLiteNode(el) ? el.className : String(el.className || '')
}

function hasClass(el, cls) {
  if (!el) return false
  if (isLiteNode(el)) return hasClassStr(el.className, cls)
  return el.classList ? el.classList.contains(cls) : hasClassStr(String(el.className || ''), cls)
}

function getTag(el) {
  if (!el) return ''
  return isLiteNode(el) ? el.tag : String(el.tagName || '').toLowerCase()
}

function textOf(el) {
  if (!el) return ''
  if (isLiteNode(el)) return fastRawText(el).trim()
  return (el.textContent || '').trim()
}

function attrOrText(el, attr, pattern) {
  const value = getAttr(el, attr)
  if (value != null && String(value).trim()) return String(value).trim()
  const txt = textOf(el)
  const match = txt.match(pattern)
  return match ? match[1].trim() : ''
}

function numberAttrOrText(el, attr, pattern) {
  const raw = attrOrText(el, attr, pattern)
  if (!raw) return null
  return parseNumberStr(raw)
}

function classRarity(el) {
  const cls = getClassName(el)
  if (!cls) return ''
  const match = cls.match(RE_CLASS_RARITY)
  return match ? match[1].toUpperCase() : ''
}

function slashQuantity(el) {
  const txt = textOf(el)
  if (txt.indexOf('/') === -1) return null
  const match = txt.match(RE_SLASH_QTY)
  if (!match) return null
  const owned = parseNumberStr(match[1])
  const qty = parseNumberStr(match[2])
  return owned !== null && qty !== null ? { owned, qty } : null
}

function countFromClass(el) {
  const cls = getClassName(el)
  if (!cls) return null
  const match = cls.match(RE_PULL_COUNT)
  return match ? Number(match[1]) : null
}

/* ── Fast Generic Subtree Walkers (Work on Both LightDOM & Real DOM) ─────── */

function walkElements(root, visitor) {
  if (!root) return
  if (isLiteNode(root)) {
    if (!root.hasEl) return
    const list = root.nodes
    for (let i = 0; i < list.length; i++) {
      const child = list[i]
      if (typeof child === 'string') continue
      if (visitor(child) === false) continue
      if (child.hasEl) walkElements(child, visitor)
    }
    return
  }
  const start = root.nodeType === 9 ? root.documentElement : root
  if (!start) return
  for (let el = start.firstElementChild; el; el = el.nextElementSibling) {
    if (visitor(el) === false) continue
    if (el.firstElementChild) walkElements(el, visitor)
  }
}

function findFirst(root, predicate) {
  if (!root) return null
  if (isLiteNode(root)) {
    if (!root.hasEl) return null
    const list = root.nodes
    for (let i = 0; i < list.length; i++) {
      const child = list[i]
      if (typeof child === 'string') continue
      if (predicate(child)) return child
      if (child.hasEl) {
        const hit = findFirst(child, predicate)
        if (hit) return hit
      }
    }
    return null
  }
  const start = root.nodeType === 9 ? root.documentElement : root
  if (!start) return null
  for (let el = start.firstElementChild; el; el = el.nextElementSibling) {
    if (predicate(el)) return el
    if (el.firstElementChild) {
      const hit = findFirst(el, predicate)
      if (hit) return hit
    }
  }
  return null
}

function directChildren(el, predicate) {
  const out = []
  if (!el) return out
  if (isLiteNode(el)) {
    if (!el.hasEl) return out
    const list = el.nodes
    for (let i = 0; i < list.length; i++) {
      const child = list[i]
      if (typeof child !== 'string' && predicate(child)) out.push(child)
    }
    return out
  }
  for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
    if (predicate(child)) out.push(child)
  }
  return out
}

function titleParts(el) {
  if (!el) return { name: '', rarity: '' }
  if (isLiteNode(el) && !el.hasEl) {
    return { name: '', rarity: classRarity(el) }
  }
  let badge = hasClass(el, 'gacha-title-badge') ? el : null
  let badgeName = null
  let badgeRarity = null
  let anyName = null
  let anyRarity = null

  const scan = (node, inBadge) => {
    if (isLiteNode(node)) {
      if (!node.hasEl) return
      const list = node.nodes
      for (let i = 0; i < list.length; i++) {
        const ch = list[i]
        if (typeof ch === 'string') continue
        const cls = ch.className
        let nextInBadge = inBadge
        if (cls) {
          if (badge === null && hasClassStr(cls, 'gacha-title-badge')) {
            badge = ch
            nextInBadge = true
          }
          if (hasClassStr(cls, 'gacha-title-name')) {
            if (anyName === null) anyName = ch
            if (nextInBadge && badgeName === null) badgeName = ch
          }
          if (hasClassStr(cls, 'gacha-title-rarity')) {
            if (anyRarity === null) anyRarity = ch
            if (nextInBadge && badgeRarity === null) badgeRarity = ch
          }
        }
        if (badgeName !== null && badgeRarity !== null) return
        if (ch.hasEl) scan(ch, nextInBadge)
      }
      return
    }
    for (let ch = node.firstElementChild; ch; ch = ch.nextElementSibling) {
      let nextInBadge = inBadge
      if (badge === null && hasClass(ch, 'gacha-title-badge')) {
        badge = ch
        nextInBadge = true
      }
      if (hasClass(ch, 'gacha-title-name')) {
        if (anyName === null) anyName = ch
        if (nextInBadge && badgeName === null) badgeName = ch
      }
      if (hasClass(ch, 'gacha-title-rarity')) {
        if (anyRarity === null) anyRarity = ch
        if (nextInBadge && badgeRarity === null) badgeRarity = ch
      }
      if (badgeName !== null && badgeRarity !== null) return
      if (ch.firstElementChild) scan(ch, nextInBadge)
    }
  }

  scan(el, badge === el)
  const name = textOf(badgeName || anyName)
  const rarity = (textOf(badgeRarity || anyRarity) || classRarity(badge) || classRarity(el)).toUpperCase()
  return { name, rarity }
}

function toRoot(input) {
  if (typeof input === 'string') return parseHtmlFast(input)
  if (input && typeof input === 'object' && (isLiteNode(input) || input.querySelectorAll || input.firstElementChild !== undefined)) {
    return input
  }
  return typeof document !== 'undefined' ? document : parseHtmlFast('')
}

/* ── Document Classification (Cloudflare / Login Detection) ──────────────── */

function visibleTextOfDom(node) {
  if (!node) return ''
  let out = ''
  const walk = (n) => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      const nt = c.nodeType
      if (nt === 3) {
        out += c.nodeValue || ''
      } else if (nt === 1) {
        const tag = String(c.tagName || '').toLowerCase()
        if (RAW_TEXT_TAGS.has(tag)) continue
        walk(c)
      }
    }
  }
  walk(node)
  return out.trim()
}

export function classifyDocument(input) {
  if (!input) return null
  if (typeof input === 'string') {
    const root = parseHtmlFast(input)
    const bodyText = textOf(root)
    if (RE_CHALLENGE.test(bodyText)) return '挑战未完成'
    if (RE_LOGIN.test(bodyText)) {
      const hasGachaMarker = !!findFirst(root, (el) =>
        hasAttr(el, 'data-gacha-recipe')
        || hasAttr(el, 'data-gacha-pool')
        || hasAttr(el, 'data-gacha-owned')
        || hasAttr(el, 'data-gacha-profile')
        || hasClass(el, 'gacha-recipe-card')
        || hasClass(el, 'gacha-pool-section')
        || hasClass(el, 'gacha-profile-page')
        || hasClass(el, 'gacha-profile-item')
      )
      if (!hasGachaMarker) return '需要登录'
    }
    return null
  }
  const container = input.body || input.documentElement || input
  const bodyText = visibleTextOfDom(container)
  if (RE_CHALLENGE.test(bodyText)) return '挑战未完成'
  if (RE_LOGIN.test(bodyText)) {
    const hasMarker = !!input.querySelector?.(
      '[data-gacha-recipe], [data-gacha-pool], [data-gacha-owned], [data-gacha-profile], .gacha-recipe-card, .gacha-pool-section, .gacha-profile-page, .gacha-profile-item',
    )
    if (!hasMarker) return '需要登录'
  }
  return null
}

/* ── Recipe Parser ───────────────────────────────────────────────────────── */

/**
 * Zero-tree single-pass HTML string fast-path for standard `.gacha-recipe-card` pages.
 * Falls back cleanly to full LightDOM tree parsing if any non-standard markup, comments,
 * data-* recipe attributes, or nested material elements appear.
 */
function parseRecipesFastCards(html) {
  if (
    html.indexOf('data-gacha-recipe') !== -1
    || html.indexOf('<!--') !== -1
    || html.indexOf('data-fee') !== -1
    || html.indexOf('data-name') !== -1
    || html.indexOf('data-rarity') !== -1
    || html.indexOf('data-qty') !== -1
  ) {
    return null
  }
  const len = html.length
  const recipes = []
  const issues = []
  let pos = 0

  while (pos < len) {
    const clsIdx = html.indexOf('gacha-recipe-card', pos)
    if (clsIdx === -1) break

    // Verify exact class token boundary (not e.g. gacha-recipe-cards)
    const beforeCh = clsIdx > 0 ? html.charCodeAt(clsIdx - 1) : 32
    const afterPos = clsIdx + 17
    const afterCh = afterPos < len ? html.charCodeAt(afterPos) : 32
    if (
      (beforeCh !== 34 && beforeCh !== 39 && beforeCh > 32)
      || (afterCh !== 34 && afterCh !== 39 && afterCh > 32)
    ) {
      pos = afterPos
      continue
    }

    // Locate card opening `<tag` and opening tag end `>`
    const openLt = html.lastIndexOf('<', clsIdx)
    if (openLt === -1) return null
    const openGt = html.indexOf('>', clsIdx)
    if (openGt === -1) return null

    // Extract card tag name (`article` or `div`)
    let tagEnd = openLt + 1
    while (tagEnd < openGt) {
      const c = html.charCodeAt(tagEnd)
      if (c <= 32 || c === 62 || c === 47) break
      tagEnd++
    }
    const cardTag = html.slice(openLt + 1, tagEnd)
    const closeNeedle = `</${cardTag}>`
    const openNeedle = `<${cardTag}`

    // Find matching closing tag of this card (respecting nested tags of same name)
    let cardEnd = html.indexOf(closeNeedle, openGt + 1)
    if (cardEnd === -1) return null
    const nestedOpen = html.indexOf(openNeedle, openGt + 1)
    if (nestedOpen !== -1 && nestedOpen < cardEnd) {
      // Nested same-tag inside card: count depth accurately
      let depth = 1
      let scan = openGt + 1
      cardEnd = -1
      while (scan < len) {
        const nextO = html.indexOf(openNeedle, scan)
        const nextC = html.indexOf(closeNeedle, scan)
        if (nextC === -1) return null
        if (nextO !== -1 && nextO < nextC) {
          const chAfter = html.charCodeAt(nextO + openNeedle.length)
          if (chAfter <= 32 || chAfter === 62 || chAfter === 47) depth++
          scan = nextO + openNeedle.length
        } else {
          depth--
          if (depth === 0) {
            cardEnd = nextC
            break
          }
          scan = nextC + closeNeedle.length
        }
      }
      if (cardEnd === -1) return null
    }
    pos = cardEnd + closeNeedle.length

    // Check for any fee keywords inside card slice — fallback to tree parser if present
    const slice = html.slice(openGt + 1, cardEnd)
    if (slice.indexOf('费用') !== -1 || slice.indexOf('消耗') !== -1 || slice.indexOf('积分') !== -1) {
      return null
    }

    // Target badge inside `.gacha-recipe-target`
    const targetIdx = slice.indexOf('gacha-recipe-target')
    if (targetIdx === -1) return null
    const nameClsIdx = slice.indexOf('gacha-title-name', targetIdx)
    if (nameClsIdx === -1) return null
    const nameGt = slice.indexOf('>', nameClsIdx)
    const nameClose = nameGt !== -1 ? slice.indexOf('<', nameGt + 1) : -1
    if (nameClose === -1) return null
    let targetName = slice.slice(nameGt + 1, nameClose).trim()
    if (targetName.indexOf('&') !== -1) targetName = decodeEntities(targetName)

    let targetRarity = ''
    const rarClsIdx = slice.indexOf('gacha-title-rarity', targetIdx)
    if (rarClsIdx !== -1 && rarClsIdx < nameClose + 200) {
      const rarGt = slice.indexOf('>', rarClsIdx)
      const rarClose = rarGt !== -1 ? slice.indexOf('<', rarGt + 1) : -1
      if (rarClose !== -1) targetRarity = slice.slice(rarGt + 1, rarClose).trim().toUpperCase()
    }
    if (!targetRarity) {
      const rm = slice.slice(targetIdx, nameClose + 120).match(RE_CLASS_RARITY)
      if (rm) targetRarity = rm[1].toUpperCase()
    }
    if (!targetRarity) return null
    if (targetRarity !== 'UR') continue

    // Recipe ID (`data-recipe-id` on card open tag OR `name="recipe_id"` inside form)
    let id = ''
    const openTagStr = html.slice(openLt, openGt + 1)
    const dridIdx = openTagStr.indexOf('data-recipe-id=')
    if (dridIdx !== -1) {
      const q = openTagStr.charCodeAt(dridIdx + 15)
      if (q === 34 || q === 39) {
        const endQ = openTagStr.indexOf(q === 34 ? '"' : "'", dridIdx + 16)
        if (endQ !== -1) id = openTagStr.slice(dridIdx + 16, endQ).trim()
      }
    }
    if (!id) {
      const formIdx = slice.indexOf('<form')
      if (formIdx !== -1) {
        const ridNameIdx = slice.indexOf('name="recipe_id"', formIdx)
        const ridSearch = ridNameIdx !== -1 ? ridNameIdx : slice.indexOf("name='recipe_id'", formIdx)
        if (ridSearch !== -1) {
          const inpOpen = slice.lastIndexOf('<', ridSearch)
          const inpClose = slice.indexOf('>', ridSearch)
          if (inpOpen !== -1 && inpClose !== -1) {
            const valIdx = slice.indexOf('value=', inpOpen)
            if (valIdx !== -1 && valIdx < inpClose) {
              const q = slice.charCodeAt(valIdx + 6)
              if (q === 34 || q === 39) {
                const endQ = slice.indexOf(q === 34 ? '"' : "'", valIdx + 7)
                if (endQ !== -1 && endQ < inpClose) id = slice.slice(valIdx + 7, endQ).trim()
              }
            }
          }
        }
      }
    }
    if (!id) id = `recipe-${recipes.length + issues.length + 1}`

    // Materials inside `.gacha-recipe-materials` (> span)
    const matIdx = slice.indexOf('gacha-recipe-materials')
    if (matIdx === -1) {
      issues.push(issue('recipe', 'recipe-incomplete', { id }))
      continue
    }
    const matGt = slice.indexOf('>', matIdx)
    const matClose = matGt !== -1 ? slice.indexOf('</div>', matGt + 1) : -1
    if (matClose === -1) return null

    const inputs = []
    let invalid = false
    let sp = matGt + 1
    while (sp < matClose) {
      const spOpen = slice.indexOf('<span', sp)
      if (spOpen === -1 || spOpen >= matClose) break
      const spGt = slice.indexOf('>', spOpen + 5)
      if (spGt === -1 || spGt >= matClose) return null
      const spEnd = slice.indexOf('</span>', spGt + 1)
      if (spEnd === -1 || spEnd > matClose) return null
      // Nested tag inside material span -> fallback to full tree parser for safety
      const innerLt = slice.indexOf('<', spGt + 1)
      if (innerLt !== -1 && innerLt < spEnd) return null

      let rawMat = slice.slice(spGt + 1, spEnd).trim()
      if (rawMat.indexOf('&') !== -1) rawMat = decodeEntities(rawMat)
      sp = spEnd + 7

      // Fast integer slash parse: `<name> <owned>/<qty>`
      const slashPos = rawMat.lastIndexOf('/')
      if (slashPos === -1) return null
      // Parse qty after `/`
      let qStart = slashPos + 1
      while (qStart < rawMat.length && rawMat.charCodeAt(qStart) <= 32) qStart++
      let qty = 0
      let hasQDigit = false
      let qOk = true
      for (let k = qStart; k < rawMat.length; k++) {
        const cc = rawMat.charCodeAt(k)
        if (cc >= 48 && cc <= 57) {
          qty = qty * 10 + (cc - 48)
          hasQDigit = true
        } else if (cc === 44) {
          continue // comma
        } else {
          qOk = false
          break
        }
      }
      if (!qOk || !hasQDigit || qty <= 0) {
        invalid = true
        break
      }

      // Scan backward past `owned` digits and preceding whitespace before `/`
      let oEnd = slashPos - 1
      while (oEnd >= 0 && rawMat.charCodeAt(oEnd) <= 32) oEnd--
      let oStart = oEnd
      let hasODigit = false
      while (oStart >= 0) {
        const cc = rawMat.charCodeAt(oStart)
        if ((cc >= 48 && cc <= 57) || cc === 44) {
          if (cc !== 44) hasODigit = true
          oStart--
        } else {
          break
        }
      }
      if (!hasODigit || oStart < 0 || rawMat.charCodeAt(oStart) > 32) return null
      const namePart = rawMat.slice(0, oStart).trim()
      if (!namePart) {
        invalid = true
        break
      }

      // Check if namePart contains a rarity word (rare in live site cards, but preserve parity)
      let name = namePart
      let rarity = ''
      if (namePart.indexOf(' ') !== -1) {
        const rm = namePart.match(RE_RARITY_WORD)
        if (rm) {
          rarity = rm[1].toUpperCase()
          const lm = namePart.match(RE_LEADING_NAME_RARITY)
          if (lm) name = lm[1].trim()
        }
      }

      inputs.push({ key: keyOf(name, rarity), name, rarity, qty })
    }

    if (!targetName || !inputs.length || invalid) {
      issues.push(issue('recipe', 'recipe-incomplete', { id }))
      continue
    }

    recipes.push({
      id,
      target: { key: keyOf(targetName, targetRarity), name: targetName, rarity: targetRarity },
      inputs,
      fee: 0,
    })
  }

  return recipes.length || issues.length ? { recipes, issues } : null
}

export function parseRecipes(input) {
  if (typeof input === 'string' && input.indexOf('gacha-recipe-card') !== -1) {
    const fast = parseRecipesFastCards(input)
    if (fast !== null) return fast
  }
  const root = toRoot(input)
  const recipes = []
  const issues = []
  const nodes = []

  if (!isLiteNode(root) && root.nodeType === 1 && (hasAttr(root, 'data-gacha-recipe') || hasClass(root, 'gacha-recipe-card'))) {
    nodes.push(root)
  }
  walkElements(root, (el) => {
    if (hasAttr(el, 'data-gacha-recipe') || hasClass(el, 'gacha-recipe-card')) {
      nodes.push(el)
      return false
    }
  })

  if (!nodes.length) {
    return { recipes, issues: [issue('recipes', 'recipes-not-found')] }
  }

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i]
    const actualCard = hasClass(el, 'gacha-recipe-card')

    // Single pass inside recipe card to locate form recipe_id, target block, heading, and materials
    let formRecipeId = null
    let targetContainer = null
    let targetHeading = null
    let materialsContainer = null
    const dataMaterials = []

    walkElements(el, (child) => {
      const tag = getTag(child)
      if (formRecipeId === null && tag === 'form') {
        const ridEl = findFirst(child, (n) => getAttr(n, 'name') === 'recipe_id')
        if (ridEl) formRecipeId = getAttr(ridEl, 'value')
      }
      if (actualCard && targetContainer === null && hasClass(child, 'gacha-recipe-target')) {
        targetContainer = child
      }
      if (targetHeading === null && (
        hasAttr(child, 'data-gacha-target')
        || hasClass(child, 'gacha-recipe-target')
        || TARGET_HEADING_TAGS.has(tag)
      )) {
        targetHeading = child
      }
      if (actualCard) {
        if (materialsContainer === null && hasClass(child, 'gacha-recipe-materials')) {
          materialsContainer = child
        }
      } else if (hasAttr(child, 'data-gacha-material')) {
        dataMaterials.push(child)
      }
    })

    const id = (getAttr(el, 'data-recipe-id') || '').trim()
      || (formRecipeId || '').trim()
      || `recipe-${recipes.length + issues.length + 1}`

    const targetBadge = actualCard && targetContainer
      ? (hasClass(targetContainer, 'gacha-title-badge') ? targetContainer : findFirst(targetContainer, (n) => hasClass(n, 'gacha-title-badge')))
      : null
    const targetTitle = titleParts(targetBadge)

    let targetName = targetTitle.name
    if (!targetName) targetName = attrOrText(el, 'data-target-name', RE_TARGET_LABEL)
    if (!targetName && targetHeading) {
      const m = textOf(targetHeading).match(RE_LEADING_NAME_RARITY)
      if (m) targetName = m[1].trim()
    }
    if (!targetName) {
      const m = textOf(el).match(RE_LEADING_NAME_RARITY)
      if (m) targetName = m[1].trim()
    }

    const targetRarity = (targetTitle.rarity || attrOrText(el, 'data-target-rarity', RE_RARITY_WORD)).toUpperCase()
    if (targetRarity !== 'UR') continue
    let fee = numberAttrOrText(el, 'data-fee', RE_FEE_TEXT)
    if (actualCard && fee == null) fee = 0

    const materials = actualCard
      ? (materialsContainer ? directChildren(materialsContainer, (n) => getTag(n) === 'span') : [])
      : dataMaterials

    const inputs = []
    let invalid = false
    for (let m = 0; m < materials.length; m++) {
      const material = materials[m]
      const rawMaterial = textOf(material)
      const parsedTitle = titleParts(material)
      let slash = null
      if (rawMaterial.indexOf('/') !== -1) {
        const sm = rawMaterial.match(RE_SLASH_QTY)
        if (sm) {
          const owned = parseNumberStr(sm[1])
          const sQty = parseNumberStr(sm[2])
          if (owned !== null && sQty !== null) slash = { owned, qty: sQty }
        }
      }
      const dName = getAttr(material, 'data-name')
      let name = dName && dName.trim() ? dName.trim() : ''
      if (!name) {
        const nm = rawMaterial.match(RE_LEADING_NAME_RARITY)
        if (nm) name = nm[1].trim()
      }
      if (!name) name = parsedTitle.name
      if (!name && actualCard) name = rawMaterial.replace(RE_STRIP_SLASH_QTY, '').trim()

      let rarity = parsedTitle.rarity
      if (!rarity) {
        const dRar = getAttr(material, 'data-rarity')
        if (dRar && dRar.trim()) rarity = dRar.trim().toUpperCase()
        else {
          const rm = rawMaterial.match(RE_RARITY_WORD)
          if (rm) rarity = rm[1].toUpperCase()
        }
      }

      const dQty = getAttr(material, 'data-qty')
      let qty = dQty && dQty.trim() ? parseNumberStr(dQty.trim()) : null
      if (qty === null) {
        const qm = rawMaterial.match(RE_QTY_MULT)
        if (qm) qty = parseNumberStr(qm[1].trim())
      }
      if (qty === null && slash !== null) qty = slash.qty

      if (!name || (!actualCard && !rarity) || !Number.isFinite(qty) || qty <= 0) {
        invalid = true
        break
      }
      inputs.push({ key: keyOf(name, rarity), name, rarity, qty })
    }

    if (!targetName || targetRarity !== 'UR' || !inputs.length || !Number.isFinite(fee) || fee < 0 || invalid) {
      issues.push(issue('recipe', 'recipe-incomplete', { id }))
      continue
    }

    recipes.push({
      id,
      target: { key: keyOf(targetName, targetRarity), name: targetName, rarity: targetRarity },
      inputs,
      fee,
    })
  }

  return { recipes, issues }
}

/* ── Gacha Pool & Catalog Parser ─────────────────────────────────────────── */

export function parseGacha(input) {
  const root = toRoot(input)
  const pools = []
  const issues = []
  const titleCatalog = []
  const knownTitles = new Set()

  const addTitle = (name, rarity) => {
    if (!name || !rarity) return
    const key = keyOf(name, rarity)
    if (knownTitles.has(key)) return
    knownTitles.add(key)
    titleCatalog.push({ key, name, rarity })
  }

  // Single pass over the document collecting both structured pools and live site elements
  const structuredPools = []
  const rarityNodes = []
  const allItems = []
  const pullButtons = []

  const scan = (parent, inPoolSection) => {
    const visit = (el) => {
      const nextInPoolSection = inPoolSection || hasClass(el, 'gacha-pool-section')
      if (hasAttr(el, 'data-gacha-pool')) {
        structuredPools.push(el)
        return false
      }
      if (nextInPoolSection && hasClass(el, 'gacha-pool-rarity')) {
        rarityNodes.push(el)
      }
      if (hasClass(el, 'gacha-all-item')) {
        allItems.push(el)
      }
      if (hasClass(el, 'gacha-pull-btn') && hasAttr(el, 'data-cost')) {
        pullButtons.push(el)
      }
      if (isLiteNode(el)) {
        if (el.hasEl) scan(el, nextInPoolSection)
      } else if (el.firstElementChild) {
        scan(el, nextInPoolSection)
      }
      return false
    }

    if (isLiteNode(parent)) {
      if (!parent.hasEl) return
      const list = parent.nodes
      for (let i = 0; i < list.length; i++) {
        const ch = list[i]
        if (typeof ch !== 'string') visit(ch)
      }
    } else {
      const start = parent.nodeType === 9 ? parent.documentElement : parent
      if (!start) return
      for (let el = start.firstElementChild; el; el = el.nextElementSibling) {
        visit(el)
      }
    }
  }

  if (!isLiteNode(root) && root.nodeType === 1 && hasAttr(root, 'data-gacha-pool')) {
    structuredPools.push(root)
  } else {
    scan(root, !isLiteNode(root) && root.nodeType === 1 && hasClass(root, 'gacha-pool-section'))
  }

  // Branch 1: structured `[data-gacha-pool]`
  if (structuredPools.length) {
    for (let i = 0; i < structuredPools.length; i++) {
      const el = structuredPools[i]
      const id = (getAttr(el, 'data-pool-id') || '').trim() || `pool-${pools.length + issues.length + 1}`
      let labelEl = null
      const outcomeEls = []
      walkElements(el, (child) => {
        if (labelEl === null && hasAttr(child, 'data-gacha-pool-label')) labelEl = child
        if (hasAttr(child, 'data-gacha-outcome')) outcomeEls.push(child)
      })
      const label = (getAttr(el, 'data-pool-label') || '').trim() || textOf(labelEl) || id
      const drawCost = numberAttrOrText(el, 'data-draw-cost', RE_DRAW_COST)
      const outcomes = []
      let invalid = false
      let total = 0

      for (let j = 0; j < outcomeEls.length; j++) {
        const outcome = outcomeEls[j]
        const name = attrOrText(outcome, 'data-name', RE_LEADING_NAME_RARITY)
        const rarity = attrOrText(outcome, 'data-rarity', RE_RARITY_WORD).toUpperCase()
        const probability = numberAttrOrText(outcome, 'data-probability', RE_PROB_NUM)
        const probabilitySource = getAttr(outcome, 'data-probability') || textOf(outcome)
        const normalizedProbability = probability != null && probabilitySource.indexOf('%') !== -1
          ? probability / 100
          : probability
        if (!name || !rarity || !Number.isFinite(normalizedProbability) || normalizedProbability < 0 || normalizedProbability > 1) {
          invalid = true
          continue
        }
        addTitle(name, rarity)
        total += normalizedProbability
        outcomes.push({ key: keyOf(name, rarity), name, rarity, probability: normalizedProbability })
      }

      if (!Number.isFinite(drawCost) || drawCost <= 0 || !outcomes.length || invalid) {
        issues.push(issue('pool', 'pool-incomplete', { id }))
        continue
      }
      const probabilityComplete = Math.abs(total - 1) <= PLANNER_CONSTANTS.PROB_EPSILON
      if (!probabilityComplete) {
        issues.push(issue('pool', 'probability-incomplete', { id, total }))
      }
      pools.push({ id, label, drawCost, outcomes, probabilityComplete })
    }
    return { pools, titleCatalog, issues }
  }

  // Branch 2: live site `.gacha-pool-section .gacha-pool-rarity` + `.gacha-all-item`
  if (!rarityNodes.length && !allItems.length) {
    return { pools, titleCatalog, issues: [issue('gacha', 'pools-not-found')] }
  }

  for (let i = 0; i < allItems.length; i++) {
    const title = titleParts(allItems[i])
    addTitle(title.name, title.rarity)
  }

  if (!rarityNodes.length || !titleCatalog.length) {
    return { pools, titleCatalog, issues: [issue('gacha', 'pool-incomplete')] }
  }

  const rates = new Map()
  let invalid = false
  let total = 0
  for (let i = 0; i < rarityNodes.length; i++) {
    const el = rarityNodes[i]
    let labelEl = null
    let countEl = null
    let rateEl = null
    walkElements(el, (child) => {
      if (labelEl === null && hasClass(child, 'gacha-pool-rarity-label')) labelEl = child
      else if (countEl === null && hasClass(child, 'gacha-pool-rarity-count')) countEl = child
      else if (rateEl === null && hasClass(child, 'gacha-pool-rarity-rate')) rateEl = child
    })
    const rarity = (textOf(labelEl) || classRarity(el)).toUpperCase()
    const countMatch = textOf(countEl).match(RE_RARITY_COUNT)
    const rateMatch = textOf(rateEl).match(RE_RARITY_RATE)
    const count = countMatch ? parseNumberStr(countMatch[1]) : null
    const probability = rateMatch ? Number(rateMatch[1]) / 100 : null
    if (!rarity || !Number.isInteger(count) || count < 0 || !Number.isFinite(probability) || probability < 0 || probability > 1) {
      invalid = true
      continue
    }
    rates.set(rarity, { count, probability })
  }

  const rarityPresent = new Set()
  const outcomes = []
  for (let i = 0; i < titleCatalog.length; i++) {
    const title = titleCatalog[i]
    rarityPresent.add(title.rarity)
    const rate = rates.get(title.rarity)
    if (!rate || rate.count <= 0) continue
    outcomes.push({ key: title.key, name: title.name, rarity: title.rarity, probability: rate.probability / rate.count })
  }

  let positiveRatesMissingTitles = false
  for (const [rarity, rate] of rates) {
    total += rate.probability
    if (rate.probability > 0 && (rate.count <= 0 || !rarityPresent.has(rarity))) {
      positiveRatesMissingTitles = true
    }
  }

  const probabilityComplete = !invalid && !positiveRatesMissingTitles && Math.abs(total - 1) <= PLANNER_CONSTANTS.PROB_EPSILON

  let drawCost = Infinity
  for (let i = 0; i < pullButtons.length; i++) {
    const btn = pullButtons[i]
    const cost = parseNumberStr(getAttr(btn, 'data-cost'))
    const count = countFromClass(btn)
    if (cost !== null && cost > 0 && count !== null && count > 0) {
      const unit = cost / count
      if (unit < drawCost) drawCost = unit
    }
  }
  const finalDrawCost = Number.isFinite(drawCost) ? drawCost : null
  const id = 'standard'
  if (!Number.isFinite(finalDrawCost) || finalDrawCost <= 0 || !outcomes.length || !probabilityComplete) {
    issues.push(issue('pool', !probabilityComplete ? 'probability-incomplete' : 'pool-incomplete', { id, total }))
  }
  if (Number.isFinite(finalDrawCost) && finalDrawCost > 0 && outcomes.length) {
    pools.push({
      id,
      label: '标准抽取（按页面概率和同稀有度数量均分）',
      drawCost: finalDrawCost,
      outcomes,
      probabilityComplete,
    })
  }
  return { pools, titleCatalog, issues }
}

/* ── Inventory Parser ────────────────────────────────────────────────────── */

export function parseInventory(input) {
  const root = toRoot(input)
  const inventory = {}
  const issues = []
  let recognized = false
  const nodes = []

  if (!isLiteNode(root) && root.nodeType === 1) {
    if (hasClass(root, 'gacha-profile-page') || hasAttr(root, 'data-gacha-profile')) recognized = true
    if (hasAttr(root, 'data-gacha-owned') || hasClass(root, 'gacha-profile-item')) nodes.push(root)
  }

  walkElements(root, (el) => {
    if (!recognized && (hasClass(el, 'gacha-profile-page') || hasAttr(el, 'data-gacha-profile'))) {
      recognized = true
    }
    if (hasAttr(el, 'data-gacha-owned') || hasClass(el, 'gacha-profile-item')) {
      nodes.push(el)
      return false
    }
  })

  if (!nodes.length) {
    return { inventory, issues: [issue('inventory', 'inventory-not-found')], recognized }
  }

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i]
    const actualItem = hasClass(el, 'gacha-profile-item')
    let profileBadge = null
    let statusTag = null
    if (actualItem) {
      walkElements(el, (child) => {
        if (profileBadge === null && hasClass(child, 'gacha-profile-badge')) profileBadge = child
        if (statusTag === null && hasClass(child, 'gacha-status-tag')) statusTag = child
      })
    }
    const title = titleParts(profileBadge || el)
    const raw = textOf(el)
    let name = attrOrText(el, 'data-name', RE_LEADING_NAME_RARITY) || title.name
    if (!name && actualItem) {
      const m = raw.match(RE_PROFILE_ITEM_NAME)
      if (m) name = m[1].trim()
    }
    const rarity = (title.rarity || attrOrText(el, 'data-rarity', RE_RARITY_WORD)).toUpperCase()
    const qtySource = actualItem ? (statusTag || el) : el
    const qty = numberAttrOrText(qtySource, 'data-qty', RE_QTY_MULT)
    if (!name || !rarity || !Number.isFinite(qty) || qty < 0) {
      issues.push(issue('inventory', 'inventory-entry-incomplete'))
      continue
    }
    const key = keyOf(name, rarity)
    inventory[key] = (inventory[key] || 0) + qty
  }

  return { inventory, issues, recognized }
}

/* ── Recipe Rarity Resolution ────────────────────────────────────────────── */

export function resolveRecipeRarities(recipes, titleCatalog = [], fallbackKeys = []) {
  const list = Array.isArray(recipes) ? recipes : []
  if (!list.length) return []

  // Fast check: if every input already has a rarity, return shallow copy immediately
  let needsResolve = false
  for (let i = 0; i < list.length && !needsResolve; i++) {
    const ins = list[i]?.inputs
    if (!ins) continue
    for (let j = 0; j < ins.length; j++) {
      if (!ins[j]?.rarity) {
        needsResolve = true
        break
      }
    }
  }
  if (!needsResolve) {
    return list.map((r) => ({ ...r, inputs: (r.inputs || []).slice() }))
  }

  // O(1) ambiguity map: name -> rarity string | AMBIGUOUS_RARITY
  const byName = new Map()
  const addEntry = (name, rarity) => {
    if (!name || !rarity) return
    const prev = byName.get(name)
    if (prev === undefined) byName.set(name, rarity)
    else if (prev !== rarity) byName.set(name, AMBIGUOUS_RARITY)
  }

  for (let i = 0; i < (titleCatalog || []).length; i++) {
    const t = titleCatalog[i]
    if (t?.name && t?.rarity) addEntry(t.name, String(t.rarity).toUpperCase())
  }
  for (let i = 0; i < (fallbackKeys || []).length; i++) {
    const value = String(fallbackKeys[i] || '')
    const split = value.lastIndexOf('@')
    if (split <= 0) continue
    const name = value.slice(0, split)
    const rarity = value.slice(split + 1).toUpperCase()
    if (name && rarity) addEntry(name, rarity)
  }

  const out = new Array(list.length)
  for (let i = 0; i < list.length; i++) {
    const recipe = list[i]
    const rawInputs = recipe.inputs || []
    const nextInputs = new Array(rawInputs.length)
    for (let j = 0; j < rawInputs.length; j++) {
      const inp = rawInputs[j]
      if (inp?.rarity) {
        nextInputs[j] = inp
        continue
      }
      const resolved = byName.get(inp?.name)
      if (typeof resolved === 'string') {
        nextInputs[j] = { ...inp, rarity: resolved, key: keyOf(inp.name, resolved) }
      } else {
        nextInputs[j] = inp
      }
    }
    out[i] = { ...recipe, inputs: nextInputs }
  }
  return out
}
