// ==UserScript==
// @name         LSB·高频发言标记（示例插件：服务消费方）
// @namespace    https://linux.sb/
// @version      1.0.1
// @description  依赖「楼层统计」插件，给刷屏作者加标记。演示插件间依赖与 RPC 调用。需要先安装 LINUX.SB 基座。
// @author       linuxsb-base
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'hot-floor-badge', name: '高频发言标记', version: '1.0.1',
    description: '给楼层数达到阈值的作者在每层加 🔥 标记', author: 'you',
    requires: { base: '^0.1.0', plugins: { 'floor-stats': '^1.0.0' } },
    permissions: ['read', 'storage', 'ui', 'events'], pages: ['topic'],
    config: { threshold: { type: 'number', label: '多少楼以上算高频', default: 5 } },
  }

  function setup(api) {
    let alive = true
    const hot = new Set(), uidCache = new WeakMap()
    const uidOf = (li) => {
      const c = uidCache.get(li)
      if (c !== undefined) return c
      let uid = api.snapshot?._postByEl?.get(li)?.authorId || 0
      if (!uid) {
        const links = li.getElementsByTagName('a')
        for (let i = 0; i < links.length; i++) {
          const href = links[i].getAttribute('href')
          if (href && href.startsWith('/user/')) { uid = Number((href.match(/\/user\/(\d+)/) || [])[1] || 0); break }
        }
      }
      if (uid) uidCache.set(li, uid)
      return uid
    }

    function apply() {
      if (!alive) return
      api.dom.posts().forEach((li) => {
        const uid = uidOf(li)
        let badge = li.getElementsByClassName('lsb-hot-badge')[0] || null
        if (uid && hot.has(uid)) {
          if (!badge) {
            badge = document.createElement('span')
            badge.className = 'lsb-badge lsb-hot-badge'
            badge.title = `该作者在本帖发言 ≥ 阈值（共 ${api.plugin('floor-stats').countOf(uid)} 楼）`
            badge.textContent = '🔥 高频'
            const nameEl = li.getElementsByClassName('post-user-group')[0]
            ;(nameEl?.parentElement || li).appendChild(badge)
          }
        } else badge?.remove()
      })
    }

    async function refresh() {
      if (!alive) return
      const threshold = api.config().threshold || 5
      const summary = await api.request('floorstats:summary')
      if (!alive) return
      hot.clear()
      for (const a of summary.authors) if (a.n >= threshold) hot.add(a.uid)
      apply()
      api.log(`高频作者 ${hot.size} 人（阈值 ${threshold}）`)
    }

    api.ui.style('.lsb-hot-badge{background:var(--warning-soft,#3a2a14)!important;color:var(--warning,#d4a05a)!important}')
    refresh()
    api.on('topic:posts-added', () => refresh())
    api.onDispose(() => { alive = false })
    api.ui.configTab({ name: '高频标记', order: 54 })
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
