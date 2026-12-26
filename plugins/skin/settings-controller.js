// Owns the skin settings renderer and the current userscript menu registration.
export function createSkinSettingsController({ document, ui, getConfig, saveConfig, configController, mediaController, applyAll }) {
  function renderSkinSettings(host) {
    const section = document.createElement('section')
    section.className = 'lsb-skin-media-settings'
    section.innerHTML = '<h3>本地资源与窗口布局</h3><p class="lsb-row-desc">视频单文件不超过 50MB，字体单文件不超过 10MB；二进制只保存在本机 IndexedDB。</p>'
    for (const [kind, labelText, accept] of [['video', '选择本地视频', 'video/*'], ['image', '选择静态图片', 'image/*'], ['font', '选择本地字体', '.woff2,.woff,.ttf,.otf,font/*']]) {
      const label = document.createElement('label')
      label.className = 'lsb-field'
      const title = document.createElement('span')
      title.textContent = labelText
      const input = document.createElement('input')
      input.type = 'file'; input.accept = accept
      input.addEventListener('change', async () => {
        const file = input.files?.[0]
        if (!file || !ui.shellMedia) return
        if (!ui.shellMedia.validateMediaFile(file, { kind }).ok) {
          ui.toast?.(kind === 'video' ? '视频文件超过 50MB 或类型不受支持' : kind === 'image' ? '图片文件超过 20MB 或类型不受支持' : '字体文件超过 10MB 或类型不受支持', { type: 'error' })
          input.value = ''; return
        }
        try {
          const key = await mediaController.saveFile(kind, file)
          configController.saveLegacyMedia(kind, key); applyAll(); ui.toast?.('本地资源已保存', { type: 'success' })
        } catch (error) { if (error?.name !== 'AbortError') ui.toast?.('本地资源保存失败', { type: 'error' }) }
        finally { input.value = '' }
      })
      label.append(title, input); section.append(label)
    }
    const actions = document.createElement('div')
    actions.className = 'lsb-actions'
    for (const [text, fn] of [['一键整理窗口', () => ui.shellWindowArrange?.()], ['恢复默认布局', () => ui.shellWindowReset?.()]]) {
      const btn = document.createElement('button')
      btn.type = 'button'; btn.className = 'lsb-btn'; btn.textContent = text
      btn.addEventListener('click', fn)
      actions.append(btn)
    }
    section.append(actions); host.append(section)
  }
  let unregMenu = () => {}
  function syncGmMenu() {
    unregMenu()
    unregMenu = ui.menuCommand(getConfig().shell ? '氢壳：关闭，回到原版界面' : '氢壳：开启', () => saveConfig({ shell: !getConfig().shell }))
  }
  return { render: renderSkinSettings, syncMenu: syncGmMenu, clearMenu() { unregMenu() } }
}
