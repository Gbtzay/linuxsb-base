# skin 源码入口与维护边界

`plugins/skin/` 包含 `skin` 插件的拆分源码模块与装配模板 `skin.template.js`；`plugins/skin.user.js` 为生成的可安装独立脚本，请勿直接编辑。

## 生成与校验

```bash
npm run build:skin   # 从 plugins/skin/ 生成 plugins/skin.user.js
npm run verify:skin  # 只读校验 plugins/skin.user.js 与源码一致
npm run test:skin    # 运行 skin 相关单测与双界面阅读回归
```

`scripts/build-skin.mjs` 按模块清单将各模块剥离顶层 `export` 后注入 `skin.template.js` 的唯一 `// @LSB_SKIN_*` 标记，校验无 BOM/CRLF、AI 标记配对及语法正确。`build-suite.mjs` 和 `build-lts.mjs` 自动同步 `plugins/skin.user.js`。

## 维护边界

- 状态（`canvas-state.js`）与样式（`styles.js`）保持纯函数。
- 正文、搜索、资料卡、顶栏、站点卡片、旧三栏、SPA、无限滚动、在线状态、时间轴、选择、媒体与浮层布局控制器各自负责释放其持有的节点、监听器、请求与帧回调。
- `window-controller.js` 仅保留已退役窗口化模式的兼容桩（`enabled()` 恒为 `false`）。
- 公共 UI 控制器、设置页、事件和 DOM 订阅由基座 `api-factory.js` 的 `own()` 托管释放。
