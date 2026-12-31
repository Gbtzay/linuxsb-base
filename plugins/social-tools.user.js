// ==UserScript==
// @name         LSB·饼友备注与过滤
// @namespace    https://linux.sb/
// @version      1.0.3
// @description  本地保存饼友备注，并按关键词折叠列表标题或帖子正文。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict'
  const manifest = {
    id: 'social-tools', name: '饼友备注与过滤', version: '1.0.3', description: '本地保存饼友备注，并按关键词折叠列表标题或帖子正文。',
    author: 'you', requires: { base: '^2.4.17' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      notes: { type: 'switch', label: '显示饼友备注按钮', default: true },
      keywords: { type: 'textarea', label: '折叠关键词（每行一项）', default: '' },
      bodies: { type: 'switch', label: '同时检查正文', default: false },
    },
  }

  function setup(api) {
    const authorSelector = '.post-author[href], .post-meta a[href], a.avatar-profile-link[href]'
    const targetSelector = '.post-content, li.post-item:not(.post-entry) .post-title'
    const noteNodes = new Map(), filters = new Map()
    let opened = new WeakSet()
    const uidOf = (anchor) => {
      try {
        const url = new URL(anchor.href)
        return url.origin === location.origin ? url.pathname.match(/^\/user\/([1-9]\d*)\/?$/)?.[1] : null
      } catch { return null }
    }
    const owner = () => /^[1-9]\d*$/.test(String(api.me?.uid ?? '')) ? String(api.me.uid) : ''
    const noteKey = (account, uid) => 'note:' + account + ':' + uid
    const tagKey = (account, uid) => 'note-tags:' + account + ':' + uid
    const normalizeTags = raw => [...new Set((Array.isArray(raw)?raw:typeof raw==='string'?raw.split(/[,，\n]/):[]).filter(x=>typeof x==='string').map(x=>x.trim().slice(0,20)).filter(Boolean))].slice(0,10)
    const textOf = (account,uid) => { const v=api.store.get(noteKey(account,uid),'');return typeof v==='string'?v.slice(0,200):'' }
    const tagsOf = (account,uid) => normalizeTags(api.store.get(tagKey(account,uid),[]))
    let notePanel=null, query='',tagFilter='',noteLimit=50, editing=null, panelAccount='', batchNotes=false
    function noteRecords(account) {
      if (!account) return []
      const ids=new Set(), prefix='note:'+account+':', tp='note-tags:'+account+':'
      for (const key of api.store.keys?.()||[]) {
        const id=key.startsWith(prefix)?key.slice(prefix.length):key.startsWith(tp)?key.slice(tp.length):''
        if (/^[1-9]\d*$/.test(id)&&id!==account) ids.add(id)
      }
      return [...ids].map(uid=>({uid,text:textOf(account,uid),tags:tagsOf(account,uid)})).filter(x=>x.text||x.tags.length).sort((a,b)=>Number(a.uid)-Number(b.uid))
    }
    function paintNotes() {
      if (!notePanel?.isConnected) return
      const account=owner()
      if (account!==panelAccount) {panelAccount=account; editing=null;query='';tagFilter='';noteLimit=50;notePanel.querySelector('[data-note-search]').value=''}
      const rows=noteRecords(account), tags=[...new Set(rows.flatMap(x=>x.tags))].sort((a,b)=>a.localeCompare(b))
      const tagSelect=notePanel.querySelector('[data-note-filter]'), old=tagFilter
      tagSelect.replaceChildren(new Option('所有标签',''),...tags.map(t=>new Option(t,t)))
      tagFilter=tags.includes(old)?old:'';tagSelect.value=tagFilter
      notePanel.querySelector('[data-note-remove-tag]').disabled=!tagFilter
      const term=query.trim().toLocaleLowerCase()
      const list=rows.filter(x=>(!tagFilter||x.tags.includes(tagFilter))&&(!term||[x.uid,x.text,...x.tags].join(' ').toLocaleLowerCase().includes(term)))
      const host=notePanel.querySelector('[data-note-rows]')
      host.replaceChildren()
      for(const record of list.slice(0,noteLimit)){
        const row=document.createElement('article');row.className='lsb-note-record';row.dataset.noteUid=record.uid
        const name=document.createElement('a');name.href='/user/'+record.uid;name.textContent='UID '+record.uid;row.append(name)
        const text=document.createElement('p');text.textContent=record.text||'暂无文字备注';row.append(text)
        const tags=document.createElement('small');tags.textContent=record.tags.join(' · ');row.append(tags)
        const edit=document.createElement('button');edit.type='button';edit.className='lsb-btn';edit.dataset.noteEdit='';edit.textContent='编辑';row.append(edit)
        host.append(row)
      }
      notePanel.querySelector('[data-note-count]').textContent=account?list.length+' / '+rows.length:'请登录后查看本地账号备注'
      notePanel.querySelector('[data-note-more]').hidden=list.length<=noteLimit
      if(!editing) notePanel.querySelector('[data-note-editor]').hidden=true
    }
    function openNoteEditor(record) {
      editing={account:owner(),...record}
      const host=notePanel.querySelector('[data-note-editor]')
      host.hidden=false;host.querySelector('[data-note-edit-uid]').textContent='UID '+record.uid
      host.querySelector('[data-note-text]').value=record.text
      host.querySelector('[data-note-tags]').value=record.tags.join(', ')
      host.querySelector('[data-note-message]').textContent=''
    }
    function renderNotes(host) {
      notePanel=document.createElement('section');notePanel.dataset.socialNotes=''
      notePanel.innerHTML='<h2>私有备注</h2><p>仅本地当前账号可见，不发送到网站。备注及标签均可搜索。</p><div class="lsb-note-controls"><input type="search" data-note-search placeholder="UID / 备注 / 标签"><select data-note-filter><option value="">所有标签</option></select><button type="button" class="lsb-btn" data-note-remove-tag disabled>移除当前标签</button><span data-note-count></span></div><div data-note-editor hidden><strong data-note-edit-uid></strong><label>备注<textarea data-note-text maxlength="200"></textarea></label><label>标签（逗号分隔，最多10个）<input data-note-tags maxlength="250"></label><button type="button" class="lsb-btn" data-note-save>保存</button><button type="button" class="lsb-btn" data-note-cancel>取消</button><span data-note-message role="status"></span></div><div data-note-rows></div><button type="button" class="lsb-btn" data-note-more hidden>加载更多</button>'
      notePanel.addEventListener('input',e=>{if(e.target.matches('[data-note-search]')){query=e.target.value;noteLimit=50;paintNotes()}})
      notePanel.addEventListener('change',e=>{if(e.target.matches('[data-note-filter]')){tagFilter=e.target.value;noteLimit=50;paintNotes()}})
      notePanel.addEventListener('click',async e=>{
        const b=e.target.closest('button');if(!b)return
        const account=owner()
        if(!account||account!==panelAccount){paintNotes();return}
        if(b.matches('[data-note-edit]')) {
          const uid=b.closest('[data-note-uid]').dataset.noteUid;openNoteEditor({uid,text:textOf(account,uid),tags:tagsOf(account,uid)})
        } else if(b.matches('[data-note-cancel]')){editing=null;paintNotes()}
        else if(b.matches('[data-note-more]')){noteLimit+=50;paintNotes()}
        else if(b.matches('[data-note-save]')&&editing?.account===account){
          const {uid}=editing,msg=notePanel.querySelector('[data-note-message]')
          if(textOf(account,uid)!==editing.text||JSON.stringify(tagsOf(account,uid))!==JSON.stringify(editing.tags)){msg.textContent='其他标签页已修改，请取消后重新编辑';return}
          const text=notePanel.querySelector('[data-note-text]').value.trim().slice(0,200),tags=normalizeTags(notePanel.querySelector('[data-note-tags]').value)
          if(text)api.store.set(noteKey(account,uid),text);else api.store.del(noteKey(account,uid))
          if(tags.length)api.store.set(tagKey(account,uid),tags);else api.store.del(tagKey(account,uid))
          editing=null;refresh();paintNotes()
        }else if(b.matches('[data-note-remove-tag]')&&tagFilter){
          const tag=tagFilter
          if(!await api.ui.confirm('从当前账号所有备注移除该标签？文字备注不变。')||owner()!==account)return
          batchNotes=true
          try { for(const row of noteRecords(account)){const next=tagsOf(account,row.uid).filter(x=>x!==tag);if(next.length!==row.tags.length){if(next.length)api.store.set(tagKey(account,row.uid),next);else api.store.del(tagKey(account,row.uid))}} } finally { batchNotes=false }
          tagFilter='';editing=null;refresh();paintNotes()
        }
      })
      query='';tagFilter='';noteLimit=50;editing=null;panelAccount=owner()
      host.append(notePanel);paintNotes()
    }
    // A list row normally has two links to its author: avatar and username.
    // Only mount one note by the name; never mount it inside the fixed avatar box.
    function noteAnchor(row) {
      const named = row.querySelector('a.post-author[href]')
      if (named && uidOf(named)) return named
      const avatar = row.querySelector('a.avatar-profile-link[href]')
      const avatarUid = avatar && uidOf(avatar)
      for (const anchor of row.querySelectorAll('.post-meta a[href]')) {
        const uid = uidOf(anchor)
        if (uid && (!avatarUid || uid === avatarUid)) return anchor
      }
      return avatarUid ? avatar : null
    }
    function mountNote(anchor, button) {
      if (anchor.matches('a.avatar-profile-link')) {
        const row = anchor.closest('li.post-item')
        const host = row?.querySelector('.post-meta') || row?.querySelector('.post-title-row') || row?.querySelector('.post-body')
        if (!host) return false
        host.append(button)
      } else anchor.after(button)
      return true
    }
    function removeNote(anchor) {
      noteNodes.get(anchor)?.remove(); noteNodes.delete(anchor)
    }
    function paintNote(anchor, account) {
      const uid = account && anchor.isConnected ? uidOf(anchor) : null
      if (!uid || uid === account) { removeNote(anchor); return }
      let btn = noteNodes.get(anchor)
      if (btn && !btn.isConnected) { removeNote(anchor); btn = null }
      if (!btn) {
        btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'lsb-social-button lsb-social-note'
        btn.title = '编辑这位饼友的本地私有备注'
        btn.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation()
          const currentAccount = owner(), currentUid = uidOf(anchor)
          if (!currentAccount || !currentUid || !api.config().notes) return
          const key = noteKey(currentAccount, currentUid)
          const value = window.prompt('私有备注 · 留空可清除', api.store.get(key, ''))
          if (value === null || owner()!==currentAccount || uidOf(anchor)!==currentUid) return
          if (value.trim()) api.store.set(key, value.trim().slice(0, 200))
          else api.store.del(key)
          refresh();paintNotes()
        })
        if (!mountNote(anchor, btn)) return
        noteNodes.set(anchor, btn)
      }
      const label = api.store.get(noteKey(account, uid), '')
      const display = label ? '备注：' + label : '备注'
      if (btn.textContent !== display) btn.textContent = display
    }
    function paintAddedNote(anchor) {
      const account = api.config().notes ? owner() : ''
      if (!account) return removeNote(anchor)
      const row = anchor.closest('li.post-item')
      if (row && noteAnchor(row) !== anchor) return removeNote(anchor)
      paintNote(anchor, account)
    }
    function clearFilter(el) {
      filters.get(el)?.button.remove()
      filters.delete(el)
      el.classList.remove('lsb-social-collapsed')
    }
    function screen(el, config, words) {
      if (!words.length || !el.isConnected || opened.has(el) || (el.matches('.post-content') && !config.bodies)) return clearFilter(el)
      const content = el.textContent.toLocaleLowerCase()
      const keyword = words.find((word) => content.includes(word))
      if (!keyword) return clearFilter(el)
      let entry = filters.get(el)
      if (!entry) {
        const button = document.createElement('button')
        button.type = 'button'; button.className = 'lsb-social-button'
        button.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation()
          opened.add(el); clearFilter(el)
        })
        el.before(button)
        entry = { button }; filters.set(el, entry)
      }
      const label = '已折叠：' + keyword + '（点击临时显示）'
      if (entry.button.textContent !== label) entry.button.textContent = label
      el.classList.add('lsb-social-collapsed')
    }
    const wordsFor = (config) => String(config.keywords || '').split(/\r?\n/).map((word) => word.trim().toLocaleLowerCase()).filter(Boolean).slice(0, 80)
    function refresh() {
      const config = api.config(), words = wordsFor(config)
      const account = config.notes ? owner() : ''
      const keep = new Set()
      if (account) {
        const rows = new Set()
        for (const anchor of document.querySelectorAll(authorSelector)) {
          const row = anchor.closest('li.post-item')
          if (row) {
            // Avatar, author and last-responder links share a row; resolve its author only once.
            if (rows.has(row)) continue
            rows.add(row)
          }
          const selected = row ? noteAnchor(row) : anchor
          if (selected && (!row || selected.closest('li.post-item') === row)) { keep.add(selected); paintNote(selected, account) }
        }
      }
      for (const anchor of noteNodes.keys()) if (!keep.has(anchor)) removeNote(anchor)
      for (const el of filters.keys()) if (!el.isConnected || !words.length) clearFilter(el)
      if (words.length) document.querySelectorAll(targetSelector).forEach(el => screen(el, config, words))
      else document.querySelectorAll('.lsb-social-collapsed').forEach(el => clearFilter(el))
    }
    api.ui.style('.lsb-social-button{font:inherit;color:inherit;margin-inline:4px;max-width:22ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lsb-social-note{display:inline-block;vertical-align:middle;font-size:.82em;line-height:1.25;padding:1px 4px;max-width:14ch;margin:0 3px;border:1px solid var(--line,#bbb);border-radius:4px;background:transparent;cursor:pointer;flex:0 0 auto;min-width:0}.lsb-social-collapsed{display:none!important}')
    api.ui.configTab({ order: 42 })
    api.handle?.('social-tools:notes-open',()=>api.ui.openPanel?.('social-notes'))
    api.ui.tab?.({id:'social-notes',name:'私有备注',order:43,render:renderNotes})
    api.ui.style('.lsb-note-controls,.lsb-note-record{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}.lsb-note-record{padding:10px 0;border-bottom:1px solid var(--line,#ddd)}.lsb-note-record p{flex:1 1 140px;overflow-wrap:anywhere;margin:0}.lsb-note-record small{color:var(--muted,#666);overflow-wrap:anywhere}.lsb-note-controls input,[data-note-editor] input,[data-note-editor] textarea,.lsb-note-controls select{background:var(--panel,#fff);color:inherit;border:1px solid var(--line,#ddd);border-radius:6px;padding:8px;min-width:0;max-width:100%}[data-note-editor] label{display:block;margin:8px 0}[data-note-editor] textarea,[data-note-editor] input{display:block;width:100%;box-sizing:border-box}[data-social-notes] [hidden]{display:none!important}')
    const onFocus=()=>{refresh();paintNotes()}
    const onVisible=()=>{if(!document.hidden)onFocus()}
    const onStorage=e=>{if(!e.key||e.key.startsWith('lsb_base:social-tools:note'))onFocus()}
    window.addEventListener('focus',onFocus);window.addEventListener('storage',onStorage);document.addEventListener('visibilitychange',onVisible)
    api.store.watch?.((key)=>{if(!batchNotes&&String(key).startsWith('note'))paintNotes()})
    api.dom.each(authorSelector, paintAddedNote)
    api.dom.each(targetSelector, (el) => { const config = api.config(); screen(el, config, wordsFor(config)) })
    api.on('route:changed', () => { opened = new WeakSet(); refresh();paintNotes() })
    api.on('config:changed:social-tools', () => { opened = new WeakSet(); refresh() })
    api.onDispose(() => {
      window.removeEventListener('focus',onFocus);window.removeEventListener('storage',onStorage);document.removeEventListener('visibilitychange',onVisible);notePanel?.remove();notePanel=null;editing=null
      for (const btn of noteNodes.values()) btn.remove()
      noteNodes.clear()
      for (const el of filters.keys()) clearFilter(el)
    })
    refresh()
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB?.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()
