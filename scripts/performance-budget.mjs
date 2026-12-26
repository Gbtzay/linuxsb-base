import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, release, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const BATCHES = 5
const LATENCY_LIMIT = 0.10
const BUNDLE_LIMIT = 0.05
const EXTRA_BUNDLE = 'dist/linuxsb-extra.user.js'
const suites = [
  { id: 'base', file: 'extra/bench/base-benchmark.mjs', args: p => ['--json', p], rows: d => d.rows.map(r => [r.name, r.p50 / 1000]) },
  { id: 'extra', file: 'extra/bench/benchmark.mjs', args: p => ['--json', p], rows: d => d.results.map(r => {
    if (r.parity !== 'ok') throw new Error(`Extra parity failure: ${r.id}`)
    return [r.id, r.next.p50]
  }) },
  { id: 'all-in-one', file: 'extra/bench/all-in-one-benchmark.mjs', args: p => [`--save=${p}`], rows: d => d.results.map(r => [r.name, r.p50]) },
]
const fixedFiles = [
  'test/fixtures/home.html', 'test/fixtures/topic1.html',
  ...suites.map(s => s.file),
  ...['points-title-workbench', 'title-forge-planner', 'title-quotes'].map(name => `extra/legacy-reference/plugins/${name}.user.js`),
]
const hashFile = p => createHash('sha256').update(readFileSync(p)).digest('hex')
function lockHash(root) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
  delete lock.version
  if (lock.packages?.['']) delete lock.packages[''].version
  return createHash('sha256').update(JSON.stringify(lock)).digest('hex')
}
function median(values) {
  if (values.length !== BATCHES || values.some(v => !Number.isFinite(v) || v <= 0)) throw new Error('Invalid timing sample')
  return [...values].sort((a, b) => a - b)[Math.floor(BATCHES / 2)]
}
function capture(root, output) {
  const require = createRequire(join(root, 'package.json'))
  const environment = { node: process.version, platform: process.platform, arch: process.arch, osRelease: release(),
    cpu: cpus()[0]?.model, logicalCpus: cpus().length, jsdom: require('jsdom/package.json').version,
    nodeOptions: process.env.NODE_OPTIONS ?? '' }
  const fixedInputs = Object.fromEntries(fixedFiles.map(p => [p, hashFile(join(root, p))]))
  fixedInputs.dependencyLock = lockHash(root)
  fixedInputs.harness = hashFile(new URL(import.meta.url))
  const bundle = { bytes: statSync(join(root, EXTRA_BUNDLE)).size, sha256: hashFile(join(root, EXTRA_BUNDLE)) }
  const temp = mkdtempSync(join(tmpdir(), 'linuxsb-perf-'))
  const samples = new Map()
  const expected = new Map()
  try {
    for (let i = 0; i < BATCHES; i++) {
      for (const suite of suites) {
        const out = join(temp, `${suite.id}-${i}.json`)
        console.log(`Batch ${i + 1}/${BATCHES}: ${suite.id}`)
        const run = spawnSync(process.execPath, [join(root, suite.file), ...suite.args(out)], {
          cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024,
        })
        if (run.status !== 0) throw new Error(`${suite.id} failed: ${run.error ?? run.stderr ?? run.signal ?? run.status}`)
        const rows = suite.rows(JSON.parse(readFileSync(out, 'utf8')))
        const names = rows.map(([name]) => name).sort()
        if (!names.length || new Set(names).size !== names.length) throw new Error(`Invalid rows: ${suite.id}`)
        if (!expected.has(suite.id)) expected.set(suite.id, JSON.stringify(names))
        else if (expected.get(suite.id) !== JSON.stringify(names)) throw new Error(`Changed cases: ${suite.id}`)
        for (const [name, value] of rows) {
          const key = `${suite.id}:${name}`
          if (!samples.has(key)) samples.set(key, [])
          samples.get(key).push(value)
        }
      }
    }
    for (const p of fixedFiles) if (hashFile(join(root, p)) !== fixedInputs[p]) throw new Error(`Input changed during capture: ${p}`)
    if (lockHash(root) !== fixedInputs.dependencyLock) throw new Error('Dependency lock changed during capture')
    if (hashFile(join(root, EXTRA_BUNDLE)) !== bundle.sha256) throw new Error('Extra bundle changed during capture')
    writeFileSync(output, JSON.stringify({ schema: 1, batchCount: BATCHES, timingUnit: 'ms',
      generatedAt: new Date().toISOString(), environment, fixedInputs, bundle,
      workloads: Object.fromEntries(Array.from(samples, ([key, values]) => [key, { medianMs: median(values), samplesMs: values }])) }, null, 2) + '\n', { flag: 'wx' })
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
export function compare(baseline, candidate) {
  for (const r of [baseline, candidate]) {
    if (r.schema !== 1 || r.batchCount !== BATCHES || r.timingUnit !== 'ms') throw new Error('Unsupported benchmark report')
    if (!(Number.isSafeInteger(r.bundle?.bytes) && r.bundle.bytes > 0)) throw new Error('Invalid bundle size')
    if (!Object.keys(r.workloads ?? {}).length) throw new Error('Missing workload timings')
  }
  const canonical = x => JSON.stringify(Object.entries(x ?? {}).sort(([a], [b]) => a.localeCompare(b)))
  for (const field of ['environment', 'fixedInputs']) {
    if (canonical(baseline[field]) !== canonical(candidate[field])) throw new Error(`Incompatible ${field}; rerun with identical settings`)
  }
  const keys = Object.keys(baseline.workloads).sort()
  if (keys.join('\n') !== Object.keys(candidate.workloads).sort().join('\n')) throw new Error('Incompatible benchmark workload sets')
  const rows = keys.map(key => {
    const before = median(baseline.workloads[key].samplesMs)
    const after = median(candidate.workloads[key].samplesMs)
    const fraction = after / before - 1
    return { key, before, after, percent: fraction * 100, review: after > before * (1 + LATENCY_LIMIT) }
  })
  const bundleGrowth = candidate.bundle.bytes / baseline.bundle.bytes - 1
  const bundleReview = candidate.bundle.bytes > baseline.bundle.bytes * (1 + BUNDLE_LIMIT)
  return { rows, bundleGrowth, bundleReview, review: bundleReview || rows.some(r => r.review) }
}
function main([mode, a, b]) {
  if (mode === 'capture' && a && b) return capture(resolve(a), resolve(b))
  if (mode === 'compare' && a && b) {
    const baseline = JSON.parse(readFileSync(a, 'utf8'))
    const candidate = JSON.parse(readFileSync(b, 'utf8'))
    const r = compare(baseline, candidate)
    console.table(r.rows.map(x => ({ benchmark: x.key, baselineMs: x.before.toPrecision(5),
      candidateMs: x.after.toPrecision(5), change: `${x.percent.toFixed(1)}%`, action: x.review ? 'repeat/explain' : 'OK' })))
    console.log(`Extra bytes: ${baseline.bundle.bytes} -> ${candidate.bundle.bytes} (${(r.bundleGrowth * 100).toFixed(2)}%)`)
    if (r.review) {
      console.error('Budget review required: repeat the timing under idle conditions and explain confirmed overages, or reduce them.')
      process.exitCode = 2
    }
    return
  }
  throw new Error('Usage: node scripts/performance-budget.mjs capture <checkout> <new-report.json> | compare <baseline.json> <candidate.json>')
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(process.argv.slice(2)) } catch (error) { console.error(error.message); process.exitCode = 1 }
}
