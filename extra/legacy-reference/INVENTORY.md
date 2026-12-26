# Legacy Points-Title Workbench Inventory & Constraints

Recovered verbatim from git `HEAD` (`46908fc9`) into `extra/legacy-reference/` (26 files total).

## 1. Recovered Files (`extra/legacy-reference/`)

- **Legacy Plugins (3)**
  - `extra/legacy-reference/plugins/title-quotes.user.js` (v1.0.20, 1744 lines)
  - `extra/legacy-reference/plugins/title-forge-planner.user.js` (v0.1.3, 1449 lines)
  - `extra/legacy-reference/plugins/points-title-workbench.user.js` (v0.1.0, 612 lines)
- **Legacy Tests (3 — outside `test/` so `test:all` / `verify:test-skips` ignore them)**
  - `extra/legacy-reference/tests/title-quotes.test.js` (61 tests, 1355 lines)
  - `extra/legacy-reference/tests/title-forge-planner.test.js` (23 tests, 621 lines)
  - `extra/legacy-reference/tests/points-title-workbench.test.js` (17 tests, 337 lines)
- **Legacy HTML Fixtures (3)**
  - `extra/legacy-reference/fixtures/gacha.html`
  - `extra/legacy-reference/fixtures/gacha-profile.html`
  - `extra/legacy-reference/fixtures/gacha-recipes.html`
- **Legacy Plans (8)** under `extra/legacy-reference/docs/superpowers/plans/`
  - `2026-08-26-title-quotes.md`, `2026-08-26-title-quotes-candles.md`, `2026-08-27-title-quotes-bar-min.md`, `2026-08-27-title-quotes-board.md`, `2026-08-27-title-quotes-float.md`, `2026-08-27-title-quotes-volume-est.md`, `2026-10-07-title-forge-planner.md`, `2026-10-07-points-title-workbench-implementation-plan.md`
- **Legacy Design Specs (9)** under `extra/legacy-reference/docs/superpowers/specs/`
  - `2026-08-26-title-quotes-design.md`, `2026-08-26-title-quotes-candles-design.md`, `2026-08-26-title-quotes-line-toggle-design.md`, `2026-08-27-title-quotes-bar-min-design.md`, `2026-08-27-title-quotes-board-design.md`, `2026-08-27-title-quotes-float-design.md`, `2026-08-27-title-quotes-volume-est-design.md`, `2026-10-07-title-forge-planner-design.md`, `2026-10-07-points-title-workbench-design.md`

---

## 2. Site URLs, Routes & DOM Selectors

### Site URLs & Hydrogen `api.page.type` (`src/site/routes.js`, `src/site/chrome.js`)
- `/gacha` (`gacha`) — gacha pools, draw costs, full title catalog
- `/gacha_market` (`gacha_market`) — paginated listings (`/gacha_market?p=1..N`, `MAX_PAGES = 40`, ~24 cards/page)
- `/gacha_profile` (`gacha_profile`) — owned title inventory
- `/gacha_recipes` (`gacha_recipes`) — UR forge recipes & fees
- `/gacha_forge_center` (`gacha_forge`) — forge material selection form
- `/gacha_recycle_center` (`gacha_recycle`)
- User points source: `api.me.uid`, `api.me.points`, `api.me.rank` (from `.sidebar-card.user-card .user-rank`, format `group · points`; note edge case: `points === 0` is only valid if text after last `·` in `rank` contains `\d`, otherwise treat as `null`!)

### DOM Selectors by Page
- **Market (`/gacha_market`)**:
  - Cards: `.gacha-market-card`
  - Name: `.gacha-title-name`; Rarity: `.gacha-title-rarity`
  - Price: `[data-gacha-market-price]` attribute
  - Listing ID: `input[name="listing_id"]` value
  - Quantity: `.gacha-market-meta` matching `/剩余\s*(\d+)\s*个/` fallback `input[name="quantity"][max]` fallback `1`
  - Pagination: `a[href]` matching `/[?&]p=(\d+)/` (capped at `MAX_PAGES = 40`)
  - Embed insertion point: `.gacha-market-section` whose `h2` matches `/在售(交易|列表)/` (insert `<section class="lsb-title-quotes-embed">` before it)
  - Challenge check: strip `script,style,noscript,template` (avoid false-positive on normal Cloudflare beacon script!) then test `/cloudflare|checking your browser|challenge/i`
