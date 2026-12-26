import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { createSkinNativeEnhancementsController } from '../plugins/skin/native-enhancements-controller.js'
import { createSkinSpaDocumentController } from '../plugins/skin/spa-document.js'

function replyHtml(floor, parent = '', content = 'Reply') {
  return `<li class="post-item post-entry" id="post-${100 + floor}" data-floor="${floor}"${parent ? ` data-quote-threads-parent-floor="${parent}"` : ''}>
    <div class="post-meta"><a class="post-floor" href="/topic/1?floor=${floor}">#${floor}</a></div>
    <div class="post-content"><p>${content}</p><button type="button" data-native-action>React</button></div>
  </li>`
}

function makeThread(t, html = [replyHtml(1), ...[2, 3, 4, 5, 6, 7].map((floor) => replyHtml(floor, '1')), replyHtml(8)].join('')) {
  const dom = new JSDOM(`<ul class="post-list topic-post-list">${html}</ul>`, { url: 'https://linux.sb/topic/1' })
  const { window } = dom
  const controller = createSkinNativeEnhancementsController({
    window,
    document: window.document,
    topicUrl(url) {
      const parsed = new window.URL(url, window.location.href)
      return /^\/topic\/\d+$/.test(parsed.pathname) ? parsed : null
    },
    startOnline() {},
  })
  t.after(() => { controller.clear(); window.close() })
  const list = window.document.querySelector('ul')
  const row = (floor) => list.querySelector(`:scope > [data-floor="${floor}"]`)
  controller.refresh()
  return { window, controller, list, row }
}

function watchMutations(window, list) {
  const observer = new window.MutationObserver(() => {})
  observer.observe(list, { childList: true, subtree: true, attributes: true, characterData: true })
  return observer
}

function groupedReplies(count) {
  return Array.from({ length: count }, (_, index) => {
    const floor = index + 1
    const root = Math.floor(index / 10) * 10 + 1
    return replyHtml(floor, floor === root ? '' : String(root))
  }).join('')
}

