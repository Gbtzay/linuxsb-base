import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createSkinHomeInfiniteController } from '../plugins/skin/home-infinite-controller.js'
import { until, tick } from './helpers/setup.js'

const topicRow = id => `<li class="post-item"><a class="post-title" href="/topic/${id}">Topic ${id}</a></li>`
const userRow = '<li class="post-item user-follow-user-item"><a class="user-follow-user-name" href="/user/1">User</a><form method="post" action="/user_follow"><button>Follow</button></form></li>'
const page = rows => `<main class="wrap"><div class="main-panel"><ul class="post-list">${rows}</ul><div class="pagination-bar"><a href="?p=2">下一页</a></div></div></main>`

function fixture(t, { path = '/', rows = topicRow(1), response = page(topicRow(2)), native = false } = {}) {
  const w = new JSDOM(page(rows), { url: 'https://linux.sb' + path }).window
  t.after(() => w.close())
  const panel = w.document.querySelector('.main-panel')
  const list = panel.querySelector('ul')
  const pagination = panel.querySelector('.pagination-bar')
  if (native) {
    w.__sbInfiniteScrollConfig = { enabled: true, autoLoad: true, mobileAutoLoad: false }
    pagination.classList.add('sb-infinite-scroll-pagination-hidden')
    pagination.setAttribute('aria-hidden', 'true')
  }
  const config = { shell: true }
  const calls = []
  let serve = () => response
  list.getBoundingClientRect = () => ({ bottom: 100 })
  panel.getBoundingClientRect = () => ({ top: 0, bottom: 500 })
  const controller = createSkinHomeInfiniteController({
    window: w, document: w.document, getConfig: () => config,
    request: async (url, options) => {
      calls.push({ url, options })
      return { ok: true, status: 200, text: await serve() }
    },
    cacheKey: href => { const u = new URL(href); return u.pathname + u.search },
    containsTopicPostContent: root => !!root.querySelector('li.post-entry, ul.topic-post-list'),
    getScrollRoot: () => panel,
  })
  t.after(() => controller.unbind())
  return { w, list, pagination, panel, config, controller, calls, serve(fn) { serve = fn } }
}

for (const view of ['following', 'followers']) {
  for (const rows of ['', userRow]) {
    test(`${view} user list ${rows ? 'with users' : 'when empty'} keeps pagination without a skin loader`, async t => {
      const s = fixture(t, { path: `/index.php?sort=following&follow_view=${view}&follow_uid=1`, rows })
      s.controller.sync()
      s.panel.dispatchEvent(new s.w.Event('scroll'))
      await tick(120)
      assert.equal(s.calls.length, 0)
      assert.equal(s.pagination.hasAttribute('data-lsb-shell-inf'), false)
      assert.equal(s.pagination.classList.contains('sb-infinite-scroll-pagination-hidden'), false)
      assert.equal(s.w.document.querySelector('[data-lsb-inf-status]'), null)
    })
  }
}

test('followed topic stream loads the next page with all native filters preserved', async t => {
  const s = fixture(t, { path: '/index.php?sort=following&follow_view=topics&follow_uid=1' })
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => s.list.querySelector('a[href="/topic/2"]')))
  assert.equal(s.calls[0].url, '/index.php?sort=following&follow_view=topics&follow_uid=1&p=2')
})

test('pagination preserves a live row inserted while its response is pending', async t => {
  const s = fixture(t)
  let release
  s.serve(() => new Promise(resolve => { release = resolve }))
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => release))
  s.list.insertAdjacentHTML('afterbegin', topicRow(2))
  const liveRow = s.list.firstElementChild
  release(page(topicRow(2) + topicRow(3)))
  assert.ok(await until(() => s.list.querySelector('a[href="/topic/3"]')))
  assert.equal(s.list.querySelectorAll('a[href="/topic/2"]').length, 1)
  assert.equal(s.list.firstElementChild, liveRow)
  assert.equal(s.calls.length, 1)
})

