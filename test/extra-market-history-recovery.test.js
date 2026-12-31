import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createQuotesBoard } from '../extra/src/ui/quotes-board.js'

const step = 5 * 60000
const end = Math.floor(Date.now() / step) * step
const names = ['Dragon', 'Phoenix']
const candle = (ts, close) => ({ ts, open: close, high: close, low: close, close })
const row = (name) => ({ name, rarity: 'SSR', key: name + '@SSR', lo: 130, mid: 150, hi: 200, n: 1 })
function historyResponse(url, candles) {
  const query = new URL(url).searchParams
  assert.equal(query.get('interval'), '5m')
  return new Response(JSON.stringify({
    schemaVersion: 1, title: query.get('title'), rarity: query.get('rarity'),
    interval: '5m', intervalMs: step, priceBasis: 'asking_floor_price', fetchedAt: end, candles,
  }), { headers: { 'Content-Type': 'application/json' } })
}

function harness(t, fetcher, { titles = names, extraTitles = [], initialBadge = '快照一' } = {}) {
  const dom = new JSDOM('<div id="host"></div>', { pretendToBeVisual: true })
  const w = dom.window
  w.HTMLCanvasElement.prototype.getContext = () => null
  let badge = initialBadge
  const calls = []
  const board = createQuotesBoard(w.document.getElementById('host'), {
    doc: w.document, win: w, initialPrefs: { historyInterval: '5m' },
    provider: { getBoardState: () => ({
      source: 'server', rows: [...titles, ...extraTitles].map(row), snapCount: 1, statusText: badge,
      anchors: titles.map((name, i) => ({ name, rarity: 'SSR', role: ['hi', 'midHi', 'midLo', 'lo'][i] })),
    }), getAnchorSeries: () => ({ series: [] }) },
    historyFetcher: async (url, options) => {
      const title = new URL(url).searchParams.get('title')
      calls.push(title)
      return fetcher(title, url, options)
    },
  })
  t.after(() => { board.dispose(); w.close() })
  const q = (selector) => board.root.querySelector(selector)
  function waitFor(predicate) {
    if (predicate()) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const observer = new w.MutationObserver(() => {
        if (!predicate()) return
        clearTimeout(timer); observer.disconnect(); resolve()
      })
      const timer = setTimeout(() => { observer.disconnect(); reject(new Error('history board did not reach expected state')) }, 3000)
      observer.observe(board.root, { attributes: true, childList: true, characterData: true, subtree: true })
    })
  }
  return {
    board, calls, q, waitFor,
    reload: () => q('[data-history-reload]').click(),
    badge: text => { badge = text; board.update(null, { sync: true }) },
    overview: () => q('[data-quotes-overview-chart] canvas'),
    legend: () => q('[data-quotes-overview-legend]').textContent,
    historyStatus: () => q('[data-history-status]').textContent,
    footnote: () => q('[data-detail-footnote]').textContent,
    detail: () => q('[data-quotes-detail-chart] canvas'),
  }
}

test('Retry-After preserves the healthy series, does not poll history, and explicitly retries only the failed title', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  let phoenix = 0, finishPhoenix
  const h = harness(t, (title, url) => {
    const pair = [candle(end - step, 100), candle(end, 130)]
    if (title === 'Dragon') return historyResponse(url, pair)
    if (++phoenix === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '7' } })
    return new Promise(resolve => { finishPhoenix = () => resolve(historyResponse(url, pair)) })
  })
  await h.waitFor(() => h.overview()?.dataset.seriesCount === '1' && /读取失败/.test(h.legend()))
  assert.deepEqual(h.calls, ['Dragon', 'Phoenix'])
  assert.match(h.historyStatus(), /请求暂缓.*后可刷新/)
  h.board.selectKey('Dragon@SSR')
  assert.equal(h.detail().dataset.barCount, '2')

  h.badge('新快照仍可显示')
  assert.equal(h.q('[data-quotes-status]').textContent, '新快照仍可显示')
  now += 6999
  h.reload()
  assert.deepEqual(h.calls, ['Dragon', 'Phoenix'])
  assert.equal(h.overview().dataset.seriesCount, '1')
  assert.equal(h.detail().dataset.barCount, '2')

  now += 1
  h.badge('退避结束但不轮询历史')
  assert.deepEqual(h.calls, ['Dragon', 'Phoenix'])
  h.reload()
  h.reload()
  assert.deepEqual(h.calls, ['Dragon', 'Phoenix', 'Phoenix'])
  assert.equal(h.overview().dataset.seriesCount, '1')
  assert.equal(h.detail().dataset.barCount, '2')
  finishPhoenix()
  await h.waitFor(() => h.overview()?.dataset.seriesCount === '2')
  assert.doesNotMatch(h.legend(), /读取失败/)
  assert.doesNotMatch(h.historyStatus(), /请求暂缓/)
})

