const directory = '/forum_oauth_apps?view=directory'
const titleColor = 'style="color:#d94b4b"'
const titles = { 35724: '小豆邀请码接力集中帖', 34624: '插入图片支持自定义宽度设置', 35009: '社区表情包功能上线' }
const heading = id => `<a href="/topic/${id}" ${id === 35724 ? titleColor : ''}>${titles[id]}</a>`
const link = id => `<a class="post-title" href="/topic/${id}" ${id === 35724 ? titleColor : ''}>${titles[id]}</a>`
const image = attrs => `<p><img src="/offline/reader-image.svg" ${attrs} loading="lazy" referrerpolicy="no-referrer" decoding="async" fetchpriority="low"></p>`
const relay = `<section id="invite-relay-panel-35724" class="invite-relay-panel" aria-label="邀请码接力" data-invite-relay-panel="35724">
  <div class="invite-relay-panel-head"><strong>邀请码接力</strong></div><span>登录后领取邀请码</span>
  <div class="invite-relay-actions"><button type="button" class="invite-relay-open" data-invite-relay-open="/offline/relay-preview">领取邀请码</button></div></section>`
const topic = (id, content, action = '') => `<div class="post-topic-title nb-editor-title-guard"><h1 class="post-content-title">${heading(id)}</h1></div>
  <ul class="post-list topic-post-list"><li class="post-item post-entry" id="post-${id}" data-floor="1">
  <div class="post-body"><div class="post-head"><span class="post-author">示例</span></div></div>
  <div class="post-content"><div class="nb-editor-post-content">${content}</div></div><div class="quick-reply-main-action">${action}</div></li></ul>`
const cards = `<section class="form-panel forum-oauth-panel forum-oauth-directory"><h2>应用广场</h2>
  <p>已接入LinuxSB登录接口的应用 <a href="/forum_oauth_apps">申请接入 &gt;&gt;</a></p><ul class="forum-oauth-client-list"><li class="forum-oauth-client">
  <div class="forum-oauth-client-head"><strong>示例应用</strong></div><p>离线示例</p><div><a class="btn alt" href="https://example.invalid/" target="_blank" rel="noopener noreferrer">访问应用</a></div></li></ul></section>`
const popup = `<div class="post-random-rewards-popup" data-post-random-rewards-user="7" hidden><div class="post-random-rewards-popup-panel" role="dialog" aria-labelledby="post-random-rewards-popup-title">
  <strong id="post-random-rewards-popup-title"></strong><p data-post-random-rewards-message></p><button type="button" data-post-random-rewards-confirm>确定</button></div></div>`

export function nativeTopicReaderFixtures(css) {
  function page(path, title, panel) {
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} - LINUX SB</title><link rel="canonical" href="https://linux.sb${path}"><style>${css}
    .post-content img{max-width:100%;height:auto}.post-random-rewards-popup:not([hidden]){position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:16px;background:var(--backdrop)}
    .post-random-rewards-popup-panel{display:grid;width:min(100%,400px);padding:26px 22px;background:white}</style>
    <script defer src="/offline/topic-readers.js"></script><script defer src="/offline/base.js"></script><script defer src="/offline/skin.js"></script></head><body>
    <div class="top"><div class="bar"><a class="brand" href="/">LINUX SB</a><nav class="forum-nav"><a class="forum-link forum-enhancements-custom-top-link" href="/forum_oauth_apps">应用接入</a></nav></div></div>
    <main class="wrap"><div class="forum-enhancements-page-content"><div class="home-shell"><div class="forum-layout forum-layout-has-sidebar"><div class="forum-main"><div class="main-panel">${panel}</div></div>
    <aside class="sidebar"></aside></div></div></div></main><div class="modal-backdrop" id="notify-modal" hidden><div class="modal-panel"><div class="modal-head"><strong id="notify-modal-title">提示</strong>
    <button type="button" class="modal-close" data-modal-close aria-label="关闭">×</button></div><div class="modal-body" id="notify-modal-body"></div></div></div>${popup}</body></html>`
  }
  return new Map([
    ['/', page('/', '烧饼社区', `<ul class="post-list">${[35724, 34624, 35009].map(id => `<li class="post-item"><div class="post-body">${link(id)}</div></li>`).join('')}</ul>`)],
    ['/topic/35724', page('/topic/35724', titles[35724], topic(35724, '<p>接力说明</p>', relay))],
    ['/topic/34624', page('/topic/34624', titles[34624], topic(34624, image('alt="百分比图片" data-nb-editor-image-scale="50"') + image('alt="像素图片" width="500"') + heading(35009)))],
    ['/topic/35009', page('/topic/35009', titles[35009], topic(35009, image('alt="朋友" width="64"'), '<a href="/notify/7?quote=示例"><span>私信TA</span></a>'))],
    ['/direct_messages/7', page('/direct_messages/7', '登录', '<h1>登录后查看私信</h1>')],
    [directory, page(directory, '应用广场', `<div class="forum-oauth-panel forum-oauth-workspace">${cards}</div>`)],
  ])
}