- **Recipes (`/gacha_recipes`)**:
  - Structured fixture & live site dual-support: `[data-gacha-recipe], .gacha-recipe-card`
  - ID: `[data-recipe-id]` or `form [name="recipe_id"]` value
  - Target: `.gacha-recipe-target .gacha-title-badge` (`.gacha-title-name`, `.gacha-title-rarity`, or class `gacha-(?:title|pool-rarity)-(ur|ssr|sr|r|n)`) or `[data-target-name]`/`[data-target-rarity]` or text fallback
  - Fee: `[data-fee]` or `/(?:费用|消耗|积分)\s*[:：]?\s*([\d,]+(?:\.\d+)?)/` (defaults to `0` for `.gacha-recipe-card` if absent)
  - Materials: `.gacha-recipe-materials > span` (live, `owned/qty` slash text) or `[data-gacha-material]` (`[data-name]`, `[data-rarity]`, `[data-qty]` or `×qty`)
  - Missing material rarities resolved via `resolveRecipeRarities` using `titleCatalog` + market keys + inventory keys (only when unique rarity for name)
- **Gacha Pools (`/gacha`)**:
  - Structured: `[data-gacha-pool]` (`data-pool-id`, `data-pool-label`, `data-draw-cost`), child `[data-gacha-outcome]` (`data-name`, `data-rarity`, `data-probability` in `0..1` or `%`)
  - Live site: `.gacha-pool-section .gacha-pool-rarity` (`.gacha-pool-rarity-label`, `.gacha-pool-rarity-count` `/([\d,]+)\s*种/`, `.gacha-pool-rarity-rate` `/([\d.]+)\s*%/`) + `.gacha-all-item` (equal probability within each rarity) + `.gacha-pull-btn[data-cost]` with class `gacha-pull-(\d+)` (lowest per-draw `cost / count`)
  - Probability completeness: `Math.abs(total - 1) <= 1e-9` and no positive rate with 0 titles
- **Inventory (`/gacha_profile`)**:
  - Page recognition: `.gacha-profile-page` or `[data-gacha-profile]`
  - Items: `[data-gacha-owned], .gacha-profile-item` (badge `.gacha-profile-badge`, qty in `.gacha-status-tag` or `data-qty` or `[×x]\s*([\d,]+)`)
- **Forge Material Select (`/gacha_forge_center`, `api.page.type === 'gacha_forge'`)**:
  - Inputs: `input[type="checkbox"][data-gacha-forge-rarity]`, `[data-gacha-forge-material] input[type="checkbox"]`, `[data-gacha-forge-title] input[type="checkbox"]`, `.gacha-forge-select input[type="checkbox"]`, `[data-gacha-forge-item] input[type="checkbox"]` (excluding `[data-lsb-forge-controls]`)
  - Locked detection (improved in current `plugins/title-forge-select.user.js`): `input.matches(':disabled') || !!input.closest('[aria-disabled="true" i]')`; NEVER overwrite native `disabled`; use `data-lsb-forge-excluded` + capture-phase click guard + `aria-describedby="lsb-title-forge-exclusion-hint"`!
  - Coexistence rule: if active `plugins/title-forge-select.user.js` already mounted `[data-lsb-forge-controls]`, do NOT duplicate controls!

---

## 3. Complete Feature Checklist (Legacy Parity + Enhancements)

### A. Market Quotes, Candles, Volume & Float (`title-quotes` v1.0.20)
- **Canonical Key**: `${name}@${rarity}`
- **Collection & Multi-Tab Coordination**:
  - Paginated fetch `/gacha_market?p=1..N` (`MAX_PAGES=40`) + current DOM merge if on `/gacha_market`, deduped by `listing_id`
  - Coverage tracking: `{ complete, expectedPages, fetchedPages, failedPages, challengePages }`
  - Inflight single-flight deduplication (`cycle(force)`)
  - Leader election via `api.election` (`jitter: 800`); default poll `intervalSec: 30`, `keepDays: 90`; legacy `intervalMin` migration (1/30 -> 30s, custom converted to sec)
  - Active watch-boost heartbeat: `WATCH_MS = 10_000`, `WATCH_TTL_MS = 15_000`, `WATCH_BEAT_MS = 5_000`, cross-tab `api.tabs.post('watch', { t, id: tabId })`, pauses when `document.hidden`, clears only own `tabId` on close
  - 12-hour snapshot merge (`MERGE_MS = 12 * 3600e3`): identical `snapSig` with no traded flow advances `last.t` instead of duplicating
