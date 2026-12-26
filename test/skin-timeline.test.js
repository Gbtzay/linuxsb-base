import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createSkinTimelineController } from '../plugins/skin/timeline-controller.js'

const postSelector = 'ul.topic-post-list > li.post-entry:not(.reply-pin-duplicate), ul.post-list > li.post-entry:not(.reply-pin-duplicate)'

function fixture(t, floors = [1, 2, 3, 4]) {
  const { window } = new JSDOM('<body><main><ul class="topic-post-list"></ul></main><aside id="shell"></aside></body>', {
    url: 'https://linux.sb/topic/1',
  })
  const { document } = window
  const context = { page: { type: 'topic', id: 1, page: 1 }, selector: postSelector, enabled: true, reducedMotion: false, perf: false, seconds: 0 }
  const frames = new Map()
  const resizeTargets = new Set()
  let notifyResize = null
  window.ResizeObserver = class {
    constructor(fn) { notifyResize = fn }
    observe(el) { resizeTargets.add(el) }
    unobserve(el) { resizeTargets.delete(el) }
    disconnect() { resizeTargets.clear() }
  }
  const counts = { collections: 0, timeLookups: 0, layoutReads: 0, perfReads: 0 }
  const scrolled = [], emissions = []
  let frameId = 0
  let clock = 0
  window.requestAnimationFrame = (callback) => { frames.set(++frameId, callback); return frameId }
  window.cancelAnimationFrame = (id) => frames.delete(id)
  window.matchMedia = () => ({ matches: context.reducedMotion })
  Object.defineProperty(window.performance, 'now', { value: () => { counts.perfReads++; clock += 9; return clock } })
  Object.defineProperty(window, 'Date', { value: { now: () => context.seconds * 1000 } })
  const queryAll = document.querySelectorAll.bind(document)
  document.querySelectorAll = (selector) => {
    if (selector === postSelector) counts.collections++
    return queryAll(selector)
  }

  function makePost(floor, top = 100) {
    const post = document.createElement('li')
    post.className = 'post-entry'
    post.dataset.floor = String(floor)
    const time = document.createElement('span')
    time.className = 'post-time'
    time.textContent = `date ${floor}`
    post.append(time)
    post.top = top
    post.getBoundingClientRect = () => { counts.layoutReads++; return { top: post.top, height: 100 } }
    post.scrollIntoView = (options) => scrolled.push({ post, ...options })
    const queryOne = post.querySelector.bind(post)
    post.querySelector = (selector) => {
      if (selector === 'time, span[data-performance-time], .post-time') counts.timeLookups++
      return queryOne(selector)
    }
    return post
  }

  const posts = floors.map((floor, index) => makePost(floor, index * 100 - 220))
  const list = document.querySelector('ul')
  list.append(...posts)
  const controller = createSkinTimelineController({
    window, document, getPage: () => context.page, getPostSelector: () => context.selector,
    isEnabled: () => context.enabled, hasPerfProbe: () => context.perf, getScrollRoot: () => context.root,
    emitPerf: (event, ms) => emissions.push({ event, ms }),
  })
  const shell = document.querySelector('#shell')
  const timeline = controller.ensure(shell)
  controller.bind()

  function flushFrames() {
    const ready = [...frames.values()]
    frames.clear()
    for (const callback of ready) callback()
  }

  function scroll() {
    window.dispatchEvent(new window.Event('scroll'))
    flushFrames()
  }

  function resetCounts() {
    for (const key of Object.keys(counts)) counts[key] = 0
  }

  controller.schedule()
  flushFrames()
  t.after(() => { controller.unbind(); controller.cancelPending(); window.close() })
  return { window, document, context, posts, list, shell, timeline, controller, counts, frames, scrolled, emissions, makePost, flushFrames, scroll, resetCounts,
    resizeTargets, resize: target => notifyResize?.([{ target }]) }
}

test('scroll frames reuse the current topic collection and timestamp elements', (t) => {
  const f = fixture(t, Array.from({ length: 80 }, (_, index) => index + 1))
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#3')
  f.resetCounts()
  for (let i = 0; i < 6; i++) f.scroll()
  assert.equal(f.counts.collections, 0, 'steady scrolling must not collect and sort every topic post again')
  assert.equal(f.counts.timeLookups, 0, 'timestamp element references should survive steady scrolling')
  assert.ok(f.counts.layoutReads <= 24, 'steady scrolling should not exceed a fresh prefix scan')
})

test('long-topic steady scrolling reuses the validated prefix without rereading every floor', (t) => {
  const f = fixture(t, Array.from({ length: 200 }, (_, i) => i + 1))
  for (const [i, post] of f.posts.entries()) post.top = (i - 197) * 100
  f.window.dispatchEvent(new f.window.Event('resize'))
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#198')
  f.resetCounts()
  for (let i = 0; i < 6; i++) f.scroll()
  assert.ok(f.counts.layoutReads <= 18, `six stable frames read ${f.counts.layoutReads} rectangles`)
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#198')
})

