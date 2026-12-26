import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeDom, tick, until } from './helpers/setup.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const base = read('../dist/linuxsb-base.user.js')
const archive = read('../plugins/my-archive.user.js')
const fixture = read('./fixtures/user-replies.html')
const archiveKey = 'lsb_base:my-archive:archive'
const identity = uid => `<div id="mobile-menu-drawer"><a href="/user/${uid}">我的主页</a></div>`
const row = (id, label) => `<li class="post-item"><a class="post-title" href="/topic/${id}">${label}</a></li>`
const list = (rows, next = '') => `<main class="forum-main"><ul class="post-list">${rows}</ul>${next}</main>`
const direct = post => row(`4321?replyid=${post}`, '原帖')
const sample = fixture.replace(/<li class="post-item"><a class="post-title" href="\/topic\/4322"/, direct(8106) + '$&')

async function boot(t, { uid = 5372, stored = {}, fetchPage } = {}) {
  const { w } = makeDom(identity(uid), 'https://linux.sb/', stored)
  const requests = []
  w.fetch = async href => {
    const url = new URL(href, w.location.href)
    requests.push(url.pathname + url.search)
    const response = await fetchPage(url)
    return { ok: true, status: 200, url: response.url || url.href, text: async () => response.body ?? response }
  }
  w.eval(base)
  w.eval(archive)
  t.after(() => { w.LSB.disable('my-archive'); w.close() })
  assert.ok(await until(() => w.LSB.bus.hasHandler('my-archive:debug')))
  const debug = await w.LSB.bus.request('my-archive:debug')
  const switchUser = async id => {
    w.document.querySelector('#mobile-menu-drawer a').setAttribute('href', '/user/' + id)
    w.history.pushState({}, '', '/user/' + id)
    w.dispatchEvent(new w.PopStateEvent('popstate'))
    await tick(20)
  }
  return { w, debug, requests, switchUser }
}

test('不同账号独立备份，同一主题的每条有效回帖有精确链接，旧档单独保留', async t => {
  const old = { uid: 9001, topics: { 1: { id: 1, title: '旧账号的帖' } }, replies: {} }
  const { w, debug, switchUser } = await boot(t, {
    stored: { [archiveKey]: old },
    fetchPage: url => {
      if (url.pathname === '/user/9001') return list(url.searchParams.get('tab') === 'topics' ? row(10, '第二个账号') : '')
      return url.searchParams.get('tab') === 'topics' ? list(row(11, '首个账号')) : sample
    },
  })
  const [a, b] = await Promise.all([debug.backup(), debug.backup()])
  assert.deepEqual(a, b)
  assert.equal(a.uid, 5372)
  assert.equal(a.replyCount, 2)
  assert.equal(a.topicCount, 1)
  const md = debug.markdown()
  assert.match(md, /\/topic\/4321\?replyid=8102/)
  assert.match(md, /\/topic\/4321\?replyid=8106/)
  assert.doesNotMatch(md, /旧账号|432[2345]/)
  await debug.backup()
  assert.deepEqual(Object.keys(debug.archive().replies).sort(), ['4321:8102', '4321:8106'])
  const mine = await w.LSB.bus.request('my-archive:participation')
  assert.equal(mine.topics.length, 1)
  assert.deepEqual(Array.from(mine.topics[0].postIds), [8106, 8102])
  await switchUser(9001)
  await debug.backup()
  assert.equal(debug.archive().uid, 9001)
  assert.deepEqual(Object.keys(debug.archive().topics), ['10'])
  assert.deepEqual(Object.keys(debug.archive().replies), [])
  assert.doesNotMatch(debug.markdown(), /首个账号|replyid|旧账号/)
  assert.deepEqual(JSON.parse(w.localStorage.getItem(archiveKey)), old)
  await switchUser(5372)
  assert.deepEqual(Object.keys(debug.archive().topics), ['11'])
  assert.equal((await w.LSB.bus.request('my-archive:summary')).replyCount, 2)
})