async function until(predicate) {
  const deadline = Date.now() + 500
  while (!predicate()) {
    if (Date.now() >= deadline) return false
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
  return true
}

test('unchanged native thread refresh preserves controls, focus and rows without DOM writes', (t) => {
  const { window, controller, list, row } = makeThread(t)
  const button = list.querySelector('[data-quote-threads-toggle]')
  const reference = row(2).querySelector('.quote-threads-reference')
  const rows = [...list.querySelectorAll(':scope > li.post-item.post-entry')]
  button.focus()
  const observer = watchMutations(window, list)

  controller.refresh()
  controller.refresh()

  assert.equal(observer.takeRecords().length, 0, 'an unchanged refresh must not rewrite the discussion tree')
  assert.equal(list.querySelector('[data-quote-threads-toggle]'), button)
  assert.equal(row(2).querySelector('.quote-threads-reference'), reference)
  assert.equal(window.document.activeElement, button)
  assert.deepEqual([...list.querySelectorAll(':scope > li.post-item.post-entry')], rows)
  observer.disconnect()
})

test('unchanged observed thread refresh avoids rescanning every reply', (t) => {
  const { controller, list } = makeThread(t)
  let reads = 0
  for (const node of [list, ...list.querySelectorAll(':scope > li.post-item.post-entry')]) {
    for (const method of ['querySelector', 'querySelectorAll']) {
      const query = node[method]
      node[method] = function (...args) { reads += 1; return query.apply(this, args) }
    }
  }
  controller.refresh()
  controller.refresh()
  assert.equal(reads, 0, 'an observer with no pending mutations can skip the row snapshot scan')
})

test('unconsumed and restored external changes do not rewrite the discussion tree', (t) => {
  const { window, controller, list, row } = makeThread(t)
  row(2).classList.add('native-reaction-pending')
  row(3).classList.add('post-highlight')
  row(3).classList.remove('post-highlight')
  row(4).querySelector('.post-meta').append(window.document.createElement('span'))
  const observer = watchMutations(window, list)
  const reference = row(2).querySelector('.quote-threads-reference')
  controller.refresh()
  assert.equal(observer.takeRecords().length, 0, 'an unrelated native change must not trigger discussion rewrites')
  assert.equal(row(2).querySelector('.quote-threads-reference'), reference)
  observer.disconnect()
})

test('unchanged refresh also skips native lists with a single row or without MutationObserver', (t) => {
  for (const html of [replyHtml(1), replyHtml(1) + replyHtml(2, '1')]) {
    const { window, controller, list } = makeThread(t, html)
    controller.clear()
    const MutationObserver = window.MutationObserver
    window.MutationObserver = undefined
    controller.refresh()
    const observer = watchMutations({ MutationObserver }, list)
    controller.refresh()
    assert.equal(observer.takeRecords().length, 0)
    observer.disconnect()
  }
})

test('same-task native reply additions, removals and replacements invalidate the tree', (t) => {
  const { controller, list, row } = makeThread(t)
  list.insertAdjacentHTML('beforeend', replyHtml(9, '1'))
  controller.refresh()
  assert.equal(row(9).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  assert.equal(row(9).classList.contains('quote-threads-is-collapsed'), true)

  row(2).insertAdjacentHTML('beforebegin', replyHtml(2, '8'))
  row(2).nextElementSibling.remove()
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #8')
  assert.equal(row(8).nextElementSibling, row(2))

  row(1).remove()
  controller.refresh()
  assert.equal(row(3).classList.contains('quote-threads-cross-page'), true)
  assert.equal(list.querySelector('[data-quote-threads-toggle="1"]'), null)
})

test('removing replies down to a single row clears stale collapsed thread state', (t) => {
  const { controller, list, row } = makeThread(t)
  const survivor = row(7)
  assert.equal(survivor.classList.contains('quote-threads-is-collapsed'), true)
  for (const reply of list.querySelectorAll(':scope > li.post-item.post-entry')) if (reply !== survivor) reply.remove()
  controller.refresh()
  assert.equal(survivor.classList.contains('quote-threads-is-collapsed'), false)
  assert.equal(survivor.classList.contains('quote-threads-cross-page'), true)
  assert.equal(survivor.querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  assert.equal(list.querySelector('[data-quote-threads-toggle]'), null)
})

test('same-task reorder invalidates branch grouping while retaining native row listeners', (t) => {
  const { controller, list, row } = makeThread(t)
  let clicks = 0
  row(2).querySelector('[data-native-action]').addEventListener('click', () => { clicks += 1 })
  list.prepend(row(3))
  controller.refresh()
  assert.equal(list.firstElementChild, row(1))
  assert.equal(row(1).nextElementSibling, row(3))
  row(2).querySelector('[data-native-action]').click()
  assert.equal(clicks, 1)
})

test('same-task floor, parent and expanded changes update references and collapse state', (t) => {
  const { controller, list, row } = makeThread(t)
  row(2).dataset.quoteThreadsParentFloor = '8'
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #8')
  assert.equal(row(8).nextElementSibling, row(2))

  row(8).dataset.floor = '10'
  controller.refresh()
  assert.equal(row(2).classList.contains('quote-threads-cross-page'), true)

  row(1).dataset.quoteThreadsExpanded = '1'
  controller.refresh()
  assert.equal(list.querySelector('[data-quote-threads-toggle="1"]')?.getAttribute('aria-expanded'), 'true')
  assert.equal(row(7).classList.contains('quote-threads-is-collapsed'), false)
})

test('same-task content quote text and href changes update inferred parents and normalized links', (t) => {
  const { controller, list, row } = makeThread(t, replyHtml(1) + replyHtml(2, '', '@author #1 reply') + replyHtml(3))
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  row(2).querySelector('.post-content p').firstChild.data = '@author #3 edited'
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #3')
  assert.equal(row(3).nextElementSibling, row(2))

  row(2).querySelector('.post-content p').innerHTML = '<a href="/topic/1?floor=1">quote</a>'
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  const link = row(2).querySelector('.post-content a')
  assert.equal(link.getAttribute('href'), 'https://linux.sb/topic/1?replyid=101')
  link.setAttribute('href', '/topic/1?floor=3&p=2')
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #3')
  assert.equal(link.getAttribute('href'), 'https://linux.sb/topic/1?replyid=103')

  const observer = watchMutations(row(2).ownerDocument.defaultView, list)
  controller.refresh()
  assert.equal(observer.takeRecords().length, 0, 'normalized links must be included in the completed snapshot')
  observer.disconnect()
})

test('native reply observer handles new replies and relevant edits without a refresh call', async (t) => {
  const { controller, list, row } = makeThread(t)
  list.insertAdjacentHTML('beforeend', replyHtml(9, '1'))
  assert.equal(await until(() => !!row(9).querySelector('.quote-threads-reference')), true)
  row(9).dataset.quoteThreadsParentFloor = '8'
  assert.equal(await until(() => row(9).querySelector('.quote-threads-reference')?.textContent === '回复 #8'), true)
  const reference = row(9).querySelector('.quote-threads-reference')
  controller.refresh()
  assert.equal(row(9).querySelector('.quote-threads-reference'), reference)
})

test('collapse clicks update once and later refreshes preserve the expanded control', (t) => {
  const { window, controller, list, row } = makeThread(t)
  list.querySelector('[data-quote-threads-toggle]').click()
  assert.equal(row(1).dataset.quoteThreadsExpanded, '1')
  assert.equal(row(7).classList.contains('quote-threads-is-collapsed'), false)
  const button = list.querySelector('[data-quote-threads-toggle]')
  const observer = watchMutations(window, list)
  controller.refresh()
  assert.equal(observer.takeRecords().length, 0)
  assert.equal(list.querySelector('[data-quote-threads-toggle]'), button)
  observer.disconnect()
  button.click()
  assert.equal(row(7).classList.contains('quote-threads-is-collapsed'), true)
})

test('expanding and collapsing a discussion retains the focused toggle button', (t) => {
  const { window, list, row } = makeThread(t, groupedReplies(20))
  const button = list.querySelector('[data-quote-threads-toggle="1"]')
  const toggleRow = button.parentElement
  button.focus()

  button.click()

  assert.equal(list.querySelector('[data-quote-threads-toggle="1"]'), button)
  assert.equal(button.parentElement, toggleRow)
  assert.equal(window.document.activeElement, button)
  assert.equal(button.getAttribute('aria-expanded'), 'true')
  assert.equal(row(10).classList.contains('quote-threads-is-collapsed'), false)
  assert.equal(row(10).classList.contains('quote-threads-thread-end'), true)
  assert.equal(row(5).classList.contains('quote-threads-thread-end'), false)

  button.click()

  assert.equal(window.document.activeElement, button)
  assert.equal(button.getAttribute('aria-expanded'), 'false')
  assert.equal(row(10).classList.contains('quote-threads-is-collapsed'), true)
  assert.equal(row(10).classList.contains('quote-threads-thread-end'), false)
  assert.equal(row(5).classList.contains('quote-threads-thread-end'), true)
})

for (const count of [100, 1000]) {
  test(`toggling one discussion performs bounded work without scanning ${count} replies`, (t) => {
    const { window, controller, list } = makeThread(t, groupedReplies(count))
    const button = list.querySelector('[data-quote-threads-toggle="1"]')
    const unrelated = list.querySelector('[data-quote-threads-toggle="11"]')
    let reads = 0
    for (const node of [list, ...list.querySelectorAll(':scope > li.post-item.post-entry')]) {
      for (const method of ['querySelector', 'querySelectorAll']) {
        const query = node[method]
        node[method] = function (...args) { reads += 1; return query.apply(this, args) }
      }
    }
    const observer = watchMutations(window, list)

    button.click()
    controller.refresh()

    assert.equal(reads, 0, 'a click and unchanged refresh must use the retained branch without scanning replies')
    const records = observer.takeRecords()
    assert.ok(records.length <= 20, `one ten-reply branch produced ${records.length} mutations`)
    assert.ok(records.every(record => {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
      if (button.contains(target) || target === button) return true
      const floor = Number(target.closest('li.post-entry')?.dataset.floor)
      return floor >= 1 && floor <= 10
    }), 'a toggle must not mutate unrelated replies or move discussion controls')
    assert.equal(unrelated.isConnected, true)
    assert.equal(unrelated.getAttribute('aria-expanded'), 'false')
    observer.disconnect()
  })
}

test('appending a nested reply preserves unrelated discussion controls and only writes changed output', (t) => {
  const { window, controller, list, row } = makeThread(t, groupedReplies(100))
  const button = list.querySelector('[data-quote-threads-toggle="1"]')
  const unrelated = list.querySelector('[data-quote-threads-toggle="11"]')
  const unrelatedRow = row(12)
  const reference = unrelatedRow.querySelector('.quote-threads-reference')
  unrelated.focus()
  const observer = watchMutations(window, list)

  list.insertAdjacentHTML('beforeend', replyHtml(101, '2'))
  controller.refresh()

  assert.equal(list.querySelector('[data-quote-threads-toggle="1"]'), button)
  assert.equal(list.querySelector('[data-quote-threads-toggle="11"]'), unrelated)
  assert.equal(unrelatedRow.querySelector('.quote-threads-reference'), reference)
  assert.equal(window.document.activeElement, unrelated)
  assert.equal(row(101).querySelector('.quote-threads-reference')?.textContent, '回复 #2')
  assert.equal(row(101).classList.contains('quote-threads-is-collapsed'), true)
  assert.equal(row(10).nextElementSibling, row(101))
  assert.equal(button.textContent, '展开剩余 6 条回复')
  const records = observer.takeRecords()
  assert.ok(records.length <= 30, `one appended reply produced ${records.length} mutations`)
  assert.ok(records.every(record => {
    const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
    if (target === list) return [...record.addedNodes, ...record.removedNodes].every(node => node === row(101))
    return row(101).contains(target) || button.contains(target) || target === button
  }), 'appending a nested reply must not rewrite or move unrelated discussion output')
  observer.disconnect()
})

test('clear cancels pending rebuilds and rebinds the same list without stale click listeners', async (t) => {
  const { controller, list, row } = makeThread(t)
  list.insertAdjacentHTML('beforeend', replyHtml(9, '1'))
  await Promise.resolve()
  controller.clear()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(row(9).querySelector('.quote-threads-reference'), null)
  list.querySelector('[data-quote-threads-toggle]').click()
  assert.notEqual(row(1).dataset.quoteThreadsExpanded, '1', 'cleared controllers must not handle old controls')
  controller.refresh()
  assert.equal(row(9).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  list.querySelector('[data-quote-threads-toggle]').click()
  assert.equal(row(1).dataset.quoteThreadsExpanded, '1')
})

test('route list replacement drops the old snapshot and ignores detached list changes', async (t) => {
  const { window, controller, list, row } = makeThread(t)
  const newList = window.document.createElement('ul')
  newList.className = 'post-list topic-post-list'
  newList.innerHTML = replyHtml(1) + replyHtml(2, '1')
  list.replaceWith(newList)
  controller.refresh()
  assert.equal(newList.querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  list.insertAdjacentHTML('beforeend', replyHtml(9, '1'))
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(row(9).querySelector('.quote-threads-reference'), null)
})

test('normalized inferred quote links retain their parent when the quoted reply leaves the page', (t) => {
  const { controller, row } = makeThread(t, replyHtml(1) + replyHtml(2, '', '<a href="/topic/1?floor=1">quote</a>') + replyHtml(3))
  assert.equal(row(2).querySelector('.post-content a').getAttribute('href'), 'https://linux.sb/topic/1?replyid=101')
  row(1).remove()
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  assert.equal(row(2).classList.contains('quote-threads-cross-page'), true)
})

test('cross-page normalized quotes retain their parent after an unrelated body text edit', (t) => {
  const { controller, row } = makeThread(t, replyHtml(1) + replyHtml(2, '', '<a href="/topic/1?floor=1">quote</a> trailing text') + replyHtml(3))
  const link = row(2).querySelector('.post-content a')
  assert.equal(link.getAttribute('href'), 'https://linux.sb/topic/1?replyid=101')
  row(1).remove()
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')

  link.nextSibling.data = ' edited trailing text'
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  assert.equal(row(2).classList.contains('quote-threads-cross-page'), true)

  link.setAttribute('href', '/topic/1?replyid=999')
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference'), null)
  assert.equal(row(2).hasAttribute('data-quote-threads-parent-floor'), false)
})

test('replacing metadata content and removing generated controls causes a rebuild', (t) => {
  const { controller, list, row } = makeThread(t)
  row(2).querySelector('.post-meta').replaceChildren()
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')
  list.querySelector('.quote-threads-toggle-row').remove()
  controller.refresh()
  assert.equal(list.querySelector('[data-quote-threads-toggle="1"]')?.getAttribute('aria-expanded'), 'false')
})

test('changing a highlight or route target reveals a previously collapsed discussion', (t) => {
  const highlighted = makeThread(t)
  highlighted.row(7).classList.add('post-highlight')
  highlighted.controller.refresh()
  assert.equal(highlighted.row(7).classList.contains('quote-threads-is-collapsed'), false)

  const targeted = makeThread(t)
  targeted.window.history.replaceState(null, '', '/topic/1?replyid=107')
  targeted.controller.refresh()
  assert.equal(targeted.row(7).classList.contains('quote-threads-is-collapsed'), false)
  assert.equal(targeted.list.querySelector('[data-quote-threads-toggle]')?.getAttribute('aria-expanded'), 'true')
})

test('document base changes invalidate content link parent interpretation', (t) => {
  const { window, controller, row } = makeThread(t, replyHtml(1) + replyHtml(2, '', '<a href="#quote">quote</a>') + replyHtml(3))
  assert.equal(row(2).querySelector('.quote-threads-reference'), null)
  const base = window.document.createElement('base')
  base.href = 'https://linux.sb/topic/1?floor=3'
  window.document.head.append(base)
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #3')
})

test('removing the document base clears a parent inferred from a relative quote URL', (t) => {
  const { window, controller, row } = makeThread(t, replyHtml(1) + replyHtml(2, '', '<a href="#quote">quote</a>') + replyHtml(3))
  const base = window.document.createElement('base')
  base.href = 'https://linux.sb/topic/1?floor=3'
  window.document.head.append(base)
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #3')

  base.remove()
  controller.refresh()
  assert.equal(row(2).querySelector('.quote-threads-reference'), null)
  assert.equal(row(2).hasAttribute('data-quote-threads-parent-floor'), false)
  assert.equal(row(2).classList.contains('quote-threads-child'), false)
})

test('explicit parents keep precedence over content edits while removed quotes clear inferred parents', (t) => {
  const explicit = makeThread(t, replyHtml(1) + replyHtml(2, '1', '@author #1 reply') + replyHtml(3))
  explicit.row(2).querySelector('.post-content p').textContent = '@author #3 edited'
  explicit.controller.refresh()
  assert.equal(explicit.row(2).querySelector('.quote-threads-reference')?.textContent, '回复 #1')

  const inferred = makeThread(t, replyHtml(1) + replyHtml(2, '', '@author #1 reply') + replyHtml(3))
  inferred.row(2).querySelector('.post-content p').textContent = 'Unquoted reply'
  inferred.controller.refresh()
  assert.equal(inferred.row(2).querySelector('.quote-threads-reference'), null)
  assert.equal(inferred.row(2).hasAttribute('data-quote-threads-parent-floor'), false)
})

test('reply-saved events preserve the submitted parent and do not rebuild twice', (t) => {
  const { window, controller, list, row } = makeThread(t)
  const form = window.document.createElement('form')
  form.className = 'ajax-reply-form'
  form.innerHTML = '<textarea name="body">@author #8 reply</textarea>'
  window.document.body.append(form)
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  list.insertAdjacentHTML('beforeend', replyHtml(9, '', 'Saved reply'))
  window.document.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form, reply: row(9) } }))
  assert.equal(row(9).querySelector('.quote-threads-reference')?.textContent, '回复 #8')
  const reference = row(9).querySelector('.quote-threads-reference')
  controller.refresh()
  assert.equal(row(9).querySelector('.quote-threads-reference'), reference)
})

const nativeQuickReply = readFileSync(new URL('./fixtures/native-quick-reply.js', import.meta.url), 'utf8')

function makeEditor(t, { spa = true, nativeFirst = true } = {}) {
  const html = `<main><ul class="post-list topic-post-list">${[replyHtml(1), ...[2, 3, 4, 5, 6, 7].map(floor => replyHtml(floor, '1'))].join('')}</ul>
    <div id="reply" class="reply-panel"><div class="reply-panel-head"></div>
      <form class="ajax-reply-form"><textarea name="body"></textarea><button type="submit">Send</button></form>
    </div></main>`
  const dom = new JSDOM(html, { url: 'https://linux.sb/topic/1', runScripts: 'outside-only' })
  const { window } = dom
  const doc = window.document
  const scrolls = []
  window.HTMLElement.prototype.scrollIntoView = function () {
    scrolls.push({ node: this, collapsed: this.classList.contains('quote-threads-is-collapsed'),
      editorInSlot: !!doc.querySelector('.quick-reply-slot #reply') })
  }
  const controller = createSkinNativeEnhancementsController({ window, document: doc,
    topicUrl: url => new window.URL(url, window.location.href), startOnline() {} })
  if (nativeFirst) window.eval(nativeQuickReply)
  controller.refresh()
  if (!nativeFirst) window.eval(nativeQuickReply)
  if (spa) {
    doc.querySelector('main').outerHTML = html
    controller.refresh()
  }
  t.after(() => { controller.clear(); window.close() })
  const form = doc.querySelector('form')
  const body = form.querySelector('textarea')
  const open = (floor = 1) => {
    const host = doc.querySelector(`[data-floor="${floor}"]`)
    let trigger = host.querySelector('.quote-reply')
    if (!trigger) {
      trigger = doc.createElement('button')
      trigger.className = 'quote-reply'
      host.append(trigger)
    }
    trigger.click()
    body.value = `@author #${floor} reply`
    return host
  }
  const save = (floor = 8) => {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    doc.querySelector('ul').insertAdjacentHTML('beforeend', replyHtml(floor))
    form.reset()
    const reply = doc.getElementById(`post-${100 + floor}`)
    doc.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form, reply } }))
    return reply
  }
  return { window, doc, controller, form, body, open, save, scrolls }
}

