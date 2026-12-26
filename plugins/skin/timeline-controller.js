// Owns the legacy topic timeline, scroll scheduling, and timeline performance sampling.
export function createSkinTimelineController({ window, document, getPage, getPostSelector, getScrollRoot, isEnabled, hasPerfProbe, emitPerf }) {
  const { performance, Date } = window
  const MOTION_EVENTS = ['transitionrun', 'transitionend', 'transitioncancel', 'animationstart', 'animationend', 'animationcancel']
  let timelineRaf = 0
  let windowListening = false
  let timelineEmitSec = -1
  let timelineEmitN = 0
  let timelineElement = null
  let timelineParts = null
  let active = false
  let postsCache = null
  let cachedSelector = ''
  let cachedRoute = ''
  let cachedPosts = new Set()
  let cachedLists = new Set()
  let postObserver = null
  let sizeObserver = null
  let prefix = null
  const motions = new Map()
  const timeElements = new Map()
  function clearPosts() {
    postsCache = null
    cachedPosts.clear(); cachedLists.clear(); timeElements.clear()
    prefix = null
    sizeObserver?.disconnect()
  }
  const routeKey = () => {
    const p = getPage()
    return `${p?.type}:${p?.id ?? ''}:${p?.page ?? ''}|${window.location.pathname}${window.location.search}`
  }
  function containsPost(node, removed = false) {
    if (node.nodeType !== 1) return false
    if (cachedPosts.has(node) || node.matches(cachedSelector)) return true
    if (!node.childElementCount) return false
    if (node.querySelector(cachedSelector)) return true
    if (removed) for (const post of cachedPosts) if (node.contains(post)) return true
    return false
  }
  function onPostMutations(records, schedule = true) {
    for (const target of motions.keys()) if (!target?.isConnected) motions.delete(target)
    if (schedule && timelineElement && (!timelineElement.isConnected || timelineElement.hidden || !isEnabled() || getPage()?.type !== 'topic')) {
      canUpdate()
      return
    }
    let changed = false
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
      if (!target || timelineElement?.contains(target)) continue
      prefix = null
      const post = cachedPosts.has(target) ? target : target.closest?.('li.post-entry')
      const inPost = cachedPosts.has(post)
      if (record.type === 'childList') {
        if ([...record.addedNodes].some((n) => containsPost(n)) || [...record.removedNodes].some((n) => containsPost(n, true))) {
          postsCache = null; changed = true
        }
        if (inPost) { timeElements.delete(post); changed = true }
      } else if (record.type === 'attributes') {
        if ((record.attributeName === 'data-floor' && inPost) || (record.attributeName === 'class' && (cachedLists.has(target)
          || (target.tagName === 'UL' && target.querySelector(cachedSelector)) || cachedPosts.has(target) !== target.matches(cachedSelector)))) {
          postsCache = null; changed = true
        }
        if (inPost) {
          if (record.attributeName === 'class' || record.attributeName === 'data-performance-time') timeElements.delete(post)
          changed = true
        }
      } else if (inPost) changed = true
    }
    if (changed && schedule) scheduleTimeline()
  }
  function watchPosts() {
    if (postObserver || typeof window.MutationObserver !== 'function') return
    postObserver = new window.MutationObserver(onPostMutations)
    postObserver.observe(document.documentElement, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['class', 'data-floor', 'data-performance-time', 'hidden', 'style', 'open'],
    })
  }
  function topicPosts() {
    const sel = getPostSelector() || 'ul.topic-post-list > li.post-entry, ul.post-list > li.post-entry'
    const route = routeKey()
    if (sel !== cachedSelector || route !== cachedRoute) { clearPosts(); cachedSelector = sel; cachedRoute = route }
    if (postObserver) onPostMutations(postObserver.takeRecords(), false)
    if (!postsCache || !postObserver) {
      postsCache = [...document.querySelectorAll(sel)]
        .map((post, order) => { const f = Number(post.dataset?.floor); return { post, order, floor: Number.isFinite(f) && f > 0 ? f : 0 } })
        .sort((a, b) => a.floor - b.floor || a.order - b.order).map(({ post }) => post)
      cachedPosts = new Set(postsCache)
      cachedLists = new Set(postsCache.map((p) => p.parentElement))
      timeElements.clear()
      prefix = null
      sizeObserver?.disconnect()
      if (!sizeObserver && typeof window.ResizeObserver === 'function') sizeObserver = new window.ResizeObserver(invalidateGeometry)
      if (sizeObserver) for (const el of new Set([document.documentElement, ...cachedLists, ...cachedPosts])) sizeObserver.observe(el)
    }
    return postsCache
  }
  const scrollToPost = (post, block) => post?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: block || 'start',
  })
  function bindTimeline(timeline) {
    if (timeline.dataset.bound) return
    timeline.dataset.bound = '1'
    timeline.querySelector('.lsb-shell-edge[data-timeline-edge="start"]').addEventListener('click', () => { if (canUpdate(timeline)) scrollToPost(topicPosts()[0], 'start') })
    timeline.querySelector('.lsb-shell-edge[data-timeline-edge="end"]').addEventListener('click', () => { if (canUpdate(timeline)) scrollToPost(topicPosts().at(-1), 'center') })
    timeline.querySelector('.lsb-shell-track').addEventListener('click', (event) => {
      if (!canUpdate(timeline)) return
      const posts = topicPosts()
      if (!posts.length) return
      const rect = event.currentTarget.getBoundingClientRect()
      const ratio = rect.height > 0 ? Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) : 0
      scrollToPost(posts[Math.round(ratio * Math.max(0, posts.length - 1))], 'center')
    })
  }
  function ensureTimeline(shellEl) {
    let timeline = document.getElementById('lsb-shell-timeline')
    if (timeline && !shellEl.contains(timeline)) timeline = shellEl.querySelector('#lsb-shell-timeline')
    if (!isEnabled() || getPage()?.type !== 'topic') {
      unbindWindow()
      if (timeline && !timeline.hidden) timeline.hidden = true
      return null
    }
    active = true
    timelineElement = timeline
    watchPosts()
    if (!topicPosts().length) {
      unbindWindow()
      if (timeline && !timeline.hidden) timeline.hidden = true
      return null
    }
    if (!timeline) {
      timeline = document.createElement('nav')
      timeline.id = 'lsb-shell-timeline'
      timeline.setAttribute('aria-label', '楼层')
      timeline.innerHTML =
        '<button type="button" class="lsb-shell-edge" data-timeline-edge="start">主帖</button>' +
        '<div class="lsb-shell-now"><strong data-timeline-current>主帖</strong><span data-timeline-date></span></div>' +
        '<button type="button" class="lsb-shell-track" data-timeline-track role="scrollbar" aria-label="楼层轨道" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="lsb-shell-thumb" aria-hidden="true"></span></button>' +
        '<div data-timeline-total></div><button type="button" class="lsb-shell-edge" data-timeline-edge="end">最新</button>'
      shellEl.append(timeline)
      bindTimeline(timeline)
      timelineParts = null
    }
    if (timelineElement !== timeline || !timelineParts) {
      timelineElement = timeline
      timelineParts = {
        current: timeline.querySelector('[data-timeline-current]'),
        date: timeline.querySelector('[data-timeline-date]'),
        total: timeline.querySelector('[data-timeline-total]'),
        track: timeline.querySelector('.lsb-shell-track'),
      }
    }
    if (timeline.hidden) timeline.hidden = false
    return timeline
  }
  function canUpdate(timeline = timelineElement) {
    if (!active || !timeline || timeline !== timelineElement) return false
    if (!timeline.isConnected || timeline.hidden || !isEnabled() || getPage()?.type !== 'topic') {
      const shouldHide = !isEnabled() || getPage()?.type !== 'topic'
      unbindWindow()
      if (shouldHide && !timeline.hidden) timeline.hidden = true
      return false
    }
    return true
  }
  function currentTimelinePost(posts) {
    if (!posts.length) return { post: null, index: 0 }
    if (posts.length === 1) return { post: posts[0], index: 0 }
    const root = getScrollRoot?.()
    const offset = Math.max(56, root?.getBoundingClientRect().top || 0)
    const y = Number(root?.scrollTop ?? window.scrollY ?? 0)
    let index = -1, maximum = -Infinity, witness = null
    if (prefix && prefix.posts === posts && prefix.root === root && !motions.size) {
      const top = prefix.witness.getBoundingClientRect().top
      if (Math.abs(top - (prefix.maximum - y + prefix.y)) < 0.5 && top <= offset) { index = prefix.index; maximum = top; witness = prefix.witness }
    }
    for (let i = index + 1; i < posts.length; i += 1) {
      const top = posts[i].getBoundingClientRect().top
      if (top <= offset) { index = i; if (top > maximum) { maximum = top; witness = posts[i] } }
      else break
    }
    prefix = sizeObserver && postObserver && witness && !motions.size ? { posts, root, index, maximum, witness, y } : null
    index = Math.max(0, index)
    return { post: posts[index], index }
  }
  const invalidateGeometry = () => { prefix = null; scheduleTimeline() }
  function onMotion(event) {
    if (!active || timelineElement?.contains(event.target)) return
    const key = `${event.type.startsWith('transition') ? 't' : 'a'}:${event.propertyName || event.animationName || ''}`
    if (event.type === 'transitionrun' || event.type === 'animationstart') {
      if (!motions.has(event.target)) motions.set(event.target, new Set())
      motions.get(event.target).add(key)
    } else {
      motions.get(event.target)?.delete(key)
      if (!motions.get(event.target)?.size) motions.delete(event.target)
    }
    invalidateGeometry()
  }
  function updateTimelineBody() {
    if (!canUpdate()) return
    const timeline = timelineElement
    const posts = topicPosts()
    if (!posts.length) { timeline.hidden = true; unbindWindow(); return }
    const { post, index } = currentTimelinePost(posts)
    const floor = Number(post?.dataset?.floor)
    const progress = posts.length > 1 ? (index / (posts.length - 1)) * 100 : 0
    const progressText = `${progress}%`
    if (!timeElements.has(post)) timeElements.set(post, post.querySelector('time, span[data-performance-time], .post-time'))
    const date = (timeElements.get(post)?.textContent || '').trim().slice(0, 24)
    const current = Number.isFinite(floor) && floor > 1 ? `#${floor}` : '主帖'
    const total = `${Math.max(0, posts.length - 1)} 条回复`
    if (timeline.style.getPropertyValue('--lsb-timeline-progress') !== progressText) timeline.style.setProperty('--lsb-timeline-progress', progressText)
    if (timelineParts.current.textContent !== current) timelineParts.current.textContent = current
    if (timelineParts.date.textContent !== date) timelineParts.date.textContent = date
    if (timelineParts.total.textContent !== total) timelineParts.total.textContent = total
    const value = String(Math.round(progress))
    if (timelineParts.track.getAttribute('aria-valuenow') !== value) timelineParts.track.setAttribute('aria-valuenow', value)
  }
  function updateTimeline() {
    timelineRaf = 0
    if (!hasPerfProbe()) { updateTimelineBody(); return }
    const t0 = performance.now()
    try { updateTimelineBody() } finally {
      const ms = performance.now() - t0
      if (ms >= 8) {
        const sec = Math.floor(Date.now() / 1000)
        if (sec !== timelineEmitSec) { timelineEmitSec = sec; timelineEmitN = 0 }
        if (timelineEmitN < 2) { timelineEmitN += 1; emitPerf('timeline.update', ms) }
      }
    }
  }
  function scheduleTimeline() {
    if (!active || timelineRaf) return
    timelineRaf = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame.call(window, updateTimeline)
      : window.setTimeout(updateTimeline, 16)
  }
  const onPostLoad = (event) => { if (cachedPosts.has(event.target?.closest?.('li.post-entry'))) invalidateGeometry() }
  function bindWindow() {
    if (!active || windowListening) return
    windowListening = true
    window.addEventListener('scroll', scheduleTimeline, { passive: true })
    window.addEventListener('resize', invalidateGeometry)
    document.addEventListener('load', onPostLoad, true)
    for (const name of MOTION_EVENTS) document.addEventListener(name, onMotion, true)
    document.fonts?.addEventListener?.('loadingdone', invalidateGeometry)
  }
  function cancelPending() {
    if (!timelineRaf) return
    ;(window.cancelAnimationFrame || window.clearTimeout).call(window, timelineRaf)
    timelineRaf = 0
  }
  function unbindWindow() {
    if (windowListening) {
      windowListening = false
      window.removeEventListener('scroll', scheduleTimeline)
      window.removeEventListener('resize', invalidateGeometry)
      document.removeEventListener('load', onPostLoad, true)
      for (const name of MOTION_EVENTS) document.removeEventListener(name, onMotion, true)
      document.fonts?.removeEventListener?.('loadingdone', invalidateGeometry)
    }
    cancelPending()
    postObserver?.disconnect()
    postObserver = null
    active = false
    clearPosts()
    timelineElement = timelineParts = sizeObserver = null
    motions.clear()
    cachedSelector = cachedRoute = ''
  }
  return { ensure: ensureTimeline, schedule: scheduleTimeline, bind: bindWindow, unbind: unbindWindow, cancelPending }
}
