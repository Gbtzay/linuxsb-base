# 开发规范

> 本文件维护当前开发约定，与 README 冲突时以这里为准。历史公告与阶段计划只记录当时的决策，不能覆盖本文件；代码与文档不一致时，应结合实现和测试核实后更新。文档分工见 [文档索引](README.md)。

## 1. 套件收录规则（核心规定）

**所有新写的功能模块一律归入完整套件清单**（`suite/order.js` 的 `ORDER`）。本地开发 Oxygen 使用全部 23 个模块，唯一 AI 模块为 `ai-summary`；正式 Oxygen 从完整清单中排除它，并保留 22 个非 AI 模块。

具体义务：

1. 插件文件放 `plugins/<id>.user.js`；
2. **必须登记**进 `suite/order.js` 的完整 `ORDER` 数组——构建期会强制校验，
   `plugins/` 下存在未登记的 `.user.js` 时打包直接失败（反向校验 ORDER 引用不存在的文件同样失败）；
   AI 模块登记在完整 ORDER 中，但正式 Oxygen 通过 `AI_MODULES` 明确排除；
3. 确实要独立发布、不进套件的，必须显式写入同文件的 `SUITE_EXCLUDE` 豁免名单并注明理由；
4. 登记后更新 `README.md` 插件表和该模块的测试；`test/suite.test.js` 的 `MEMBERS` 已直接导入 `ORDER`，不要再维护第二份成员数组；
5. 若新模块依赖其它插件，在 ORDER 里保持被依赖者在前。

### 模块自身质量要求

- manifest 完整：`id` / `name` / `version` / `requires: { base: '^2.4.2' }` / `permissions` / 可配置项走 `config` schema；仍声明旧 `^0.1.x` / `^0.2.x` 的插件由 2.x 兼容桥继续运行。
- 对外提供 `<id>:debug` RPC（测试与年度报告等聚合模块的统一挂点）；
- 至少一个测试用例（优先用 `test/fixtures/` 的真实页面快照）；
- 遵循现有模式：正/负缓存 + in-flight 去重、水位线 diff、单键存储 + 容量/时效修剪、
  巡检类并发用「在途 Promise 复用」而非 busy 布尔丢弃。

## 2. 版本约定

- 基座版本真源：`src/core/core-version.js` 的 `VERSION`（由 `src/core.js` 转出口）；`package.json` 与 `package-lock.json` 的项目版本同步；
- 套件版本：`suite/version.js` 的 `SUITE_VERSION`（被 `scripts/build-common.mjs` 与 `build-suite.mjs` 共享）；`suite/suite-center.js` 的 manifest 版本同步，构建和分发检查会校验一致性；
- 模块版本：**userscript 头部 `@version` 与 manifest 的 `version` 必须一致**。
  两处各有读者——套件 banner 读头部、套件总览卡片读 manifest（经 `LSB.info()`），
  漂移会让同一模块在两个地方显示不同版本，排障时对不上号。
  构建期强制校验（`build-suite.mjs`），不一致直接打包失败。
- **每一次插件开发推进都必须升版本**：只要修改 `plugins/<id>.user.js` 的行为、界面、权限、配置或对外协议，
  就必须把该插件的 `@version` 与 manifest `version` 同步提升，至少递增补丁号；不得用原版本号继续迭代。
  仅修改测试、文档或构建脚本不算插件开发推进，不要求伪造插件版本。
- 模块 `manifest.id` 必须等于文件名（`plugins/<id>.user.js`）：
  ORDER 登记、停用键 `disabled:<id>`、套件卡片查找全部以此为准。同样构建期校验。

## 2.1 源码卫生（构建/测试双重把关）

- 插件源文件**不得带 UTF-8 BOM**：套件是多个源文件字符串拼接，BOM 会落在产物中段，
  破坏该模块的 userscript 头部解析，且报错位置离真正原因很远；
- 统一 **LF 行尾**，避免 diff 噪音；
- 编辑插件时用 UTF-8 无 BOM 保存。在 Windows 上尤其注意：
  Windows PowerShell 5.1 的 `Set-Content -Encoding utf8` 会写入 BOM，`Out-File` 默认使用 UTF-16，
  都会损坏中文内容——**改插件请用编辑器或 Node 写入，不要用 shell 重定向**；