for (const nativeFirst of [true, false]) {
  test(`SPA reply success restores the real editor and reveals the saved branch (nativeFirst=${nativeFirst})`, t => {
    const { doc, open, save, scrolls } = makeEditor(t, { nativeFirst })
    open()
    assert.ok(doc.querySelector('.quick-reply-slot #reply'))
    const reply = save()
    assert.equal(doc.querySelector('.quick-reply-slot'), null, 'successful SPA replies must release the inline editor slot')
    assert.equal(doc.querySelector('[data-quick-reply-home]').nextElementSibling, doc.getElementById('reply'))
    assert.equal(reply.classList.contains('quote-threads-is-collapsed'), false)
    assert.ok(scrolls.some(call => call.node === reply && !call.collapsed && !call.editorInSlot))
  })
}

test('success on the initial form cooperates with native restoration', t => {
  for (const nativeFirst of [true, false]) {
    const { doc, open, save } = makeEditor(t, { spa: false, nativeFirst })
    open()
    const reply = save()
    assert.equal(doc.querySelector('.quick-reply-slot'), null)
    assert.equal(reply.classList.contains('quote-threads-is-collapsed'), false)
  }
})

test('consecutive success does not reuse the previous submitted parent', t => {
  const { open, save, body } = makeEditor(t)
  open()
  save()
  body.value = 'An unquoted follow-up'
  const next = save(9)
  assert.equal(next.dataset.quoteThreadsParentFloor, undefined)
  assert.equal(next.querySelector('.quote-threads-reference'), null)
})

