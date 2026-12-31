import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { createPluginApi } from '../src/core/api-factory.js'
import { evaluateWatchAlerts } from '../extra/src/quotes/watches.js'
import { applyMigration, exportMigration, planMigration } from '../src/core/migration.js'

const later = 'lsb_base:reading-center:later'
const held = 'lsb_base:reading-center:held-topics'
const meta = 'lsb_base:reading-center:reading-meta:'
const resume = 'lsb_base:resume-reading:positions'
const cleared = 'lsb_base:resume-reading:positions-cleared'
const skin = 'lsb_base:skin:__config'
const note = 'lsb_base:social-tools:note:'
const tags = 'lsb_base:social-tools:note-tags:'
const extra = 'lsb_base:points-title-workbench-extra:'
const watches = extra+'quotes-watchlist:v1'
const alert = extra+'quotes-watch-alert-state:v1:server'
const cache = extra+'quotes-server-snapshot:v1'
const secret = 'lsb_base:ai-summary:__config'
const archive = 'lsb_base:my-archive:archive:7'
const row = title => ({title,addedAt:42})
const rule = (key,below=100) => ({key,below,above:null,enabled:true})
const categories = ['preferences','reading','notes','watches']
const payload = (data, cats=['reading'], ownerUid) => ({app:'lsb',schemaVersion:2,categories:cats,data,...ownerUid&&{ownerUid}})
let values, behavior
function localStorageStub() {
  const methods = {
    getItem: k => values.get(k) ?? null,
    setItem: (k,v) => { if (behavior?.(k,v)!=='drop') values.set(k,v) },
    removeItem: k => values.delete(k),
  }
  return new Proxy(methods,{
    ownKeys:()=>[...values.keys()],
    getOwnPropertyDescriptor:(_,k)=>values.has(k)?{enumerable:true,configurable:true,value:values.get(k)}:undefined,
  })
}
beforeEach(()=>{
  values=new Map()
  behavior=null
  for(const name of ['GM_getValue','GM_setValue','GM_listValues','GM_deleteValue']) delete globalThis[name]
  globalThis.localStorage=localStorageStub()
})
const set = (k,v) => {values.set(k,JSON.stringify(v))}
const get = k => JSON.parse(values.get(k)??'null')
const legacy = (data,opts={}) => planMigration({app:'lsb',data},{legacy:true,merge:false,...opts},'7')
const plan = (p, owner='7', opts={}) => planMigration(p,{categories,...opts},owner)

test('portable backup only copies selected allowlisted data and current account notes',()=>{
  set(later,{1:row('A')}); set(skin,{compactPostImages:true,fontUrl:'https://example.invalid/private'})
  set(note+'7:9','我的备注');set(tags+'7:9',['标签']);set(note+'8:9','其他账号')
  set(watches,[rule('title@SSR')]);set(secret,{apiKey:'private'});set(cache,{stamp:1});set(alert,[1]);set(archive,{private:true});set(cleared,42)
  const defaultExport=exportMigration().payload
  assert.deepEqual(Object.keys(defaultExport.data),[skin])
  assert.deepEqual(defaultExport.data[skin],{compactPostImages:true})
  const dump=exportMigration(categories,'7').payload
  assert.equal(dump.ownerUid,'7')
  assert.deepEqual(Object.keys(dump.data).sort(),[later,skin,note+'7:9',tags+'7:9',watches].sort())
  assert.throws(()=>exportMigration(['notes']),/请登录/)
  for (const term of ['private','其他账号','alert-state','positions-cleared','my-archive']) assert.ok(!JSON.stringify(dump).includes(term))
})

