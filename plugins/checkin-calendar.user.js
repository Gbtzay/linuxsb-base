// ==UserScript==
// @name         LSB·签到日历
// @namespace    https://linux.sb/
// @version      1.0.4
// @description  本地签到日历：自动探测每日签到状态、连击统计、月视图；支持一键签今天（原生无法补签，历史仅从安装日起记录）。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'checkin-calendar', name: '签到日历', version: '1.0.4',
    description: '签到状态日历 + 连击统计 + 一键签今天',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events', 'write'],
    config: {
      remind: { type: 'switch', label: '未签到时提醒', default: true },
      harvest: { type: 'switch', label: '从签到页收割历史日期', default: true },
      autoProbe: { type: 'switch', label: '每天首次浏览自动探测', default: true },
    },
  }

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:checkin-calendar', () => { cfg = api.config() })

    const p2 = (n) => String(n).padStart(2, '0')
    const dkey = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
    const today = () => dkey()
    const recsGet = () => api.store.get('recs', {}) || {}
    function setDay(key, s) { const r = recsGet(); r[key] = { s, t: Date.now() }; api.store.set('recs', r) }

    let status = null, formInfo = null, viewOffset = 0

    function detect(doc) {
      if (/已签到|今日已签|明日再来/.test(doc.body?.textContent || '')) return 'ok'
      const f = [...doc.querySelectorAll('form')].find((el) => /checkin/i.test(el.getAttribute('action') || ''))
      if (!f) return 'unknown'
      formInfo = {
        action: f.getAttribute('action') || '/daily_checkin',
        fields: [...f.querySelectorAll('input[name]')].map((i) => ({ name: i.getAttribute('name'), value: i.value })),
      }
      return 'open'
    }

    function harvestHistory(doc) {
      const found = [], seen = new Set(), now = Date.now(), td = today()
      for (const m of (doc.body?.textContent || '').matchAll(/(20\d{2})-(\d{2})-(\d{2})/g)) {
        const key = `${m[1]}-${m[2]}-${m[3]}`, t = new Date(key + 'T12:00:00').getTime()
        if (Number.isNaN(t) || t > now || now - t > 366 * 864e5 || key === td || seen.has(key)) continue
        seen.add(key); found.push(key)
      }
      return found
    }

    async function probe(force = false) {
      if (!force && status) return status
      const doc = await api.net.doc('/daily_checkin')
      status = detect(doc)
      setDay(today(), status)
      if (cfg.harvest) for (const k of harvestHistory(doc)) setDay(k, 'ok')
      if (status === 'open' && cfg.remind) api.ui.toast('今天还没签到', { title: '签到日历' })
      return status
    }

    if (cfg.autoProbe && api.store.get('probedDay', '') !== today()) {
      probe().then(() => api.store.set('probedDay', today())).catch(() => {})
    }

    async function doCheckin(skipConfirm = false, { detailed = false } = {}) {
      if (!skipConfirm && !(await api.ui.confirm('提交今天的签到？'))) return false
      if (!formInfo) await probe(true)
      if (status === 'ok' || /已签到|今日已签/.test(document.body?.textContent || '')) {
        setDay(today(), 'ok'); api.ui.toast('今天已经签过啦', { title: '签到日历' })
        return { done: false, reason: 'already-signed' }
      }
      if (!formInfo) throw new Error('未找到签到表单（页面结构可能变化）')
      const fd = new FormData()
      for (const f of formInfo.fields) fd.append(f.name, f.value)
      let res
      try { res = await api.net.raw(formInfo.action, { method: 'POST', body: fd, headers: { 'x-requested-with': 'XMLHttpRequest' } }) }
      catch {
        api.ui.toast('签到结果未知，请检查站点状态', { type: 'error' })
        return { done: false, reason: 'unknown', outcome: 'unknown', status: 0, message: '签到请求未收到可判定结果' }
      }
      const outcome = api.net.classifyWrite(res, { actionPath: formInfo.action })
      if (outcome.outcome !== 'success') {
        api.ui.toast('签到失败 HTTP ' + res.status, { type: 'error' })
        return { done: false, reason: outcome.outcome === 'failure' ? `http-${outcome.status || 'error'}` : 'unknown', outcome: outcome.outcome, status: outcome.status, ...(outcome.message ? { message: outcome.message } : {}) }
      }
      status = 'ok'; setDay(today(), 'ok'); api.ui.toast('签到完成', { type: 'success' })
      return detailed ? { done: true, outcome: 'success', status: outcome.status, ...(outcome.message ? { message: outcome.message } : {}) } : true
    }

    function streak() {
      const r = recsGet(), d = new Date()
      let n = 0
      if (r[dkey(d)]?.s !== 'ok') d.setDate(d.getDate() - 1)
      while (r[dkey(d)]?.s === 'ok') { n++; d.setDate(d.getDate() - 1) }
      return n
    }
    function monthCount(offset = 0) {
      const now = new Date(), pre = dkey(new Date(now.getFullYear(), now.getMonth() + offset, 1)).slice(0, 7), r = recsGet()
      return Object.keys(r).filter((k) => k.startsWith(pre) && r[k].s === 'ok').length
    }

    const rerender = (host) => { host.innerHTML = ''; api.ui.showTab('checkin-calendar') }
    api.ui.tab({
      name: '签到日历', order: 64,
      render(host) {
        const base = new Date(), view = new Date(base.getFullYear(), base.getMonth() + viewOffset, 1)
        const ym = dkey(view).slice(0, 7), firstDow = view.getDay()
        const daysIn = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate(), r = recsGet(), tdSt = r[today()]?.s
        let cells = '<span class="lsb-cal-cell is-empty"></span>'.repeat(firstDow)
        for (let d = 1; d <= daysIn; d++) {
          const key = `${ym}-${p2(d)}`, st = r[key]?.s
          cells += `<span class="lsb-cal-cell${st === 'ok' ? ' is-ok' : st === 'open' ? ' is-miss' : ' is-none'}" title="${key}">${d}</span>`
        }
        host.innerHTML =
          `<div class="lsb-cal-head"><button class="lsb-btn" data-prev>‹</button><strong>${ym}</strong><button class="lsb-btn" data-next>›</button>` +
          `<span class="lsb-row-desc" style="margin-left:auto">本月 ${monthCount(viewOffset)} 天 · 连击 ${streak()} 天 · 今日：${tdSt === 'ok' ? '已签' : tdSt === 'open' ? '未签' : '未知'}</span></div>` +
          `<div class="lsb-cal-grid">${'日一二三四五六'.split('').map((x) => `<span class="lsb-cal-dow">${x}</span>`).join('')}${cells}</div>` +
          `<div class="lsb-actions" style="border:0;padding:10px 0 0"><button class="lsb-btn" data-probe>重新探测</button><button class="lsb-btn is-primary" data-go>${tdSt === 'ok' ? '今日已签' : '立即签到'}</button></div>`
        host.querySelector('[data-prev]').onclick = () => { viewOffset--; rerender(host) }
        host.querySelector('[data-next]').onclick = () => { viewOffset++; rerender(host) }
        host.querySelector('[data-probe]').onclick = () => probe(true).then(() => rerender(host))
        const go = host.querySelector('[data-go]')
        go.disabled = tdSt === 'ok'
        go.onclick = () => doCheckin().then(() => rerender(host)).catch((e) => api.ui.toast(e.message, { type: 'error' }))
      },
    })

    api.ui.style(
      '.lsb-cal-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}.lsb-cal-grid{display:grid;grid-template-columns:repeat(7,34px);gap:4px}' +
      '.lsb-cal-dow{font-size:11px;color:var(--text-muted,#888);text-align:center}' +
      '.lsb-cal-cell{height:30px;display:flex;align-items:center;justify-content:center;border-radius:6px;font-size:12px;background:var(--bg,#f5f5f5);color:var(--text,#222)}' +
      '.lsb-cal-cell.is-empty{background:transparent}.lsb-cal-cell.is-ok{background:var(--brand,#5eaaa0);color:#fff;font-weight:600}' +
      '.lsb-cal-cell.is-miss{background:var(--warning-soft,#fff3d6);color:var(--warning,#b8860b)}.lsb-cal-cell.is-none{opacity:.45}',
    )

    api.handle('checkin-calendar:debug', () => ({ probe, doCheckin: () => doCheckin(true), status: () => status, setDay, recs: recsGet, streak, form: () => formInfo }))
    api.handle('checkin-calendar:ai-checkin', async () => {
      if (!formInfo) await probe(true)
      const csrf = formInfo?.fields?.filter((f) => f.name === '_csrf') || []
      let action
      try { action = new URL(formInfo?.action || '', location.href) } catch { throw new Error('签到表单地址无效，已停止提交') }
      if (action.origin !== location.origin || !/checkin/i.test(action.pathname) || csrf.length !== 1 || !String(csrf[0].value || '').trim()) {
        throw new Error('签到表单或 CSRF 校验失败，已停止提交')
      }
      return doCheckin(false, { detailed: true })
    })
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
