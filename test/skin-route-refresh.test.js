import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { composeSkinSource } from '../scripts/build-skin.mjs'

const baseCode = readFileSync(new URL('../dist-dev/linuxsb-base.user.js', import.meta.url), 'utf8')
const skinCode = composeSkinSource()
const configKey = 'lsb_base:skin:__config'
const pause = () => new Promise((resolve) => setTimeout(resolve, 2))
const leftNavigation = readFileSync(new URL('./fixtures/site-2026-11-left-navigation.html', import.meta.url), 'utf8')

function pageHtml(type = 'home') {
  const rows = type === 'topic'
    ? `<h1 class="post-content-title">Route topic</h1><ul class="post-list topic-post-list">
        <li class="post-item post-entry" id="post-1" data-floor="1"><div class="post-meta"><a class="post-floor">#1</a></div><div class="post-content">First</div></li>
        <li class="post-item post-entry" id="post-2" data-floor="2" data-quote-threads-parent-floor="1"><div class="post-meta"><a class="post-floor">#2</a></div><div class="post-content">Second</div></li>
      </ul>`
    : '<ul class="post-list"><li class="post-item"><a class="post-title" href="/topic/1">Topic</a></li></ul><div class="pagination-bar"><a href="/?p=2">下一页</a></div>'
  return `<!doctype html><html><head><title>${type}</title>${type === 'topic' ? '<link rel="canonical" href="https://linux.sb/topic/1">' : ''}<meta name="csrf-token" content="test-token"></head><body>
    <div class="top"><a class="brand" href="/">LINUX SB</a><nav class="forum-nav"><a href="/forum/4">Technology</a></nav><a class="search-page-link" href="/search">Search</a></div>
    <main class="wrap"><div class="home-shell"><div class="main-panel">${rows}</div><aside class="sidebar"></aside></div></main>
    <span data-online-users-ids="7" hidden></span>
  </body></html>`
}

async function fixture(t, mode = 'legacy', path = '/', emptyStartupDirectory = false, responseHtml = pageHtml, holdRefreshTimers = false) {
  const html = pageHtml(path.startsWith('/topic/') ? 'topic' : 'home')
  const w = new JSDOM(emptyStartupDirectory ? html.replace('<nav class="forum-nav"><a href="/forum/4">Technology</a></nav>', '') : html,
    { url: `https://linux.sb${path}`, runScripts: 'outside-only', pretendToBeVisual: true }).window
  const nativeTitle = w.document.querySelector('h1.post-content-title')
  const frames = new Map()
  let nextFrame = 0
  const requests = []
  const refreshTimers = new Map()
  const nativeSetTimeout = w.setTimeout.bind(w)
  const nativeClearTimeout = w.clearTimeout.bind(w)
  let nextRefreshTimer = 900000
  if (holdRefreshTimers) {
    w.setTimeout = (fn, delay, ...args) => {
      if (delay < 25000) return nativeSetTimeout(fn, delay, ...args)
      const id = ++nextRefreshTimer
      refreshTimers.set(id, () => fn(...args))
      return id
    }
    w.clearTimeout = (id) => { if (!refreshTimers.delete(id)) nativeClearTimeout(id) }
  }
  w.unsafeWindow = w
  w.scrollTo = () => {}
  w.requestAnimationFrame = (fn) => { const id = ++nextFrame; frames.set(id, fn); return id }
  w.cancelAnimationFrame = (id) => frames.delete(id)
  Object.defineProperty(w, 'innerWidth', { configurable: true, value: 1440 })
  w.localStorage.setItem(configKey, JSON.stringify({ shell: true, uiMode: mode, topicSpa: true, fontFamily: 'system-ui', backgroundImageUrl: 'https://example.com/background.png' }))
  w.localStorage.setItem('lsb_base:__core:urlPoll', '0')
  w.fetch = async (href, init = {}) => {
    const url = new URL(href, w.location.href)
    requests.push({ path: url.pathname, init })
    return { ok: true, status: 200, url: url.href, text: async () => responseHtml(url.pathname.startsWith('/topic/') ? 'topic' : 'home') }
  }
  w.document.querySelector('ul.post-list').getBoundingClientRect = () => ({ top: 0, bottom: 100000 })
  t.after(() => { w.LSB?.disable('skin'); w.close() })
  w.eval(baseCode)
  if (emptyStartupDirectory) w.document.body.insertAdjacentHTML('beforeend', leftNavigation)
  w.eval(skinCode)
  async function until(fn) {
    const deadline = Date.now() + 1000
    while (!fn()) {
      if (Date.now() >= deadline) assert.fail('route condition did not settle')
      await pause()
    }
  }
  await until(() => !!w.document.getElementById('lsb-shell'))
  await pause()
  function frame() {
    const pending = [...frames.values()]
    frames.clear()
    for (const fn of pending) fn(w.performance.now())
  }
  async function navigate(path, onNotify) {
    const root = w.document.documentElement
    let notified = false
    const listener = () => { notified = true; onNotify?.() }
    w.addEventListener('popstate', listener, { once: true })
    const link = w.document.createElement('a')
    link.href = path
    w.document.querySelector('main').append(link)
    link.click()
    await until(() => w.location.pathname + w.location.search === path && root.dataset.lsbRoutePhase === 'committing')
    frame()
    assert.equal(notified, false, 'notify must wait for the second frame')
    frame()
    assert.equal(notified, true)
    assert.equal(root.hasAttribute('data-lsb-route-phase'), false)
  }
  return { w, frame, navigate, until, requests, nativeTitle,
    refresh() { const pending = [...refreshTimers.values()]; refreshTimers.clear(); for (const fn of pending) fn() },
  }
}

