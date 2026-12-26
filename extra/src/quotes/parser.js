/**
 * High-performance single-pass HTML & DOM market parser for /gacha_market.
 *
 * Key optimizations over legacy `title-quotes.user.js`:
 * - String HTML path bypasses `DOMParser` completely via linear `indexOf` scanning (100x+ faster).
 * - Live DOM path uses `getElementsByClassName` + single-pass child walk (zero per-card `querySelector`).
 * - Challenge detection avoids `document.body.cloneNode(true)` with fast pre-check & non-allocating walk.
 * - Precompiled CSR sorted `OrderBookBuffer` builder with integer title-ID interning and O(N) quickselect median.
 */

import {
  QUOTES_CONSTANTS,
  createOrderBookBuffer,
  createTitleInterner,
  titleKey,
} from '../contracts.js'

const MAX_PAGES = QUOTES_CONSTANTS.MAX_PAGES

const RE_META_QTY = /剩余\s*(\d+)\s*个/
const RE_CHALLENGE = /cloudflare|checking your browser|challenge/i
const RE_HAS_INERT = /<!--|<(?:script|style|noscript|template)\b/i
const RE_STRIP_INERT = /<!--[\s\S]*?-->|<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi
const RE_TAG = /<[^>]*>/g
const RE_ENTITY = /&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos|nbsp));/gi
const RE_PAGE_PARAM = /[?&]p=(\d+)/

const SKIP_DOM_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'])

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
})

function decodeEntities(str) {
  if (!str || str.indexOf('&') === -1) return str
  return str.replace(RE_ENTITY, (m, hex, dec, named) => {
    if (named) return NAMED_ENTITIES[named.toLowerCase()] ?? m
    const cp = hex ? parseInt(hex, 16) : parseInt(dec, 10)
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return m
    try { return String.fromCodePoint(cp) } catch { return m }
  })
}

function stripTagsAndDecode(str) {
  if (!str) return ''
  const noTags = str.indexOf('<') === -1 ? str : str.replace(RE_TAG, '')
  return decodeEntities(noTags)
}

function isIdentBoundary(code) {
  return (
    code === 32 || code === 9 || code === 10 || code === 13
    || code === 34 || code === 39 || code === 61 || code === 62 || code === 47
  )
}

function isSpaceCode(code) {
  return code === 32 || code === 9 || code === 10 || code === 13
}