- `build-suite.mjs` 与两个分发检查器会拒绝 BOM/CRLF；`test/suite.test.js` 另有源码检查和五份产物的解析用例。

## 2.1.1 测试命令边界

- `npm test` 与 `npm run test:quick` 运行 `scripts/run-tests.mjs` 中固定列出的日常快速回归：基础通信、检查更新、基座、DOM、选主、错误隔离、首页回位、网络、路由、运行时能力、壳布局/媒体/滚动/令牌、站点解析、存储和测试调度器；快速集合当前不加载 `test/ai-*.test.js`，也不包含实时流、完整 skin、构建与套件契约等重型文件；
- `npm run test:core` 运行所有 `test/*.test.js` 中除 `test/ai-*.test.js` 外的文件，是完整非 AI 文件回归；`npm run test:all` 运行所有测试文件，是发布前的完整 Node 回归；
- `npm run test:ai` 只运行 AI 测试；`npm run test:live-feed` 运行实时流与已读专项；`npm run test:skin` 运行 skin 生成契约、单画布状态、样式生成、媒体生命周期、插件目录/搜索/导航、正文/历史生命周期、资料卡/站点卡片、在线状态、旧三栏右侧栏、配置适配、SPA 文档/缓存/事务和双界面阅读专项；
- 常规测试入口先只读校验生成的 `plugins/skin.user.js`。修改 skin 源文件后先运行 `npm run build:skin`，或由正常套件构建自动生成；不能用过期独立插件验证新源码。
- 新增非 AI 测试文件会自动进入 `test:core`，但只有在明确加入 `QUICK_FILES` 后才进入日常快速回归；新增 AI 测试必须通过 `npm run test:ai` 或 `npm run test:all` 验证。

### 开发环境与验证顺序

- 使用 Node.js 24，与 `.github/workflows/ci.yml` 一致；用 `npm ci` 安装锁定依赖。运行入口以 `package.json` 为准。
- 修改源码后，先运行相关专项测试；发布前依次构建开发版与正式版，再校验产物、跳过基线、完整 Node 回归和浏览器冒烟。完整测试中的套件、LTS 与构建配置用例会读取产物，不要用旧产物验证新源码。
- 发布验证顺序：`npm run build:dev` → `npm run build` → `npm run verify:profiles` → `npm run verify:test-skips` → `npm run test:all` → `npm run smoke:browser`。本地首次运行冒烟前用 `npx playwright install chromium` 安装浏览器；Linux CI 使用 `--with-deps` 安装系统依赖。
- `scripts/check-test-skips.mjs` 当前跳过预算为 0；旧 skin 用例已逐项恢复或归并，处置见 [双界面阅读验收](reading-acceptance.md)。不通过增加 skip 隐藏失败。
- `npm run smoke:reading` 使用 Chromium 和离线站点快照验证两种桌面界面、触屏视口及同上下文多标签；已接入 `smoke:browser`。截图、失败 trace 和结果保存在 `artifacts/reading-acceptance/`，可用 `READING_SCREEN_DIR` 改变输出目录。
- `npm run smoke:logging` 使用离线 Chromium 验证结构化日志面板、360px 触屏、legacy/iOS 27 与暗色、真实 JSON 下载、Oxygen/LTS 嵌入服务和双标签清除；已接入 `smoke:browser`，证据位于 `artifacts/logging-acceptance/`。
- `npm run smoke:topic` 验证两种界面的正文标题可见性、长短标题、原生裁剪保护、帖子滚动与软跳/历史恢复；已接入 `smoke:browser`。桌面 iOS 27 外层使用不可滚动的裁剪，避免楼层定位连带滚动 `body` 后将标题藏到固定栏后方。
- `npm run smoke:editor` 使用离线页面与捕获的原站编辑器代码，验证两种界面、桌面/触屏及减少动效下的表情弹层定位与点击、软跳/历史恢复、成功回复后的编辑器归位及失败草稿保留；所有非 GET 请求均阻断，不发送真实回复。已接入 `smoke:browser`，证据位于 `artifacts/editor-acceptance/`，可用 `EDITOR_SCREEN_DIR` 更改输出目录。正文切换动画不使用 `transform`，避免改变原生固定弹层的定位基准。
- `npm run smoke:site-adaptation` 使用离线原站快照验证新版包裹层、旧三段式/iOS 27 首页与帖子滚动桥、SPA 历史恢复、节点目录弹层层级及原生节点更新卡片接管；所有请求只读，不连接用户账号。
- 同一命令还验证接力弹窗打开/关闭与焦点恢复、帖子高亮、奖励提示、按图片原始尺寸缩放及固定宽度表情、私信入口和应用广场整页导航。`test/fixtures/capture-native-topic-readers.mjs` 校验公开脚本的 SHA-256；测试仅使用本地响应，不领取邀请码、不发私信、不扣积分。
- 正式产物与生成的独立 skin 随源码提交；CI 重建后用 `git diff --exit-code -- plugins/skin.user.js dist` 检查是否遗漏更新。开发产物留在 `dist-dev/`，不作为正式分发文件。
- 日常定向验证按风险选择现有用例；资源受限时使用 `node --max-old-space-size=512 --test --test-force-exit --test-concurrency=1 --test-name-pattern='用例名称' test/skin.test.js`，按组串行执行。`--test-force-exit` 只限制测试进程退出，不证明资源已释放；清理仍须由断言验证。轻量验证不替代上面的发布验证。
- 仅修改文档时核对链接、命令与源码事实，并运行 `npm run verify:profiles` 检查版本和模块说明；无需为文档改动升版本或重建脚本。