- **Market Analytics**:
  - Per-title fold: `{ rarity, lo, hi, mid (rounded median), n (total qty), sold, fills }`
  - Estimated volume flow (`bookFromListings` / `diffBook` / `estimateFlow` / `sumFlow` / `flowTraded`): compares listing qty drops & disappeared listing IDs against previous book (`BOOK_STALE_MS = 3h`), explicitly labeled as estimated incl. delistings/cancellations
  - 4 Market Anchors (`pickAnchors`): `hi` (highest listing), `lo` (lowest listing), `midLo`, `midHi` (excluding hi/lo titles, sorted by `mid` then `zh-CN` name; no forced padding if <4 titles)
  - Candles (`foldCandles`): `rangeDays` = `0` (本日), `7`, `30`, `90`; `periodMs`: today uses `barMin` in `{1, 5, 15, 30, 60}` (default `30`), `<=7d` -> 4h, `<=30d` -> 1d, `>30d` -> 3d; open chains from previous bar's close (`o = prevC ?? mids[0]`), empty buckets skipped (no phantom bars), `rangeDays=0` never falls back to yesterday
  - Market Board (`board` view):
    - Equal-weight overall index + per-rarity index (`snapshotIndex`, `indexPoints`, `foldIndexCandles`; empty rarity labeled `未知`)
    - Overlays (`overlays`): `SMA5`, `SMA20`, Bollinger Bands (`n=20, k=2`, population stdev `stdevPop`)
    - Movers (`movers`, `boardPair`): `short` (latest vs prev snapshot) and `range` (window end vs window start, `emptyWindow` when today has no points); Top 10 gainers (`up`), Top 10 losers (`down`), `listed` (new), `delisted`; click title jumps to `quotes` view and opens that title row
  - Chart modes: `candle` (K线) vs `line` (折线: 4 anchors overview + per-title `hi`/`lo` lines); persisted `chartKind`, `barMin`, `chartH` (240..720, default 380)
  - Hover tooltip (`fmtBarTip`): time range, O/H/L/C, delta, optional SMA5/SMA20/BB Upper/BB Lower
- **Floating Quotes Widget & Market Embed**:
  - Draggable & resizable floating window (`floatRect`, `floatCollapsed`, `floatOpen`), viewport clamped, collapse leaves header-only (`minHeight: 0`), wheel scroll containment, `Esc` closes only when `.lsb-panel` is absent
  - `/gacha_market` collapsible embed (`.lsb-title-quotes-embed`, `details.lsb-title-quotes-fold`)

### B. UR Forge Planner & Forge Material Select (`title-forge-planner` v0.1.3 + `title-forge-select` v1.0.0)
- **4 Data Sources** (`SOURCE_TIMEOUT_MS = 10_000`, `Promise.allSettled`, per-source status `idle|loading|ok|partial|stale|unavailable`): `recipes`, `gacha`, `inventory`, `market`
- **Dual Modes**: `noInventory` (不计库存) and `inventory` (计入当前库存, gated by `inventoryAvailable`)
- **3 Route Strategies per UR Recipe**:
  1. `marketLow`: order-book greedy consumption sorted by ascending listing price (`price * qty` tiers merged in UI), preserves exact `missing` material quantities on `market-insufficient`
  2. `marketMedian`: `mid * qty` valuation
  3. `gacha`: multi-pool exact DP expected draws & expected cost (`MAX_EXACT_GACHA_STATES = 250_000`) with single-pool Poisson-integral approximation (`APPROX_GACHA_STEPS = 2048`) when state space exceeds limit; rejects incomplete probabilities (`|sum - 1| > 1e-9`)
- **Sub-recipe DAG Expansion (`expandRequirements`)**: recursive sub-recipe expansion with cycle detection (`recipe-cycle`), takes best between direct and expanded for each route strategy
- **Points Feasibility (`applyPoints`, `summarizeMode`)**: `ok` / `insufficient` / `unavailable`, `remaining`, `shortfall`, summary `feasible` (`bestFeasible`) vs `insufficient` (`nearest`) vs `unknown`
- **Forge Material Selector** (cooperate with `plugins/title-forge-select.user.js`):
  - Select All, Exclude SSR (`excludeSsr: false`), Exclude R-tier 反贼 (`excludeRogueR: true`), persisted `forge-preferences` (`version: 1`, `selection`, `excludedTitles`)
  - Respect native disabled / `aria-disabled` locks

### C. Points Ledger & Trend (`points-ledger` v1.0.3 + `points-title-workbench` v0.1.0)
- Current `points-ledger` (`plugins/points-ledger.user.js`):
  - Auto-snapshots `api.me.points` every `intervalHours` (default 6h), keeps `keepDays` (default 365), 12h same-value merge
  - Registers `api.ui.tab` (`points-ledger`, order 65) + RPCs `points-ledger:series` (`{ days = 90 }`) and `points-ledger:debug`
  - Storage key: `lsb_base:points-ledger:series` (`[{ t, p }]`)
