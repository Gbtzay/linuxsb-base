import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { createCommandPalette } from '../extra/src/ui/command-palette.js'
import { EXTRA_PLUGIN_ID } from '../extra/src/contracts.js'

const openDoms = new Set()
const paletteSelector = '[data-extra-command-palette]'
const styleSelector = '[data-extra-command-style]'
const inputSelector = paletteSelector + ' input[role=combobox]'
const rows = d => [...d.querySelectorAll(paletteSelector + ' [role=option]')]
const text = d => rows(d).map(x => x.textContent)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(predicate, ms=2600) {
  const deadline=Date.now()+ms
  while (Date.now()<deadline) { if (predicate()) return true; await pause(20) }
  return !!predicate()
}
function key(w, target, name, extras={}) {
  const event = new w.KeyboardEvent('keydown', { key:name, bubbles:true, cancelable:true, ...extras })
  target.dispatchEvent(event)
  return event
}
function filter(w, value) {
  const input=w.document.querySelector(inputSelector)
  assert.ok(input,'palette search control mounted')
  input.value=value
  input.dispatchEvent(new w.Event('input',{bubbles:true}))
  return input
}
function harness() {
  const dom=new JSDOM('<button id="entry">Launch</button><input id="external">',{url:'https://linux.sb/'})
  openDoms.add(dom)
  const w=dom.window,d=w.document,entry=d.getElementById('entry')
  let reads=0,closes=0,source=[]
  const ran=[],errors=[]
  const palette=createCommandPalette({doc:d,win:w,getCommands(){reads++;return source},onClose(){closes++},onError(error){errors.push(error)}})
  source=[{id:'market',title:'市场行情',group:'行情',keywords:['Market','价格'],description:'只读行情',run:()=>ran.push('market')},
    {id:'reading',title:'阅读中心',keywords:'Unread bookmark',run:()=>ran.push('reading')},
    {id:'settings',title:'<img src=x> Settings',run:()=>ran.push('settings')},
    {id:'market',title:'重复命令',run:()=>ran.push('duplicate')},{id:'bad',title:'不可执行'}]
  return {dom,w,d,entry,palette,ran,errors,reads:()=>reads,closes:()=>closes,setSource(v){source=v}}
}
afterEach(()=>{
  for(const dom of openDoms){try{dom.window.LSB?.shutdown()}catch{};dom.window.close()}
  openDoms.clear()
})
test('命令面板按需初始化、去重、输入安全、重新打开重新读取目录',()=>{
  const h=harness(),{d,palette,entry}=h
  assert.equal(h.reads(),0);assert.equal(d.querySelector(paletteSelector),null);assert.equal(d.querySelector(styleSelector),null)
  entry.focus();assert.ok(palette.open({trigger:entry}));assert.ok(palette.isOpen())
  assert.equal(h.reads(),1);assert.equal(rows(d).length,3);assert.equal(d.querySelector(paletteSelector+' img'),null)
  assert.match(text(d)[2],/<img src=x>/)
  assert.ok(palette.open());assert.equal(h.reads(),1);assert.equal(d.querySelectorAll(paletteSelector).length,1)
  assert.equal(d.querySelector(paletteSelector).getAttribute('aria-modal'),'true')
  assert.ok(palette.close());assert.strictEqual(d.activeElement,entry);assert.equal(h.closes(),1)
  assert.equal(d.querySelector(styleSelector),null);assert.equal(d.querySelector(paletteSelector),null)
  h.setSource([{id:'new',title:'新目录',run(){}}]);assert.ok(palette.open());assert.equal(h.reads(),2);assert.equal(rows(d).length,1)
  palette.dispose();palette.dispose();assert.equal(palette.open(),false);assert.equal(d.querySelector(styleSelector),null)
})
test('命令搜索按关键词、标题、组、描述匹配，空状态不执行，键盘和点击真实调用',()=>{
  const {w,d,palette,ran}=harness();palette.open()
  assert.equal(rows(d).length,3)
  filter(w,'MARKET 价格');assert.deepEqual(text(d),['市场行情行情 · 只读行情'])
  filter(w,'只读行情');assert.equal(rows(d).length,1)
  let input=filter(w,'不存在');assert.equal(rows(d).length,0);assert.equal(input.hasAttribute('aria-activedescendant'),false)
  key(w,input,'Enter');assert.deepEqual(ran,[]);assert.ok(palette.isOpen())
  input=filter(w,'');const activeBefore=input.getAttribute('aria-activedescendant')
  key(w,input,'ArrowUp');assert.notEqual(input.getAttribute('aria-activedescendant'),activeBefore)
  assert.equal(rows(d).at(-1).getAttribute('aria-selected'),'true')
  key(w,input,'ArrowDown');assert.equal(input.getAttribute('aria-activedescendant'),activeBefore)
  input=filter(w,'Unread');key(w,input,'Enter');assert.deepEqual(ran,['reading']);assert.equal(palette.isOpen(),false)
  palette.open();filter(w,'价格');rows(d)[0].click();assert.deepEqual(ran,['reading','market']);assert.equal(palette.isOpen(),false)
})
test('命令面板焦点循环、Esc、IME、执行失败与移除触发元素均安全',()=>{
  const h=harness(),{w,d,entry,palette,ran}=h;entry.focus();palette.open({trigger:entry})
  const input=d.querySelector(inputSelector), close=d.querySelector(paletteSelector+' button')
  assert.strictEqual(d.activeElement,input);key(w,input,'Tab');assert.strictEqual(d.activeElement,close)
  key(w,close,'Tab',{shiftKey:true});assert.strictEqual(d.activeElement,input)
  key(w,input,'Enter',{isComposing:true});key(w,input,'Escape',{isComposing:true})
  assert.ok(palette.isOpen());assert.deepEqual(ran,[])
  key(w,input,'Escape');assert.equal(palette.isOpen(),false);assert.strictEqual(d.activeElement,entry)
  h.setSource([{id:'failed',title:'失败',run(){throw new Error('fixture failed')}}])
  palette.open({trigger:entry});entry.remove();key(w,d.querySelector(inputSelector),'Enter')
  assert.equal(palette.isOpen(),false);assert.equal(h.errors.length,1);assert.equal(h.errors[0].message,'fixture failed')
})
function boot(uiMode='legacy',width=1280,extraConfig={}) {
  const fixture=readFileSync(new URL('./fixtures/home.html',import.meta.url),'utf8')
  const dom=new JSDOM(fixture,{url:'https://linux.sb/',runScripts:'outside-only'});openDoms.add(dom)
  const w=dom.window,d=w.document,calls=[]
  w.unsafeWindow=w;w.scrollTo=()=>{}
  w.requestAnimationFrame=fn=>w.setTimeout(()=>fn(Date.now()),0);w.cancelAnimationFrame=id=>w.clearTimeout(id)
  Object.defineProperty(w,'innerWidth',{configurable:true,value:width});Object.defineProperty(w,'innerHeight',{configurable:true,value:840})
  w.localStorage.setItem('lsb_base:__core:rate','10');w.localStorage.setItem('lsb_base:__core:urlPoll','0')
  w.localStorage.setItem('lsb_base:skin:__config',JSON.stringify({uiMode,topicSpa:true}))
  w.localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1','true')
  w.localStorage.setItem('lsb_base:'+EXTRA_PLUGIN_ID+':__config',JSON.stringify({enableQuotesAuto:false,enableForgeSelect:false,...extraConfig}))
  const menus=new Map();let nextMenu=0
  w.GM_registerMenuCommand=(label,fn)=>{const id=++nextMenu;menus.set(id,{label,fn});return id}
  w.GM_unregisterMenuCommand=id=>menus.delete(id)
  w.fetch=async(target,init={})=>{calls.push({href:String(target),method:init.method||'GET'});return {ok:true,status:200,url:String(target),text:async()=>''}}
  w.eval(readFileSync(new URL('../dist/linuxsb-extra.user.js',import.meta.url),'utf8'))
  return {w,d,calls,menus}
}

