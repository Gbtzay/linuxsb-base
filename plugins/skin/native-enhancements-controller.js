// Owns native reply threads, verification widgets and their route lifecycle.
export function createSkinNativeEnhancementsController({ window, document, topicUrl, startOnline, findMarkerNodes }) {
  let nativeThreadObserver = null
  let nativeThreadList = null
  let nativeThreadInputs = null
  let nativeThreadBranches = new Map()
  let nativeThreadDirty = false
  let nativeThreadLocation = ''
  let nativeThreadBaseUri = ''
  let nativeThreadApplyTimer = 0
  let nativeThreadEpoch = 0
  let nativeThreadLifecycleBound = false
  const nativeReplyParentByForm = new WeakMap()
  const nativeThreadInferredParents = new WeakMap()
  let nativeCaptchaObserver = null
  let nativeCaptchaApplyTimer = 0
  let nativeCaptchaEpoch = 0
  const nativeCaptchaSolvers = new WeakMap()
  const NATIVE_THREAD_VISIBLE_LIMIT = 5
  const nativeThreadFloor = (v) => (/^[1-9]\d*$/.test(String(v || '')) ? String(v) : '')
  const nativeThreadReplyId = (row) => String(row?.id || '').match(/^post-([1-9]\d*)$/)?.[1] || ''
  const setClass = (row, name, on) => { if (row.classList.contains(name) !== on) row.classList.toggle(name, on) }
  function scanRowParts(row) {
    let content = null, meta = null
    const refs = [], links = [], contentLinks = []
    const walkContent = (el) => {
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
        const tag = c.tagName
        if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'BR' || tag === 'HR') continue
        if (tag === 'A') { links.push(c); contentLinks.push(c) }
        if (c.firstElementChild) walkContent(c)
      }
    }
    const walk = (el) => {
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
        const tag = c.tagName
        if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'BR' || tag === 'HR') continue
        const cn = c.className
        if (typeof cn === 'string' && cn.length > 0) {
          if (!content && cn.includes('post-content') && c.classList.contains('post-content')) {
            content = c
            if (c.firstElementChild) walkContent(c)
            continue
          }
          if (!meta && cn.includes('post-meta') && c.classList.contains('post-meta')) meta = c
          if (cn.includes('quote-threads-reference') && c.classList.contains('quote-threads-reference')) refs.push(c)
        }
        if (tag === 'A') links.push(c)
        if (c.firstElementChild) walk(c)
      }
    }
    walk(row)
    return { content, meta, refs, links, contentLinks, contentText: undefined }
  }
  function nativeThreadParentFromContent(row, replyRows, inferred = null, contentEl = undefined, contentLinks = undefined, parts = null) {
    const content = contentEl === undefined ? row.getElementsByClassName('post-content')[0] || null : contentEl
    if (!content) return null
    const currentTopic = topicUrl(window.location.href)
    if (!currentTopic) return null
    const baseHref = document.baseURI || window.location.href
    const baseHasParam = baseHref.indexOf('floor=') !== -1 || baseHref.indexOf('replyid=') !== -1 || baseHref.indexOf('reply_id=') !== -1
    const links = contentLinks || content.getElementsByTagName('a')
    for (let i = 0; i < links.length; i++) {
      const link = links[i]
      const rawHref = link.getAttribute('href')
      if (rawHref === null) continue
      const isHashOrEmpty = rawHref.length === 0 || rawHref.charCodeAt(0) === 35
      if ((!isHashOrEmpty || !baseHasParam)
        && rawHref.indexOf('floor=') === -1 && rawHref.indexOf('replyid=') === -1 && rawHref.indexOf('reply_id=') === -1) continue
      try {
        const url = new window.URL(link.href, window.location.href)
        if (url.origin !== currentTopic.origin || url.pathname !== currentTopic.pathname) continue
        const floor = nativeThreadFloor(url.searchParams.get('floor'))
        if (floor) return { floor, link }
        const replyId = nativeThreadFloor(url.searchParams.get('replyid') || url.searchParams.get('reply_id'))
        const parentFloor = replyId ? nativeThreadFloor(replyRows.get(replyId)?.dataset.floor) : ''
        if (parentFloor) return { floor: parentFloor, link }
        if (replyId && inferred?.link === link && inferred.href === link.href && inferred.rawHref === rawHref) return { floor: inferred.floor, link }
      } catch { /* ignore malformed quote link */ }
    }
    const text = content.textContent || ''
    if (parts) parts.contentText = text
    if (text.includes('@') && text.includes('#')) {
      const floor = nativeThreadFloor(text.match(/@[^\s#]+\s+#([1-9]\d*)\b/u)?.[1])
      if (floor) return { floor, link: null }
    }
    return null
  }
  function nativeThreadParentFromForm(form) {
    if (!(form instanceof window.HTMLFormElement)) return ''
    const explicit = nativeThreadFloor(form.dataset.quoteThreadsParentFloor
      || form.querySelector('[name="quote_threads_parent_floor"], [name="parent_floor"], [data-quote-threads-parent-floor]')?.value)
    if (explicit) return explicit
    const body = form.querySelector('textarea[name="body"], textarea[name="content"], [contenteditable="true"]')
    const text = 'value' in (body || {}) ? body.value : body?.textContent
    return nativeThreadFloor(String(text || '').match(/@[^ #]+ +#([1-9]\d*)/u)?.[1])
  }
  function addNativeThreadReference(row, parentFloor, metaEl = undefined, existingRefsList = undefined) {
    const floor = nativeThreadFloor(parentFloor)
    const meta = metaEl === undefined ? row.getElementsByClassName('post-meta')[0] || null : metaEl
    const existingRefs = existingRefsList !== undefined ? existingRefsList : row.getElementsByClassName('quote-threads-reference')
    let reference = null
    if (floor && meta) {
      for (let c = meta.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('quote-threads-reference')) { reference = c; break }
    }
    if (existingRefs.length > (reference ? 1 : 0)) { for (const node of [...existingRefs]) if (node !== reference) node.remove() }
    if (!floor || !(meta instanceof window.Element)) return null
    if (!reference) { reference = document.createElement('span'); reference.className = 'quote-threads-reference'; meta.prepend(reference) }
    const label = `回复 #${floor}`
    if (reference.textContent !== label) reference.textContent = label
    if (reference.dataset.quoteThreadsParentFloor !== floor) reference.dataset.quoteThreadsParentFloor = floor
    return reference
  }
  function normalizeNativeThreadLinks(rows, byFloor, rowPartsMap = null) {
    const currentTopic = topicUrl(window.location.href)
    if (!currentTopic) return
    const locHref = window.location.href
    const baseHref = document.baseURI || locHref
    const baseHasFloor = locHref.indexOf('floor=') !== -1 || baseHref.indexOf('floor=') !== -1
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]
      const ownReplyId = nativeThreadReplyId(row)
      const links = rowPartsMap ? rowPartsMap.get(row).links : row.getElementsByTagName('a')
      for (let i = 0; i < links.length; i++) {
        const link = links[i]
        if (!(link instanceof window.HTMLAnchorElement)) continue
        const rawHref = link.getAttribute('href')
        if (rawHref === null) continue
        const isFloorLink = link.classList.contains('post-floor')
        const isHashOrEmpty = rawHref.length === 0 || rawHref.charCodeAt(0) === 35
        if (!isFloorLink && (!isHashOrEmpty || !baseHasFloor) && rawHref.indexOf('floor=') === -1) continue
        let url
        try { url = new window.URL(rawHref || link.href, window.location.href) } catch { continue }
        if (url.origin !== currentTopic.origin || url.pathname !== currentTopic.pathname) continue
        const floor = nativeThreadFloor(url.searchParams.get('floor'))
        const replyId = (isFloorLink ? ownReplyId : '') || (floor ? nativeThreadReplyId(byFloor.get(floor)) : '')
        if (!replyId) continue
        url.searchParams.delete('floor'); url.searchParams.delete('p'); url.searchParams.delete('reply_id')
        url.searchParams.set('replyid', replyId)
        if (rawHref !== url.href) link.setAttribute('href', url.href)
      }
    }
  }
  function handleNativeReplySubmit(event) {
    const form = event.target instanceof window.HTMLFormElement ? event.target : event.target?.closest?.('form.ajax-reply-form')
    if (!(form instanceof window.HTMLFormElement)) return
    const parentFloor = nativeThreadParentFromForm(form)
    if (parentFloor) nativeReplyParentByForm.set(form, parentFloor)
    else nativeReplyParentByForm.delete(form)
  }
  function handleNativeReplySaved(event) {
    const detail = event.detail && typeof event.detail === 'object' ? event.detail : {}
    const form = detail.form instanceof window.HTMLFormElement ? detail.form : null
    if (form && !form.isConnected) return
    const cand = detail.reply || detail.post || detail.element || event.target
    const reply = cand instanceof window.Element ? (cand.matches('li.post-item.post-entry') ? cand : cand.closest('li.post-item.post-entry')) : null
    if (!reply?.isConnected) return
    const list = reply.closest('ul.post-list.topic-post-list')
    if (!list || list !== nativeThreadList) return
    const parentFloor = nativeThreadFloor(nativeReplyParentByForm.get(form)) || nativeThreadFloor(reply.dataset.quoteThreadsParentFloor)
      || nativeThreadParentFromContent(reply, new Map())?.floor
    if (form) nativeReplyParentByForm.delete(form)
    if (parentFloor) { nativeThreadInferredParents.delete(reply); reply.dataset.quoteThreadsParentFloor = parentFloor }
    const panel = form?.closest('#reply')
    const savedEditor = form?.isConnected && form.matches('form.ajax-reply-form') && panel instanceof window.HTMLElement && panel === document.getElementById('reply')
    const body = savedEditor ? form.querySelector('textarea[name="body"]') : null
    const emptyEditor = body instanceof window.HTMLTextAreaElement && body.value === ''
    if (emptyEditor && panel?.parentElement?.classList.contains('quick-reply-slot')) panel.querySelector('[data-quick-reply-collapse]')?.click()
    if (savedEditor) reply.classList.add('quick-reply-new-reply')
    refreshNativeThreadTree(list, savedEditor ? reply : null)
    if (emptyEditor) reply.scrollIntoView?.({ block: 'center' })
  }
  function bindNativeThreadLifecycle() {
    if (nativeThreadLifecycleBound) return
    nativeThreadLifecycleBound = true
    document.addEventListener('submit', handleNativeReplySubmit, true)
    document.addEventListener('bbs1:reply-saved', handleNativeReplySaved)
  }
  function unbindNativeThreadLifecycle() {
    if (!nativeThreadLifecycleBound) return
    nativeThreadLifecycleBound = false
    document.removeEventListener('submit', handleNativeReplySubmit, true)
    document.removeEventListener('bbs1:reply-saved', handleNativeReplySaved)
  }
  function renderNativeThreadCollapse({ rootRow, rows, button }) {
    const expanded = rootRow.dataset.quoteThreadsExpanded === '1'
    const end = expanded ? rows.length - 1 : NATIVE_THREAD_VISIBLE_LIMIT - 1
    rows.forEach((row, index) => {
      setClass(row, 'quote-threads-is-collapsed', !expanded && index >= NATIVE_THREAD_VISIBLE_LIMIT)
      setClass(row, 'quote-threads-thread-end', index === end)
    })
    const expandedValue = expanded ? '1' : '0'
    const ariaExpanded = expanded ? 'true' : 'false'
    const label = expanded ? '收起讨论串' : `展开剩余 ${rows.length - NATIVE_THREAD_VISIBLE_LIMIT} 条回复`
    if (button.dataset.expanded !== expandedValue) button.dataset.expanded = expandedValue
    if (button.getAttribute('aria-expanded') !== ariaExpanded) button.setAttribute('aria-expanded', ariaExpanded)
    if (button.textContent !== label) button.textContent = label
  }
  function rebuildNativeThreadTree(list, revealReply) {
    if (!(list instanceof window.Element)) return
    const toggleRows = []
    const rows = []
    for (let c = list.firstElementChild; c; c = c.nextElementSibling) {
      const cl = c.classList
      if (c.tagName === 'LI' && cl.contains('post-item') && cl.contains('post-entry')) rows.push(c)
      else if (cl.contains('quote-threads-toggle-row')) toggleRows.push(c)
    }
    const controls = new Map()
    for (let i = 0; i < toggleRows.length; i++) {
      const toggleRow = toggleRows[i]
      const button = toggleRow.querySelector('button[data-quote-threads-toggle]')
      if (button) controls.set(button.dataset.quoteThreadsToggle, { toggleRow, button })
    }
    if (list.dataset.quoteThreadsCollapseReady !== '1') list.dataset.quoteThreadsCollapseReady = '1'
    const byFloor = new Map()
    const replyRows = new Map()
    const parents = new Map()
    const roots = new Map()
    const branches = new Map()
    const branchRoots = []
    for (const row of rows) {
      if (row.dataset.quoteThreadsProcessed !== '1') row.dataset.quoteThreadsProcessed = '1'
      const floor = nativeThreadFloor(row.dataset.floor)
      if (floor) byFloor.set(floor, row)
      const replyId = nativeThreadReplyId(row)
      if (replyId) replyRows.set(replyId, row)
    }
    const rowParts = new Map()
    for (const row of rows) {
      const parts = scanRowParts(row)
      rowParts.set(row, parts)
      const floor = nativeThreadFloor(row.dataset.floor)
      let parentFloor = nativeThreadFloor(row.dataset.quoteThreadsParentFloor)
      const inferred = nativeThreadInferredParents.get(row)
      if (!parentFloor || parentFloor === inferred?.floor) {
        const parent = nativeThreadParentFromContent(row, replyRows, parentFloor ? inferred : null, parts.content, parts.contentLinks, parts)
        parentFloor = parent?.floor || ''
        if (parent) {
          if (row.dataset.quoteThreadsParentFloor !== parentFloor) row.dataset.quoteThreadsParentFloor = parentFloor
          nativeThreadInferredParents.set(row, parent)
        } else {
          if (inferred) delete row.dataset.quoteThreadsParentFloor
          nativeThreadInferredParents.delete(row)
        }
      } else nativeThreadInferredParents.delete(row)
      if (!floor || parentFloor === floor) parentFloor = ''
      parts.activeRef = addNativeThreadReference(row, parentFloor, parts.meta, parts.refs)
      if (parentFloor && byFloor.has(parentFloor)) parents.set(floor, parentFloor)
      setClass(row, 'quote-threads-cross-page', !!parentFloor && !byFloor.has(parentFloor))
    }
    normalizeNativeThreadLinks(rows, byFloor, rowParts)
    for (const row of rows) {
      const inferred = nativeThreadInferredParents.get(row)
      if (inferred?.link) { inferred.href = inferred.link.href; inferred.rawHref = inferred.link.getAttribute('href') }
    }
    const rootFloor = (floor) => {
      if (roots.has(floor)) return roots.get(floor)
      const trail = []
      const seen = new Set()
      let cur = floor
      let root = floor
      while (true) {
        if (roots.has(cur)) { root = roots.get(cur); break }
        if (seen.has(cur)) break
        seen.add(cur); trail.push(cur)
        const pf = parents.get(cur)
        if (!pf) { root = cur; break }
        cur = pf
      }
      for (const v of trail) roots.set(v, root)
      return root
    }
    rows.forEach((row, index) => {
      const floor = nativeThreadFloor(row.dataset.floor)
      const root = floor ? rootFloor(floor) : `@${index}`
      if (!branches.has(root)) { branches.set(root, []); branchRoots.push(root) }
      branches.get(root).push(row)
    })
    const orderedNodes = []
    const renderedBranches = new Map()
    const target = window.location.search ? new window.URL(window.location.href).searchParams : null
    for (const root of branchRoots) {
      const rootRow = byFloor.get(root)
      const storedBranch = branches.get(root)
      const branch = rootRow && storedBranch.length > 1 ? [rootRow, ...storedBranch.filter((r) => r !== rootRow)] : storedBranch
      const threaded = !!rootRow && branch.length > 1
      const crossPage = branch.length === 1 && branch[0].classList.contains('quote-threads-cross-page')
      const collapsible = threaded && branch.length > NATIVE_THREAD_VISIBLE_LIMIT
      branch.forEach((row, index) => {
        setClass(row, 'quote-threads-thread-item', threaded || crossPage)
        setClass(row, 'quote-threads-child', (threaded && row !== rootRow) || crossPage)
        if (!collapsible) {
          setClass(row, 'quote-threads-thread-end', (threaded || crossPage) && index === branch.length - 1)
          setClass(row, 'quote-threads-is-collapsed', false)
        }
        orderedNodes.push(row)
      })
      if (collapsible) {
        const containsTarget = target ? branch.some((row) =>
          row.classList.contains('post-highlight')
          || (target.get('replyid') && row.id === `post-${target.get('replyid')}`)
          || (target.get('floor') && row.dataset.floor === target.get('floor')))
          : branch.some((row) => row.classList.contains('post-highlight'))
        if (branch.includes(revealReply) || (containsTarget && rootRow.dataset.quoteThreadsTargetRevealed !== '1')) {
          if (rootRow.dataset.quoteThreadsExpanded !== '1') rootRow.dataset.quoteThreadsExpanded = '1'
        }
        if (containsTarget && rootRow.dataset.quoteThreadsTargetRevealed !== '1') rootRow.dataset.quoteThreadsTargetRevealed = '1'
        let control = controls.get(root)
        if (!control) {
          const toggleRow = document.createElement('li')
          toggleRow.className = 'quote-threads-toggle-row'
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'quote-threads-toggle'
          button.dataset.quoteThreadsToggle = root
          toggleRow.append(button)
          control = { toggleRow, button }
        }
        const state = { rootRow, rows: branch, ...control }
        renderNativeThreadCollapse(state)
        renderedBranches.set(root, state)
        orderedNodes.push(control.toggleRow)
      }
    }
    const retainedNodes = new Set(orderedNodes)
    for (const toggleRow of toggleRows) if (!retainedNodes.has(toggleRow)) toggleRow.remove()
    let cursor = list.firstElementChild
    for (const node of orderedNodes) {
      while (cursor && !retainedNodes.has(cursor)) cursor = cursor.nextElementSibling
      if (cursor === node) cursor = cursor.nextElementSibling
      else list.insertBefore(node, cursor)
    }
    nativeThreadBranches = renderedBranches
    return rowParts
  }
  function captureNativeThreadInputs(list, preScannedParts = null) {
    const rows = []
    const toggleRows = []
    for (let c = list.firstElementChild; c; c = c.nextElementSibling) {
      if (c.tagName === 'LI' && c.classList.contains('post-item') && c.classList.contains('post-entry')) rows.push(c)
      else if (c.classList.contains('quote-threads-toggle-row')) toggleRows.push(c)
    }
    const inputs = [list, window.location.href, document.baseURI, rows.length, toggleRows.length]
    const expansionIndexes = new Map()
    for (const tr of toggleRows) inputs.push(tr, tr.querySelector('[data-quote-threads-toggle]'))
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]
      const parts = preScannedParts?.get(row) || scanRowParts(row)
      const content = parts.content
      const meta = parts.meta
      const ref = preScannedParts ? (parts.activeRef || null) : (parts.refs[0] || null)
      inputs.push(row, row.id, row.dataset.floor, row.dataset.quoteThreadsParentFloor)
      expansionIndexes.set(row, inputs.length)
      inputs.push(row.dataset.quoteThreadsExpanded, row.dataset.quoteThreadsTargetRevealed, row.classList.contains('post-highlight'), content, parts.contentText !== undefined ? parts.contentText : content?.textContent, meta, ref)
      const countIdx = inputs.length
      inputs.push(0)
      let linkCount = 0
      const links = parts.links
      const contentSet = parts.contentLinks.length ? new Set(parts.contentLinks) : null
      for (let i = 0; i < links.length; i++) {
        const link = links[i]
        const rawHref = link.getAttribute('href')
        if (rawHref === null) continue
        linkCount++
        inputs.push(link, rawHref, link.classList.contains('post-floor'), contentSet ? contentSet.has(link) : false)
      }
      inputs[countIdx] = linkCount
    }
    return { values: inputs, expansionIndexes }
  }
  const observeNativeThreadInputs = (list) => nativeThreadObserver?.observe(list, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ['id', 'class', 'href', 'data-floor', 'data-quote-threads-parent-floor', 'data-quote-threads-expanded', 'data-quote-threads-target-revealed'],
  })
  function refreshNativeThreadTree(list, revealReply = null) {
    if (!(list instanceof window.Element)) return
    const observed = nativeThreadList === list && nativeThreadObserver
    if (observed && nativeThreadObserver.takeRecords().length) nativeThreadDirty = true
    if (!revealReply && observed && nativeThreadInputs && !nativeThreadDirty
      && nativeThreadLocation === window.location.href && nativeThreadBaseUri === document.baseURI) return
    if (!revealReply && nativeThreadList === list && nativeThreadInputs) {
      const inputs = captureNativeThreadInputs(list)
      if (nativeThreadInputs.values.length === inputs.values.length && nativeThreadInputs.values.every((v, i) => v === inputs.values[i])) {
        nativeThreadDirty = false
        return
      }
    }
    if (observed) nativeThreadObserver.disconnect()
    try {
      const parts = rebuildNativeThreadTree(list, revealReply)
      if (nativeThreadList === list) {
        nativeThreadInputs = captureNativeThreadInputs(list, parts)
        nativeThreadLocation = window.location.href
        nativeThreadBaseUri = document.baseURI
        nativeThreadDirty = false
      }
    } finally { if (observed) observeNativeThreadInputs(list) }
  }
  function handleNativeThreadClick(event) {
    const list = event.currentTarget
    if (list !== nativeThreadList) return
    const button = event.target?.closest?.('[data-quote-threads-toggle]')
    if (!(button instanceof window.HTMLButtonElement)) return
    refreshNativeThreadTree(list)
    const branch = nativeThreadBranches.get(nativeThreadFloor(button.dataset.quoteThreadsToggle))
    if (!branch || branch.button !== button) return
    nativeThreadObserver?.disconnect()
    try {
      branch.rootRow.dataset.quoteThreadsExpanded = button.dataset.expanded === '1' ? '0' : '1'
      renderNativeThreadCollapse(branch)
      const idx = nativeThreadInputs?.expansionIndexes.get(branch.rootRow)
      if (idx !== undefined) nativeThreadInputs.values[idx] = branch.rootRow.dataset.quoteThreadsExpanded
    } finally { if (nativeThreadObserver) observeNativeThreadInputs(list) }
  }
  function clearNativeThreadObserver() {
    nativeThreadEpoch += 1
    nativeThreadObserver?.disconnect?.()
    nativeThreadObserver = null
    nativeThreadList?.removeEventListener('click', handleNativeThreadClick)
    if (nativeThreadList) delete nativeThreadList.dataset.lsbNativeThreadBound
    nativeThreadList = null
    nativeThreadInputs = null
    nativeThreadBranches = new Map()
    nativeThreadDirty = false
    nativeThreadLocation = ''
    nativeThreadBaseUri = ''
    if (nativeThreadApplyTimer) { window.clearTimeout(nativeThreadApplyTimer); nativeThreadApplyTimer = 0 }
  }
  function observeNativeThreadTree(list) {
    if (!(list instanceof window.Element)) { clearNativeThreadObserver(); return }
    bindNativeThreadLifecycle()
    if (nativeThreadList === list) { refreshNativeThreadTree(list); return }
    clearNativeThreadObserver()
    nativeThreadList = list
    list.dataset.lsbNativeThreadBound = '1'
    list.addEventListener('click', handleNativeThreadClick)
    refreshNativeThreadTree(list)
    if (typeof window.MutationObserver !== 'function') return
    nativeThreadObserver = new window.MutationObserver((records) => {
      if (!records.length) return
      nativeThreadDirty = true
      if (nativeThreadApplyTimer) return
      const epoch = nativeThreadEpoch
      nativeThreadApplyTimer = window.setTimeout(() => {
        nativeThreadApplyTimer = 0
        if (nativeThreadEpoch === epoch && nativeThreadList === list && list.isConnected) refreshNativeThreadTree(list)
      }, 0)
    })
    observeNativeThreadInputs(list)
  }
  function collectWidgets(root, attr) {
    if (root === document && typeof findMarkerNodes === 'function') return [...findMarkerNodes(attr)]
    const sel = `[${attr}]`
    const out = []
    if (root?.matches?.(sel)) out.push(root)
    root?.querySelectorAll?.(sel)?.forEach((w) => out.push(w))
    return out
  }
  function setCapStatus(root, message, error = false) {
    const status = root?.querySelector?.('[data-cap-verification-status]')
    if (!(status instanceof window.HTMLElement)) return
    status.textContent = message
    if (error) status.setAttribute('data-cap-error', '1')
    else status.removeAttribute('data-cap-error')
  }
  function loadCapWidget(root) {
    const scriptUrl = root?.getAttribute?.('data-cap-widget-script') || ''
    const wasmUrl = root?.getAttribute?.('data-cap-wasm-url') || ''
    if (wasmUrl) window.CAP_CUSTOM_WASM_URL = wasmUrl
    if (window.__capVerificationWidgetPromise) return Promise.resolve(window.__capVerificationWidgetPromise)
    if (window.customElements?.get?.('cap-widget') || !scriptUrl) return Promise.resolve()
    try {
      const promise = import(scriptUrl)
      window.__capVerificationWidgetPromise = promise
      promise.catch((err) => { window.__capVerificationWidgetError = err })
      return promise
    } catch (err) { return Promise.reject(err) }
  }
  function prepareNativeCapVerification(root = document) {
    for (const widget of collectWidgets(root, 'data-cap-verification')) {
      if (widget.dataset.capVerificationBound !== '1') {
        widget.dataset.capVerificationBound = '1'
        const cap = widget.querySelector('cap-widget')
        cap?.addEventListener?.('solve', () => setCapStatus(widget, '人机验证已完成，可以提交。'))
        cap?.addEventListener?.('error', () => {
          setCapStatus(widget, '人机验证失败，请重新验证。', true)
          const form = widget.closest('form')
          if (form && widget.closest('[data-human-verification]')) window.bbsHumanVerification?.reset?.(form)
        })
      }
      loadCapWidget(widget).then(() => {
        if (!widget.isConnected) return
        const token = widget.closest('form')?.querySelector('input[name="cap_token"]')
        if (!token || !String(token.value || '').trim()) setCapStatus(widget, '人机验证已加载，请完成验证。')
      }).catch(() => setCapStatus(widget, '人机验证加载失败，请刷新页面后重试。', true))
    }
  }
  async function solveNativeCaptcha(widget) {
    if (!(widget instanceof window.Element) || !widget.isConnected) return false
    const epoch = nativeCaptchaEpoch
    const powInput = widget.querySelector('input[name="native_captcha_pow"]')
    if (!powInput || powInput.value) return true
    const status = widget.querySelector('[data-native-captcha-status]')
    if (widget.dataset.powRequired === '0') { if (status) status.textContent = '微信浏览器已免除浏览器校验'; return true }
    const generation = widget.dataset.powGeneration || ''
    const prefix = widget.dataset.powPrefix || ''
    const zeroes = Math.max(2, Math.min(5, Number(widget.dataset.powZeroes || 3)))
    const cryptoApi = window.crypto
    const TextEncoderCtor = window.TextEncoder || globalThis.TextEncoder
    if (!cryptoApi?.subtle || typeof TextEncoderCtor !== 'function') {
      if (status) status.textContent = '当前浏览器不支持浏览器校验，请换用新版浏览器'
      return false
    }
    const target = '0'.repeat(zeroes)
    const encoder = new TextEncoderCtor()
    if (status) status.textContent = '校验准备中…'
    for (let i = 0; i < 2000000; i += 1) {
      const nonce = i.toString(16)
      const buf = await cryptoApi.subtle.digest('SHA-256', encoder.encode(`${prefix}:${nonce}`))
      if (epoch !== nativeCaptchaEpoch || !widget.isConnected) return false
      const digest = [...new Uint8Array(buf)].map((v) => v.toString(16).padStart(2, '0')).join('')
      if (digest.slice(0, zeroes) === target) {
        if ((widget.dataset.powGeneration || '') !== generation) return false
        powInput.value = nonce
        if (status) status.textContent = '校验已就绪'
        return true
      }
      if (i > 0 && i % 250 === 0) await new Promise((r) => window.setTimeout(r, 0))
    }
    if (status) status.textContent = '浏览器校验准备超时，请刷新页面后重试'
    return false
  }
  function prepareNativeCaptcha(root = document) {
    for (const widget of collectWidgets(root, 'data-native-captcha')) {
      if (nativeCaptchaSolvers.has(widget)) continue
      const task = solveNativeCaptcha(widget)
      nativeCaptchaSolvers.set(widget, task)
      const done = () => { if (nativeCaptchaSolvers.get(widget) === task) nativeCaptchaSolvers.delete(widget) }
      task.then(done, done)
    }
  }
  function clearNativeCaptchaObserver() {
    nativeCaptchaEpoch += 1
    nativeCaptchaObserver?.disconnect?.()
    nativeCaptchaObserver = null
    if (nativeCaptchaApplyTimer) { window.clearTimeout(nativeCaptchaApplyTimer); nativeCaptchaApplyTimer = 0 }
  }
  function bindNativeCaptchaObserver() {
    if (nativeCaptchaObserver || typeof window.MutationObserver !== 'function' || !document.body) return
    nativeCaptchaObserver = new window.MutationObserver((records) => {
      const roots = []
      for (const rec of records) {
        for (const node of rec.addedNodes) {
          if (node instanceof window.Element && (node.matches('[data-native-captcha], [data-cap-verification]') || node.querySelector('[data-native-captcha], [data-cap-verification]'))) roots.push(node)
        }
      }
      if (!roots.length || nativeCaptchaApplyTimer) return
      nativeCaptchaApplyTimer = window.setTimeout(() => {
        nativeCaptchaApplyTimer = 0
        for (const r of roots) { prepareNativeCaptcha(r); prepareNativeCapVerification(r) }
      }, 0)
    })
    nativeCaptchaObserver.observe(document.body, { childList: true, subtree: true })
  }
  function findTopicPostListFast() {
    if (!document.body) return null
    let found = null
    const walk = (el) => {
      if (found) return
      const tag = el.tagName
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
      if (tag === 'UL') {
        const cl = el.classList
        if (cl.contains('topic-post-list') && cl.contains('post-list')) { found = el; return }
        if (cl.contains('post-list')) return
      }
      if (tag === 'LI' && el.classList.contains('post-item')) return
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
    }
    walk(document.body)
    return found
  }
  return {
    refresh() {
      const list = findTopicPostListFast()
      observeNativeThreadTree(list)
      prepareNativeCaptcha(document)
      prepareNativeCapVerification(document)
      bindNativeCaptchaObserver()
      startOnline()
    },
    clear() { clearNativeThreadObserver(); unbindNativeThreadLifecycle(); clearNativeCaptchaObserver() },
  }
}
