import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeDom, until } from './helpers/setup.js'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const base = read('../dist/linuxsb-base.user.js')
const resume = read('../plugins/resume-reading.user.js')
const center = read('../plugins/reading-center.user.js')
const archive = read('../plugins/my-archive.user.js')
const skin = read('../plugins/skin.user.js')
const home = read('./fixtures/home.html')
const positions = 'lsb_base:resume-reading:positions'
const archived = uid => 'lsb_base:my-archive:archive:' + uid

function boot(t, html, path, preload, prepare = () => {}) {
  const { w } = makeDom(html, 'https://linux.sb' + path, preload)
  const requests = []
  w.fetch = async url => { requests.push(String(url)); throw new Error('Unexpected request') }
  prepare(w); w.eval(base)
  t.after(() => {
    for (const plugin of w.LSB.info().plugins) w.LSB.disable(plugin.id)
    w.close()
  })
  return { w, requests }
}

for (const backend of ['GM', 'localStorage']) test(`断点跨页跨标签只前进，确认清空不被待写恢复（${backend}）`, async t => {
  let clock = Date.now()
  const values = new Map([[positions, { 1: { f: 20, p: 1, title: '测试主题', ts: clock - 100 } }]])
  async function tab(page, floor = 0) {
    const { w, requests } = boot(t, '<ul class="topic-post-list"><li class="post-entry" data-floor="20"></li></ul>',
      '/topic/1?p=' + page, {}, w => {
        w.Date.now = () => clock
        if (backend === 'GM') {
          w.GM_getValue = (k, def) => values.has(k) ? structuredClone(values.get(k)) : def
          w.GM_setValue = (k, v) => values.set(k, structuredClone(v))
          w.GM_listValues = () => [...values.keys()]
        } else {
          const storage = w.Storage.prototype
          const { getItem, setItem } = storage
          storage.getItem = function (k) { return k.startsWith(positions) ? JSON.stringify(values.get(k)) ?? null : getItem.call(this, k) }
          storage.setItem = function (k, v) { return k.startsWith(positions) ? values.set(k, JSON.parse(v)) : setItem.call(this, k, v) }
        }
        const post = w.document.querySelector('li')
        post.dataset.floor = String(floor)
        post.getBoundingClientRect = () => ({ top: 0, height: 15, width: 200 })
      })
    w.eval(resume)
    assert.ok(await until(() => w.LSB.bus.hasHandler('resume-reading:debug')))
    const dbg = await w.LSB.bus.request('resume-reading:debug')
    const scrollTo = f => {
      w.document.querySelector('li').dataset.floor = String(f)
      w.dispatchEvent(new w.Event('scroll'))
    }
    return { w, requests, dbg, scrollTo }
  }
  const a = await tab(3), b = await tab(1)
  clock += 1300; a.scrollTo(80)
  assert.equal(values.get(positions)[1].f, 80)
  a.dbg.saveRec({ f: 80, p: 3, title: '测试主题', observedReplies: 120, observedAt: clock }, 1)
  const afterA = values.get(positions)[1].ts
  clock += 1300; b.scrollTo(30)
  const r = await b.w.LSB.bus.request('resume-reading:get', { topicId: 1 })
  assert.equal(r.href, '/topic/1?p=3&floor=80')
  assert.equal(r.observedReplies, 120)
  assert.ok(r.updatedAt > afterA)
  clock += 1300; a.scrollTo(90)
  assert.equal(values.get(positions)[1].f, 90)
  clock += 700; a.scrollTo(95)
  assert.equal(values.get(positions)[1].f, 90, '等待节流保存 #95')

  b.w.LSB.open('resume-reading')
  ;[...b.w.document.querySelectorAll('.lsb-panel button')].find(btn => btn.textContent === '清空全部记录').click()
  b.w.document.querySelector('[data-yes]').click()
  assert.ok(await until(() => Object.keys(values.get(positions)).length === 0))
  a.w.dispatchEvent(new a.w.Event('pagehide'))
  assert.deepEqual(values.get(positions), {}, '清空前挂起的写入不得复活')
  assert.equal(a.dbg.saveFloor(96) ?? null, null)
  assert.equal(b.dbg.saveFloor(31), undefined)
  assert.deepEqual(values.get(positions), {})

  const reopened = await tab(1, 5)
  assert.equal(values.get(positions)[1].f, 5, '重新打开后照常记录新进度')
  assert.equal(values.get(positions)[1].p, 1)
  assert.equal(a.dbg.saveFloor(100) ?? null, null)
  assert.equal(values.get(positions)[1].f, 5)
  assert.deepEqual([...a.requests, ...b.requests, ...reopened.requests], [])
})