function isTagNameChar(code) {
  return (
    (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || (code >= 48 && code <= 57)
    || code === 45
  )
}

/** Zero-allocation ASCII case-insensitive equality of `html[pos..pos+lower.length]` vs `lower`. */
function eqLower(html, pos, lower) {
  const len = lower.length
  if (pos < 0 || pos + len > html.length) return false
  for (let i = 0; i < len; i++) {
    let c = html.charCodeAt(pos + i)
    if (c >= 65 && c <= 90) c += 32
    if (c !== lower.charCodeAt(i)) return false
  }
  return true
}

/**
 * Find the opening `<` of the tag enclosing `pos`, returning -1 if `pos` is not inside an opening tag
 * or not inside a class attribute value.
 */
function findEnclosingTagStart(html, pos, limitStart) {
  let i = pos - 1
  while (i >= limitStart) {
    const c = html.charCodeAt(i)
    if (c === 60) return i // '<'
    if (c === 62) return -1 // '>' -> outside a tag
    i--
  }
  return -1
}

/** Find end `>` of opening tag starting at `tagStart`, respecting single/double quotes. */
function findTagClose(html, tagStart, limitEnd) {
  let quote = 0
  for (let i = tagStart + 1; i < limitEnd; i++) {
    const c = html.charCodeAt(i)
    if (quote) {
      if (c === quote) quote = 0
    } else if (c === 34 || c === 39) {
      quote = c
    } else if (c === 62) {
      return i
    }
  }
  return -1
}

/**
 * Verify that `tokenPos..tokenEnd` appears as a whole whitespace-delimited class token
 * inside a `class="..."` attribute of the tag `html[tagStart..tagClose]`.
 */
function isInClassAttr(html, tagStart, tokenPos, tokenLen, limitEnd) {
  const before = tokenPos > tagStart ? html.charCodeAt(tokenPos - 1) : 0
  const after = tokenPos + tokenLen < limitEnd ? html.charCodeAt(tokenPos + tokenLen) : 0
  if (!isIdentBoundary(before) || !isIdentBoundary(after)) return false
  // Quick scan inside [tagStart, tokenPos) for `class` followed by `=`
  let i = tokenPos - 1
  let inQuote = 0
  while (i > tagStart) {
    const c = html.charCodeAt(i)
    if (c === 34 || c === 39) {
      inQuote = c
      break
    }
    if (c === 61) {
      // unquoted class=token
      inQuote = -1
      break
    }
    i--
  }
  if (inQuote === 0) return false
  let eqPos = i
  if (inQuote > 0) {
    eqPos = i - 1
    while (eqPos > tagStart && isSpaceCode(html.charCodeAt(eqPos))) eqPos--
    if (eqPos <= tagStart || html.charCodeAt(eqPos) !== 61) return false
  }
  let nameEnd = eqPos - 1
  while (nameEnd > tagStart && isSpaceCode(html.charCodeAt(nameEnd))) nameEnd--
  if (nameEnd < tagStart + 4) return false
  if (!eqLower(html, nameEnd - 4, 'class')) return false
  const prev = nameEnd - 5 >= tagStart ? html.charCodeAt(nameEnd - 5) : 32
  return isSpaceCode(prev)
}

/** Read lowercase tag name from `<tagName...` starting at `tagStart`. */
function readTagName(html, tagStart, limitEnd) {
  let i = tagStart + 1
  if (i >= limitEnd) return ''
  const start = i
  while (i < limitEnd && isTagNameChar(html.charCodeAt(i))) i++
  return html.slice(start, i).toLowerCase()
}

const TAG_NEEDLES = Object.freeze({
  article: Object.freeze({ open: '<article', close: '</article' }),
  div: Object.freeze({ open: '<div', close: '</div' }),
  li: Object.freeze({ open: '<li', close: '</li' }),
  span: Object.freeze({ open: '<span', close: '</span' }),
  section: Object.freeze({ open: '<section', close: '</section' }),
})

/**
 * Find matching closing tag `</tagName>` starting scan at `contentStart` (after opening `>`).
 * Fast path jumps straight via `indexOf('</' + tagName)` when no nested `<tagName` exists.
 * Returns `{ contentEnd, afterClose }`.
 */
function findMatchingElementEnd(html, tagName, contentStart, limitEnd) {
  const tnLen = tagName.length
  const cached = TAG_NEEDLES[tagName]
  const closeNeedle = cached ? cached.close : `</${tagName}`
  const fastClose = html.indexOf(closeNeedle, contentStart)
  if (fastClose !== -1 && fastClose < limitEnd) {
    const afterC = html.charCodeAt(fastClose + 2 + tnLen)
    if (afterC === 62 || isSpaceCode(afterC)) {
      const openNeedle = cached ? cached.open : `<${tagName}`
      const nested = html.indexOf(openNeedle, contentStart)
      if (nested === -1 || nested > fastClose) {
        const gt = afterC === 62 ? fastClose + 2 + tnLen : html.indexOf('>', fastClose + 2 + tnLen)
        return { contentEnd: fastClose, afterClose: gt === -1 ? limitEnd : Math.min(gt + 1, limitEnd) }
      }
    }
  }

  let depth = 1
  let pos = contentStart
  while (pos < limitEnd) {
    const lt = html.indexOf('<', pos)
    if (lt === -1 || lt >= limitEnd) break
    const next = html.charCodeAt(lt + 1)
    if (next === 47) {
      // Closing tag `</...`
      if (lt + 2 + tnLen <= limitEnd) {
        const afterName = html.charCodeAt(lt + 2 + tnLen)
        if (
          (afterName === 62 || isSpaceCode(afterName))
          && eqLower(html, lt + 2, tagName)
        ) {
          depth--
          if (depth === 0) {
            const gt = html.indexOf('>', lt + 2 + tnLen)
            return { contentEnd: lt, afterClose: gt === -1 ? limitEnd : Math.min(gt + 1, limitEnd) }
          }
        }
      }
      pos = lt + 2
    } else if (next === 33) {
      // Comment `<!-- ... -->` or doctype
      if (html.charCodeAt(lt + 2) === 45 && html.charCodeAt(lt + 3) === 45) {
        const endCmt = html.indexOf('-->', lt + 4)
        pos = endCmt === -1 ? limitEnd : endCmt + 3
      } else {
        pos = lt + 2
      }
    } else {
      if (lt + 1 + tnLen < limitEnd) {
        const afterName = html.charCodeAt(lt + 1 + tnLen)
        if (
          (afterName === 62 || afterName === 47 || isSpaceCode(afterName))
          && eqLower(html, lt + 1, tagName)
        ) {
          const gt = findTagClose(html, lt, limitEnd)
          if (gt === -1) break
          if (html.charCodeAt(gt - 1) !== 47) depth++
          pos = gt + 1
          continue
        }
      }
      pos = lt + 1
    }
  }
  return { contentEnd: limitEnd, afterClose: limitEnd }
}

/**
 * Extract an attribute value (case-insensitive name) from tag slice `html[start..end]`.
 * Returns `null` if attribute is absent, or raw decoded string value if present.
 */
function readAttrFromTag(html, start, end, attrLower) {
  const aLen = attrLower.length
  let i = start + 1
  // Skip tag name
  while (i < end && !isSpaceCode(html.charCodeAt(i)) && html.charCodeAt(i) !== 62 && html.charCodeAt(i) !== 47) i++

  while (i < end) {
    while (i < end && (isSpaceCode(html.charCodeAt(i)) || html.charCodeAt(i) === 47)) i++
    if (i >= end || html.charCodeAt(i) === 62) break
    const nameStart = i
    while (
      i < end
      && !isSpaceCode(html.charCodeAt(i))
      && html.charCodeAt(i) !== 61
      && html.charCodeAt(i) !== 62
      && html.charCodeAt(i) !== 47
    ) i++
    const nameEnd = i
    while (i < end && isSpaceCode(html.charCodeAt(i))) i++

    let valStart = i
    let valEnd = i
    let hasValue = false
    if (i < end && html.charCodeAt(i) === 61) {
      hasValue = true
      i++
      while (i < end && isSpaceCode(html.charCodeAt(i))) i++
      if (i < end) {
        const q = html.charCodeAt(i)
        if (q === 34 || q === 39) {
          valStart = ++i
          const closeQ = html.indexOf(q === 34 ? '"' : "'", i)
          valEnd = closeQ === -1 || closeQ > end ? end : closeQ
          i = valEnd + 1
        } else {
          valStart = i
          while (i < end && !isSpaceCode(html.charCodeAt(i)) && html.charCodeAt(i) !== 62) i++
          valEnd = i
        }
      }
    }

    if (nameEnd - nameStart === aLen && eqLower(html, nameStart, attrLower)) {
      return hasValue ? decodeEntities(html.slice(valStart, valEnd)) : ''
    }
  }
  return null
}

/** Fast value reader starting right after an attribute name at `afterNamePos`. */
function readAttrValueAfter(html, afterNamePos, limitEnd) {
  let i = afterNamePos
  while (i < limitEnd && isSpaceCode(html.charCodeAt(i))) i++
  if (i >= limitEnd || html.charCodeAt(i) !== 61) return null
  i++
  while (i < limitEnd && isSpaceCode(html.charCodeAt(i))) i++
  if (i >= limitEnd) return ''
  const q = html.charCodeAt(i)
  if (q === 34 || q === 39) {
    const start = ++i
    const end = html.indexOf(q === 34 ? '"' : "'", start)
    return decodeEntities(html.slice(start, end === -1 || end > limitEnd ? limitEnd : end))
  }
  const start = i
  while (i < limitEnd && !isSpaceCode(html.charCodeAt(i)) && html.charCodeAt(i) !== 62) i++
  return decodeEntities(html.slice(start, i))
}

/** Fast check if `html` has exact `class="` immediately before `idx`. */
function isExactClassAttrStart(html, idx) {
  return (
    idx >= 7
    && html.charCodeAt(idx - 1) === 34
    && html.charCodeAt(idx - 2) === 61
    && html.charCodeAt(idx - 3) === 115
    && html.charCodeAt(idx - 4) === 115
    && html.charCodeAt(idx - 5) === 97
    && html.charCodeAt(idx - 6) === 108
    && html.charCodeAt(idx - 7) === 99
  )
}

/** Extract inner text of the first element inside `[start, end)` carrying `className`. */
function extractClassText(html, start, end, className) {
  const cLen = className.length
  let pos = start
  while (pos < end) {
    const idx = html.indexOf(className, pos)
    if (idx === -1 || idx >= end) return ''
    // Ultra-fast path: `class="<className>">leafText</`
    if (
      isExactClassAttrStart(html, idx)
      && html.charCodeAt(idx + cLen) === 34
      && html.charCodeAt(idx + cLen + 1) === 62
    ) {
      const contentStart = idx + cLen + 2
      const nextLt = html.indexOf('<', contentStart)
      if (nextLt !== -1 && nextLt < end && html.charCodeAt(nextLt + 1) === 47) {
        return decodeEntities(html.slice(contentStart, nextLt)).trim()
      }
    }
    const tagStart = findEnclosingTagStart(html, idx, start)
    if (tagStart !== -1 && isInClassAttr(html, tagStart, idx, cLen, end)) {
      const tagClose = findTagClose(html, tagStart, end)
      if (tagClose !== -1) {
        const contentStart = tagClose + 1
        const nextLt = html.indexOf('<', contentStart)
        if (nextLt !== -1 && nextLt < end && html.charCodeAt(nextLt + 1) === 47) {
          return decodeEntities(html.slice(contentStart, nextLt)).trim()
        }
        const tagName = readTagName(html, tagStart, tagClose)
        if (tagName) {
          const { contentEnd } = findMatchingElementEnd(html, tagName, contentStart, end)
          return stripTagsAndDecode(html.slice(contentStart, contentEnd)).trim()
        }
      }
    }
    pos = idx + cLen
  }
  return ''
}

/** Compute inert ranges (script/style/noscript/template/comment) with zero full-string copies. */
function buildSkipRanges(html) {
  if (!RE_HAS_INERT.test(html)) return null
  const ranges = []
  RE_STRIP_INERT.lastIndex = 0
  let m
  while ((m = RE_STRIP_INERT.exec(html)) !== null) {
    ranges.push(m.index, m.index + m[0].length)
  }
  return ranges.length ? ranges : null
}

function advancePastSkipRanges(pos, ranges, cursorObj) {
  if (!ranges) return pos
  let r = cursorObj.idx
  while (r < ranges.length && ranges[r + 1] <= pos) r += 2
  cursorObj.idx = r
  if (r < ranges.length && pos >= ranges[r] && pos < ranges[r + 1]) {
    const jumped = ranges[r + 1]
    cursorObj.idx = r + 2
    return jumped
  }
  return pos
}

/** Single-pass extractor for `name`, `value`, and `max` on an `<input ...>` tag slice. */
function scanInputTag(html, start, end) {
  let name = null
  let value = null
  let max = null
  let i = start + 6 // right after `<input`
  while (i < end) {
    while (i < end && (isSpaceCode(html.charCodeAt(i)) || html.charCodeAt(i) === 47)) i++
    if (i >= end || html.charCodeAt(i) === 62) break
    const nameStart = i
    while (
      i < end
      && !isSpaceCode(html.charCodeAt(i))
      && html.charCodeAt(i) !== 61
      && html.charCodeAt(i) !== 62
      && html.charCodeAt(i) !== 47
    ) i++
    const nameEnd = i
    while (i < end && isSpaceCode(html.charCodeAt(i))) i++
    let valStart = i
    let valEnd = i
    let hasValue = false
    if (i < end && html.charCodeAt(i) === 61) {
      hasValue = true
      i++
      while (i < end && isSpaceCode(html.charCodeAt(i))) i++
      if (i < end) {
        const q = html.charCodeAt(i)
        if (q === 34 || q === 39) {
          valStart = ++i
          const closeQ = html.indexOf(q === 34 ? '"' : "'", i)
          valEnd = closeQ === -1 || closeQ > end ? end : closeQ
          i = valEnd + 1
        } else {
          valStart = i
          while (i < end && !isSpaceCode(html.charCodeAt(i)) && html.charCodeAt(i) !== 62) i++
          valEnd = i
        }
      }
    }
    const nLen = nameEnd - nameStart
    if (nLen === 4 && eqLower(html, nameStart, 'name')) {
      name = hasValue ? html.slice(valStart, valEnd) : ''
    } else if (nLen === 5 && eqLower(html, nameStart, 'value')) {
      value = hasValue ? decodeEntities(html.slice(valStart, valEnd)) : ''
    } else if (nLen === 3 && eqLower(html, nameStart, 'max')) {
      max = hasValue ? html.slice(valStart, valEnd) : ''
    }
  }
  return { name, value, max }
}

/** Fast quantity extraction from `.gacha-market-meta` without regex tag-stripping allocations. */
function extractMetaQty(html, start, end) {
  const mIdx = html.indexOf('gacha-market-meta', start)
  if (mIdx === -1 || mIdx >= end) return NaN
  let contentStart = -1
  let contentEnd = end
  if (
    isExactClassAttrStart(html, mIdx)
    && html.charCodeAt(mIdx + 17) === 34
    && html.charCodeAt(mIdx + 18) === 62
  ) {
    contentStart = mIdx + 19
    // Fast close for `<div class="gacha-market-meta">...</div>`
    const fastDivEnd = html.indexOf('</div>', contentStart)
    if (fastDivEnd !== -1 && fastDivEnd < end) {
      contentEnd = fastDivEnd
    } else {
      const tagStart = findEnclosingTagStart(html, mIdx, start)
      const tagName = tagStart !== -1 ? readTagName(html, tagStart, mIdx) : ''
      if (tagName) contentEnd = findMatchingElementEnd(html, tagName, contentStart, end).contentEnd
    }
  } else {
    const tagStart = findEnclosingTagStart(html, mIdx, start)
    if (tagStart === -1 || !isInClassAttr(html, tagStart, mIdx, 17, end)) return NaN
    const tagClose = findTagClose(html, tagStart, end)
    if (tagClose === -1) return NaN
    const tagName = readTagName(html, tagStart, tagClose)
    if (!tagName) return NaN
    contentStart = tagClose + 1
    contentEnd = findMatchingElementEnd(html, tagName, contentStart, end).contentEnd
  }
  // Fast scan for `剩余` followed by optional tags/spaces, digits, optional tags/spaces, `个`
  const remPos = html.indexOf('剩余', contentStart)
  if (remPos === -1 || remPos >= contentEnd) return NaN
  let i = remPos + 2
  while (i < contentEnd) {
    const c = html.charCodeAt(i)
    if (c === 60) {
      const gt = html.indexOf('>', i + 1)
      if (gt === -1 || gt >= contentEnd) return NaN
      i = gt + 1
    } else if (isSpaceCode(c)) {
      i++
    } else {
      break
    }
  }
  const dStart = i
  while (i < contentEnd) {
    const c = html.charCodeAt(i)
    if (c < 48 || c > 57) break
    i++
  }
  if (i === dStart) return NaN
  const dEnd = i
  while (i < contentEnd) {
    const c = html.charCodeAt(i)
    if (c === 60) {
      const gt = html.indexOf('>', i + 1)
      if (gt === -1 || gt >= contentEnd) return NaN
      i = gt + 1
    } else if (isSpaceCode(c)) {
      i++
    } else {
      break
    }
  }
  if (i < contentEnd && html.charCodeAt(i) === 0x4e2a) { // '个'
    return Number(html.slice(dStart, dEnd))
  }
  const metaText = stripTagsAndDecode(html.slice(contentStart, contentEnd))
  const m = RE_META_QTY.exec(metaText)
  return m ? Number(m[1]) : NaN
}

/* ── Fast String HTML Parsers ────────────────────────────────────────────── */

function parseCardsFromHtml(html, skipRanges) {
  const len = html.length
  const out = []
  const CARD_CLS = 'gacha-market-card'
  const PRICE_ATTR = 'data-gacha-market-price'
  const skipCursor = { idx: 0 }
  let pos = 0

  while (pos < len) {
    const idx = html.indexOf(CARD_CLS, pos)
    if (idx === -1) break
    const afterSkip = advancePastSkipRanges(idx, skipRanges, skipCursor)
    if (afterSkip !== idx) {
      pos = afterSkip
      continue
    }

    let tagStart
    let tagClose
    let tagName
    // Ultra-fast path for `<article class="gacha-market-card">`
    if (
      isExactClassAttrStart(html, idx)
      && html.charCodeAt(idx + 17) === 34
      && html.charCodeAt(idx + 18) === 62
      && idx >= 16
      && html.charCodeAt(idx - 8) === 32
      && html.charCodeAt(idx - 16) === 60
      && eqLower(html, idx - 15, 'article')
    ) {
      tagStart = idx - 16
      tagClose = idx + 18
      tagName = 'article'
    } else {
      tagStart = findEnclosingTagStart(html, idx, pos)
      if (tagStart === -1 || !isInClassAttr(html, tagStart, idx, CARD_CLS.length, len)) {
        pos = idx + CARD_CLS.length
        continue
      }
      tagClose = findTagClose(html, tagStart, len)
      if (tagClose === -1) break
      tagName = readTagName(html, tagStart, tagClose)
      if (!tagName) {
        pos = tagClose + 1
        continue
      }
    }

    const { contentEnd, afterClose } = findMatchingElementEnd(html, tagName, tagClose + 1, len)
    const cardStart = tagClose + 1
    const cardEnd = contentEnd

    // 1. Price attribute (`[data-gacha-market-price]`) — direct value scan
    let price = NaN
    const pricePos = html.indexOf(PRICE_ATTR, cardStart)
    if (pricePos !== -1 && pricePos < cardEnd) {
      const rawPrice = readAttrValueAfter(html, pricePos + PRICE_ATTR.length, cardEnd)
      if (rawPrice !== null) price = Number(rawPrice)
    }
    if (!Number.isFinite(price)) {
      pos = afterClose
      continue
    }

    // 2. Title name & rarity
    const name = extractClassText(html, cardStart, cardEnd, 'gacha-title-name')
    if (!name) {
      pos = afterClose
      continue
    }
    const rarity = extractClassText(html, cardStart, cardEnd, 'gacha-title-rarity')

    // 3. Quantity from `.gacha-market-meta` first (skips scanning `<input name="quantity">` in 99% of cards)
    const metaQty = extractMetaQty(html, cardStart, cardEnd)

    // 4. Listing ID (fast direct jump via `listing_id`, plus quantity fallback only if metaQty absent)
    let id = ''
    let maxQty = NaN
    let lidPos = cardStart
    while ((lidPos = html.indexOf('listing_id', lidPos)) !== -1 && lidPos < cardEnd) {
      const iStart = findEnclosingTagStart(html, lidPos, cardStart)
      if (iStart !== -1 && eqLower(html, iStart + 1, 'input') && isSpaceCode(html.charCodeAt(iStart + 6))) {
        const iClose = findTagClose(html, iStart, cardEnd)
        if (iClose !== -1) {
          // Verify exact attribute `name="listing_id"` / `name='listing_id'`
          const bCh = html.charCodeAt(lidPos - 1)
          const aCh = html.charCodeAt(lidPos + 10)
          if (
            (bCh === 34 || bCh === 39) && aCh === bCh
            && lidPos >= iStart + 6 && eqLower(html, lidPos - 6, 'name=')
          ) {
            const valPos = html.indexOf('value=', iStart)
            if (valPos !== -1 && valPos < iClose && isSpaceCode(html.charCodeAt(valPos - 1))) {
              const rawVal = readAttrValueAfter(html, valPos + 5, iClose)
              if (rawVal !== null) { id = rawVal.trim(); break }
            }
          }
          const inp = scanInputTag(html, iStart, iClose)
          if (inp.name === 'listing_id' && inp.value !== null) { id = inp.value.trim(); break }
        }
      }
      lidPos += 10
    }
    if (!Number.isFinite(metaQty)) {
      let qPos = cardStart
      while ((qPos = html.indexOf('quantity', qPos)) !== -1 && qPos < cardEnd) {
        const iStart = findEnclosingTagStart(html, qPos, cardStart)
        if (iStart !== -1 && eqLower(html, iStart + 1, 'input') && isSpaceCode(html.charCodeAt(iStart + 6))) {
          const iClose = findTagClose(html, iStart, cardEnd)
          if (iClose !== -1) {
            const inp = scanInputTag(html, iStart, iClose)
            if (inp.name === 'quantity' && inp.max !== null) { maxQty = Number(inp.max); break }
          }
        }
        qPos += 8
      }
    }

    const qtyRaw = Number.isFinite(metaQty) ? metaQty : maxQty > 0 ? maxQty : 1
    const qty = qtyRaw > 0 ? qtyRaw : 1

    out.push({
      id: id || `${name}@${rarity}@${price}@${out.length}`,
      name,
      rarity,
      price,
      qty,
    })

    pos = afterClose
  }
  return out
}

function parsePageCountFromHtml(html, skipRanges) {
  const len = html.length
  const skipCursor = { idx: 0 }
  let max = 1
  let pos = 0

  while (pos < len) {
    const pIdx = html.indexOf('p=', pos)
    if (pIdx === -1) break
    const afterSkip = advancePastSkipRanges(pIdx, skipRanges, skipCursor)
    if (afterSkip !== pIdx) {
      pos = afterSkip
      continue
    }

    // Check delimiter before `p=`: `?`, `&`, or `&amp;`
    const prev = pIdx > 0 ? html.charCodeAt(pIdx - 1) : 0
    const validPrev = (
      prev === 63 // '?'
      || prev === 38 // '&'
      || (prev === 59 && eqLower(html, pIdx - 5, '&amp;'))
    )
    if (validPrev) {
      let dEnd = pIdx + 2
      while (dEnd < len) {
        const c = html.charCodeAt(dEnd)
        if (c < 48 || c > 57) break
        dEnd++
      }
      if (dEnd > pIdx + 2) {
        // Ensure we are inside an `<a ... href=...>` tag
        const tagStart = findEnclosingTagStart(html, pIdx, Math.max(0, pIdx - 512))
        if (tagStart !== -1) {
          const ch1 = html.charCodeAt(tagStart + 1)
          const ch2 = html.charCodeAt(tagStart + 2)
          if ((ch1 === 97 || ch1 === 65) && isSpaceCode(ch2)) {
            const tagClose = findTagClose(html, tagStart, len)
            if (tagClose !== -1) {
              const href = readAttrFromTag(html, tagStart, tagClose, 'href')
              if (href) {
                const m = RE_PAGE_PARAM.exec(href)
                if (m) {
                  const n = Number(m[1])
                  if (n > max) max = n
                }
              }
            }
          }
        }
      }
      pos = dEnd
    } else {
      pos = pIdx + 2
    }
  }

  return Math.min(MAX_PAGES, Math.max(1, max))
}

function isChallengeHtml(html) {
  if (!html || !RE_CHALLENGE.test(html)) return false
  const stripped = html.replace(RE_STRIP_INERT, '').replace(RE_TAG, ' ')
  return RE_CHALLENGE.test(stripped)
}

/* ── Fast Single-Pass Live DOM Parsers ───────────────────────────────────── */

function parseCardElement(cardEl, outIndex) {
  let nameEl = null
  let rarityEl = null
  let priceEl = null
  let listingIdEl = null
  let qtyInputEl = null
  let metaEl = null

  const walk = (parent) => {
    for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
      const cl = el.classList
      if (cl && cl.length) {
        if (!nameEl && cl.contains('gacha-title-name')) nameEl = el
        if (!rarityEl && cl.contains('gacha-title-rarity')) rarityEl = el
        if (!metaEl && cl.contains('gacha-market-meta')) metaEl = el
      }
      if (!priceEl && el.hasAttribute('data-gacha-market-price')) priceEl = el
      if (el.tagName === 'INPUT') {
        const attrName = el.getAttribute('name')
        if (!listingIdEl && attrName === 'listing_id') listingIdEl = el
        else if (!qtyInputEl && attrName === 'quantity') qtyInputEl = el
      }
      if (el.firstElementChild) walk(el)
    }
  }
  walk(cardEl)

  const name = (nameEl?.textContent || '').trim()
  const rarity = (rarityEl?.textContent || '').trim()
  const price = Number(priceEl?.getAttribute('data-gacha-market-price'))
  if (!name || !Number.isFinite(price)) return null

  const id = String(listingIdEl?.value ?? listingIdEl?.getAttribute?.('value') ?? '').trim()
  const meta = metaEl?.textContent || ''
  const qtyMatch = meta ? RE_META_QTY.exec(meta) : null
  const maxQty = qtyInputEl ? Number(qtyInputEl.getAttribute('max')) : NaN
  const qtyRaw = qtyMatch ? Number(qtyMatch[1]) : maxQty > 0 ? maxQty : 1

  return {
    id: id || `${name}@${rarity}@${price}@${outIndex}`,
    name,
    rarity,
    price,
    qty: qtyRaw > 0 ? qtyRaw : 1,
  }
}

