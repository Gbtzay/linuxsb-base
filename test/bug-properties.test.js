/** 把修过的关键 bug 固化为确定性属性测试（无外部依赖，失败时输出种子与反例）。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { Bus } from '../src/bus.js'
import { clone, idFrom, satisfies } from '../src/util.js'
import { Election } from '../src/election.js'
import { snapRect, sanitizeShellLayout } from '../src/shell/layout.js'
import { ROUTES, detectPage, snapshot, readTopicTitle } from '../src/site.js'
import { skinCss } from '../plugins/skin/styles.js'
import { createSkinAsideCardsController } from '../plugins/skin/legacy-aside-cards.js'
import { createSkinSiteCardsController } from '../plugins/skin/site-cards-controller.js'
import { createSkinNavigation } from '../plugins/skin/navigation.js'
import { createSkinSpaDocumentController } from '../plugins/skin/spa-document.js'
import { createSkinProfileController } from '../plugins/skin/profile-controller.js'
import { createSkinOnlineController } from '../plugins/skin/online-controller.js'
import { createSkinTopbarController } from '../plugins/skin/topbar-controller.js'

function createRng(seed) {
  let state = seed >>> 0
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    bool(p = 0.5) { return this.next() < p },
    int(min, max) { return min + Math.floor(this.next() * (max - min + 1)) },
    pick(arr) { return arr[this.int(0, arr.length - 1)] },
    shuffle(arr) {
      const out = arr.slice()
      for (let i = out.length - 1; i > 0; i--) {
        const j = this.int(0, i)
        ;[out[i], out[j]] = [out[j], out[i]]
      }
      return out
    },
    subset(arr) { return arr.filter(() => this.bool()) },
  }
}

function forAll(seed, runs, generate, check) {
  const rng = createRng(seed)
  for (let i = 0; i < runs; i++) {
    const sample = generate(rng, i)
    try {
      check(sample, i)
    } catch (err) {
      err.message = `[seed=${seed} run=${i}] ${err.message}\nsample=${JSON.stringify(sample)}`
      throw err
    }
  }
}

test('属性 1：旧三段式样式在任意开关组合下始终直接隐藏原生侧栏与左栏，且不隐藏移动抽屉', () => {
  const bools = [false, true]
  for (const typography of bools) {
    for (const density of ['舒适', '紧凑']) {
      for (const codeblock of bools) {
        for (const floors of bools) {
          for (const measure of bools) {
            const cfg = { shell: true, typography, density, codeblock, floors, measure }
            const css1 = skinCss(cfg, { shellActive: true, uiMode: 'legacy' })
            const css2 = skinCss(cfg, { shellActive: true, uiMode: 'legacy' })
            assert.strictEqual(css1, css2, '相同配置位掩码应命中样式缓存')
            assert.match(css1, /html\.lsb-skin-shell-on aside\.sidebar:not\(#mobile-menu-drawer\):not\(\.mobile-menu-drawer\)/)
            assert.match(css1, /html\.lsb-skin-shell-on \.forum-enhancements-left-fixed/)
            assert.doesNotMatch(css1, /#mobile-menu-drawer\s*\{[^}]*display:\s*none/)
          }
        }
      }
    }
  }
})

test('属性 2：旧三段式右栏对任意侧栏与左栏卡片子集、顺序与缓存均幂等接管、替换缓存并完整归还', () => {
  const ALL_CARDS = [
    { kind: 'promo', origin: 'side', cls: 'sidebar-promotions-card', text: '显示广告', keepSlot: null },
    { kind: 'hot', origin: 'side', cls: 'quick-card daily-hot-topics-card', text: '每日热榜', keepSlot: null },
    { kind: 'stats', origin: 'side', cls: 'stats-card', text: '站点统计', keepSlot: 'stats' },
    { kind: 'online', origin: 'side', cls: 'online-users-card', text: '当前在线', keepSlot: 'online' },
    { kind: 'ann', origin: 'rail', cls: 'quick-card forum-enhancements-left-announcements', text: '站务公告', keepSlot: null },
    { kind: 'star', origin: 'rail', cls: 'quick-card daily_star_card', text: '发帖之星', keepSlot: null },
  ]
  forAll(20261206, 40, (rng) => ({
    cards: rng.shuffle(rng.subset(ALL_CARDS)),
    keepStats: rng.bool(),
    keepOnline: rng.bool(),
    adoptRounds: rng.int(1, 3),
  }), ({ cards, keepStats, keepOnline, adoptRounds }) => {
    const dom = new JSDOM(
      '<main><div class="forum-enhancements-left-fixed"><nav></nav></div><aside class="sidebar"></aside></main>' +
      '<div id="lsb-shell"><aside id="lsb-shell-aside"><section data-lsb-shell-site></section></aside></div>',
      { url: 'https://linux.sb/' },
    )
    const { window } = dom
    const { document } = window
    const rail = document.querySelector('.forum-enhancements-left-fixed')
    const side = document.querySelector('aside.sidebar')
    const host = document.querySelector('[data-lsb-shell-site]')
    const storeMap = new Map([['asideKeep', {
      ...(keepStats ? { stats: '<section class="sidebar-card stats-card">缓存统计</section>' } : {}),
      ...(keepOnline ? { online: '<section class="sidebar-card online-users-card">缓存在线</section>' } : {}),
    }]])
    const controller = createSkinAsideCardsController({
      window, document,
      store: { get: (k) => storeMap.get(k), set: (k, v) => storeMap.set(k, v) },
      getSidebars: () => [side], getLeftRails: () => [rail],
      getPage: () => ({ type: 'home' }), isSelfUserCard: () => false, isEnabled: () => true, syncOnlineDots: () => {},
    })
    try {
      // Simulate shell mounting before late-arriving native cards.
      controller.adopt(host)
      const nodes = cards.map((spec) => {
        const el = document.createElement('section')
        el.className = `card sidebar-card ${spec.cls}`
        el.dataset.testKind = spec.kind
        el.textContent = spec.text
        ;(spec.origin === 'rail' ? rail : side).append(el)
        return { spec, el }
      })
      for (let r = 0; r < adoptRounds; r++) controller.adopt(host)

      for (const { spec, el } of nodes) {
        assert.equal(el.parentNode, host, `${spec.kind} 必须被接管到右栏`)
        assert.equal(host.querySelectorAll(`[data-test-kind="${spec.kind}"]`).length, 1, `${spec.kind} 不能重复`)
        if (spec.keepSlot) {
          assert.equal(host.querySelector(`[data-lsb-aside-keep="${spec.keepSlot}"]`), null, `${spec.keepSlot} 实卡到达后必须移除缓存兜底`)
        }
      }
      controller.restore()
      controller.restorePersistent()
      for (const { spec, el } of nodes) {
        assert.equal(el.parentNode, spec.origin === 'rail' ? rail : side, `${spec.kind} 必须归还原父容器`)
      }
    } finally {
      controller.stop()
      window.close()
    }
  })
})

test('属性 3：iOS 27 单画布站点卡片在侧栏与左栏任意分布下精确接管、过滤个人卡并无残留归还', () => {
  const POOL = [
    { id: 'promo', origin: 'side', cls: 'sidebar-card sidebar-promotions-card', adopt: true },
    { id: 'hot', origin: 'side', cls: 'sidebar-card daily-hot-topics-card', adopt: true },
    { id: 'stats', origin: 'side', cls: 'sidebar-card stats-card', adopt: true },
    { id: 'online', origin: 'side', cls: 'sidebar-card online-users-card', adopt: true },
    { id: 'me', origin: 'side', cls: 'sidebar-card user-card', adopt: false },
    { id: 'drawer', origin: 'side', cls: 'sidebar-card mobile-menu-drawer', adopt: false },
    { id: 'ann', origin: 'rail', cls: 'sidebar-card forum-enhancements-left-announcements', adopt: true },
    { id: 'star', origin: 'rail', cls: 'sidebar-card daily_star_card', adopt: true },
  ]
  forAll(20261211, 40, (rng) => rng.shuffle(rng.subset(POOL)), (items) => {
    const dom = new JSDOM(
      '<main><div class="forum-enhancements-left-fixed"><nav id="left-nav"></nav></div><aside class="sidebar"></aside></main><div id="host"></div>',
      { url: 'https://linux.sb/' },
    )
    const { document } = dom.window
    const rail = document.querySelector('.forum-enhancements-left-fixed')
    const side = document.querySelector('aside.sidebar')
    const host = document.getElementById('host')
    const controller = createSkinSiteCardsController({
      document, getSidebars: () => [side], getLeftRails: () => [rail],
    })
    try {
      const created = items.map((item) => {
        const el = document.createElement('section')
        el.id = item.id
        el.className = item.cls
        ;(item.origin === 'rail' ? rail : side).append(el)
        return { item, el }
      })
      const initialSideOrder = [...side.children].map((n) => n.id)
      const initialRailOrder = [...rail.children].map((n) => n.id)
      controller.sync(host)
      controller.sync(host)
      for (const { item, el } of created) {
        if (item.adopt) assert.equal(el.parentNode, host, `${item.id} 应进入站点卡宿主`)
        else assert.equal(el.parentNode, side, `非站点卡 ${item.id} 不应被接管`)
      }
      controller.restore({ releasePersistent: true })
      assert.deepEqual([...side.children].map((n) => n.id), initialSideOrder)
      assert.deepEqual([...rail.children].map((n) => n.id), initialRailOrder)
      assert.equal([...side.childNodes, ...rail.childNodes].filter((n) => n.nodeType === 8).length, 0)
    } finally {
      controller.restore({ releasePersistent: true })
      dom.window.close()
    }
  })
})

test('属性 4：静态列表路由（含优选榜）在任意尾斜杠、页码与主题行下识别、快照、文案与 SPA 准入一致', () => {
  const ROUTES = [
    ['/resource_vote_ranking', 'resource_vote_ranking', '优选'],
    ['/topic_featured', 'featured', '精华'],
    ['/hot_discussions', 'hot_discussions', '热议'],
    ['/unread_topic_notice_footprint', 'footprint', '足迹'],
  ]
  forAll(20261212, 40, (rng) => {
    const [path, type, label] = rng.pick(ROUTES)
    const slashes = '/'.repeat(rng.int(0, 2))
    const page = rng.int(1, 20)
    const topicIds = Array.from({ length: rng.int(0, 6) }, (_, idx) => rng.int(1, 50000) + idx)
    return { path, type, label, href: `https://linux.sb${path}${slashes}${page > 1 ? `?p=${page}` : ''}`, topicIds }
  }, ({ type, label, href, topicIds }) => {
    const rows = topicIds.map((id) => `<li class="post-item"><a class="post-title" href="/topic/${id}">帖子 ${id}</a></li>`).join('')
    const dom = new JSDOM(`<main class="wrap"><ul class="post-list">${rows}</ul></main>`, { url: href })
    const { window } = dom
    const { document } = window
    try {
      const page = detectPage(window.location)
      assert.equal(page.type, type)
      const snap = snapshot(document, window.location)
      assert.equal(snap.page.type, type)
      assert.deepEqual(snap.list.map((x) => x.id), topicIds)
      const nav = createSkinNavigation({
        document, getPage: () => page, getForums: () => [], readForums: () => [],
        getLocation: () => window.location, store: { get: () => null, set: () => {} },
        homeSorted: (s) => `/index.php?sort=${s}`,
      })
      assert.equal(nav.locationText(), label)
      const spaDoc = createSkinSpaDocumentController({
        window, document, getConfig: () => ({ shell: true, topicSpa: true }),
        findRouteOutlet: (d = document) => d.querySelector('main.wrap'),
        nativeLeftRails: () => [], lifecycle: {}, applyHistory: () => {},
      })
      assert.equal(spaDoc.accepts(href), true)
    } finally {
      window.close()
    }
  })
})

test('属性 5：含原生生命周期控件（含聚宝盆、红包、关注、投票等）的页面绝不提交 SPA 软跳', () => {
  const CONTROLS = [
    '<div data-jubaopen-publish-url="/jubaopen"></div>',
    '<div data-jubaopen-reply="1"></div>',
    '<div data-resource-vote-recent="1"></div>',
    '<form class="red-packet-compose"></form>',
    '<form class="red-packet-topup-form"></form>',
    '<span class="user-follow-action-marker"></span>',
    '<span class="user-block-action-marker"></span>',
    '<div data-topic-management-locked="1"></div>',
    '<div data-topic-management-closed="1"></div>',
    '<div data-node-composer-root="1"></div>',
  ]
  const PATHS = ['/', '/index.php?sort=post', '/resource_vote_ranking', '/topic/123', '/forum/1', '/node/7']
  forAll(20261213, 50, (rng) => ({
    control: rng.pick(CONTROLS),
    inRemote: rng.bool(),
    path: rng.pick(PATHS),
  }), ({ control, inRemote, path }) => {
    const dom = new JSDOM(`<main class="wrap">${inRemote ? '' : control}</main>`, { url: `https://linux.sb${path}` })
    const { window } = dom
    const { document } = window
    try {
      const spaDoc = createSkinSpaDocumentController({
        window, document, getConfig: () => ({ shell: true, topicSpa: true }),
        findRouteOutlet: (d = document) => d.querySelector('main.wrap'),
        nativeLeftRails: () => [], lifecycle: {}, applyHistory: () => {},
      })
      const remote = document.createElement('main')
      remote.innerHTML = inRemote ? control : '<div>普通内容</div>'
      assert.equal(spaDoc.canCommit(remote, { target: `https://linux.sb${path}` }), false)
    } finally {
      window.close()
    }
  })
})

test('属性 6：资料卡本人识别对任意 UID 对与路径变体绝不发生前缀或跨站误判', () => {
  forAll(20261214, 80, (rng) => {
    const myUid = rng.int(1, 99999)
    const variant = rng.pick(['exact', 'slash', 'query', 'prefix', 'other', 'external', 'topic'])
    let href
    if (variant === 'exact') href = `/user/${myUid}`
    else if (variant === 'slash') href = `/user/${myUid}/`
    else if (variant === 'query') href = `/user/${myUid}?tab=topics`
    else if (variant === 'prefix') href = `/user/${myUid}${rng.int(0, 9)}`
    else if (variant === 'other') href = `/user/${myUid + rng.int(1, 500)}`
    else if (variant === 'external') href = `https://evil.example/user/${myUid}`
    else href = `/topic/${myUid}?next=/user/${myUid}`
    return { myUid, variant, href, expected: ['exact', 'slash', 'query'].includes(variant) }
  }, ({ myUid, href, expected }) => {
    const dom = new JSDOM(`<aside class="sidebar"><section class="sidebar-card user-card"><a class="user-name" href="${href}">用户</a></section></aside>`, { url: 'https://linux.sb/' })
    const { window } = dom
    const { document } = window
    try {
      const profile = createSkinProfileController({
        window, document, getPage: () => ({ type: 'home' }), getMe: () => ({ uid: myUid }),
        getSidebars: () => [...document.querySelectorAll('aside.sidebar')],
        getSelfHost: () => null, getViewport: () => ({ width: 1440 }),
      })
      assert.equal(profile.isSelfUserCard(document.querySelector('.user-card')), expected)
    } finally {
      window.close()
    }
  })
})

test('属性 7：在线绿点对任意在线集合精确同步且永不篡改原生在线人数文本', () => {
  forAll(20261215, 40, (rng) => {
    const allIds = Array.from({ length: rng.int(2, 10) }, (_, i) => String(100 + i))
    const onlineIds = rng.subset(allIds)
    const nativeCountText = `在线会员 ${rng.int(1, 500)} 人，游客 ${rng.int(1, 2000)} 人`
    const formats = allIds.map(() => rng.pick(['pretty', 'query', 'attr']))
    return { allIds, onlineIds, nativeCountText, formats }
  }, ({ allIds, onlineIds, nativeCountText, formats }) => {
    const avatars = allIds.map((id, idx) => {
      if (formats[idx] === 'pretty') return `<a href="/user/${id}"><img class="avatar-img" data-uid="${id}"></a>`
      if (formats[idx] === 'query') return `<a href="/index.php?a=user&id=${id}"><img class="avatar-img" data-uid="${id}"></a>`
      return `<div data-online-user-id="${id}"><img class="avatar-img" data-uid="${id}"></div>`
    }).join('')
    const dom = new JSDOM(
      `<span data-online-users-ids="${onlineIds.join(',')}" data-online-users-label="在线" hidden></span>` +
      `<div class="online-users-card"><span class="online-count">${nativeCountText}</span></div>` +
      `<div id="list">${avatars}</div>`,
      { url: 'https://linux.sb/' },
    )
    const { window } = dom
    const { document } = window
    try {
      const online = createSkinOnlineController({
        window, document, request: async () => ({ ok: false }),
        isEnabled: () => true, isChallengeDocument: () => false,
      })
      assert.equal(online.syncDots(), true)
      const onlineSet = new Set(onlineIds)
      for (const img of document.querySelectorAll('img.avatar-img')) {
        const uid = img.dataset.uid
        const hasDot = !!img.parentElement.querySelector('.online-users-dot')
        assert.equal(hasDot, onlineSet.has(uid), `uid=${uid} 绿点状态应与在线名单一致`)
      }
      assert.equal(document.querySelector('.online-count').textContent, nativeCountText)
    } finally {
      window.close()
    }
  })
})

test('属性 8：顶栏站点入口收集对任意插件链接、重复链接、个人/垃圾/退役链接保持去重过滤并可归还', () => {
  const VALID = [
    ['/nodes', '节点'],
    ['/leaderboard?type=points', '用户榜单'],
    ['/invite_center', '邀请中心'],
    ['/gacha', '称号中心'],
    ['/forum_oauth_apps?view=directory', '应用接入'],
  ]
  const JUNK = [
    ['/user/123', '个人主页'],
    ['/profile', '我的设置'],
    ['/x', '12345'],
    ['/ai-workbench', 'AI 工作台'],
    ['/ai-copilot', '✨AI副驾'],
  ]
  forAll(20261216, 35, (rng) => ({
    valid: rng.shuffle(rng.subset(VALID)),
    duplicateFirst: rng.bool(),
    junk: rng.subset(JUNK),
  }), ({ valid, duplicateFirst, junk }) => {
    const anchors = [
      ...valid.map(([href, label], i) => `<a class="${i % 2 === 0 ? 'plugin-top-menu-link' : 'forum-enhancements-custom-top-link'}" href="${href}">${label}</a>`),
      ...(duplicateFirst && valid.length ? [`<a class="plugin-top-menu-link" href="${valid[0][0]}">${valid[0][1]}</a>`] : []),
      ...junk.map(([href, label]) => `<a class="plugin-top-menu-link" href="${href}">${label}</a>`),
    ].join('')
    const dom = new JSDOM(`<div class="top"><div class="bar">${anchors}</div></div><nav id="host"></nav>`, { url: 'https://linux.sb/' })
    const { window } = dom
    const { document } = window
    const host = document.getElementById('host')
    const bar = document.querySelector('.top .bar')
    const initialCount = bar.children.length
    const topbar = createSkinTopbarController({
      window, document, store: { get: () => [], set: () => {} },
      isEnabled: () => true, getWidthClass: () => 'wide', getTopStatus: () => null,
    })
    try {
      topbar.adoptTopExtras(host)
      const adoptedHrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))
      assert.equal(new Set(adoptedHrefs).size, adoptedHrefs.length, '顶栏入口按 URL 严格去重')
      assert.deepEqual([...adoptedHrefs].sort(), valid.map(([href]) => href).sort(), '有效插件链接全部保留且无垃圾/个人/退役链接泄漏')
      topbar.restoreTopExtras()
      assert.equal(host.children.length, 0)
      assert.equal(bar.children.length, initialCount)
    } finally {
      topbar.stopExtrasWatch()
      window.close()
    }
  })
})

test('属性 9：readTopicTitle 对任意标题与可用率徽章剥离徽章且不修改原 DOM', () => {
  const WORDS = ['烧饼社区', 'Node.js', 'Claude', '优选榜', '100% 实测', '修复/适配', 'v2.4.14']
  forAll(20261217, 60, (rng) => ({
    title: Array.from({ length: rng.int(1, 4) }, () => rng.pick(WORDS)).join(' '),
    rates: Array.from({ length: rng.int(0, 3) }, () => `${rng.int(1, 100)}%`),
  }), ({ title, rates }) => {
    const badges = rates.map((r) => `<span class="resource_vote-rate">${r}</span>`).join('')
    const dom = new JSDOM(`<a class="post-title">${title}${badges}</a>`, { url: 'https://linux.sb/' })
    try {
      const el = dom.window.document.querySelector('a.post-title')
      const beforeHtml = el.innerHTML
      assert.equal(readTopicTitle(el), title)
      assert.equal(el.innerHTML, beforeHtml, '读取标题不能篡改原 DOM')
    } finally {
      dom.window.close()
    }
  })
})

test('属性 10：idFrom 精确提取路径 ID，Bus.offOwner 彻底清理指定 owner 不伤及他人', () => {
  const PREFIXES = ['topic', 'user', 'forum', 'node', 'notify']
  forAll(20261218, 80, (rng) => ({
    prefix: rng.pick(PREFIXES),
    id: rng.int(1, 999999),
    suffix: rng.pick(['', '/', '?p=2', '#floor-3', '/extra?x=1']),
  }), ({ prefix, id, suffix }) => {
    assert.equal(idFrom(`/${prefix}/${id}${suffix}`, prefix), id)
    assert.equal(idFrom(`/other/${id}${suffix}`, prefix), null)
    assert.equal(idFrom(`/${prefix}/abc`, prefix), null)
  })

  forAll(20261219, 30, (rng) => ({
    events: Array.from({ length: rng.int(2, 6) }, (_, i) => `ns${rng.int(1, 3)}:ev${i}`),
    victimSubs: rng.int(1, 5),
    survivorSubs: rng.int(1, 5),
  }), ({ events, victimSubs, survivorSubs }) => {
    const bus = new Bus()
    let victimHits = 0
    let survivorHits = 0
    for (let i = 0; i < victimSubs; i++) {
      const ev = i === 0 ? '*' : events[i % events.length]
      bus.on(ev, () => { victimHits += 1 }, { owner: 'victim' })
    }
    const survivorEvents = []
    for (let i = 0; i < survivorSubs; i++) {
      const ev = events[i % events.length]
      survivorEvents.push(ev)
      bus.on(ev, () => { survivorHits += 1 }, { owner: 'survivor' })
    }
    bus.offOwner('victim')
    for (const ev of events) bus.emit(ev, { ok: true })
    assert.equal(victimHits, 0, 'offOwner 后被清理插件不应再收到任何事件')
    assert.equal(survivorHits, survivorEvents.length, '其它插件监听次数必须完整保留')
  })
})

test('属性 11：Bus.emit 非 raw 模式下多监听器与 sticky 回放相互完全隔离', () => {
  forAll(20261220, 40, (rng) => ({
    initial: rng.int(1, 1000),
    mutated: rng.int(1001, 2000),
    sticky: rng.bool(),
    useWildcard: rng.bool(),
  }), ({ initial, mutated, sticky, useWildcard }) => {
    const bus = new Bus()
    const seen = []
    if (useWildcard) bus.on('ns:*', (d) => { seen.push(d.nested.v); d.nested.v = mutated }, { owner: 'w' })
    bus.on('ns:ev', (d) => { seen.push(d.nested.v); d.nested.v = mutated + 1 }, { owner: 'a' })
    bus.on('ns:ev', (d) => { seen.push(d.nested.v) }, { owner: 'b' })
    const payload = { nested: { v: initial } }
    bus.emit('ns:ev', payload, { sticky })
    assert.equal(payload.nested.v, initial, '发送方原对象不可被修改')
    assert.ok(seen.every((v) => v === initial), '所有监听器必须收到未被前序监听器污染的值')
    if (sticky) {
      let late = null
      bus.on('ns:ev', (d) => { late = d.nested.v }, { owner: 'late' })
      assert.equal(late, initial, 'sticky 回放不可被先前的监听器污染')
    }
  })
})

test('属性 12：clone 对任意可序列化/日期/正则/环引用结构返回独立副本，含不可克隆函数时显式回退原值', () => {
  forAll(20261221, 40, (rng) => ({
    a: rng.int(-999, 999),
    b: `v-${rng.int(0, 999)}`,
    ts: rng.int(1_600_000_000_000, 1_900_000_000_000),
    cyclic: rng.bool(),
  }), ({ a, b, ts, cyclic }) => {
    const orig = { a, b, d: new Date(ts), re: new RegExp(b, 'i'), arr: [a, { b }] }
    if (cyclic) orig.self = orig
    const copy = clone(orig)
    assert.notEqual(copy, orig)
    assert.equal(copy.a, a); assert.equal(copy.b, b)
    assert.equal(copy.d.getTime(), ts); assert.notEqual(copy.d, orig.d)
    assert.equal(copy.re.source, b); assert.notEqual(copy.re, orig.re)
    if (cyclic) assert.equal(copy.self, copy)
    copy.arr[1].b = 'mutated'
    assert.equal(orig.arr[1].b, b)
    const withFn = { a, fn() { return a } }
    assert.equal(clone(withFn), withFn, '含不可克隆函数按既定契约回退原值而不静默丢弃方法')
  })
})

test('属性 13：satisfies 严格遵守 ^0.0.x 语义、拒绝尾部垃圾且缓存键抗空字节投毒', () => {
  forAll(20261222, 60, (rng) => ({
    patch: rng.int(0, 20),
    delta: rng.int(1, 5),
    junk: rng.pick(['garbage', '.999', 'beta', '!']),
  }), ({ patch, delta, junk }) => {
    assert.equal(satisfies(`0.0.${patch}`, `^0.0.${patch}`), true)
    assert.equal(satisfies(`0.0.${patch + delta}`, `^0.0.${patch}`), false, '^0.0.x 不得匹配更高 patch')
    assert.equal(satisfies(`1.0.${patch}`, `=1.0.${patch}${junk}`), false, '非法后缀不得匹配')
    satisfies(`1.0.${patch}\0*`, '')
    assert.equal(satisfies(`1.0.${patch}`, '*\0'), false, '空字节缓存键不得发生跨参数投毒')
  })
})

test('属性 14：Election.stop() 在任意 scope（含默认空串）下作为主节点均广播 leaving', () => {
  forAll(20261223, 30, (rng) => ({
    scope: rng.pick(['', 'unread', 'skin', `s-${rng.int(1, 99)}`]),
    id: `tab-${rng.int(1, 9999)}`,
  }), ({ scope, id }) => {
    const posted = []
    const tabs = { on: () => () => {}, post: (_ch, msg) => posted.push(msg) }
    const election = new Election(tabs, { id, scope })
    election.promote()
    posted.length = 0
    election.stop()
    assert.equal(posted.length, 1)
    assert.deepEqual(posted[0], { id, role: 'leaving', scope })
  })
})

test('属性 15：snapRect 与 sanitizeShellLayout 在任意正视口尺寸（含小于 min）下恒不越界', () => {
  forAll(20261224, 60, (rng) => ({
    bw: rng.int(40, 1920),
    bh: rng.int(40, 1200),
    minW: rng.int(120, 320),
    minH: rng.int(80, 240),
    x: rng.int(-500, 2500),
    y: rng.int(-500, 2500),
    w: rng.int(-100, 2500),
    h: rng.int(-100, 2500),
  }), ({ bw, bh, minW, minH, x, y, w, h }) => {
    const r = snapRect({ x, y, width: w, height: h }, { bounds: { x: 0, y: 0, width: bw, height: bh }, min: { width: minW, height: minH } })
    assert.ok(r.x >= 0 && r.y >= 0 && r.width >= 1 && r.height >= 1)
    assert.ok(r.x + r.width <= bw, `x+w (${r.x + r.width}) 超过 bounds.width (${bw})`)
    assert.ok(r.y + r.height <= bh, `y+h (${r.y + r.height}) 超过 bounds.height (${bh})`)
    const layout = sanitizeShellLayout(
      { windows: { nav: { x, y, width: w, height: h } } },
      { width: bw, height: bh, registry: [{ id: 'nav', min: { width: minW, height: minH } }] },
    )
    const nav = layout.windows.nav
    assert.ok(nav.x >= 0 && nav.y >= 0 && nav.x + nav.width <= bw && nav.y + nav.height <= bh)
  })
})

test('属性 16：ROUTES.searchResults 与 detectPage / snapshot / navigation 往返一致', () => {
  const FIELDS = ['title', 'body', 'reply']
  const QUERIES = ['claude', '烧饼', 'node.js', '优选 榜']
  forAll(20261225, 40, (rng) => ({
    q: rng.pick(QUERIES),
    field: rng.pick(FIELDS),
    p: rng.int(1, 15),
  }), ({ q, field, p }) => {
    const href = ROUTES.searchResults(q, field, p)
    const url = new URL(href, 'https://linux.sb')
    const page = detectPage(url)
    assert.deepEqual(page, { type: 'search', query: q, field, page: p })
    const dom = new JSDOM('<ul class="post-list"><li class="post-item"><a class="post-title" href="/topic/42">命中帖</a></li></ul>', { url: url.href })
    try {
      const snap = snapshot(dom.window.document, dom.window.location)
      assert.equal(snap.page.type, 'search')
      assert.equal(snap.list.length, 1)
      const nav = createSkinNavigation({
        document: dom.window.document, getPage: () => page, getForums: () => [], readForums: () => [],
        getLocation: () => dom.window.location, store: { get: () => null, set: () => {} },
        homeSorted: (s) => `/index.php?sort=${s}`,
      })
      assert.equal(nav.locationText(), '站内搜索')
    } finally {
      dom.window.close()
    }
  })
})