test('dry run merges individual records, preserves local conflicts and is idempotent',()=>{
  set(later,{1:row('旧记录')});set(held,{1:{...row('旧记录'),baseline:1,latest:3}})
  set(meta+'1',{group:'现有组',priority:'normal',replies:3,observedAt:42})
  set(resume,{1:{f:80,p:3,ts:42}})
  set(skin,{shell:false,fontUrl:'https://example.invalid/local-only'})
  set(watches,[rule('A@SSR',120)]);set(alert,{at:43})
  const before=[...values]
  const p=payload({
    [later]:{1:row('冲突'),2:row('新增')}, [held]:{2:{...row('新增'),baseline:1,latest:2}},
    [meta+'2']:{group:'分组',priority:'high',replies:2,observedAt:42}, [resume]:{2:{f:30,p:2,ts:42}},
    [skin]:{shell:true,compactPostImages:true}, [watches]:[rule('A@SSR'),rule('B@UR')],
  },['reading','preferences','watches']), preview=plan(p)
  assert.deepEqual([...values],before,'preview must not write')
  assert.equal(preview.summary.writes,6);assert.equal(preview.summary.inserted,6);assert.equal(preview.summary.conflicts,3)
  assert.deepEqual(applyMigration(preview,'7'),{imported:6,skipped:3,failed:false,rolledBack:0,unrestored:0})
  assert.deepEqual(get(later),{1:row('旧记录'),2:row('新增')})
  assert.equal(get(held)['1'].latest,3);assert.equal(get(held)['2'].latest,2)
  assert.equal(get(meta+'2').group,'分组');assert.equal(get(resume)['2'].p,2);assert.equal(get(resume)['1'].f,80)
  assert.deepEqual(get(skin),{shell:false,compactPostImages:true,fontUrl:'https://example.invalid/local-only'})
  assert.deepEqual(get(alert),{at:43});assert.deepEqual(get(watches),[rule('A@SSR',120),rule('B@UR')])
  assert.equal(plan(p).summary.writes,0)
})

test('notes merge only for their owner, retain paired conflicts and invalidate preview on account switch',()=>{
  set(tags+'7:10',['本地']);set(note+'8:9','其他账号')
  const p=payload({[note+'7:9']:'迁移',[tags+'7:9']:['标签'],[note+'7:10']:'不再添加'},['notes'],'7')
  assert.equal(plan(p,'8').summary.skipped,2);assert.equal(plan(p,'8').summary.writes,0)
  assert.equal(plan(p,'7',{categories:[]}).summary.writes,0)
  const preview=plan(p)
  assert.equal(preview.summary.conflicts,1)
  assert.throws(()=>applyMigration(preview,'8'),/账号已变/)
  assert.equal(get(note+'7:9'),null)
  assert.equal(applyMigration(preview,'7').imported,2)
  assert.equal(get(note+'7:9'),'迁移');assert.deepEqual(get(tags+'7:9'),['标签'])
  assert.equal(get(note+'7:10'),null);assert.deepEqual(get(tags+'7:10'),['本地']);assert.equal(get(note+'8:9'),'其他账号')
  assert.throws(()=>plan(payload({[note+'8:9']:'错账号'},['notes'],'7')),/格式无效/)
})

test('rejects unknown schemas, unsafe fields, poisoned keys and stale preview',()=>{
  assert.throws(()=>planMigration({app:'lsb',data:{}}),/兼容/)
  assert.throws(()=>planMigration({...payload({}),schemaVersion:9}),/不支持/)
  assert.throws(()=>plan(payload({[alert]:{at:42}},['watches'])),/格式无效/)
  assert.throws(()=>plan(payload({[skin]:{fontUrl:'https://example.invalid/'}},['preferences'])),/格式无效/)
  assert.throws(()=>plan(payload({[held]:{1:{...row('bad'),baseline:10,latest:9}}})),/格式无效/)
  assert.throws(()=>plan(payload({[later]:JSON.parse('{"__proto__":{"polluted":1}}')})),/格式无效/)
  assert.equal({}.polluted,undefined)
  const preview=plan(payload({[later]:{2:row('new')}}))
  set(later,{1:row('external')})
  assert.throws(()=>applyMigration(preview,'7'),/重新预览/)
  assert.deepEqual(get(later),{1:row('external')})
  const notePreview=plan(payload({[note+'7:9']:'new'},['notes'],'7'))
  set(tags+'7:9',['other tab'])
  assert.throws(()=>applyMigration(notePreview,'7'),/重新预览/)
})

