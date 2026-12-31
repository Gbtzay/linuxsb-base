/** Resolve commands from live module capabilities; do not retain panel DOM or trigger data refresh. */
export function createCommandCatalog({ api, workbench } = {}) {
  const ui = api?.ui
  const readList = (fn) => {
    try {
      const result = fn()
      return Array.isArray(result) ? result : []
    } catch { return [] }
  }
  const hasHandler = (name) => {
    try { return typeof api?.request === 'function' && api.hasHandler?.(name) === true }
    catch { return false }
  }

  function entries() {
    if (api?.signal?.aborted) return []
    const panels = new Set(readList(() => ui.panels()).map((item) => item?.id))
    const settings = readList(() => ui.settingsPlugins())
    const configured = new Map(settings.map((item) => [item?.id, item]))
    const ownerActive = (owner) => !configured.has(owner) || configured.get(owner).state === 'active'
    const panelIsActive = (panel, owner) => typeof ui?.openPanel === 'function' && panels.has(panel) && ownerActive(owner)
    const rpcFallback = (owner, rpc) => typeof ui?.panels !== 'function' && ownerActive(owner) && hasHandler(rpc)
    const result = []
    if (panelIsActive('reading-center', 'reading-center') ||
        rpcFallback('reading-center', 'reading-center:open')) {
      result.push({
        id: 'reading-center', title: '阅读中心', description: '最近阅读、稍后阅读与继续阅读',
        keywords: ['阅读', 'read', 'history', 'later'], group: '阅读',
        action: () => panelIsActive('reading-center', 'reading-center')
          ? ui.openPanel('reading-center') : api.request('reading-center:open'),
      })
    }
    if (panelIsActive('social-notes', 'social-tools') ||
        rpcFallback('social-tools', 'social-tools:notes-open')) {
      result.push({
        id: 'social-notes', title: '私有备注', description: '打开当前账号的本地私有备注',
        keywords: ['饼友', '备注', 'note', 'tag'], group: '阅读',
        action: () => panelIsActive('social-notes', 'social-tools')
          ? ui.openPanel('social-notes') : api.request('social-tools:notes-open'),
      })
    }
    if (typeof workbench?.openWindow === 'function') {
      result.push({
        id: 'market', title: '称号行情', description: '查看已加载的行情，不自动刷新',
        keywords: ['市场', '挂单', 'market', 'quotes'], group: 'Extra',
        action: () => workbench.openWindow({ tab: 'market', autoRefresh: false }),
      }, {
        id: 'workbench', title: '积分与称号工作台', description: '打开工作台，不自动刷新',
        keywords: ['积分', '工作台', 'extra', 'points'], group: 'Extra',
        action: () => workbench.openWindow({ tab: 'overview', autoRefresh: false }),
      })
    }
    if (typeof ui?.openPluginSettings === 'function') {
      const seen = new Set()
      for (const item of settings) {
        if (item?.state !== 'active' || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue
        seen.add(item.id)
        result.push({
          id: 'settings:' + item.id, title: (item.name || item.id) + ' · 设置',
          description: '查看并手动调整插件设置', keywords: [item.id, 'settings', '配置'], group: '设置',
          action: () => ui.openPluginSettings(item.id),
        })
      }
    }
    return result
  }

  return entries().map(({ action, ...command }) => ({
    ...command,
    run: () => {
      // Availability may have changed while the palette was open.
      const current = entries().find((entry) => entry.id === command.id)
      if (!current) return false
      const outcome = current.action()
      return outcome === undefined ? true : outcome
    },
  }))
}