test('failed or pending reply keeps its editor and draft', t => {
  const { window, doc, form, body, open } = makeEditor(t)
  open()
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  doc.dispatchEvent(new window.CustomEvent('bbs1:reply-error', { detail: { form } }))
  assert.ok(doc.querySelector('.quick-reply-slot #reply'))
  assert.equal(body.value, '@author #1 reply')
})

test('late SPA success preserves a new draft already entered in the reset editor', t => {
  const { window, doc, form, body, open } = makeEditor(t)
  open()
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  doc.querySelector('ul').insertAdjacentHTML('beforeend', replyHtml(8))
  form.reset()
  body.value = 'A new draft must stay intact'
  doc.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form, reply: doc.getElementById('post-108') } }))
  assert.ok(doc.querySelector('.quick-reply-slot #reply'))
  assert.equal(body.value, 'A new draft must stay intact')
})

test('reply events from a form outside the native editor do not reveal or scroll its branch', t => {
  const { window, list, row } = makeThread(t)
  const form = window.document.createElement('form')
  form.className = 'ajax-reply-form'
  form.innerHTML = '<textarea name="body"></textarea>'
  window.document.body.append(form)
  list.insertAdjacentHTML('beforeend', replyHtml(9, '1'))
  let scrolls = 0
  row(9).scrollIntoView = () => { scrolls += 1 }
  window.document.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form, reply: row(9) } }))
  assert.equal(row(9).classList.contains('quote-threads-is-collapsed'), true)
  assert.equal(row(9).classList.contains('quick-reply-new-reply'), false)
  assert.equal(scrolls, 0)
})

