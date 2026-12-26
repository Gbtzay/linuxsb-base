# 本地结构化日志

Hydrogen 2.4.5、Oxygen 2.0.68 与 LTS 2.0.68 共用基座日志服务。日志只留在当前浏览器的油猴存储或 localStorage 中；服务不请求远程收集端、不拦截全局 console，也不读取页面正文、账号或配置快照。LTS 使用同一基座服务，没有新增套件模块。

## 插件 API

`api.logger` 是不可变的当前插件作用域句柄，提供 `debug/info/warn/error(message, data)`。方法返回脱敏后的独立记录；拒绝或停用后返回 `null`。`child({correlationId})` 只增加关联 ID，不能改变插件作用域。日志失败不会影响调用者的正常行为。

```js
api.logger.info('加载完成', { rows: 12, durationMs: 45 })
const operation = api.logger.child({ correlationId: 'refresh-12' })
operation.debug('开始刷新')
operation.warn('部分结果不可用', { status: 503 })
```

兼容入口 `api.log(...args)`、`api.error(error)`、`api.track(event, detail)` 仍有效。`track` 产生信息记录，不计入错误。`LSB.logs()` 返回按时间正序排列的 `{ts, scope, args}` 独立快照；`LSB.errors()` 返回倒序排列的 `{t, id, kind, phase, msg, stack, where, page, n}` 错误快照。`LSB.clearErrors()` 只清除错误。`core:error-logged`、`plugin:error`、`core:errors-cleared` 保持兼容，重复错误通知带更新后的次数。

## 查询与导出

`LSB.logging` 提供 `query(filters)`、`status()`、`export(options)`、`clear(options)`，不暴露原始存储。查询返回倒序独立快照，修改结果不能改写日志。

```js
const filters = {
  levels: ['warn', 'error'],
  scope: 'reading-center',
  sessionId: LSB.logging.status().sessionId,
  since: Date.now() - 86400000,
  q: 'refresh',
  limit: 100,
}
const rows = LSB.logging.query(filters)
const filtered = LSB.logging.export({ filters })
const diagnostic = LSB.logging.export({ filters, diagnostic: true })
LSB.logging.clear({ errorsOnly: true })
```

`levels`、`scope` 与 `sessionId` 精确匹配；`since` 是毫秒时间戳；`q` 对消息、作用域、事件、已脱敏数据与堆栈作不区分大小写的搜索。单次查询最多返回 1000 条。

记录字段为 `{id, ts, firstTs, level, scope, event, message, data?, stack?, where?, page, sessionId, correlationId?, kind?, phase?, count}`。`ts` 随重复记录更新，`firstTs` 保留首次时间；`page` 只表示页面类型。公共只读 `sessionId` 标识当前页面生命周期，同页基座重启保持标识；新标签或整页导航创建新会话。

导出是 JSON 对象 `{schemaVersion:1, exportedAt, sessionId, status, records, environment?}`。普通导出只包含筛选结果与状态；诊断导出额外包含基座版本、构建产品标识、插件 `{id, version, state}`，没有用户身份、配置或页面快照。自行传入环境对象不能扩大公共导出的字段范围。导出的内容在写入时已脱敏，并经过导出边界处理。

## 面板与资源

现有「运行日志」页签提供级别、模块、时间、会话与搜索筛选，显示匹配数量、存储健康与丢弃数量。每条记录只显示一次；展开记录可查看事件、关联 ID、重复次数、结构化数据与堆栈。日期包含年月日，便于比较跨页历史。

暂停会冻结实时显示；修改筛选仍会执行新查询，恢复后显示当前结果。JSON 和诊断按钮均使用当前筛选。清空错误与清空全部分别确认，影响所有可访问的本地会话。面板关闭、切换页签或设置、注销活动页签和基座关闭时，会清理刷新计时器、事件订阅及下载对象 URL。渲染函数可返回可选清理函数；UI 在替换或关闭其内容时调用一次，兼容原来没有返回值的插件面板。

面板每批通知延迟 150 ms 更新行与状态，保留搜索节点、焦点、选择、展开状态与滚动位置。localStorage 的跨标签 storage 事件触发刷新；GM 存储可在显式筛选或重开时读取最新跨标签历史。基座设置中的「控制台调试输出」只控制脱敏后的控制台输出，不关闭本地信息、警告或错误日志。

## 保存上限

- 当前页面内存保留最多 500 条，`debug` 只留内存。
- 每个会话使用 `logs:v1:session:<sessionId>`，最多 200 条持久记录、128 KiB，保存信息、警告与错误。
- 全局保留最新 8 个会话分片与 7 天历史。超过 8 个同时活动的会话时，较旧分片可能被淘汰。
- 单条记录最多 8 KiB UTF-8。作用域、事件与关联 ID 最长 120 字符，消息 1600、堆栈 2400；数据另受深度、字段数、字符串与总大小限制。
- 相同级别、作用域、事件、消息、分类、阶段、关联 ID 与数据在滚动 2 秒窗口内合并；保留第一条的堆栈和位置，更新时间与次数。
- 每个作用域每 10 秒最多接收 100 条新记录，先合并再限流；状态中的 `dropped` 显示当前实例被限流丢弃的数量，不产生递归日志。

普通写入批量延迟 300 ms，错误请求立即刷新；pagehide、页面隐藏与基座关闭会刷新。写入通过读回确认，失败时显示存储不可用，保留有界内存并允许后续刷新恢复。旧 `errorlog` 经脱敏导入稳定的历史分片，只有确认保存后才删除旧值；历史 track 转成信息记录。

每个会话独立追加，避免两个标签覆写同一数组。`logs:v1:clear` 与 `logs:v1:errors-clear` 分别作全量及错误清除标识；查询、写入、刷新重读这些标识，旧标签的待写记录不会在清除后复活。GM/localStorage 不提供事务，因此同时清除与写入只尽力协调，不保证线性一致、完整审计轨迹或无损崩溃恢复。

## 隐私边界

脱敏发生在内存、存储、总线、console 和导出之前。正文、prompt、content、config、header、cookie、credential、password、key、token 等敏感字段被保守移除或替换；文本中的授权格式、凭据赋值、API Key 模式和 URL 的查询、片段、用户信息同样处理。请求日志只保存路径、状态、关联 ID 与非负耗时，不保存请求或响应正文。

不会调用输入的 getter、`toJSON`、DOM 内容或不支持的类对象；循环、超大数据、跨域 Error、BigInt、抛错代理不会让日志异常逃逸。模式脱敏无法识别普通文字里任意未标记秘密；插件作者仍必须避免提交凭据、页面正文、私人对话和用户内容。分享诊断前仍应检查导出文件。

## 验证

使用 Node.js 24。`node --test --test-force-exit test/logging.test.js test/logging-integration.test.js test/logging-panel.test.js` 验证服务、兼容与面板；先 `npm run build:dev`、`npm run build`，再运行 `npm run smoke:logging` 检查真实产物。浏览器只使用拦截的离线快照，覆盖 Hydrogen 原生面板、legacy/iOS 27 桌面与 360px 触屏、暗色、Oxygen/LTS 嵌入服务、真实 JSON 下载、清理以及同上下文双标签追加与清除。截图、下载和结果位于 `artifacts/logging-acceptance/`，可用 `LOGGING_SCREEN_DIR` 改变目录。这些证据不代表在线站点操作验收。
