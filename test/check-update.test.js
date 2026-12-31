import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { renderUpdateTab } from '../src/core/panels/update-tab.js'
import { VERSION } from '../src/core/core-version.js'
import {
  SCRIPTS,
  gfJsonUrl,
  parseStoreScript,
  classifyVersion,
  localOxygenVersion,
  installHref,
  hostWindow,
  isLtsChannel,
  ltsDisplayVersion,
} from '../src/check-update.js'
test('检查更新：Greasy Fork JSON 地址与安装页', () => {
  const h = SCRIPTS.find((s) => s.id === 'hydrogen'); const o = SCRIPTS.find((s) => s.id === 'oxygen'); assert.equal(h.gfId, 592914)
  assert.equal(o.gfId, 592915)
  assert.equal(gfJsonUrl(592914), 'https://greasyfork.org/zh-CN/scripts/592914.json')
  assert.equal(gfJsonUrl(592915), 'https://greasyfork.org/zh-CN/scripts/592915.json')
  assert.equal(h.installUrl, 'https://greasyfork.org/zh-CN/scripts/592914-linux-sb-%E6%B0%A2-beta')
  assert.equal(o.installUrl, 'https://greasyfork.org/zh-CN/scripts/592915-linux-sb-%E6%B0%A7-beta')
})
test('检查更新：parseStoreScript 抽出 version / url；缺 version 为 null', () => {
  assert.deepEqual(parseStoreScript({ version: '0.1.32', url: 'https://greasyfork.org/zh-CN/scripts/592914' }), {
    version: '0.1.32',
    url: 'https://greasyfork.org/zh-CN/scripts/592914',
  })
  assert.equal(parseStoreScript({ url: 'https://x' }), null)
  assert.equal(parseStoreScript(null), null); assert.equal(parseStoreScript('0.1.32'), null)
})
test('检查更新：classifyVersion 落后 / 相同 / 比商店新 / 无效', () => {
  assert.equal(classifyVersion('0.1.31', '0.1.32'), 'behind'); assert.equal(classifyVersion('0.1.32', '0.1.32'), 'equal')
  assert.equal(classifyVersion('0.1.33', '0.1.32'), 'ahead'); assert.equal(classifyVersion('foo', '0.1.32'), 'invalid')
  assert.equal(classifyVersion('0.1.32', 'bar'), 'invalid')
})
test('检查更新：localOxygenVersion 看 suite，停用也算已装', () => {
  assert.equal(localOxygenVersion([{ id: 'suite', version: '1.0.83' }]), '1.0.83')
  assert.equal(localOxygenVersion([{ id: 'suite', version: '1.0.83', state: 'disabled' }]), '1.0.83')
  assert.equal(localOxygenVersion([{ id: 'points-ledger', version: '1.0.3' }]), null); assert.equal(localOxygenVersion([]), null)
})
test('检查更新：installHref 空 url 回退', () => {
  assert.equal(installHref({ version: '1', url: 'https://store/h' }, 'https://fallback'), 'https://store/h')
  assert.equal(installHref({ version: '1', url: '' }, 'https://fallback'), 'https://fallback')
  assert.equal(installHref(null, 'https://fallback'), 'https://fallback')
})
test('检查更新：LTS 条目对照 593319', () => {
  const l = SCRIPTS.find((s) => s.id === 'lts'); assert.equal(l.gfId, 593319); assert.equal(l.label, 'LTS')
  assert.equal(l.installUrl, 'https://greasyfork.org/zh-CN/scripts/593319-linux-sb-lts')
})
test('检查更新：isLtsChannel 只认 __LSB_CHANNEL__ === lts', () => {
  const w = hostWindow(); const prevC = w.__LSB_CHANNEL__; const prevV = w.__LSB_LTS_VERSION__
  try {
    w.__LSB_CHANNEL__ = undefined; assert.equal(isLtsChannel(w), false); w.__LSB_CHANNEL__ = 'lts'; w.__LSB_LTS_VERSION__ = '1.0.100'
    assert.equal(isLtsChannel(w), true); assert.equal(ltsDisplayVersion(w), '1.0.100'); w.__LSB_LTS_VERSION__ = ''
    assert.equal(ltsDisplayVersion(w), '')
  } finally {
    w.__LSB_CHANNEL__ = prevC; w.__LSB_LTS_VERSION__ = prevV
  }
})

