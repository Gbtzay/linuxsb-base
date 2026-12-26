// Owns bounded live view fragments and background homepage refreshes.
export function createSkinViewCache({ window, document, request, online, getContext, parse, isTopic, cacheKey }) {
  const VIEW_CACHE_MAX = 5, HOME_STASH_REFRESH_MS = 30000
  const viewCache = new Map()
  let homeStashTimer = 0, homeStashInflight = null, homeSeedInflight = null, homeStashGen = 0, homeStashPending = false
  const requestHome = (signal) => {
    const opts = { queue: false, timeout: 15000, retry: 0, signal }
    return online ? online.requestHome(opts) : request('/', opts)
  }
  function rememberView(key, entry) {
    viewCache.delete(key)
    viewCache.set(key, entry)
    while (viewCache.size > VIEW_CACHE_MAX) viewCache.delete(viewCache.keys().next().value)
  }
  const rememberHome = (parsed) => rememberView('/', {
    frag: parsed.frag, title: parsed.title, head: parsed.head, scrollX: 0, scrollY: 0, live: false, attrs: parsed.attrs,
  })
  function takeView(key) {
    if (isTopic(key)) return null
    const entry = viewCache.get(key)
    if (!entry) return null
    viewCache.delete(key)
    return entry
  }
  const wantsHomeStashRefresh = () => getContext().enabled && getContext().viewKey !== '/' && viewCache.has('/')
  function stopHomeStashRefresh() {
    if (homeStashTimer) { window.clearTimeout(homeStashTimer); homeStashTimer = 0 }
    homeStashPending = false
    homeStashGen += 1
    const op = homeStashInflight
    homeStashInflight = null
    op?.controller.abort()
  }
  function scheduleHomeStashRefresh() {
    if (!wantsHomeStashRefresh()) { stopHomeStashRefresh(); return }
    if (homeStashTimer || homeStashInflight) return
    homeStashTimer = window.setTimeout(() => { homeStashTimer = 0; void refreshStashedHome() }, HOME_STASH_REFRESH_MS)
  }
  async function refreshStashedHome() {
    if (!wantsHomeStashRefresh()) return
    if (document.visibilityState === 'hidden') { homeStashPending = true; return }
    homeStashPending = false
    if (homeStashInflight) return homeStashInflight.promise
    const gen = homeStashGen
    const op = { controller: new window.AbortController(), promise: null }
    homeStashInflight = op
    op.promise = (async () => {
      try {
        const res = await requestHome(op.controller.signal)
        if (gen !== homeStashGen || homeStashInflight !== op || !res.ok || !wantsHomeStashRefresh()) return
        const parsed = parse(res.pageDoc || res.text)
        if (parsed && gen === homeStashGen && wantsHomeStashRefresh()) rememberHome(parsed)
      } catch { /* fallback to existing cache */ } finally {
        if (homeStashInflight === op) {
          homeStashInflight = null
          if (gen === homeStashGen) scheduleHomeStashRefresh()
        }
      }
    })()
    return op.promise
  }
  function seedHomeView() {
    if (!getContext().enabled || cacheKey(getContext().href) === '/' || viewCache.has('/')) return
    if (homeSeedInflight) return homeSeedInflight.promise
    const op = { controller: new window.AbortController(), promise: null }
    homeSeedInflight = op
    const current = () => homeSeedInflight === op && getContext().enabled && !viewCache.has('/') && getContext().viewKey !== '/'
    op.promise = (async () => {
      try {
        const res = await requestHome(op.controller.signal)
        if (!res.ok || !current()) return
        const parsed = parse(res.pageDoc || res.text)
        if (!parsed || !current()) return
        rememberHome(parsed)
        scheduleHomeStashRefresh()
      } catch { /* fallback to GET */ } finally { if (homeSeedInflight === op) homeSeedInflight = null }
    })()
    return op.promise
  }
  return {
    remember: rememberView, take: takeView, seed: seedHomeView, schedule: scheduleHomeStashRefresh,
    onVisible: () => { if (document.visibilityState === 'visible' && homeStashPending) { homeStashPending = false; void refreshStashedHome() } },
    stop: () => { stopHomeStashRefresh(); const op = homeSeedInflight; homeSeedInflight = null; op?.controller.abort() },
    clear: () => viewCache.clear(),
  }
}