for (const mode of ['legacy', 'ios27']) {
  test(`${mode} fresh route roster avoids an extra homepage request and cached restoration refreshes immediately`, async (t) => {
    let homeIds = '7'
    const f = await fixture(t, mode, '/', false, (type) => pageHtml(type)
      .replace('data-online-users-ids="7"', `data-online-users-ids="${type === 'topic' ? '8' : homeIds}"`))
    const ids = () => f.w.document.querySelector('[data-online-users-ids]').dataset.onlineUsersIds
    const originalList = f.w.document.querySelector('ul.post-list')
    await f.navigate('/topic/1')
    await new Promise((resolve) => f.w.setTimeout(resolve, 0))
    await pause()
    assert.equal(ids(), '8', 'the route response supplies the roster before settlement')
    assert.deepEqual(f.requests.map((request) => request.path), ['/topic/1'], 'a fresh route must not immediately fetch the homepage again')
    homeIds = '9'
    await f.navigate('/')
    assert.equal(f.w.document.querySelector('ul.post-list'), originalList, 'the route restores its cached live list')
    await f.until(() => ids() === '9')
    assert.deepEqual(f.requests.map((request) => request.path), ['/topic/1', '/'], 'restoration still requests a fresh roster without waiting for the cooldown')
  })

  test(`${mode} a route without a roster still requests one immediately`, async (t) => {
    const f = await fixture(t, mode, '/', false, (type) => type === 'topic'
      ? pageHtml(type).replace('<span data-online-users-ids="7" hidden></span>', '')
      : pageHtml(type).replace('data-online-users-ids="7"', 'data-online-users-ids="9"'))
    await f.navigate('/topic/1')
    await f.until(() => f.w.document.querySelector('[data-online-users-ids]').dataset.onlineUsersIds === '9')
    assert.deepEqual(f.requests.map((request) => request.path), ['/topic/1', '/'])
  })

  test(`${mode} detached homepage refresh updates the roster and restored list with one request`, async (t) => {
    let homeTitle = 'Original list'
    const f = await fixture(t, mode, '/', false, (type) => type === 'topic' ? pageHtml(type)
      : pageHtml(type).replace('>Topic</a>', `>${homeTitle}</a>`).replace('data-online-users-ids="7"', 'data-online-users-ids="9"'), true)
    await f.navigate('/topic/1')
    homeTitle = 'Refreshed list'
    f.refresh()
    await f.until(() => f.w.document.querySelector('[data-online-users-ids]').dataset.onlineUsersIds === '9')
    assert.deepEqual(f.requests.map((request) => request.path), ['/topic/1', '/'])
    await f.navigate('/')
    assert.equal(f.w.document.querySelector('.post-title').textContent, 'Refreshed list')
  })

  for (const path of ['/', '/topic/1']) {
    test(`${mode} recovers the late native left directory on ${path} and retains it after routing`, async (t) => {
      const { w, navigate } = await fixture(t, mode, path, true)
      const selector = mode === 'legacy' ? '[data-lsb-shell-section="boards"] a' : '[data-canvas-navigation-link]'
      const boards = () => [...w.document.querySelectorAll(selector)]
        .filter((link) => /^\/forum\//.test(link.getAttribute('href')))
        .map((link) => ({ href: link.getAttribute('href'), label: (link.querySelector('.lsb-shell-link-label') || link).textContent }))
      const expected = [{ href: '/forum/1', label: '错误地方' }, { href: '/forum/10', label: '大禹治水' }]
      assert.deepEqual(boards(), expected)
      const following = mode === 'legacy' ? '[data-lsb-shell-section="home"] a[href="/index.php?sort=following"]'
        : '[data-canvas-navigation-link][href="/index.php?sort=following"]'
      assert.equal(w.document.querySelector(following)?.textContent, '我的关注')
      assert.ok(w.document.querySelector('.forum-enhancements-left-fixed').classList.contains('lsb-native-left-hidden'))
      await navigate(path === '/' ? '/topic/1' : '/')
      assert.deepEqual(boards(), expected)
      assert.equal(w.document.querySelector(following)?.textContent, '我的关注')
    })
  }

  test(`${mode} direct topic keeps its native heading in the body, not the topbar`, async (t) => {
    const { w, nativeTitle } = await fixture(t, mode, '/topic/1')
    const label = w.document.querySelector(mode === 'legacy' ? '[data-lsb-shell-where]' : '[data-canvas-status-title]')
    assert.equal(label.textContent, 'LINUX SB')
    assert.equal(w.document.querySelector('main h1.post-content-title'), nativeTitle)
    assert.equal(nativeTitle.textContent, 'Route topic')
    assert.equal(w.document.querySelectorAll('h1.post-content-title').length, 1)
    assert.equal(w.document.title, 'topic')
  })

  test(`${mode} stable route notify skips whole-shell chrome checks and media reapplication`, async (t) => {
    const f = await fixture(t, mode)
    const { w } = f
    let notifying = false
    let wholeShellScans = 0
    let fontWrites = 0
    const shell = w.document.getElementById('lsb-shell')
    const image = w.document.querySelector('[data-lsb-shell-image]')
    assert.ok(image, 'the route starts with an active background image')
    const query = shell.querySelectorAll
    shell.querySelectorAll = function (selector) {
      if (notifying && selector.startsWith('[data-lsb-shell-window')) wholeShellScans++
      return query.call(this, selector)
    }
    const setProperty = w.document.documentElement.style.setProperty
    w.document.documentElement.style.setProperty = function (name, ...args) {
      if (notifying && name === '--lsb-shell-font-family') fontWrites++
      return setProperty.call(this, name, ...args)
    }
    await f.navigate('/topic/1', () => { notifying = true })
    assert.equal(fontWrites, 0, 'unchanged route media must not reapply the font')
    assert.equal(wholeShellScans, 0, 'the committed shell does not need another window-chrome scan')
    assert.equal(w.document.getElementById('lsb-shell'), shell)
    assert.equal(w.document.querySelector('[data-lsb-shell-image]'), image)
    assert.equal(w.document.documentElement.style.getPropertyValue('--lsb-shell-font-family'), 'system-ui')
    assert.equal(shell.getAttribute('data-lsb-canvas-shell') === 'true', mode === 'ios27')
  })
}

test('legacy notify adopts synchronous native replacements and refreshes live plugin entries', async (t) => {
  const f = await fixture(t)
  const { w } = f
  let form, card, extra, theme
  let clicks = 0
  let submitted = 0
  await f.navigate('/forum/4', () => {
    const top = w.document.querySelector('.top')
    form = w.document.createElement('form')
    form.className = 'search-form'
    form.method = 'post'
    form.innerHTML = '<input name="q" value="native-query"><input name="_csrf" value="native-token">'
    form.addEventListener('submit', (event) => { event.preventDefault(); submitted++ })
    extra = w.document.createElement('a')
    extra.className = 'plugin-top-menu-link'
    extra.href = '/ordinary-tool'
    extra.textContent = 'Ordinary tool'
    extra.addEventListener('click', (event) => { event.preventDefault(); clicks++ })
    theme = w.document.createElement('button')
    theme.setAttribute('data-themes-mode-toggle', '')
    top.append(form, extra, theme)
    card = w.document.createElement('section')
    card.className = 'sidebar-card daily-hot-topics-card'
    card.innerHTML = '<button type="button">Native hot topic</button>'
    card.firstChild.addEventListener('click', () => { clicks++ })
    w.document.querySelector('aside.sidebar').append(card)
    w.LSB.register({ id: 'reading-center', name: 'Reading', version: '1.0.0', permissions: ['events'] }, (api) => {
      api.handle('reading-center:open', () => { clicks++; return true })
    })
  })
  const shell = w.document.getElementById('lsb-shell')
  assert.ok(shell.querySelector('.lsb-shell-search-host').contains(form))
  assert.ok(shell.querySelector('[data-lsb-shell-extras]').contains(extra))
  assert.ok(shell.querySelector('[data-lsb-shell-theme]').contains(theme))
  assert.ok(shell.querySelector('[data-lsb-shell-site]').contains(card))
  assert.equal(form.elements.q.value, 'native-query')
  assert.equal(form.elements._csrf.value, 'native-token')
  form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }))
  extra.click()
  card.firstChild.click()
  assert.equal(submitted, 1)
  assert.equal(clicks, 2)
  const feature = shell.querySelector('[data-lsb-plugin-feature="reading-center"]')
  assert.ok(feature, 'a plugin activated during notify must appear in the committed tools')
  feature.click()
  await f.until(() => clicks === 3)
})

