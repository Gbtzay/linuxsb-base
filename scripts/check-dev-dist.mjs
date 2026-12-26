#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AI_MODULES, ORDER, ORDER_RELEASE } from '../suite/order.js'
import { SUITE_VERSION } from '../suite/version.js'
import { applyPluginBuildProfile, readPluginSource, stripHeader as stripHeaderCommon } from './build-common.mjs'
import { syncSkinSource } from './build-skin.mjs'
const root = dirname(dirname(fileURLToPath(import.meta.url)))
const dir = join(root, 'dist-dev')
const fail = []
const check = (condition, message) => { if (!condition) fail.push(message) }
syncSkinSource({ check: true })
const read = (file) => readFileSync(join(root, file), 'utf8')
const stripHeader = (source) => stripHeaderCommon(source).body
const versionOf = (source) => source.match(/@version\s+([\d.]+)/)?.[1] || null
const expectedFiles = ['linuxsb-base.user.js', 'linuxsb-suite.user.js'].sort()
const actualFiles = existsSync(dir) ? readdirSync(dir).sort() : []
check(JSON.stringify(actualFiles) === JSON.stringify(expectedFiles), `dist-dev/ 应只包含 ${expectedFiles.join(' 与 ')}`)
check(!existsSync(join(dir, 'linuxsb-lts.user.js')), 'dist-dev/ 不得包含开发版 LTS')
check(ORDER.length === 23, `开发 Oxygen 应有 23 个模块，当前 ${ORDER.length}`)
check(ORDER_RELEASE.length === 22, `正式 Oxygen 应有 22 个模块，当前 ${ORDER_RELEASE.length}`)
check(JSON.stringify(AI_MODULES) === JSON.stringify(['ai-summary']), '开发 Oxygen 的 AI_MODULES 应仅包含 ai-summary')
let base = ''
let suite = ''
try { base = read('dist-dev/linuxsb-base.user.js') } catch { fail.push('缺少 dist-dev/linuxsb-base.user.js') }
try { suite = read('dist-dev/linuxsb-suite.user.js') } catch { fail.push('缺少 dist-dev/linuxsb-suite.user.js') }
const core = (() => { try { return read('src/core/core-version.js') } catch { return read('src/core.js') } })()
const center = read('suite/suite-center.js')
const readme = read('README.md')
const conventions = read('docs/CONVENTIONS.md')
const coreVersion = core.match(/VERSION\s*=\s*'([^']+)'/)?.[1] || null
const suiteVersion = center.match(/version:\s*'([\d.]+)'/)?.[1] || null
const buildVersion = SUITE_VERSION
if (base && suite) {
  check(/@name\s+LINUX\.SB 氢（开发版）/.test(base), '开发 Hydrogen 缺少开发版脚本名标记')
  check(/@name\s+LINUX\.SB 氧（开发版）/.test(suite), '开发 Oxygen 缺少开发版脚本名标记')
  check(versionOf(base) === coreVersion, `开发 Hydrogen ${versionOf(base) || 'missing'} ≠ 基座版本 ${coreVersion || 'missing'}`)
  check(versionOf(suite) === suiteVersion, `开发 Oxygen ${versionOf(suite) || 'missing'} ≠ 套件中心版本 ${suiteVersion || 'missing'}`)
  check(buildVersion === suiteVersion, `build-suite.mjs ${buildVersion || 'missing'} ≠ 套件中心版本 ${suiteVersion || 'missing'}`)
  for (const api of [
    'createAnswerStream',
    'normalizeEndpoint',
    'classifyProbeResponse',
    'redactDiagnostic',
    'throwIfAborted',
    'sanitizeTraceEvent',
    'validateTraceEvent',
  ]) {
    check(base.includes(api), `开发 Hydrogen 缺少 AI Summary provider API ${api}`)
  }
  check(suite.includes("id: 'ai-summary'"), '开发 Oxygen 缺少 AI Summary 插件注册')
  check(suite.includes("panel: 'ai-summary-history'"), '开发 Oxygen 缺少 AI Summary 历史目录入口')
  for (const api of [
    'buildConversationContext',
    'prepareConversation',
    'summarizeConversation',
    'buildEvidenceSnapshot',
    'diffEvidenceSnapshots',
    'mergeCitationReview',
    'registerAction',
    'validatePlan',
    'normalizePlanVersion',
    'transitionTrace',
  ]) {
    check(!base.includes(api), `开发 Hydrogen 仍包含已退役的 AI API ${api}`)
  }
  for (const id of ['ai-copilot', 'ai-actions', 'ai-write-actions', 'ai-workbench', 'title-quotes', 'title-forge-planner', 'points-title-workbench']) {
    check(!suite.includes(`id: '${id}'`), `开发 Oxygen 仍包含已退役模块 ${id}`)
  }
  for (const marker of [
    'data-surface="ai-card"',
    'data-canvas-open="ai-card"',
    'data-tool-action="ai-card"',
    'data-canvas-query',
    'lsb:canvas-ai-open',
    'lsb:canvas-ai-close',
  ]) {
    check(!suite.includes(marker), `开发 Oxygen 仍包含 Workbench UI/bridge 标记 ${marker}`)
  }
  check(!suite.includes("id: 'hover-profile'"), '开发 Oxygen 不应包含已下架的用户画像悬浮卡')
  for (const id of AI_MODULES) check(suite.includes(`id: '${id}'`), `开发 Oxygen 缺少 AI 模块 ${id}`)
  for (const id of ORDER) {
    const source = readPluginSource(id); const body = applyPluginBuildProfile(id, stripHeader(source).trim(), 'dev')
    check(suite.includes(body), `${id} 当前源码正文未进入开发 Oxygen 产物`)
    check(suite.includes(`(${id})`), `${id} 缺少开发 Oxygen 模块段落`)
  }
  check(readme.includes('dist-dev/'), 'README.md 缺少开发产物目录说明')
  check(conventions.includes(`**${ORDER.length}** 个套件模块`), 'docs/CONVENTIONS.md 缺少开发模块数说明')
}
if (fail.length) {
  console.error('✘ 开发版 dist 检查失败：\n' + fail.map((item) => `  - ${item}`).join('\n'))
  process.exit(1)
}
console.log(`✔ 开发版 dist 通过：Hydrogen ${versionOf(base)} · Oxygen ${versionOf(suite)} · ${ORDER.length} 模块 · AI Summary only · 无 LTS`)