test('a missing body field cannot be mistaken for a successfully reset editor', t => {
  const { window, doc, form, body, open, scrolls } = makeEditor(t)
  open()
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  body.remove()
  doc.querySelector('ul').insertAdjacentHTML('beforeend', replyHtml(8))
  doc.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form, reply: doc.getElementById('post-108') } }))
  assert.ok(doc.querySelector('.quick-reply-slot #reply'))
  assert.equal(scrolls.length, 0)
})

test('successful SPA quick reply restores the native action node it replaced', t => {
  const { doc, save, body } = makeEditor(t)
  const host = doc.querySelector('[data-floor="7"]')
  const action = doc.createElement('div')
  action.className = 'quick-reply-main-action'
  action.innerHTML = '<button type="button" data-quick-reply-action>Reply</button>'
  host.append(action)
  action.querySelector('button').click()
  assert.equal(action.isConnected, false)
  body.value = 'A quick reply'
  save()
  assert.equal(host.querySelector('.quick-reply-main-action'), action)
  assert.equal(doc.querySelector('.quick-reply-slot'), null)
  assert.equal(host.classList.contains('quick-reply-host-before'), false)
})

test('late success from a detached form cannot attach its quote parent to the current topic', t => {
  const { window, doc, controller, form: oldForm, open, scrolls } = makeEditor(t)
  open()
  oldForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  doc.querySelector('main').innerHTML = `<ul class="post-list topic-post-list">${replyHtml(1)}</ul>
    <div id="reply" class="reply-panel"><div class="reply-panel-head"></div>
      <form class="ajax-reply-form"><textarea name="body"></textarea></form>
    </div>`
  window.history.replaceState({}, '', '/topic/2')
  controller.refresh()
  const body = doc.querySelector('#reply textarea[name="body"]')
  body.value = 'The current topic draft'
  doc.querySelector('ul').insertAdjacentHTML('beforeend', replyHtml(8))
  const reply = doc.getElementById('post-108')
  assert.equal(oldForm.isConnected, false)
  assert.equal(reply.isConnected, true)

  doc.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form: oldForm, reply } }))
  controller.refresh()

  assert.equal(reply.dataset.quoteThreadsParentFloor, undefined, 'a previous topic cannot supply this reply parent')
  assert.equal(reply.querySelector('.quote-threads-reference'), null)
  assert.equal(reply.classList.contains('quick-reply-new-reply'), false)
  assert.equal(body.value, 'The current topic draft')
  assert.equal(scrolls.length, 0)
})

test('late success from a detached route cannot move the current editor', t => {
  const { window, doc, controller, form, open, body } = makeEditor(t)
  open()
  const oldReply = doc.getElementById('post-101').cloneNode(true)
  const oldForm = form.cloneNode(true)
  doc.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form: oldForm, reply: oldReply } }))
  assert.ok(doc.querySelector('.quick-reply-slot #reply'))
  assert.equal(body.value, '@author #1 reply')
  controller.clear()
  doc.querySelector('ul').insertAdjacentHTML('beforeend', replyHtml(8))
  doc.dispatchEvent(new window.CustomEvent('bbs1:reply-saved', { detail: { form, reply: doc.getElementById('post-108') } }))
  assert.ok(doc.querySelector('.quick-reply-slot #reply'), 'cleared adapter must leave the editor alone')
})

const nativeHumanVerification = readFileSync(new URL('./fixtures/native-human-verification.js', import.meta.url), 'utf8')
const nativeNode = readFileSync(new URL('./fixtures/native-node.js', import.meta.url), 'utf8')
const nativeTopicManagement = readFileSync(new URL('./fixtures/native-topic-management.js', import.meta.url), 'utf8')
const nativeContentReport = readFileSync(new URL('./fixtures/native-content-report.js', import.meta.url), 'utf8')

