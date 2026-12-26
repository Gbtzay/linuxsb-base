#!/usr/bin/env node
/**
 * Bundle the all-in-one accelerated LINUX.SB Extra userscript (`dist/linuxsb-extra.user.js`):
 *   - Maximally accelerated Hydrogen Base (`src/*`, `__extraBase: true`)
 *   - All 19 release Oxygen modules (`ORDER_RELEASE`, including `skin` 3-column legacy + iOS 27 canvas UI)
 *   - Suite Overview (`suite/suite-center.js`, covering all 19 Oxygen modules + Extra Workbench)
 *   - 100x Extra Points-Title Workbench (`extra/src/*`)
 *
 * Options:
 *   --minify             Full minification (whitespace, identifiers, syntax)
 *   --no-minify          Disable syntax minification (readable output)
 *   --no-treeshake       Disable esbuild tree-shaking
 *   --meta               Print per-module bundle size breakdown
 *   --out=<relPath>      Override output path (must not target dist-dev/)
 *   --skip-version-check Skip strict package/core/extra version alignment check
 */
import { build } from 'esbuild'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { ORDER_RELEASE } from './suite/order.js'
import { SUITE_VERSION, readCoreVersion, readPluginBody, readPluginMeta, readSuiteCenter } from './scripts/build-common.mjs'
import { syncSkinSource } from './scripts/build-skin.mjs'
import { EXTRA_PLUGIN_ID, EXTRA_PLUGIN_NAME, EXTRA_VERSION } from './extra/src/contracts.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

function parseArgs(argv = []) {
  const opts = {
    minify: false,
    minifySyntax: true,
    treeShaking: true,
    meta: false,
    outPath: 'dist/linuxsb-extra.user.js',
    skipVersionCheck: false,
  }
  for (const arg of argv) {
    if (arg === '--minify') {
      opts.minify = true
      opts.minifySyntax = true
    } else if (arg === '--no-minify') {
      opts.minify = false
      opts.minifySyntax = false
    } else if (arg === '--no-treeshake') {
      opts.treeShaking = false
    } else if (arg === '--meta') {
      opts.meta = true
    } else if (arg === '--skip-version-check') {
      opts.skipVersionCheck = true
    } else if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length).trim()
      if (value) opts.outPath = value
    }
  }
  return opts
}

function collectSourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectSourceFiles(full, out)
    else if (entry.isFile() && /\.(?:m?js)$/.test(entry.name)) out.push(full)
  }
  return out
}

function verifySourceHygiene(srcDir) {
  const issues = []
  const files = collectSourceFiles(srcDir).sort()
  for (const file of files) {
    const buf = readFileSync(file)
    const rel = relative(__dirname, file).replace(/\\/g, '/')
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      issues.push(`${rel}: UTF-8 BOM detected`)
    }
    if (buf.includes(0x0d)) {
      issues.push(`${rel}: CR/CRLF line endings detected (must be LF)`)
    }
  }
  if (issues.length) {
    throw new Error(`Extra source hygiene check failed:\n${issues.map((item) => `  - ${item}`).join('\n')}`)
  }
  return files.length
}

function loadReleaseSuiteModules() {
  if (ORDER_RELEASE.includes('skin')) syncSkinSource()
  const issues = []
  const mods = ORDER_RELEASE.map((id) => {
    const meta = readPluginMeta(id)
    if (!meta.headerVersion || !meta.manifestVersion || meta.headerVersion !== meta.manifestVersion) {
      issues.push(`${id}: @version (${meta.headerVersion || 'missing'}) !== manifest.version (${meta.manifestVersion || 'missing'})`)
    }
    if (meta.manifestId !== id) {
      issues.push(`${id}: manifest.id (${meta.manifestId || 'missing'}) !== ${id}`)
    }
    const code = readPluginBody(id, 'release')
    if (/\/\/ ==UserScript==/.test(code)) {
      issues.push(`${id}: plugin body still contains ==UserScript== marker`)
    }
    return { id, name: meta.headerName, version: meta.headerVersion, code }
  })
  if (issues.length) {
    throw new Error(`Release suite module check failed:\n${issues.map((s) => `  - ${s}`).join('\n')}`)
  }
  return mods
}