test('prefix reuse preserves the first failing floor after nonmonotonic screen positions', (t) => {
  const f = fixture(t)
  f.posts[0].top = -20
  f.posts[1].top = -220
  f.posts[2].top = -120
  f.posts[3].top = 180
  f.window.dispatchEvent(new f.window.Event('resize'))
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#3')
  Object.defineProperty(f.window, 'scrollY', { configurable: true, value: -100 })
  for (const post of f.posts) post.top += 100
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖', 'the earlier high floor crosses the boundary before the last prefix floor')
})

test('post resizing invalidates a cached prefix even when the last floor does not move', (t) => {
  const f = fixture(t)
  f.scroll()
  f.posts[1].top = 180
  f.resize(f.posts[0])
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖')
  f.controller.unbind()
  assert.equal(f.resizeTargets.size, 0, 'resize observation releases cached topic nodes')
  f.resize(f.posts[0])
  assert.equal(f.frames.size, 0)
})

test('animated post geometry falls back to live scanning until the animation ends', async (t) => {
  const f = fixture(t)
  f.posts[0].dispatchEvent(new f.window.Event('transitionrun', { bubbles: true }))
  f.posts[1].top = 180
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖')
  f.posts[1].top = -120
  f.posts[0].dispatchEvent(new f.window.Event('transitionend', { bubbles: true }))
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#3')
})

test('removing an animated node releases motion ownership and restores prefix reuse', (t) => {
  const f = fixture(t, Array.from({ length: 200 }, (_, i) => i + 1))
  for (const [i, post] of f.posts.entries()) post.top = (i - 197) * 100
  const notice = f.document.createElement('div')
  f.document.body.append(notice)
  notice.dispatchEvent(new f.window.Event('animationstart', { bubbles: true }))
  f.scroll()
  notice.remove()
  f.scroll()
  f.resetCounts()
  for (let i = 0; i < 6; i++) f.scroll()
  assert.ok(f.counts.layoutReads <= 18, `detached motion kept ${f.counts.layoutReads} rectangle reads active`)
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#198')
})

test('without resize observation the timeline continues scanning live positions', (t) => {
  const f = fixture(t)
  f.controller.unbind()
  delete f.window.ResizeObserver
  f.controller.ensure(f.shell)
  f.controller.bind()
  f.scroll()
  f.posts[1].top = 180
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖')
})

test('an unchanged current floor produces no timeline DOM mutations', (t) => {
  const f = fixture(t)
  const observer = new f.window.MutationObserver(() => {})
  observer.observe(f.timeline, { subtree: true, attributes: true, childList: true, characterData: true })
  f.scroll()
  f.scroll()
  assert.deepEqual(observer.takeRecords(), [])
  observer.disconnect()
})

test('current floor follows the top of an inner topic panel', (t) => {
  const f = fixture(t)
  f.context.root = f.document.querySelector('main')
  f.context.root.getBoundingClientRect = () => ({ top: 85 })
  f.posts[2].top = 85
  f.posts[3].top = 200
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#3')
})

test('a one-post timeline does not need a layout read to select the only post', (t) => {
  const f = fixture(t, [1])
  f.resetCounts()
  f.scroll()
  assert.equal(f.counts.layoutReads, 0)
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '0 条回复')
})

for (const reducedMotion of [false, true]) {
  test(`timeline edges and track use floor order with ${reducedMotion ? 'reduced' : 'normal'} motion`, (t) => {
    const f = fixture(t, [4, 1, 3, 2])
    f.context.reducedMotion = reducedMotion
    const track = f.timeline.querySelector('[data-timeline-track]')
    track.getBoundingClientRect = () => ({ top: 100, height: 200 })
    f.timeline.querySelector('[data-timeline-edge="start"]').click()
    f.timeline.querySelector('[data-timeline-edge="end"]').click()
    track.dispatchEvent(new f.window.MouseEvent('click', { clientY: 200, bubbles: true }))
    assert.deepEqual(f.scrolled.map(({ post, behavior, block }) => [Number(post.dataset.floor), behavior, block]), [
      [1, reducedMotion ? 'auto' : 'smooth', 'start'],
      [4, reducedMotion ? 'auto' : 'smooth', 'center'],
      [3, reducedMotion ? 'auto' : 'smooth', 'center'],
    ])
  })
}