## 2.2 正式版（当前）

氢 **2.4.27** / 正式氧 **2.0.100** / LTS **2.0.100**。正式 Oxygen 收录 **22** 个非 AI 模块；开发版 Hydrogen + Oxygen 位于 `dist-dev/`，仅提供 AI 总结所需的流式、诊断、取消和 trace API，skin 保留 AI 总结历史目录入口，共 **23** 个套件模块，不构建开发版 LTS。正式 Hydrogen、Oxygen 与 LTS 均不含 AI 专用基座 API 或 AI 模块；各构建都不生成 AI 工作台卡片、快捷入口或事件桥接。Platform v2 已启用能力上下文、RequestBroker 与 ActionBroker；仍声明旧 `^0.1.x` / `^0.2.x` 的插件通过 2.x legacy facade 兼容桥继续运行。不得改对外产品名隐喻（H₂O 等）。

已移除行情采集（`title-quotes`）、UR 合成规划（`title-forge-planner`）与积分-称号工作台（`points-title-workbench`）。`points-ledger` **1.0.3** 恢复独立「积分趋势」面板页签并接入氢壳插件目录；原熔炼页材料选择增强拆分为独立模块 `title-forge-select` **1.0.0**（仅进入 Oxygen，不进入 LTS），支持在熔炼页全选材料、排除 SSR、默认排除 R 级“反贼”并恢复本地保存的勾选状态，不提交熔炼操作。

`reading-center` 1.1.3 提供双界面统一阅读入口（`reading-center:open`），通过 `resume-reading` 1.0.9 的 `resume-reading:list` / `resume-reading:get` 正式只读 RPC 读取断点，历史唯一来源仍是 `positions`；「我回过的」仅按需读取 `my-archive:participation` 的当前账号本地归档，不触发抓取。稍后阅读由中心独立保存，最多 500 帖，无自动过期；收起的帖子按已观察到的回复数恢复，可筛选已观察到新回复的追踪帖，不增加网络请求；不使用调试接口或 admin 跨模块存储，也不发起站内抓取或收藏写操作。新模块不进入 LTS，详见 [阅读中心](reading-center.md)。

- 油猴显示名为「氢」「氧」。Greasy Fork 列表 URL 仍可能带 `-beta` slug，以脚本头 `@version` 与油猴里的名为准。
- 基座推进：改了 `src/` 的运行时代码则氢补丁号 +1；插件推进：改了套件或模块则氧补丁号 +1；
  LTS `@version` 与当时氧号对齐。版本提升发生在本次推进中，不等到最后集中补号。
