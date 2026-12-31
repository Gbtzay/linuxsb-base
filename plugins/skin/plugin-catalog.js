const SKIN_PLUGIN_FEATURES = [
  { plugin: 'social-tools', panel: 'social-notes', label: '私有备注' },
  { plugin: 'reading-center', rpc: 'reading-center:open', label: '阅读中心' },
  // @LSB_DEV_AI_START
  { plugin: 'ai-summary', panel: 'ai-summary-history', label: 'AI 历史' },
  // @LSB_DEV_AI_END
  { plugin: 'checkin-calendar', panel: 'checkin-calendar', label: '签到日历' },
  { plugin: 'points-ledger', panel: 'points-ledger', label: '积分趋势' },
  { plugin: 'annual-report', panel: 'annual-report', label: '年度报告' },
]
/** Both skins resolve live capabilities, including again at activation time. */
export function createSkinPluginCatalog({ getInfo, ui, request }) {
  const settings = () => ui.settingsPlugins()
  function features() {
    const info = getInfo() || {}
    const states = new Map((info.plugins || []).map((p) => [p.id, p.state]))
    const panels = new Set(ui.panels().map((p) => p.id))
    const handlers = new Set((info.handlers || []).map((h) => h.name))
    const configured = new Set(settings().map((p) => p.id))
    return SKIN_PLUGIN_FEATURES
      .filter((item) => states.get(item.plugin) === 'active' && (item.panel ? panels.has(item.panel) : handlers.has(item.rpc)))
      .map((item) => ({ ...item, hasSettings: configured.has(item.plugin) }))
  }
  const tools = () => features().map(({ plugin, panel, rpc, label }) => rpc ? { plugin, rpc, label } : { plugin, panel, label })
  async function openFeature(pluginId) {
    const entry = features().find((item) => item.plugin === pluginId)
    if (!entry) { ui.toast('这个插件功能当前不可用', { type: 'info' }); return false }
    try {
      if (entry.panel) ui.openPanel(entry.panel)
      else await request(entry.rpc)
      return true
    } catch { ui.toast('插件功能打开失败', { type: 'error' }); return false }
  }
  function openSettings(pluginId) {
    if (!settings().some((item) => item.id === pluginId)) { ui.toast('这个插件没有可用的设置表单', { type: 'info' }); return false }
    try { ui.openPluginSettings(pluginId); return true }
    catch { ui.toast('插件设置当前不可用', { type: 'error' }); return false }
  }
  return { features, settings, tools, openFeature, openSettings }
}