import { createCommandCatalog } from '../extra/src/ui/command-catalog.js'
test('命令目录只包含当前有能力的模块和设置，执行前重新确认，行情不自动刷新',()=>{
  const ctrl=new AbortController(), calls=[]
  let panels=[{id:'reading-center'},{id:'social-notes'}]
  let settings=[{id:'reading-center',name:'阅读',state:'active'},{id:'social-tools',name:'备注',state:'disabled'},{id:'hidden',state:'inactive'}]
  const api={signal:ctrl.signal,ui:{panels:()=>panels,settingsPlugins:()=>settings,openPanel:id=>calls.push(['panel',id]),openPluginSettings:id=>calls.push(['settings',id])},
    hasHandler:()=>true,request:id=>calls.push(['unexpected-rpc',id])}
  const workbench={openWindow:opts=>calls.push(['workbench',opts])}
  let commands=createCommandCatalog({api,workbench})
  assert.deepEqual(commands.map(x=>x.id),['reading-center','market','workbench','settings:reading-center'])
  assert.deepEqual(calls,[],'building command list must not execute commands')
  commands.find(x=>x.id==='market').run();commands.find(x=>x.id==='workbench').run();commands.find(x=>x.id==='settings:reading-center').run()
  assert.deepEqual(calls,[['workbench',{tab:'market',autoRefresh:false}],['workbench',{tab:'overview',autoRefresh:false}],['settings','reading-center']])
  const reading=commands.find(x=>x.id==='reading-center')
  settings=settings.map(x=>x.id==='reading-center'?{...x,state:'disabled'}:x)
  assert.equal(reading.run(),false);assert.equal(calls.length,3)
  settings=settings.map(x=>x.id==='social-tools'?{...x,state:'active'}:x)
  commands=createCommandCatalog({api,workbench});assert.ok(commands.some(x=>x.id==='social-notes'))
  commands.find(x=>x.id==='social-notes').run();assert.deepEqual(calls.at(-1),['panel','social-notes'])
  panels=[];assert.equal(createCommandCatalog({api,workbench}).some(x=>x.id==='social-notes'),false,'absent panel cannot use RPC fallback')
  ctrl.abort();assert.deepEqual(createCommandCatalog({api,workbench}),[]);assert.equal(commands.find(x=>x.id==='market').run(),false)
})
test('旧基座正向能力回退：只接受实际 RPC，不能显示未安装模块',()=>{
  let calls=[]
  const api={hasHandler:id=>id==='reading-center:open',request:id=>calls.push(id)}
  const commands=createCommandCatalog({api})
  assert.deepEqual(commands.map(x=>x.id),['reading-center'])
  commands[0].run()
  assert.deepEqual(calls,['reading-center:open'])
})
const openShortcut=(w,target,extras={})=>key(w,target,'k',{code:'KeyK',ctrlKey:true,altKey:true,shiftKey:true,...extras})
for(const [uiMode,width] of [['legacy',1280],['ios27',390]]) {
  test('实际 Extra 入口与命令执行、路由 teardown：'+uiMode+'/'+width,async()=>{
    const {w,d,calls,menus}=boot(uiMode,width)
    const entrySel='[data-lsb-extra-entry="command-palette"]'
    assert.ok(await until(()=>d.querySelector(entrySel)),'active skin command entry appears')
    assert.equal(d.querySelector(paletteSelector),null);assert.equal(d.querySelector(styleSelector),null)
    assert.equal(d.querySelectorAll(entrySel).length,1)
    assert.equal(d.getElementById('lsb-shell')?.getAttribute('data-lsb-canvas-shell')==='true',uiMode==='ios27')
    assert.equal([...menus.values()].filter(m=>m.label==='打开命令面板').length,1)
    const entry=d.querySelector(entrySel)
    ;(entry.querySelector('button,a')||entry).click()
    assert.ok(await until(()=>d.querySelector(inputSelector)),'real click opens palette')
    assert.equal(d.querySelector(paletteSelector).getAttribute('role'),'dialog')
    filter(w,'market')
    const target=d.querySelector(paletteSelector+' [data-command-id=market]')
    assert.ok(target,'market catalog command available')
    const c=calls.length;target.click()
    assert.equal(d.querySelector(paletteSelector),null)
    assert.ok(await until(()=>d.querySelector('[data-points-title-workbench]')),'market command opens real workbench')
    assert.equal(calls.filter((x,i)=>i>=c&&x.method.toUpperCase()!=='GET').length,0)
    assert.equal(calls.filter((x,i)=>i>=c&&/gacha_market/.test(x.href)).length,0,'command opening must not initiate market refresh')
    d.querySelector('[data-workbench-close]').click();d.activeElement?.blur?.()
    openShortcut(w,d.body)
    assert.ok(await until(()=>d.querySelector(inputSelector)),'configured keyboard shortcut works')
    w.LSB.bus.emit('route:changed',{href:w.location.href},{source:'core'})
    assert.ok(await until(()=>!d.querySelector(paletteSelector)),'route change closes open palette')
    assert.equal(d.querySelector(styleSelector),null)
    const menu=[...menus.values()].find(m=>m.label==='打开命令面板');menu.fn();assert.ok(d.querySelector(inputSelector));key(w,d.querySelector(inputSelector),'Escape')
    w.LSB.disable(EXTRA_PLUGIN_ID)
    assert.ok(await until(()=>!d.querySelector(entrySel)))
    openShortcut(w,d.body);assert.equal(d.querySelector(paletteSelector),null,'disabled plugin cannot reopen')
    assert.equal([...menus.values()].filter(m=>m.label==='打开命令面板').length,0)
  })
}
test('实际 Extra 快捷键避开输入框、contenteditable、Ctrl+K 冲突、IME、repeat 和 off',async()=>{
  const {w,d}=boot()
  assert.ok(await until(()=>d.querySelector('[data-lsb-extra-entry="command-palette"]')))
  const inputs=['input','textarea','div'].map(t=>d.createElement(t))
  inputs[2].setAttribute('contenteditable','true')
  for(const element of inputs){d.body.append(element);element.focus();assert.equal(openShortcut(w,element).defaultPrevented,false)}
  d.activeElement?.blur?.()
  assert.equal(key(w,d.body,'k',{code:'KeyK',ctrlKey:true}).defaultPrevented,false)
  assert.equal(openShortcut(w,d.body,{isComposing:true}).defaultPrevented,false)
  assert.equal(openShortcut(w,d.body,{repeat:true}).defaultPrevented,false)
  assert.equal(d.querySelector(paletteSelector),null)
  const on=openShortcut(w,d.body);assert.equal(on.defaultPrevented,true);assert.ok(await until(()=>d.querySelector(inputSelector)))
  key(w,d.querySelector(inputSelector),'Escape');assert.equal(d.querySelector(paletteSelector),null)
  const configKey='lsb_base:'+EXTRA_PLUGIN_ID+':__config'
  const config=JSON.parse(w.localStorage.getItem(configKey)||'{}')
  config.commandShortcut='off';w.localStorage.setItem(configKey,JSON.stringify(config))
  w.LSB.bus.emit('config:changed:'+EXTRA_PLUGIN_ID,config,{source:'core'})
  assert.equal(openShortcut(w,d.body).defaultPrevented,false);assert.equal(d.querySelector(paletteSelector),null)
  const entry=d.querySelector('[data-lsb-extra-entry="command-palette"]')
  ;(entry.querySelector('button,a')||entry).click()
  assert.ok(await until(()=>d.querySelector(inputSelector)),'off only disables keyboard, not UI entry')
})

