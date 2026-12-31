import { makeStore } from '../store.js'
import { applyMigration, exportMigration, MIGRATION_CATEGORIES, planMigration } from './migration.js'
import * as site from '../site.js'
import { Election } from '../election.js'
import { VERSION } from './core-version.js'
import { isIdempotent } from './permissions.js'
import { throwIfAborted } from '../abort.js'
import { createAnswerStream } from '../ai/stream.js'
import { normalizeEndpoint, classifyProbeResponse, redactDiagnostic } from '../ai/diagnostics.js'
import { sanitizeTraceEvent, validateTraceEvent } from '../ai/trace.js'
import { esc, num, text, sleep, throttle, clone, satisfies } from '../util.js'
import * as shellLayout from '../shell/layout.js'
import { installShellScrollBridge } from '../shell/scroll.js'
import * as shellStyle from '../shell/style.js'
import * as shellMedia from '../shell/media.js'

export function createPluginApi(rec, core) {
  const need = (p, what) => {
    if (rec.context) return rec.context.require(p, what)
    if (!rec.permissions.includes(p)) throw new Error(`插件 ${rec.id} 未声明 '${p}' 权限，无法 ${what}`)
  }
  const own = (fn) => (rec.disposers.push(fn), fn)
  const wrapApi = (perm, mod, entries) => Object.freeze(Object.fromEntries(entries.map(([k, what]) => [k, (...a) => (need(perm, what), mod[k](...a))])))
  const requestOpts = (opts) => ({ ...(opts && typeof opts === 'object' ? opts : {}), signal: opts?.signal || rec.abortController?.signal })
  const store = makeStore(rec.id), emitOpts = { source: rec.id }, pluginEventPrefix = `plugin:${rec.id}:`
  let migrationPlan
  const migrationOwner = () => {
    const uid = core.snapshot.me?.uid
    return !core.snapshot.me?.guest && Number.isSafeInteger(Number(uid)) && Number(uid) > 0 ? String(uid) : ''
  }
  const loggingContext = rec.context
  const loggingActive = () => loggingContext && !loggingContext.disposed && !loggingContext.signal.aborted

  const brokerReq = (path, opts, defaultPurpose, response) => core.requestBroker.request({
    owner: rec.context, purpose: opts.purpose || defaultPurpose, path, ...opts, signal: opts.signal || rec.abortController?.signal, response,
  })
  const brokerRaw = (path, opts = {}) => brokerReq(path, opts, `插件 ${rec.id} 网络请求`, ['text']).then((env) => {
    let url = ''
    try { url = new URL(String(path), core.net.origin).href } catch { /* validated */ }
    const { finalUrl, ...res } = env
    return { ...res, ...(finalUrl || url ? { url: finalUrl || url } : {}) }
  })
  const brokerDoc = async (path, opts = {}) => {
    const env = await brokerReq(path, opts, `插件 ${rec.id} 读取页面`, ['text'])
    if (!env.ok) throw new Error(`${String(path)} → HTTP ${env.status}`)
    const doc = new DOMParser().parseFromString(env.text || '', 'text/html')
    const csrf = site.readCsrf(doc)
    if (csrf) core.net.setCsrf(csrf)
    return doc
  }
  const brokerJson = async (path, opts = {}) => {
    const env = await brokerReq(path, opts, `插件 ${rec.id} 读取 JSON`, ['json', 'text'])
    if (env.json === null && env.text && !/^\s*(?:null|false|0)\s*$/.test(env.text)) {
      try { return JSON.parse(env.text) } catch { throw new Error(`${String(path)} 返回非 JSON（HTTP ${env.status}）`) }
    }
    return env.json
  }

  const api = {
    base: { version: VERSION, id: rec.id, debug: core.debug },
    runtime: {
      context: () => rec.context?.summary() || { owner: rec.id, capabilities: Object.freeze([]) },
      nativeListOwned: () => site.nativeListOwned(),
      nativeListConfig: () => site.nativeListConfig(),
    },
    get page() { return core.snapshot.page }, get me() { return core.snapshot.me },
    get forums() { return core.snapshot.forums }, get snapshot() { return core.snapshot },
    get signal() { return rec.abortController?.signal || null },

    on: (ev, fn) => (need('events', '订阅事件'), own(core.bus.on(ev, fn, { owner: rec.id }))),
    once: (ev, fn) => (need('events', '订阅事件'), own(core.bus.once(ev, fn, { owner: rec.id }))),
    emit: (ev, payload, opts) => (need('events', '广播事件'), core.bus.emit(pluginEventPrefix + ev, payload, opts === undefined ? emitOpts : { ...opts, source: rec.id })),
    emitGlobal: (ev, payload, opts) => (need('events', '广播事件'), core.bus.emit(ev, payload, opts === undefined ? emitOpts : { ...opts, source: rec.id })),
    handle: (name, fn, opts) => (need('events', '注册 RPC'), own(core.bus.handle(name, fn, opts && typeof opts === 'object' ? { owner: rec.id, fallback: !!opts.fallback, onYield: opts.onYield } : { owner: rec.id }))),
    request: (name, payload, opts) => (need('events', '调用 RPC'), core.bus.request(name, payload, opts)),
    hasHandler: (name) => core.bus.hasHandler(name),
    plugin(id) {
      if (!(rec.requires.plugins || {})[id] && id !== rec.id) throw new Error(`插件 ${rec.id} 未在 requires.plugins 声明依赖 ${id}`)
      return core.plugins.get(id)?.exports ?? null
    },

    store: {
      get: (k, d) => (need('storage', '读取存储'), store.get(k, d)),
      set: (k, v) => (need('storage', '写入存储'), store.set(k, v)),
      del: (k) => (need('storage', '删除存储'), store.del(k)),
      update: (k, fn, d) => (need('storage', '更新存储'), store.update(k, fn, d)),
      keys: () => (need('storage', '列出存储'), store.keys()),
      clear: () => (need('storage', '清空存储'), store.clear()),
      watch: (fn) => (need('storage', '监听存储'), own(store.watch(fn))),
    },
    config: () => (need('storage', '读取配置'), store.config(rec.configSchema || {})),
    saveConfig: (patch) => {
      need('storage', '保存配置')
      const v = store.saveConfig(patch)
      core.bus.emit(`config:changed:${rec.id}`, v, { source: 'core' })
      return v
    },

    net: {
      doc: (path, opts) => (need('read', '发起站内请求'), brokerDoc(path, requestOpts(opts))),
      json: (path, opts) => (need('read', '发起站内请求'), brokerJson(path, requestOpts(opts))),
      search: (query, field, opts) => (need('read', '执行站内搜索'), core.net.search(query, field, requestOpts(opts))),
      classifyWrite: (response, opts) => (need('read', '解析站内写入响应'), core.net.classifyWrite(response, opts)),
      raw: (path, opts) => {
        if (opts?.external || !core.net.isSameOrigin(path)) need('net', '访问站外域名')
        else if (!isIdempotent(opts?.method)) need('write', `对站内发起 ${String(opts?.method || 'GET').toUpperCase()} 请求`)
        else need('read', '发起站内请求')
        return brokerRaw(path, requestOpts(opts))
      },
      async *pages(pathFn, maxPage = 1, opts = {}) {
        need('read', '发起站内请求')
        const scopedOpts = requestOpts(opts)
        for (let p = 1; p <= maxPage; p++) {
          throwIfAborted(scopedOpts.signal)
          yield { page: p, doc: await core.net.doc(typeof pathFn === 'function' ? pathFn(p) : pathFn, scopedOpts) }
        }
      },
    },

    actions: new Proxy({}, {
      get: (_t, key) => (...args) => {
        need('write', `执行写操作 ${String(key)}`)
        const fn = core.actions[key]
        if (typeof fn !== 'function') throw new Error(`未知动作 actions.${String(key)}`)
        return core.actionBroker.legacy(rec.context, key, () => fn.apply(core.actions, args))
      },
    }),

    parse: {
      forums: site.readForums, list: site.parseList, listPages: site.listPages, listItem: site.parseListItem,
      topicTitle: site.readTopicTitle, topic: site.parseTopic, userReplies: site.parseUserReplies, post: site.parsePost,
      user: site.parseUser, notifications: site.parseNotifications, likeTargets: site.parseLikeTargets,
      topicFavoriteState: site.parseTopicFavoriteState, detectPage: site.detectPage, snapshot: site.snapshot,
    },
    routes: site.ROUTES, sel: site.SEL,

    ui: {
      toast: (msg, opts) => (need('ui', '弹提示'), core.ui.toast(msg, opts)),
      confirm: (msg, opts) => (need('ui', '弹确认框'), core.ui.confirm(msg, opts)),
      style: (css) => (need('ui', '注入样式'), core.ui.injectStyle(css, `lsb-style-${rec.id}`)),
      showTab: (id) => { need('ui', '切换面板页'); core.ui.showTab(id) },
      buildForm: (host, schema, values, onSave) => (need('ui', '生成设置表单'), core.ui.buildForm(host, schema, values, onSave)),
      tab: (opt) => (need('ui', '注册设置页'), own(core.ui.registerTab({ id: opt.id || rec.id, name: opt.name || rec.name, order: opt.order, render: opt.render, owner: rec.id }))),
      openPanel: (id) => (need('ui', '打开面板'), core.ui.openPanel(id)),
      panels: () => (need('ui', '读取面板目录'), core.ui.panelCatalog()),
      settingsPlugins: () => (need('ui', '读取插件设置目录'), [...core.plugins.values()].filter((p) => !!p.configSchema).map(({ id, name, state }) => ({ id, name, state }))),
      openPluginSettings: (id) => {
        need('ui', '打开插件设置')
        const pluginId = String(id || ''), plugin = core.plugins.get(pluginId)
        if (!plugin) throw new Error(`插件 ${pluginId || '(空)'} 不存在`)
        if (!plugin.configSchema) throw new Error(`插件 ${pluginId} 未声明配置项`)
        core.ui.openSettingsPanel({
          id: plugin.id, name: plugin.name, owner: plugin.id,
          render: (host) => typeof plugin.configTabRenderer === 'function' ? plugin.configTabRenderer(host) : core._renderConfigForm(plugin, host),
        })
      },
      menuCommand: (title, fn) => (need('ui', '注册油猴菜单'), core.ui.menuCommand(title, fn)),
      postAction: (postEl, opt) => (need('ui', '注入楼层按钮'), core.ui.addPostAction(postEl, opt)),
      topLink: (opt) => (need('ui', '注入顶栏'), core.ui.addTopLink(opt)),
      configTab: (opt = {}) => {
        need('ui', '注册设置页')
        const render = (host) => {
          if (!rec.configSchema) { host.innerHTML = '<div class="lsb-empty">该插件未声明配置项。</div>'; return }
          core.ui.buildForm(host, rec.configSchema, store.config(rec.configSchema), (v) => api.saveConfig(v))
          if (opt.render) return opt.render(host)
        }
        if (rec.configSchema) rec.configTabRenderer = render
        return core.ui.registerTab({ id: opt.id || rec.id, name: opt.name || rec.name, order: opt.order, render, owner: rec.id })
      },
      shellAsideView: (opt) => (need('ui', '注册侧栏视图'), own(core.ui.registerShellAsideView(opt))),
      shellAsideViews: (ctx) => (need('ui', '读取侧栏视图'), core.ui.shellAsideViews(ctx)),
      shellAsideController: (fn) => (need('ui', '注册侧栏控制器'), own(core.ui.registerShellAsideController(fn))),
      shellAsideSelect: (id) => (need('ui', '切换侧栏视图'), core.ui.shellAsideSelect(id)),
      shellWindowRegister: (opt) => (need('ui', '注册氢壳窗口'), own(core.ui.registerShellWindow(opt))),
      shellWindows: (ctx) => (need('ui', '读取氢壳窗口'), core.ui.shellWindows(ctx)),
      shellWindowController: (fn) => (need('ui', '注册氢壳窗口控制器'), own(core.ui.registerShellWindowController(fn))),
      shellWindowFocus: (id) => (need('ui', '聚焦氢壳窗口'), core.ui.shellWindowFocus(id)),
      shellWindowArrange: () => (need('ui', '整理氢壳窗口'), core.ui.shellWindowArrange()),
      shellWindowReset: (id) => (need('ui', '重置氢壳窗口'), core.ui.shellWindowReset(id)),
      shellWindowLayout: () => (need('ui', '读取氢壳布局'), core.ui.shellWindowLayout()),
      shellScrollRootController: (fn) => (need('ui', '注册氢壳滚动根'), own(core.ui.registerShellScrollRoot(fn))),
      shellScrollRoot: () => (need('ui', '读取氢壳滚动根'), core.ui.shellScrollRoot()),
      shellScrollBridge: (options) => { need('ui', '安装氢壳滚动桥'); const b = installShellScrollBridge(options); own(() => b.dispose()); return b },
      shellStyle: wrapApi('ui', shellStyle, ['sanitizeTokenValue', 'mergeShellTokens', 'tokenCss', 'moduleInspectorModel'].map((k) => [k, '读取氢壳样式函数'])),
      shellMedia: wrapApi('ui', shellMedia, [
        ['isHttpsUrl', '读取氢壳媒体函数'], ['validateMediaFile', '读取氢壳媒体函数'], ['validateMediaDescriptor', '读取氢壳媒体描述'],
        ['openMediaDb', '打开氢壳媒体存储'], ['readMedia', '读取氢壳媒体存储'], ['writeMedia', '写入氢壳媒体存储'],
        ['clearMedia', '删除氢壳媒体存储'], ['loadFontFace', '加载氢壳字体'],
      ]),
      shellLayout: wrapApi('ui', shellLayout, ['widthBucket', 'layoutStorageKey', 'snapRect', 'sanitizeShellLayout', 'defaultShellLayout', 'arrangeShellWindows', 'migrateLegacyShellLayout'].map((k) => [k, '读取氢壳布局函数'])),
    },

    admin: {
      exportAll: () => {
        need('admin', '导出全部数据')
        const owner = migrationOwner()
        const {payload: {app, exportedAt, count, data}} = exportMigration(MIGRATION_CATEGORIES.filter(x=>x!=='notes'||owner),owner)
        return {app, version:VERSION, exportedAt, count, data}
      },
      importAll: (payload, opts = {}) => {
        need('admin', '导入旧备份')
        return applyMigration(planMigration(payload,{merge:opts?.merge === true,legacy:true},migrationOwner()),migrationOwner())
      },
      exportMigration: (categories) => {
        need('admin', '选择性备份')
        return exportMigration(categories,migrationOwner())
      },
      previewMigration: (payload, opts) => {
        need('admin', '预览迁移')
        migrationPlan = null
        migrationPlan = planMigration(payload,opts,migrationOwner())
        return Object.freeze(migrationPlan.summary)
      },
      applyMigration: (preview) => {
        need('admin', '执行迁移')
        if (!migrationPlan || migrationPlan.summary !== preview) throw new Error('请重新预览后再导入')
        const plan = migrationPlan
        migrationPlan = null
        return applyMigration(plan,migrationOwner())
      },
      cancelMigration: () => { need('admin', '关闭迁移预览'); migrationPlan = null },
    },

    dom: {
      each: (sel, fn) => (need('read', '监听 DOM'), own(core.dom.onEach(sel, fn, { owner: rec.id }))),
      posts: () => {
        if (typeof document === 'undefined' || !document?.body) return []
        const out = []
        const walk = (el) => {
          const tag = el.tagName
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
          if (tag === 'LI') {
            if (el.classList.contains('post-entry')) { out.push(el); return }
            if (el.classList.contains('post-item')) return
          }
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
        }
        walk(document.body)
        return out
      },
      items: () => {
        if (typeof document === 'undefined' || !document?.body) return []
        const out = []
        const walk = (el) => {
          const tag = el.tagName
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
          if (tag === 'UL' && el.classList.contains('post-list')) {
            for (let li = el.firstElementChild; li; li = li.nextElementSibling) {
              if (li.tagName !== 'LI') continue
              const cl = li.classList
              if (cl.contains('post-item') && !cl.contains('post-entry') && !cl.contains('topic-collections-collection-row')) out.push(li)
            }
            return
          }
          if (tag === 'LI' && el.classList.contains('post-item')) return
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
        }
        walk(document.body)
        return out
      },
    },

    tabs: {
      post: (event, payload) => { need('events', '跨标签广播'); core.channel?.post({ plugin: rec.id, event, payload }) },
      on: (event, fn) => (need('events', '跨标签订阅'), own(core.bus.on(`tab:${rec.id}:${event}`, fn, { owner: rec.id }))),
    },

    election: (opts = {}) => {
      need('events', '参与选主')
      const el = new Election(api.tabs, {
        onPromote: opts.onPromote, onDemote: opts.onDemote, jitter: opts.jitter ?? 800,
        id: core.channel?.id ? `${core.channel.id}:${rec.id}` : undefined,
        beatMs: opts.beatMs, leaderTimeoutMs: opts.leaderTimeoutMs, scope: opts.scope,
      })
      el.start(); own(() => el.stop())
      return el
    },

    util: { esc, num, text, sleep, throttle, clone, satisfies },
    logger: core._pluginLogger(rec, loggingContext),
    log: (...a) => loggingActive() ? core.log(rec.id, ...a) : null,
    error: (msg) => loggingActive() ? core._reportError(rec.id, msg, 'module-error') : null,
    track: (event, detail) => loggingActive() ? core._writeLog('info', rec.id, event, detail, { event, kind: 'track' }) : null,
    onDispose: (fn) => own(fn),
  }
  if (typeof __LSB_BUILD_PROFILE__ === 'undefined' || __LSB_BUILD_PROFILE__ === 'dev') {
    api.ai = {
      throwIfAborted, createAnswerStream,
      diagnostics: Object.freeze({ normalizeEndpoint, classifyProbeResponse, redactDiagnostic }),
      trace: {
        sanitize: (ev) => sanitizeTraceEvent(ev),
        emit: (ev) => {
          need('events', '广播 AI 阶段事件')
          const safe = sanitizeTraceEvent(ev), checked = validateTraceEvent(safe)
          if (!checked.ok) return checked
          core.bus.emit('ai:trace', safe, { source: rec.id })
          return { ok: true, event: safe }
        },
      },
    }
  }
  return api
}
