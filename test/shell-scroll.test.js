import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { installShellScrollBridge, readShellScroll, writeShellScroll } from '../src/shell/scroll.js'
function makeDom() {
  const dom = new JSDOM('<!doctype html><main></main>', { url: 'https://linux.sb/' })
  const root = dom.window.document.querySelector('main'); Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 1200 })
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: 400 })
  return { dom, root }
}
function trackRootReads(root, x = 0, y = 0) {
  const reads = { x: 0, y: 0 }
  Object.defineProperties(root, {
    scrollLeft: {
      configurable: true,
      get() { reads.x += 1; return x },
      set(value) { x = value },
    },
    scrollTop: {
      configurable: true,
      get() { reads.y += 1; return y },
      set(value) { y = value },
    },
  })
  return reads
}
test('shell scroll bridge reads and writes the content root', () => {
  const { dom, root } = makeDom()
  writeShellScroll(root, 6, 48); assert.deepEqual(readShellScroll(root), { x: 6, y: 48 })
  const bridge = installShellScrollBridge({ windowRef: dom.window, root }); dom.window.scrollTo({ left: 12, top: 96 })
  assert.equal(dom.window.scrollX, 12); assert.equal(dom.window.scrollY, 96); assert.deepEqual(bridge.read(), { x: 12, y: 96 }); bridge.dispose()
})
test('installing at the native origin does not read the root scroll position', (t) => {
  const { dom, root } = makeDom()
  t.after(() => dom.window.close()); const reads = trackRootReads(root, 19, 284)
  const bridge = installShellScrollBridge({ windowRef: dom.window, root }); t.after(() => bridge.dispose())
  assert.deepEqual(reads, { x: 0, y: 0 }); assert.deepEqual(bridge.read(), { x: 19, y: 284 })
})
test('installing only reads an axis that has a positive native position to carry', (t) => {
  const { dom, root } = makeDom()
  t.after(() => dom.window.close()); Object.defineProperty(dom.window, 'scrollX', { configurable: true, value: 31 })
  Object.defineProperty(dom.window, 'scrollY', { configurable: true, value: -4 }); const reads = trackRootReads(root, 0, 284)
  const bridge = installShellScrollBridge({ windowRef: dom.window, root }); t.after(() => bridge.dispose())
  assert.deepEqual(reads, { x: 1, y: 0 }); assert.deepEqual(bridge.read(), { x: 31, y: 284 })
})
test('shell scroll bridge carries the existing window position into an empty content root', () => {
  const { dom, root } = makeDom()
  Object.defineProperty(dom.window, 'scrollX', { configurable: true, value: 31 })
  Object.defineProperty(dom.window, 'scrollY', { configurable: true, value: 318 })
  const bridge = installShellScrollBridge({ windowRef: dom.window, root }); assert.deepEqual(readShellScroll(root), { x: 31, y: 318 })
  assert.equal(dom.window.scrollX, 31); assert.equal(dom.window.scrollY, 318); bridge.dispose()
})
test('existing root positions survive installation and native descriptors are restored', (t) => {
  const { dom, root } = makeDom()
  t.after(() => dom.window.close()); Object.defineProperty(dom.window, 'scrollX', { configurable: true, enumerable: false, value: 31 })
  Object.defineProperty(dom.window, 'scrollY', { configurable: true, enumerable: false, get: () => 318 })
  const originalX = Object.getOwnPropertyDescriptor(dom.window, 'scrollX')
  const originalY = Object.getOwnPropertyDescriptor(dom.window, 'scrollY'); const originalTo = dom.window.scrollTo
  const originalBy = dom.window.scrollBy; root.scrollLeft = 19; root.scrollTop = 284; let events = 0
  dom.window.addEventListener('scroll', () => { events += 1 }); const bridge = installShellScrollBridge({ windowRef: dom.window, root })
  assert.deepEqual(bridge.read(), { x: 19, y: 284 }); assert.equal(events, 0); bridge.dispose(); bridge.dispose()
  assert.deepEqual(Object.getOwnPropertyDescriptor(dom.window, 'scrollX'), originalX)
  assert.deepEqual(Object.getOwnPropertyDescriptor(dom.window, 'scrollY'), originalY); assert.equal(dom.window.scrollTo, originalTo)
  assert.equal(dom.window.scrollBy, originalBy)
})
test('scrollTo evaluates option axes before writing either root axis', (t) => {
  const { dom, root } = makeDom()
  t.after(() => dom.window.close()); root.scrollLeft = 19; const bridge = installShellScrollBridge({ windowRef: dom.window, root })
  t.after(() => bridge.dispose()); const result = dom.window.scrollTo({ left: 12, get top() { return root.scrollLeft + 77 } })
  assert.deepEqual(result, { x: 12, y: 96 })
})
test('scrollTo reads the resulting root position once after notifying listeners', (t) => {
  const { dom, root } = makeDom()
  t.after(() => dom.window.close()); const reads = trackRootReads(root); const bridge = installShellScrollBridge({ windowRef: dom.window, root })
  t.after(() => bridge.dispose()); reads.x = 0; reads.y = 0; let events = 0
  dom.window.addEventListener('scroll', () => {
    events += 1; root.scrollTop = 140
  })
  const result = dom.window.scrollTo({ left: 12, top: 96 }); assert.deepEqual(result, { x: 12, y: 140 }); assert.equal(events, 1)
  assert.deepEqual(reads, { x: 1, y: 1 })
})
test('root scroll emits one window scroll event and dispose restores descriptors', () => {
  const { dom, root } = makeDom()
  const originalTo = dom.window.scrollTo; const originalY = dom.window.scrollY; let events = 0
  dom.window.addEventListener('scroll', () => { events += 1 }); const bridge = installShellScrollBridge({ windowRef: dom.window, root })
  root.scrollTop = 120; root.dispatchEvent(new dom.window.Event('scroll')); assert.equal(dom.window.scrollY, 120); assert.equal(events, 1)
  bridge.scrollBy(0, 20); assert.equal(dom.window.scrollY, 140); assert.equal(events, 2); bridge.dispose()
  assert.equal(dom.window.scrollTo, originalTo); assert.equal(dom.window.scrollY, originalY); root.scrollTop = 200
  root.dispatchEvent(new dom.window.Event('scroll')); assert.equal(events, 2)
})