import { createCommandShortcut } from '../extra/src/ui/command-shortcuts.js'
test('快捷键可配置、尊重已有处理器与模态状态、IME 生命周期、停止后无监听',()=>{
  const h=harness(),{w,d}=h;let selected='ctrl+alt+shift+p', opened=0
  const shortcut=createCommandShortcut({doc:d,win:w,getShortcut:()=>selected,onOpen:()=>opened++})
  shortcut.start();shortcut.start()
  assert.equal(openShortcut(w,d.body).defaultPrevented,false)
  const p=key(w,d.body,'p',{code:'KeyP',ctrlKey:true,altKey:true,shiftKey:true})
  assert.equal(p.defaultPrevented,true);assert.equal(opened,1)
  selected='alt+shift+k'
  assert.equal(openShortcut(w,d.body).defaultPrevented,false)
  const alt=()=>openShortcut(w,d.body,{ctrlKey:false})
  const blocker=e=>e.preventDefault();d.body.addEventListener('keydown',blocker,{once:true});alt();assert.equal(opened,1)
  d.dispatchEvent(new w.CompositionEvent('compositionstart',{bubbles:true}));alt();assert.equal(opened,1)
  d.dispatchEvent(new w.CompositionEvent('compositionend',{bubbles:true}))
  const dialog=d.createElement('div');dialog.setAttribute('role','dialog');d.body.append(dialog)
  alt();assert.equal(opened,1)
  dialog.hidden=true;alt();assert.equal(opened,2)
  selected='off';alt();assert.equal(opened,2)
  selected='alt+shift+k';shortcut.dispose();shortcut.dispose();alt();assert.equal(opened,2)
})

