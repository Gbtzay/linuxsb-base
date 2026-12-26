import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

function load(t, id, html, config, extra = {}) {
  const dom = new JSDOM(html, { url: 'https://linux.sb/topic/1', runScripts: 'outside-only' })
  const { window } = dom, handlers = new Map(), services = new Map(), data = new Map(), disposers = []
  let render
  window.eval(readFileSync(new URL('../plugins/' + id + '.user.js', import.meta.url), 'utf8'))
  const api = {
    me: { uid: '1' }, config: () => ({ ...config }),
    on: (name, fn) => handlers.set(name, fn), onDispose: (fn) => disposers.push(fn),
    handle: (name, fn) => services.set(name, fn),
    store: { get: (key, fallback) => data.get(key) ?? fallback, set: (key, value) => data.set(key, value), del: (key) => data.delete(key) },
    ui: { configTab: (spec) => { render = spec.render }, style() {}, toast() {}, confirm: async () => true },
    dom: { each() {} }, ...extra,
  }
  window.LSB_PLUGINS[0].setup(api)
  t.after(() => { disposers.forEach((fn) => fn()); window.close() })
  return { window, doc: window.document, api, handlers, services, data, render: (host) => render?.(host) }
}

test('notes stay within the active account and keyword folds are reversible', (t) => {
  const { window, doc, api, handlers, data } = load(t, 'social-tools',
    '<li class="post-item"><a class="post-author" href="/user/2">Author</a><a class="post-title" href="/topic/1">Spoilers ahead</a></li>',
    { notes: true, keywords: 'spoilers', bodies: false })
  window.prompt = () => '<b>private</b>'
  const authorNote = doc.querySelector('.post-author + button')
  authorNote.click()
  assert.equal(data.get('note:1:2'), '<b>private</b>')
  assert.match(authorNote.textContent, /<b>private<\/b>/)
  assert.equal(authorNote.querySelector('b'), null)
  api.me = { uid: '9' }; handlers.get('route:changed')()
  assert.doesNotMatch(authorNote.textContent, /private/)
  const title = doc.querySelector('.post-title')
  assert.ok(title.classList.contains('lsb-social-collapsed'))
  title.previousElementSibling.click()
  assert.equal(title.classList.contains('lsb-social-collapsed'), false)
})

test('reply template replaces the selection, dispatches input and never submits', (t) => {
  const { window, doc } = load(t, 'editor-tools', '<form><textarea name="body">AxxxB</textarea></form>',
    { templates: 'Hello\\nworld', shortcut: true })
  const field = doc.querySelector('textarea')
  let inputs = 0, submits = 0
  field.addEventListener('input', () => inputs++)
  field.form.addEventListener('submit', (event) => { event.preventDefault(); submits++ })
  field.setSelectionRange(1, 4)
  field.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'KeyT', ctrlKey: true, altKey: true, bubbles: true }))
  assert.equal(doc.querySelector('select').hidden, false)
  doc.querySelector('.lsb-editor-templates button:last-child').click()
  assert.equal(field.value, 'AHello\nworldB')
  assert.equal(inputs, 1)
  assert.equal(submits, 0)
})

test('monitor notices newly saved keywords and partial retries do not duplicate inbox entries', async (t) => {
  const config = { forums: '5,7', keywords: '' }
  let retry = false, calls = []
  const { api, doc, render, handlers, services, data } = load(t, 'forum-watch', '<div id="host"></div>', config, {
    tabs: { post() {}, on() {} },
    election: () => ({ role: 'follower', isLeader: false, state: () => ({}) }),
    routes: { forum: (id) => id, topic: (id) => '/topic/' + id },
    net: { doc: async (id) => {
      calls.push(id)
      if (id === 7 && !retry) throw Error('retry')
      return { id }
    } },
    parse: { list: () => [{ id: 42, title: 'Matching Test' }] },
    util: { esc: (text) => String(text) }, log() {},
  })
  const monitor = services.get('forum-watch:debug')()
  await monitor.tick()
  assert.deepEqual(calls, [])
  render(doc.querySelector('#host'))
  config.keywords = 'matching'
  handlers.get('config:changed:forum-watch')()
  await monitor.tick()
  assert.deepEqual(calls, [5, 7])
  assert.match(monitor.lastError(), /retry/)
  assert.equal(monitor.hits().length, 1)
  retry = true
  await monitor.tick()
  assert.equal(monitor.lastError(), null)
  assert.equal(monitor.hits().length, 1)
  const clear = doc.querySelector('#host button:last-child')
  await clear.onclick()
  assert.equal(data.get('inbox').hits.length, 0)
  assert.equal(Object.keys(data.get('inbox').seen).length, 2)
})

