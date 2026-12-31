/* ══════════════ 套件中心（suite-core） ══════════════ */
;(function () {
  'use strict'
  const manifest = {
    id: 'suite', name: '重装套件', version: '2.0.100',
    description: '全家桶总览：各模块状态卡片、快捷开关、跨模块关键指标',
    author: 'you', requires: { base: '^2.4.1' }, permissions: ['read', 'ui', 'events'],
  }
  const MEMBERS = __SUITE_MEMBERS__
  const ERROR_KINDS = ['module-error', 'plugin-error', 'uncaught', 'rejection']
  const STATE_LABELS = { active: '运行中', disabled: '已停用', error: '出错', skipped: '本页不适用', registered: '等待依赖' }

  function setup(api) {
    const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
    const today = () => { const x = new Date(), p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}` }

    async function statLines(cachedErrors = null) {
      const jobs = [
        ['⚠ 错误(7天)', () => {
          const cutoff = Date.now() - 7 * 864e5, list = cachedErrors || (W.LSB.errors ? W.LSB.errors() : [])
          let n = 0
          for (const e of list) if (ERROR_KINDS.includes(e.kind) && e.t > cutoff) n += e.n || 1
          return Promise.resolve(n + ' 条')
        }],
        ['📖 阅读记录', () => api.request('resume-reading:debug').then((d) => Object.keys(d.all()).length + ' 帖'), 'resume-reading'],
        ['✅ 今日签到', () => api.request('checkin-calendar:debug').then((d) => (d.recs()[today()]?.s === 'ok' ? '已签 · 连击 ' + d.streak() : d.streak() + ' 天连击待续')), 'checkin-calendar'],
        ['📈 积分快照', () => api.request('points-ledger:series', { days: 7 }).then((s) => (s.length ? '最新 ' + s[s.length - 1].p + ' 分 / ' + s.length + ' 点' : '暂无')), 'points-ledger'],
        ['🔔 消息箱', () => api.request('unread-sentinel:debug').then((d) => d.inbox().length + ' 条动态'), 'unread-sentinel'],
        ['🎯 机会命中', () => api.request('forum-watch:debug').then((d) => d.hits().length + ' 条'), 'forum-watch'],
        ['卡顿记录', () => api.request('perf-probe:debug').then((d) => { const s = d.slowest(); return s ? `最慢 ${s.ms}ms ${s.name}` : '未开记录' }).catch(() => '未开记录'), 'perf-probe'],
      ]
      return Promise.all(jobs.filter((j) => !j[2] || MEMBERS.includes(j[2])).map(async ([label, fn]) => {
        try { return { label, value: await fn() } } catch { return { label, value: '—' } }
      }))
    }

    api.ui.tab({
      name: '套件总览', order: -1,
      render(host) {
        host.innerHTML = '<div class="lsb-row-desc" style="margin-bottom:6px">开关即时改写注册表，刷新页面后完全应用。</div>'
        const grid = document.createElement('div')
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;margin-bottom:14px'
        host.appendChild(grid)

        let pluginStateById = new Map()
        function renderCards() {
          const byId = new Map(W.LSB.info().plugins.map((p) => [p.id, p]))
          const errBy = {}
          let errorsList = []
          try {
            errorsList = W.LSB.errors ? W.LSB.errors() : []
            const cutoff = Date.now() - 7 * 864e5
            for (const e of errorsList) if ((e.kind === 'module-error' || e.kind === 'plugin-error') && e.t >= cutoff) errBy[e.id] = (errBy[e.id] || 0) + (e.n || 1)
          } catch { /* ignore */ }
          pluginStateById = new Map()
          grid.innerHTML = MEMBERS.map((id) => {
            const p = byId.get(id)
            if (!p) return ''
            pluginStateById.set(id, p.state)
            const cls = p.state === 'active' ? ' is-on' : p.state === 'error' ? ' is-err' : ''
            return `<div class="lsb-suite-card"><div class="lsb-row-name">${api.util.esc(p.name)}<span class="lsb-badge">v${api.util.esc(p.version)}</span>${errBy[id] ? `<span class="lsb-badge is-err">⚠${errBy[id]}</span>` : ''}<span class="lsb-badge${cls}">${STATE_LABELS[p.state] || ''}</span></div><div class="lsb-row-desc">${api.util.esc(p.description || p.id)}</div><button type="button" class="lsb-btn" data-suite-toggle="${api.util.esc(id)}">${p.state === 'disabled' ? '启用' : '停用'}</button></div>`
          }).join('')
          return errorsList
        }
        grid.addEventListener('click', (e) => {
          const btn = e.target?.closest?.('[data-suite-toggle]')
          if (!btn || !grid.contains(btn)) return
          const id = btn.getAttribute('data-suite-toggle')
          if (pluginStateById.get(id) === 'disabled') W.LSB.enable(id)
          else W.LSB.disable(id)
          renderCards()
        })
        const initialErrors = renderCards()
        const statBox = document.createElement('div')
        statBox.className = 'lsb-row-desc'; statBox.textContent = '指标汇总中…'
        host.appendChild(statBox)
        statLines(initialErrors).then((rows) => {
          statBox.innerHTML = '<div style="margin:4px 0 6px;font-weight:600">关键指标</div>' +
            rows.map((r) => `<div class="lsb-row"><span>${r.label}</span><strong style="margin-left:auto">${api.util.esc(String(r.value))}</strong></div>`).join('')
        })
      },
    })

    api.ui.style('.lsb-suite-card{border:1px solid var(--line,#ddd);border-radius:8px;padding:9px 11px;display:flex;flex-direction:column;gap:6px;background:var(--bg,#fafafa)}.lsb-suite-card .lsb-btn{align-self:flex-start}')
    return {}
  }

  const w0 = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w0.LSB && w0.LSB.register) w0.LSB.register(manifest, setup)
  else ;(w0.LSB_PLUGINS = w0.LSB_PLUGINS || []).push({ manifest, setup })
})()
