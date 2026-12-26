// ==UserScript==
// @name         LSB·正文工具
// @namespace    https://linux.sb/
// @version      1.0.0
// @description  查看外链目标和推广参数、折叠长代码、跨楼层浏览去重图集。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'content-tools', name: '正文工具', version: '1.0.0',
    description: '外链目标与推广参数提示、净化副本、长代码收起和本页图集',
    author: 'you', requires: { base: '^2.4.17' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      links: { type: 'select', label: '正文链接提示', default: 'all', options: [
        { value: 'all', label: '显示站外域名和推广参数' },
        { value: 'promotion', label: '只提示含推广参数的链接' },
        { value: 'off', label: '关闭' },
      ], desc: '点域名可检查链接或复制副本。原链接与站点跳转方式照常保留。' },
      lines: { type: 'number', label: '长代码默认显示行数', default: 18, desc: '设为 0 关闭折叠，可选 5 至 100 行。' },
      gallery: { type: 'switch', label: '在配图下方提供本页图集', default: true },
    },
  }

  const PROMOTION = /^(?:utm_.+|aff|affid|aff_id|affiliate|affiliate_id|ref|referral|referrer|ref_id|refcode|invite_code|gclid|fbclid|msclkid|spm|spm_id_from|share_source|share_medium)$/i
  const SIGNATURE = /(?:^|[-_])(?:sig|signature|sign|hmac|hash|token|auth|authorization|expires?|policy|credential|accesskeyid|key-pair-id|authkey|accesskey|secret|api[-_]?key|ossaccesskeyid)(?:$|[-_])|^(?:x-amz-|x-goog-|x-oss-|x-cos-|q-sign-|x-bce-)/i
  const TARGETS = '.post-content a[href], .post-content pre, .post-content img'
  const SKIP = '.reply-pin-duplicate, .post-avatar, .avatar-profile-link, .post-ops, .post-content-stats, .post-content-title, .nb-editor, .nb-editor-preview, [contenteditable="true"]'

  function webUrl(raw, base) {
    if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) return null
    try {
      const url = new URL(raw, base)
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null
      return url
    } catch { return null }
  }

  // Keep unmodified query bytes. URLSearchParams serialization can rewrite escapes in unrelated values.
  function inspectLink(link) {
    let url = webUrl(link.getAttribute('href'), document.baseURI)
    if (!url) return null
    const viaSite = url.origin === location.origin
    if (viaSite) {
      if (!link.matches('[data-link-jump-link]') || link.dataset.linkJumpBlocked === '1') return null
      const destination = url.searchParams.getAll('url')
      if (destination.length !== 1) return null
      url = webUrl(destination[0])
      if (!url || url.origin === location.origin) return null
    }
    const labels = new Set()
    let signed = false
    const remaining = url.search.slice(1).split('&').filter(pair => {
      const encoded = pair.split('=', 1)[0]
      let key
      try { key = decodeURIComponent(encoded.replace(/\+/g, ' ')) } catch { signed = true; return true }
      if (SIGNATURE.test(key)) signed = true
      if (!PROMOTION.test(key)) return true
      labels.add(key)
      return false
    })
    const original = url.href
    let cleaned = ''
    if (labels.size && !signed) {
      url.search = remaining.join('&')
      cleaned = url.href
    }
    return { host: url.host, original, cleaned, labels: [...labels], signed, viaSite }
  }

  function imageSource(img) {
    if (!img.isConnected || img.closest(SKIP) || img.closest('[hidden], [aria-hidden="true"], details:not([open])')) return null
    if (img.matches('.avatar-img, .emoji, .emoticon, .sticker, [data-nb-editor-image-blur]:not([data-nb-editor-image-revealed])')) return null
    const url = webUrl(img.currentSrc || img.getAttribute('src'), document.baseURI)
    if (!url || /(?:\.(?:svg|svgz)$|\/(?:emoji|emoticon|avatar|avatar_upload|sticker)(?:[\/_-]|$))/i.test(url.pathname)) return null
    const width = img.naturalWidth || Number(img.getAttribute('width'))
    const height = img.naturalHeight || Number(img.getAttribute('height'))
    if ((width && width < 80) || (height && height < 60)) return null
    return url.href
  }

  function album() {
    const unique = new Map()
    for (const img of document.querySelectorAll('.post-content img')) {
      const url = imageSource(img)
      if (!url || unique.has(url)) continue
      if (typeof img.checkVisibility === 'function' && !img.checkVisibility({ visibilityProperty: true })) continue
      unique.set(url, { url, alt: img.alt || '', floor: img.closest('.post-entry')?.dataset.floor })
    }
    return [...unique.values()]
  }

  function node(name, text, className) {
    const el = document.createElement(name)
    if (text) el.textContent = text
    if (className) el.className = className
    return el
  }

  function button(text, action) {
    const el = node('button', text)
    el.type = 'button'
    if (action) el.addEventListener('click', action)
    return el
  }

  // Generated labels stay out of quoted text, native copy buttons, and post parsers.
  function hint(kind, label, detail = label) {
    const el = button()
    el.dataset.lsbContent = kind
    el.dataset.label = label
    el.title = detail
    el.setAttribute('aria-label', detail)
    return el
  }

  function setup(api) {
    let config = api.config()
    let modal = null
    let sourceButton = null
    let resizeImage = null

    function close(restoreFocus = true) {
      if (!modal) return
      const dialog = modal
      if (resizeImage) window.removeEventListener('resize', resizeImage)
      resizeImage = null
      modal = null
      dialog.close?.()
      dialog.remove()
      if (restoreFocus && sourceButton?.isConnected) sourceButton.focus({ preventScroll: true })
      sourceButton = null
    }

    function present(trigger, title, body, keyHandler) {
      close(false)
      const dialog = node('dialog', '', 'lsb-content-dialog')
      dialog.setAttribute('aria-label', title)
      dialog.setAttribute('aria-modal', 'true')
      const head = node('div', '', 'lsb-content-row')
      const exit = button('关闭', () => close())
      head.append(node('strong', title), exit)
      dialog.append(head, body)
      dialog.addEventListener('cancel', event => { event.preventDefault(); close() })
      dialog.addEventListener('click', event => { if (event.target === dialog) close() })
      dialog.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return }
        if (event.key === 'Tab') {
          const focusable = [...dialog.querySelectorAll('button:enabled, input, textarea, [tabindex="0"]')]
          const first = focusable[0], last = focusable.at(-1)
          if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus() }
          else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus() }
        }
        keyHandler?.(event)
      })
      document.body.append(dialog)
      modal = dialog
      sourceButton = trigger
      if (dialog.showModal) dialog.showModal()
      else dialog.setAttribute('open', '')
      exit.focus({ preventScroll: true })
    }

    function openLink(trigger) {
      const link = trigger.previousElementSibling
      const info = link?.matches('a[href]') && inspectLink(link)
      if (!info) return
      const body = node('div', '', 'lsb-content-link')
      const status = node('div')
      status.setAttribute('role', 'status')
      if (info.viaSite) body.append(node('p', '站点跳转链接中的目标地址'))
      if (info.labels.length) body.append(node('p', '可能的推广参数 · ' + info.labels.join('、')))
      if (info.signed && info.labels.length) body.append(node('p', '链接可能含签名，已保留全部参数。'))
      function addCopy(label, value) {
        const area = node('textarea')
        area.rows = 2
        area.readOnly = true
        area.spellcheck = false
        area.value = value
        area.setAttribute('aria-label', label)
        const copy = button('复制' + label, async () => {
          try {
            await navigator.clipboard.writeText(value)
            status.textContent = '已复制' + label
          } catch {
            if (!area.isConnected) return
            area.focus()
            area.select()
            status.textContent = '链接已选中，请手动复制'
          }
        })
        body.append(area, copy)
      }
      addCopy('原链接', info.original)
      if (info.cleaned) addCopy('净化链接', info.cleaned)
      body.append(status)
      present(trigger, info.host, body)
    }

    function openGallery(trigger) {
      const entries = album()
      if (!entries.length) { api.ui.toast('本页暂无可显示的图片'); return }
      const initial = [...trigger.closest('.post-content').querySelectorAll('img')].map(imageSource).find(Boolean)
      let index = Math.max(0, entries.findIndex(item => item.url === initial))
      const body = node('div', '', 'lsb-content-album')
      const stage = node('div', '', 'lsb-content-stage')
      stage.tabIndex = 0
      stage.setAttribute('aria-label', '图片，使用左右键切换，按 0 还原缩放')
      const image = node('img')
      image.referrerPolicy = 'no-referrer'
      const caption = node('span')
      caption.setAttribute('aria-live', 'polite')
      const controls = node('div', '', 'lsb-content-row')
      const previous = button('上一张', () => move(-1))
      const next = button('下一张', () => move(1))
      previous.disabled = next.disabled = entries.length === 1
      let zoom = 1
      const reset = button('100%', () => scale(1))
      reset.setAttribute('aria-label', '还原缩放')
      function scale(factor) {
        zoom = Math.max(0.5, Math.min(5, factor))
        reset.textContent = Math.round(zoom * 100) + '%'
        const fit = Math.min(1, stage.clientWidth / image.naturalWidth, stage.clientHeight / image.naturalHeight)
        if (fit && image.naturalWidth) image.style.width = (image.naturalWidth * fit * zoom) + 'px'
      }
      function move(step) {
        index = (index + step + entries.length) % entries.length
        const item = entries[index]
        caption.textContent = (index + 1) + ' / ' + entries.length + (item.floor ? ' · ' + item.floor + ' 楼' : '')
        image.alt = item.alt || '第 ' + (index + 1) + ' 张图片'
        image.style.removeProperty('width')
        image.src = item.url
        stage.scrollTop = stage.scrollLeft = 0
        zoom = 1
        reset.textContent = '100%'
      }
      image.onload = () => scale(zoom)
      image.onerror = () => { caption.textContent = (index + 1) + ' / ' + entries.length + ' · 加载失败' }
      image.onclick = () => scale(zoom === 1 ? 2 : 1)
      const resize = () => scale(zoom)
      const zoomIn = button('放大', () => scale(zoom + 0.25))
      const zoomOut = button('缩小', () => scale(zoom - 0.25))
      controls.append(previous, caption, next, zoomOut, reset, zoomIn)
      stage.append(image)
      body.append(stage, controls)
      present(trigger, '本页图集', body, event => {
        if (event.ctrlKey || event.altKey || event.metaKey) return
        switch (event.key) {
          case 'ArrowLeft': move(-1); break
          case 'ArrowRight': move(1); break
          case '+': case '=': scale(zoom + 0.25); break
          case '-': scale(zoom - 0.25); break
          case '0': scale(1); break
          default: return
        }
        event.preventDefault()
        event.stopPropagation()
      })
      window.addEventListener('resize', resize)
      resizeImage = resize
      move(0)
    }

    function enhanceLink(link) {
      const old = link.nextElementSibling
      const info = config.links !== 'off' && !link.closest('code, pre, button') && inspectLink(link)
      if (!info || (config.links === 'promotion' && !info.labels.length)) {
        if (old?.dataset.lsbContent === 'link') old.remove()
        return
      }
      const label = info.host + (info.labels.length ? ' · 推广?' : ' ↗')
      if (old?.dataset.lsbContent === 'link' && old.dataset.label === label) return
      const el = hint('link', label, '查看外链 ' + info.host + (info.labels.length ? '，可能的推广参数 ' + info.labels.join('、') : ''))
      if (info.labels.length) el.className = 'lsb-content-promo'
      if (old?.dataset.lsbContent === 'link') old.replaceWith(el)
      else link.after(el)
    }

    function updateCode(pre, trigger, expanded) {
      const label = expanded ? '收起代码' : '展开全部代码 · ' + trigger.dataset.lines + ' 行'
      trigger.setAttribute('aria-expanded', String(expanded))
      trigger.dataset.label = trigger.title = label
      trigger.setAttribute('aria-label', label)
      pre.classList.toggle('lsb-content-limited', !expanded)
    }

    function enhanceCode(pre) {
      const limit = Number(config.lines)
      if (!Number.isFinite(limit) || limit <= 0) return
      const host = pre.closest('.code-copy-wrap') || pre
      if (host.nextElementSibling?.dataset.lsbContent === 'code') return
      const max = Math.max(5, Math.min(100, Math.round(limit)))
      const lines = pre.getElementsByClassName('code-line-number').length || pre.textContent.trimEnd().split('\n').length
      if (lines <= max) return
      const toggle = hint('code', '展开全部代码')
      toggle.dataset.lines = String(lines)
      pre.style.setProperty('--lsb-content-lines', String(max))
      updateCode(pre, toggle, false)
      host.after(toggle)
    }

    function enhanceGallery(content) {
      const existing = content.querySelector(':scope > [data-lsb-content="gallery"]')
      const available = config.gallery && [...content.querySelectorAll('img')].some(imageSource)
      if (!available) existing?.remove()
      else if (!existing) content.append(hint('gallery', '本页图集', '浏览本页去重图集'))
    }

    function enhance(el) {
      if (!el.isConnected || el.closest(SKIP)) return
      if (el.tagName === 'A') enhanceLink(el)
      if (el.tagName === 'PRE') enhanceCode(el)
      if (el.tagName === 'IMG' && config.gallery) {
        const content = el.closest('.post-content')
        if (content && imageSource(el) && !content.querySelector(':scope > [data-lsb-content="gallery"]')) {
          content.append(hint('gallery', '本页图集', '浏览本页去重图集'))
        }
      }
    }

    function onClick(event) {
      const trigger = event.target.closest?.('button[data-lsb-content]')
      if (!trigger || !trigger.closest('.post-content')) return
      switch (trigger.dataset.lsbContent) {
        case 'link': openLink(trigger); break
        case 'gallery': openGallery(trigger); break
        case 'code': {
          const block = trigger.previousElementSibling
          const pre = block?.matches('pre') ? block : block?.querySelector('pre')
          if (!pre) return
          const expand = trigger.getAttribute('aria-expanded') !== 'true'
          const before = trigger.getBoundingClientRect().top
          updateCode(pre, trigger, expand)
          if (!expand && trigger.getBoundingClientRect().top < 0 && before >= 0) {
            trigger.scrollIntoView?.({ block: 'nearest' })
          }
          break
        }
      }
    }

    function reset() {
      close(false)
      document.querySelectorAll('[data-lsb-content]').forEach(el => el.remove())
      document.querySelectorAll('.post-content pre').forEach(pre => {
        pre.classList.remove('lsb-content-limited')
        pre.style.removeProperty('--lsb-content-lines')
      })
    }

    function watchedChanges(records) {
      const sections = new Set()
      for (const { target } of records) {
        if (!target.isConnected || target.closest(SKIP)) continue
        const content = target.closest('.post-content')
        if (!content) continue
        if (target.tagName === 'A') enhanceLink(target)
        if (target.tagName === 'IMG' || target.tagName === 'DETAILS') sections.add(content)
      }
      if (config.gallery) sections.forEach(enhanceGallery)
    }

    api.ui.style(STYLES)
    api.ui.configTab({ order: 43 })
    api.dom.each(TARGETS, enhance)
    const observer = new MutationObserver(watchedChanges)
    observer.observe(document.body, {
      subtree: true, attributes: true,
      attributeFilter: ['href', 'src', 'open', 'data-nb-editor-image-revealed', 'data-nb-editor-image-blur'],
    })
    document.addEventListener('click', onClick)
    api.on('config:changed:content-tools', () => {
      config = api.config()
      reset()
      document.querySelectorAll(TARGETS).forEach(enhance)
    })
    api.on('route:changed', () => close(false))
    api.handle('content-tools:debug', () => ({
      hints: document.querySelectorAll('[data-lsb-content="link"]').length,
      blocks: document.querySelectorAll('[data-lsb-content="code"]').length,
      pictures: album().length,
      dialogOpen: !!modal,
    }))
    api.onDispose(() => {
      observer.disconnect()
      document.removeEventListener('click', onClick)
      reset()
      document.getElementById('lsb-style-content-tools')?.remove()
    })
  }

  const STYLES = `
    .post-content button[data-lsb-content],.lsb-content-dialog button {
      appearance:none; display:inline-flex; align-items:center; justify-content:center; gap:5px;
      min-width:0; max-width:100%; min-height:30px; padding:4px 10px; margin:0;
      color:var(--text,#263f48); background:var(--bg,#f4f7f8); border:1px solid var(--line,#d5e0e2);
      border-radius:var(--radius-sm,7px); font:inherit; font-size:13px; line-height:1.5;
      cursor:pointer; white-space:normal; overflow-wrap:anywhere; box-sizing:border-box;
    }
    .post-content button[data-lsb-content]::before { content:attr(data-label) }
    .post-content button[data-lsb-content="link"] {
      vertical-align:baseline; min-height:0; margin-inline-start:5px; padding:1px 5px;
      color:var(--brand,#08765e); font-size:.82em; line-height:1.45;
    }
    .post-content button[data-lsb-content="link"].lsb-content-promo { color:#87510d; background:#fff4db; border-color:#efd39c }
    .post-content button[data-lsb-content="gallery"] { display:flex; margin-block:8px }
    .post-content pre.lsb-content-limited {
      max-height:calc(var(--lsb-content-lines) * 1.6em + 1.5em) !important;
      max-height:calc(var(--lsb-content-lines) * 1lh + 1.5em) !important;
      overflow-y:auto !important; overscroll-behavior:auto;
    }
    .post-content button[data-lsb-content="code"] { margin-block:2px 10px }
    .post-content button[data-lsb-content]:focus-visible,.lsb-content-dialog :focus-visible {
      outline:2px solid var(--brand,#08765e); outline-offset:2px;
    }
    .lsb-content-dialog {
      position:fixed; inset:0; margin:auto; width:min(540px,94vw); max-width:96vw; max-height:92vh; max-height:92dvh;
      padding:16px; color:var(--text,#203238); background:var(--panel,#fff); border:1px solid var(--line,#ddd);
      border-radius:14px; box-shadow:0 24px 72px #091e3540; z-index:2147483646; font:inherit; box-sizing:border-box;
      overflow:auto; overscroll-behavior:contain; overflow-wrap:anywhere;
    }
    .lsb-content-dialog::backdrop { background:#09141d9c }
    .lsb-content-row { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:14px }
    .lsb-content-dialog button:disabled { opacity:.5; cursor:default }
    .lsb-content-link { display:grid; gap:10px; margin-top:12px; font-size:14px }
    .lsb-content-link p { margin:0 }
    .lsb-content-link textarea {
      width:100%; font:inherit; color:inherit; border:1px solid var(--line,#ccc); border-radius:8px;
      box-sizing:border-box; padding:9px; background:var(--bg,#f4f7f8); resize:vertical;
    }
    .lsb-content-dialog:has(.lsb-content-album) { width:min(1160px,96vw) }
    .lsb-content-stage {
      height:62vh; height:62dvh; overflow:auto; display:flex; align-items:flex-start; background:#11191c;
      margin-block:12px; border-radius:8px; overscroll-behavior:contain;
    }
    .lsb-content-stage img { display:block; margin:auto; max-width:none; max-height:none; flex-shrink:0; cursor:zoom-in; height:auto; color:#fff }
    .lsb-content-album .lsb-content-row { justify-content:center; gap:6px }
    @media(max-width:540px) {
      .lsb-content-dialog { padding:12px }
      .lsb-content-dialog button,.post-content button[data-lsb-content="gallery"] { min-height:36px }
      .lsb-content-album .lsb-content-row { display:grid; grid-template-columns:1fr 1fr 1fr; text-align:center }
      .lsb-content-stage { height:55vh; height:55dvh }
    }
  `

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB?.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