async function withUpdatePanel(markers, plugins, verify) {
  const dom = new JSDOM('<main></main>')
  const oldDocument = globalThis.document
  const oldWindow = globalThis.unsafeWindow
  try {
    const { window } = dom
    Object.assign(window, markers)
    globalThis.document = window.document
    globalThis.unsafeWindow = window
    const host = window.document.querySelector('main')
    const calls = []
    const rows = Object.fromEntries(plugins.map(({ id, version }) => [id, version]))
    const replies = {
      [gfJsonUrl(592914)]: { version: VERSION },
      [gfJsonUrl(592915)]: { version: rows.suite },
      [gfJsonUrl(593319)]: { version: '3.0.1' },
    }
    const core = {
      plugins: new Map(plugins.map((plugin) => [plugin.id, plugin])),
      net: { json: async (url, options) => {
        calls.push([url, options])
        return replies[url]
      } },
      log() {},
    }
    renderUpdateTab(host, core)
    assert.deepEqual(calls, [], '打开面板本身不应访问商店')
    await verify(host, calls)
  } finally {
    globalThis.document = oldDocument
    globalThis.unsafeWindow = oldWindow
    dom.window.close()
  }
}

test('检查更新：Extra 只显示自身整包版本，不查商店或推荐叠装', async () => {
  await withUpdatePanel({ __LSB_EXTRA_ALL_IN_ONE__: true }, [
    { id: 'points-title-workbench-extra', version: '3.0.7', state: 'disabled' },
    { id: 'suite', version: '1.2.3' },
  ], (host, calls) => {
    assert.deepEqual([...host.querySelectorAll('[data-script]')].map((row) => row.dataset.script), ['extra'])
    assert.match(host.textContent, /H₂O Extra/)
    assert.match(host.textContent, /v3\.0\.7/)
    assert.match(host.textContent, /更新状态未知/)
    assert.match(host.textContent, /未配置 Extra 专用更新来源/)
    assert.match(host.textContent, /请勿与氢、氧或 LTS 同时启用/)
    assert.doesNotMatch(host.textContent, /v1\.2\.3|已是最新|两个都要装/)
    assert.equal(host.querySelector('[data-check], [data-install], a'), null)
    assert.deepEqual(calls, [])
  })
})

test('检查更新：氢氧的比较仍只请求各自商店条目', async () => {
  await withUpdatePanel({}, [{ id: 'suite', version: '1.2.3' }], async (host, calls) => {
    assert.deepEqual([...host.querySelectorAll('[data-script]')].map((row) => row.dataset.script), ['hydrogen', 'oxygen'])
    await host.querySelector('[data-check]').onclick()
    assert.deepEqual(calls, [592914, 592915].map((id) => [gfJsonUrl(id), { external: true }]))
    assert.equal(host.querySelectorAll('.lsb-badge.is-on').length, 2)
  })
})

test('检查更新：LTS 的比较仍只使用其整包版本与商店条目', async () => {
  await withUpdatePanel({ __LSB_CHANNEL__: 'lts', __LSB_LTS_VERSION__: '3.0.1' }, [], async (host, calls) => {
    assert.deepEqual([...host.querySelectorAll('[data-script]')].map((row) => row.dataset.script), ['lts'])
    await host.querySelector('[data-check]').onclick()
    assert.deepEqual(calls, [[gfJsonUrl(593319), { external: true }]])
    assert.match(host.querySelector('[data-script="lts"]').textContent, /v3\.0\.1.*已是最新/)
  })
})
