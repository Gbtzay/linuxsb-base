// Shared online roster and avatar lifecycle for both shell modes.
export function createSkinOnlineController({ window, document, request, isEnabled, isChallengeDocument, findMarkerNodes }) {
  const { Element, MutationObserver, DOMParser } = window
  const REFRESH_MS = 30000
  let running = false
  let avatarObserver = null
  let avatarTimer = 0
  let refreshTimer = 0
  let inflight = null
  let visibilityPending = null
  let refreshAfterInflight = false
  let generation = 0
  let revision = 0
  let lastSyncAt = null
  let homeRequest = null
  let homeResponse = null
  const enabled = () => !!isEnabled() && !isChallengeDocument(document)
  function onlineUserIdFromHref(href) {
    const value = String(href || '')
    const pretty = value.match(/\/user\/(\d+)(?:[/?#]|$)/)
    if (pretty) return pretty[1]
    return /[?&]a=user(?:&|$)/.test(value) ? (value.match(/[?&]id=(\d+)(?:&|$)/)?.[1] || '') : ''
  }
  function onlineUsersBoot(root = document) {
    if (root === document && typeof findMarkerNodes === 'function') {
      for (const el of findMarkerNodes('data-online-users-ids')) return el
      return null
    }
    return root?.querySelector?.('[data-online-users-ids]') || null
  }
  function syncDots() {
    if (!enabled()) return false
    const boot = onlineUsersBoot()
    if (!(boot instanceof Element)) return false
    const ids = new Set(String(boot.dataset.onlineUsersIds || '').split(',').map((id) => id.trim()).filter(Boolean))
    const label = boot.dataset.onlineUsersLabel || '在线'
    for (const img of document.getElementsByClassName('avatar-img')) {
      if (img.tagName !== 'IMG') continue
      const host = img.parentElement
      if (!(host instanceof Element)) continue
      let dot = null
      for (let c = host.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('online-users-dot')) { dot = c; break }
      let markedUid = ''
      let linkHref = ''
      for (let cur = host; cur && cur.nodeType === 1; cur = cur.parentElement) {
        if (!markedUid && cur.hasAttribute('data-online-user-id')) { markedUid = cur.getAttribute('data-online-user-id') || ''; break }
        if (!linkHref && cur.tagName === 'A' && cur.hasAttribute('href')) linkHref = cur.getAttribute('href') || ''
        if (cur === document.body) break
      }
      const uid = String(markedUid || (linkHref ? onlineUserIdFromHref(linkHref) : '')).trim()
      if (uid && ids.has(uid)) {
        host.classList.add('online-users-host')
        if (dot) { if (dot.title !== label) dot.title = label }
        else { const next = document.createElement('span'); next.className = 'online-users-dot'; next.title = label; host.append(next) }
      } else {
        dot?.remove()
        host.classList.remove('online-users-host')
      }
    }
    return true
  }
  function syncBoot(sourceDoc) {
    if (!enabled() || isChallengeDocument(sourceDoc)) return false
    const source = onlineUsersBoot(sourceDoc)
    if (!(source instanceof Element)) return false
    let target = onlineUsersBoot()
    if (!(target instanceof Element)) {
      if (!document.body) return false
      target = document.createElement('span')
      target.className = 'online-users-boot'
      target.hidden = true
      document.body.append(target)
    }
    target.dataset.onlineUsersIds = source.dataset.onlineUsersIds || ''
    target.dataset.onlineUsersLabel = source.dataset.onlineUsersLabel || '在线'
    revision += 1
    lastSyncAt = window.Date.now()
    homeResponse = null
    return syncDots()
  }
  function subscribeHome(operation, signal) {
    return new Promise((resolve, reject) => {
      const consumer = {}
      const release = () => {
        signal?.removeEventListener('abort', abort)
        operation.consumers.delete(consumer)
        if (!operation.settled && !operation.consumers.size && operation.controller) {
          operation.controller.abort()
          if (homeRequest === operation) homeRequest = null
        }
      }
      const abort = () => { release(); reject(signal.reason || new Error('homepage request cancelled')) }
      operation.consumers.add(consumer)
      if (signal?.aborted) { abort(); return }
      signal?.addEventListener('abort', abort, { once: true })
      operation.promise.then((res) => { release(); resolve(res) }, (err) => { release(); reject(err) })
    })
  }
  function requestHome(options = {}, fresh = false) {
    if (options.signal?.aborted) return Promise.reject(options.signal.reason || new Error('homepage request cancelled'))
    if (!fresh && homeResponse?.generation === generation && homeResponse.revision === revision
      && Math.max(0, window.Date.now() - homeResponse.at) < REFRESH_MS) return Promise.resolve(homeResponse.res)
    if (homeRequest?.generation === generation && homeRequest.revision === revision) return subscribeHome(homeRequest, options.signal)
    const op = { generation, revision, consumers: new Set(), settled: false, controller: options.signal ? new window.AbortController() : null, promise: null }
    homeRequest = op
    op.promise = Promise.resolve().then(async () => {
      if (op.controller?.signal.aborted) return { ok: false }
      const reqOpts = { ...options, headers: { 'cache-control': 'no-cache' } }
      if (op.controller) reqOpts.signal = op.controller.signal
      const res = await request('/', reqOpts)
      if (op.controller?.signal.aborted || !res.ok) return { ...res, ok: false }
      const pageDoc = new DOMParser().parseFromString(res.text || '', 'text/html')
      if (isChallengeDocument(pageDoc)) return { ...res, ok: false }
      if (op.generation === generation && op.revision === revision && enabled() && syncBoot(pageDoc)) {
        homeResponse = { res, at: window.Date.now(), generation, revision }
      }
      return { ...res, pageDoc }
    }).finally(() => { op.settled = true; if (homeRequest === op) homeRequest = null })
    return subscribeHome(op, options.signal)
  }
  function stop() {
    running = false; generation += 1; homeResponse = null
    if (refreshTimer) window.clearTimeout(refreshTimer)
    if (avatarTimer) window.clearTimeout(avatarTimer)
    refreshTimer = avatarTimer = 0
    visibilityPending = null; refreshAfterInflight = false
    avatarObserver?.disconnect(); avatarObserver = null
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
  const cooldownRemaining = () => (lastSyncAt === null ? 0 : Math.max(0, REFRESH_MS - Math.max(0, window.Date.now() - lastSyncAt)))
  function scheduleRefresh(delay = REFRESH_MS, force = false, bypassCooldown = false) {
    if (!running) return
    if (!enabled()) { stop(); return }
    if (refreshTimer) { if (!force) return; window.clearTimeout(refreshTimer); refreshTimer = 0 }
    if (inflight) { if (bypassCooldown) refreshAfterInflight = true; return }
    const wait = Math.max(0, Number(delay) || 0, bypassCooldown ? 0 : cooldownRemaining())
    refreshTimer = window.setTimeout(() => { refreshTimer = 0; void refresh(bypassCooldown) }, wait)
  }
  function refresh(bypassCooldown = false) {
    if (!running) return
    if (!enabled()) { stop(); return }
    if (document.visibilityState === 'hidden') {
      visibilityPending = { bypassCooldown: bypassCooldown || !!visibilityPending?.bypassCooldown }
      return
    }
    visibilityPending = null
    if (inflight) return inflight
    if (!bypassCooldown && cooldownRemaining() > 0) { scheduleRefresh(0, true); return }
    const reqGen = generation
    const task = Promise.resolve().then(async () => {
      if (reqGen !== generation || !running || !enabled()) return
      await requestHome({ queue: false, timeout: 15000, retry: 0, headers: { 'cache-control': 'no-cache' } }, bypassCooldown)
    }).catch(() => {}).finally(() => {
      if (inflight === task) inflight = null
      const rerun = refreshAfterInflight
      refreshAfterInflight = false
      if (running) scheduleRefresh(rerun ? 0 : REFRESH_MS, rerun, rerun)
    })
    inflight = task
    return task
  }
  function onVisibilityChange() {
    if (!running || document.visibilityState !== 'visible' || !visibilityPending) return
    const { bypassCooldown } = visibilityPending
    visibilityPending = null
    void refresh(bypassCooldown)
  }
  function scheduleDots() {
    if (!running) return
    if (!enabled()) { stop(); return }
    if (avatarTimer) return
    avatarTimer = window.setTimeout(() => { avatarTimer = 0; if (running) syncDots() }, 50)
  }
  function start() {
    if (!enabled()) { stop(); return }
    running = true
    syncDots()
    document.addEventListener('visibilitychange', onVisibilityChange)
    if (!avatarObserver && document.body instanceof Element) {
      avatarObserver = new MutationObserver((records) => {
        if (records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && (n.matches('img.avatar-img') || !!n.querySelector('img.avatar-img'))))) scheduleDots()
      })
      avatarObserver.observe(document.body, { childList: true, subtree: true })
    }
    scheduleRefresh()
  }
  return { syncDots, syncBoot, requestHome, start, scheduleRefresh, stop }
}
