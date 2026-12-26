import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createSkinAsideCardsController } from '../plugins/skin/legacy-aside-cards.js'
function fixture(t, keep = {}) {
  const w = new JSDOM('<aside class="sidebar"></aside><div id="lsb-shell"><aside id="lsb-shell-aside"><section data-lsb-shell-site></section></aside></div>', { url: 'https://linux.sb/' }).window
  const document = w.document; let sides = [document.querySelector('.sidebar')]; const values = new Map([['asideKeep', keep]]); const writes = []
  const controller = createSkinAsideCardsController({
    window: w, document,
    store: { get: (key) => values.get(key), set: (key, value) => { writes.push(key); values.set(key, value) } },
    getSidebars: () => sides, getPage: () => ({ type: 'home' }),
    isSelfUserCard: () => false, isEnabled: () => true, syncOnlineDots: () => {},
  })
  t.after(() => { controller.stop(); controller.restore(); controller.restorePersistent(); w.close() })
  return {
    w, document, controller, writes, side: sides[0], host: document.querySelector('[data-lsb-shell-site]'),
    setSide: (side) => { sides = [side] },
    flush: () => new Promise((resolve) => w.setTimeout(resolve, 0)),
    card(className, text) {
      const node = document.createElement('section')
      node.className = `sidebar-card ${className}`
      node.textContent = text
      return node
    },
  }
}
// Treating the cached card as live would keep the stale card and hide the new one.
test('旧右栏缓存在线卡不阻止真实卡到达，并保持原节点和监听', async (t) => {
  const f = fixture(t, { online: '<section class="sidebar-card online-users-card">缓存人数</section>' }); f.controller.adopt(f.host)
  assert.ok(f.host.querySelector('[data-lsb-aside-keep="online"]')); f.controller.watch(); f.controller.watch()
  const online = f.card('online-users-card', '实时人数'); let clicks = 0; online.addEventListener('click', () => { clicks += 1 })
  f.side.append(online); await f.flush(); assert.equal(f.host.querySelector('.online-users-card'), online)
  assert.equal(f.host.querySelector('[data-lsb-aside-keep="online"]'), null); assert.equal(online.parentNode, f.host); online.click()
  assert.equal(clicks, 1); f.controller.restore(); assert.equal(online.parentNode, f.side); online.click(); assert.equal(clicks, 2)
})
test('live online card does not stop adoption of a late native advertisement', async (t) => {
  const f = fixture(t); f.side.append(f.card('online-users-card', 'Online')); f.controller.adopt(f.host); f.controller.watch()
  const ad = f.card('sidebar-promotions-card', 'Reward'); let clicks = 0; ad.addEventListener('click', () => clicks++); f.side.append(ad)
  await f.flush(); assert.equal(ad.parentNode, f.host); ad.click(); assert.equal(clicks, 1)
})
test('an uninitialized held advertisement cannot delete a recovered ready native card', (t) => {
  const f = fixture(t); const raw = f.card('sidebar-promotions-card', 'Raw'); raw.dataset.sidebarPromotionsBoard = 'user_sidebar'
  f.side.append(raw); f.controller.adopt(f.host); const ready = f.card('sidebar-promotions-card', 'Ready')
  ready.dataset.sidebarPromotionsBoard = 'user_sidebar'; ready.dataset.sidebarPromotionsReady = '1'; let clicks = 0
  ready.addEventListener('click', () => clicks++); f.side.append(ready); f.controller.adopt(f.host)
  assert.equal(f.host.querySelector('.sidebar-promotions-card'), ready); ready.click(); assert.equal(clicks, 1)
  assert.equal(raw.isConnected, false)
})
// Keeping the old observer would either react to the cached page or miss the new page.
test('旧右栏观察器重绑当前侧栏，停止后不再迁移晚到卡', async (t) => {
  const f = fixture(t); f.controller.watch(); const next = f.document.createElement('aside'); next.className = 'sidebar'
  f.document.body.append(next); f.setSide(next); f.controller.watch(); next.innerHTML = '<section class="sidebar-card stats-card">新页统计</section>'
  await f.flush(); const stats = f.host.querySelector('.stats-card'); assert.ok(stats, '新侧栏的变更应被接管'); f.controller.restore()
  const online = f.card('online-users-card', '新页在线'); next.append(online); f.controller.watch(); f.side.append(f.card('stats-card', '旧页变更'))
  await f.flush(); assert.equal(online.parentNode, next, '旧侧栏变更不应触发新页扫描'); next.append(f.document.createTextNode('更新')); await f.flush()
  assert.equal(online.parentNode, next, '无关文本变更不应扫描卡片'); next.append(f.card('stats-card', '当前页更新')); await f.flush()
  assert.equal(online.parentNode, f.host); f.controller.stop(); f.controller.restore(); const late = f.card('daily-hot-topics-card', '停止后热帖')
  next.append(late); await f.flush(); assert.equal(late.parentNode, next); assert.equal(f.host.children.length, 0)
})
test('unchanged sidebar snapshots do not rewrite storage', (t) => {
  const f = fixture(t); f.side.append(f.card('stats-card', 'Stats'), f.card('online-users-card', 'Online')); f.controller.adopt(f.host)
  const writes = f.writes.length; f.controller.adopt(f.host); assert.equal(f.writes.length, writes)
  f.host.querySelector('.stats-card').textContent = 'Changed stats'; f.controller.adopt(f.host); assert.equal(f.writes.length, writes + 1)
})
test('native node updates card is adopted without cloning and restored with its links intact', (t) => {
  const f = fixture(t); const card = f.card('quick-card node-updates-card', '')
  card.innerHTML = '<h2>节点更新</h2><ul class="node-updates-list"><li><a href="/node/7"><span class="node-updates-name">技术交流</span></a></li></ul>'
  const before = f.card('stats-card', 'Stats'); const after = f.card('online-users-card', 'Online'); const link = card.querySelector('a')
  let clicks = 0; link.addEventListener('click', event => { event.preventDefault(); clicks++ }); f.side.append(before, card, after)
  f.controller.adopt(f.host); f.controller.adopt(f.host); assert.equal(card.parentNode, f.host)
  assert.equal(f.host.querySelectorAll('.node-updates-card').length, 1); assert.equal(f.host.querySelector('.node-updates-card a'), link)
  link.click(); assert.equal(clicks, 1)
  assert.deepEqual(f.writes, ['asideKeep'], 'route-specific node updates must not become a cached sidebar fallback'); f.controller.restore()
  assert.equal(card.parentNode, f.side); assert.deepEqual([...f.side.children], [before, card, after]); link.click(); assert.equal(clicks, 2)
})
test('node updates arriving after initialization are adopted and detached-route cards do not persist', async (t) => {
  const f = fixture(t); f.controller.watch(); const old = f.card('node-updates-card', 'Old nodes'); f.side.append(old); await f.flush()
  assert.equal(old.parentNode, f.host); f.side.remove(); const next = f.document.createElement('aside'); next.className = 'sidebar'
  f.document.body.append(next); f.setSide(next); f.controller.pruneDetached(); f.controller.watch()
  const current = f.card('node-updates-card', 'Current nodes'); next.append(current); await f.flush(); assert.equal(old.isConnected, false)
  assert.equal(current.parentNode, f.host); assert.equal(f.host.querySelectorAll('.node-updates-card').length, 1); f.controller.restore()
  assert.equal(current.parentNode, next); assert.equal(f.writes.length, 0)
})
test('旧三段式右栏从原生左栏接管站务公告与每日之星，停用后归还原左栏', (t) => {
  const w = new JSDOM('<div class="forum-enhancements-left-fixed"><nav class="forum-enhancements-left-navigation"></nav><section class="card sidebar-card quick-card forum-enhancements-left-announcements">站务公告</section><section class="card sidebar-card quick-card daily_star_card">发帖之星</section></div><aside class="sidebar"></aside><div id="lsb-shell"><aside id="lsb-shell-aside"><section data-lsb-shell-site></section></aside></div>', { url: 'https://linux.sb/' }).window
  const document = w.document
  const rail = document.querySelector('.forum-enhancements-left-fixed')
  const host = document.querySelector('[data-lsb-shell-site]')
  const ann = rail.querySelector('.forum-enhancements-left-announcements')
  const star = rail.querySelector('.daily_star_card')
  const controller = createSkinAsideCardsController({
    window: w, document, store: { get: () => null, set: () => {} },
    getSidebars: () => [...document.querySelectorAll('aside.sidebar')],
    getLeftRails: () => [...document.querySelectorAll('.forum-enhancements-left-fixed')],
    getPage: () => ({ type: 'home' }), isSelfUserCard: () => false, isEnabled: () => true, syncOnlineDots: () => {},
  })
  t.after(() => { controller.stop(); controller.restore(); controller.restorePersistent(); w.close() })
  controller.adopt(host)
  assert.equal(ann.parentNode, host); assert.equal(star.parentNode, host)
  controller.restore()
  assert.equal(ann.parentNode, rail); assert.equal(star.parentNode, rail)
})