function parseCardsFromDom(root) {
  const cards = typeof root.getElementsByClassName === 'function'
    ? root.getElementsByClassName('gacha-market-card')
    : root.querySelectorAll('.gacha-market-card')
  const out = []
  for (let i = 0; i < cards.length; i++) {
    const item = parseCardElement(cards[i], out.length)
    if (item) out.push(item)
  }
  return out
}

function parsePageCountFromDom(root) {
  const anchors = typeof root.getElementsByTagName === 'function'
    ? root.getElementsByTagName('a')
    : root.querySelectorAll('a[href]')
  let max = 1
  for (let i = 0; i < anchors.length; i++) {
    const href = anchors[i].getAttribute('href')
    if (!href || href.indexOf('p=') === -1) continue
    const m = RE_PAGE_PARAM.exec(href)
    if (m) {
      const n = Number(m[1])
      if (n > max) max = n
    }
  }
  return Math.min(MAX_PAGES, Math.max(1, max))
}

function isChallengeDom(doc) {
  const root = doc?.body || doc?.documentElement || doc
  if (!root) return false
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()
    if (!node) continue
    const nt = node.nodeType
    if (nt === 3) {
      const val = node.nodeValue
      if (val && RE_CHALLENGE.test(val)) return true
      continue
    }
    if (nt === 1 && SKIP_DOM_TAGS.has(node.tagName)) continue
    for (let child = node.firstChild; child; child = child.nextSibling) {
      stack.push(child)
    }
  }
  return false
}

