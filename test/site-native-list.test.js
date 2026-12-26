import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { makeDom, until, tick } from './helpers/setup.js'
import { installNativeListCompatibility, nativeListOwned } from '../src/site/native-list.js'
import { createSkinHomeInfiniteController } from '../plugins/skin/home-infinite-controller.js'

const base = readFileSync(new URL('../dist-dev/linuxsb-base.user.js', import.meta.url), 'utf8')
const suite = readFileSync(new URL('../dist-dev/linuxsb-suite.user.js', import.meta.url), 'utf8')
const skin = readFileSync(new URL('../plugins/skin.user.js', import.meta.url), 'utf8')
const native = readFileSync(new URL('./fixtures/native-infinite-scroll.js', import.meta.url), 'utf8')
const row = id => `<li class="post-item"><a class="post-title" href="/topic/${id}">Topic ${id}</a></li>`
const html = rows => `<main class="wrap"><div class="main-panel"><ul class="post-list">${rows}</ul><div class="pagination-bar"><a href="?p=2">下一页</a></div></div></main>`

function fixture(t, path, rows = row(1)) {
  const { w } = makeDom(html(rows), 'https://linux.sb' + path)
  const requests = []
  w.fetch = async url => {
    requests.push(String(url))
    return { ok: true, status: 200, text: async () => html(row(2)) }
  }
  w.document.querySelector('ul').getBoundingClientRect = () => ({ top: 0, bottom: 100 })
  t.after(() => { w.LSB?.__core?.shutdown(); w.close() })
  return { w, requests, pagination: w.document.querySelector('.pagination-bar') }
}

for (const view of ['following', 'followers']) {
  for (const configFirst of [false, true]) {
    test(`${view} retains native pagination when config is assigned ${configFirst ? 'before' : 'after'} the base entry`, async t => {
      const s = fixture(t, `/index.php?sort=following&follow_view=${view}&follow_uid=1`, '<li class="post-item user-follow-user-item"><a href="/user/1">User</a></li>')
      const assign = () => s.w.eval('window.__sbInfiniteScrollConfig={enabled:true,autoLoad:true,mobileAutoLoad:false,triggerDistance:100}')
      if (configFirst) assign()
      s.w.eval(base)
      if (!configFirst) assign()
      s.w.eval(native)
      s.w.dispatchEvent(new s.w.Event('load'))
      s.w.dispatchEvent(new s.w.Event('scroll'))
      await tick(250)
      assert.equal(s.pagination.classList.contains('sb-infinite-scroll-pagination-hidden'), false)
      assert.equal(s.pagination.hasAttribute('aria-hidden'), false)
      assert.equal(s.requests.length, 0)
      assert.equal(s.w.document.querySelector('.infinite-scroll-trigger, .infinite-scroll-end'), null)
    })
  }
}

test('followed topics preserve native infinite loading and filters', async t => {
  const s = fixture(t, '/index.php?sort=following&follow_view=topics&follow_uid=1')
  s.w.eval(base)
  s.w.eval('window.__sbInfiniteScrollConfig={enabled:true,autoLoad:true}')
  s.w.eval(native)
  s.w.dispatchEvent(new s.w.Event('load'))
  s.w.dispatchEvent(new s.w.Event('scroll'))
  assert.ok(await until(() => s.w.document.querySelector('a[href="/topic/2"]')))
  assert.equal(new URL(s.requests[0]).search, '?sort=following&follow_view=topics&follow_uid=1&p=2')
})

test('native list ownership stays latched after configuration changes or list detachment', async t => {
  const s = fixture(t, '/')
  let api
  s.w.eval(base)
  s.w.LSB.register({ id: 'native-owner-test', version: '1.0.0', permissions: [] }, value => { api = value })
  assert.ok(await until(() => api))
  s.w.eval('window.__sbInfiniteScrollConfig={enabled:true,autoLoad:true}')
  s.w.eval(native)
  await tick()
  assert.equal(api.runtime.nativeListOwned?.(), true)
  s.w.__sbInfiniteScrollConfig.enabled = false
  s.w.document.querySelector('main').replaceChildren()
  s.w.history.pushState({}, '', '/topic/1')
  assert.equal(api.runtime.nativeListOwned?.(), true, 'configuration changes cannot release captured native closures')
})

test('late native initialization takes ownership from an already-bound skin loader', async t => {
  const s = fixture(t, '/')
  const release = installNativeListCompatibility(s.w)
  const skinCalls = []
  const panel = s.w.document.querySelector('.main-panel')
  const controller = createSkinHomeInfiniteController({
    window: s.w, document: s.w.document, getConfig: () => ({ shell: true }),
    request: async url => {
      skinCalls.push(url)
      return { ok: true, status: 200, text: html(row(3)) }
    },
    cacheKey: href => new URL(href).pathname + new URL(href).search,
    containsTopicPostContent: () => false,
    getScrollRoot: () => panel,
    nativeListOwned: () => nativeListOwned(s.w),
  })
  try {
    controller.sync()
    assert.equal(s.pagination.getAttribute('data-lsb-shell-inf'), '1')
    s.w.__sbInfiniteScrollConfig = { enabled: true, autoLoad: true }
    s.w.eval(native)
    assert.equal(nativeListOwned(s.w), true)
    controller.sync()
    assert.equal(s.pagination.hasAttribute('data-lsb-shell-inf'), false)
    assert.equal(s.pagination.classList.contains('sb-infinite-scroll-pagination-hidden'), true)
    assert.equal(s.pagination.getAttribute('aria-hidden'), 'true')
    panel.dispatchEvent(new s.w.Event('scroll'))
    await tick(120)
    assert.equal(skinCalls.length, 0)
  } finally {
    controller.unbind()
    release()
  }
})

