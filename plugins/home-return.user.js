// ==UserScript==
// @name         LSB·首页回位
// @namespace    https://linux.sb/
// @version      1.0.2
// @description  首页点进帖子时记下位置；回首页滚回那条帖，成功一次后丢掉记录。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const KEY = 'lsb_base:home-return:target', MAX_PAGES = 20
  const manifest = {
    id: 'home-return', name: '首页回位', version: '1.0.2',
    description: '回首页时滚到上次点进的那条帖；回成功一次后刷新不再跳',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: { enabled: { type: 'switch', label: '回首页时回到上次点进的帖', default: true } },
  }

  function setup(api) {
    let cfg = api.config(), scheduled = 0, inflight = null, restoreGen = 0, activeAbort = null, disposed = false
    const watches = new Set()
    api.on('config:changed:home-return', () => { cfg = api.config(); if (!cfg.enabled) cancelRestore() })

    const topicIdFrom = (href) => Number(String(href || '').match(/\/topic\/(\d+)/)?.[1] || 0)
    const onHome = () => { try { return api.parse.detectPage(location).type === 'home' } catch { return api.page.type === 'home' } }
    const read = () => {
      try { const r = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return r && Number.isFinite(r.tid) && r.tid > 0 ? r : null }
      catch { return null }
    }
    const write = (tid, offset) => { try { sessionStorage.setItem(KEY, JSON.stringify({ tid, offset, ts: Date.now() })) } catch { /* ignore */ } }
    const clear = () => { try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } }
    function findHomeListUl() {
      for (const ul of document.querySelectorAll(api.sel.listUl)) {
        if (ul.classList.contains('topic-post-list') || ul.classList.contains('node-node-list')) continue
        if (ul.querySelector('li.post-entry')) continue
        return ul
      }
      return null
    }
    const findItem = (tid, scope = findHomeListUl()) =>
      scope ? [...scope.querySelectorAll(':scope > li.post-item')].find((li) => !li.classList.contains('post-entry') && topicIdFrom(li.querySelector('a.post-title')?.getAttribute('href')) === tid) || null : null

    function cancelRestore() {
      restoreGen += 1
      if (scheduled) { window.clearTimeout(scheduled); scheduled = 0 }
      if (activeAbort) { try { activeAbort.abort() } catch { /* ignore */ } activeAbort = null }
    }

    function isHomeContext(gen, startHref, targetUl) {
      return !disposed && cfg.enabled && gen === restoreGen && onHome() && location.href === startHref
        && !!targetUl?.isConnected && !targetUl.classList.contains('topic-post-list')
        && !targetUl.querySelector('li.post-entry') && findHomeListUl() === targetUl
    }

    function applyScroll(li, offset) {
      const y = Math.max(0, li.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - (Number.isFinite(offset) ? offset : 0))
      try { window.scrollTo(0, y) } catch { /* jsdom */ }
    }

    async function loadNext(page, ctx) {
      if (!isHomeContext(ctx.gen, ctx.startHref, ctx.ul)) return 0
      const url = new URL(ctx.startHref)
      url.searchParams.set('p', String(page))
      const opts = ctx.signal ? { signal: ctx.signal } : undefined
      const doc = await api.net.doc(`${url.pathname}${url.search}`, opts)
      if (!isHomeContext(ctx.gen, ctx.startHref, ctx.ul)) return 0
      const ul = ctx.ul
      const seen = new Set([...ul.querySelectorAll(':scope > li.post-item')].map((li) => topicIdFrom(li.querySelector('a.post-title')?.getAttribute('href'))))
      let added = 0
      for (const li of doc.querySelectorAll(api.sel.listItems)) {
        const id = topicIdFrom(li.querySelector('a.post-title')?.getAttribute('href'))
        if (!id || seen.has(id)) continue
        seen.add(id); ul.appendChild(document.importNode(li, true)); added += 1
      }
      return added
    }

    async function restore() {
      if (disposed || !cfg.enabled || !onHome()) return false
      const rec = read()
      if (!rec) return false
      const ul = findHomeListUl()
      if (!ul) return false
      const gen = ++restoreGen
      if (activeAbort) { try { activeAbort.abort() } catch { /* ignore */ } activeAbort = null }
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      activeAbort = controller
      const startHref = location.href
      const ctx = { gen, startHref, ul, signal: controller?.signal }
      try {
        let el = findItem(rec.tid, ul)
        if (!el) {
          let page = Number(api.page.page) || 1
          for (let i = 0; i < MAX_PAGES; i++) {
            if (!isHomeContext(gen, startHref, ul)) return false
            let added = 0
            try { added = await loadNext(++page, ctx) } catch { break }
            if (!isHomeContext(gen, startHref, ul)) return false
            el = findItem(rec.tid, ul)
            if (el || !added) break
          }
        }
        if (!el || !isHomeContext(gen, startHref, ul)) return false
        applyScroll(el, rec.offset); clear()
        return true
      } finally {
        if (activeAbort === controller) activeAbort = null
      }
    }

    function scheduleRestore() {
      if (disposed || !cfg.enabled || !onHome()) { cancelRestore(); return }
      window.clearTimeout(scheduled)
      scheduled = window.setTimeout(() => {
        scheduled = 0
        if (!onHome() || !cfg.enabled || disposed) return
        if (!inflight) inflight = restore().finally(() => { inflight = null })
      }, 50)
    }

    function watchHomeArrival() {
      const from = location.href
      let n = 0
      const iv = window.setInterval(() => {
        n += 1
        if (onHome() && location.href !== from) { window.clearInterval(iv); watches.delete(iv); scheduleRestore() }
        else if (n >= 40) { window.clearInterval(iv); watches.delete(iv) }
      }, 20)
      watches.add(iv)
    }

    function onClick(e) {
      if (e.button !== 0) return
      const a = e.target?.closest?.('a[href]')
      if (!a || (a.target && a.target !== '_self')) return
      try { if (cfg.enabled && api.parse.detectPage(new URL(a.href, location.href)).type === 'home' && !onHome()) watchHomeArrival() } catch { /* ignore */ }
      if (!cfg.enabled || !onHome()) return
      const title = a.closest('a.post-title'), li = title?.closest('li.post-item')
      if (!li?.parentElement?.matches?.('ul.post-list') || li.parentElement.classList.contains('topic-post-list')) return
      const tid = topicIdFrom(title.getAttribute('href'))
      if (tid) { cancelRestore(); write(tid, li.getBoundingClientRect().top) }
    }

    document.addEventListener('click', onClick, true)
    window.addEventListener('pageshow', scheduleRestore)
    window.addEventListener('popstate', scheduleRestore)
    api.on('route:changed', scheduleRestore)
    api.onDispose(() => {
      disposed = true
      cancelRestore()
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('pageshow', scheduleRestore)
      window.removeEventListener('popstate', scheduleRestore)
      for (const iv of watches) window.clearInterval(iv); watches.clear()
    })

    api.handle('home-return:debug', () => ({ peek: read, find: (tid) => !!findItem(Number(tid)), restore }))
    scheduleRestore()
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