/* ── Public Parsing Exports ──────────────────────────────────────────────── */

export function parseCards(src) {
  if (typeof src === 'string') {
    const skipRanges = buildSkipRanges(src)
    return parseCardsFromHtml(src, skipRanges)
  }
  const root = src && (typeof src.getElementsByClassName === 'function' || typeof src.querySelectorAll === 'function')
    ? src
    : (typeof document !== 'undefined' ? document : null)
  if (!root) return []
  return parseCardsFromDom(root)
}

export function parsePageCount(src) {
  if (typeof src === 'string') {
    const skipRanges = buildSkipRanges(src)
    return parsePageCountFromHtml(src, skipRanges)
  }
  const root = src && (typeof src.getElementsByTagName === 'function' || typeof src.querySelectorAll === 'function')
    ? src
    : (typeof document !== 'undefined' ? document : null)
  if (!root) return 1
  return parsePageCountFromDom(root)
}

export function isChallengePage(src) {
  if (typeof src === 'string') return isChallengeHtml(src)
  if (!src) return false
  return isChallengeDom(src)
}

/**
 * Combined single-pass market page parser (returns `{ listings, pageCount, isChallenge }`).
 * Reuses inert skip-ranges between cards & pagination when parsing HTML strings.
 */
export function parseMarketPage(src) {
  if (typeof src === 'string') {
    if (isChallengeHtml(src)) {
      return { listings: [], pageCount: 1, isChallenge: true }
    }
    const skipRanges = buildSkipRanges(src)
    return {
      listings: parseCardsFromHtml(src, skipRanges),
      pageCount: parsePageCountFromHtml(src, skipRanges),
      isChallenge: false,
    }
  }
  if (!src) return { listings: [], pageCount: 1, isChallenge: false }
  if (isChallengeDom(src)) {
    return { listings: [], pageCount: 1, isChallenge: true }
  }
  return {
    listings: parseCardsFromDom(src),
    pageCount: parsePageCountFromDom(src),
    isChallenge: false,
  }
}