test('new replies invalidate the collection before observer callbacks run', (t) => {
  const f = fixture(t)
  const reply = f.makePost(5, 500)
  f.resetCounts()
  f.list.append(reply)
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, reply)
  f.controller.schedule()
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '4 条回复')
  assert.equal(f.counts.collections, 1, 'one structural change needs only one collection rebuild')
  f.scroll()
  assert.equal(f.counts.collections, 1)
})

test('removal and changed floors invalidate cached click destinations in the same task', (t) => {
  const f = fixture(t)
  f.posts[3].remove()
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[2])
  f.posts[0].dataset.floor = '9'
  f.timeline.querySelector('[data-timeline-edge="start"]').click()
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-2).post, f.posts[1])
  assert.equal(f.scrolled.at(-1).post, f.posts[0])
  f.controller.schedule()
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '2 条回复')
})

test('reordered equal floors retain their new DOM order for edge navigation', (t) => {
  const f = fixture(t, [1, 2, 2])
  f.list.append(f.posts[1])
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[1])
})

test('selector membership changes exclude reply pin duplicates immediately', (t) => {
  const f = fixture(t)
  f.posts[3].classList.add('reply-pin-duplicate')
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[2])
  f.posts[3].classList.remove('reply-pin-duplicate')
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[3])
})

test('ensure rebuilds the collection when the active post selector changes', (t) => {
  const f = fixture(t)
  f.context.selector = 'ul.topic-post-list > li.post-entry[data-floor="1"]'
  f.controller.ensure(f.shell)
  f.controller.schedule()
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖')
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '0 条回复')
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[0])
})

test('list class changes update collection membership in the same task', (t) => {
  const f = fixture(t)
  const extraList = f.document.createElement('ul')
  const reply = f.makePost(9, 900)
  extraList.append(reply)
  f.list.after(extraList)
  f.scroll()
  f.resetCounts()
  extraList.className = 'topic-post-list'
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, reply)
  assert.equal(f.counts.collections, 1)
  extraList.className = 'unrelated-list'
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[3])
})

test('unrelated DOM mutations do not rebuild or schedule the timeline', async (t) => {
  const f = fixture(t, Array.from({ length: 80 }, (_, index) => index + 1))
  await Promise.resolve()
  f.frames.clear()
  f.resetCounts()
  const badge = f.document.createElement('span')
  badge.textContent = 'online'
  f.shell.append(badge)
  badge.className = 'online-badge'
  await Promise.resolve()
  assert.equal(f.frames.size, 0)
  f.scroll()
  assert.equal(f.counts.collections, 0)
  assert.equal(f.counts.timeLookups, 0)
})

test('removing the final post hides the timeline and releases old navigation targets', (t) => {
  const f = fixture(t, [1])
  f.posts[0].remove()
  f.scroll()
  assert.equal(f.timeline.hidden, true)
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.deepEqual(f.scrolled, [])
  f.list.append(f.makePost(5, 20))
  f.controller.schedule()
  f.flushFrames()
  assert.equal(f.timeline.hidden, true)
})

test('a new timeline element can bind after the original shell is detached', (t) => {
  const f = fixture(t)
  f.shell.remove()
  f.scroll()
  const shell = f.document.createElement('aside')
  f.document.body.append(shell)
  const timeline = f.controller.ensure(shell)
  f.controller.bind()
  f.scroll()
  assert.equal(timeline.querySelector('[data-timeline-current]').textContent, '#3')
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.deepEqual(f.scrolled, [])
  timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.equal(f.scrolled.at(-1).post, f.posts[3])
})

test('repeated schedule requests coalesce into one live geometry update', (t) => {
  const f = fixture(t)
  f.resetCounts()
  f.controller.schedule()
  f.controller.schedule()
  f.window.dispatchEvent(new f.window.Event('scroll'))
  f.window.dispatchEvent(new f.window.Event('resize'))
  assert.equal(f.frames.size, 1)
  f.flushFrames()
  assert.equal(f.counts.layoutReads, 4)
  assert.equal(f.counts.collections, 0)
})

test('discussion-tree screen order preserves the legacy floor-prefix selection rule', (t) => {
  const f = fixture(t)
  f.list.insertBefore(f.posts[3], f.posts[1])
  f.posts[0].top = -300
  f.posts[1].top = 180
  f.posts[2].top = 280
  f.posts[3].top = -100
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖')
  assert.equal(f.timeline.querySelector('[data-timeline-track]').getAttribute('aria-valuenow'), '0')
})

test('live geometry follows image loading, collapse, and resize without recollecting posts', async (t) => {
  const f = fixture(t)
  const image = f.document.createElement('img')
  f.posts[0].append(image)
  f.scroll()
  f.resetCounts()
  f.posts[1].top = 180
  f.posts[2].top = 280
  image.dispatchEvent(new f.window.Event('load'))
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '主帖')
  f.posts[1].top = -120
  f.posts[2].top = -20
  f.posts[0].classList.add('quote-threads-is-collapsed')
  await Promise.resolve()
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#3')
  f.posts[2].top = 120
  f.window.dispatchEvent(new f.window.Event('resize'))
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#2')
  assert.equal(f.counts.collections, 0)
})

