# Extra：服务器行情（第一阶段测试候选）

## 使用
- 默认仍为本地站内分页采集；只有在「积分-称号工作台」插件设置中选择「服务器 · linuxsb-wiki.ccwu.cc」才启用。关闭旧版 Extra/氢氧/LTS 后单独启用测试候选，避免多套基座同时运行。候选采用不同脚本名/namespace，关闭自动更新，正式版本和用户原配置不会被覆盖。不同 userscript 管理器的 GM 存储隔离行为以实际为准，迁移前备份原设置。
- 每五分钟由原有跨标签选主机制请求服务器一个完整快照；手动刷新复用当前轮询窗口内的缓存，浮窗不增加服务器轮询频率。切换来源会取消旧请求；本地采集原有逻辑保留。
- 服务端时间 `fetchedAt` 是采集时间，而非客户端下载时间。完整快照才可进入行情；请求失败或超过十分钟未更新时显示陈旧数据。304 或相同 snapshotId 不产生新样本；429 尊重 Retry-After，其他故障保留旧缓存及退避。不会自动访问本地行情作为服务器失败的替代来源。

## 安全、价格口径与边界
- 唯一允许的公开外部传输为 Extra 内部专用 `GET https://linuxsb-wiki.ccwu.cc/api/v1/market/snapshot` + `GET https://linuxsb-wiki.ccwu.cc/api/v1/market/history`。本插件选用标准 CORS fetch：`credentials: omit`、空 referrer/`no-referrer`、`redirect: error`，只发送 Accept 和已验证的 If-None-Match；无 Cookie、CSRF、账号标识、库存、积分或其他个人数据，也不扩大通用 Hydrogen `net` 权限或 `@connect`。该固定传输是 Extra 自身受限实现，不暴露可任意指定 URL 的通用网络接口。若浏览器、CSP 或管理器拒绝访问，保留有效缓存并显示失败，绝不降级到携带凭据的请求。
- 原有站内 broker 的站外请求会要求通用 `net` 权限，且目前响应表示不适合直接消费 304/ETag/Retry-After；本候选不修改共享 broker。后续若需要 CSP 兼容，可评估专用限定端点 capability，不扩大域名白名单。
- 只接收 schemaVersion 1、asking_price、完整一致的覆盖统计、有限输入大小与唯一有效挂单 ID。失效或倒退快照不覆盖有效缓存。独立缓存和当前服务器模式会话观察序列与原本地行情分开；切回本地立即释放服务器内存历史，重新启用或重启时恢复最新完整快照，不把服务器历史填进本地序列。价格仍为挂牌中位/高低，不是成交；服务器源不估算成交量或笔数，也不把撤单推断成成交。
- `/api/v1/market/history` is now fetched on demand for up to four current anchors plus the selected title. Charts use asking_floor_price only, separate from local/current-session median and index history. No fabricated gap values or inferred trades. Anonymous fixed GET, bounded 500 candles and board-local 32-query cache, cancelled on switching source or disposal; repeated snapshot updates do not poll historical data.

## 性能与内存
- 本地模式不创建服务器行情 store、不读取服务器缓存、不订阅服务器缓存消息；轻量数据源配置监听保留，用于跨标签切换。
- 仅模块亲自校验并深冻结的标准化快照与缓存对象允许身份快路径，外部新对象仍完整验证。相同快照/ETag 的 304 不重新计算行情、不写快照存储；元数据变更仍持久化，不同内容使用相同 ID 则拒绝。
- 服务器会话历史准确保留近 24 小时、最多 288 次实际快照、60,000 个历史称号行，以先到达的上限为准；单次完整 20,000 条挂牌不截断。历史 CSR 的快照与行容量分别硬限制 288 和 60,000；独立远端标题字典至多 80,000 个键，过限时仅重映射保留样本，单标题列从 1 行按需增长、退役列释放、稀疏列缩容；K 线缓存最多 16 个。极端标题变化不会扩大本地行情字典。规划器按已知配方/库存等本地键构建映射，远端完整原始盘口仍由行情 UI 提供。
- 远端价格不伪造缺失桶或成交；本地既有保留天数、价格和成交估算语义不受限制。

## 2.4.21
- Explicit 5m/15m/1h/4h/1d history periods, at most 500 buckets per query; manual reload. No history requests while the market embed is collapsed; per-tab 20 requests/minute and per-board 4 simultaneous, 32 cached. Missing buckets remain missing.
- Local watchlist (100 titles), inclusive low/high asking-floor alerts with an enable switch; evaluate only fresh complete snapshots collected by the leader; persist source-specific crossing state; no additional polling or notification permission.
- Detail analysis: lowest-price historical close change, observed quantity change when available, current quantity per price level (first 8 levels); never infer trading.

## 2.4.27
- 历史请求临时失败不丢弃已有图线；历史手动刷新遵守服务端退避；有失败项时仅重试失败项，其他情况下仍可手动更新已显示的历史。有响应但无历史记录与传输失败分别显示，普通快照更新不轮询历史。
- 服务端 K 线按有记录的周期排列，缺测时标明缺失桶数量，折线仍按时间留空。既不插值或补零，也不把挂牌推断为成交。
