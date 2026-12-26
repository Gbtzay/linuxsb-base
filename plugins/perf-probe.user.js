// ==UserScript==
// @name         LSB·性能探针
// @namespace    https://linux.sb/
// @version      1.0.0
// @description  本机记录氢壳软跳、实时流巡检、时间轴慢帧的耗时。默认关闭。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'perf-probe', name: '性能探针', version: '1.0.0',
    description: '本机记录软跳 / 巡检 / 时间轴慢帧耗时，默认关闭',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['ui', 'storage', 'events'],
    config: { enabled: { type: 'switch', label: '记录卡顿', default: false } },
  }

  function setup(api) {
    const buf = []
    let timelineSec = -1, timelineN = 0, offRecord = () => {}, offSpan = () => {}

    function acceptSpan(span) {
      if (!span || typeof span.ms !== 'number' || !span.name) return false
      if (span.name !== 'timeline.update') return true
      if (span.ms < 8) return false
      const sec = Math.floor(Number(span.t || Date.now()) / 1000)
      if (sec !== timelineSec) { timelineSec = sec; timelineN = 0 }
      if (timelineN >= 2) return false
      timelineN += 1
      return true
    }

    function unbindRecording() { offRecord(); offRecord = () => {}; offSpan(); offSpan = () => {} }
    function bindRecording() {
      unbindRecording()
      if (!api.config().enabled) return
      offRecord = api.handle('perf-probe:record', () => {})
      offSpan = api.on('perf:span', (s) => {
        if (!acceptSpan(s)) return
        buf.push({ name: s.name, plugin: s.plugin, ms: s.ms, href: s.href, t: s.t })
        if (buf.length > 200) buf.shift()
      })
    }
    const dump = () => buf.map((x) => ({ ...x }))

    bindRecording()
    api.on('config:changed:perf-probe', bindRecording)
    api.onDispose(unbindRecording)

    api.ui.configTab({
      name: '性能探针', order: 90,
      render(host) {
        const on = !!api.config().enabled, rows = dump().slice().reverse()
        const slow = rows.reduce((a, b) => (!a || b.ms > a.ms ? b : a), null)
        const summary = document.createElement('div')
        summary.className = 'lsb-row-desc'; summary.style.margin = '10px 0'
        summary.textContent = !on ? '未开记录' : !rows.length ? '暂无' : `最慢 ${slow.name} ${slow.ms}ms · 共 ${rows.length} 条`
        const table = document.createElement('div')
        table.className = 'lsb-row-desc'; table.style.maxHeight = '240px'; table.style.overflow = 'auto'
        for (const r of rows) {
          const line = document.createElement('div')
          line.className = 'lsb-row'; line.textContent = `${Math.round(r.ms)}ms  ${r.name}  ${r.plugin || ''}  ${r.href || ''}`
          table.appendChild(line)
        }
        const copy = document.createElement('button')
        copy.className = 'lsb-btn'; copy.style.marginTop = '8px'; copy.textContent = '复制 JSON'
        copy.onclick = async () => {
          const text = JSON.stringify(dump(), null, 2)
          try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
            else { const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove() }
            api.ui.toast('已复制', { type: 'success' })
          } catch (e) { api.ui.toast('复制失败：' + (e?.message || e), { type: 'error' }) }
        }
        const clearBtn = document.createElement('button')
        clearBtn.className = 'lsb-btn'; clearBtn.style.marginLeft = '8px'; clearBtn.textContent = '清空'
        clearBtn.onclick = () => { buf.length = 0; api.ui.showTab('perf-probe') }
        host.append(summary, table, copy, clearBtn)
      },
    })

    api.handle('perf-probe:debug', () => ({
      dump, clear: () => { buf.length = 0 }, recording: () => api.hasHandler('perf-probe:record'),
      slowest: () => buf.reduce((a, b) => (!a || b.ms > a.ms ? b : a), null),
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