test('localStorage quota on second key produces no false success and restores earlier values',()=>{
  set(skin,{shell:false})
  behavior=k=>{if(k===later) throw new Error('QuotaExceededError')}
  const p=legacy({[skin]:{shell:true},[later]:{3:row('x')}})
  assert.deepEqual(applyMigration(p,'7'),{imported:0,skipped:0,failed:true,rolledBack:1,unrestored:0})
  assert.deepEqual(get(skin),{shell:false});assert.equal(get(later),null)
})

test('GM silent write failure bypasses memo and rolls back an inserted key',async()=>{
  globalThis.GM_listValues=()=>[...values.keys()]
  globalThis.GM_getValue=(key,def)=>values.has(key)?get(key):def
  globalThis.GM_setValue=(key,v)=>{if(key!==later)set(key,v)}
  globalThis.GM_deleteValue=key=>values.delete(key)
  const {makeStore}=await import('../src/store.js')
  const store=makeStore('skin')
  assert.equal(store.get('__config','missing'),'missing')
  const p=legacy({[skin]:{shell:true},[later]:{3:row('x')}})
  assert.deepEqual(applyMigration(p,'7'),{imported:0,skipped:0,failed:true,rolledBack:1,unrestored:0})
  assert.equal(store.get('__config','missing'),'missing')
  assert.equal(applyMigration(plan(payload({[skin]:{shell:true}},['preferences'])),'7').imported,1)
  const cold=await import('../src/store.js?migration-cold-gm')
  assert.deepEqual(cold.makeStore('skin').get('__config'),{shell:true})
})

test('failed rollback and concurrent writes are reported rather than hidden',()=>{
  set(skin,{shell:false})
  behavior=(k,v)=>{ if(k===later || (k===skin && v==='{"shell":false}')) throw new Error('Storage blocked') }
  const p=legacy({[skin]:{shell:true},[later]:{3:row('x')}})
  assert.deepEqual(applyMigration(p,'7'),{imported:0,skipped:0,failed:true,rolledBack:0,unrestored:1})
  assert.deepEqual(get(skin),{shell:true})
  behavior=k=>{ if(k===later) set(skin,{shell:false,glass:true}) }
  const race=legacy({[skin]:{shell:true,glass:false},[later]:{3:row('x')}})
  assert.deepEqual(applyMigration(race,'7'),{imported:0,skipped:0,failed:true,rolledBack:1,unrestored:1})
  assert.deepEqual(get(skin),{shell:false,glass:true});assert.equal(get(later),null)
})

test('explicit legacy modes accept old payloads and exclude known private state',()=>{
  set(skin,{shell:false})
  const input={[skin]:{shell:true},[later]:{3:row('x')},[secret]:{apiKey:'x'},[alert]:{at:42},[cache]:{},[archive]:{},[cleared]:42,[note+'8:9']:'wrong','lsb_base:custom:__config':{apiKey:'unknown-secret'},[extra+'quotes-pack:v1']:[1]}
  const p=legacy(input,{merge:true})
  assert.equal(p.summary.conflicts,1);assert.equal(p.summary.skipped,8)
  assert.equal(applyMigration(p,'7').imported,1)
  assert.equal(get(skin).shell,false);assert.deepEqual(get(later),{3:row('x')})
  assert.equal(applyMigration(legacy(input),'7').imported,1)
  assert.equal(get(skin).shell,true)
  for (const key of [secret,alert,cache,archive,cleared,note+'8:9','lsb_base:custom:__config',extra+'quotes-pack:v1']) assert.equal(get(key),null)
})