test('旧单档由对应 UID 逐条核对，确认后才并入，旧回帖仅提供主题级地址', async t => {
  const old = { uid: 5372, topics: { 1: { id: 1, title: '待核旧主题' } }, replies: { 3: { id: 3, title: '旧回帖' } } }
  const { w, debug, switchUser } = await boot(t, { stored: { [archiveKey]: old }, fetchPage: () => list('') })
  w.LSB.open('my-archive')
  const chosen = w.document.querySelector('[data-archive-legacy] input[type="checkbox"][value="replies:3"]')
  assert.ok(chosen)
  assert.equal(chosen.checked, false)
  chosen.click()
  w.document.querySelector('[data-archive-recover]').click()
  assert.match(debug.markdown(), /旧回帖\]\(\/topic\/3\)/)
  assert.doesNotMatch(debug.markdown(), /待核旧主题|replyid/)
  assert.equal((await w.LSB.bus.request('my-archive:participation')).topics[0].postIds.length, 0)
  await switchUser(9001)
  assert.equal(w.document.querySelector('[data-archive-legacy]'), null)
  assert.deepEqual(JSON.parse(w.localStorage.getItem(archiveKey)), old)
})

test('备份逐页发现下一页，重叠回帖只算一次，拒绝跨账号翻页和活动页签错位', async t => {
  const link = (uid, p) => `<a href="/user/${uid}?tab=replies&amp;p=${p}">下一页</a>`
  const { debug, requests } = await boot(t, {
    fetchPage: url => {
      if (url.searchParams.get('tab') === 'topics') return list('')
      const page = Number(url.searchParams.get('p') || 1)
      if (page === 1) return sample + link(9001, 5) + link(5372, 2)
      if (page === 2) return sample.replace(direct(8106), direct(8155)) + link(5372, 3)
      return sample.replaceAll('/user/5372', '/user/9001').replace(direct(8106), direct(8900))
    },
  })
  await assert.rejects(debug.backup(), /账号|页签|用户/)
  assert.deepEqual(requests, ['/user/5372?tab=topics', '/user/5372?tab=replies', '/user/5372?tab=replies&p=2', '/user/5372?tab=replies&p=3'])
  assert.deepEqual(Object.keys(debug.archive().replies).sort(), ['4321:8102', '4321:8106', '4321:8155'])
  assert.equal(debug.archive().coverage.replies.complete, false)
})

test('账号变化或回复页重定向到其他用户都终止，未校验的页面不写入', async t => {
  let release
  const blocked = new Promise(resolve => { release = resolve })
  const { w, debug, requests, switchUser } = await boot(t, {
    fetchPage: url => url.pathname === '/user/5372' ? blocked : { url: '/user/5?tab=topics', body: list(row(99, '错误用户')) },
  })
  const result = debug.backup()
  assert.ok(await until(() => requests.length === 1))
  await switchUser(9001)
  release(list(row(17, '延迟第一页')))
  await assert.rejects(result, /登录|账号|用户/)
  await assert.rejects(debug.backup(), /重定向|用户|地址/)
  assert.equal(w.localStorage.getItem(archiveKey + ':5372'), null)
  assert.equal(w.localStorage.getItem(archiveKey + ':9001'), null)
})

test('页面上限、旧版无楼号回帖和特殊标题均有明确的覆盖与导出语义', async t => {
  const { debug, requests } = await boot(t, {
    stored: { 'lsb_base:my-archive:__config': { maxPages: 1 } },
    fetchPage: url => url.searchParams.get('tab') === 'topics'
      ? list(row(41, '标题](https://example.org/)'), '<a href="/user/5372?tab=topics&amp;page=3">3</a>')
      : list(row(15, '只有主题') + row('16?replyid=0', '无效回复')),
  })
  const summary = await debug.backup()
  assert.equal(requests.length, 2)
  assert.equal(summary.replyCount, 1)
  assert.equal(debug.archive().coverage.topics.complete, false)
  assert.equal(debug.archive().coverage.topics.total, 3)
  assert.match(debug.markdown(), /只有主题\]\(\/topic\/15\)/)
  assert.doesNotMatch(debug.markdown(), /无效回复|标题\]\(https:/)
})
