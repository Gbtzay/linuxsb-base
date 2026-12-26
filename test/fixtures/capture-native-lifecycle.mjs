import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const sourcePath = process.argv[2]
if (!sourcePath) throw new Error('Pass the saved public plugins.js path')
const source = readFileSync(sourcePath, 'utf8')
const digest = text => createHash('sha256').update(text).digest('hex')
if (digest(source) !== 'cf4c87457bc976eb30151c42d31fd0e55b20a6d21229e9bf42cc34fa9053dbd8') {
  throw new Error('The source does not match the recorded November 20 public asset version')
}
const modules = [
  ['human_verification', 'image_lightbox', 'native-human-verification.js'],
  ['node', 'notification_live_badge', 'native-node.js'],
  ['topic_management', 'topic_outline', 'native-topic-management.js'],
  ['content_report', 'daily_checkin', 'native-content-report.js'],
]
const captures = modules.map(([name, next, file]) => {
  const startBoundary = `/* ${name} */`
  const endBoundary = `/* ${next} */`
  const start = source.indexOf(startBoundary)
  const end = source.indexOf(endBoundary, start + startBoundary.length)
  if (start < 0 || end <= start || source.indexOf(startBoundary, start + startBoundary.length) !== -1) {
    throw new Error(`Invalid explicit module boundaries for ${name}`)
  }
  const text = source.slice(start, end)
  writeFileSync(new URL(file, import.meta.url), text)
  return { name, file, startBoundary, endBoundary, sha256: digest(text) }
})
writeFileSync(new URL('native-lifecycle-provenance.json', import.meta.url), JSON.stringify({
  capturedDate: '2026-11-20',
  sourceUrl: 'https://sb.discose.com/app/assets/plugins.js?v=cf4c87457bc9',
  sourceSha256: digest(source),
  extraction: 'Exact module slices between explicit public plugin comment boundaries; no code rewritten.',
  captures,
}, null, 2) + '\n')
