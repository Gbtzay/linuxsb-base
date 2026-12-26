// ==UserScript==
// @name         LSB·编辑器模板
// @namespace    https://linux.sb/
// @version      1.0.0
// @description  把常用回复模板插入当前光标处，不自动发布。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'
  const manifest = {
    id: 'editor-tools', name: '编辑器模板', version: '1.0.0', description: '把常用回复模板插入当前光标处，不自动发布。',
    author: 'you', requires: { base: '^2.4.17' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      templates: { type: 'textarea', label: '回复模板（每行一项，可用 \\n 换行）', default: '' },
      shortcut: { type: 'switch', label: '启用 Ctrl+Alt+T 打开模板列表', default: true },
    },
  }

  function setup(api) {
    const selector = 'form textarea[name="body"], form textarea[name="content"]'
    const widgets = new Map()
    function add(field) {
      if (!field.isConnected || widgets.has(field)) return
      const label = field.closest('label')
      const mount = label?.contains(field) && label.closest('form') === field.form ? label : field
      const box = document.createElement('div')
      box.className = 'lsb-editor-templates'
      const trigger = document.createElement('button'), select = document.createElement('select'), insert = document.createElement('button')
      trigger.type = 'button'; insert.type = 'button'
      trigger.textContent = '回复模板'; insert.textContent = '插入'
      trigger.setAttribute('aria-expanded', 'false')
      select.setAttribute('aria-label', '选择回复模板')
      select.hidden = insert.hidden = true
      let options = []
      function show() {
        options = String(api.config().templates || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 40)
        select.replaceChildren()
        const items = options.length ? options : ['请在插件设置中添加模板']
        items.forEach((text, i) => {
          const item = document.createElement('option')
          item.value = String(i); item.textContent = text.slice(0, 70)
          select.add(item)
        })
        insert.disabled = options.length === 0 || field.disabled || field.readOnly
        select.hidden = insert.hidden = false
        trigger.setAttribute('aria-expanded', 'true')
        select.focus()
      }
      function hide(returnFocus) {
        select.hidden = insert.hidden = true
        trigger.setAttribute('aria-expanded', 'false')
        if (returnFocus) field.focus()
      }
      trigger.addEventListener('click', () => select.hidden ? show() : hide(true))
      insert.addEventListener('click', () => {
        const item = options[Number(select.value)]
        if (!item || field.disabled || field.readOnly || !field.isConnected) return
        field.setRangeText(item.replace(/\\n/g, '\n'), field.selectionStart, field.selectionEnd, 'end')
        field.dispatchEvent(new Event('input', { bubbles: true }))
        hide(true)
      })
      box.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); hide(true) } })
      box.append(trigger, select, insert)
      mount.after(box)
      widgets.set(field, { box, show, hide })
    }
    function key(event) {
      if (event.isComposing || event.repeat || !event.ctrlKey || !event.altKey || event.shiftKey || event.metaKey || event.code !== 'KeyT' || !api.config().shortcut) return
      const widget = widgets.get(event.target)
      if (!widget) return
      event.preventDefault()
      widget.show()
    }
    api.ui.style('.lsb-editor-templates{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-block:6px}.lsb-editor-templates select{max-width:min(100%,34ch)}')
    api.ui.configTab({ order: 44 })
    api.dom.each(selector, add)
    document.querySelectorAll(selector).forEach(add)
    document.addEventListener('keydown', key)
    api.on('route:changed', () => {
      for (const [field, widget] of widgets) {
        if (!field.isConnected) { widget.box.remove(); widgets.delete(field) }
        else widget.hide(false)
      }
      document.querySelectorAll(selector).forEach(add)
    })
    api.onDispose(() => {
      document.removeEventListener('keydown', key)
      for (const widget of widgets.values()) widget.box.remove()
      widgets.clear()
    })
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB?.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