test('legacy notify refreshes new page markers, navigation, aside context and native threads', async (t) => {
  const f = await fixture(t)
  const { w } = f
  const snapshotContexts = []
  w.LSB.register({ id: 'route-context', name: 'Route context', version: '1.0.0', permissions: ['ui', 'events'] }, (api) => {
    api.ui.shellAsideView({ id: 'route-context', label: 'Route context', visible: (context) => context.page.type === 'topic', render: (host, context) => {
      snapshotContexts.push(context.snapshot.page.type)
      host.textContent = context.page.type
    } })
  })
  let controlClicks = 0
  let committed = 0
  w.document.addEventListener('lsb:route-committed', (event) => {
    committed++
    assert.equal(event.detail.href, w.location.href)
    const control = w.document.querySelector('[data-native-control]')
    control?.addEventListener('click', () => { controlClicks++ })
  })
  await f.navigate('/topic/1', () => {
    const control = w.document.createElement('button')
    control.setAttribute('data-native-control', '')
    w.document.querySelector('main').append(control)
  })
  const shell = w.document.getElementById('lsb-shell')
  assert.equal(shell.querySelector('[data-lsb-shell-where]').textContent, 'LINUX SB')
  assert.equal(w.document.querySelector('main h1.post-content-title').textContent, 'Route topic')
  assert.equal(w.document.title, 'topic')
  assert.equal(w.document.documentElement.classList.contains('lsb-skin-shell-topic'), true)
  assert.equal(shell.querySelector('#lsb-shell-timeline').hidden, false)
  assert.equal(w.document.querySelector('[data-floor="2"] .quote-threads-reference').textContent, '回复 #1')
  assert.deepEqual(snapshotContexts, ['topic'])
  assert.equal(committed, 1)
  w.document.querySelector('[data-native-control]').click()
  assert.equal(controlClicks, 1)
  await f.navigate('/forum/4')
  assert.equal(shell.querySelector('[data-lsb-shell-where]').textContent, 'Technology')
  assert.equal(shell.querySelector('#lsb-shell-timeline').hidden, true)
  assert.equal(shell.querySelector('[data-lsb-shell-section="boards"] a.is-active').getAttribute('href'), '/forum/4')
  assert.equal(shell.querySelector('[data-lsb-shell-aside-pane="route-context"]'), null)
  assert.equal(committed, 2)
})