test('actual settings entry previews and confirms; write failure never says success',async t=>{
  const dom=new JSDOM('<main></main>',{url:'https://linux.sb/',runScripts:'outside-only'})
  t.after(()=>dom.window.close())
  const w=dom.window, host=w.document.querySelector('main'), toasts=[]
  const core={snapshot:{me:{uid:7}},bus:{handle:()=>{throw new Error('default install must not expose debug export')}},_pluginLogger:()=>({}),
    ui:{registerTab:tab=>tab.render(host),confirm:async()=>true,toast:(msg,opts)=>toasts.push({msg,opts})}}
  w.LSB={register:(manifest,setup)=>setup(createPluginApi({...manifest,disposers:[]},core))}
  w.eval(readFileSync(new URL('../plugins/data-migration.user.js',import.meta.url),'utf8'))
  const el=sel=>host.querySelector(sel), preview=el('[data-preview]'), apply=el('[data-apply]'), json=el('[data-json]'), status=el('[data-result]')
  el('[data-category=reading]').checked=true
  json.value=JSON.stringify(payload({[later]:{1:row('测试')}}))
  assert.equal(apply.disabled,true)
  preview.click();assert.match(status.textContent,/1 个存储键待写入/);assert.equal(get(later),null)
  behavior=()=>{throw new Error('quota')}
  await apply.onclick()
  assert.match(status.textContent,/导入失败/);assert.equal(toasts.at(-1).opts.type,'error')
  behavior=null
  preview.click();await apply.onclick()
  assert.match(status.textContent,/已核对 1 个写入键/);assert.equal(toasts.at(-1).opts.type,'success')
  assert.deepEqual(get(later),{1:row('测试')})
  globalThis.localStorage=localStorageStub()
  const cold=await import('../src/store.js?migration-cold-local')
  assert.deepEqual(cold.makeStore('reading-center').get('later'),{1:row('测试')})
})

test('restored rules may alert on the next valid snapshot but do not inherit old receipts',()=>{
  const key='A@SSR', at=Date.now()
  const preview=plan(payload({[watches]:[rule(key)]},['watches']))
  assert.equal(applyMigration(preview,'7').imported,1)
  assert.equal(get(alert),null)
  const snap={fetchedAt:at,coverage:{complete:true},titles:{[key]:{lo:80}}}
  const watch=get(watches), first=evaluateWatchAlerts(watch,get(alert),snap,'server',at)
  assert.equal(first.hits.length,1)
  assert.equal(evaluateWatchAlerts(watch,first,{...snap,fetchedAt:at+1},'server',at+1).hits.length,0)
})

test('oversized export refuses instead of emitting an unrestorable file',()=>{
  for(let i=1;i<=4001;i++) set(meta+i,{group:'group'})
  assert.throws(()=>exportMigration(['reading']),/4000/)
})

test('switching tabs cancels an outstanding confirmation even when the panel host is reused',async t=>{
  const dom=new JSDOM('<main></main>',{url:'https://linux.sb/',runScripts:'outside-only'})
  t.after(()=>dom.window.close())
  const w=dom.window, host=w.document.querySelector('main')
  let unmount, confirmed
  const core={snapshot:{me:{uid:7}},bus:{handle:()=>()=>{}},_pluginLogger:()=>({}),
    ui:{registerTab:tab=>{unmount=tab.render(host)},confirm:()=>new Promise(resolve=>{confirmed=resolve}),toast:()=>{}}}
  w.LSB={register:(manifest,setup)=>setup(createPluginApi({...manifest,disposers:[]},core))}
  w.eval(readFileSync(new URL('../plugins/data-migration.user.js',import.meta.url),'utf8'))
  host.querySelector('[data-category=reading]').checked=true
  host.querySelector('[data-json]').value=JSON.stringify(payload({[later]:{1:row('not applied')}}))
  host.querySelector('[data-preview]').click()
  const checking=host.querySelector('[data-apply]').onclick()
  assert.equal(typeof confirmed,'function')
  unmount();host.replaceChildren()
  confirmed(true);await checking
  assert.equal(host.isConnected,true);assert.equal(get(later),null)
})