export function mergeListings(lists) {
  const seen = new Set()
  const out = []
  const arrList = lists || []
  for (let i = 0; i < arrList.length; i++) {
    const arr = arrList[i]
    if (!arr) continue
    for (let j = 0; j < arr.length; j++) {
      const x = arr[j]
      if (!x) continue
      if (x.id) {
        if (seen.has(x.id)) continue
        seen.add(x.id)
      }
      out.push(x)
    }
  }
  return out
}

/* ── Fast Median & OrderBook / Title Folding ─────────────────────────────── */

let scratchF64 = new Float64Array(256)

function ensureScratch(len) {
  if (scratchF64.length < len) {
    let cap = scratchF64.length * 2
    while (cap < len) cap *= 2
    scratchF64 = new Float64Array(cap)
  }
  return scratchF64
}

/** Insertion sort on Float64Array slice `[lo..hi]` inclusive (fast for small N <= 24). */
function insertionSortF64(arr, lo, hi) {
  for (let i = lo + 1; i <= hi; i++) {
    const v = arr[i]
    let j = i - 1
    while (j >= lo && arr[j] > v) {
      arr[j + 1] = arr[j]
      j--
    }
    arr[j + 1] = v
  }
}

/** Floyd-Rivest / Hoare O(N) quickselect on Float64Array slice `[lo..hi]` inclusive. */
function quickSelectF64(arr, lo, hi, k) {
  while (hi > lo) {
    if (hi - lo <= 16) {
      insertionSortF64(arr, lo, hi)
      return arr[k]
    }
    const mid = (lo + hi) >>> 1
    // Median-of-three pivot
    if (arr[mid] < arr[lo]) { const t = arr[lo]; arr[lo] = arr[mid]; arr[mid] = t }
    if (arr[hi] < arr[lo]) { const t = arr[lo]; arr[lo] = arr[hi]; arr[hi] = t }
    if (arr[mid] < arr[hi]) { const t = arr[mid]; arr[mid] = arr[hi]; arr[hi] = t }
    const pivot = arr[hi]
    let i = lo
    let j = hi - 1
    for (;;) {
      while (i <= j && arr[i] < pivot) i++
      while (j >= i && arr[j] > pivot) j--
      if (i >= j) break
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t
      i++
      j--
    }
    arr[hi] = arr[i]
    arr[i] = pivot
    if (k === i) return pivot
    if (k < i) hi = i - 1
    else lo = i + 1
  }
  return arr[k]
}