test('真实 Extra 原生窄屏回退入口及阅读中心、私有备注、插件设置命令',async()=>{
  const {w,d}=boot('legacy',390)
  assert.ok(await until(()=>w.LSB?.ready))
  w.LSB.disable('skin')
  const top='[data-lsb-extra-top-command]'
  assert.ok(await until(()=>d.querySelector(top)),'关闭皮肤后原生顶栏入口存在')
  const open=()=>{
    d.querySelector(top).click()
    assert.ok(d.querySelector(inputSelector))
  }
  const command=id=>d.querySelector(paletteSelector+' [data-command-id="'+id+'"]')
  const click=id=>{const el=command(id);assert.ok(el,'live command '+id);el.click();assert.equal(d.querySelector(paletteSelector),null)}
  const closePanel=()=>{d.querySelector('.lsb-panel-close')?.click();assert.equal(d.querySelector('.lsb-panel'),null)}
  open();click('reading-center');assert.ok(await until(()=>d.querySelector('[data-reading-center]')))
  closePanel()
  open();click('social-notes');assert.ok(await until(()=>d.querySelector('[data-social-notes]')))
  closePanel()
  open();click('settings:'+EXTRA_PLUGIN_ID)
  assert.ok(await until(()=>d.querySelector('.lsb-panel')?.textContent.includes('命令面板快捷键')))
  closePanel()
  w.LSB.disable('social-tools')
  open();assert.equal(command('social-notes'),null,'停用模块实时隐藏备注命令')
  key(w,d.querySelector(inputSelector),'Escape')
  w.LSB.enable('social-tools')
  assert.ok(await until(()=>w.LSB.info().plugins.some(p=>p.id==='social-tools'&&p.state==='active')))
  open();assert.ok(command('social-notes'),'恢复后实时重新发现命令')
  key(w,d.querySelector(inputSelector),'Escape')
})
test('执行命令时焦点归新面板而非异步恢复至旧入口',async()=>{
  const h=harness(),{w,d,entry,palette}=h
  const target=d.createElement('button');target.textContent='new panel focus';d.body.append(target)
  h.setSource([{id:'open-panel',title:'新面板',run(){target.focus()}}])
  entry.focus();palette.open({trigger:entry});rows(d)[0].click()
  await pause(0);assert.strictEqual(d.activeElement,target);assert.equal(palette.isOpen(),false)
})
