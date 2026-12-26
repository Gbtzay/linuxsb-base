import { throttle } from './util.js'

const SINGLE_CLASS_RE = /^\.([a-zA-Z_-][a-zA-Z0-9_-]*)$/
const LIST_ITEM_SELECTOR = 'ul.post-list > li.post-item:not(.post-entry):not(.topic-collections-collection-row)'
const NOTIFY_LINK_SELECTOR = 'a[href*="tab=notifications"], a.nav-mine'

function targetTagOf(selector) {
  let tag = null
  for (const raw of String(selector).split(',')) {
    const part = raw.trim()
    if (!part) return null
    let depth = 0, lastSep = -1
    for (let j = 0; j < part.length; j++) {
      const ch = part.charCodeAt(j)
      if (ch === 40 || ch === 91) depth++
      else if (ch === 41 || ch === 93) depth--
      else if (depth === 0 && (ch === 32 || ch === 9 || ch === 62 || ch === 43 || ch === 126)) lastSep = j
    }
    const m = part.slice(lastSep + 1).match(/^([a-zA-Z][a-zA-Z0-9-]*)(?=$|[.#[:])/)
    if (!m) return null
    const upper = m[1].toUpperCase()
    if (tag === null) tag = upper
    else if (tag !== upper) return null
  }
  return tag
}

function hasClassToken(cn, tok) {
  if (typeof cn !== 'string') return false
  const len = tok.length
  if (cn.length < len) return false
  let pos = cn.indexOf(tok)
  while (pos !== -1) {
    if ((pos === 0 || cn.charCodeAt(pos - 1) <= 32) && (pos + len === cn.length || cn.charCodeAt(pos + len) <= 32)) return true
    pos = cn.indexOf(tok, pos + 1)
  }
  return false
}

const FAST_SKIP_TAGS = new Set(['HEAD', 'SCRIPT', 'STYLE', 'SVG', 'svg', 'NOSCRIPT', 'TEMPLATE'])

function findPostListsFast(root) {
  const out = []
  const start = root?.nodeType === 9 ? (root.body || root.documentElement) : root
  if (!start || start.nodeType !== 1) return out
  const walk = (el) => {
    const tag = el.tagName
    if (FAST_SKIP_TAGS.has(tag)) return
    if (tag === 'DIV' && el.id === 'lsb-shell') return
    if (tag === 'UL' && hasClassToken(el.className, 'post-list')) {
      out.push(el)
      return
    }
    if (tag === 'LI' && hasClassToken(el.className, 'post-item')) return
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
  }
  walk(start)
  return out
}

function findPostEntriesFast(root) {
  const out = []
  const start = root?.nodeType === 9 ? (root.body || root.documentElement) : root
  if (!start || start.nodeType !== 1) return out
  const walk = (el) => {
    const tag = el.tagName
    if (FAST_SKIP_TAGS.has(tag)) return
    if (tag === 'DIV' && el.id === 'lsb-shell') return
    if (tag === 'LI') {
      const cn = el.className
      if (hasClassToken(cn, 'post-entry')) { out.push(el); return }
      if (hasClassToken(cn, 'post-item')) return
    }
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
  }
  walk(start)
  return out
}

function dispatchRules(rules, el) {
  const list = Array.isArray(rules) ? rules : (rules._arr || (rules._arr = [...rules]))
  for (let i = 0; i < list.length; i++) {
    const rule = list[i]
    if (rule.seen.has(el)) continue
    rule.seen.add(el)
    try { rule.fn(el) } catch (e) { console.error(`[LSB dom] ${rule.owner} onEach(${rule.selector})`, e) }
  }
}

export class DomWatcher {
  constructor(bus) {
    this.bus = bus
    this._observer = null
    this._groups = new Map()
    this._classGroups = new Map()
    this._owners = new Map()
    this._scanCount = 0
    this._postEntryGroup = null
    this._listItemGroup = null
    this._notifyLinkGroup = null
    this._notify = throttle(() => this.bus.emit('dom:changed', null, { source: 'core' }), 120)
  }

  get scanCount() { return this._scanCount }

  start(root = document.body) {
    if (this._observer || !root) return
    this._observer = new MutationObserver((records) => this._onMutations(records))
    this._observer.observe(root, { childList: true, subtree: true })
    if (this._groups.size) this._scan(root)
  }

  stop() { this._observer?.disconnect(); this._observer = null }

  _onMutations(records) {
    if (!records.length) return
    const hasGroups = this._groups.size > 0
    const wantPosts = this._postEntryGroup !== null || !this.bus.hasListeners || this.bus.hasListeners('dom:posts-added')
    const wantList = this._listItemGroup !== null || !this.bus.hasListeners || this.bus.hasListeners('dom:list-added')
    if (!hasGroups && !wantPosts && !wantList) {
      if (!this.bus.hasListeners || this.bus.hasListeners('dom:changed')) this._notify()
      return
    }

    let roots = null
    if (records.length === 1 && records[0].addedNodes.length === 1) {
      const n = records[0].addedNodes[0]
      if (n.nodeType === 1) roots = [n]
    } else {
      let added = null
      let first = null
      for (let i = 0; i < records.length; i++) {
        const nodes = records[i].addedNodes
        for (let j = 0; j < nodes.length; j++) {
          const n = nodes[j]
          if (n.nodeType !== 1) continue
          if (first === null) first = n
          else if (added === null) { added = new Set([first, n]) }
          else added.add(n)
        }
      }
      if (added !== null) {
        roots = []
        for (const node of added) {
          let nested = false
          for (let p = node.parentNode; p; p = p.parentNode) {
            if (added.has(p)) { nested = true; break }
          }
          if (!nested) roots.push(node)
        }
      } else if (first !== null) {
        roots = [first]
      }
    }

    if (roots !== null) {
      const useClassMap = this._groups.size > 1 && this._classGroups.size > 1
      const classMap = useClassMap ? this._classGroups : null
      const wantNotify = this._notifyLinkGroup !== null
      const needWalk = wantPosts || wantList || wantNotify || useClassMap
      let posts = null, items = null
      const postEntriesAll = this._postEntryGroup !== null ? [] : null
      const listItemsDirect = this._listItemGroup !== null ? [] : null
      const notifyLinks = wantNotify ? [] : null

      if (needWalk) {
        const dispatchClassString = (cn, el) => {
          const sp = cn.indexOf(' ')
          if (sp === -1 && cn.indexOf('\t') === -1 && cn.indexOf('\n') === -1) {
            const g = classMap.get(cn)
            if (g) dispatchRules(g.rules, el)
            return
          }
          const len = cn.length
          let start = -1
          for (let k = 0; k <= len; k++) {
            const ch = k < len ? cn.charCodeAt(k) : 32
            if (ch <= 32) {
              if (start !== -1) {
                const g = classMap.get(cn.slice(start, k))
                if (g) dispatchRules(g.rules, el)
                start = -1
              }
            } else if (start === -1) {
              start = k
            }
          }
        }

        const walkAdded = (el) => {
          const tag = el.tagName
          if (classMap !== null) {
            const cn = el.className
            if (wantNotify && tag === 'A') {
              if ((typeof cn === 'string' && cn.length > 0 && hasClassToken(cn, 'nav-mine'))
                || (el.getAttribute('href') || '').includes('tab=notifications')) {
                notifyLinks.push(el)
              }
            }
            if (typeof cn === 'string' && cn.length > 0) {
              if ((wantPosts || wantList) && tag === 'LI') {
                if (wantPosts && hasClassToken(cn, 'post-entry')) {
                  if (postEntriesAll !== null) postEntriesAll.push(el)
                  if (!hasClassToken(cn, 'reply-pin-duplicate')) (posts || (posts = [])).push(el)
                } else if (wantList && hasClassToken(cn, 'post-item') && !hasClassToken(cn, 'topic-collections-collection-row')) {
                  (items || (items = [])).push(el)
                  if (listItemsDirect !== null) {
                    const pe = el.parentElement
                    if (pe && pe.tagName === 'UL' && hasClassToken(pe.className, 'post-list')) listItemsDirect.push(el)
                  }
                }
              }
              dispatchClassString(cn, el)
            } else if (typeof cn !== 'string') {
              const cl = el.classList
              if (cl && cl.length) for (let k = 0; k < cl.length; k++) { const g = classMap.get(cl[k]); if (g) dispatchRules(g.rules, el) }
            }
          } else if (tag === 'LI') {
            if (wantPosts || wantList) {
              const cn = el.className
              if (typeof cn === 'string' && cn.length > 0) {
                if (wantPosts && hasClassToken(cn, 'post-entry')) {
                  if (postEntriesAll !== null) postEntriesAll.push(el)
                  if (!hasClassToken(cn, 'reply-pin-duplicate')) (posts || (posts = [])).push(el)
                } else if (wantList && hasClassToken(cn, 'post-item') && !hasClassToken(cn, 'topic-collections-collection-row')) {
                  (items || (items = [])).push(el)
                  if (listItemsDirect !== null) {
                    const pe = el.parentElement
                    if (pe && pe.tagName === 'UL' && hasClassToken(pe.className, 'post-list')) listItemsDirect.push(el)
                  }
                }
              }
            }
          } else if (wantNotify && tag === 'A') {
            const cn = el.className
            if ((typeof cn === 'string' && cn.length > 0 && hasClassToken(cn, 'nav-mine'))
              || (el.getAttribute('href') || '').includes('tab=notifications')) {
              notifyLinks.push(el)
            }
          }
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walkAdded(c)
        }
        for (let i = 0; i < roots.length; i++) walkAdded(roots[i])
      }

      if (hasGroups) this._scanBatch(roots, postEntriesAll, listItemsDirect, useClassMap, notifyLinks)
      if (posts !== null && posts.length) this.bus.emit('dom:posts-added', posts, { raw: true, source: 'core' })
      if (items !== null && items.length) this.bus.emit('dom:list-added', items, { raw: true, source: 'core' })
    }
    if (!this.bus.hasListeners || this.bus.hasListeners('dom:changed')) this._notify()
  }

  _scanBatch(nodes, postEntriesAll = null, listItemsDirect = null, classMapDone = false, notifyLinks = null) {
    if (postEntriesAll !== null && postEntriesAll.length && this._postEntryGroup) {
      for (let i = 0; i < postEntriesAll.length; i++) dispatchRules(this._postEntryGroup.rules, postEntriesAll[i])
    }
    if (listItemsDirect !== null && listItemsDirect.length && this._listItemGroup) {
      for (let i = 0; i < listItemsDirect.length; i++) dispatchRules(this._listItemGroup.rules, listItemsDirect[i])
    }
    if (notifyLinks !== null && notifyLinks.length && this._notifyLinkGroup) {
      for (let i = 0; i < notifyLinks.length; i++) dispatchRules(this._notifyLinkGroup.rules, notifyLinks[i])
    }
    const useClassMap = classMapDone || (this._groups.size > 1 && this._classGroups.size > 1)
    const fastHandled = (g) => {
      if (!g.fastKind) return false
      if (g.fastKind === 'post-entry') return postEntriesAll !== null
      if (g.fastKind === 'list-item') return listItemsDirect !== null
      if (g.fastKind === 'notify-link') return notifyLinks !== null
      return false
    }
    let hasGeneral = false
    for (const g of this._groups.values()) {
      if (fastHandled(g) || (useClassMap && g.singleClass)) continue
      hasGeneral = true; break
    }
    if (!hasGeneral && (classMapDone || !useClassMap)) { this._scanCount += nodes.length; return }
    for (let i = 0; i < nodes.length; i++) {
      const root = nodes[i]
      this._scanCount++
      if (useClassMap && !classMapDone) this._scanClassGroups(root)
      if (hasGeneral) {
        for (const [selector, group] of this._groups) {
          if (fastHandled(group) || (useClassMap && group.singleClass)) continue
          this._applySelector(selector, group, group.rules, root)
        }
      }
    }
  }

  _scanClassGroups(root) {
    const check = (el) => {
      const cn = el.className
      if (typeof cn === 'string' && cn.length > 0) {
        const sp = cn.indexOf(' ')
        if (sp === -1 && cn.indexOf('\t') === -1 && cn.indexOf('\n') === -1) {
          const g = this._classGroups.get(cn)
          if (g) dispatchRules(g.rules, el)
        } else {
          for (let i = 0; i < el.classList.length; i++) { const g = this._classGroups.get(el.classList[i]); if (g) dispatchRules(g.rules, el) }
        }
      }
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) check(c)
    }
    if (root.nodeType === 1) check(root)
  }

  onEach(selector, fn, { owner = 'anonymous' } = {}) {
    const rule = { selector, fn, owner, seen: new WeakSet() }
    let group = this._groups.get(selector)
    if (!group) {
      const tag = targetTagOf(selector), singleClass = SINGLE_CLASS_RE.exec(selector)?.[1] || null
      const fastKind = selector === 'li.post-entry' ? 'post-entry'
        : selector === LIST_ITEM_SELECTOR ? 'list-item'
        : selector === NOTIFY_LINK_SELECTOR ? 'notify-link' : null
      const rules = new Set(); rules._arr = null
      group = { selector, tag, tagLower: tag?.toLowerCase() || null, singleClass, fastKind, rules }
      this._groups.set(selector, group)
      if (singleClass) this._classGroups.set(singleClass, group)
      if (fastKind === 'post-entry') this._postEntryGroup = group
      else if (fastKind === 'list-item') this._listItemGroup = group
      else if (fastKind === 'notify-link') this._notifyLinkGroup = group
    }
    group.rules.add(rule); group.rules._arr = null
    let ob = this._owners.get(owner)
    if (!ob) { ob = new Set(); this._owners.set(owner, ob) }
    ob.add(rule)
    this._applySelector(selector, group, [rule], document)
    return () => this._removeRule(rule)
  }

  _dropFromGroup(rule) {
    const group = this._groups.get(rule.selector)
    if (!group) return
    group.rules.delete(rule); group.rules._arr = null
    if (!group.rules.size) {
      this._groups.delete(rule.selector)
      if (group.singleClass) this._classGroups.delete(group.singleClass)
      if (group === this._postEntryGroup) this._postEntryGroup = null
      else if (group === this._listItemGroup) this._listItemGroup = null
      else if (group === this._notifyLinkGroup) this._notifyLinkGroup = null
    }
  }

  _removeRule(rule) {
    this._dropFromGroup(rule)
    const ob = this._owners.get(rule.owner)
    if (ob) { ob.delete(rule); if (!ob.size) this._owners.delete(rule.owner) }
  }

  offOwner(owner) {
    const ob = this._owners.get(owner)
    if (!ob) return
    for (const rule of ob) this._dropFromGroup(rule)
    this._owners.delete(owner)
  }

  _scan(root) {
    this._scanCount++
    for (const [selector, group] of this._groups) this._applySelector(selector, group, group.rules, root)
  }

  _applySelector(selector, group, rules, root) {
    let nodes = null
    if (group.fastKind === 'list-item' && typeof root.getElementsByClassName === 'function') {
      const out = []
      const isListLi = (el) => {
        if (el.tagName !== 'LI') return false
        const cn = el.className
        return hasClassToken(cn, 'post-item') && !hasClassToken(cn, 'post-entry') && !hasClassToken(cn, 'topic-collections-collection-row')
      }
      if (root.nodeType === 1 && isListLi(root) && root.parentElement?.tagName === 'UL' && hasClassToken(root.parentElement.className, 'post-list')) out.push(root)
      else {
        const uls = findPostListsFast(root)
        for (let i = 0; i < uls.length; i++) {
          for (let el = uls[i].firstElementChild; el; el = el.nextElementSibling) if (isListLi(el)) out.push(el)
        }
      }
      if (out.length) nodes = out
    } else if (group.fastKind === 'post-entry' && typeof root.getElementsByClassName === 'function') {
      const out = findPostEntriesFast(root)
      if (out.length) nodes = out
    } else if (group.fastKind === 'notify-link' && root.nodeType === 1 && !root.firstElementChild) {
      if (root.tagName === 'A' && (hasClassToken(root.className, 'nav-mine') || (root.getAttribute('href') || '').includes('tab=notifications'))) nodes = [root]
    } else {
      const isEl = root.nodeType === 1, selfMatches = isEl && (!group.tag || root.tagName === group.tag) && !!root.matches?.(selector)
      let canQueryDesc = isEl ? !!root.firstElementChild : !!root.querySelectorAll
      if (canQueryDesc && group.tagLower && isEl && root.getElementsByTagName) canQueryDesc = root.getElementsByTagName(group.tagLower).length > 0
      if (canQueryDesc) {
        const found = root.querySelectorAll(selector)
        if (selfMatches) nodes = [root, ...found]
        else if (found.length) nodes = found
      } else if (selfMatches) nodes = [root]
    }
    if (!nodes) return
    const ruleList = Array.isArray(rules) ? rules : [...rules]
    for (const rule of ruleList) {
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i]
        if (rule.seen.has(el)) continue
        rule.seen.add(el)
        try { rule.fn(el) } catch (e) { console.error(`[LSB dom] ${rule.owner} onEach(${rule.selector})`, e) }
      }
    }
  }
}