function lifecycleFixture(t, html = '') {
  const window = new JSDOM(`<main>${html}</main><div id="notify-modal-body"></div>`, {
    url: 'https://linux.sb/', runScripts: 'outside-only',
  }).window
  const document = window.document
  const noop = () => {}
  const controller = createSkinNativeEnhancementsController({ window, document,
    topicUrl: href => new window.URL(href, window.location.href), startOnline: noop })
  const routes = createSkinSpaDocumentController({ window, document,
    getConfig: () => ({ shell: true, topicSpa: true }), findRouteOutlet: (doc = document) => doc.querySelector('main'),
    nativeLeftRails: () => [], applyHistory: href => window.history.replaceState({}, '', href),
    lifecycle: { canvasStopSidebarWatch: noop, canvasRestoreSiteSidebar: noop, canvasRestoreProfile: noop,
      restoreDetachedNativeSidebars: noop, canvasStagePersistentSiteCardOrigins: noop,
      canvasRebindPersistentSiteCardOrigins: noop, markNative: noop, syncOnlineBoot: () => false },
  })
  const commit = (content, href = '/topic/2') => {
    const remote = new window.DOMParser().parseFromString(`<main>${content}</main>`, 'text/html')
    const target = new window.URL(href, window.location.href)
    assert.equal(routes.canCommit(remote.querySelector('main'), { target }), true)
    routes.commit(remote, remote.querySelector('main'), target, 'replace')
    controller.refresh()
    return document.querySelector('form')
  }
  const stash = () => {
    const frag = document.createDocumentFragment()
    frag.append(...document.querySelector('main').childNodes)
    return { frag, attrs: [] }
  }
  const restore = entry => { routes.applyView(entry, document.querySelector('main')); controller.refresh() }
  t.after(() => { controller.clear(); window.close() })
  return { window, document, controller, routes, commit, stash, restore }
}

const powFormHtml = `<div id="reply" class="reply-panel"><form class="ajax-reply-form"><textarea name="body"></textarea>
  <div data-human-verification data-human-provider="pow" data-human-refresh="/offline-verification" data-human-action="reply">
    <input name="human_verification_pow_challenge" value="offline-challenge-not-a-live-token">
    <input name="human_verification_pow_proof" value="">
    <div data-pow-verify><button type="button" data-pow-start><span data-pow-label>Start</span><span data-pow-check></span></button>
      <button type="button" data-pow-again hidden>Again</button><span data-pow-status></span><span data-pow-progress hidden></span>
    </div>
  </div><button type="submit">Send</button></form></div>`

const capFormHtml = `<form class="ajax-reply-form"><textarea name="body"></textarea>
  <div data-human-verification data-human-provider="cap"><div data-cap-verification data-cap-widget-script="/offline-widget.js" data-cap-wasm-url="/offline-cap.wasm">
    <input name="cap_token" value=""><cap-widget tabindex="0"></cap-widget><span data-cap-verification-status></span>
  </div></div><button type="submit">Send</button></form>`

function offlineProof(form) {
  form.querySelector('[data-pow-verify]').dataset.powVerified = '1'
  form.querySelector('[name="human_verification_pow_proof"]').value = 'offline-proof-not-valid-on-any-server'
}

test('native delegated PoW click and submit gating survive imported topic and cached return without solving a challenge', async t => {
  const f = lifecycleFixture(t)
  const scheduled = []
  f.window.setTimeout = (callback, delay) => { scheduled.push({ callback, delay }); return scheduled.length }
  f.window.clearTimeout = () => {}
  f.window.fetch = () => { throw new Error('No network is allowed in this gating fixture') }
  f.window.eval(nativeHumanVerification)
  const form = f.commit(powFormHtml)
  form.querySelector('textarea').value = 'Preserve this draft'
  const submit = () => {
    const event = new f.window.Event('submit', { bubbles: true, cancelable: true })
    form.dispatchEvent(event)
    return event
  }
  assert.equal(submit().defaultPrevented, true)
  assert.equal(f.window.bbsHumanVerification.ready(form), false)
  assert.throws(() => f.window.bbsHumanVerification.append(form, new f.window.FormData()), 'unverified fields cannot be appended')
  form.querySelector('[data-pow-start]').click()
  assert.equal(form.querySelector('[data-pow-verify]').dataset.powWorking, '1', 'native document click sees the imported button')
  assert.ok(scheduled.some(job => job.delay === 30), 'the fixture records the calculation callback without running it')
  assert.equal(submit().defaultPrevented, true, 'working is not verified')
  assert.equal(form.querySelector('[name="human_verification_pow_proof"]').value, '')

  offlineProof(form)
  assert.equal(submit().defaultPrevented, false)
  const body = f.window.bbsHumanVerification.append(form, new f.window.FormData())
  assert.equal(body.get('human_verification_pow_challenge'), 'offline-challenge-not-a-live-token')
  assert.equal(body.get('human_verification_pow_proof'), 'offline-proof-not-valid-on-any-server')
  const cached = f.stash()
  f.commit('<p>Node read page</p>', '/node/1')
  f.restore(cached)
  assert.equal(f.document.querySelector('form'), form, 'cached restoration keeps the real form and delegated listener ownership')
  assert.equal(form.querySelector('textarea').value, 'Preserve this draft')
  assert.equal(f.window.bbsHumanVerification.ready(form), true)
  assert.equal(submit().defaultPrevented, false)
  f.controller.clear()
  assert.equal(submit().defaultPrevented, false, 'skin cleanup must not remove native verification ownership')
})