- 当前 `skin` 模块版本为 **2.0.86**。双界面的站点导航提供公开的应用广场入口，不接管需要登录的应用管理页。
- Oxygen 与独立 `skin` 均以 `@run-at document-start` 注入，且基座 `install()` 立即登记队列中的 `{ manifest, setup }` 插件对象并延迟到 `DOMContentLoaded` 激活，保证首访在原生 `defer` 列表脚本运行前让出无限滚动所有权，不阻塞「新帖子」软跳。默认使用旧三段式，可切换为 iOS 27 单画布。两种界面的帖子页顶栏只显示「LINUX SB」，原生帖子标题保留在正文顶部；滚动面板内的标题容器不参与纵向压缩，兼容站点原生溢出保护，避免长帖将标题挤成零高度。新版站点的 `/nodes`、`/node/<id>` 目录/节点阅读路由保留原生分页和节点标签，节点更新卡复用原节点；节点选择弹层位于氢壳栏位之上。新站点新增的 `.forum-enhancements-page-content` 包裹层接入旧三段式和 iOS 27 的 flex/滚动链，首页与帖子正文继续由中间面板滚动。浏览器标签页标题不受影响。回复成功后归还软跳后的空编辑器并展开、定位保存的回复，失败或新草稿不收起；正文过渡只做淡入，表情弹层继续按视口定位。开发 Oxygen 的插件功能目录保留 `ai-summary-history`；skin 不生成 AI 工作台卡片、快捷入口或事件桥接，既有布局与存储字段仍保留兼容。iOS 27 单画布软跳等待响应时保留旧正文与单一画布，仅显示顶端 3px、`pointer-events:none` 的进度线；验证后原子更新已有标题与 head 元信息并替换正文，通过正文聚焦和独立播报节点提供无障碍反馈。帖子页软跳默认开启，使用一次性键 `topicSpaNewWorldDefaultMigrationV1` 提升旧配置，之后尊重用户关闭选择；后退/前进恢复每个历史项的双轴滚动位置；恢复后的250ms内临时关闭当前滚动根的锚定，用户滚动输入、离页或新导航会提前归还原样式。关闭氢壳或停用插件会归还其接管前的浏览器滚动恢复模式。窗口滚动桥会在首次挂接时将原窗口位置迁到空的正文滚动根，并代理窗口滚动事件，让站点原生“返回顶部”继续可用。`/topic_collection/<id>`、写操作、事务页面及未通过同源/路由/响应验证的目标仍使用整页生命周期；旧正文过渡遮罩不再使用。整页导航必须在 document-start 进入离开态并隐藏原生首屏 UI；玻璃令牌只用于导航、工具与 Sheet，正文内容保持不透明，并提供减少透明度/动效的降级规则。外观设置使用 D 原生站点、A 平衡玻璃、B 沉浸视频、C 静态可读预设，移除文字/面板/强调色手动输入；旧颜色字段只保留迁移和令牌兼容，不再作为新设置入口。宽屏站点信息栏与状态栏并列，收起时显示「站点信息」，只在点击后展开；收起控件与状态栏共用同一套液态玻璃胶囊，不用方形底块。

- `api.parse.forums(doc)` 合并旧顶栏/抽屉/导航页与新版 `.forum-enhancements-left-navigation`，从独立名称、计数节点读取板块；不扫描正文链接。氢壳优先使用非空启动目录，空目录在渲染时重新读取当前原生导航，保留主题数缓存和「我的关注」，不持久化目录或新增轮询。

- 旧三段式左栏完整显示原生个人卡，不设高度上限或卡片内滚动；空间不足时整个左栏在固定顶栏与设置入口之间滚动。板块行最小高度为 26px，板块区独立滚动并保留 64px 最小高度、200px 最大高度，所有分类、主题数与选中态保留。工具默认折叠，支持鼠标及 Enter/Space 展开，软跳和工具目录更新保留展开状态；无可用工具时隐藏工具区并保留折叠节点，停用最后一个工具再启用仍保留展开或收起选择。600px 及以下的矮窗口缩紧左栏间距，iOS 27 单画布目录不受本次调整影响。

- 关注入口按实时 URL 判定文案与选中态；`follow_view=topics` 为帖子流，`following` / `followers` 为用户列表。`live-feed` **1.2.28** 与氢壳无限加载仅处理同源合法帖子标题链接，用户列表保留原生分页。基座在 document-start 过滤用户列表的原生无限加载配置；`api.runtime.nativeListOwned()` 在原生接管后保持文档级锁定，不能通过禁用配置或移除列表释放捕获的闭包。原生接管文档以及包含关注、屏蔽、隐私、资源投票或红包初始化控件的源/目标页面不软跳；广告持久节点不能绕过这些检查。普通帖子之间仍按既有开关软跳。

