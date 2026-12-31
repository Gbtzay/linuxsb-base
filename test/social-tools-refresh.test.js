import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../plugins/social-tools.user.js', import.meta.url), 'utf8')
const listing = (id) => `<li class="post-item">
  <div class="post-avatar"><a class="avatar-profile-link" href="/user/${id}"></a></div>
  <div class="post-meta"><a href="/user/${id}">Author ${id}</a><a href="/user/99">Last responder</a></div>
  <a class="post-title" href="/topic/${id}">Filter ${id}</a>
</li>`

test('route refresh resolves each author row once and retains account-scoped actions and folds', (t) => {
  const dom = new JSDOM('<ul>' + [2, 3, 4].map(listing).join('') + '</ul>', {
    url: 'https://linux.sb/', runScripts: 'outside-only',
  })
  const w = dom.window, doc = w.document, handlers = new Map(), watches = new Map()
  const store = new Map([['note:1:2', 'private account one'], ['note:3:2', 'private account three']])
  const config = { notes: true, keywords: '', bodies: false }
  const api = {
    me: { uid: '1' },
    config: () => config,
    store: { get: (key, fallback) => store.get(key) ?? fallback },
    on: (name, cb) => handlers.set(name, cb),
    onDispose() {},
    ui: { configTab() {}, style() {} },
    dom: { each: (selector, cb) => watches.set(selector, cb) },
  }
  t.after(() => w.close())
  w.eval(script)
  w.LSB_PLUGINS[0].setup(api)
  const buttons = () => [...doc.querySelectorAll('.lsb-social-note')]
  const refresh = () => handlers.get('route:changed')()
  const configure = () => handlers.get('config:changed:social-tools')()
  assert.equal(buttons().length, 3)
  assert.match(buttons()[0].textContent, /account one/)
  const first = buttons()[0]
  const select = w.Element.prototype.querySelectorAll
  const queryDoc = w.Document.prototype.querySelectorAll
  let rowLookups = 0, foldScans = 0, authorScans = 0
  w.Element.prototype.querySelectorAll = function (selector) {
    if (this.matches('li.post-item') && selector === '.post-meta a[href]') rowLookups++
    return select.call(this, selector)
  }
  w.Document.prototype.querySelectorAll = function (selector) {
    if (selector.startsWith('.post-content,')) foldScans++
    if (selector.startsWith('.post-author[href],')) authorScans++
    return queryDoc.call(this, selector)
  }
  refresh()
  assert.equal(rowLookups, 3)
  assert.equal(authorScans, 1)
  assert.equal(foldScans, 0)
  assert.equal(buttons()[0], first)
  assert.ok(buttons().every(btn => btn.parentElement.matches('.post-meta')))
  assert.deepEqual(buttons().map(btn => btn.previousElementSibling.textContent), ['Author 2', 'Author 3', 'Author 4'])

  api.me = { uid: '3' }
  refresh()
  assert.equal(buttons().length, 2)
  assert.equal(buttons()[0], first)
  assert.doesNotMatch(first.textContent, /account one/)
  assert.match(first.textContent, /account three/)
  doc.querySelector('ul').insertAdjacentHTML('beforeend', listing(5))
  const [authorWatch] = watches
  doc.querySelector('li:last-child').querySelectorAll(authorWatch[0]).forEach(authorWatch[1])
  assert.equal(buttons().length, 3)
  assert.equal(buttons()[2].previousElementSibling.textContent, 'Author 5')

  config.notes = false
  authorScans = 0
  config.keywords = 'filter'
  configure()
  assert.equal(authorScans, 0)
  assert.equal(buttons().length, 0)
  const title = doc.querySelector('.post-title')
  assert.ok(title.classList.contains('lsb-social-collapsed'))
  const toggle = title.previousElementSibling
  toggle.click()
  assert.ok(!title.classList.contains('lsb-social-collapsed'))
  refresh()
  assert.ok(title.classList.contains('lsb-social-collapsed'))
  config.keywords = ''
  configure()
  assert.equal(doc.querySelectorAll('.lsb-social-collapsed, .lsb-social-button').length, 0)
})