test('notify preserves asynchronous sidebar adoption and homepage infinite-scroll binding', async (t) => {
  const f = await fixture(t)
  const { w } = f
  await f.navigate('/forum/4')
  await f.navigate('/')
  assert.ok(w.document.querySelector('.pagination-bar').hasAttribute('data-lsb-shell-inf'))
  const late = w.document.createElement('section')
  late.className = 'sidebar-card stats-card'
  late.textContent = 'Late native statistics'
  w.document.querySelector('aside.sidebar').append(late)
  await f.until(() => w.document.querySelector('[data-lsb-shell-site]').contains(late))
  assert.ok(w.document.querySelector('.pagination-bar').classList.contains('sb-infinite-scroll-pagination-hidden'))
})

test('legacy notify rebinds the scroll bridge when native chrome replaces the home panel', async (t) => {
  const f = await fixture(t)
  const { w } = f
  await f.navigate('/forum/4')
  let previous, replacement
  await f.navigate('/', () => {
    previous = w.document.querySelector('.main-panel')
    replacement = previous.cloneNode(true)
    previous.replaceWith(replacement)
    replacement.getBoundingClientRect = () => ({ top: 0, bottom: 100000 })
  })
  w.scrollTo(0, 120)
  assert.equal(replacement.scrollTop, 120, 'native scroll APIs must target the new homepage panel')
  assert.equal(previous.scrollTop, 0)
})

for (const change of ['removed', 'moved', 'replaced']) {
  test(`legacy notify retains full-fill recovery when the committed shell is ${change}`, async (t) => {
    const f = await fixture(t)
    const { w } = f
    const shell = w.document.getElementById('lsb-shell')
    await f.navigate('/forum/4', () => {
      if (change === 'removed') shell.remove()
      else if (change === 'moved') {
        const wrapper = w.document.createElement('div')
        w.document.body.append(wrapper)
        wrapper.append(shell)
      } else shell.replaceWith(shell.cloneNode(true))
    })
    const current = w.document.getElementById('lsb-shell')
    assert.ok(current)
    assert.equal(current.parentNode, w.document.body)
    assert.equal(current.getAttribute('data-lsb-canvas-shell') === 'true', false)
    assert.equal(w.document.documentElement.classList.contains('lsb-skin-shell-on'), true)
    assert.ok(current.querySelector('[data-lsb-shell-section="boards"]'))
  })
}