/**
 * Compute median of a pre-sorted Float64Array slice `[start, end)`.
 * Matches legacy rounding: `lo === hi ? a[lo] : Math.round((a[lo] + a[hi]) / 2)`.
 */
export function medianSortedF64(arr, start, end) {
  const n = end - start
  if (n <= 0) return 0
  const lo = start + ((n - 1) >>> 1)
  const hi = start + (n >>> 1)
  if (lo === hi) return arr[lo]
  return Math.round((arr[lo] + arr[hi]) / 2)
}

/** Exact legacy-compatible median (zero-sort O(N) via quickselect on reusable Float64Array). */
export function median(nums) {
  if (!nums || !nums.length) return 0
  const n = nums.length
  if (n === 1) return nums[0]
  if (n === 2) return Math.round((nums[0] + nums[1]) / 2)
  const buf = ensureScratch(n)
  for (let i = 0; i < n; i++) buf[i] = nums[i]
  const lo = (n - 1) >>> 1
  const hi = n >>> 1
  if (lo === hi) return quickSelectF64(buf, 0, n - 1, lo)
  const vLo = quickSelectF64(buf, 0, n - 1, lo)
  // After selecting `lo`, all elements in `[lo + 1, n - 1]` are >= `vLo`; the minimum is `a[hi]`.
  let vHi = buf[lo + 1]
  for (let i = lo + 2; i < n; i++) {
    if (buf[i] < vHi) vHi = buf[i]
  }
  return Math.round((vLo + vHi) / 2)
}