for (const failure of ['business error', 'network error']) {
  test(`native consumed PoW ${failure} reset survives SPA and preserves the reply draft`, async t => {
    const f = lifecycleFixture(t)
    const requests = []
    f.window.fetch = (input, init) => new Promise((resolve, reject) => requests.push({ input, init, resolve, reject }))
    f.window.eval(nativeHumanVerification)
    const form = f.commit(powFormHtml)
    form.querySelector('textarea').value = 'A failed reply stays here'
    offlineProof(form)
    const body = f.window.bbsHumanVerification.append(form, new f.window.FormData(form))
    const pending = f.window.fetch('/offline-reply', { method: 'POST', body }).catch(error => error)
    assert.equal(requests.length, 1)
    if (failure === 'business error') requests[0].resolve({ ok: false, json: async () => ({ ok: false }) })
    else requests[0].reject(new Error('offline network failure'))
    await pending
    await Promise.resolve()
    assert.equal(requests.length, 2, 'native consumed-proof handling requests one new challenge')
    assert.equal(requests[1].input, '/offline-verification?action=reply')
    assert.equal(requests[1].init.method, undefined, 'challenge refresh stays GET')
    assert.equal(requests[1].init.credentials, 'same-origin')
    assert.equal(requests[1].init.cache, 'no-store')
    assert.equal(form.querySelector('[name="human_verification_pow_proof"]').value, '')
    assert.equal(f.window.bbsHumanVerification.ready(form), false)
    requests[1].resolve({ ok: true, json: async () => ({ ok: true, challenge: 'offline-next-challenge' }) })
    await form.querySelector('[data-human-verification]')._humanReset
    assert.equal(form.querySelector('[name="human_verification_pow_challenge"]').value, 'offline-next-challenge')
    assert.equal(form.querySelector('[name="human_verification_pow_challenge"]').defaultValue, 'offline-next-challenge')
    assert.equal(form.querySelector('textarea').value, 'A failed reply stays here')
    assert.equal(form.querySelector('[data-pow-verify]').dataset.powVerified, undefined)
  })
}

test('native reply-saved and consumed-proof completion share one reset, while refresh failure keeps submit gated', async t => {
  const f = lifecycleFixture(t)
  const requests = []
  f.window.fetch = (input, init) => new Promise(resolve => requests.push({ input, init, resolve }))
  f.window.eval(nativeHumanVerification)
  const form = f.commit(powFormHtml)
  offlineProof(form)
  const pending = f.window.fetch('/offline-reply', { method: 'POST', body: new f.window.FormData(form) })
  requests[0].resolve({ ok: true, json: async () => ({ ok: true }) })
  await pending
  f.document.dispatchEvent(new f.window.CustomEvent('bbs1:reply-saved', { detail: { form } }))
  await Promise.resolve()
  assert.equal(requests.length, 2, 'reply-saved cannot install or trigger a second reset handler')
  const reset = form.querySelector('[data-human-verification]')._humanReset
  requests[1].resolve({ ok: false, json: async () => ({ ok: false }) })
  await reset
  assert.equal(form.querySelector('[data-human-verification]').dataset.humanRefreshFailed, '1')
  assert.equal(f.window.bbsHumanVerification.ready(form), false)
  const event = new f.window.Event('submit', { bubbles: true, cancelable: true })
  form.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true)
  assert.equal(f.routes.accepts('/nodes'), false, 'a verification failure must not be admitted to SPA')
})

test('SPA quick reply success restores the real editor while native verification resets its consumed proof once', async t => {
  const f = makeEditor(t)
  const requests = []
  f.window.fetch = (input, init) => new Promise(resolve => requests.push({ input, init, resolve }))
  f.window.eval(nativeHumanVerification)
  const fields = new f.window.DOMParser().parseFromString(powFormHtml, 'text/html').querySelector('[data-human-verification]')
  f.form.prepend(f.doc.importNode(fields, true))
  f.open()
  offlineProof(f.form)
  const pending = f.window.fetch('/offline-reply', { method: 'POST', body: new f.window.FormData(f.form) })
  requests[0].resolve({ ok: true, json: async () => ({ ok: true }) })
  await pending
  const reply = f.save()
  await Promise.resolve()
  assert.equal(requests.length, 2, 'native fetch and reply-saved completion share the same reset')
  assert.equal(f.doc.querySelector('.quick-reply-slot'), null)
  assert.equal(f.doc.getElementById('reply').querySelector('form'), f.form)
  assert.equal(reply.classList.contains('quote-threads-is-collapsed'), false)
  assert.equal(f.body.value, '')
  const reset = f.form.querySelector('[data-human-verification]')._humanReset
  requests[1].resolve({ ok: true, json: async () => ({ ok: true, challenge: 'offline-success-next-challenge' }) })
  await reset
  assert.equal(f.form.querySelector('[name="human_verification_pow_proof"]').value, '')
  assert.equal(f.window.bbsHumanVerification.ready(f.form), false)
})

test('CAP loader supports a newly imported unified widget and reuses native consumed-token reset after cache restoration', async t => {
  const f = lifecycleFixture(t)
  const requests = []
  f.window.fetch = (input, init) => new Promise(resolve => requests.push({ input, init, resolve }))
  f.window.__capVerificationWidgetPromise = Promise.resolve()
  f.window.eval(nativeHumanVerification)
  const form = f.commit(capFormHtml)
  await Promise.resolve()
  const widget = form.querySelector('cap-widget')
  let resets = 0
  widget.reset = () => { resets++ }
  assert.equal(f.window.CAP_CUSTOM_WASM_URL, '/offline-cap.wasm')
  assert.equal(form.querySelector('[data-cap-verification]').dataset.capVerificationBound, '1')
  assert.equal(form.querySelector('[data-cap-verification-status]').hasAttribute('data-cap-error'), false)
  assert.equal(f.window.bbsHumanVerification.ready(form), false)
  form.querySelector('[name="cap_token"]').value = '  offline-cap-token  '
  const body = f.window.bbsHumanVerification.append(form, new f.window.FormData())
  assert.equal(body.get('cap_token'), 'offline-cap-token')
  assert.equal(f.window.bbsHumanVerification.ready(form), true)
  const cached = f.stash()
  f.commit('<p>Directory</p>', '/nodes')
  f.restore(cached)
  assert.equal(f.document.querySelector('cap-widget'), widget)
  form.querySelector('[name="cap_token"]').value = 'offline-cap-token'
  const pending = f.window.fetch('/offline-cap-reply', { method: 'POST', body: new f.window.FormData(form) })
  requests[0].resolve({ ok: false, json: async () => ({ ok: false }) })
  await pending
  await Promise.resolve()
  assert.equal(resets, 1)
  assert.equal(form.querySelector('[name="cap_token"]').value, '')
  assert.equal(f.window.bbsHumanVerification.ready(form), false)
})

