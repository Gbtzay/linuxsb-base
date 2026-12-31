import { VERSION } from '../core-version.js'
import { esc } from '../../util.js'
import { SCRIPTS, gfJsonUrl, parseStoreScript, classifyVersion, localOxygenVersion, installHref, isExtraChannel, extraDisplayVersion, isLtsChannel, ltsDisplayVersion } from '../../check-update.js'

const BADGE_TEXT = {
  behind: '有更新', equal: '已是最新', ahead: '比商店新', missing: '未安装', invalid: '版本号无效', fail: '查询失败', unlisted: '',
}

export function renderUpdateTab(host, core) {
  const wrap = document.createElement('div')
  host.appendChild(wrap)
  const lts = isLtsChannel()
  if (!lts && isExtraChannel()) {
    const version = extraDisplayVersion(core.plugins.get('points-title-workbench-extra')?.version)
    const ver = version ? `<span class="lsb-badge">v${esc(version)}</span>` : ''
    wrap.innerHTML = `<div class="lsb-row" data-script="extra"><div class="lsb-row-main"><div class="lsb-row-name">H₂O Extra ${ver}<span class="lsb-badge">更新状态未知</span></div><div class="lsb-row-desc">未配置 Extra 专用更新来源，无法判断全家桶是否为最新版。请勿与氢、氧或 LTS 同时启用。</div></div></div>`
    return
  }
  let gen = 0
  let inflight = null
  const byId = (id) => SCRIPTS.find((s) => s.id === id)
  const scripts = lts ? { lts: byId('lts') } : { hydrogen: byId('hydrogen'), oxygen: byId('oxygen') }

  const snapshot = () => {
    if (lts) return { lts: { local: ltsDisplayVersion() || VERSION, missing: false } }
    const ox = localOxygenVersion([...core.plugins.values()])
    return { hydrogen: { local: VERSION, missing: false }, oxygen: { local: ox, missing: !ox } }
  }

  const paint = (states, { busy = false } = {}) => {
    const loc = snapshot()
    const badgeCls = (s) => (s === 'behind' || s === 'fail' || s === 'invalid' ? 'lsb-badge is-err' : s === 'equal' ? 'lsb-badge is-on' : 'lsb-badge')
    const desc = (id, st) => {
      const local = loc[id].local
      if (!st?.status) return local ? `本地 ${local}` : ''
      if (st.status === 'missing') return ''
      if (st.status === 'unlisted') return 'LTS 商店页公布后即可对照'
      if (st.status === 'behind' || st.status === 'ahead') return `本地 ${local} · 商店 ${st.store}`
      if (st.status === 'equal') return `本地与商店同为 ${local}`
      if (st.status === 'invalid') return [local, st.store].filter(Boolean).join(' · ')
      if (st.status === 'fail') {
        if (!st.connect) return '无法读取 Greasy Fork'
        return id === 'lts' ? 'LTS 需要允许 greasyfork.org 跨域' : '氢需要允许 greasyfork.org 跨域'
      }
      return ''
    }
    const row = (id) => {
      const st = states[id] || (loc[id].missing ? { status: 'missing' } : null)
      const local = loc[id].local
      const bt = st?.status ? (BADGE_TEXT[st.status] || '') : ''
      const ver = local ? `<span class="lsb-badge">v${esc(local)}</span>` : ''
      const bd = bt ? `<span class="${badgeCls(st.status)}">${esc(bt)}</span>` : ''
      const d = desc(id, st)
      const sc = scripts[id]
      const inst = st && (st.status === 'behind' || st.status === 'missing')
        ? `<a class="lsb-btn is-primary" data-install href="${esc(st.status === 'missing' ? sc.installUrl : installHref(st.parsed, sc.installUrl))}" target="_blank" rel="noopener noreferrer">打开安装页</a>`
        : ''
      return `<div class="lsb-row" data-script="${id}"><div class="lsb-row-main"><div class="lsb-row-name">${esc(sc.label)} ${ver}${bd}</div>${d ? `<div class="lsb-row-desc">${esc(d)}</div>` : ''}</div>${inst}</div>`
    }
    const rows = lts ? row('lts') : row('hydrogen') + row('oxygen')
    const footer = lts
      ? '安装仍由油猴接管。请只留 LINUX.SB（LTS），不要同时开氢或氧。'
      : '安装仍由油猴接管；两个都要装，先氢后氧。'
    wrap.innerHTML =
      `<div class="lsb-actions" style="border:0;padding:0 0 8px;justify-content:flex-start"><button class="lsb-btn is-primary" type="button" data-check${busy ? ' disabled' : ''}>${busy ? '查询中…' : '对照 Greasy Fork'}</button></div>` +
      `${rows}<div class="lsb-row-desc">${footer}</div>`
    const btn = wrap.querySelector('[data-check]')
    if (btn && !busy) btn.onclick = () => run()
  }

  const loadOne = async (script) => {
    try {
      const parsed = parseStoreScript(await core.net.json(gfJsonUrl(script.gfId), { external: true }))
      return parsed ? { parsed } : { error: 'read' }
    } catch (e) {
      return { error: /域名未放行|跨域请求被拒绝/.test(String(e?.message || e)) ? 'connect' : 'read' }
    }
  }

  const fromLoad = (res, local) => {
    if (res.status !== 'fulfilled') return { status: 'fail', connect: false }
    const v = res.value
    if (v.error) return { status: 'fail', connect: v.error === 'connect' }
    return { status: classifyVersion(local, v.parsed.version), store: v.parsed.version, parsed: v.parsed }
  }

  const run = () => {
    if (lts && !scripts.lts.gfId) { paint({ lts: { status: 'unlisted' } }); return }
    if (inflight) return inflight
    const my = ++gen
    inflight = (async () => {
      const loc = snapshot()
      paint(lts ? {} : { oxygen: loc.oxygen.missing ? { status: 'missing' } : null }, { busy: true })
      const jobs = lts
        ? [loadOne(scripts.lts)]
        : loc.oxygen.missing ? [loadOne(scripts.hydrogen)] : [loadOne(scripts.hydrogen), loadOne(scripts.oxygen)]
      const settled = await Promise.allSettled(jobs)
      if (my !== gen || !wrap.isConnected) return
      const states = lts
        ? { lts: fromLoad(settled[0], loc.lts.local) }
        : { hydrogen: fromLoad(settled[0], loc.hydrogen.local), oxygen: loc.oxygen.missing ? { status: 'missing' } : fromLoad(settled[1], loc.oxygen.local) }
      if (Object.values(states).some((s) => s.status === 'fail')) core.log('core', '检查更新查询失败')
      paint(states)
    })().finally(() => { if (inflight && my === gen) inflight = null })
    return inflight
  }

  paint(lts ? (scripts.lts.gfId ? {} : { lts: { status: 'unlisted' } }) : { oxygen: snapshot().oxygen.missing ? { status: 'missing' } : null })
}