test('held topic hides until observed reply count grows, and can be untracked', async (t) => {
  let replies = 5, decorate, render
  const { doc, handlers } = load(t, 'reading-center',
    '<ul><li class="post-item"><h3 class="post-title-row"><a class="post-title" href="/topic/2">Topic</a></h3></li></ul><div id="host"></div>', {}, {
      page: { type: 'home' }, sel: { listItems: 'li.post-item' },
      util: { esc: (value) => String(value) }, hasHandler: () => false,
      routes: { topic: (id) => '/topic/' + id },
      parse: { listItem: () => ({ id: 2, title: 'Topic', replies }) },
      store: { get(key, fallback) { return this.values?.get(key) ?? fallback }, set(key, value) { (this.values ||= new Map()).set(key, value) }, watch() {} },
      ui: { style() {}, tab(spec) { render = spec.render } },
      dom: { each(_selector, fn) { decorate = fn }, items: () => [] },
    })
  const row = doc.querySelector('li')
  decorate(row)
  row.querySelector('[data-reading-hold]').click()
  assert.ok(row.classList.contains('lsb-reading-held'))
  render(doc.querySelector('#host'))
  doc.querySelector('[data-reading-tab="held"]').click()
  assert.ok(doc.querySelector('[data-reading-topic="2"]'))
  replies = 4
  handlers.get('live-feed:list-row-updated')({ id: 2 })
  assert.ok(row.classList.contains('lsb-reading-held'))
  replies = 7
  handlers.get('live-feed:list-row-updated')({ id: 2 })
  assert.equal(row.classList.contains('lsb-reading-held'), false)
  doc.querySelector('[data-reading-unhold]').click()
  assert.equal(doc.querySelector('[data-reading-topic="2"]'), null)
})

test('real forum list shows a single note beside the author and none in avatar', (t) => {
  const home = readFileSync(new URL('./fixtures/home.html', import.meta.url), 'utf8')
  const { doc, window, data } = load(t, 'social-tools', home, { notes: true, keywords: '', bodies: false }, { me: { uid: '5372' } })
  const row = doc.querySelector('.post-item')
  assert.equal(row.querySelectorAll('.lsb-social-note').length, 1)
  assert.equal(row.querySelectorAll('.post-avatar .lsb-social-note').length, 0)
  const btn = row.querySelector('.post-meta .lsb-social-note')
  assert.ok(btn)
  assert.equal(btn.previousElementSibling.getAttribute('href'), '/user/2093')
  window.prompt = () => 'private note'
  btn.click()
  assert.equal(data.get('note:5372:2093'), 'private note')
  assert.match(btn.textContent, /private note/)
  assert.equal(row.querySelectorAll('.lsb-social-note').length, 1)
})
test('avatar-only list rows place the note in metadata, not the avatar box', (t) => {
  const { doc } = load(t, 'social-tools', '<li class="post-item"><div class="post-avatar"><a class="avatar-profile-link" href="/user/9"><img></a></div><div class="post-body"><div class="post-meta"><span>time</span></div></div></li>', {notes:true})
  assert.equal(doc.querySelectorAll('.post-avatar .lsb-social-note').length,0)
  assert.equal(doc.querySelectorAll('.post-meta .lsb-social-note').length,1)
})

test('absolute same-origin profile links also render a single note and account changes remove self notes', (t) => {
  const { doc, api, handlers } = load(t,'social-tools','<li class="post-item"><div class="post-avatar"><a class="avatar-profile-link" href="/user/9">avatar</a></div><div class="post-meta"><a href="https://linux.sb/user/9">Name</a><a href="/user/10">Last responder</a></div></li>',{notes:true})
  assert.equal(doc.querySelectorAll('.lsb-social-note').length,1)
  assert.equal(doc.querySelector('.lsb-social-note').previousElementSibling.textContent,'Name')
  api.me={uid:'9'};handlers.get('route:changed')()
  assert.equal(doc.querySelectorAll('.lsb-social-note').length,0)
})