- Coexistence: if `points-ledger` is active, adopt its `points-ledger:series` RPC / storage rather than double-polling; if absent/disabled, run own lightweight snapshotter.
- Enhanced Analytics in Extra: rolling averages, net deltas, cumulative inflow/outflow, drawdown, burn/earn rate, title-portfolio valuation (`inventory × quotes`), days-to-UR-target ETA, instant timeframe switching (`7d`/`30d`/`90d`/`365d`/`All`).

### D. Unified Workbench UI (`points-title-workbench` v0.1.0)
- Draggable/resizable floating window (`DEFAULT_RECT = { left: 42, top: 56, width: 820, height: 650 }`, clamped to viewport, collapsible) + Hydrogen `api.ui.tab` integration
- Views/Tabs: `overview` (总览), `points` (积分), `market` (行情 + K线/大盘), `forge` (UR 规划)
- 5 Source Status Badges: `points`, `recipes`, `gacha`, `inventory`, `market`
- Single-flight refresh with `AbortController` (closing window aborts & discards stale responses), cached snapshot restore on open, read-only (zero site write requests)

### E. Legacy RPCs & Storage Keys
- **Legacy RPCs** (preserve compatibility or expose aliases where non-colliding):
  - `points-ledger:series` (owned by `plugins/points-ledger.user.js` when active — DO NOT overwrite if already registered!)
  - `title-quotes:market-data`, `title-quotes:refresh`, `title-quotes:debug`
  - `title-forge-planner:refresh`, `title-forge-planner:calculate`, `title-forge-planner:debug`
  - `points-title-workbench:open`, `points-title-workbench:debug`
- **Legacy Storage Keys** (`localStorage` prefix `lsb_base:<pluginId>:<key>`):
  - `lsb_base:points-ledger:series`
  - `lsb_base:title-quotes:series`, `:book`, `:market`, `:chartKind`, `:barMin`, `:chartH`, `:watchBeat`, `:floatRect`, `:floatOpen`, `:floatCollapsed`, `:__config`
  - `lsb_base:title-forge-planner:snapshot`, `:forge-preferences`
  - `lsb_base:title-forge-select:forge-preferences`
  - `lsb_base:points-title-workbench:snapshot`, `:rect`, `:collapsed`

---

## 4. Repo Guardrails & Build/Test Constraints (MUST NOT BREAK)

1. **`dist/` vs `dist-dev/`**:
   - `scripts/check-dist.mjs` checks specific files (`dist/linuxsb-base.user.js`, `dist/linuxsb-suite.user.js`, `dist/linuxsb-lts.user.js`) — it does **NOT** enumerate `dist/`. Outputting `dist/linuxsb-extra.user.js` is **100% SAFE**.
   - `scripts/check-dev-dist.mjs` **STRICTLY asserts** `readdirSync('dist-dev').sort() === ['linuxsb-base.user.js', 'linuxsb-suite.user.js']`! **NEVER write anything to `dist-dev/`.**
2. **`plugins/`, `suite/order.js`, `build-suite.mjs`, `plugins/skin/plugin-catalog.js`**:
   - **DO NOT touch** `plugins/`, `suite/order.js`, `build.mjs`, `build-suite.mjs`, `build-lts.mjs`, or `plugins/skin/*`.
   - `build-suite.mjs`, `check-dist.mjs`, `check-dev-dist.mjs`, and `test/suite.test.js` assert:
     - Every `plugins/*.user.js` must be in `ORDER` or `SUITE_EXCLUDE`.
     - `ORDER.length === 20`, `ORDER_RELEASE.length === 19`, `AI_MODULES === ['ai-summary']`.
     - `dist/linuxsb-suite.user.js`, `dist-dev/linuxsb-suite.user.js`, `dist/linuxsb-lts.user.js` must NOT contain `id: 'title-quotes'`, `id: 'title-forge-planner'`, or `id: 'points-title-workbench'`.
     - `syncSkinSource({ check: true })` enforces `plugins/skin.user.js` matches `plugins/skin/*`.
3. **`package.json`**:
   - `check-dist.mjs` & `test/suite.test.js` assert `version === '2.4.16'` (matching `src/core/core-version.js` & `package-lock.json`), `scripts['build:dev']` contains `--profile=dev`, and `scripts['verify:dev-dist']` exists.
   - Safe to add `"build:extra"`, `"test:extra"`, `"bench:extra"`, `"smoke:extra"` without modifying `version` or existing scripts.
