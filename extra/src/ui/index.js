/**
 * Unified UI barrel exports for linuxsb-extra.
 */

export {
  EXTRA_STYLE_ID,
  EXTRA_UI_CSS,
  injectExtraStyles,
  removeExtraStyles,
} from './styles.js'

export {
  CanvasChart,
  createCanvasChart,
  fmtAxisTime,
  fmtBarTip,
  fmtDateTime,
  fmtPct,
  fmtPrice,
  niceTicks,
  periodMsFor,
} from './chart-canvas.js'

export {
  createQuotesBoard,
  mountMarketEmbed,
} from './quotes-board.js'

export {
  createQuotesFloat,
} from './quotes-float.js'

export {
  createPlannerView,
  formatRouteText,
  renderRouteStepsHtml,
} from './planner-view.js'

export {
  createPointsView,
} from './points-view.js'

export {
  createWorkbench,
  formatSourceLabel,
  normalizeSourceError,
} from './workbench.js'
