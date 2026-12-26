/**
 * Unified stylesheet and design tokens for linuxsb-extra UI.
 *
 * Aligns with Hydrogen `src/ui.js` and `plugins/skin/styles.js` (legacy rail + iOS 27 canvas),
 * adapts cleanly to light/dark themes, reduced-motion, reduced-transparency, and narrow viewports.
 */

export const EXTRA_STYLE_ID = 'lsb-style-points-title-workbench-extra'

const FONT_SANS =
  "system-ui,-apple-system,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans SC',sans-serif"
const FONT_MONO =
  "ui-monospace,SFMono-Regular,'Cascadia Code',Consolas,'JetBrains Mono','Noto Sans Mono CJK SC',monospace"

export const EXTRA_UI_CSS = `
/* ── Extra Workbench & Quotes Design Tokens ──────────────────────────────── */
.lsb-extra-root,.lsb-points-title-workbench,.lsb-title-quotes-float,.lsb-title-quotes-embed{
  --lsb-ease-out:cubic-bezier(.22,1,.36,1);
  --lsb-ease-spring:cubic-bezier(.16,1,.3,1);
  --lsb-extra-radius:var(--lsb-canvas-radius,var(--lsb-radius,14px));
  --lsb-extra-radius-sm:var(--lsb-radius-sm,8px);
  --lsb-extra-surface:var(--lsb-glass-fill,color-mix(in srgb,var(--panel,#fff) 92%,transparent));
  --lsb-extra-card:color-mix(in srgb,var(--panel,#fff) 80%,var(--bg,#f4f5f7));
  --lsb-extra-card-hover:color-mix(in srgb,var(--brand-soft,#e8f4f2) 38%,var(--panel,#fff));
  --lsb-extra-border:var(--lsb-glass-border,color-mix(in srgb,var(--line,#ddd) 85%,transparent));
  --lsb-extra-border-soft:color-mix(in srgb,var(--line-soft,#eee) 85%,transparent);
  --lsb-extra-highlight:var(--lsb-glass-highlight,inset 0 1px 0 rgb(255 255 255 / 38%));
  --lsb-extra-shadow:var(--lsb-glass-shadow,0 18px 48px var(--shadow-medium,rgba(0,0,0,.22)));
  --lsb-extra-blur:var(--lsb-glass-blur,16px);
  --lsb-extra-sat:var(--lsb-glass-saturation,140%);
  --lsb-extra-up:#d94c4c;
  --lsb-extra-up-soft:rgba(217,76,76,.13);
  --lsb-extra-down:#2a9a7c;
  --lsb-extra-down-soft:rgba(42,154,124,.14);
  --lsb-extra-flat:#8b8d9a;
  --lsb-extra-sma5:#6b8afd;
  --lsb-extra-sma20:#c9892e;
  --lsb-extra-bb:#8b8d9a;
  box-sizing:border-box;
  font-family:var(--lsb-shell-font-family,${FONT_SANS});
  color:var(--lsb-shell-text,var(--text,#222));
  font-size:13px;
  line-height:1.45;
  -webkit-font-smoothing:antialiased;
}
.lsb-extra-root *,.lsb-points-title-workbench *,.lsb-title-quotes-float *,.lsb-title-quotes-embed *{
  box-sizing:border-box;
}
.lsb-extra-root [hidden],.lsb-points-title-workbench [hidden],.lsb-title-quotes-float [hidden],.lsb-title-quotes-embed [hidden]{
  display:none!important;
}
html[data-themes-color-mode="dark"] .lsb-extra-root,
html[data-themes-color-mode="dark"] .lsb-points-title-workbench,
html[data-themes-color-mode="dark"] .lsb-title-quotes-float,
html[data-themes-color-mode="dark"] .lsb-title-quotes-embed,
html[data-dark-mode-theme="dark"] .lsb-extra-root,
html[data-dark-mode-theme="dark"] .lsb-points-title-workbench,
html[data-dark-mode-theme="dark"] .lsb-title-quotes-float,
html[data-dark-mode-theme="dark"] .lsb-title-quotes-embed{
  --lsb-extra-surface:var(--lsb-glass-fill,color-mix(in srgb,var(--panel,#1c2026) 88%,transparent));
  --lsb-extra-card:color-mix(in srgb,var(--panel,#1c2026) 86%,var(--bg,#12151a));
  --lsb-extra-highlight:var(--lsb-glass-highlight,inset 0 1px 0 rgb(255 255 255 / 12%));
  --lsb-extra-up:#f06a6a;
  --lsb-extra-up-soft:rgba(240,106,106,.18);
  --lsb-extra-down:#3dc49f;
  --lsb-extra-down-soft:rgba(61,196,159,.18);
}

@keyframes lsb-extra-win-in{
  from{opacity:0;transform:translate3d(var(--lsb-tx,0px),calc(var(--lsb-ty,0px) + 10px),0) scale(.98)}
  to{opacity:1;transform:translate3d(var(--lsb-tx,0px),var(--lsb-ty,0px),0) scale(1)}
}
@keyframes lsb-extra-view-in{
  from{opacity:.72;transform:translateY(3px)}
  to{opacity:1;transform:none}
}

.lsb-extra-num{
  font-family:${FONT_MONO};
  font-variant-numeric:tabular-nums;
}

/* ── Rarity & Semantic Pills ─────────────────────────────────────────────── */
.lsb-extra-pill{
  display:inline-flex;align-items:center;gap:4px;
  padding:1px 7px;border-radius:999px;
  font-size:11px;font-weight:600;line-height:1.45;
  white-space:nowrap;flex:0 0 auto;
  background:color-mix(in srgb,var(--line-soft,#eee) 75%,transparent);
  color:var(--text-muted,#777);
}
.lsb-extra-pill[data-rarity="UR"]{background:linear-gradient(135deg,rgba(245,176,65,.24),rgba(235,107,86,.22));color:#c26d12;border:1px solid rgba(235,155,52,.35)}
.lsb-extra-pill[data-rarity="SSR"]{background:rgba(155,107,235,.16);color:#7c4dd8;border:1px solid rgba(155,107,235,.28)}
.lsb-extra-pill[data-rarity="SR"]{background:rgba(69,138,240,.15);color:#2d6fd4;border:1px solid rgba(69,138,240,.26)}
.lsb-extra-pill[data-rarity="R"]{background:rgba(42,154,124,.15);color:#218469;border:1px solid rgba(42,154,124,.26)}
.lsb-extra-pill[data-rarity="N"]{background:rgba(139,141,154,.14);color:var(--text-muted,#777);border:1px solid rgba(139,141,154,.24)}
html[data-themes-color-mode="dark"] .lsb-extra-pill[data-rarity="UR"],
html[data-dark-mode-theme="dark"] .lsb-extra-pill[data-rarity="UR"]{color:#f7c266}
html[data-themes-color-mode="dark"] .lsb-extra-pill[data-rarity="SSR"],
html[data-dark-mode-theme="dark"] .lsb-extra-pill[data-rarity="SSR"]{color:#c2a0ff}
html[data-themes-color-mode="dark"] .lsb-extra-pill[data-rarity="SR"],
html[data-dark-mode-theme="dark"] .lsb-extra-pill[data-rarity="SR"]{color:#7eb4ff}
html[data-themes-color-mode="dark"] .lsb-extra-pill[data-rarity="R"],
html[data-dark-mode-theme="dark"] .lsb-extra-pill[data-rarity="R"]{color:#59d9b4}

.lsb-extra-badge{
  display:inline-flex;align-items:center;gap:3px;
  padding:2px 7px;border-radius:6px;
  font-size:11px;font-weight:600;line-height:1.35;white-space:nowrap;
}
.lsb-extra-badge.is-best,.lsb-extra-badge.is-ok{background:var(--lsb-extra-down-soft);color:var(--lsb-extra-down)}
.lsb-extra-badge.is-warn,.lsb-extra-badge.is-insufficient{background:rgba(209,137,46,.16);color:#b8741c}
.lsb-extra-badge.is-err,.lsb-extra-badge.is-unavailable{background:var(--lsb-extra-up-soft);color:var(--lsb-extra-up)}
.lsb-extra-badge.is-buy{background:rgba(107,138,253,.15);color:#4f6ee8}
.lsb-extra-badge.is-craft{background:rgba(155,107,235,.15);color:#7c4dd8}
.lsb-extra-badge.is-gacha{background:rgba(209,137,46,.15);color:#b8741c}
.lsb-extra-badge.is-inv{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0)}

.lsb-extra-delta.is-up{color:var(--lsb-extra-up)}
.lsb-extra-delta.is-down{color:var(--lsb-extra-down)}
.lsb-extra-delta.is-flat{color:var(--lsb-extra-flat)}

/* ── Shared Interactive Controls ─────────────────────────────────────────── */
.lsb-extra-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:5px;
  min-height:28px;padding:4px 10px;
  border:1px solid var(--lsb-extra-border);border-radius:var(--lsb-extra-radius-sm);
  background:color-mix(in srgb,var(--panel,#fff) 65%,var(--bg,#f4f5f7));
  color:inherit;font:inherit;font-size:12px;font-weight:500;
  cursor:pointer;white-space:nowrap;user-select:none;
  transition:background-color 150ms var(--lsb-ease-out),border-color 150ms var(--lsb-ease-out),color 150ms var(--lsb-ease-out),transform 130ms var(--lsb-ease-out);
}
.lsb-extra-btn:hover{border-color:var(--brand,#5eaaa0);color:var(--brand,#5eaaa0);background:color-mix(in srgb,var(--brand-soft,#e8f4f2) 55%,var(--panel,#fff))}
.lsb-extra-btn:active{transform:scale(.96)}
.lsb-extra-btn:focus-visible{outline:2px solid var(--brand,#5eaaa0);outline-offset:1px}
.lsb-extra-btn.is-primary{
  background:var(--brand,#5eaaa0);border-color:var(--brand,#5eaaa0);color:#fff;font-weight:600;
}
.lsb-extra-btn.is-primary:hover{filter:brightness(1.05);color:#fff}
.lsb-extra-btn.is-ghost{background:transparent;border-color:transparent}
.lsb-extra-btn.is-ghost:hover{background:color-mix(in srgb,var(--brand-soft,#e8f4f2) 60%,transparent)}
.lsb-extra-btn.is-sm{min-height:24px;padding:2px 8px;font-size:11px}

.lsb-extra-seg{
  display:inline-flex;align-items:center;gap:2px;padding:2px;
  border-radius:9px;border:1px solid var(--lsb-extra-border-soft);
  background:color-mix(in srgb,var(--bg,#f4f5f7) 75%,transparent);
}
.lsb-extra-seg button{
  border:0;border-radius:7px;padding:4px 9px;min-height:24px;
  background:transparent;color:var(--text-muted,#777);
  font:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;
  transition:background-color 150ms var(--lsb-ease-out),color 150ms var(--lsb-ease-out),transform 130ms var(--lsb-ease-out);
}
.lsb-extra-seg button:hover{color:var(--text,#222)}
.lsb-extra-seg button:active{transform:scale(.96)}
.lsb-extra-seg button.is-primary,.lsb-extra-seg button.is-active{
  background:var(--panel,#fff);color:var(--brand,#5eaaa0);font-weight:600;
  box-shadow:0 1px 3px rgba(0,0,0,.08);
}

.lsb-extra-input,.lsb-extra-select{
  min-height:28px;padding:4px 9px;
  border:1px solid var(--lsb-extra-border);border-radius:var(--lsb-extra-radius-sm);
  background:color-mix(in srgb,var(--panel,#fff) 82%,var(--bg,#f4f5f7));
  color:inherit;font:inherit;font-size:12px;
  transition:border-color 150ms var(--lsb-ease-out),box-shadow 150ms var(--lsb-ease-out);
}
.lsb-extra-input:focus,.lsb-extra-select:focus{
  outline:0;border-color:var(--brand,#5eaaa0);
  box-shadow:0 0 0 3px var(--focus-ring,rgba(94,170,160,.22));
}

/* ── Unified Workbench Window ────────────────────────────────────────────── */
.lsb-points-title-workbench{
  position:fixed;left:0;top:0;z-index:99990;
  display:flex;flex-direction:column;
  min-width:220px;min-height:180px;max-width:calc(100vw - 12px);max-height:calc(100vh - 12px);
  overflow:hidden;overscroll-behavior:contain;
  border:1px solid var(--lsb-extra-border);border-radius:var(--lsb-extra-radius);
  background:var(--lsb-extra-surface);
  backdrop-filter:blur(var(--lsb-extra-blur)) saturate(var(--lsb-extra-sat));
  -webkit-backdrop-filter:blur(var(--lsb-extra-blur)) saturate(var(--lsb-extra-sat));
  box-shadow:var(--lsb-extra-highlight),var(--lsb-extra-shadow);
  transform:translate3d(var(--lsb-tx,42px),var(--lsb-ty,56px),0);
  animation:lsb-extra-win-in 240ms var(--lsb-ease-spring) both;
}
.lsb-points-title-workbench[data-dragging="true"]{
  will-change:transform;transition:none!important;user-select:none;
}
.lsb-points-title-workbench.is-embedded{
  position:relative;left:auto;top:auto;z-index:auto;
  width:100%!important;height:auto!important;min-width:0;min-height:0;
  max-width:none;max-height:none;transform:none!important;animation:none;
  box-shadow:none;border-radius:var(--lsb-extra-radius-sm);
  backdrop-filter:none;-webkit-backdrop-filter:none;background:transparent;border:0;
}
.lsb-points-title-workbench-head{
  display:flex;align-items:center;gap:8px;flex:0 0 auto;
  padding:10px 14px;
  border-bottom:1px solid var(--lsb-extra-border-soft);
  background:color-mix(in srgb,var(--panel,#fff) 55%,transparent);
  cursor:grab;user-select:none;
}
.lsb-points-title-workbench[data-dragging="true"] .lsb-points-title-workbench-head{cursor:grabbing}
.lsb-points-title-workbench.is-embedded .lsb-points-title-workbench-head{cursor:default;padding:4px 0 10px;background:transparent}
.lsb-points-title-workbench-head strong{
  font-size:14px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;
}
.lsb-points-title-workbench-head .lsb-extra-head-status{
  font-size:11px;color:var(--text-muted,#777);margin-right:auto;
  min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.lsb-points-title-workbench-head-actions{
  display:flex;align-items:center;gap:6px;flex:0 0 auto;
}
.lsb-points-title-workbench-tabs{
  display:flex;align-items:center;gap:4px;flex:0 0 auto;
  padding:6px 12px;overflow-x:auto;scrollbar-width:none;
  border-bottom:1px solid var(--lsb-extra-border-soft);
  background:color-mix(in srgb,var(--bg,#f4f5f7) 40%,transparent);
}
.lsb-points-title-workbench-tabs::-webkit-scrollbar{display:none}
.lsb-points-title-workbench-tabs button{
  flex:0 0 auto;padding:6px 12px;border:0;border-radius:8px;
  background:transparent;color:var(--text-muted,#777);
  font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;
  transition:background-color 150ms var(--lsb-ease-out),color 150ms var(--lsb-ease-out),transform 130ms var(--lsb-ease-out);
}
.lsb-points-title-workbench-tabs button:hover{
  color:var(--text,#222);background:color-mix(in srgb,var(--panel,#fff) 65%,transparent);
}
.lsb-points-title-workbench-tabs button:active{transform:scale(.97)}
.lsb-points-title-workbench-tabs button.is-active{
  background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-weight:700;
}
.lsb-points-title-workbench-body{
  min-height:0;flex:1 1 auto;overflow:auto;overscroll-behavior:contain;
  padding:12px 14px 16px;
}
.lsb-points-title-workbench.is-embedded .lsb-points-title-workbench-body{
  padding:10px 0 4px;overflow:visible;
}
.lsb-points-title-workbench-sources{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(124px,1fr));gap:6px;margin-bottom:12px;
}
.lsb-points-title-workbench-sources>div{
  display:flex;flex-direction:column;gap:2px;padding:7px 9px;
  border:1px solid var(--lsb-extra-border-soft);border-radius:9px;
  background:var(--lsb-extra-card);min-width:0;
  transition:border-color 160ms var(--lsb-ease-out);
}
.lsb-points-title-workbench-sources>div b{
  font-size:11.5px;font-weight:600;display:flex;align-items:center;gap:5px;
}
.lsb-points-title-workbench-sources>div b::before{
  content:'';width:6px;height:6px;border-radius:50%;flex:0 0 auto;
  background:var(--lsb-extra-flat);
}
.lsb-points-title-workbench-sources>div[data-status="ok"] b::before{background:var(--lsb-extra-down)}
.lsb-points-title-workbench-sources>div[data-status="partial"] b::before,
.lsb-points-title-workbench-sources>div[data-status="stale"] b::before{background:var(--lsb-extra-sma20)}
.lsb-points-title-workbench-sources>div[data-status="unavailable"] b::before{background:var(--lsb-extra-up)}
.lsb-points-title-workbench-sources>div.is-loading b::before{background:var(--brand,#5eaaa0)}
.lsb-points-title-workbench-sources span{
  font-size:11px;color:var(--text-muted,#777);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.lsb-points-title-workbench-sources .is-loading span{color:var(--brand,#5eaaa0)}

.lsb-points-title-workbench-resize{
  position:absolute;right:2px;bottom:2px;width:16px;height:16px;
  cursor:nwse-resize;touch-action:none;opacity:.55;
}
.lsb-points-title-workbench-resize::after{
  content:'';position:absolute;right:3px;bottom:3px;width:7px;height:7px;
  border-right:2px solid var(--text-muted,#888);border-bottom:2px solid var(--text-muted,#888);
  border-radius:1px;
}
.lsb-points-title-workbench.is-collapsed{height:auto!important;min-height:0!important}
.lsb-points-title-workbench.is-collapsed .lsb-points-title-workbench-tabs,
.lsb-points-title-workbench.is-collapsed .lsb-points-title-workbench-body,
.lsb-points-title-workbench.is-collapsed .lsb-points-title-workbench-resize{display:none!important}

/* ── KPI Summary Grid & View Panels ──────────────────────────────────────── */
.lsb-extra-view{animation:lsb-extra-view-in 160ms var(--lsb-ease-spring) both;min-width:0}
.lsb-points-title-summary,.lsb-extra-kpi-grid{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:12px;
}
.lsb-points-title-summary>div,.lsb-extra-kpi-card{
  padding:10px 12px;border:1px solid var(--lsb-extra-border-soft);border-radius:10px;
  background:var(--lsb-extra-card);min-width:0;
}
.lsb-points-title-summary small,.lsb-extra-kpi-card small{
  display:block;font-size:11px;color:var(--text-muted,#777);margin-bottom:3px;
}
.lsb-points-title-summary strong,.lsb-extra-kpi-card strong{
  display:block;font-size:16px;font-weight:700;letter-spacing:-.01em;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.lsb-extra-kpi-sub{
  display:block;font-size:11px;color:var(--text-muted,#777);margin-top:2px;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}

.lsb-extra-section{
  margin:10px 0;padding:12px;border:1px solid var(--lsb-extra-border-soft);
  border-radius:11px;background:var(--lsb-extra-card);min-width:0;
}
.lsb-extra-section-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
  margin-bottom:10px;
}
.lsb-extra-section-head h3{margin:0;font-size:14px;font-weight:700}

/* ── Canvas Chart Host & Interactive Tooltip ─────────────────────────────── */
.lsb-title-quotes-host,.lsb-extra-chart-host{
  position:relative;min-width:0;width:100%;height:320px;min-height:240px;max-height:720px;
  resize:vertical;overflow:hidden;margin:6px 0;
  border:1px solid var(--lsb-extra-border-soft);border-radius:10px;
  background:color-mix(in srgb,var(--panel,#fff) 65%,var(--bg,#f4f5f7));
}
.lsb-extra-chart-host.is-compact{height:240px;min-height:180px}
.lsb-extra-chart-canvas{
  display:block;width:100%;height:100%;cursor:crosshair;touch-action:pan-y;
}
.lsb-title-quotes-tip{
  position:absolute;left:0;top:0;z-index:6;display:none;pointer-events:none;
  font-family:${FONT_MONO};font-size:11.5px;line-height:1.45;
  padding:7px 10px;border-radius:8px;
  background:color-mix(in srgb,var(--panel,#fff) 94%,transparent);
  color:var(--text,#222);
  border:1px solid var(--lsb-extra-border);
  box-shadow:0 8px 24px var(--shadow-medium,rgba(0,0,0,.2));
  white-space:pre-line;max-width:min(20em,calc(100% - 12px));
  overflow-wrap:anywhere;word-break:break-word;
  will-change:transform;
}
.lsb-title-quotes-tip.is-on{display:block}
.lsb-extra-chart-zoom-bar{
  position:absolute;right:8px;top:8px;z-index:5;display:flex;gap:4px;
  opacity:0;pointer-events:none;transition:opacity 150ms var(--lsb-ease-out);
}
.lsb-title-quotes-host:hover .lsb-extra-chart-zoom-bar,
.lsb-extra-chart-host:hover .lsb-extra-chart-zoom-bar,
.lsb-extra-chart-zoom-bar.is-zoomed{opacity:1;pointer-events:auto}
.lsb-extra-chart-legend{
  display:flex;align-items:center;gap:12px;flex-wrap:wrap;
  font-size:11.5px;color:var(--text-muted,#777);margin:4px 0 8px;
}
.lsb-extra-chart-legend-item{display:inline-flex;align-items:center;gap:5px}
.lsb-extra-chart-dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:0 0 auto}

/* ── Market Board, Anchors, Movers & Virtualized Quotes Table ────────────── */
.lsb-extra-toolbar{
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;
}
.lsb-extra-toolbar-spacer{margin-left:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.lsb-title-quotes-anchors{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:8px 0;
}
.lsb-title-quotes-float .lsb-title-quotes-anchors{
  grid-template-columns:repeat(2,minmax(0,1fr));
}
.lsb-title-quotes-card{
  border:1px solid var(--lsb-extra-border-soft);border-radius:10px;
  padding:8px 10px;background:var(--lsb-extra-card);min-width:0;
  transition:border-color 150ms var(--lsb-ease-out),transform 150ms var(--lsb-ease-out);
}
.lsb-title-quotes-card:hover{border-color:var(--brand,#5eaaa0)}
.lsb-title-quotes-card strong{
  display:block;font-size:14px;font-weight:700;margin:2px 0;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.lsb-title-quotes-pip{
  display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;vertical-align:.08em;
}
.lsb-title-quotes-chips{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}
.lsb-title-quotes-chip{
  padding:3px 10px;border:1px solid var(--lsb-extra-border);border-radius:999px;
  background:transparent;color:inherit;cursor:pointer;font-size:11.5px;font-weight:500;
  transition:background-color 150ms var(--lsb-ease-out),border-color 150ms var(--lsb-ease-out),color 150ms var(--lsb-ease-out);
}
.lsb-title-quotes-chip:hover{border-color:var(--brand,#5eaaa0);color:var(--brand,#5eaaa0)}
.lsb-title-quotes-chip.is-primary{background:var(--brand,#5eaaa0);border-color:var(--brand,#5eaaa0);color:#fff;font-weight:600}

.lsb-title-quotes-movers{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:8px 0;
}
.lsb-title-quotes-mover-col{
  padding:9px 10px;border:1px solid var(--lsb-extra-border-soft);border-radius:10px;
  background:var(--lsb-extra-card);min-width:0;
}
.lsb-title-quotes-mover{
  display:flex;gap:8px;justify-content:space-between;align-items:baseline;
  padding:4px 0;border-bottom:1px solid var(--lsb-extra-border-soft);font-size:12.5px;
}
.lsb-title-quotes-mover:last-child{border-bottom:0}
.lsb-title-quotes-name{
  border:0;background:none;padding:0;color:var(--brand,#5eaaa0);cursor:pointer;
  font:inherit;font-weight:600;text-align:left;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.lsb-title-quotes-name:hover{text-decoration:underline}

/* Virtualized Market Table */
.lsb-extra-vlist-head{
  display:grid;grid-template-columns:minmax(130px,2fr) 54px 72px 72px 72px 68px 82px;
  gap:6px;align-items:center;padding:6px 10px;
  border-bottom:1px solid var(--lsb-extra-border);
  font-size:11px;font-weight:600;color:var(--text-muted,#777);
  user-select:none;
}
.lsb-extra-vlist-head button{
  border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;
  text-align:left;padding:0;display:inline-flex;align-items:center;gap:3px;
}
.lsb-extra-vlist-head button[data-align="right"]{justify-content:flex-end;text-align:right}
.lsb-extra-vlist-head button.is-sorted{color:var(--brand,#5eaaa0)}
.lsb-extra-vlist-viewport{
  position:relative;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;
  max-height:360px;min-height:120px;
  border:1px solid var(--lsb-extra-border-soft);border-radius:10px;
  background:var(--lsb-extra-card);
}
.lsb-extra-vlist-spacer{position:relative;width:100%}
.lsb-extra-vlist-pool{position:absolute;left:0;right:0;top:0;will-change:transform}
.lsb-extra-vrow{
  display:grid;grid-template-columns:minmax(130px,2fr) 54px 72px 72px 72px 68px 82px;
  gap:6px;align-items:center;height:38px;padding:0 10px;
  border-bottom:1px solid var(--lsb-extra-border-soft);
  cursor:pointer;font-size:12.5px;
  transition:background-color 120ms var(--lsb-ease-out);
}
.lsb-extra-vrow:hover{background:var(--lsb-extra-card-hover)}
.lsb-extra-vrow.is-selected{
  background:color-mix(in srgb,var(--brand-soft,#e8f4f2) 70%,transparent);
  box-shadow:inset 3px 0 0 var(--brand,#5eaaa0);
}
.lsb-extra-vrow.is-off{opacity:.58}
.lsb-extra-vrow-name{
  font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.lsb-extra-vrow-num{text-align:right;font-family:${FONT_MONO};font-variant-numeric:tabular-nums;white-space:nowrap}
.lsb-extra-detail-drawer{
  margin-top:8px;padding:10px 12px;
  border:1px solid color-mix(in srgb,var(--brand,#5eaaa0) 40%,var(--lsb-extra-border));
  border-radius:10px;background:var(--lsb-extra-card);
}
.lsb-extra-detail-drawer-head{
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;
}

/* Legacy compatible market embed */
.lsb-title-quotes-embed{margin:0 0 16px}
.lsb-title-quotes-fold{
  border:1px solid var(--lsb-extra-border);border-radius:var(--lsb-extra-radius);
  padding:10px 14px;background:var(--lsb-extra-card);
}
.lsb-title-quotes-fold-sum{
  cursor:pointer;display:flex;gap:8px;flex-wrap:wrap;align-items:baseline;font-size:14px;
}
.lsb-title-quotes-fold-body{margin-top:10px}

/* ── Draggable Glassmorphic Floating Quotes Widget ───────────────────────── */
.lsb-title-quotes-float{
  position:fixed;left:0;top:0;z-index:99991;
  display:flex;flex-direction:column;
  min-width:340px;min-height:320px;max-width:94vw;max-height:90vh;
  background:var(--lsb-extra-surface);
  color:var(--lsb-shell-text,var(--text,#222));
  border:1px solid var(--lsb-extra-border);border-radius:var(--lsb-extra-radius);
  backdrop-filter:blur(var(--lsb-extra-blur)) saturate(var(--lsb-extra-sat));
  -webkit-backdrop-filter:blur(var(--lsb-extra-blur)) saturate(var(--lsb-extra-sat));
  box-shadow:var(--lsb-extra-highlight),var(--lsb-extra-shadow);
  overflow:hidden;overscroll-behavior:contain;
  transform:translate3d(var(--lsb-tx,16px),var(--lsb-ty,80px),0);
  animation:lsb-extra-win-in 220ms var(--lsb-ease-spring) both;
}
.lsb-title-quotes-float[data-dragging="true"]{
  will-change:transform;transition:none!important;user-select:none;
}
.lsb-title-quotes-float-head{
  display:flex;align-items:center;gap:8px;padding:8px 12px;
  border-bottom:1px solid var(--lsb-extra-border-soft);
  background:color-mix(in srgb,var(--panel,#fff) 55%,transparent);
  cursor:grab;flex:0 0 auto;user-select:none;
}
.lsb-title-quotes-float[data-dragging="true"] .lsb-title-quotes-float-head{cursor:grabbing}
.lsb-title-quotes-float-head strong{font-size:13.5px;font-weight:700;white-space:nowrap}
.lsb-title-quotes-float-ticker{
  display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;
  overflow:hidden;font-size:11.5px;color:var(--text-muted,#777);
  font-family:${FONT_MONO};font-variant-numeric:tabular-nums;
}
.lsb-title-quotes-float-ticker span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lsb-title-quotes-float-body{
  flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px 12px;
}
.lsb-title-quotes-float-resize{
  position:absolute;right:2px;bottom:2px;width:15px;height:15px;
  cursor:nwse-resize;touch-action:none;opacity:.55;
}
.lsb-title-quotes-float-resize::after{
  content:'';position:absolute;right:3px;bottom:3px;width:7px;height:7px;
  border-right:2px solid var(--text-muted,#888);border-bottom:2px solid var(--text-muted,#888);
}
.lsb-title-quotes-float.is-collapsed{height:auto!important;min-height:0!important}
.lsb-title-quotes-float.is-collapsed .lsb-title-quotes-float-head{border-bottom:0}
.lsb-title-quotes-float.is-collapsed .lsb-title-quotes-float-body,
.lsb-title-quotes-float.is-collapsed .lsb-title-quotes-float-resize{display:none!important}

/* ── UR Forge Planner View ───────────────────────────────────────────────── */
.lsb-extra-planner-target-card{
  margin:8px 0;padding:10px 12px;
  border:1px solid var(--lsb-extra-border-soft);border-radius:10px;
  background:color-mix(in srgb,var(--panel,#fff) 75%,transparent);
}
.lsb-extra-planner-target-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
  margin-bottom:8px;
}
.lsb-extra-planner-target-head h4{margin:0;font-size:14px;display:flex;align-items:center;gap:6px}
.lsb-extra-route-row{
  display:grid;grid-template-columns:150px minmax(0,1fr) auto;gap:6px 10px;align-items:start;
  padding:7px 8px;margin:4px 0;border-radius:8px;
  border:1px solid transparent;background:color-mix(in srgb,var(--bg,#f4f5f7) 55%,transparent);
}
.lsb-extra-route-row.is-optimal{
  border-color:color-mix(in srgb,var(--brand,#5eaaa0) 45%,transparent);
  background:color-mix(in srgb,var(--brand-soft,#e8f4f2) 45%,transparent);
}
.lsb-extra-route-row b{font-size:12.5px}
.lsb-extra-route-row em{
  grid-column:2 / -1;font-style:normal;font-size:11.5px;color:var(--brand,#5eaaa0);
}
.lsb-extra-route-row details{grid-column:1 / -1;margin-top:2px}
.lsb-extra-route-row details summary{cursor:pointer;font-size:12px;color:var(--brand,#5eaaa0);user-select:none}
.lsb-extra-route-row details ul{margin:6px 0 2px;padding-left:18px;font-size:12px}
.lsb-extra-route-row details li{margin:3px 0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.lsb-extra-mat-btn{
  border:0;background:transparent;padding:0 3px;border-radius:4px;
  color:var(--brand,#5eaaa0);font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;
}
.lsb-extra-mat-btn:hover{background:var(--brand-soft,#e8f4f2)}

/* ── Points Analytics View ───────────────────────────────────────────────── */
.lsb-extra-points-feed{
  display:flex;flex-direction:column;gap:4px;margin-top:8px;
}
.lsb-extra-points-feed-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:6px 9px;border-radius:8px;
  border:1px solid var(--lsb-extra-border-soft);
  background:color-mix(in srgb,var(--panel,#fff) 65%,transparent);
  font-size:12.5px;
}
.lsb-extra-flow-bar{
  display:flex;height:8px;border-radius:999px;overflow:hidden;
  background:var(--lsb-extra-border-soft);margin:8px 0 4px;
}
.lsb-extra-flow-in{background:var(--lsb-extra-down);transition:width 240ms var(--lsb-ease-spring)}
.lsb-extra-flow-out{background:var(--lsb-extra-up);transition:width 240ms var(--lsb-ease-spring)}

/* ── Responsive Breakpoints (Zero Overflow at 390px) ─────────────────────── */
@media(max-width:760px){
  .lsb-points-title-workbench:not(.is-embedded){width:calc(100vw - 16px)!important}
  .lsb-title-quotes-float{min-width:0!important;width:calc(100vw - 16px)!important}
  .lsb-points-title-summary,.lsb-extra-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .lsb-extra-vlist-head,.lsb-extra-vrow{
    grid-template-columns:minmax(100px,1.8fr) 44px 64px 64px 64px;
  }
  .lsb-extra-vlist-head [data-col-hide-sm],.lsb-extra-vrow [data-col-hide-sm]{display:none}
  .lsb-extra-route-row{grid-template-columns:1fr}
  .lsb-extra-route-row em{grid-column:1}
}
@media(max-width:480px){
  .lsb-points-title-workbench-sources{grid-template-columns:repeat(2,minmax(0,1fr))}
  .lsb-title-quotes-anchors{grid-template-columns:repeat(2,minmax(0,1fr))}
}

/* ── Reduced Transparency & Reduced Motion Compliance ────────────────────── */
@media(prefers-reduced-transparency:reduce){
  .lsb-points-title-workbench,.lsb-title-quotes-float{
    background:var(--lsb-shell-panel,var(--panel,#fff));
    backdrop-filter:none;-webkit-backdrop-filter:none;
    box-shadow:0 8px 24px rgba(0,0,0,.16);
  }
}
html.lsb-canvas-reduced-transparency .lsb-points-title-workbench,
html.lsb-canvas-reduced-transparency .lsb-title-quotes-float{
  background:var(--lsb-shell-panel,var(--panel,#fff));
  backdrop-filter:none;-webkit-backdrop-filter:none;
  box-shadow:0 8px 24px rgba(0,0,0,.16);
}
@media(prefers-reduced-motion:reduce){
  .lsb-points-title-workbench,.lsb-points-title-workbench *,
  .lsb-title-quotes-float,.lsb-title-quotes-float *,
  .lsb-title-quotes-embed,.lsb-title-quotes-embed *,
  .lsb-extra-root,.lsb-extra-root *{
    animation:none!important;transition:none!important;scroll-behavior:auto!important;
  }
}
html.lsb-canvas-reduced-motion .lsb-points-title-workbench,
html.lsb-canvas-reduced-motion .lsb-points-title-workbench *,
html.lsb-canvas-reduced-motion .lsb-title-quotes-float,
html.lsb-canvas-reduced-motion .lsb-title-quotes-float *,
html.lsb-canvas-reduced-motion .lsb-title-quotes-embed,
html.lsb-canvas-reduced-motion .lsb-title-quotes-embed *,
html.lsb-canvas-reduced-motion .lsb-extra-root,
html.lsb-canvas-reduced-motion .lsb-extra-root *{
  animation:none!important;transition:none!important;scroll-behavior:auto!important;
}
`

export function injectExtraStyles(
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
  api = null,
) {
  if (!doc) return null
  const existing = doc.getElementById(EXTRA_STYLE_ID)
  if (existing) return existing
  if (typeof api?.ui?.style === 'function') {
    api.ui.style(EXTRA_UI_CSS)
    const injected = doc.getElementById(EXTRA_STYLE_ID)
    if (injected) return injected
  }
  const style = doc.createElement('style')
  style.id = EXTRA_STYLE_ID
  style.textContent = EXTRA_UI_CSS
  ;(doc.head || doc.documentElement)?.appendChild(style)
  return style
}

export function removeExtraStyles(
  doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null,
) {
  const el = doc?.getElementById?.(EXTRA_STYLE_ID)
  if (el) el.remove()
}