test('native ownership survives core shutdown and reboot in the same document', async t => {
  const s = fixture(t, '/')
  let api
  s.w.eval(base)
  s.w.LSB.register({ id: 'native-owner-reboot', version: '1.0.0', permissions: [] }, value => { api = value })
  assert.ok(await until(() => api))
  s.w.__sbInfiniteScrollConfig = { enabled: true, autoLoad: true }
  s.w.eval(native)
  assert.equal(api.runtime.nativeListOwned(), true)
  s.w.LSB.__core.shutdown()
  s.w.LSB.__core.boot()
  assert.equal(api.runtime.nativeListOwned(), true)
  assert.equal(s.pagination.classList.contains('sb-infinite-scroll-pagination-hidden'), true)
})

test('configuration accessors restore on disposal and can be installed again', t => {
  const s = fixture(t, '/index.php?sort=following&follow_view=followers')
  const config = { enabled: true, autoLoad: false }
  s.w.__sbInfiniteScrollConfig = config
  const release = installNativeListCompatibility(s.w)
  assert.equal(s.w.__sbInfiniteScrollConfig.enabled, false)
  release()
  assert.equal(s.w.__sbInfiniteScrollConfig, config)
  const releaseAgain = installNativeListCompatibility(s.w)
  assert.equal(s.w.__sbInfiniteScrollConfig.enabled, false)
  releaseAgain()
  assert.equal(s.w.__sbInfiniteScrollConfig, config)
})

test('disabled infinite loading and an old hidden-class fixture do not lock a document', async t => {
  const s = fixture(t, '/')
  let api
  s.pagination.classList.add('sb-infinite-scroll-pagination-hidden')
  s.w.eval(base)
  s.w.LSB.register({ id: 'native-owner-disabled', version: '1.0.0', permissions: [] }, value => { api = value })
  assert.ok(await until(() => api))
  s.w.__sbInfiniteScrollConfig = { enabled: false }
  s.w.eval(native)
  assert.equal(api.runtime.nativeListOwned?.() ?? false, false)
})

function documentStartFixture(t, preload = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://linux.sb/',
    runScripts: 'outside-only',
  })
  const w = dom.window
  w.unsafeWindow = w
  w.requestAnimationFrame = fn => w.setTimeout(() => fn(Date.now()), 0)
  w.cancelAnimationFrame = id => w.clearTimeout(id)
  w.scrollTo = () => {}
  w.fetch = async url => ({ status: 200, ok: true, url: String(url), text: async () => '' })
  w.localStorage.setItem('lsb_base:__core:rate', JSON.stringify(10))
  w.localStorage.setItem('lsb_base:__core:urlPoll', JSON.stringify(0))
  for (const [k, v] of Object.entries(preload)) w.localStorage.setItem(k, JSON.stringify(v))
  w.document.body.remove()
  t.after(() => {
    if (!w.document.body && w.document.documentElement) w.document.documentElement.appendChild(w.document.createElement('body'))
    w.LSB?.__core?.shutdown()
    w.close()
  })
  return w
}

for (const [label, scripts] of [
  ['base then suite', [base, suite]],
  ['suite then base', [suite, base]],
  ['base then skin', [base, skin]],
  ['skin then base', [skin, base]],
]) {
  test(`fresh document-start prevents native infinite-scroll ownership (${label})`, async t => {
    const w = documentStartFixture(t)
    assert.equal(w.document.body, null)
    for (const code of scripts) w.eval(code)
    assert.equal(w.LSB.__core.plugins.has('skin'), true, 'skin must register before DOMContentLoaded')
    const body = w.document.createElement('body')
    body.innerHTML = html(row(1))
    w.document.documentElement.appendChild(body)
    w.eval('window.__sbInfiniteScrollConfig={enabled:true,autoLoad:true,mobileAutoLoad:false,triggerDistance:100}')
    w.eval(native)
    assert.equal(w.LSB.__core.site.nativeListOwned(), false)
    assert.equal(w.document.querySelector('.pagination-bar').classList.contains('sb-infinite-scroll-pagination-hidden'), false)
    w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }))
    w.dispatchEvent(new w.Event('load'))
    assert.ok(await until(() => w.LSB.info().plugins.find(p => p.id === 'skin')?.state === 'active'))
    assert.equal(w.LSB.__core.site.nativeListOwned(), false)
    assert.equal(w.LSB.errors().length, 0)
  })
}

test('document-start yields list ownership to native loader when skin is disabled or shell is off', async t => {
  for (const preload of [
    { 'lsb_base:__core:disabled:skin': true },
    { 'lsb_base:skin:__config': { shell: false } },
  ]) {
    const w = documentStartFixture(t, preload)
    w.eval(suite)
    w.eval(base)
    const body = w.document.createElement('body')
    body.innerHTML = html(row(1))
    w.document.documentElement.appendChild(body)
    w.eval('window.__sbInfiniteScrollConfig={enabled:true,autoLoad:true,mobileAutoLoad:false,triggerDistance:100}')
    w.eval(native)
    assert.equal(w.LSB.__core.site.nativeListOwned(), true)
  }
})