export function buildExtraBanner(version, suiteMods = []) {
  const modList = suiteMods.length
    ? [
      '//',
      `// ── 全家桶内置模块（加速基座 v${version} + 氧 v${SUITE_VERSION} × ${suiteMods.length} + Extra 100x 工作台）──`,
      ...suiteMods.map((m) => `// · ${m.name} v${m.version}`),
      `// · ${EXTRA_PLUGIN_NAME} v${version}`,
      '//',
    ]
    : []
  return [
    '// ==UserScript==',
    `// @name         LINUX.SB Extra · 全家桶极速版（基座 + 界面精修 + ${EXTRA_PLUGIN_NAME}）`,
    '// @name:en      LINUX.SB Extra · All-in-One Accelerated Suite (Base + Skin + Oxygen + 100x Workbench)',
    '// @namespace    https://linux.sb/',
    `// @version      ${version}`,
    `// @description  全家桶单脚本极速版：内置最大化加速版氢基座 + 界面精修（旧三段式/iOS 27 单画布双模式）+ 全部 ${suiteMods.length || ORDER_RELEASE.length} 个氧正式模块 + 100x 积分-称号工作台（行情 K 线/大盘/浮窗、UR 合成规划、熔炼筛选与积分趋势）。一份脚本开箱即用，不含 AI 模块。`,
    `// @description:en  All-in-one accelerated single script bundling the maximally accelerated Hydrogen base + dual-mode Skin (3-column legacy / iOS 27 canvas) + all ${suiteMods.length || ORDER_RELEASE.length} release Oxygen modules + 100x Points-Title Workbench. Zero AI modules.`,
    '// @author       xB70sR71',
    '// @license      MIT',
    '// @run-at       document-start',
    '// @match        https://linux.sb/*',
    '// @match        https://www.linux.sb/*',
    '// @grant        unsafeWindow',
    '// @grant        GM_getValue',
    '// @grant        GM_setValue',
    '// @grant        GM_deleteValue',
    '// @grant        GM_listValues',
    '// @grant        GM_addValueChangeListener',
    '// @grant        GM_removeValueChangeListener',
    '// @grant        GM_xmlhttpRequest',
    '// @grant        GM_registerMenuCommand',
    '// @grant        GM_unregisterMenuCommand',
    '// @connect      linux.sb',
    '// @connect      localhost',
    '// @connect      127.0.0.1',
    '// @connect      *',
    '// @noframes',
    '// ==/UserScript==',
    ...modList,
    '',
  ].join('\n')
}

