// ==UserScript==
// @name         LSB·饼友备注与过滤
// @namespace    https://linux.sb/
// @version      1.0.1
// @description  本地保存饼友备注，并按关键词折叠列表标题或帖子正文。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'
  const manifest = {
    id: 'social-tools', name: '饼友备注与过滤', version: '1.0.1', description: '本地保存饼友备注，并按关键词折叠列表标题或帖子正文。',
    author: 'you', requires: { base: '^2.4.17' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      notes: { type: 'switch', label: '显示饼友备注按钮', default: true },
      keywords: { type: 'textarea', label: '折叠关键词（每行一项）', default: '' },
      bodies: { type: 'switch', label: '同时检查正文', default: false },
    },
  }

  function setup(api) {
    const authorSelector = '.post-author[href], .post-meta a[href], a.avatar-profile-link[href]'
    const targetSelector = '.post-content, li.post-item:not(.post-entry) .post-title'
    const noteNodes = new Map(), filters = new Map()
    let opened = new WeakSet()
    const uidOf = (anchor) => {
      try {
        const url = new URL(anchor.href)
        return url.origin === location.origin ? url.pathname.match(/^\/user\/([1-9]\d*)\/?$/)?.[1] : null
      } catch { return null }
    }
    const owner = () => /^[1-9]\d*$/.test(String(api.me?.uid ?? '')) ? String(api.me.uid) : ''
    const noteKey = (account, uid) => 'note:' + account + ':' + uid
    // A list row normally has two links to its author: avatar and username.
    // Only mount one note by the name; never mount it inside the fixed avatar box.
    function noteAnchor(anchor) {
      const row = anchor.closest('li.post-item')
      if (!row) return anchor
      const named = row.querySelector('a.post-author[href]')
      if (named && uidOf(named)) return named
      const avatar = row.querySelector('a.avatar-profile-link[href]')
      const avatarUid = avatar && uidOf(avatar)
      const meta = [...row.querySelectorAll('.post-meta a[href]')].filter((a) => uidOf(a))
      if (avatarUid) return meta.find((a) => uidOf(a) === avatarUid) || avatar
      return meta[0] || null
    }
    function mountNote(anchor, button) {
      if (anchor.matches('a.avatar-profile-link')) {
        const row = anchor.closest('li.post-item')
        const host = row?.querySelector('.post-meta') || row?.querySelector('.post-title-row') || row?.querySelector('.post-body')
        if (!host) return false
        host.append(button)
      } else anchor.after(button)
      return true
    }
    function note(anchor, config) {
      const uid = uidOf(anchor), account = owner()
      if (!config.notes || !anchor.isConnected || !uid || !account || uid === account || noteAnchor(anchor) !== anchor) {
        noteNodes.get(anchor)?.remove(); noteNodes.delete(anchor); return
      }
      let btn = noteNodes.get(anchor)
      if (!btn) {
        btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'lsb-social-button lsb-social-note'
        btn.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation()
          const currentAccount = owner(), currentUid = uidOf(anchor)
          if (!currentAccount || !currentUid || !api.config().notes) return
          const key = noteKey(currentAccount, currentUid)
          const value = window.prompt('私有备注 · 留空可清除', api.store.get(key, ''))
          if (value === null) return
          if (value.trim()) api.store.set(key, value.trim().slice(0, 200))
          else api.store.del(key)
          refresh()
        })
        if (!mountNote(anchor, btn)) return
        noteNodes.set(anchor, btn)
      }
      const label = api.store.get(noteKey(account, uid), '')
      const display = label ? '备注：' + label : '备注'
      if (btn.textContent !== display) btn.textContent = display
      btn.title = '编辑这位饼友的本地私有备注'
    }
    function clearFilter(el) {
      filters.get(el)?.button.remove()
      filters.delete(el)
      el.classList.remove('lsb-social-collapsed')
    }
    function screen(el, config, words) {
      if (!el.isConnected || opened.has(el) || (el.matches('.post-content') && !config.bodies)) return clearFilter(el)
      const content = el.textContent.toLocaleLowerCase()
      const keyword = words.find((word) => content.includes(word))
      if (!keyword) return clearFilter(el)
      let entry = filters.get(el)
      if (!entry) {
        const button = document.createElement('button')
        button.type = 'button'; button.className = 'lsb-social-button'
        button.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation()
          opened.add(el); clearFilter(el)
        })
        el.before(button)
        entry = { button }; filters.set(el, entry)
      }
      const label = '已折叠：' + keyword + '（点击临时显示）'
      if (entry.button.textContent !== label) entry.button.textContent = label
      el.classList.add('lsb-social-collapsed')
    }
    const wordsFor = (config) => String(config.keywords || '').split(/\r?\n/).map((word) => word.trim().toLocaleLowerCase()).filter(Boolean).slice(0, 80)
    function refresh() {
      const config = api.config(), words = wordsFor(config)
      for (const [el, btn] of noteNodes) if (!el.isConnected || !config.notes || !owner() || !uidOf(el) || noteAnchor(el) !== el || !btn.isConnected) {
        btn.remove(); noteNodes.delete(el)
      }
      for (const el of filters.keys()) if (!el.isConnected) clearFilter(el)
      document.querySelectorAll(authorSelector).forEach((el) => note(el, config))
      document.querySelectorAll(targetSelector).forEach((el) => screen(el, config, words))
    }
    api.ui.style('.lsb-social-button{font:inherit;color:inherit;margin-inline:4px;max-width:22ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lsb-social-note{display:inline-block;vertical-align:middle;font-size:.82em;line-height:1.25;padding:1px 4px;max-width:14ch;margin:0 3px;border:1px solid var(--line,#bbb);border-radius:4px;background:transparent;cursor:pointer;flex:0 0 auto;min-width:0}.lsb-social-collapsed{display:none!important}')
    api.ui.configTab({ order: 42 })
    api.dom.each(authorSelector, (el) => note(el, api.config()))
    api.dom.each(targetSelector, (el) => { const config = api.config(); screen(el, config, wordsFor(config)) })
    api.on('route:changed', () => { opened = new WeakSet(); refresh() })
    api.on('config:changed:social-tools', () => { opened = new WeakSet(); refresh() })
    api.onDispose(() => {
      for (const btn of noteNodes.values()) btn.remove()
      noteNodes.clear()
      for (const el of filters.keys()) clearFilter(el)
    })
    refresh()
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB?.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
