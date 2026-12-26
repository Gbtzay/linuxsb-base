const STATE_LABELS = { active: '运行中', disabled: '已停用', error: '出错', skipped: '本页不适用', registered: '等待依赖' }
const rowTemplates = new WeakMap()

function getRowTemplate(doc) {
  let tpl = rowTemplates.get(doc)
  if (!tpl) {
    tpl = doc.createElement('div')
    tpl.className = 'lsb-row'
    tpl.innerHTML = '<div class="lsb-row-main"><div class="lsb-row-name"> <span class="lsb-badge"></span><span class="lsb-badge"></span></div><div class="lsb-row-desc"></div><div class="lsb-row-desc"></div></div><button class="lsb-btn"></button>'
    rowTemplates.set(doc, tpl)
  }
  return tpl
}

export function renderPluginList(host, core) {
  const doc = host.ownerDocument || document
  if (!core.plugins.size) {
    host._lsbPluginRows = null
    const empty = doc.createElement('div')
    empty.className = 'lsb-empty'
    empty.textContent = '尚未加载任何插件。安装依附脚本后会自动出现在这里。'
    host.replaceChildren(empty)
    return
  }
  const tpl = getRowTemplate(doc)
  const pool = host._lsbPluginRows || (host._lsbPluginRows = new Map())
  const nextRows = []
  let sameOrder = host.childElementCount === core.plugins.size
  let idx = 0
  for (const rec of core.plugins.values()) {
    let entry = pool.get(rec.id)
    const stateCls = rec.state === 'active' ? 'lsb-badge is-on' : rec.state === 'error' ? 'lsb-badge is-err' : 'lsb-badge'
    const stateLabel = STATE_LABELS[rec.state] || ''
    const descText = rec.error ? `${rec.description || rec.id} · ${rec.error}` : (rec.description || rec.id)
    const btnText = rec.state === 'disabled' ? '启用' : '停用'
    const permText = `权限：${rec.permissions.join(' / ')}`
    const sig = `${rec.name}\x1f${rec.version}\x1f${rec.state}\x1f${descText}\x1f${permText}`
    if (!entry) {
      const row = tpl.cloneNode(true)
      const main = row.firstChild, nameEl = main.firstChild
      entry = {
        row, nameTextNode: nameEl.firstChild, verBadge: nameEl.childNodes[1], stateBadge: nameEl.childNodes[2],
        descEl: main.childNodes[1], permEl: main.childNodes[2], btn: row.lastChild, sig: '',
      }
      entry.btn.setAttribute('data-plugin-toggle', rec.id)
      pool.set(rec.id, entry)
    }
    if (entry.sig !== sig) {
      entry.nameTextNode.nodeValue = `${rec.name} `
      entry.verBadge.textContent = `v${rec.version}`
      if (entry.stateBadge.className !== stateCls) entry.stateBadge.className = stateCls
      if (entry.stateBadge.textContent !== stateLabel) entry.stateBadge.textContent = stateLabel
      if (entry.descEl.textContent !== descText) entry.descEl.textContent = descText
      if (entry.permEl.textContent !== permText) entry.permEl.textContent = permText
      if (entry.btn.textContent !== btnText) entry.btn.textContent = btnText
      entry.sig = sig
    }
    if (sameOrder && host.children[idx] !== entry.row) sameOrder = false
    nextRows.push(entry.row)
    idx++
  }
  if (pool.size > core.plugins.size) for (const id of pool.keys()) if (!core.plugins.has(id)) pool.delete(id)
  if (!sameOrder) {
    const frag = doc.createDocumentFragment()
    for (let i = 0; i < nextRows.length; i++) frag.appendChild(nextRows[i])
    host.replaceChildren(frag)
  }
  if (!host._lsbPluginListBound) {
    host._lsbPluginListBound = true
    host.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-plugin-toggle]')
      if (!btn || !host.contains(btn)) return
      const id = btn.getAttribute('data-plugin-toggle')
      const c = host._lsbPluginListCore
      const rec = c?.plugins.get(id)
      if (!rec) return
      if (rec.state === 'disabled') c.enable(id)
      else c.disable(id)
      c.ui.toast('设置已生效，刷新页面后完全应用', { type: 'info' })
      renderPluginList(host, c)
    })
  }
  host._lsbPluginListCore = core
}