test('replacing a timestamp element updates the date without rebuilding the post collection', (t) => {
  const f = fixture(t)
  const stamp = f.document.createElement('time')
  stamp.textContent = 'updated today'
  f.resetCounts()
  f.posts[2].querySelector('.post-time').replaceWith(stamp)
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-date]').textContent, 'updated today')
  assert.equal(f.counts.collections, 0)
})

test('a topic route replacement cannot keep detached posts as click destinations', (t) => {
  const f = fixture(t)
  const nextList = f.document.createElement('ul')
  nextList.className = 'topic-post-list'
  const nextPosts = [f.makePost(1, -100), f.makePost(8, 20)]
  nextList.append(...nextPosts)
  f.list.replaceWith(nextList)
  f.context.page = { type: 'topic', id: 2, page: 1 }
  f.window.history.replaceState(null, '', '/topic/2')
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  f.scroll()
  assert.equal(f.scrolled.at(-1).post, nextPosts[1])
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#8')
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '1 条回复')
})

test('leaving the topic hides the timeline before another scroll can read old posts', (t) => {
  const f = fixture(t)
  f.context.page = { type: 'home', page: 1 }
  f.resetCounts()
  f.scroll()
  assert.equal(f.timeline.hidden, true)
  assert.equal(f.counts.collections, 0)
  assert.equal(f.counts.layoutReads, 0)
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.deepEqual(f.scrolled, [])
})

for (const state of ['hidden', 'disabled']) {
  test(`${state} timelines do not read layout or schedule stale post navigation`, (t) => {
    const f = fixture(t)
    if (state === 'hidden') f.timeline.hidden = true
    else f.context.enabled = false
    f.resetCounts()
    f.scroll()
    assert.equal(f.counts.collections, 0)
    assert.equal(f.counts.layoutReads, 0)
    f.timeline.querySelector('[data-timeline-edge="end"]').click()
    assert.deepEqual(f.scrolled, [])
  })
}

test('unbind cancels the pending frame and releases posts until ensure binds a fresh topic', (t) => {
  const f = fixture(t)
  f.window.dispatchEvent(new f.window.Event('scroll'))
  assert.equal(f.frames.size, 1)
  f.controller.unbind()
  assert.equal(f.frames.size, 0)
  f.list.replaceChildren(f.makePost(7, 20))
  f.controller.schedule()
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  f.resetCounts()
  f.flushFrames()
  assert.equal(f.counts.collections, 0)
  assert.equal(f.counts.layoutReads, 0)
  assert.deepEqual(f.scrolled, [])
  f.controller.ensure(f.shell)
  f.controller.bind()
  f.scroll()
  assert.equal(f.timeline.querySelector('[data-timeline-current]').textContent, '#7')
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '0 条回复')
})

test('mutation callbacks refresh a visible timeline and stop after unbind', async (t) => {
  const f = fixture(t)
  f.list.append(f.makePost(5, 500))
  await Promise.resolve()
  assert.equal(f.frames.size, 1)
  f.flushFrames()
  assert.equal(f.timeline.querySelector('[data-timeline-total]').textContent, '4 条回复')
  f.controller.unbind()
  f.list.append(f.makePost(6, 600))
  await Promise.resolve()
  assert.equal(f.frames.size, 0)
})

test('hiding the timeline releases frame ownership before later post mutations', async (t) => {
  const f = fixture(t)
  f.controller.schedule()
  f.timeline.hidden = true
  await Promise.resolve()
  assert.equal(f.frames.size, 0)
  f.list.append(f.makePost(5, 500))
  f.controller.schedule()
  await Promise.resolve()
  assert.equal(f.frames.size, 0)
  f.timeline.querySelector('[data-timeline-edge="end"]').click()
  assert.deepEqual(f.scrolled, [])
})

test('the perf probe keeps slow update sampling limited to two records per second', (t) => {
  const f = fixture(t)
  f.resetCounts()
  f.scroll()
  assert.equal(f.counts.perfReads, 0)
  f.context.perf = true
  f.scroll()
  f.scroll()
  f.scroll()
  assert.deepEqual(f.emissions, [{ event: 'timeline.update', ms: 9 }, { event: 'timeline.update', ms: 9 }])
  f.context.seconds = 1
  f.scroll()
  assert.deepEqual(f.emissions.at(-1), { event: 'timeline.update', ms: 9 })
  assert.equal(f.emissions.length, 3)
})