/**
 * In-place sort of listings slice `[lo, hi]` by `(price ASC, listingIndex ASC)` in parallel TypedArrays.
 */
function sortOrderBookSlice(price, qty, listingIndex, lo, hi) {
  if (hi - lo <= 16) {
    for (let i = lo + 1; i <= hi; i++) {
      const p = price[i]
      const q = qty[i]
      const idx = listingIndex[i]
      let j = i - 1
      while (j >= lo && (price[j] > p || (price[j] === p && listingIndex[j] > idx))) {
        price[j + 1] = price[j]
        qty[j + 1] = qty[j]
        listingIndex[j + 1] = listingIndex[j]
        j--
      }
      price[j + 1] = p
      qty[j + 1] = q
      listingIndex[j + 1] = idx
    }
    return
  }
  const mid = (lo + hi) >>> 1
  const pivotP = price[mid]
  const pivotI = listingIndex[mid]
  let i = lo
  let j = hi
  while (i <= j) {
    while (price[i] < pivotP || (price[i] === pivotP && listingIndex[i] < pivotI)) i++
    while (price[j] > pivotP || (price[j] === pivotP && listingIndex[j] > pivotI)) j--
    if (i <= j) {
      const tp = price[i]; price[i] = price[j]; price[j] = tp
      const tq = qty[i]; qty[i] = qty[j]; qty[j] = tq
      const ti = listingIndex[i]; listingIndex[i] = listingIndex[j]; listingIndex[j] = ti
      i++
      j--
    }
  }
  if (lo < j) sortOrderBookSlice(price, qty, listingIndex, lo, j)
  if (i < hi) sortOrderBookSlice(price, qty, listingIndex, i, hi)
}

