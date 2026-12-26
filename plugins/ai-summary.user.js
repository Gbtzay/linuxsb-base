// ==UserScript==
// @name         LSB·AI 总结
// @namespace    https://linux.sb/
// @version      1.4.0
// @description  帖子页一键调用 OpenAI 或 Anthropic 接口总结全帖（可选汇总所有分页，结果按风格/范围分槽缓存）。需要 LINUX.SB 基座。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'

  const manifest = {
    id: 'ai-summary', name: 'AI 总结', version: '1.4.0',
    description: '调用 OpenAI 或 Anthropic 接口总结当前帖子；氢面板「AI 历史」可回看全部记录',
    author: 'you', requires: { base: '^0.1.53' }, permissions: ['read', 'storage', 'ui', 'events', 'net'],
    config: {
      apiUrl: { type: 'text', label: 'API 端点', default: '', desc: 'OpenAI：…/v1/chat/completions；Anthropic：…/v1/messages' },
      apiKey: { type: 'password', label: 'API Key', default: '', desc: '明文存于本机脚本存储，公用电脑慎用' },
      apiStyle: { type: 'select', label: '接口协议', default: '自动', options: ['自动', 'OpenAI', 'Anthropic'], desc: '自动按端点判断。Anthropic 用 x-api-key + /messages；OpenAI 用 Bearer + /chat/completions' },
      model: { type: 'text', label: '模型名', default: 'deepseek-chat' },
      style: { type: 'select', label: '总结风格', default: '要点速览', options: ['要点速览', '深度分析', '立场地图'] },
      maxChars: { type: 'number', label: '送入模型的正文上限 (字符)', default: 12000 },
      fetchAll: { type: 'switch', label: '汇总全部分页（慢，走基座限速队列）', default: false },
      maxPages: { type: 'number', label: '最多抓取页数', default: 15 },
      timeoutSec: { type: 'number', label: '请求超时 (秒)', default: 120, desc: '长帖总结常需 30~90s；过小会在模型答完前被掐断' },
      streamAnswers: { type: 'switch', label: '接口流式响应', default: true, desc: '连接自检和接口流式调用优先使用流式响应；端点不支持时可关闭。' },
      customPrompt: { type: 'textarea', label: '附加要求（追加在提示词后）', default: '', rows: 3 },
    },
  }

  const SYSTEM = {
    要点速览: '你是论坛帖子总结助手。用中文输出：①一句话主题 ②3~6 条要点（每条尽量标注楼层号如 #12）③值得注意的原话摘录 ≤2 条。不要客套话。',
    深度分析: '你是论坛帖子分析助手。用中文输出：①核心论点梳理 ②论证质量评价（证据是否充分、有无逻辑跳跃，标注楼层号）③被忽略的角度。保持批判性，不要奉承。',
    立场地图: '你是论坛讨论观察员。用中文归纳帖内各方的立场与分歧：按"立场 → 代表楼层 → 核心理由"列出；指出哪些分歧有事实可查证、哪些纯属价值冲突；最后一句点评整体讨论氛围。',
  }
  const OP_BUDGET_RATIO = 0.5, MIN_TOTAL_CHARS = 500
  const STREAM_UNSUP_RE = /(?:stream[\s\S]{0,100}(?:not supported|unsupported|not allowed|unknown|unrecognized)|(?:unsupported|unknown|unrecognized|not supported)[\s\S]{0,100}stream)/i
  const DIAG_LABELS = {
    ok: '连接正常', 'configured-missing': '未配置端点或 Key', 'endpoint-invalid': '端点地址无效',
    'protocol-invalid': '返回协议无法识别', 'http-auth': '认证失败（检查 API Key）', 'http-rate-limit': '请求被限流',
    'http-server': '模型服务端错误', 'http-error': '模型端点返回错误', 'stream-unsupported': '流式不可用，已降级为整段回答',
    timeout: '连接超时', cancelled: '自检已取消', network: '网络连接失败',
  }
  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }
  const escHtml = (s) => String(s ?? '').replace(/[&<>"'`]/g, (c) => HTML_ESC[c])
  const safeHref = (href) => { const t = String(href || '').trim(); return /^https?:\/\//i.test(t) || /^\/(?!\/)/.test(t) ? t : '' }
  const isUl = (l) => /^[-*+] /.test(l), isOl = (l) => /^\d+[.)] /.test(l), isQuote = (l) => /^>/.test(l)
  const isHr = (l) => /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)
  const headingLevel = (l) => (/^(#{1,6}) (.+)/.exec(l)?.[1].length || 0)
  const isTableSep = (l) => /^\|? *:?-{3,}:? *(?:\| *:?-{3,}:? *)+\|? *$/.test(l)
  const splitRow = (l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

  /** 轻量 Markdown → 安全 HTML；标题必须为「# + 空格」，避免 #12 误判。 */
  function renderMarkdown(src) {
    const slots = []
    const stash = (html) => { slots.push(html); return `\u0000MD${slots.length - 1}\u0000` }
    const unstash = (s) => s.replace(/\u0000MD(\d+)\u0000/g, (_, n) => slots[Number(n)] || '')
    const inline = (raw) => {
      let s = String(raw)
        .replace(/`([^`\n]+)`/g, (_, c) => stash(`<code>${escHtml(c)}</code>`))
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
          const u = safeHref(href), lab = escHtml(label)
          return u ? stash(`<a href="${escHtml(u)}" target="_blank" rel="noopener noreferrer">${lab}</a>`) : lab
        })
      return escHtml(s)
        .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    }
    const text = String(src ?? '').replace(/\r\n/g, '\n')
      .replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => stash(`<pre><code>${escHtml(code.replace(/\n$/, ''))}</code></pre>`))
    const lines = text.split('\n'), out = [], isFence = (l) => /^\u0000MD\d+\u0000$/.test(l)
    for (let i = 0; i < lines.length;) {
      const line = lines[i]
      if (!line.trim()) { i++; continue }
      if (isFence(line)) { out.push(line); i++; continue }
      const h = headingLevel(line)
      if (h) { out.push(`<h${h}>${inline(line.replace(/^#{1,6} /, ''))}</h${h}>`); i++; continue }
      if (isHr(line)) { out.push('<hr>'); i++; continue }
      if (/^\|/.test(line) && isTableSep(lines[i + 1] || '')) {
        const head = splitRow(line), rows = []
        i += 2
        while (i < lines.length && /^\|/.test(lines[i]) && !isTableSep(lines[i])) rows.push(splitRow(lines[i++]))
        out.push('<table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>')
        continue
      }
      if (isQuote(line)) {
        const buf = []
        while (i < lines.length && isQuote(lines[i])) buf.push(lines[i++].replace(/^> ?/, ''))
        out.push(`<blockquote>${inline(buf.join('\n')).replace(/\n/g, '<br>')}</blockquote>`)
        continue
      }
      if (isUl(line) || isOl(line)) {
        const ordered = isOl(line), match = ordered ? isOl : isUl, strip = ordered ? /^\d+[.)] / : /^[-*+] /
        out.push(ordered ? '<ol>' : '<ul>')
        while (i < lines.length && match(lines[i])) out.push(`<li>${inline(lines[i++].replace(strip, ''))}</li>`)
        out.push(ordered ? '</ol>' : '</ul>')
        continue
      }
      const buf = []
      while (i < lines.length) {
        const L = lines[i]
        if (!L.trim() || isFence(L) || headingLevel(L) || isHr(L) || isQuote(L) || isUl(L) || isOl(L) || (/^\|/.test(L) && isTableSep(lines[i + 1] || ''))) break
        buf.push(L); i++
      }
      if (buf.length) out.push(`<p>${inline(buf.join('\n')).replace(/\n/g, '<br>')}</p>`)
    }
    return unstash(out.join(''))
  }

  function setup(api) {
    let cfg = api.config()
    const diagnostics = api.ai.diagnostics, CAP_KEY = 'capabilities', CAP_TTL = 864e5
    let probeInFlight = null, providerCapabilities = null, lastDiagnostic = null
    let flowSequence = 0, traceFlow = '', traceEvents = [], waitTimer = null, waitStarted = 0, running = false
    const buttons = new Set()

    const newFlowId = () => `summary-${Date.now().toString(36)}-${((flowSequence = (flowSequence + 1) % 1000000)).toString(36)}-${Math.random().toString(36).slice(2, 8)}`.slice(0, 100)
    const flowIdFor = (v) => (/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(String(v || '').trim()) ? String(v).trim() : newFlowId())

    function renderTracePanel() {
      const host = document.querySelector('[data-ai-summary-trace]')
      if (!host) return
      host.replaceChildren()
      for (const ev of traceEvents) {
        const row = document.createElement('div')
        row.className = 'lsb-summary-trace-event'; row.dataset.stage = ev.stage; row.dataset.state = ev.state
        row.textContent = `${ev.title}：${ev.summary}`
        host.appendChild(row)
      }
    }
    const beginTrace = (flowId) => { traceFlow = flowId; traceEvents = []; renderTracePanel() }

    function emitTrace(flowId, stage, state, { title, summary, evidence = 'unverified', counts = {}, citations = [], reasonCode } = {}) {
      const emit = api.ai?.trace?.emit
      if (typeof emit !== 'function') return
      const ev = {
        id: `${flowId}:${stage}`, flowId, stage, state, title: String(title || stage), summary: String(summary || ''), evidence,
        counts: { selected: Number(counts.selected) || 0, read: Number(counts.read) || 0, matched: Number(counts.matched) || 0, citations: Number(counts.citations) || 0 },
        citations: Array.isArray(citations) ? citations : [],
        ...(reasonCode ? { reasonCode } : {}),
      }
      try {
        const safe = api.ai?.trace?.sanitize ? api.ai.trace.sanitize(ev) : ev
        if (traceFlow === flowId) {
          traceEvents.push(safe)
          if (traceEvents.length > 8) traceEvents.splice(0, traceEvents.length - 8)
          renderTracePanel()
        }
        emit(ev)
      } catch { /* ignore */ }
    }

    const collectTraceCounts = (m) => { const f = Math.max(0, Number(m?.floors) || 0); return { selected: f, read: f, matched: Math.max(0, Number(m?.pagesFetched) || 0), citations: 0 } }
    api.on('config:changed:ai-summary', () => { cfg = api.config(); providerCapabilities = null; lastDiagnostic = null; refreshButtons() })

    function promptFingerprint() {
      const s = `${cfg.style || ''}|${cfg.customPrompt || ''}`
      let h = 0
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
      return (h >>> 0).toString(36)
    }
    const cacheKey = () => `s:${api.page.id}:${cfg.fetchAll ? 'all' : `p${api.page.page || 1}`}:${cfg.model || ''}:${promptFingerprint()}`
    const cached = () => api.store.get(cacheKey(), null)

    async function collect() {
      let topic = null
      try { const live = api.parse.topic(document); if (live?.posts.length) topic = live } catch { /* fallback */ }
      if (!topic) topic = api.snapshot?.topic
      if (!topic?.posts.length) throw new Error('本页没有帖子数据')
      const posts = [...topic.posts]
      let fetchedPages = 1
      if (cfg.fetchAll && topic.pages > 1) {
        const cap = Math.min(topic.pages, cfg.maxPages || 15), seen = new Set(posts.map((p) => p.postId))
        for await (const { page, doc } of api.net.pages((p) => api.routes.topic(api.page.id, p), cap)) {
          if (page === 1) continue
          for (const post of api.parse.topic(doc).posts) if (!seen.has(post.postId)) { seen.add(post.postId); posts.push(post) }
          fetchedPages = Math.max(fetchedPages, page)
        }
      }
      posts.sort((a, b) => a.floor - b.floor)
      const op = posts.find((p) => p.floor === 0) || null, floors = posts.filter((p) => p.floor > 0 && p.content)
      const total = Math.max(MIN_TOTAL_CHARS, Number(cfg.maxChars) || 12000), opCap = Math.floor(total * OP_BUDGET_RATIO)
      let opText = op?.content || '', opTrunc = false, bodyTrunc = false
      if (opText.length > opCap) { opText = opText.slice(0, opCap) + '…[主楼已截断]'; opTrunc = true }
      const bodyBudget = Math.max(200, total - opText.length)
      let body = floors.map((p) => `[#${p.floor}] ${p.authorName || '?'}：${p.content}`).join('\n')
      if (body.length > bodyBudget) { body = body.slice(0, bodyBudget) + '\n…[后文已截断]'; bodyTrunc = true }
      const nums = floors.map((p) => p.floor), range = nums.length ? `#${Math.min(...nums)}–#${Math.max(...nums)}` : '无'
      const head = `标题：${topic.title}\n版块：${topic.forumName || '?'}\n浏览 ${topic.views} · 回复 ${topic.replies} · 本次采集 ${fetchedPages}/${topic.pages} 页 · 含楼层 ${range}\n${op ? '' : '注意：本次未包含主楼（当前为分页视图），请基于以下回复作答。\n'}\n`
      const content = head + (op ? `[楼主] ${op.authorName || '?'}：${opText}\n\n` : '') + body
      return {
        content,
        meta: {
          floors: floors.length + (op ? 1 : 0), chars: content.length, pagesFetched: fetchedPages, pagesTotal: topic.pages,
          title: topic.title, hasOp: !!op, range, truncated: opTrunc || bodyTrunc, budget: total, hash: `${floors.length}:${content.length}:${op ? 1 : 0}`,
        },
      }
    }

    const endpointInfo = () => diagnostics.normalizeEndpoint({ apiUrl: cfg.apiUrl, apiStyle: cfg.apiStyle, model: cfg.model }, location.href)
    const isAnthropic = () => endpointInfo().protocol === 'anthropic'
    const authHeaders = (anthropic) => (anthropic ? { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' } : { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` })
    const buildBody = (anthropic, { sys, usr, stream, maxTokens = 4096, temperature = 0.4 }) => (anthropic
      ? { model: cfg.model, max_tokens: maxTokens, temperature, stream, system: sys, messages: [{ role: 'user', content: usr }] }
      : { model: cfg.model, temperature, stream, messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }] })

    function extractText(j) {
      if (typeof j?.choices?.[0]?.message?.content === 'string' && j.choices[0].message.content) return j.choices[0].message.content
      if (Array.isArray(j?.content)) {
        const parts = j.content.filter((p) => p && (p.type === 'text' || (!p.type && p.text))).map((p) => p.text).filter(Boolean)
        if (parts.length) return parts.join('\n')
      }
      return typeof j?.content === 'string' && j.content ? j.content : null
    }

    function httpFailureMessage(status, body) {
      const code = Number(status), raw = String(body ?? '').trim()
      const common = code === 401 || code === 403 ? '端点或 API Key 被拒绝' : code === 429 ? '请求过于频繁，请稍后重试' : '服务端拒绝了请求'
      if (/<!doctype\s+html|<html[\s>]|cloudflare|just a moment|cf-ray/i.test(raw)) {
        return `HTTP ${code}：${common}；响应疑似是 Cloudflare 或网关页面，请检查 API 端点、代理和 Key`
      }
      let detail = ''
      try { const p = JSON.parse(raw); detail = p?.error?.message || p?.message || '' } catch { /* ignore */ }
      detail = String(detail || raw).replace(/<[^>]*>/g, ' ')
        .replace(/(?:bearer\s+|api[_ -]?key\s*[:=]?|authorization\s*[:=]?|cookie\s*[:=]?|token\s*[:=]?|secret\s*[:=]?)[^\s,;]*/gi, '[已隐藏]')
        .replace(/\s+/g, ' ').trim().slice(0, 160)
      return `HTTP ${code}：${detail || common}`
    }

    async function generateModel({ system, user, timeout, signal, onDelta } = {}) {
      api.ai.throwIfAborted(signal)
      const timeoutMs = timeout == null ? Math.max(5, Number(cfg.timeoutSec) || 120) * 1000 : Math.max(5000, Number(timeout) || 0)
      const anthropic = isAnthropic(), streaming = typeof onDelta === 'function' && cfg.streamAnswers !== false
      const headers = authHeaders(anthropic), baseBody = buildBody(anthropic, { sys: String(system || ''), usr: String(user || ''), stream: streaming })
      const startedAt = Date.now()
      let streamMode = '', prefix = '', decoder = null
      const receive = (chunk) => {
        api.ai.throwIfAborted(signal)
        if (streamMode === 'json') return
        if (!streamMode) {
          prefix += chunk
          const start = prefix.replace(/^\uFEFF/, '').trimStart()
          if (/^[\[{]/.test(start)) { streamMode = 'json'; prefix = ''; return }
          if (!/^(?:data:|event:|id:|retry:|:)/.test(start)) return
          streamMode = 'sse'
          decoder = api.ai.createAnswerStream({ protocol: anthropic ? 'anthropic' : 'openai', onDelta })
          decoder.push(prefix); prefix = ''; return
        }
        decoder.push(chunk)
      }
      const req = (stream) => api.net.raw(cfg.apiUrl, { method: 'POST', external: true, queue: false, timeout: timeoutMs, signal, onChunk: stream ? receive : undefined, headers, body: JSON.stringify({ ...baseBody, stream }) })
      let res = await req(streaming)
      api.ai.throwIfAborted(signal)
      if (streaming && !streamMode && [400, 422].includes(res.status) && STREAM_UNSUP_RE.test(String(res.text))) {
        res = await req(false)
        api.ai.throwIfAborted(signal)
      }
      if (!res.ok) throw new Error(httpFailureMessage(res.status, res.text))
      if (streamMode === 'sse') {
        const text = decoder.finish()
        api.ai.throwIfAborted(signal)
        return { text, meta: { model: cfg.model, ms: Date.now() - startedAt, streamed: true } }
      }
      let j
      try { j = JSON.parse(res.text) } catch { throw new Error('返回不是 JSON：' + String(res.text).slice(0, 180)) }
      const text = extractText(j)
      if (!text) throw new Error('响应里没有找到文本：' + JSON.stringify(j).slice(0, 200))
      if (typeof onDelta === 'function') onDelta(text, text)
      return { text, meta: { model: cfg.model, ms: Date.now() - startedAt } }
    }

    const capFlags = (v = {}) => ({ json: Boolean(v.json), stream: Boolean(v.stream), cancel: Boolean(v.cancel) })
    function capCache() {
      const raw = api.store.get(CAP_KEY, { version: 1, entries: {} })
      return raw && typeof raw === 'object' && raw.version === 1 && raw.entries && typeof raw.entries === 'object' ? raw : { version: 1, entries: {} }
    }
    function saveCap(key, result, diagnostic) {
      const cache = capCache()
      cache.entries[key] = { savedAt: Date.now(), result: { capabilities: capFlags(result?.capabilities), protocol: String(result?.protocol || '') }, diagnostic }
      const keys = Object.keys(cache.entries)
      for (const old of keys.slice(0, Math.max(0, keys.length - 12))) delete cache.entries[old]
      api.store.set(CAP_KEY, cache)
    }
    function cachedCap(key, force) {
      if (force) return null
      const e = capCache().entries[key]
      if (!e || !Number.isFinite(Number(e.savedAt)) || Date.now() - Number(e.savedAt) > CAP_TTL) return null
      const diagnostic = diagnostics.redactDiagnostic(e.diagnostic)
      const result = { protocol: String(e.result?.protocol || diagnostic.protocol || ''), capabilities: capFlags(e.result?.capabilities) }
      providerCapabilities = result.capabilities; lastDiagnostic = diagnostic
      return { result, diagnostic, cached: true }
    }

    async function probeAttempt({ stream, signal }) {
      const anthropic = isAnthropic(), protocol = anthropic ? 'anthropic' : 'openai'
      let mode = '', prefix = '', jsonText = '', decoder = null, sawDelta = false
      const receive = (chunk) => {
        api.ai.throwIfAborted(signal)
        const text = String(chunk || '')
        if (!text) return
        if (mode === 'json') { jsonText += text; return }
        prefix += text
        const start = prefix.replace(/^\uFEFF/, '').trimStart()
        if (/^[\[{]/.test(start)) { mode = 'json'; jsonText = prefix; prefix = ''; return }
        if (!/^(?:data:|event:|id:|retry:|:)/.test(start)) return
        mode = 'sse'
        decoder = api.ai.createAnswerStream({ protocol, onDelta: () => { sawDelta = true }, maxChars: 200 })
        decoder.push(prefix); prefix = ''
      }
      const response = await api.net.raw(cfg.apiUrl, {
        method: 'POST', external: true, queue: false, timeout: Math.max(5000, Number(cfg.timeoutSec) || 120) * 1000, signal,
        onChunk: stream ? receive : undefined, headers: authHeaders(anthropic),
        body: JSON.stringify(buildBody(anthropic, { sys: '只输出 OK，不要解释。', usr: '连接自检：只返回 OK', stream, maxTokens: 16, temperature: 0 })),
      })
      if (stream && !mode && [400, 422].includes(Number(response.status)) && STREAM_UNSUP_RE.test(String(response.text || ''))) {
        return { response, unsupported: true, mode: '', text: '' }
      }
      let text = ''
      if (mode === 'sse') { if (prefix) decoder.push(prefix); text = decoder.finish() }
      else {
        let parsed
        try { parsed = JSON.parse(jsonText || String(response.text || '')) } catch { throw new Error('probe-protocol-invalid') }
        text = extractText(parsed) || ''
        if (!text) throw new Error('probe-protocol-invalid')
        mode = 'json'
      }
      return { response, unsupported: false, mode, sawDelta, completed: true, text }
    }

    async function probe({ signal, force = false } = {}) {
      if (probeInFlight) return probeInFlight
      const endpoint = endpointInfo()
      const invalidRes = (reasonCode) => {
        const diagnostic = diagnostics.redactDiagnostic({ protocol: endpoint.protocol, outcome: 'invalid', reasonCode, statusClass: 'unknown' })
        lastDiagnostic = diagnostic; providerCapabilities = null
        return { result: null, diagnostic, cached: false }
      }
      if (!String(cfg.apiKey || '').trim()) return invalidRes('configured-missing')
      if (!endpoint.valid) return invalidRes('endpoint-invalid')
      const hit = cachedCap(endpoint.key, force)
      if (hit) return hit
      const runP = (async () => {
        const startedAt = Date.now(), streamReq = cfg.streamAnswers !== false
        try {
          api.ai.throwIfAborted(signal)
          let attempt = await probeAttempt({ stream: streamReq, signal }), fallback = false
          if (streamReq && attempt.unsupported) { fallback = true; attempt = await probeAttempt({ stream: false, signal }) }
          api.ai.throwIfAborted(signal)
          const classified = diagnostics.classifyProbeResponse({
            protocol: endpoint.protocol, status: attempt.response?.status, contentType: attempt.mode === 'sse' ? 'text/event-stream' : 'application/json',
            sawDelta: attempt.sawDelta, completed: attempt.completed, elapsedMs: Date.now() - startedAt,
          })
          const diagnostic = diagnostics.redactDiagnostic({ ...classified, reasonCode: fallback ? 'stream-unsupported' : classified.reasonCode })
          const result = { text: attempt.text, protocol: endpoint.protocol, capabilities: capFlags({ json: attempt.mode === 'json', stream: attempt.mode === 'sse', cancel: false }) }
          providerCapabilities = result.capabilities; lastDiagnostic = diagnostic; saveCap(endpoint.key, result, diagnostic)
          return { result, diagnostic, cached: false }
        } catch (err) {
          const msg = String(err?.message || err)
          const aborted = Boolean(signal?.aborted) || err?.name === 'AbortError' || /abort|取消/i.test(msg)
          const reasonCode = aborted ? 'cancelled' : /timeout|超时/i.test(msg) ? 'timeout' : msg.includes('probe-protocol-invalid') ? 'protocol-invalid' : 'network'
          const diagnostic = diagnostics.redactDiagnostic({ protocol: endpoint.protocol, outcome: aborted ? 'cancelled' : 'error', reasonCode, statusClass: 'network', elapsedMs: Date.now() - startedAt })
          lastDiagnostic = diagnostic; providerCapabilities = aborted ? { json: false, stream: false, cancel: true } : null
          return { result: null, diagnostic, cached: false }
        }
      })()
      probeInFlight = runP.finally(() => { probeInFlight = null })
      return probeInFlight
    }

    const callLLM = async (content) => (await generateModel({ system: SYSTEM[cfg.style] || SYSTEM['要点速览'], user: cfg.customPrompt ? `${content}\n\n用户附加要求：${cfg.customPrompt}` : content })).text
    const stopWaitClock = () => { if (waitTimer) { clearInterval(waitTimer); waitTimer = null } }
    function closeSummary() { stopWaitClock(); document.querySelector('.lsb-summary-panel')?.remove(); document.querySelector('.lsb-mask.lsb-summary-mask')?.remove() }
    function openShell() {
      let mask = document.querySelector('.lsb-mask.lsb-summary-mask'), panel = document.querySelector('.lsb-summary-panel')
      if (mask && panel) return { mask, panel }
      closeSummary()
      mask = document.createElement('div'); mask.className = 'lsb-mask lsb-summary-mask'
      panel = document.createElement('div'); panel.className = 'lsb-panel lsb-summary-panel'
      document.body.append(mask, panel)
      return { mask, panel }
    }
    const bindClose = (mask, panel, onClose = () => { mask.remove(); panel.remove() }) => {
      panel.querySelector('.lsb-panel-close').onclick = onClose
      const dc = panel.querySelector('[data-close]'); if (dc) dc.onclick = onClose
      mask.onclick = (e) => { if (e.target === mask) onClose() }
      return onClose
    }

    function showWait(status) {
      const { mask, panel } = openShell()
      waitStarted = Date.now()
      panel.innerHTML = `<div class="lsb-panel-head"><strong>AI 总结</strong><span class="lsb-ver">${api.util.esc(cfg.model || '')}</span><button class="lsb-panel-close" title="隐藏（总结仍会继续）">×</button></div>` +
        '<div class="lsb-view"><div class="lsb-summary-wait"><div class="lsb-sum-status"></div><div class="lsb-row-desc lsb-sum-clock"></div><div class="lsb-summary-trace" data-ai-summary-trace aria-live="polite"></div><div class="lsb-row-desc">长帖可能需要一两分钟。完成后结果会显示在这里；点 × 只是先收起窗口。</div></div></div>'
      panel.querySelector('.lsb-sum-status').textContent = status
      const clockEl = panel.querySelector('.lsb-sum-clock')
      const tick = () => { clockEl.textContent = `已等待 ${Math.max(0, Math.round((Date.now() - waitStarted) / 1000))}s` }
      stopWaitClock(); waitTimer = setInterval(tick, 250); tick()
      bindClose(mask, panel, () => { stopWaitClock(); mask.remove(); panel.remove() })
      renderTracePanel()
    }
    const setWait = (status) => { const el = document.querySelector('.lsb-summary-panel .lsb-sum-status'); if (el) el.textContent = status; else showWait(status) }

    function show(text, meta, { fromCache = false, flowId = '' } = {}) {
      stopWaitClock()
      const { mask, panel } = openShell()
      const facts = [api.util.esc(meta.model || cfg.model), `${meta.floors} 楼`, `${meta.pagesFetched}/${meta.pagesTotal} 页`, `送入 ${meta.chars} 字`, meta.truncated ? '已截断' : null, meta.hasOp === false ? '不含主楼' : null, meta.ms ? `${(meta.ms / 1000).toFixed(1)}s` : null, fromCache ? '缓存' : null].filter(Boolean)
      panel.innerHTML = `<div class="lsb-panel-head"><strong>AI 总结 · ${api.util.esc(meta.title || '')}</strong><span class="lsb-ver">${facts.join(' · ')}</span><button class="lsb-panel-close">×</button></div>` +
        '<div class="lsb-view"><div class="lsb-sum-text lsb-md"></div><div class="lsb-summary-trace" data-ai-summary-trace aria-live="polite"></div></div>' +
        '<div class="lsb-actions"><button class="lsb-btn" data-again>重新生成</button><button class="lsb-btn" data-history>历史</button><button class="lsb-btn" data-copy>复制</button><button class="lsb-btn is-primary" data-close>关闭</button></div>'
      const box = panel.querySelector('.lsb-sum-text')
      try { box.innerHTML = renderMarkdown(text) } catch { box.textContent = text }
      if (flowId) traceFlow = flowId
      else { traceFlow = ''; traceEvents = [] }
      renderTracePanel()
      const close = bindClose(mask, panel)
      panel.querySelector('[data-again]').onclick = () => { close(); void run(null, { force: true }) }
      panel.querySelector('[data-history]').onclick = () => { close(); api.ui.openPanel('ai-summary-history') }
      panel.querySelector('[data-copy]').onclick = async () => {
        try { await navigator.clipboard.writeText(text); api.ui.toast('已复制', { type: 'success' }) }
        catch { api.ui.toast('复制失败，请手动选择文本', { type: 'error' }) }
      }
    }

    function showError(msg) {
      stopWaitClock()
      const { mask, panel } = openShell()
      panel.innerHTML = '<div class="lsb-panel-head"><strong>AI 总结失败</strong><button class="lsb-panel-close">×</button></div>' +
        '<div class="lsb-view"><div class="lsb-empty"></div><div class="lsb-summary-trace" data-ai-summary-trace aria-live="polite"></div></div>' +
        '<div class="lsb-actions"><button class="lsb-btn" data-again>重试</button><button class="lsb-btn is-primary" data-close>关闭</button></div>'
      panel.querySelector('.lsb-empty').textContent = msg
      const close = bindClose(mask, panel)
      panel.querySelector('[data-again]').onclick = () => { close(); void run(null, { force: true }) }
      renderTracePanel()
    }

    async function run(btn, { force = false, flowId = '' } = {}) {
      if (!cfg.apiUrl || !cfg.apiKey) { api.ui.toast('请先在面板填写 API 端点与 Key', { type: 'error' }); api.ui.openPanel('ai-summary'); return }
      if (running) { setWait('仍在总结中…'); api.ui.toast('正在总结中…', { type: 'info' }); return }
      running = true
      const flow = flowIdFor(flowId), old = btn?.textContent
      beginTrace(flow)
      if (btn) { btn.textContent = '⏳ 总结中…'; btn.disabled = true }
      showWait('正在采集本帖…')
      let traceStage = 'scope'
      emitTrace(flow, 'scope', 'active', { title: '读取范围', summary: cfg.fetchAll ? '已选择当前主题的全部分页' : `已选择当前主题第 ${api.page.page || 1} 页`, evidence: 'verified' })
      emitTrace(flow, 'scope', 'complete', { title: '读取范围', summary: cfg.fetchAll ? '读取范围为当前主题的全部分页' : `读取范围为当前主题第 ${api.page.page || 1} 页`, evidence: 'verified' })
      try {
        traceStage = 'read'
        emitTrace(flow, 'read', 'active', { title: '读取帖子', summary: '正在从本地页面整理帖子内容' })
        const { content, meta } = await collect(), counts = collectTraceCounts(meta)
        emitTrace(flow, 'read', 'complete', { title: '读取帖子', summary: `已读取 ${counts.read} 个楼层，覆盖 ${counts.matched} 页`, evidence: 'verified', counts })
        traceStage = 'answer'
        const hit = cached()
        if (!force && hit && hit.meta.hash === meta.hash) {
          emitTrace(flow, 'answer', 'complete', { title: '生成总结', summary: '已使用缓存的总结结果', evidence: 'verified', counts })
          show(hit.text, { ...hit.meta, cached: true, source: 'cache' }, { fromCache: true, flowId: flow })
          return
        }
        setWait(`已采集 ${meta.floors} 楼 · 正在请求 ${cfg.model || '模型'}…`)
        emitTrace(flow, 'answer', 'active', { title: '生成总结', summary: '正在请求模型生成总结', evidence: 'unverified', counts })
        const t0 = Date.now(), text = await callLLM(content)
        const record = { text, meta: { ...meta, model: cfg.model, style: cfg.style, ts: Date.now(), ms: Date.now() - t0 } }
        emitTrace(flow, 'answer', 'complete', { title: '生成总结', summary: '模型已返回总结文本', evidence: 'partial', counts })
        api.store.set(cacheKey(), record)
        const ck = api.store.keys().filter((k) => k.startsWith('s:'))
        if (ck.length > 80) {
          for (const r of ck.map((k) => ({ k, ts: api.store.get(k)?.meta?.ts || 0 })).sort((a, b) => a.ts - b.ts).slice(0, ck.length - 80)) api.store.del(r.k)
        }
        show(text, record.meta, { flowId: flow })
        api.ui.toast('总结完成', { type: 'success' })
      } catch (e) {
        emitTrace(flow, traceStage, 'failed', { title: traceStage === 'read' ? '读取帖子' : '生成总结', summary: traceStage === 'read' ? '帖子读取失败' : '总结请求失败', evidence: 'unverified', reasonCode: traceStage === 'read' ? 'read-failed' : 'trace-invalid' })
        const msg = String(e.message || e)
        api.ui.toast(msg, { type: 'error', title: 'AI 总结失败' })
        showError(msg)
      } finally {
        running = false
        if (btn) { btn.disabled = false; btn.textContent = old && old !== '⏳ 总结中…' ? old : labelFor() }
        refreshButtons()
      }
    }

    const labelFor = () => (cached() ? '✨ 已有总结' : '✨ AI 总结')
    function refreshButtons() {
      const label = labelFor()
      for (const b of buttons) { if (!b.isConnected) buttons.delete(b); else if (!b.disabled) b.textContent = label }
    }
    api.dom.each('li.post-entry', (li) => {
      if (api.page.type !== 'topic' || li.id !== `post-${api.page.id}`) return
      const btn = api.ui.postAction(li, { label: labelFor(), title: '调用 AI 总结本帖（可在基座面板配置）', onClick: () => run(btn) })
      if (btn) buttons.add(btn)
    })
    function syncTopLink() {
      const existing = document.querySelector('a.lsb-ai-sum-top')
      if (api.page.type !== 'topic' || document.querySelector(`li.post-entry#post-${api.page.id}`)) { existing?.remove(); return }
      if (existing) return
      api.ui.topLink({ label: '✨ AI 总结', title: '调用 AI 总结本页楼层', onClick: () => run(null) })?.classList.add('lsb-ai-sum-top')
    }
    syncTopLink()
    api.on('route:changed', () => setTimeout(syncTopLink, 50))

    const timeAgo = (ts) => {
      if (!ts) return ''
      const s = Math.max(1, (Date.now() - ts) / 1000)
      return s < 60 ? '刚刚' : s < 3600 ? `${Math.floor(s / 60)} 分钟前` : s < 86400 ? `${Math.floor(s / 3600)} 小时前` : `${Math.floor(s / 86400)} 天前`
    }
    const listRecords = () => api.store.keys().filter((k) => k.startsWith('s:')).map((k) => {
      const rec = api.store.get(k, null)
      return rec?.text ? { k, topicId: Number(String(k).split(':')[1]), text: rec.text, meta: rec.meta || {} } : null
    }).filter(Boolean).sort((a, b) => (b.meta.ts || 0) - (a.meta.ts || 0))

    api.ui.tab({
      id: 'ai-summary-history', name: 'AI 历史', order: 53,
      render(host) {
        const rows = listRecords()
        if (!rows.length) { host.innerHTML = '<div class="lsb-empty">还没有总结记录。在帖子页点 AI 总结后会出现在这里。</div>'; return }
        host.innerHTML = `<div class="lsb-row-desc" style="margin-bottom:8px">共 ${rows.length} 条（上限 80）</div>` +
          rows.map((r, i) => `<div class="lsb-row"><div class="lsb-row-main"><a class="lsb-row-name" href="${api.util.esc(api.routes.topic(r.topicId) || '#')}">${api.util.esc(r.meta.title || '帖子 #' + r.topicId)}</a><div class="lsb-row-desc">${api.util.esc([r.meta.style, r.meta.model, r.meta.floors != null ? r.meta.floors + ' 楼' : '', timeAgo(r.meta.ts)].filter(Boolean).join(' · '))}</div></div><button class="lsb-btn" data-view="${i}">查看</button></div>`).join('')
        host.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => { const r = rows[Number(b.getAttribute('data-view'))]; if (r) show(r.text, r.meta, { fromCache: true }) } })
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空全部记录'; clear.style.marginTop = '10px'
        clear.onclick = async () => {
          if (!(await api.ui.confirm('确定清空所有总结历史？不可恢复。'))) return
          for (const k of api.store.keys().filter((x) => x.startsWith('s:'))) api.store.del(k)
          refreshButtons(); api.ui.toast('已清空', { type: 'success' }); api.ui.showTab('ai-summary-history')
        }
        host.appendChild(clear)
      },
    })

    const diagLabel = (d) => DIAG_LABELS[String(d?.reasonCode || '')] || '尚未自检'
    function renderProbeSettings(host) {
      const wrap = document.createElement('section')
      wrap.className = 'lsb-summary-probe'; wrap.setAttribute('data-ai-summary-probe-panel', '')
      wrap.innerHTML = '<strong>连接自检</strong><div class="lsb-row-desc">只发送固定的最小测试文本，不读取当前页面、对话历史或引用。</div>' +
        '<div class="lsb-summary-probe-actions"><button type="button" class="lsb-btn" data-ai-summary-probe>连接自检</button><button type="button" class="lsb-btn" data-ai-summary-probe-cancel hidden>取消自检</button></div>' +
        '<div class="lsb-summary-probe-status" data-ai-summary-probe-status role="status"></div>'
      const button = wrap.querySelector('[data-ai-summary-probe]'), cancel = wrap.querySelector('[data-ai-summary-probe-cancel]'), status = wrap.querySelector('[data-ai-summary-probe-status]')
      status.textContent = diagLabel(lastDiagnostic)
      host.appendChild(wrap)
      let controller = null
      button.onclick = async () => {
        if (controller) return
        controller = new AbortController(); button.disabled = true; cancel.hidden = false; status.textContent = '正在连接…'
        try {
          const outcome = await probe({ signal: controller.signal, force: true })
          const d = outcome?.diagnostic || lastDiagnostic, caps = outcome?.result?.capabilities || providerCapabilities
          status.textContent = `${diagLabel(d)}${caps ? ` · JSON ${caps.json ? '可用' : '未验证'} · 流式 ${caps.stream ? '可用' : '未验证'} · ${d?.elapsedMs || 0} ms` : ''}`
        } catch { status.textContent = '连接失败，请检查配置后重试' }
        finally { controller = null; button.disabled = false; cancel.hidden = true }
      }
      cancel.onclick = () => controller?.abort()
    }

    api.ui.configTab({ name: 'AI 总结', order: 52, render: renderProbeSettings })
    api.ui.style(
      '.lsb-summary-probe{margin-top:14px;padding-top:12px;border-top:1px solid var(--line-soft,#eee)}.lsb-summary-probe-actions{display:flex;gap:8px;margin-top:8px}.lsb-summary-probe-status{margin-top:8px;color:var(--text-muted,#777);font-size:12px;line-height:1.5}' +
      '.lsb-summary-wait{padding:8px 0 4px}.lsb-sum-status{font-weight:600;margin-bottom:8px}.lsb-summary-trace{margin:8px 0;color:var(--text-muted,#777);font-size:12px}.lsb-summary-trace-event{margin:3px 0}.lsb-summary-trace-event[data-state="failed"]{color:var(--danger,#b44)}' +
      '.lsb-sum-text{line-height:1.7}.lsb-sum-text h1,.lsb-sum-text h2,.lsb-sum-text h3,.lsb-sum-text h4,.lsb-sum-text h5,.lsb-sum-text h6{margin:.85em 0 .4em;font-weight:650;line-height:1.35}' +
      '.lsb-sum-text h1{font-size:1.32em}.lsb-sum-text h2{font-size:1.18em}.lsb-sum-text h3{font-size:1.06em}.lsb-sum-text p{margin:.55em 0}.lsb-sum-text ul,.lsb-sum-text ol{margin:.45em 0;padding-left:1.45em}.lsb-sum-text li{margin:.18em 0}' +
      '.lsb-sum-text code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;padding:.1em .35em;border-radius:4px;background:var(--bg,#f4f4f4);border:1px solid var(--line-soft,#eee)}' +
      '.lsb-sum-text pre{margin:.65em 0;padding:10px 12px;border-radius:8px;background:var(--bg,#f6f6f6);border:1px solid var(--line,#ddd);overflow:auto}.lsb-sum-text pre code{padding:0;border:0;background:transparent;font-size:12px}' +
      '.lsb-sum-text blockquote{margin:.55em 0;padding:2px 12px;border-left:3px solid var(--brand,#5eaaa0);color:var(--text-muted,#888)}.lsb-sum-text a{color:var(--brand,#5eaaa0)}.lsb-sum-text hr{border:0;border-top:1px solid var(--line,#ddd);margin:.9em 0}' +
      '.lsb-sum-text table{border-collapse:collapse;width:100%;margin:.6em 0;font-size:12px}.lsb-sum-text th,.lsb-sum-text td{border:1px solid var(--line,#ddd);padding:5px 8px;text-align:left}.lsb-sum-text th{background:var(--bg,#f6f6f6);font-weight:600}',
    )
    api.onDispose(stopWaitClock)

    api.handle('ai-summary:debug', () => ({ collect, cached, cacheKey, probe, renderMarkdown, run: (opts) => run(null, opts || {}), buttons: () => [...document.querySelectorAll('.lsb-op')].map((b) => b.textContent) }))
    return {
      configured: () => Boolean(String(cfg.apiUrl || '').trim() && String(cfg.apiKey || '').trim()),
      model: () => String(cfg.model || ''),
      providerState: () => ({
        configured: Boolean(String(cfg.apiUrl || '').trim() && String(cfg.apiKey || '').trim()),
        model: String(cfg.model || ''), protocol: endpointInfo().protocol,
        capabilities: providerCapabilities ? capFlags(providerCapabilities) : null,
        lastDiagnostic: lastDiagnostic ? diagnostics.redactDiagnostic(lastDiagnostic) : null,
      }),
      probe, renderMarkdown,
      generate: ({ system, user, timeout, signal, onDelta } = {}) => generateModel({ system: String(system || ''), user: String(user || ''), timeout, signal, onDelta }),
    }
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