test('a refresh failure retains the last good line, and a valid empty history is not a failure', async t => {
  let dragon = 0, phoenix = 0
  const h = harness(t, (title, url) => {
    if (title === 'Phoenix') { phoenix++; return historyResponse(url, []) }
    if (++dragon === 2) return new Response(null, { status: 503 })
    return historyResponse(url, [candle(end - step, 100), candle(end, 130)])
  })
  await h.waitFor(() => h.overview()?.dataset.seriesCount === '1' && /样本不足/.test(h.legend()))
  assert.doesNotMatch(h.legend(), /失败/)
  h.reload()
  await h.waitFor(() => /读取失败/.test(h.legend()))
  assert.equal(h.overview().dataset.seriesCount, '1')
  assert.equal(h.overview().dataset.lastClose, '130')
  assert.deepEqual([dragon, phoenix], [2, 2])

  h.reload()
  await h.waitFor(() => h.overview()?.dataset.seriesCount === '1' && /样本不足/.test(h.legend()))
  assert.doesNotMatch(h.legend(), /失败/)
  assert.deepEqual([dragon, phoenix], [3, 2])
})

test('server K-line reports missing periods without adding bars or requests; line and contiguous control remain unchanged', async t => {
  let gappy = true
  const h = harness(t, (_title, url) => {
    const offsets = gappy ? [6, 5, 1, 0] : [3, 2, 1, 0]
    return historyResponse(url, offsets.map((d, i) => candle(end - d * step, 100 + i * 10)))
  }, { titles: ['Dragon'] })
  h.board.selectKey('Dragon@SSR')
  await h.waitFor(() => h.detail()?.dataset.barCount === '4')
  assert.match(h.footnote(), /非成交价.*K线按有记录的周期排列，中间 3 个周期无记录/)
  assert.equal(h.detail().dataset.minPrice, '100')
  h.q('[data-chart="line"]').click()
  assert.equal(h.detail().dataset.pointCount, '7')
  assert.doesNotMatch(h.footnote(), /K线按/)
  assert.deepEqual(h.calls, ['Dragon'])

  gappy = false
  h.q('[data-chart="candle"]').click()
  h.reload()
  await h.waitFor(() => h.detail()?.dataset.barCount === '4' && !/K线按/.test(h.footnote()))
  assert.deepEqual(h.calls, ['Dragon', 'Dragon'])
  assert.equal(h.detail().dataset.barCount, '4')
  assert.equal(h.detail().dataset.minPrice, '100')
})

test('tab budget still caps requests and a query first seen during backoff waits for explicit retry', async t => {
  let now = Date.now() + 120000
  t.mock.method(Date, 'now', () => now)
  const titles = ['Dragon', 'Phoenix', 'Tiger', 'Tortoise']
  const h = harness(t, (_title, url) => historyResponse(url, [
    candle(end - step, 100), candle(end, 130),
  ]), { titles, extraTitles: ['Koi'] })
  const settled = () => h.overview()?.dataset.seriesCount === '4' && !/正在读取/.test(h.legend())
  await h.waitFor(settled)
  for (let i = 0; i < 4; i++) { h.reload(); await h.waitFor(settled) }
  assert.equal(h.calls.length, 20)

  h.board.selectKey('Koi@SSR')
  h.reload()
  assert.match(h.historyStatus(), /请求暂缓/)
  assert.match(h.footnote(), /读取失败/)
  assert.equal(h.calls.length, 20)
  assert.equal(h.overview().dataset.seriesCount, '4')

  now += 60000
  h.badge('刷新快照，但不重发被限流的请求')
  assert.equal(h.calls.length, 20)
  h.reload()
  await h.waitFor(() => h.detail()?.dataset.barCount === '2')
  assert.deepEqual(h.calls.slice(20), ['Koi'])
})