- 实时流检查归当前路由、出口和取消信号所有；校验排序、筛选、页码，`/` 与 `/index.php` 及参数顺序归一，锚点不另开内容流。换页取消旧请求，旧完成不能改写结果、退避或新任务计时器；缓存返回立即补查，同路由保留在途 Promise 去重和跨标签共享。普通新响应提交后的 `route:changed` 只重建基线，不额外重复 GET。
- 缓存补查先于选主完成时，上位复用仍有效的检查并分享已获取结果；不延迟首次补查，也不把失败或其他内容流的结果视作成功。列表更新、锚点和插入使用完整帖子 ID；氢壳下一页返回时合并当前列表 ID，覆盖实时流与缓存期间的新增行。
- 讨论串展开/收起仅更新当前分支并保留控件焦点；结构变化继续校验父子关系，只写入变化的结果。新路由携带有效在线名单时遵守刷新间隔；缓存恢复或名单缺失仍立即补查。在线名单与后台首页存档共享首页请求及短期有效响应，统一要求服务端重新验证；调用方取消不能影响其他消费者，旧生命周期不能回写名单。

LTS 是另一条线，产物 `dist/linuxsb-lts.user.js`，油猴名 **LINUX.SB（LTS）**。一份脚本含基座与精简功能包（`ORDER_LTS`：楼层统计、断点续读、已读、首页回位、主楼预览、未读哨兵、签到日历、积分、配置迁移、年度报告、氢壳、实时流）。切到 LTS 前先在原渠道导出本地备份，再停用而非卸载原渠道；只启用 LTS 并核对其支持的数据后，再决定是否卸载。商店页：https://greasyfork.org/zh-CN/scripts/593319-linux-sb-lts 。LTS 仍冻新功能，只修装不上、页面花、请求打爆、数据丢。

面向使用者的当前行为、限制与反馈说明见 [已知问题.md](已知问题.md)。旧版招募和功能征集公告已归档，不能用来判断当前功能范围。

## 3. 已知约束（勿踩）

- 站点无限滚动下启动快照会过期 → 增量一律走 `dom:list-added` / `topic:posts-added` / `route:changed`；
- 所有站内请求必须走基座网络层（限速队列 + CSRF），禁止裸 fetch 同源页面；
- 写操作（write 权限）提交前必须有确认弹窗；Agent 类工具再加显式开关双重门。

### 运行时缓存与增量处理

- 日志属于共享基座服务，使用 `api.logger.debug/info/warn/error` 与固定插件作用域；`api.log/error/track` 继续兼容，track 不计入错误。禁止提交凭据、正文与私人内容，模式脱敏不能识别任意未标记秘密。查询与诊断导出使用 `LSB.logging`，上限、字段、清除及跨标签尽力协调的边界见 [本地结构化日志](logging.md)。
- `api.ui.tab` 的 render 可返回清理函数；UI 在替换、注销活动页签、设置切换与关闭时调用一次。面板内订阅、计时器与下载 URL 必须归这个渲染周期所有，不依赖插件长期 disposer 才清理。

- GM 存储只有在键变更监听可用时才使用内存缓存；跨标签写入使对应键失效，监听不可用时直接读取持久值。`api.store.watch` 是本地 Store 通知，不等于跨标签变更订阅。
- RequestBroker 只合并同一插件上下文、路由和请求选项下的并发站内 GET；写请求、站外请求、带正文或流式请求不参与合并。每个调用方独立取消、解析响应，已完成请求不留作响应缓存。
- DOM 增量扫描只处理最外层新增子树；保持 `api.dom.each` 的每元素一次语义，不因兄弟节点批量加入而重扫整个旧列表。

### 3.1 写权限的边界（不可绕过）

通用站内请求的权限按**方法**判定；固定语义适配器的权限需要单独说明：

- `api.actions.*` 需要 `write`；
- `api.net.raw()` 对**站内非幂等方法**（POST/PUT/PATCH/DELETE）同样需要 `write`——
  不要试图用 `net.raw` 代替 `actions` 来规避声明；
- 直接发起站内 POST 的模块必须在 manifest 里如实写上 `write`（如 `checkin-calendar` 的一键签到）；
- `api.net.search(q, field)` 是固定的只读搜索适配器，要求 `read`，内部使用 POST 获取并验证结果页；这是适配器的受限查询语义，不允许只声明 `read` 的插件直接发任意站内 POST。旧 `api.actions.search` 仍要求 `write`；
- 非幂等请求默认 **不重试**。要重试必须显式传 `retry`，并确认该端点幂等
  （重复回复/重复签到不可撤销）。