/**
 * Build CSR-indexed sorted `OrderBookBuffer` from listings in O(L + T + sum(k log k)).
 * Shared zero-copy contract between quotes engine (producer) and planner solver (consumer).
 */
export function buildOrderBook(listings, interner = createTitleInterner(), fetchedAt = Date.now()) {
  const arr = listings || []
  const n = arr.length

  // Pass 1: Intern all valid listings and count per titleId
  const tmpTid = new Uint32Array(n)
  const tmpPrice = new Float64Array(n)
  const tmpQty = new Uint32Array(n)
  const tmpIdx = new Int32Array(n)
  let valid = 0

  for (let i = 0; i < n; i++) {
    const x = arr[i]
    if (!x) continue
    const price = Number(x.price)
    if (!Number.isFinite(price)) continue
    let tid
    if (x.name != null) {
      if (!x.name) continue
      tid = interner.intern(x.name, x.rarity ?? '')
    } else if (x.key) {
      tid = interner.intern(x.key)
    } else {
      continue
    }
    const qRaw = Number(x.qty)
    tmpTid[valid] = tid
    tmpPrice[valid] = price
    tmpQty[valid] = qRaw > 0 ? (qRaw >>> 0) : 1
    tmpIdx[valid] = i
    valid++
  }

  const titleCount = interner.size
  const book = createOrderBookBuffer(Math.max(16, valid), Math.max(16, titleCount))
  book.fetchedAt = fetchedAt
  book.count = valid
  book.titleCount = titleCount

  if (valid === 0) return book

  // Counting sort into CSR buckets by titleId
  const counts = new Uint32Array(titleCount)
  for (let i = 0; i < valid; i++) counts[tmpTid[i]]++

  const offsets = book.titleOffsets
  offsets[0] = 0
  for (let t = 0; t < titleCount; t++) offsets[t + 1] = offsets[t] + counts[t]

  const cursor = new Uint32Array(titleCount)
  for (let t = 0; t < titleCount; t++) cursor[t] = offsets[t]

  const bTid = book.titleId
  const bPrice = book.price
  const bQty = book.qty
  const bIdx = book.listingIndex

  for (let i = 0; i < valid; i++) {
    const tid = tmpTid[i]
    const pos = cursor[tid]++
    bTid[pos] = tid
    bPrice[pos] = tmpPrice[i]
    bQty[pos] = tmpQty[i]
    bIdx[pos] = tmpIdx[i]
  }

  // Pass 2: Sort each title's slice & populate O(1) price/supply vectors
  const loVec = book.loPriceByTitle
  const hiVec = book.hiPriceByTitle
  const midVec = book.midPriceByTitle
  const supVec = book.supplyByTitle

  for (let t = 0; t < titleCount; t++) {
    const start = offsets[t]
    const end = offsets[t + 1]
    if (start >= end) continue
    if (end - start > 1) sortOrderBookSlice(bPrice, bQty, bIdx, start, end - 1)
    loVec[t] = bPrice[start]
    hiVec[t] = bPrice[end - 1]
    midVec[t] = medianSortedF64(bPrice, start, end)
    let supply = 0
    for (let j = start; j < end; j++) supply += bQty[j]
    supVec[t] = supply
  }

  return book
}

/**
 * Legacy-compatible `foldTitles(listings)` returning `{ [key]: { rarity, lo, hi, mid, n } }`.
 * Accelerated with typed scratch median and single-pass grouping.
 */
export function foldTitles(listings) {
  const arr = listings || []
  if (!arr.length) return {}
  const bag = new Map()
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i]
    if (!x) continue
    const k = titleKey(x.name, x.rarity)
    let entry = bag.get(k)
    const price = x.price
    const q = Number(x.qty) > 0 ? Number(x.qty) : 1
    if (!entry) {
      bag.set(k, { rarity: x.rarity, lo: price, hi: price, prices: [price], n: q })
    } else {
      if (price < entry.lo) entry.lo = price
      if (price > entry.hi) entry.hi = price
      entry.prices.push(price)
      entry.n += q
    }
  }
  const titles = {}
  for (const [k, v] of bag) {
    titles[k] = {
      rarity: v.rarity,
      lo: v.lo,
      hi: v.hi,
      mid: median(v.prices),
      n: v.n,
    }
  }
  return titles
}