function verifyBuiltArtifact(rawText, { expectedVersion, outRel }) {
  const issues = []
  if (rawText.charCodeAt(0) === 0xfeff) issues.push('output starts with UTF-8 BOM')
  if (rawText.includes('\r')) issues.push('output contains CR/CRLF line endings')
  const headers = [...rawText.matchAll(/^\/\/ ==UserScript==$/gm)]
  if (headers.length !== 1) issues.push(`expected exactly 1 ==UserScript== header, found ${headers.length}`)
  const endHeaders = [...rawText.matchAll(/^\/\/ ==\/UserScript==$/gm)]
  if (endHeaders.length !== 1) issues.push(`expected exactly 1 ==/UserScript== footer, found ${endHeaders.length}`)
  const headerVersion = rawText.match(/^\/\/ @version\s+([^\s]+)$/m)?.[1] || null
  if (headerVersion !== expectedVersion) {
    issues.push(`header @version (${headerVersion || 'missing'}) !== expected (${expectedVersion})`)
  }
  if (!/^\/\/ @run-at\s+document-start$/m.test(rawText)) {
    issues.push('output header must declare @run-at document-start for embedded Hydrogen base')
  }
  for (const grant of ['unsafeWindow', 'GM_getValue', 'GM_setValue', 'GM_xmlhttpRequest', 'GM_registerMenuCommand']) {
    if (!new RegExp(`^// @grant\\s+${grant}$`, 'm').test(rawText)) {
      issues.push(`output header missing required embedded-base @grant ${grant}`)
    }
  }
  if (!rawText.includes(EXTRA_PLUGIN_ID)) {
    issues.push(`output missing manifest plugin id ${EXTRA_PLUGIN_ID}`)
  }
  if (!rawText.includes('__extraBase') || !rawText.includes('requestBroker') || !rawText.includes('__LSB_EXTRA_ALL_IN_ONE__')) {
    issues.push('output missing embedded all-in-one accelerated Hydrogen base runtime')
  }
  for (const requiredId of ['skin', 'live-feed', 'unread-sentinel', 'reading-center', 'suite']) {
    const pat = new RegExp(`\\bid:\\s*["']${requiredId}["']`)
    if (!pat.test(rawText)) {
      issues.push(`output missing bundled release module id "${requiredId}"`)
    }
  }
  for (const forbidden of [
    'createAnswerStream', 'registerAction', 'prepareConversation', 'buildConversationContext', 'sanitizeTraceEvent',
    'data-surface="ai-card"', 'data-canvas-open="ai-card"', 'lsb:canvas-ai-open',
  ]) {
    if (rawText.includes(forbidden)) {
      issues.push(`output leaked dev-only/AI identifier ${forbidden}`)
    }
  }
  if (/\bid:\s*["']ai-summary["']/.test(rawText)) {
    issues.push('output must not bundle dev-only ai-summary module')
  }
  try {
    // Syntax validation (does not execute the IIFE)
    new Function(rawText)
  } catch (err) {
    issues.push(`invalid JavaScript syntax: ${err.message}`)
  }
  if (issues.length) {
    throw new Error(`Built artifact check failed for ${outRel}:\n${issues.map((item) => `  - ${item}`).join('\n')}`)
  }
}

export async function buildExtra(rawOpts = {}) {
  const opts = {
    minify: false,
    minifySyntax: true,
    treeShaking: true,
    meta: false,
    outPath: 'dist/linuxsb-extra.user.js',
    skipVersionCheck: false,
    quiet: false,
    ...rawOpts,
  }

  const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8'))
  const coreVersion = readCoreVersion()
  const extraVersion = EXTRA_VERSION

  if (!opts.skipVersionCheck) {
    const versionErrors = []
    if (pkg.version !== coreVersion) {
      versionErrors.push(`package.json (${pkg.version}) !== core (${coreVersion})`)
    }
    if (extraVersion !== coreVersion) {
      versionErrors.push(`EXTRA_VERSION (${extraVersion}) !== core (${coreVersion})`)
    }
    if (versionErrors.length) {
      throw new Error(`Version alignment check failed:\n${versionErrors.map((e) => `  - ${e}`).join('\n')}`)
    }
  }

  const outFile = resolve(__dirname, opts.outPath)
  const outRel = relative(__dirname, outFile).replace(/\\/g, '/')
  if (outRel === 'dist-dev' || outRel.startsWith('dist-dev/')) {
    throw new Error(`Refusing to write to ${outRel}: dist-dev/ is strictly validated by scripts/check-dev-dist.mjs`)
  }

  const srcDir = join(__dirname, 'extra/src')
  const baseSrcDir = join(__dirname, 'src')
  const extraFileCount = verifySourceHygiene(srcDir)
  const baseFileCount = verifySourceHygiene(baseSrcDir)
  const suiteMods = loadReleaseSuiteModules()
  const suiteCenter = readSuiteCenter([...ORDER_RELEASE, EXTRA_PLUGIN_ID])
  const sourceFileCount = extraFileCount + baseFileCount + suiteMods.length + 1
  const banner = buildExtraBanner(extraVersion, suiteMods)

  mkdirSync(dirname(outFile), { recursive: true })

  // Virtual all-in-one entry:
  // 1) Boots accelerated Hydrogen base with deferBoot=true (zero intermediate _activateAll passes)
  // 2) Registers all 19 release Oxygen modules + suite-center + 100x Extra Workbench
  // 3) Calls base.boot() ONCE to parse snapshot once and activate all 21 plugins in a single pass
  const suiteRegisterBody = [
    ...suiteMods.map((m) => `/* ══ ${m.name} v${m.version} (${m.id}) ══ */\n;\n${m.code}`),
    `/* ══ 套件中心 (suite) ══ */\n;\n${suiteCenter}`,
  ].join('\n;\n')

  const virtualEntry = `
import { ensureHydrogenBase, manifest, setupExtra } from './extra/src/entry.js'
import { getHostWindow, inIframe, registerWithHydrogen } from './extra/src/core/runtime.js'

function registerBundledOxygenModules() {
${suiteRegisterBody}
}

;(function bootExtraAllInOne() {
  if (inIframe()) return
  const W = getHostWindow()
  if (!W || W.__LSB_EXTRA_ALL_IN_ONE_BOOTED__) return
  W.__LSB_EXTRA_ALL_IN_ONE_BOOTED__ = true
  W.__LSB_EXTRA_ALL_IN_ONE__ = true

  const base = ensureHydrogenBase({ deferBoot: true })
  registerBundledOxygenModules()
  registerWithHydrogen(manifest, setupExtra)
  base.boot()
})()
`

  const result = await build({
    stdin: {
      contents: virtualEntry,
      resolveDir: __dirname,
      sourcefile: 'extra-all-in-one-entry.js',
      loader: 'js',
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome100', 'firefox100'],
    charset: 'utf8',
    legalComments: 'none',
    minify: opts.minify,
    minifySyntax: opts.minify ? true : opts.minifySyntax,
    treeShaking: opts.treeShaking,
    metafile: true,
    write: false,
    define: {
      __LSB_BUILD_PROFILE__: JSON.stringify('release'),
      __LSB_EXTRA_ALL_IN_ONE__: 'true',
      __LSB_EXTRA_VERSION__: JSON.stringify(extraVersion),
      __LSB_EXTRA_BUILD_MODE__: JSON.stringify(opts.minify ? 'minified' : opts.minifySyntax ? 'compact' : 'readable'),
    },
    banner: { js: banner },
  })

  if (!result.outputFiles || !result.outputFiles.length) {
    throw new Error('esbuild produced no output files')
  }

  // Normalize strictly to LF without BOM
  let code = result.outputFiles[0].text
  if (code.charCodeAt(0) === 0xfeff) code = code.slice(1)
  if (code.includes('\r')) code = code.replace(/\r\n?/g, '\n')
  if (!code.endsWith('\n')) code += '\n'

  verifyBuiltArtifact(code, { expectedVersion: extraVersion, outRel })
  writeFileSync(outFile, code, { encoding: 'utf8' })

  const rawBytes = Buffer.byteLength(code, 'utf8')
  const gzipBytes = gzipSync(Buffer.from(code, 'utf8'), { level: 9 }).length
  const outputEntry = Object.values(result.metafile?.outputs || {})[0]
  const bundledInputs = outputEntry?.inputs || {}
  const bundledCount = Object.keys(bundledInputs).length
  const modeLabel = opts.minify ? 'minified' : opts.minifySyntax ? 'minifySyntax' : 'readable'

  if (!opts.quiet) {
    console.log(
      `✔ ${outRel}  ${(rawBytes / 1024).toFixed(1)} KB (${rawBytes} B, gzip ${(gzipBytes / 1024).toFixed(1)} KB)` +
        `  v${extraVersion} · all-in-one (${suiteMods.length} Oxygen + suite + Extra + Base, ${bundledCount}/${sourceFileCount} sources) · ${modeLabel}${opts.treeShaking ? '+treeShake' : ''}`,
    )
    if (opts.meta && bundledCount) {
      const sorted = Object.entries(bundledInputs)
        .map(([file, info]) => ({ file: file.replace(/\\/g, '/'), bytes: info.bytesInOutput || 0 }))
        .sort((a, b) => b.bytes - a.bytes)
      for (const row of sorted) {
        const pct = rawBytes > 0 ? ((row.bytes / rawBytes) * 100).toFixed(1) : '0.0'
        console.log(`  · ${row.file.padEnd(42)} ${(row.bytes / 1024).toFixed(2).padStart(7)} KB (${pct}%)`)
      }
    }
  }

  return {
    outFile,
    outRel,
    version: extraVersion,
    pkgVersion: pkg.version,
    coreVersion,
    suiteModules: suiteMods.map((m) => m.id),
    rawBytes,
    gzipBytes,
    bundledCount,
    sourceFileCount,
    mode: modeLabel,
    treeShaking: opts.treeShaking,
    metafile: result.metafile,
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  buildExtra(parseArgs(process.argv.slice(2))).catch((err) => {
    console.error(`✘ build-extra failed: ${err?.message || err}`)
    process.exit(1)
  })
}