test('restored pagination includes rows added to the detached cached list', async t => {
  const s = fixture(t, { response: page(topicRow(2) + topicRow(3)) })
  s.controller.sync()
  s.controller.unbind()
  s.list.remove()
  s.list.insertAdjacentHTML('afterbegin', topicRow(2))
  const liveRow = s.list.firstElementChild
  s.panel.prepend(s.list)
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => s.list.querySelector('a[href="/topic/3"]')))
  assert.equal(s.list.querySelectorAll('a[href="/topic/2"]').length, 1)
  assert.equal(s.list.firstElementChild, liveRow)
})

test('pagination recognizes equivalent URLs on dynamically inserted topics', async t => {
  const s = fixture(t, { response: page(topicRow(2) + topicRow(3)) })
  s.controller.sync()
  s.list.insertAdjacentHTML('afterbegin', '<li class="post-item"><a class="post-title" href="https://linux.sb/topic/2/?from=feed#reply">Live topic</a></li>')
  const liveRow = s.list.firstElementChild
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => s.list.querySelector('a[href="/topic/3"]')))
  assert.equal(s.list.children.length, 3)
  assert.equal(s.list.firstElementChild, liveRow)
  assert.equal(s.list.querySelector('a[href="/topic/2"]'), null)
})

test('stale social rows on a topic route do not start infinite loading', async t => {
  const s = fixture(t, { rows: userRow })
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  await tick(120)
  assert.equal(s.calls.length, 0)
  assert.equal(s.pagination.hasAttribute('data-lsb-shell-inf'), false)
})

test('a social response cannot be appended to a followed-topic stream', async t => {
  const s = fixture(t, { path: '/?sort=following', response: page(userRow) })
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => s.calls.length === 1 && !s.w.document.querySelector('[data-lsb-inf-status="loading"]')))
  assert.equal(s.list.querySelector('.user-follow-user-item'), null)
  assert.equal(s.list.children.length, 1)
})

for (const href of ['/user/12', 'https://example.org/topic/12', '/topic/0', '/topic/9007199254740992', '/topic/12/edit', 'javascript:void(0)']) {
  test(`a non-topic title anchor ${href} cannot be appended to a topic stream`, async t => {
    const s = fixture(t, { response: page(`<li class="post-item"><a class="post-title" href="${href}">Not a topic</a></li>`) })
    s.controller.sync()
    s.panel.dispatchEvent(new s.w.Event('scroll'))
    assert.ok(await until(() => s.calls.length === 1 && !s.w.document.querySelector('[data-lsb-inf-status="loading"]')))
    assert.equal(s.list.children.length, 1)
  })
}

test('an empty followed-topic stream can still load its next page', async t => {
  const s = fixture(t, { path: '/?sort=following&follow_view=topics', rows: '' })
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => s.list.querySelector('a[href="/topic/2"]')))
})

test('unbind returns only the pagination state owned by the skin', t => {
  const s = fixture(t)
  s.pagination.setAttribute('aria-hidden', 'false')
  s.controller.sync()
  assert.equal(s.pagination.getAttribute('data-lsb-shell-inf'), '1')
  s.controller.unbind()
  assert.equal(s.pagination.getAttribute('aria-hidden'), 'false')
  assert.equal(s.pagination.classList.contains('sb-infinite-scroll-pagination-hidden'), false)
  assert.equal(s.pagination.hasAttribute('data-lsb-shell-inf'), false)
  assert.equal(s.w.document.querySelector('[data-lsb-inf-status]'), null)
})

test('a native-owned topic stream never gets a second skin loader on the panel', async t => {
  const s = fixture(t, { native: true })
  s.controller.sync()
  s.panel.dispatchEvent(new s.w.Event('scroll'))
  await tick(120)
  assert.equal(s.calls.length, 0)
  assert.equal(s.pagination.hasAttribute('data-lsb-shell-inf'), false)
  s.controller.unbind()
  assert.equal(s.pagination.getAttribute('aria-hidden'), 'true')
  assert.equal(s.pagination.classList.contains('sb-infinite-scroll-pagination-hidden'), true)
})