for (const uiMode of ['legacy', 'ios27']) test(`个人存档入口正确显示可搜索的本地回帖，${uiMode} 换账号清除旧结果`, async t => {
  const preload = {
    'lsb_base:skin:__config': { uiMode, topicSpa: true },
    'lsb_base:skin:topicSpaNewWorldDefaultMigrationV1': true,
    [archived(5372)]: {
      uid: 5372, lastBackupAt: Date.now(), replies: {
        '4321:8106': { id: 4321, postId: 8106, title: '两个回帖 <b>标题</b>' },
        '4321:8102': { id: 4321, postId: 8102, title: '两个回帖 <b>标题</b>' },
        '19': { id: 19, title: '仅主题的旧记录' },
      },
    },
    [archived(9001)]: { uid: 9001, lastBackupAt: Date.now(), replies: { '99:23': { id: 99, postId: 23, title: '另外账号' } } },
  }
  const { w, requests } = boot(t, home, '/', preload, w => {
    Object.defineProperty(w, 'innerWidth', { configurable: true, value: uiMode === 'ios27' ? 390 : 1440 })
    const list = w.document.querySelector('.main-panel > ul.post-list')
    list.getBoundingClientRect = () => ({ top: 0, bottom: 100000 })
  })
  w.eval(center); w.eval(archive); w.eval(skin)
  assert.ok(await until(() => ['reading-center:open','my-archive:participation'].every(x => w.LSB.bus.hasHandler(x))))
  if (uiMode === 'ios27') assert.ok(await until(() => w.document.documentElement.classList.contains('lsb-canvas-mode')))
  w.LSB.open('my-archive')
  const button = [...w.document.querySelectorAll('.lsb-panel button')].find(btn => btn.textContent === '我回过的')
  assert.ok(button); button.click()
  const view = () => w.document.querySelector('[data-reading-center]')
  const links = () => [...view().querySelectorAll('[data-reading-rows] a')].map(a => a.getAttribute('href'))
  assert.ok(await until(() => view()?.dataset.ready === 'true'))
  assert.equal(view().querySelector('[data-reading-tab="replies"]').getAttribute('aria-selected'), 'true')
  assert.deepEqual(links(), ['/topic/4321?replyid=8106', '/topic/4321?replyid=8102', '/topic/19'])
  assert.equal(view().querySelector('[data-reading-native-replies]').getAttribute('href'), '/user/5372?tab=replies')
  assert.match(view().textContent, /旧记录，仅定位主题/)
  assert.doesNotMatch(view().textContent, /另外账号/)
  assert.equal(view().querySelector('b'), null)
  const search = view().querySelector('input[type="search"]')
  search.value = '8102'; search.dispatchEvent(new w.Event('input', { bubbles: true }))
  assert.deepEqual(links(), ['/topic/4321?replyid=8102'])
  search.value = ''; search.dispatchEvent(new w.Event('input', { bubbles: true }))
  assert.equal(links().length, 3)
  for (const a of w.document.querySelectorAll('a[href^="/user/5372"]')) a.setAttribute('href', a.getAttribute('href').replace('5372', '9001'))
  w.history.pushState({}, '', '/user/9001')
  w.dispatchEvent(new w.HashChangeEvent('hashchange'))
  assert.ok(await until(() => links().join() === '/topic/99?replyid=23'))
  assert.equal(view().querySelector('[data-reading-native-replies]').getAttribute('href'), '/user/9001?tab=replies')
  assert.doesNotMatch(view().textContent, /两个回帖|仅主题的旧记录/)
  assert.deepEqual(requests, [])
})