test('newly imported CAP widget error invalidates its token through the native reset API once', async t => {
  const f = lifecycleFixture(t)
  f.window.fetch = () => { throw new Error('CAP error needs no network') }
  f.window.__capVerificationWidgetPromise = Promise.resolve()
  f.window.eval(nativeHumanVerification)
  const form = f.commit(capFormHtml)
  const widget = form.querySelector('cap-widget')
  let resets = 0
  widget.reset = () => { resets++ }
  form.querySelector('[name="cap_token"]').value = 'offline-obsolete-token'
  widget.dispatchEvent(new f.window.Event('error'))
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(resets, 1, 'the existing skin CAP error binding delegates exactly one native reset')
  assert.equal(form.querySelector('[name="cap_token"]').value, '')
  assert.equal(f.window.bbsHumanVerification.ready(form), false)
})

test('native node picker opens and selects after node read-route swap and cached return with GET requests only', async t => {
  const f = lifecycleFixture(t)
  const requests = []
  const pickerHtml = `<form data-node-add-form data-node-picker><div data-node-pending-tags></div><div data-node-pending-inputs></div>
    <input data-node-search><div data-node-dropdown hidden><div data-node-results><button type="button" data-node-result data-node-id="7" data-node-name="Offline node">Node</button></div></div>
    <input data-node-action><button type="submit" data-node-add-btn>Add</button></form>`
  f.window.fetch = async (input, init) => {
    requests.push({ input, init })
    assert.equal(init.method, undefined, 'the fixture never submits additions, removals or node creation')
    return { ok: true, json: async () => ({ ok: true, form_html: pickerHtml, create_html: '<p>Unused creation form</p>' }) }
  }
  f.window.openModal = (title, html) => { f.document.getElementById('notify-modal-body').innerHTML = html }
  f.window.showToast = message => { throw new Error(message) }
  f.window.eval(nativeNode)
  f.commit('<button type="button" data-node-open data-node-url="/offline-node-picker">Nodes</button>', '/node/1')
  const button = f.document.querySelector('[data-node-open]')
  const open = async () => {
    button.click()
    assert.equal(await until(() => !!f.document.querySelector('[data-node-add-form]')), true)
    const picker = f.document.querySelector('[data-node-add-form]')
    assert.equal(picker.querySelector('[data-node-dropdown]').hidden, false)
    assert.equal(f.document.activeElement, picker.querySelector('[data-node-search]'))
    picker.querySelector('[data-node-result]').click()
    assert.equal(picker.querySelector('[name="node_batch_ids[]"]').value, '7')
    assert.equal(picker.querySelector('[data-node-add-btn]').disabled, false)
    picker.querySelector('[data-node-pending-remove]').click()
    assert.equal(picker.querySelector('[name="node_batch_ids[]"]'), null)
    assert.equal(picker.querySelector('[data-node-add-btn]').disabled, true)
    f.document.getElementById('notify-modal-body').replaceChildren()
  }
  await open()
  const cached = f.stash()
  f.commit('<p>Directory</p>', '/nodes')
  f.restore(cached)
  assert.equal(f.document.querySelector('[data-node-open]'), button)
  await open()
  assert.equal(requests.length, 2)
  assert.ok(requests.every(request => request.input === '/offline-node-picker'))
})

test('native locked-topic initialization removes the initial editor but does not run on an imported topic', async t => {
  const markup = '<span data-topic-management data-topic-locked="1"></span>' + powFormHtml
  const f = lifecycleFixture(t, markup)
  f.window.eval(nativeTopicManagement)
  f.document.dispatchEvent(new f.window.Event('DOMContentLoaded'))
  assert.equal(f.document.querySelector('form.ajax-reply-form'), null)
  assert.ok(f.document.querySelector('.topic-management-reply-disabled'))
  const remote = new f.window.DOMParser().parseFromString(`<main>${markup}</main>`, 'text/html')
  assert.ok(remote.querySelector('form.ajax-reply-form'), 'HTML import does not rerun the one-shot lock initialization')
  assert.equal(f.routes.canCommit(remote.querySelector('main'), { target: new f.window.URL('https://linux.sb/topic/2') }), false)
  assert.equal(f.routes.accepts('/node/1'), false, 'source lock marker keeps its original editor lifecycle')
})

test('native report confirmation is delegated after a route swap and declining it cannot submit a report', async t => {
  const f = lifecycleFixture(t)
  const confirmations = []
  f.window.openConfirm = (message, title) => { confirmations.push({ message, title }); return Promise.resolve(false) }
  f.window.eval(nativeContentReport)
  const form = f.commit('<form data-content-report-submit data-content-report-deposit="2"><button type="submit">Report</button></form>')
  let submissions = 0
  form.requestSubmit = () => { submissions++ }
  const event = new f.window.Event('submit', { bubbles: true, cancelable: true })
  form.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true)
  await Promise.resolve()
  assert.equal(confirmations.length, 1)
  assert.equal(submissions, 0)
  assert.equal(form.dataset.contentReportConfirming, undefined)
  assert.equal(form.dataset.contentReportConfirmed, undefined)
})

test('foreign and cross-topic links do not infer a thread parent', (t) => {
  const { row } = makeThread(t, replyHtml(1)
    + replyHtml(2, '', '<a href="/topic/2?floor=1">other topic</a>')
    + replyHtml(3, '', '<a href="https://example.org/topic/1?floor=1">other origin</a>')
    + replyHtml(4, '', '<a href="/topic/1?floor=1">same topic</a>'))
  assert.equal(row(2).querySelector('.quote-threads-reference'), null)
  assert.equal(row(3).querySelector('.quote-threads-reference'), null)
  assert.ok(row(4).querySelector('.quote-threads-reference'))
})
