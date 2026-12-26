// ==UserScript==
// @name         LSB·年度报告
// @namespace    https://linux.sb/
// @version      1.0.1
// @description  聚合积分趋势/签到日历/阅读记录/消息箱等本地数据，生成近一年图文报告，可导出 Markdown。各数据模块缺失时自动降级。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'annual-report', name: '年度报告', version: '1.0.1',
    description: '聚合全部本地数据出一份「我的 linux.sb 这一年」',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
  }
  const DAYS = 365

  function setup(api) {
    let lastMd = null
    const today = () => { const x = new Date(), p = (n) => String(n).padStart(2, '0'); return x.getFullYear() + p(x.getMonth() + 1) + p(x.getDate()) }

    async function collect() {
      const since = Date.now() - DAYS * 864e5
      const safe = async (label, fn) => { try { return { label, value: await fn() } } catch { return { label, value: null } } }
      const [points, checkin, reading, inbox, hits, archive] = await Promise.all([
        safe('积分趋势', () => api.request('points-ledger:series', { days: DAYS })),
        safe('签到日历', () => api.request('checkin-calendar:debug')),
        safe('断点续读', () => api.request('resume-reading:debug')),
        safe('未读哨兵', () => api.request('unread-sentinel:debug')),
        safe('机会监控', () => api.request('forum-watch:debug')),
        safe('个人存档', () => api.request('my-archive:summary')),
      ])

      let pointsStats = null
      if (points.value?.length >= 2) {
        const s = points.value, first = s[0], lastP = s[s.length - 1], peak = s.reduce((m, x) => (x.p > m.p ? x : m), first)
        pointsStats = { start: first.p, end: lastP.p, delta: lastP.p - first.p, peak: peak.p, snapshots: s.length, spark: s.map((x) => x.p) }
      }
      let checkinStats = null
      if (checkin.value) {
        const recs = checkin.value.recs(), okDays = Object.keys(recs).filter((k) => recs[k].s === 'ok')
        checkinStats = { totalOk: okDays.length, windowOk: okDays.filter((k) => new Date(k + 'T12:00:00').getTime() >= since).length, streak: checkin.value.streak() }
      }
      let readingStats = null
      if (reading.value) {
        const list = Object.entries(reading.value.all()).map(([id, r]) => ({ id: Number(id), title: r.title, f: r.f, ts: r.ts })).sort((a, b) => b.ts - a.ts)
        readingStats = { count: list.length, recent: list.slice(0, 3) }
      }

      return {
        since,
        sections: [
          { key: 'points', label: '📈 积分轨迹', ok: !!pointsStats, stats: pointsStats, raw: null },
          { key: 'checkin', label: '✅ 签到', ok: !!checkinStats, stats: checkinStats, raw: null },
          { key: 'reading', label: '📖 阅读足迹', ok: !!readingStats, stats: readingStats, raw: null },
          { key: 'inbox', label: '🔔 消息箱动态', ok: !!inbox.value, stats: inbox.value ? { count: inbox.value.inbox().length } : null, raw: null },
          { key: 'hits', label: '🎯 机会命中', ok: !!hits.value, stats: hits.value ? { count: hits.value.hits().length } : null, raw: null },
          { key: 'archive', label: '🗄 个人存档', ok: !!archive.value, stats: archive.value, raw: null },
        ],
      }
    }

    function verdict(points, checkin) {
      const out = []
      if (points?.delta) out.push(points.delta > 0 ? `这一年净赚 ${points.delta} 分，攒饼能力在线。` : `这一年净亏 ${Math.abs(points.delta)} 分，消费需节制。`)
      if (checkin?.streak >= 7) out.push(`连续签到 ${checkin.streak} 天，毅力可嘉。`)
      return out
    }

    function renderHtml(data) {
      const s = Object.fromEntries(data.sections.map((x) => [x.key, x]))
      const row = (l, v, m) => `<div class="lsb-row"><span>${l}</span><strong style="margin-left:auto;${m ? 'color:var(--text-muted,#888);font-weight:400' : ''}">${v}</strong></div>`
      let html = '<h3 style="margin:10px 0 4px">📈 积分轨迹</h3>'
      if (s.points.ok) {
        const st = s.points.stats
        html += row('区间变化', `${st.start} → ${st.end}`) + row('净增减', `${st.delta > 0 ? '+' : ''}${st.delta}`) + row('期间峰值', String(st.peak)) + row('快照次数', String(st.snapshots))
        if (st.spark.length > 1) {
          const min = Math.min(...st.spark), span = Math.max(...st.spark) - min || 1
          const pts = st.spark.map((v, i) => `${(i / (st.spark.length - 1)) * 300},${30 - ((v - min) / span) * 26}`).join(' ')
          html += `<svg width="300" height="34" style="margin-top:4px"><polyline points="${pts}" fill="none" stroke="var(--brand,#5eaaa0)" stroke-width="2"/></svg>`
        }
      } else html += '<div class="lsb-empty">安装「积分趋势」并产生快照后解锁。</div>'

      html += '<h3 style="margin:14px 0 4px">✅ 签到</h3>' + (s.checkin.ok
        ? row('累计签到', `${s.checkin.stats.totalOk} 天`) + row('近一年', `${s.checkin.stats.windowOk} 天`) + row('当前连击', `${s.checkin.stats.streak} 天`)
        : '<div class="lsb-empty">安装「签到日历」后解锁。</div>')

      html += '<h3 style="margin:14px 0 4px">📖 阅读足迹</h3>' + (s.reading.ok
        ? row('追踪帖子', `${s.reading.stats.count} 帖`) + (s.reading.stats.recent.length ? `<div class="lsb-row-desc" style="margin-top:4px">最近在读：${s.reading.stats.recent.map((x) => api.util.esc(x.title || '#' + x.id)).join('、')}</div>` : '')
        : '<div class="lsb-empty">安装「断点续读」后解锁。</div>')

      for (const k of ['inbox', 'hits']) {
        html += `<h3 style="margin:14px 0 4px">${s[k].label}</h3>` + (s[k].ok ? row('数值', String(s[k].stats.count ?? (s[k].stats.online ? '在线' : '离线'))) : '<div class="lsb-empty">对应模块未安装或无数据。</div>')
      }
      html += '<h3 style="margin:14px 0 4px">🗄 个人存档</h3>' + (s.archive.ok ? row('主题 / 回帖', `${s.archive.stats.topicCount} / ${s.archive.stats.replyCount}`) : '<div class="lsb-empty">安装「个人存档」后解锁。</div>')
      const v = verdict(s.points.ok ? s.points.stats : null, s.checkin.ok ? s.checkin.stats : null)
      if (v.length) html += `<div class="lsb-row" style="border:0;margin-top:10px"><em>${v.map(api.util.esc).join(' ')}</em></div>`
      return html
    }

    function buildMd(data) {
      const s = Object.fromEntries(data.sections.map((x) => [x.key, x]))
      const L = ['# 我的 linux.sb 这一年', '', `- 统计窗口：近 ${DAYS} 天`, `- 生成时间：${new Date().toLocaleString('zh-CN')}`, '', '## 📈 积分轨迹']
      if (s.points.ok) {
        L.push(`- ${s.points.stats.start} → ${s.points.stats.end}（净增减 **${s.points.stats.delta > 0 ? '+' : ''}${s.points.stats.delta}**）`, `- 期间峰值 ${s.points.stats.peak} · 快照 ${s.points.stats.snapshots} 次`)
      } else L.push('- （无数据）')
      L.push('', '## ✅ 签到', s.checkin.ok ? `- 累计 ${s.checkin.stats.totalOk} 天 · 近一年 ${s.checkin.stats.windowOk} 天 · 连击 ${s.checkin.stats.streak} 天` : '- （无数据）', '', '## 📖 阅读足迹')
      if (s.reading.ok) {
        L.push(`- 追踪 ${s.reading.stats.count} 帖`)
        for (const x of s.reading.stats.recent) L.push(`  - [${x.title || '#' + x.id}](${api.routes.topic(x.id)})`)
      } else L.push('- （无数据）')
      for (const [k, label] of [['inbox', '消息箱'], ['hits', '机会命中']]) L.push('', `## ${label}`, s[k].ok ? '- 有记录' : '- （无数据）')
      L.push('', '## 🗄 个人存档', s.archive.ok ? `- 主题 ${s.archive.stats.topicCount} · 回帖 ${s.archive.stats.replyCount}` : '- （无数据）')
      return L.join('\n')
    }

    api.ui.tab({
      name: '年度报告', order: 70,
      render(host) {
        host.innerHTML = '<div class="lsb-empty">汇总中…</div>'
        collect().then((data) => {
          host.innerHTML = `<div class="lsb-cal-head"><strong>我的 linux.sb 这一年</strong><span class="lsb-row-desc">窗口：近 ${DAYS} 天</span></div>${renderHtml(data)}`
          const bar = document.createElement('div'), md = document.createElement('button')
          bar.className = 'lsb-actions'; bar.style.border = '0'
          md.className = 'lsb-btn is-primary'; md.textContent = '⬇ 导出 Markdown'
          md.onclick = () => {
            lastMd = buildMd(data)
            try {
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([lastMd], { type: 'text/markdown' }))
              a.download = `linuxsb-year-report-${today()}.md`; a.click()
              setTimeout(() => URL.revokeObjectURL(a.href), 4000)
            } catch { api.ui.toast('下载失败，可用调试接口取文本', { type: 'error' }) }
          }
          bar.appendChild(md); host.appendChild(bar)
        })
      },
    })

    api.handle('annual-report:debug', () => ({ collect, buildMd: async () => (lastMd = buildMd(await collect())), lastMd: () => lastMd }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