旧 `api.actions.*` 经 `ActionBroker.legacy` 执行能力和生命周期检查，确认界面仍由插件负责，不能假设兼容入口自动弹窗。新的动作提供方遵循 `prepare/confirm/execute` 流程；结果未知时只运行提供方的只读检查，不自动重放。

### 3.1.1 限速队列的边界

- 站内队列属于当前页面的基座实例，默认间隔 900ms；跨标签巡检用选主减少重复流量。队列不控制其它标签或站点原生请求，不能承诺绝不触发服务端限流。
- **站外**请求（`external:true`）默认**不进**闸门。理由：闸门保护的是站点，
  而一次 LLM/外部 API 调用可能挂 60s+，占住闸门会让实时流、哨兵等站内功能的
  站内请求全部饿死。需要排队时显式传 `queue:true`；
- 外部调用记得放宽 `timeout`（默认 20s 是按站内页面定的），并把超时值做成配置项——
  用户的模型和网络差异很大。

### 3.1.2 调用付费接口的模块

- **提示词长度必须有真实上限**：所有拼进提示词的部分都要计入预算，
  不能只截其中一段（`ai-summary` 曾只截回复、主楼原样发出，`maxChars=12000` 时实际发出 3 万字）；
- **缓存键必须覆盖一切影响输出的因素**：提示词风格、用户附加要求、模型名、采集范围/页码。
  漏一项就会「改了设置却拿到旧答案」，且界面上看不出错；
- **成本要可见**：结果里显示实际送入字符数、是否截断、耗时；
- 并发要挡住：请求在飞时重复点击不得发起第二次。

### 3.2 资源必须自己收摊

插件持有的一切「基座不知道」的资源，都要在 `api.onDispose()` 里释放。停用插件后不得留下任何活动：

- 基座托管的 `api.net.*` 请求自动绑定插件 `api.signal`；停用、离页或 `shutdown()` 时会先 abort 在途请求，再执行 disposer；
- 需要把自己的异步流程接到生命周期时，传入 `api.signal`，并在捕获 abort 后安静退出，不要把停用当成业务错误上报；

- `setInterval` / `setTimeout` → `clearInterval` / `clearTimeout`；
- `window` / `document` 上的 `addEventListener` → 对应 `removeEventListener`
  （**包括 `pagehide`、`visibilitychange` 这类容易漏的**）；
- 自己 `appendChild` 到 `body` 的浮层/浮卡/提示条 → `remove()`；
- 长轮询 while 循环 → 用 generation 令牌或 flag 让在途循环醒来即退，并防重入；
- 改过的全局状态（如 `document.title` 角标）→ 还原。

`api.on` / `api.dom.each` / `api.ui.tab` / `api.election` 由基座托管，无需手动清理。
新增模块请顺带在 `test/hardening.test.js` 补一条「停用即收摊」用例。

### 3.2.1 非沙箱与外部请求

权限检查是基座 API 的调用约定，不是浏览器沙箱。独立油猴脚本与基座共享页面 JavaScript 上下文，
因此只能安装可信来源的模块，不能把 `permissions` 当作恶意插件隔离边界。

- `api.net.raw()` 的站外请求必须同时满足插件声明 `net`、传入 `external:true`，并使用 HTTP(S) URL；基座拒绝非 HTTP(S)、用户信息和 fragment；
- `GM_xmlhttpRequest` 以匿名模式发出站外请求，不携带 linux.sb Cookie；`@connect *` 只为用户自定义 LLM/本地桥接端点保留，不能替代 `net` 权限；
- API Key 只能放脚本存储，禁止进入日志、错误条目、诊断摘要、事件 payload 或 URL 查询参数；
- 需要更窄的出站范围时，拆成独立脚本并在该脚本的 userscript 头中收窄 `@connect`，不要把限制寄托在插件自报权限上。

### 3.3 跨标签单例（选主）

需要「多标签只让一个干活」的模块（巡检、轮询、通知）一律用 `api.election({...})`，
不要自己写心跳。在心跳可达的稳定窗口内，协议应**收敛到一个 leader**；启动、掉线检测和冲突仲裁期间可能存在短暂无主或多主，不能把它当作分布式事务锁。需要防止的持续异常是：

