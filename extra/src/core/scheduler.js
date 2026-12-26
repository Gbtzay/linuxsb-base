/**
 * High-performance task scheduler, rAF coalescer, idle batcher,
 * ref-counted inflight request deduplicator, ETag/conditional cache,
 * bounded concurrency pool, and abort-scope manager.
 *
 * Zero external dependencies; safe in browsers, JSDOM, and Node.js (all timers unref'd).
 */

export function createAbortError(message = '操作已取消') {
  const err = new Error(message)
  err.name = 'AbortError'
  err.code = 'request.aborted'
  return err
}

export function isAbortError(err) {
  if (!err) return false
  return err.name === 'AbortError' || err.code === 'request.aborted'
}

export function throwIfAborted(signal) {
  if (signal?.aborted) throw createAbortError()
}

/** Fast 32-bit FNV-1a content fingerprint (zero allocations). */
export function fnv1a32(str) {
  const s = typeof str === 'string' ? str : String(str ?? '')
  let hash = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * Race a promise or thunk against timeoutMs and optional AbortSignal with zero leaked timers.
 */
export function withTimeout(jobOrPromise, timeoutMs = 10000, signal = null) {
  if (signal?.aborted) return Promise.reject(createAbortError())
  return new Promise((resolve, reject) => {
    let settled = false
    let timer = null
    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      signal?.removeEventListener?.('abort', onAbort)
    }
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      cleanup()
      fn(value)
    }
    const onAbort = () => finish(reject, createAbortError())
    signal?.addEventListener?.('abort', onAbort, { once: true })
    if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
      timer = setTimeout(() => finish(reject, new Error('读取超时')), timeoutMs)
      timer?.unref?.()
    }
    let promise
    try {
      promise = typeof jobOrPromise === 'function' ? Promise.resolve(jobOrPromise(signal)) : Promise.resolve(jobOrPromise)
    } catch (err) {
      finish(reject, err)
      return
    }
    promise.then(
      (v) => finish(resolve, v),
      (e) => finish(reject, e),
    )
  })
}

/**
 * Bounded-concurrency async mapper preserving output order and respecting AbortSignal.
 */
export async function mapConcurrent(items, worker, { concurrency = 4, signal = null } = {}) {
  throwIfAborted(signal)
  const list = Array.isArray(items) ? items : Array.from(items || [])
  const total = list.length
  if (total === 0) return []
  const limit = Math.max(1, Math.min(total, Number(concurrency) | 0 || 1))
  const results = new Array(total)
  let nextIdx = 0
  let firstError = null

  async function runWorker() {
    while (nextIdx < total && firstError === null) {
      if (signal?.aborted) {
        firstError = createAbortError()
        return
      }
      const idx = nextIdx++
      try {
        results[idx] = await worker(list[idx], idx, signal)
      } catch (err) {
        if (firstError === null) firstError = err
        return
      }
    }
  }

  const workers = new Array(limit)
  for (let i = 0; i < limit; i++) workers[i] = runWorker()
  await Promise.all(workers)
  if (firstError !== null) throw firstError
  throwIfAborted(signal)
  return results
}

function readHeader(headers, name) {
  if (!headers) return ''
  const target = name.toLowerCase()
  if (typeof headers.get === 'function') {
    return String(headers.get(name) || headers.get(target) || '').trim()
  }
  if (typeof headers === 'object') {
    for (const k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k) && k.toLowerCase() === target) {
        return String(headers[k] || '').trim()
      }
    }
  }
  return ''
}

