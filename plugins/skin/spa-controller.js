// Owns SPA requests, browser events, cancellation, progress and route settlement.
export function createSkinSpaController({ window, document, getConfig, request, routeDocument, viewCacheController, historyController, hooks, perf, pendingClass }) {
  const history = window.history
  const { topicUrl: topicSpaUrl, accepts: isSpaUrl, cacheKey: viewCacheKey, matchesTopic: topicResponseMatches, canCommit, commit: commitRoute, applyView } = routeDocument
  const { take: takeView, seed: seedHomeView, schedule: scheduleHomeStashRefresh, onVisible: onHomeStashVisible } = viewCacheController
  const { rememberScroll: rememberHistoryScroll, apply: applyHistory } = historyController
  const h = hooks
  const { span: perfSpan, spanAsync: perfSpanAsync, emit: perfEmit } = perf
  let spaRouteChromeSerial = 0
  let spaSerial = 0
  let spaFilledSerial = 0
  let spaAbortController = null
  let spaPendingNavigation = null
  let spaProgressTimer = 0
  let spaIgnorePop = false
  let spaBound = false
  let spaViewKey = ''
  const clearSpaRouteChromeHold = () => { spaRouteChromeSerial = 0; document.documentElement.classList.remove(pendingClass) }
  const setRoutePhase = (serial, phase) => {
    if (serial !== spaSerial) return
    if (phase) document.documentElement.dataset.lsbRoutePhase = phase
    else delete document.documentElement.dataset.lsbRoutePhase
  }
  const settleSpaRoute = (serial) => {
    if (serial !== spaSerial) return
    delete document.documentElement.dataset.lsbRoutePhase
    if (spaRouteChromeSerial === serial) clearSpaRouteChromeHold()
  }
  const hasUnsavedEditor = () => [...document.querySelectorAll('textarea, [contenteditable="true"]')].some((el) =>
    !el.closest('#lsb-shell, .lsb-panel') && String(('value' in el ? el.value : el.textContent) || '').trim().length > 0)
  function ensureShellChild(id, tag, setup) {
    const shell = document.getElementById('lsb-shell')
    if (!shell) return null
    let el = document.getElementById(id)
    if (el) return el
    el = document.createElement(tag)
    el.id = id
    setup(el)
    shell.append(el)
    return el
  }
  function focusAndAnnounceRoute(source) {
    if (source === 'history') return
    const outlet = h.findRouteOutlet()
    if (!outlet) return
    if (outlet.getAttribute('tabindex') !== '-1') outlet.setAttribute('tabindex', '-1')
    try { outlet.focus({ preventScroll: true }) } catch { outlet.focus?.() }
    const announcer = ensureShellChild('lsb-route-announcer', 'span', (el) => { el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite') })
    if (announcer) announcer.textContent = `已打开：${document.title}`
  }
  function setProgress(phase, val) {
    const el = document.getElementById('lsb-shell-progress')
    if (!el) return
    el.dataset.phase = phase
    el.style.setProperty('--lsb-shell-progress', val)
  }
  function startProgress(serial) {
    const el = ensureShellChild('lsb-shell-progress', 'div', (node) => { node.setAttribute('aria-hidden', 'true'); node.innerHTML = '<span data-lsb-shell-progress-bar></span>' })
    if (!el) return
    setProgress('idle', '.08')
    window.clearTimeout(spaProgressTimer)
    spaProgressTimer = window.setTimeout(() => { if (serial === spaSerial) setProgress('loading', '.72') }, 90)
  }
  function stopProgress(serial, done = false) {
    window.clearTimeout(spaProgressTimer)
    spaProgressTimer = 0
    if (serial !== spaSerial) return
    if (!done) { setProgress('idle', '0'); return }
    setProgress('done', '1')
    spaProgressTimer = window.setTimeout(() => setProgress('idle', '0'), 220)
  }
  function notifyRoute() {
    spaIgnorePop = true
    try {
      const view = document.defaultView
      const Ev = view.PopStateEvent || view.Event
      view.dispatchEvent(new Ev('popstate'))
    } catch {
      try { window.dispatchEvent(new window.Event('popstate')) } catch { /* noop */ }
    } finally { spaIgnorePop = false }
  }
  function fallbackRoute(mode, targetUrl) {
    if (document.documentElement?.classList?.contains('lsb-canvas-mode') && topicSpaUrl(targetUrl)) {
      document.documentElement.classList.add('lsb-canvas-navigating')
      document.documentElement.setAttribute('data-lsb-navigation', 'leaving')
    }
    if (mode === 'none') window.location.reload()
    else if (mode === 'replace') window.location.replace(targetUrl)
    else window.location.assign(targetUrl)
  }
  function afterPaint(fn) {
    const raf = window.requestAnimationFrame
    if (typeof raf !== 'function' || document.visibilityState !== 'visible') { window.queueMicrotask(fn); return }
    raf.call(window, () => raf.call(window, fn))
  }
  function navigateSpa(href, options = {}) {
    const settings = { historyMode: 'push', force: false, source: 'user', ...options }
    let target
    try { target = new URL(href, window.location.href) } catch { return Promise.resolve(false) }
    if (!isSpaUrl(target.href)) return Promise.resolve(false)
    const p = spaPendingNavigation
    if (!settings.force && settings.historyMode !== 'none' && settings.source !== 'history'
      && p && !p.settings.force && p.href === target.href && p.settings.historyMode === settings.historyMode && p.settings.source === settings.source) return p.promise
    if (!settings.force && hasUnsavedEditor() && !window.confirm('当前编辑内容尚未保存，确定离开吗？')) return Promise.resolve(false)
    const op = { href: target.href, settings, promise: null }
    spaPendingNavigation = op
    op.promise = runSpaNavigation(target, settings).finally(() => { if (spaPendingNavigation === op) spaPendingNavigation = null })
    return op.promise
  }
  async function runSpaNavigation(target, settings) {
    historyController.cancelRestore()
    if (target.pathname === window.location.pathname && target.search === window.location.search && !settings.force) {
      if (target.hash) document.getElementById(decodeURIComponent(target.hash.slice(1)))?.scrollIntoView()
      return true
    }
    if (settings.historyMode !== 'none') rememberHistoryScroll()
    const fromKey = spaViewKey
    h.unbindHomeInfiniteScroll()
    const destKey = viewCacheKey(target.href)
    const cached = takeView(destKey)
    const serial = ++spaSerial
    spaAbortController?.abort()
    const requestController = new window.AbortController()
    spaAbortController = requestController
    const tTotal = perf.enabled() ? perf.now() : 0
    const outlet = h.findRouteOutlet()
    spaRouteChromeSerial = serial
    document.documentElement.classList.add(pendingClass)
    h.markNative(true)
    outlet?.setAttribute('aria-busy', 'true')
    setRoutePhase(serial, 'preparing')
    startProgress(serial)
    let committed = false
    const finishCommit = (finalHref, doneProgress, restoredEvent) => {
      scheduleHomeStashRefresh()
      perfSpan('spa.fillShell', () => { h.applyMarkers(); h.fillShell() })
      spaFilledSerial = serial
      h.cancelRefresh()
      stopProgress(serial, doneProgress)
      historyController.restoreScroll(settings.historyMode)
      if (tTotal) perfEmit('spa.total', perf.now() - tTotal)
      afterPaint(() => {
        if (serial !== spaSerial) return
        setRoutePhase(serial, 'settling')
        try {
          perfSpan('spa.notify', () => {
            notifyRoute()
            if (!h.refreshRouteEnhancements(serial)) return
            h.scrollToTopicTarget(finalHref)
            focusAndAnnounceRoute(settings.source)
          })
        } finally { settleSpaRoute(serial) }
        if (restoredEvent) { try { perf.emitGlobal('spa:view-restored', restoredEvent) } catch { /* noop */ } }
      })
      return true
    }
    try {
      if (cached) {
        if (!canCommit(cached.frag, { live: cached.live === true, target })) throw new Error('native document initialization required')
        setRoutePhase(serial, 'committing')
        h.stashView(fromKey)
        perfSpan('spa.commit', () => applyView(cached, h.findRouteOutlet() || outlet))
        committed = true
        applyHistory(target, settings.historyMode)
        spaViewKey = destKey
        return finishCommit(target.href, false, { href: destKey, live: !!cached.live })
      }
      setRoutePhase(serial, 'fetching')
      const res = await perfSpanAsync('spa.fetch', () =>
        request(`${target.pathname}${target.search}`, { queue: false, timeout: 15000, retry: 0, signal: requestController.signal }))
      if (serial !== spaSerial) return false
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const finalUrl = new URL(res.url || target.href, target.href)
      if (!finalUrl.hash && target.hash) finalUrl.hash = target.hash
      if (!isSpaUrl(finalUrl.href)) {
        stopProgress(serial, false); outlet?.removeAttribute('aria-busy'); settleSpaRoute(serial)
        fallbackRoute(settings.historyMode, finalUrl.href)
        return false
      }
      const pageDoc = perfSpan('spa.parse', () => new window.DOMParser().parseFromString(res.text, 'text/html'))
      const remoteOutlet = h.findRouteOutlet(pageDoc)
      if (!remoteOutlet) throw new Error('no remote outlet')
      if (!topicResponseMatches(pageDoc, finalUrl)) throw new Error('invalid topic response')
      if (!canCommit(remoteOutlet, { target: finalUrl })) throw new Error('native document initialization required')
      setRoutePhase(serial, 'committing')
      h.stashView(fromKey)
      perfSpan('spa.commit', () => commitRoute(pageDoc, remoteOutlet, finalUrl, settings.historyMode))
      committed = true
      spaViewKey = viewCacheKey(finalUrl.href)
      return finishCommit(finalUrl.href, true, null)
    } catch (err) {
      if (serial !== spaSerial) return false
      stopProgress(serial, false); settleSpaRoute(serial); outlet?.removeAttribute('aria-busy')
      if (!committed && !(requestController.signal.aborted || err?.name === 'AbortError')) fallbackRoute(settings.historyMode, target.href)
      return false
    } finally { if (spaAbortController === requestController) spaAbortController = null }
  }
  function onSpaClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const anchor = event.target?.closest?.('a[href]')
    if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')
      || /\bexternal\b/i.test(anchor.rel || '') || anchor.matches('[data-method], [data-confirm], [data-no-spa]')) return
    if (anchor.closest('.pagination-bar, .pagination') && (!topicSpaUrl(window.location.href) || !topicSpaUrl(anchor.href))) return
    if (!isSpaUrl(anchor.href)) return
    if (anchor.href === window.location.href) { if (cancelPendingSpaNavigation()) event.preventDefault(); return }
    event.preventDefault()
    void navigateSpa(anchor.href)
  }
  function onSpaSubmit(event) {
    if (event.defaultPrevented || !getConfig().shell) return
    const form = event.target instanceof window.HTMLFormElement ? event.target : null
    if (!form || String(form.method || 'get').toLowerCase() !== 'get' || (form.target && form.target !== '_self') || form.matches('[data-no-spa], [data-confirm], [data-method]')) return
    let target
    try {
      target = new URL(form.action || window.location.href, window.location.href)
      target.search = new window.URLSearchParams(event.submitter ? new window.FormData(form, event.submitter) : new window.FormData(form)).toString()
    } catch { return }
    if (!isSpaUrl(target.href)) return
    event.preventDefault()
    void navigateSpa(target.href)
  }
  function onSpaPop() {
    if (spaIgnorePop || !getConfig().shell) return
    if (!historyController.acceptPop(() => !hasUnsavedEditor() || window.confirm('当前编辑内容尚未保存，确定离开吗？'))) return
    if (!isSpaUrl(window.location.href)) {
      let paintedSpa = false
      try { paintedSpa = isSpaUrl(new URL(spaViewKey || '/', window.location.origin).href) } catch { /* noop */ }
      if (paintedSpa) window.location.reload()
      return
    }
    let targetHref = window.location.href
    try {
      const recorded = new URL(history.state?.lsbShellSpaUrl || '', window.location.href)
      if (recorded.origin === window.location.origin && recorded.href === window.location.href) targetHref = recorded.href
    } catch { /* noop */ }
    void navigateSpa(targetHref, { historyMode: 'none', force: true, source: 'history' })
  }
  function clearSpaTransaction() {
    spaSerial += 1
    spaPendingNavigation = null
    historyController.cancel()
    const c = spaAbortController
    spaAbortController = null
    c?.abort()
    window.clearTimeout(spaProgressTimer)
    spaProgressTimer = 0
    h.findRouteOutlet()?.removeAttribute('aria-busy')
    clearSpaRouteChromeHold()
    delete document.documentElement.dataset.lsbRoutePhase
    setProgress('idle', '0')
  }
  function cancelPendingSpaNavigation() {
    const root = document.documentElement
    if (!spaAbortController && !root.hasAttribute('data-lsb-route-phase') && !root.classList.contains(pendingClass)) return false
    clearSpaTransaction()
    try { spaViewKey = viewCacheKey(window.location.href) } catch { spaViewKey = '' }
    if (getConfig().shell) {
      h.applyMarkers()
      if (document.getElementById('lsb-shell')) h.fillShell()
      else h.syncHomeInfiniteScroll()
      h.refreshNativeRouteEnhancements()
    }
    return true
  }
  const onSpaPageShow = (event) => { if (event.persisted) clearSpaTransaction() }
  function bindSpa() {
    if (spaBound) return
    spaBound = true
    document.addEventListener('click', onSpaClick, true)
    document.addEventListener('submit', onSpaSubmit, true)
    window.addEventListener('popstate', onSpaPop)
    window.addEventListener('pageshow', onSpaPageShow)
    document.addEventListener('visibilitychange', onHomeStashVisible)
    historyController.bind()
    spaViewKey = viewCacheKey(window.location.href)
    seedHomeView()
    scheduleHomeStashRefresh()
  }
  function unbindSpa() {
    if (!spaBound) return
    spaBound = false
    clearSpaTransaction()
    historyController.dispose()
    document.removeEventListener('click', onSpaClick, true)
    document.removeEventListener('submit', onSpaSubmit, true)
    window.removeEventListener('popstate', onSpaPop)
    window.removeEventListener('pageshow', onSpaPageShow)
    document.removeEventListener('visibilitychange', onHomeStashVisible)
    viewCacheController.stop()
    document.getElementById('lsb-shell-progress')?.remove()
  }
  return {
    navigate: navigateSpa, bind: bindSpa, unbind: unbindSpa,
    clear: clearSpaTransaction, cancelPending: cancelPendingSpaNavigation, clearChrome: clearSpaRouteChromeHold,
    resetView() { spaViewKey = '' },
    isCurrent: (serial) => serial === spaSerial,
    markFilled(serial) { spaFilledSerial = serial },
    get bound() { return spaBound }, get viewKey() { return spaViewKey },
    get filled() { return !!spaFilledSerial && spaFilledSerial === spaSerial },
  }
}
