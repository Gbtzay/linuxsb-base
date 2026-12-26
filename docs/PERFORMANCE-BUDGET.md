# 本地性能预算

本地开发验收，不是自动发布门槛，也不采集远程统计。先保留**改动前的源码、离线夹具和重建后的 dist**（包括未提交修改），再构建候选版。比较需要同一台机器、同一 Node 版本、同一依赖与相同离线数据。关闭或暂停同时运行的测试、构建和其他重负载，基线和候选连续执行。报告不要提交到仓库。

```text
node scripts/performance-budget.mjs capture <baseline-checkout> <new-baseline.json>
node scripts/performance-budget.mjs capture <candidate-checkout> <new-candidate.json>
node scripts/performance-budget.mjs compare <baseline.json> <candidate.json>
```

每次采样顺序执行 5 批 `bench:base`、`bench:extra`、`bench:all-in-one` 的原生脚本，每个工作负载取各批 p50 的中位数，统一输出毫秒，并保留五个样本。四个启动场景覆盖 Legacy/iOS27 和列表/主题页，使用新建 JSDOM 窗口、排除 DOM 创建时间，不等同真实浏览器或完整页面导航。列表增量使用 20 个条目，主题使用 20 条回复；Extra 使用原跑分内置的固定合成数据和当前实现耗时，功能等价断言失败时中止。采样会核对夹具、参考实现、跑分脚本、依赖锁文件与 Extra 构建产物；不同运行环境或输入的报告拒绝比较。对工作区的读写应在采样期间暂停。

候选版单项中位数比基线高 **超过 10%**，退出状态 2，须无并发重负载复测；仍超出时解释代价或优化。Extra 未压缩产物 `dist/linuxsb-extra.user.js` 比基线增大 **超过 5%** 也返回 2。进入本轮前的 Extra 2.4.18 为 **1,779,230 字节**（5% 上限为 **1,868,191 字节**）；时延基线必须实际运行后记录，不从旧版或包大小推断。退出 0 代表本次比较无超限；退出 1 代表输入不兼容或采样失败。