- 破成 0 个 → 该模块在所有标签上都停摆，且界面无任何异常表现（最难发现的一类故障）；
- 破成 ≥2 个 → 请求翻倍、通知重复、可能触发站点限流。

协议要点（改 `src/election.js` 前先读懂）：

- 心跳带 `{ id, role }`。**冲突只在「双方都自称 leader」时存在**，由 id 较大者让位，
  确定性且无环（双方独立计算得到同一结论）；已在任者一律留任，避免无谓易主。
- 补位条件是「多久没收到 **leader** 的心跳」，不是「多久没收到任何心跳」。
  后者会活锁：双方都退位成 follower 后仍在互发心跳，超时条件永不成立。
- 上位/让位立即广播一次（跳过节流），让冲突在毫秒级暴露而非等一个心跳周期。
- `leaderTimeoutMs` 会被抬到至少 `2 × beatMs`，防止正常抖动被误判成「leader 已死」。

模块侧惯例：门禁写 `election.role === 'follower'`；调试接口暴露
`election: () => election.state()`（含 id/leaderId/距上次 leader 心跳）。
协议改动必须同步 `test/election.test.js`。

## 4. 目录约定

- `src/core.js`：基座装配、注册、生命周期、导航与错误记录；`src/core/` 按职责提供 `panels/*`、`api-factory.js`、`permissions.js` 和 `core-version.js`。
- `src/runtime/`：能力上下文、RequestBroker、ActionBroker、路由指纹与诊断脱敏。
- `src/shell/` 与 `src/ai/`：分别存放壳原语与开发版 AI 公共设施；`src/shell-canvas.js` / `src/shell/canvas.js` 保留旧画布入口兼容转出口。
- `src/site/`：`routes / selectors / chrome / parsers / snapshot` 与 document-start 原生列表兼容 helper，`src/site.js` 为 `export * from './site/index.js'` 垫片。
- `suite/version.js`：套件 `SUITE_VERSION` 单点真理；`scripts/build-common.mjs` 收敛构建公共逻辑。
- `test/helpers/setup.js`：共享 `makeDom / tick / until`，减少测试前言重复。
- `plugins/<id>.user.js`：除 skin 外的插件源码。skin 的唯一编辑入口是 `plugins/skin/` 内的 29 个显式模块与 `skin.template.js`；逐模块接口见 [skin 源码入口](../plugins/skin/README.md)。`scripts/build-skin.mjs` 决定模块清单和唯一注入点，`readPluginSource('skin')` 按模板组合，套件构建自动刷新生成的独立脚本 `plugins/skin.user.js`。`verify:skin`、分发校验和常规测试入口只读检查同步，不编辑生成文件；正式与开发套件按既有配置裁剪 AI。
- 模板保留 manifest、模块装配、公共注册、旧三栏渲染及视图/路由适配；状态/样式模块保持纯函数，持有资源的控制器负责释放自己的节点、监听、请求和媒体。运行时控制器编排临时卸载与彻底停用，画布宿主管理画布 DOM、面板事件及局部挂载/卸载。保留初始化次序、延迟 getter、真实节点身份和现有清理顺序；不得通过重复状态或重复注销补接线。
- 公共 UI 控制器、设置页、事件和 DOM 订阅由 `src/core/api-factory.js` 的 `own()` 登记，core 按登记顺序释放。SPA 的 `unbind()` 调用历史控制器 `dispose()`，归还浏览器滚动模式；媒体 `reset()` 可重用、`dispose()` 永久停用。原窗口化开关仍关闭。`src/shell/canvas.js` 仅作兼容转出，旧章节参考副本已移除。
- 既定 skin 25 阶段路线已完成，剩余模板是维护边界，后续工作由实际需求或缺陷驱动，不自动继续拆分阶段。

## 5. 文档维护

- `README.md` 负责安装、功能和公共 API；本文件负责开发约定；[已知问题.md](已知问题.md) 负责当前行为、限制与反馈。入口集中在 [docs/README.md](README.md)。
- 版本和模块数从 `src/core/core-version.js`、`suite/version.js`、`suite/order.js` 核对；只在当前 README 与规范中同步版本。
- 功能已实现或策略已改变时，从当前文档删除相反的旧限制。