export function createScheduler(options = {}) {
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now()
  const setTimer = options.setTimeoutFn || globalThis.setTimeout.bind(globalThis)
  const clearTimer = options.clearTimeoutFn || globalThis.clearTimeout.bind(globalThis)
  const setInt = options.setIntervalFn || globalThis.setInterval.bind(globalThis)
  const clearInt = options.clearIntervalFn || globalThis.clearInterval.bind(globalThis)

  const nativeRaf = typeof options.raf === 'function'
    ? options.raf
    : (typeof globalThis.requestAnimationFrame === 'function' ? globalThis.requestAnimationFrame.bind(globalThis) : null)
  const nativeCaf = typeof options.caf === 'function'
    ? options.caf
    : (typeof globalThis.cancelAnimationFrame === 'function' ? globalThis.cancelAnimationFrame.bind(globalThis) : null)
  const nativeRic = typeof options.ric === 'function'
    ? options.ric
    : (typeof globalThis.requestIdleCallback === 'function' ? globalThis.requestIdleCallback.bind(globalThis) : null)
  const nativeCic = typeof options.cic === 'function'
    ? options.cic
    : (typeof globalThis.cancelIdleCallback === 'function' ? globalThis.cancelIdleCallback.bind(globalThis) : null)

  const masterController = new AbortController()
  const parentSignal = options.signal || null
  const onParentAbort = () => dispose()
  if (parentSignal) {
    if (parentSignal.aborted) masterController.abort()
    else parentSignal.addEventListener('abort', onParentAbort, { once: true })
  }

  let disposed = masterController.signal.aborted

  // rAF coalescing queue
  const frameTasks = new Map()
  let frameHandle = null
  let frameUsesNative = false

  // Idle batching queue
  const idleTasks = new Map()
  let idleHandle = null
  let idleUsesNative = false

  // Managed timers & intervals
  const debounceTimers = new Map()
  const intervalTimers = new Map()

  // Abort scopes by name + linked cleanup listeners
  const namedScopes = new Map()
  const activeScopes = new Set()

  // Single-flight inflight deduplication & TTL/conditional caches
  const inflight = new Map()
  const responseCache = new Map()
  const conditionalCache = new Map()
  const MAX_CACHE_ENTRIES = Math.max(16, Number(options.maxCacheEntries) || 128)

  const metrics = {
    framesScheduled: 0,
    framesExecuted: 0,
    idleScheduled: 0,
    idleExecuted: 0,
    dedupeHits: 0,
    dedupeMisses: 0,
    cacheHits: 0,
    conditional304Hits: 0,
    conditionalUnchangedHits: 0,
  }

  function evictOldest(map) {
    if (map.size < MAX_CACHE_ENTRIES) return
    const firstKey = map.keys().next().value
    if (firstKey !== undefined) map.delete(firstKey)
  }

  /* ── rAF Coalescing ──────────────────────────────────────────────────── */

  function runFrames(timestamp) {
    frameHandle = null
    if (disposed || frameTasks.size === 0) return
    const batch = Array.from(frameTasks.entries())
    frameTasks.clear()
    for (let i = 0; i < batch.length; i++) {
      if (disposed) break
      const fn = batch[i][1]
      metrics.framesExecuted++
      try {
        fn(timestamp)
      } catch (err) {
        options.onError?.(err, { phase: 'raf', key: batch[i][0] })
      }
    }
  }

  function scheduleFrame(key, fn) {
    if (disposed || typeof fn !== 'function') return () => {}
    const k = String(key)
    frameTasks.set(k, fn)
    metrics.framesScheduled++
    if (frameHandle === null) {
      if (nativeRaf) {
        frameUsesNative = true
        frameHandle = nativeRaf((ts) => runFrames(ts))
      } else {
        frameUsesNative = false
        frameHandle = setTimer(() => runFrames(nowFn()), 16)
        frameHandle?.unref?.()
      }
    }
    return () => cancelFrame(k)
  }

  function cancelFrame(key) {
    frameTasks.delete(String(key))
    if (frameTasks.size === 0 && frameHandle !== null) {
      if (frameUsesNative && nativeCaf) nativeCaf(frameHandle)
      else clearTimer(frameHandle)
      frameHandle = null
    }
  }

  function flushFrames() {
    if (frameHandle !== null) {
      if (frameUsesNative && nativeCaf) nativeCaf(frameHandle)
      else clearTimer(frameHandle)
      frameHandle = null
    }
    runFrames(nowFn())
  }

  /* ── Idle Batching ───────────────────────────────────────────────────── */

  function runIdle(deadline) {
    idleHandle = null
    if (disposed || idleTasks.size === 0) return
    const entries = Array.from(idleTasks.entries())
    idleTasks.clear()
    for (let i = 0; i < entries.length; i++) {
      if (disposed) break
      const [key, item] = entries[i]
      metrics.idleExecuted++
      try {
        item.fn(deadline)
      } catch (err) {
        options.onError?.(err, { phase: 'idle', key })
      }
    }
  }

  function armIdle(timeout) {
    if (idleHandle !== null || disposed) return
    if (nativeRic) {
      idleUsesNative = true
      idleHandle = nativeRic((deadline) => runIdle(deadline), { timeout })
    } else {
      idleUsesNative = false
      const delay = Math.min(Math.max(10, timeout | 0), 50)
      idleHandle = setTimer(() => runIdle({ didTimeout: true, timeRemaining: () => 50 }), delay)
      idleHandle?.unref?.()
    }
  }

  function scheduleIdle(key, fn, { timeout = 1200 } = {}) {
    if (disposed || typeof fn !== 'function') return () => {}
    const k = String(key)
    idleTasks.set(k, { fn, timeout })
    metrics.idleScheduled++
    armIdle(timeout)
    return () => cancelIdle(k)
  }

  function cancelIdle(key) {
    idleTasks.delete(String(key))
    if (idleTasks.size === 0 && idleHandle !== null) {
      if (idleUsesNative && nativeCic) nativeCic(idleHandle)
      else clearTimer(idleHandle)
      idleHandle = null
    }
  }

  function flushIdle(key) {
    if (key !== undefined) {
      const k = String(key)
      const item = idleTasks.get(k)
      if (!item) return false
      idleTasks.delete(k)
      if (idleTasks.size === 0 && idleHandle !== null) {
        if (idleUsesNative && nativeCic) nativeCic(idleHandle)
        else clearTimer(idleHandle)
        idleHandle = null
      }
      metrics.idleExecuted++
      item.fn({ didTimeout: true, timeRemaining: () => 50 })
      return true
    }
    if (idleHandle !== null) {
      if (idleUsesNative && nativeCic) nativeCic(idleHandle)
      else clearTimer(idleHandle)
      idleHandle = null
    }
    runIdle({ didTimeout: true, timeRemaining: () => 50 })
    return true
  }

  /* ── Managed Timers & Intervals ──────────────────────────────────────── */

  function debounce(key, fn, delayMs = 250) {
    if (disposed || typeof fn !== 'function') return () => {}
    const k = String(key)
    const prev = debounceTimers.get(k)
    if (prev !== undefined) clearTimer(prev)
    const id = setTimer(() => {
      debounceTimers.delete(k)
      if (disposed) return
      try {
        fn()
      } catch (err) {
        options.onError?.(err, { phase: 'debounce', key: k })
      }
    }, Math.max(0, Number(delayMs) || 0))
    id?.unref?.()
    debounceTimers.set(k, id)
    return () => cancelTimer(k)
  }

  function cancelTimer(key) {
    const k = String(key)
    const id = debounceTimers.get(k)
    if (id !== undefined) {
      clearTimer(id)
      debounceTimers.delete(k)
    }
  }

  function setIntervalManaged(key, fn, intervalMs) {
    if (disposed || typeof fn !== 'function') return () => {}
    const k = String(key)
    clearIntervalManaged(k)
    const ms = Math.max(16, Number(intervalMs) || 1000)
    const id = setInt(() => {
      if (disposed) {
        clearIntervalManaged(k)
        return
      }
      try {
        fn()
      } catch (err) {
        options.onError?.(err, { phase: 'interval', key: k })
      }
    }, ms)
    id?.unref?.()
    intervalTimers.set(k, id)
    return () => clearIntervalManaged(k)
  }

  function clearIntervalManaged(key) {
    const k = String(key)
    const id = intervalTimers.get(k)
    if (id !== undefined) {
      clearInt(id)
      intervalTimers.delete(k)
    }
  }

  /* ── Abort Scopes ────────────────────────────────────────────────────── */

  function createScope(extraParent = null) {
    const ctrl = new AbortController()
    const cleanups = []
    const link = (sig) => {
      if (!sig) return
      if (sig.aborted) {
        ctrl.abort()
        return
      }
      const onAb = () => ctrl.abort()
      sig.addEventListener('abort', onAb, { once: true })
      cleanups.push(() => sig.removeEventListener('abort', onAb))
    }
    link(masterController.signal)
    link(extraParent)

    const release = () => {
      activeScopes.delete(scope)
      for (let i = 0; i < cleanups.length; i++) cleanups[i]()
      cleanups.length = 0
    }
    const abort = () => {
      ctrl.abort()
      release()
    }
    const scope = {
      controller: ctrl,
      signal: ctrl.signal,
      abort,
      release,
    }
    if (ctrl.signal.aborted) release()
    else activeScopes.add(scope)
    return scope
  }

  function replaceScope(name, extraParent = null) {
    const k = String(name)
    const prev = namedScopes.get(k)
    if (prev) prev.abort()
    const scope = createScope(extraParent)
    namedScopes.set(k, scope)
    const origRelease = scope.release
    scope.release = () => {
      if (namedScopes.get(k) === scope) namedScopes.delete(k)
      origRelease()
    }
    const origAbort = scope.abort
    scope.abort = () => {
      if (namedScopes.get(k) === scope) namedScopes.delete(k)
      origAbort()
    }
    return scope
  }

  function abortScope(name) {
    const k = String(name)
    const prev = namedScopes.get(k)
    if (prev) prev.abort()
  }

  /* ── Deduplicated Inflight & TTL Cache ───────────────────────────────── */

  function dedupe(key, fetcher, { ttlMs = 0, force = false, bypassInflight = false, signal = null } = {}) {
    if (disposed || signal?.aborted) return Promise.reject(createAbortError())
    const k = String(key)
    const now = nowFn()

    if (!force && ttlMs > 0) {
      const hit = responseCache.get(k)
      if (hit && now - hit.storedAt < ttlMs) {
        metrics.cacheHits++
        return Promise.resolve(hit.value)
      }
    }

    let entry = !bypassInflight ? inflight.get(k) : null
    if (entry) {
      metrics.dedupeHits++
    } else {
      metrics.dedupeMisses++
      const scope = createScope()
      entry = {
        scope,
        users: 0,
        settled: false,
        promise: null,
      }
      if (!bypassInflight) inflight.set(k, entry)
      let rawPromise
      try {
        rawPromise = Promise.resolve(fetcher(scope.signal))
      } catch (err) {
        rawPromise = Promise.reject(err)
      }
      entry.promise = rawPromise
        .then((value) => {
          if (ttlMs > 0 && !disposed) {
            evictOldest(responseCache)
            responseCache.set(k, { value, storedAt: nowFn() })
          }
          return value
        })
        .finally(() => {
          entry.settled = true
          entry.scope.release()
          if (inflight.get(k) === entry) inflight.delete(k)
        })
    }

    entry.users++
    return new Promise((resolve, reject) => {
      let done = false
      const finish = (fn, val) => {
        if (done) return
        done = true
        signal?.removeEventListener?.('abort', onAbort)
        masterController.signal.removeEventListener('abort', onAbort)
        entry.users--
        if (entry.users <= 0 && !entry.settled) {
          if (inflight.get(k) === entry) inflight.delete(k)
          entry.scope.abort()
        }
        fn(val)
      }
      const onAbort = () => finish(reject, createAbortError())
      signal?.addEventListener?.('abort', onAbort, { once: true })
      masterController.signal.addEventListener('abort', onAbort, { once: true })
      entry.promise.then(
        (v) => finish(resolve, v),
        (e) => finish(reject, e),
      )
      if (signal?.aborted || disposed) onAbort()
    })
  }

  function invalidateCache(prefix = '') {
    if (!prefix) {
      responseCache.clear()
      conditionalCache.clear()
      return
    }
    const p = String(prefix)
    for (const k of responseCache.keys()) if (k.startsWith(p)) responseCache.delete(k)
    for (const k of conditionalCache.keys()) if (k.startsWith(p)) conditionalCache.delete(k)
  }

  /**
   * Conditional ETag / Last-Modified + content-hash deduplicated fetch.
   * `transport(url, { headers, signal })` should return `{ ok, status, text, headers?, url? }`.
   */
  function fetchConditional(url, transport, { ttlMs = 0, force = false, signal = null, headers = {} } = {}) {
    const key = `cond:${url}`
    return dedupe(
      key,
      async (sharedSignal) => {
        const prev = conditionalCache.get(url)
        const reqHeaders = { ...headers }
        if (!force && prev) {
          if (prev.etag) reqHeaders['If-None-Match'] = prev.etag
          if (prev.lastModified) reqHeaders['If-Modified-Since'] = prev.lastModified
        }
        const res = await transport(url, { headers: reqHeaders, signal: sharedSignal })
        const now = nowFn()
        if (res && res.status === 304 && prev) {
          metrics.conditional304Hits++
          prev.fetchedAt = now
          return {
            ok: true,
            status: 304,
            text: prev.text,
            url: prev.url,
            headers: res.headers || prev.headers,
            notModified: true,
            unchanged: true,
            hash: prev.hash,
            fetchedAt: now,
          }
        }
        const text = typeof res?.text === 'string' ? res.text : ''
        const hash = fnv1a32(text)
        const unchanged = !!prev && prev.hash === hash && res?.ok === true
        if (unchanged) metrics.conditionalUnchangedHits++
        if (res?.ok) {
          const etag = readHeader(res.headers, 'etag') || (unchanged ? prev?.etag || '' : '')
          const lastModified = readHeader(res.headers, 'last-modified') || (unchanged ? prev?.lastModified || '' : '')
          evictOldest(conditionalCache)
          conditionalCache.set(url, {
            etag,
            lastModified,
            text,
            hash,
            url: res.url || url,
            headers: res.headers || {},
            fetchedAt: now,
          })
        }
        return {
          ok: !!res?.ok,
          status: Number(res?.status) || 0,
          text,
          url: res?.url || url,
          headers: res?.headers || {},
          notModified: false,
          unchanged,
          hash,
          fetchedAt: now,
        }
      },
      { ttlMs, force, signal },
    )
  }

  /* ── Lifecycle & Diagnostics ─────────────────────────────────────────── */

  function stats() {
    return {
      ...metrics,
      disposed,
      pendingFrames: frameTasks.size,
      pendingIdle: idleTasks.size,
      activeTimers: debounceTimers.size + intervalTimers.size,
      activeScopes: activeScopes.size,
      inflightCount: inflight.size,
      cacheSize: responseCache.size,
      conditionalCacheSize: conditionalCache.size,
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    parentSignal?.removeEventListener?.('abort', onParentAbort)
    if (frameHandle !== null) {
      if (frameUsesNative && nativeCaf) nativeCaf(frameHandle)
      else clearTimer(frameHandle)
      frameHandle = null
    }
    frameTasks.clear()
    if (idleHandle !== null) {
      if (idleUsesNative && nativeCic) nativeCic(idleHandle)
      else clearTimer(idleHandle)
      idleHandle = null
    }
    idleTasks.clear()
    for (const id of debounceTimers.values()) clearTimer(id)
    debounceTimers.clear()
    for (const id of intervalTimers.values()) clearInt(id)
    intervalTimers.clear()
    masterController.abort()
    for (const scope of Array.from(activeScopes)) scope.release()
    activeScopes.clear()
    namedScopes.clear()
    inflight.clear()
    responseCache.clear()
    conditionalCache.clear()
  }

  return {
    get signal() { return masterController.signal },
    get disposed() { return disposed },
    now: nowFn,
    scheduleFrame,
    cancelFrame,
    flushFrames,
    scheduleIdle,
    cancelIdle,
    flushIdle,
    debounce,
    cancelTimer,
    setInterval: setIntervalManaged,
    clearInterval: clearIntervalManaged,
    createScope,
    replaceScope,
    abortScope,
    dedupe,
    invalidateCache,
    fetchConditional,
    withTimeout,
    mapConcurrent,
    stats,
    dispose,
  }
}