4. **Tests (`scripts/run-tests.mjs` & `scripts/check-test-skips.mjs`)**:
   - `npm run test:all` and `npm run test:core` auto-discover ALL top-level `test/*.test.js` (non-recursive; `core` excludes `ai-*.test.js`).
   - `test/extra-*.test.js` WILL be auto-discovered by `test:all` and `test:core` and MUST pass with `--test-force-exit --test-concurrency=2` and **ZERO `test.skip(`** calls!
   - Files under `extra/legacy-reference/tests/` are NOT discovered by `run-tests.mjs` or `check-test-skips.mjs`.
5. **Source Hygiene**:
   - All JS/MJS files must use **LF** line endings (no `\r\n`), **UTF-8 without BOM**, single `// ==UserScript==` header in `dist/linuxsb-extra.user.js`, valid JS (`new Function(code)`).
6. **Tool Paths on This Machine**:
   - Default PowerShell PATH may lack `node`/`git`; binaries are installed at `D:\bin\node\node.exe`, `D:\bin\node\npm.cmd`, and `D:\bin\git\cmd\git.exe`.

---

## 5. Concrete Legacy Performance Bottlenecks (100x Optimization Targets)

1. **`foldCandles()` O(B × N) nested scan + full sort per title (`title-quotes.user.js:268-300`)**: Clones & sorts entire `series`, allocates `{t, q}` objects, then runs `.filter()` over all points inside every time bucket `b`. Called for EVERY title on EVERY render (`O(T × B × N)`) even for collapsed `<details>` rows!
2. **`sumFlow()` O(T × N) full-series scan per title (`title-quotes.user.js:184-198, 1128`)**: Re-scans entire snapshot history for every title row and every mover row on every render.
3. **`indexPoints()` + `snapshotIndex()` redundant allocations (`title-quotes.user.js:308-341`)**: Recomputes per-rarity means across all snapshots on every render and wraps each point into synthetic `{ t, titles: { __idx: { mid } } }` snapshots to feed `foldCandles`.
4. **`sma()` / `bollinger()` O(B × W) array slicing (`title-quotes.user.js:343-381`)**: Slices subarrays + re-filters + computes `mean()` twice per bar instead of O(B) sliding-window sum / sum-of-squares over `Float64Array`.
5. **Synchronous full-history `JSON.parse`/`JSON.stringify` + `snapSig()` key-sorting on every 10s/30s poll (`title-quotes.user.js:229-242, 599-669`)**: 3 `localStorage` rewrites per poll + megabyte signature string builds.
6. **DOM/SVG bloat & layout thrash (`title-quotes.user.js:774-1286, 1525-1541`; `points-title-workbench.user.js:490-556`)**:
   - Full `innerHTML` teardown/rebuild on every interaction + per-button listener rebinding + double-render in `bindChartSize()`.
   - Hundreds of SVG `<g>/<rect>/<line>/<circle>` nodes rendered eagerly for all titles vs DPR `<canvas>` + virtualized/keyed list.
   - Synchronous `left`/`top`/`width`/`height` mutations on every `pointermove` (no `translate3d` / rAF throttling) + `localStorage.setItem` on every `window.resize`.
   - `isChallengePage(doc)` does `document.body.cloneNode(true)` on every fetched market page!
   - Sequential page fetching (`/gacha_market?p=2..N`) with repeated `querySelector` calls per card.
7. **`expectedGachaCost()` string-keyed Memo DP (`title-forge-planner.user.js:550-652`)**:
   - Builds `remaining.join(',')` string keys, `new Map()` transitions, `remaining.slice()`, and object allocations per state × per pool across up to 250k states!
   - Approximate Poisson integrator (`approximateSinglePoolDraws`, lines 485–548): up to 8192 Simpson steps × items × inner series loop with redundant `logFactorial` / `Math.exp` / `Math.log` calls.
8. **Redundant planner recomputation & linear recipe lookup (`title-forge-planner.user.js:374-465, 694-739`)**:
   - `recipeFor()` is O(R) linear `.find()` inside recursive `expandNode()` which clones `new Set(trail)` per edge.
   - `calculatePlans()` re-indexes & re-sorts ALL market listings and re-solves gacha DP **4× per UR recipe** (direct/expanded × noInventory/inventory) with zero caching or CSR/TypedArray representation.
9. **Excessive `JSON.parse(JSON.stringify(...))` deep cloning & 4× duplicate snapshot persistence** across `points-ledger`, `title-quotes`, `title-forge-planner`, and `points-title-workbench`, plus duplicate market refresh race between workbench and planner.
10. **Forge selector repeated DOM/regex rescans (`title-forge-planner.user.js:782-888, 1245-1286`)**: 5× `querySelectorAll` + repeated `forgeMaterialMeta` (4 regexes + DOM queries) called 3–4 times per sync on every `dom:changed`.
