# 文档索引

当前文档于 2026-10-31 按本地源码、构建脚本和测试配置核对；不代表对线上站点或商店发布状态的实时验证。

## 当前维护的文档

- [项目 README](../README.md)：安装方式、正式版与开发版差异、功能清单、插件模板和公共 API。
- [开发规范](CONVENTIONS.md)：套件收录、版本同步、请求权限、资源清理、构建与验证要求。
- [当前行为、限制与反馈](已知问题.md)：界面行为、LTS 范围、数据与权限边界，以及反馈需要的信息。
- [双界面阅读验收](reading-acceptance.md)：阅读路径、浏览器覆盖、旧跳过项的处置和复验命令。
- [统一阅读中心](reading-center.md)：最近阅读、稍后阅读、续读入口、本地数据规则和正式查询接口。
- [配置迁移](DATA-MIGRATION.md)：分类备份、预览合并和失败回退。
- [本地结构化日志](logging.md)：日志 API、面板与导出、保存上限、跨标签清除和隐私边界。
- [skin 源码入口](../plugins/skin/README.md)：`plugins/skin/` 模块清单、生成与校验流程及清理责任。

## 核对事实的代码入口

- 基座版本：[src/core/core-version.js](../src/core/core-version.js)；套件版本：[suite/version.js](../suite/version.js)。
- 完整、正式与 LTS 模块清单：[suite/order.js](../suite/order.js)。
- 公共插件 API：[src/core/api-factory.js](../src/core/api-factory.js)；站点适配：[src/site/index.js](../src/site/index.js)。
- 开发命令：[package.json](../package.json)；测试集合：[scripts/run-tests.mjs](../scripts/run-tests.mjs)；CI 顺序：[ci.yml](../.github/workflows/ci.yml)。

产品版本仅在当前 README 与开发规范中同步；发现当前文档与实现不一致时，以源码和测试核实后修正。
