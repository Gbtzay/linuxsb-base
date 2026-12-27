import test from 'node:test'
import assert from 'node:assert/strict'
import { createQuotesEngine } from '../extra/src/quotes/index.js'
import { SERVER_MARKET_URL, SERVER_POLL_MS, validateServerSnapshot, validateServerCache, requestServerSnapshot } from '../extra/src/quotes/server-source.js'

import { REMOTE_HISTORY_ROWS, REMOTE_HISTORY_SNAPSHOTS, REMOTE_HISTORY_KEYS, REMOTE_CANDLE_CACHES } from '../extra/src/quotes/remote-history.js'
import { createTitleInterner } from '../extra/src/contracts.js'
import { createPlannerSolver } from '../extra/src/planner/solver.js'

const initial = Date.now() - 1000
const row = (id = '1', price = 100, qty = 2) => ({ id, name: '传说之龙', rarity: 'SSR', price, qty })
const snapshot = (at = initial, listings = [row()], id = 'market-1') => ({ schemaVersion: 1, snapshotId: id, fetchedAt: at, priceBasis: 'asking_price', coverage: { expectedPages: 8, fetchedPages: 8, failedPages: 0, challengePages: 0, declaredTotal: listings.length, observedListings: listings.length, complete: true }, listings })
const response = (s, etag = 'W/"one"') => new Response(JSON.stringify(s), { headers: { 'Content-Type': 'application/json', ETag: etag } })
function harness({ config = { marketSource: 'server' }, fetcher, cache = new Map(), now = initial } = {}) {
  let clock = now
  const calls = [], emitted = [], reads = [], writes = []
  const api = { store: { get: (k, d) => { reads.push(k); return cache.get(k) ?? d }, set: (k,v) => { writes.push(k); return cache.set(k,v) } }, net: { raw: async () => { throw new Error('local fetch not expected') } } }
  const runtime = { api, config: () => config, emit: (event,payload) => emitted.push({event,payload}) }
  const q = createQuotesEngine(runtime, { enableElection: false, now: () => clock, serverFetcher: async (url, opts) => { calls.push({url,opts}); return fetcher(url,opts) } })
  return { q, config, cache, calls, emitted, reads, writes, advance: ms => { clock += ms }, now: () => clock }
}

test('strict remote validation rejects partial/malformed/duplicate/overflow, accepts full empty book', () => {
  const p = snapshot()
  assert.equal(validateServerSnapshot(p).listings.length, 1)
  for (const bad of [
    {...p, schemaVersion: 2}, {...p, priceBasis:'asking_floor_price'}, {...p, coverage: {...p.coverage, complete:false}},
    {...p, coverage: {...p.coverage, failedPages:1}}, {...p, coverage: {...p.coverage, declaredTotal:2}},
    snapshot(initial,[row(),row()]), snapshot(initial,[row('1',0)]), snapshot(initial,[row('1',1,0)]),
    snapshot(initial,[row('1',1,0xffffffff),row('2',1,1)]), snapshot(initial,[{...row(), serial:'#01'}]),
    snapshot(initial,[{...row(), name:'bad\nname'}]), snapshot(initial,[{...row(), id:'bad'}]),
  ]) assert.throws(() => validateServerSnapshot(bad), /无效/)
  assert.equal(validateServerSnapshot(snapshot(initial,[])).listings.length,0)
})

test('opt-in server uses one anonymous GET, conditional 304 retains sample/time, failure/backoff no fallback', async () => {
  const replies = [response(snapshot()), new Response(null,{status:304}), new Response(null,{status:429,headers:{'Retry-After':'900'}}), new Response(null,{status:503})]
  const h = harness({fetcher: async () => replies.shift()})
  const {q} = h
  const [a,b] = await Promise.all([q.refresh(),q.refresh()])
  assert.equal(h.calls.length,1); assert.equal(a.fetchedAt,initial); assert.equal(b.fetchedAt,initial)
  assert.equal(h.calls[0].url,SERVER_MARKET_URL)
  const request = h.calls[0].opts
  assert.equal(request.credentials,'omit'); assert.equal(request.referrer,''); assert.equal(request.referrerPolicy,'no-referrer'); assert.equal(request.redirect,'error'); assert.equal(request.method,'GET'); assert.deepEqual(request.headers,{Accept:'application/json'})
  assert.equal(q.pollMs(),SERVER_POLL_MS); assert.equal(q.seriesBuffer.snapCount,1)
  h.advance(SERVER_POLL_MS); await q.refresh()
  assert.equal(h.calls[1].opts.headers['If-None-Match'],'W/"one"'); assert.equal(q.seriesBuffer.snapCount,1); assert.equal(q.getMarketData().fetchedAt,initial)
  h.advance(SERVER_POLL_MS); await assert.rejects(q.refresh(), /429/)
  assert.equal(q.status().stale,true); assert.equal(q.getMarketData().fetchedAt,initial)
  await q.refresh(); assert.equal(h.calls.length,3)
  h.advance(899_999); await q.refresh(); assert.equal(h.calls.length,3)
  h.advance(1); await assert.rejects(q.refresh(),/503/); assert.equal(q.getMarketData().fetchedAt,initial); assert.equal(q.seriesBuffer.snapCount,1)
  q.dispose()
})

test('server snapshot cache persists separately, no inferred sales, local history untouched by switching', async () => {
  let out = response(snapshot())
  const h = harness({config:{marketSource:'local'},fetcher:async()=>out})
  const {q,config} = h
  q.ingestListings([{...row('local',5),name:'本地'}],initial)
  assert.equal(h.calls.length,0); assert.equal(q.getPriceByKey('本地@SSR').lo,5)
  config.marketSource='server'; await q.refresh(); assert.equal(q.status().source,'server'); assert.equal(q.getPriceByKey('本地@SSR').listed,false)
  assert.equal(q.getPriceByKey('传说之龙@SSR').lo,100)
  h.advance(SERVER_POLL_MS); out=response(snapshot(h.now(),[row('2',200,1)],'market-2'),'"two"'); await q.refresh()
  assert.deepEqual(q.sumFlow('传说之龙@SSR',{rangeDays:7,now:h.now()}),{sold:0,fills:0})
  assert.equal(q.getMarketData().estimatedTrades,false)
  config.marketSource='local'; assert.equal(q.getPriceByKey('本地@SSR').lo,5); assert.equal(q.seriesBuffer.snapCount,1)
  const restarted=harness({fetcher:async()=>{throw Error('no fetch')}, cache:h.cache, now:h.now()})
  assert.equal(restarted.q.getMarketData().snapshotId,'market-2'); assert.equal(restarted.q.getPriceByKey('传说之龙@SSR').lo,200)
  q.dispose(); restarted.q.dispose()
})

test('late response from switched source ignored, previous valid snapshot retained on partial and older data',async()=>{
  let release; const h=harness({fetcher:()=>new Promise(r=>{release=r})}); const pending=h.q.snap(true)
  await Promise.resolve(); await Promise.resolve()
  h.config.marketSource='local'; h.q.collector.syncSource(); release(response(snapshot())); await pending
  assert.equal(h.q.getMarketData(),null); assert.equal(h.cache.has('quotes-server-snapshot:v1'),false)
  h.q.dispose()
  const cached={snapshot:snapshot(),etag:'"old"'}
  await assert.rejects(requestServerSnapshot({cached,fetcher:async()=>response(snapshot(initial-1,[row()],'market-0'))}),/无效/)
  await assert.rejects(requestServerSnapshot({cached,fetcher:async()=>response({...snapshot(initial+1),coverage:{...snapshot().coverage,complete:false}})}),/无效/)
})

test('shared poll status marks reopened/follower cache stale and restores healthy state on recovery; ETag changes survive reload', async () => {
  const replies = [response(snapshot(),'"old"'),new Response(null,{status:503}),response(snapshot(),'"new"')]
  const a=harness({fetcher:async()=>replies.shift()})
  await a.q.refresh(); a.advance(SERVER_POLL_MS); await assert.rejects(a.q.refresh(),/503/)
  const b=harness({cache:a.cache,now:a.now(),fetcher:async()=>{throw Error('no network during shared backoff')}})
  assert.equal(b.q.status().stale,true); assert.match(b.q.status().lastErr,/503/)
  b.advance(30_000); await b.q.refresh(); assert.equal(b.calls.length,0)
  a.advance(SERVER_POLL_MS); await a.q.refresh()
  assert.equal(b.q.status().lastErr,null); assert.equal(a.q.seriesBuffer.snapCount,1)
  assert.equal(a.cache.get('quotes-server-snapshot:v1').etag,'"new"')
  a.q.dispose(); b.q.dispose()
})

test('server request refuses unsolicited 304, wrong MIME, redirects and oversized bodies; obeys timeout even if a fetch mock ignores abort', async () => {
  await assert.rejects(requestServerSnapshot({fetcher:async()=>new Response(null,{status:304})}),/304/)
  await assert.rejects(requestServerSnapshot({fetcher:async()=>new Response('{}',{headers:{'Content-Type':'text/html'}})}),/无效/)
  await assert.rejects(requestServerSnapshot({fetcher:async()=>({url:'https://other.example/',status:200})}),/无效/)
  await assert.rejects(requestServerSnapshot({fetcher:async()=>new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'9000000'}})}),/无效/)
  await assert.rejects(requestServerSnapshot({timeoutMs:5,fetcher:async()=>new Promise(()=>{})}),/超时/)
})

test('lazy local source never reads server cache or grows the shared local title dictionary', async () => {
  const h = harness({ config: { marketSource: 'local' }, fetcher: async () => response(snapshot()) })
  const { q, config } = h
  const localStore = q.store, localInterner = q.interner
  q.ingestListings([{...row('local', 9), name: 'Local Only'}], initial)
  for (let i = 0; i < 40; i++) { q.status(); q.getOrderBook(); q.queryMarketBoard({materialize:true}) }
  assert.equal(h.reads.some(k => k.includes('quotes-server')), false)
  assert.equal(h.calls.length, 0)
  assert.equal(q.store, localStore)
  config.marketSource = 'server'; await q.refresh()
  assert.notEqual(q.interner, localInterner); assert.equal(localInterner.size, 1)
  assert.equal(q.getOrderBook().count, 1)
  config.marketSource = 'local'; q.collector.syncSource()
  assert.equal(q.store, localStore); assert.equal(q.interner, localInterner); assert.equal(q.getPriceByKey('Local Only@SSR').lo, 9)
  config.marketSource = 'server'; q.collector.syncSource()
  assert.equal(q.getMarketData().snapshotId, 'market-1') // durable latest resurrected, independent history
  q.dispose()
})

test('only deep-frozen module-validated identity is trusted; mutable same id/etag cannot poison cache', async () => {
  const raw = { snapshot: snapshot(), etag: 'W/"old"' }
  const trusted = validateServerCache(raw)
  assert.ok(Object.isFrozen(trusted) && Object.isFrozen(trusted.snapshot) && Object.isFrozen(trusted.snapshot.listings) && Object.isFrozen(trusted.snapshot.listings[0]) && Object.isFrozen(trusted.snapshot.coverage))
  assert.strictEqual(validateServerCache(trusted), trusted)
  raw.snapshot.listings[0].qty = -1
  assert.equal(validateServerCache(raw), null)
  assert.equal(trusted.snapshot.listings[0].qty, 2)
  await assert.rejects(requestServerSnapshot({cached:trusted,fetcher:async()=>response(snapshot(initial,[row('1',999,2)]),'W/"old"')}),/无效/)
  await assert.rejects(requestServerSnapshot({cached:raw,fetcher:async(_url,opts)=>{assert.equal(opts.headers['If-None-Match'],undefined);return new Response(null,{status:304})}}),/304/)
})

test('304 uses exact trusted cached identity, skips snapshot writes and never re-ingests or appends', async () => {
  const replies = [response(snapshot()), new Response(null,{status:304}), response(snapshot(),'"updated-etag"')]
  const h = harness({fetcher:async()=>replies.shift()})
  await h.q.refresh(); const prior=h.cache.get('quotes-server-snapshot:v1');const market=h.q.getMarketData()
  const writes=()=>h.writes.filter(k=>k==='quotes-server-snapshot:v1').length
  assert.equal(writes(),1)
  h.advance(SERVER_POLL_MS); await h.q.refresh()
  assert.equal(writes(),1);assert.strictEqual(h.cache.get('quotes-server-snapshot:v1'),prior);assert.strictEqual(h.q.getMarketData(),market)
  h.advance(SERVER_POLL_MS); await h.q.refresh()
  assert.equal(writes(),2);assert.strictEqual(h.cache.get('quotes-server-snapshot:v1').snapshot,prior.snapshot);assert.equal(h.cache.get('quotes-server-snapshot:v1').etag,'"updated-etag"');assert.equal(h.q.seriesBuffer.snapCount,1)
  h.q.dispose()
})

test('remote history retains at most 24h and 288 actual observations, with exact bound and bounded candle cache', async () => {
  let id=0, h
  h=harness({fetcher:async()=>response(snapshot(h.now(),[row('1',100+(id++))],'m-'+id))})
  for(let i=0;i<REMOTE_HISTORY_SNAPSHOTS+2;i++){await h.q.refresh();h.advance(SERVER_POLL_MS)}
  const b=h.q.seriesBuffer
  assert.equal(b.snapCount,REMOTE_HISTORY_SNAPSHOTS);assert.equal(b.rowCount,REMOTE_HISTORY_SNAPSHOTS);assert.ok(b.snapCap<=REMOTE_HISTORY_SNAPSHOTS);assert.ok(b.rowCap<=REMOTE_HISTORY_ROWS)
  assert.ok(b.snapTs[0]>=b.snapTs[b.snapCount-1]-864e5)
  h.q.dispose()
})

test('remote row and unique-title churn limits preserve all 20,000 current listings and compact expired capacities', async () => {
  let batch=0, h
  h=harness({fetcher:async()=>{const n=batch++;return response(snapshot(h.now(),Array.from({length:20000},(_,i)=>({id:String(i+1),name:'snapshot-'+n+'-title-'+i,rarity:'N',price:100+i,qty:1})),'big-'+n))}})
  for(let i=0;i<6;i++){await h.q.refresh();h.advance(SERVER_POLL_MS);const q=h.q,b=q.seriesBuffer;assert.equal(q.getOrderBook().count,20000);assert.equal(q.getMarketData().listings.length,20000);assert.ok(b.rowCount<=REMOTE_HISTORY_ROWS);assert.ok(b.rowCap<=REMOTE_HISTORY_ROWS);assert.ok(b.snapCap<=REMOTE_HISTORY_SNAPSHOTS);assert.ok(q.interner.size<=REMOTE_HISTORY_KEYS);assert.ok(q.store.titleSeries.reduce((sum,x)=>sum+(x?.capacity||0),0)<=b.rowCount*4);assert.equal(q.getPriceByKey('snapshot-'+i+'-title-19999@N').lo,20099)}
  assert.equal(h.q.seriesBuffer.snapCount,3);assert.equal(h.q.seriesBuffer.rowCount,60000)
  assert.equal(h.q.getPriceByKey('snapshot-5-title-0@N').lo,100)
  assert.equal(h.q.getTitleLineSeries('snapshot-3-title-0@N',{rangeDays:7,now:h.now()}).length,1)
  // Query many titles; the cache is bounded independently of the history rows.
  for(let i=0;i<REMOTE_CANDLE_CACHES+5;i++)h.q.getTitleCandles('snapshot-5-title-'+i+'@N',{rangeDays:7,now:h.now()})
  assert.ok(h.q.store._candleBuilders.size<=REMOTE_CANDLE_CACHES)
  h.q.reset();assert.equal(h.q.seriesBuffer.rowCount,0);assert.equal(h.q.interner.size,0);assert.ok(h.q.seriesBuffer.rowCap<=64)
  h.q.dispose()
})

test('remote planner projects by known local title key rather than foreign numeric IDs', async () => {
  const h=harness({fetcher:async()=>response(snapshot(initial,[{...row('1',33),name:'unrelated'}, {...row('2',77),name:'known'}]))})
  await h.q.refresh()
  const localInterner=createTitleInterner();const known=localInterner.intern('known@SSR');localInterner.intern('local-only@SSR')
  const solver=createPlannerSolver({interner:localInterner});solver.setMarket(h.q.getMarketData(),{knownTitlesOnly:true})
  assert.equal(solver.orderBook.loPriceByTitle[known],77);assert.equal(localInterner.size,2);assert.equal(localInterner.idOf('unrelated@SSR'),-1)
  assert.equal(h.q.getPriceByKey('unrelated@SSR').lo,33);assert.equal(h.q.getMarketData().listings.length,2)
  h.q.dispose()
})

import { serverHistoryQuery, requestServerHistory, historyLineSeries } from '../extra/src/quotes/server-source.js'
import { createQuotesBoard } from '../extra/src/ui/quotes-board.js'
import { JSDOM } from 'jsdom'

const hQ = serverHistoryQuery('Dragon','SSR',7)
const hNow = Math.floor(Date.now()/hQ.intervalMs)*hQ.intervalMs
const hPayload = {schemaVersion:1, title:'Dragon', rarity:'SSR', interval:hQ.interval, intervalMs:hQ.intervalMs, priceBasis:'asking_floor_price', fetchedAt:hNow,
  candles:[{ts:hNow-3*hQ.intervalMs,open:100,high:120,low:90,close:110},{ts:hNow-hQ.intervalMs,open:120,high:140,low:100,close:130}]}
const hResponse = (data=hPayload) => new Response(JSON.stringify(data), {headers:{'Content-Type':'application/json'}})
test('server history validates exact scope and does not synthesize values for missing buckets', async () => {
  const data=await requestServerHistory(hQ,{fetcher:async (url,opts)=>{
    assert.equal(new URL(url).pathname,'/api/v1/market/history')
    assert.equal(new URL(url).searchParams.get('title'),'Dragon')
    assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.redirect,'error')
    return hResponse()
  }})
  const lines=historyLineSeries([{data,series:{id:'a'}}])
  assert.deepEqual([...lines[0].values],[110,NaN,130])
  await assert.rejects(requestServerHistory(hQ,{fetcher:async()=>hResponse({...hPayload,priceBasis:'asking_price'})}))
  await assert.rejects(requestServerHistory(hQ,{fetcher:async()=>hResponse({...hPayload,candles:[...hPayload.candles].reverse()})}))
  assert.equal(await requestServerHistory(hQ,{fetcher:async()=>new Response('',{status:404})}),null)
  await assert.rejects(requestServerHistory(hQ,{fetcher:async()=>new Response('',{status:429,headers:{'Retry-After':'7'}})}),e=>e.retryAfterMs===7000)
})
test('one snapshot draws remote anchor history on first board open, reuses cache for detail and updates', async () => {
  const dom=new JSDOM('<div id="host"></div>',{pretendToBeVisual:true})
  const w=dom.window; w.HTMLCanvasElement.prototype.getContext=()=>null
  let count=0, source='server'
  const row={name:'Dragon',rarity:'SSR',key:'Dragon@SSR',lo:130,mid:150,hi:200,n:1,sold:0,fills:0}
  const board=createQuotesBoard(w.document.getElementById('host'),{doc:w.document,win:w,provider:{
    getBoardState:()=>({source,snapCount:1,rows:[row],anchors:[{role:'hi',name:'Dragon',rarity:'SSR'}]}),
    getAnchorSeries:()=>({series:[]}),getTitleCandles:()=>({bars:[]}),getTitleLines:()=>({series:[]})
  },historyFetcher:async()=>{count++;return hResponse()}})
  try {
    const canvas=board.root.querySelector('[data-quotes-overview-chart] canvas')
    // Observe the actual asynchronous canvas frame, not elapsed wall-clock time.
    if(canvas.getAttribute('data-point-count')!=='3') await new Promise((resolve,reject)=>{
      const observer=new w.MutationObserver(()=>{if(canvas.getAttribute('data-point-count')==='3'){clearTimeout(timer);observer.disconnect();resolve()}})
      const timer=setTimeout(()=>{observer.disconnect();reject(new Error('remote history never rendered its 3-point chart'))},10000)
      observer.observe(canvas,{attributes:true,attributeFilter:['data-point-count']})
    })
    assert.equal(canvas.getAttribute('data-point-count'),'3')
    assert.equal(canvas.getAttribute('data-last-close'),'130')
    board.selectKey('Dragon@SSR')
    const detail=board.root.querySelector('[data-quotes-detail-chart] canvas')
    assert.equal(detail.getAttribute('data-bar-count'),'2')
    assert.equal(detail.getAttribute('data-has-volume'),'false')
    board.update(null,{sync:true});assert.equal(count,1)
    source='local';board.update(null,{sync:true})
    assert.equal(canvas.getAttribute('data-point-count'),'0')
    assert.equal(count,1)
  }finally{board.dispose();w.close()}
})


import { normalizeWatches, evaluateWatchAlerts, describeListingDistribution } from '../extra/src/quotes/watches.js'
test('watch thresholds inclusive, fresh complete, one latch per source snapshot, resets only on observed exit', () => {
  const watches=[{key:'Dragon@SSR',below:100,above:200,enabled:true}]
  const market=(at,price,complete=true)=>({fetchedAt:at,coverage:{complete},titles:{'Dragon@SSR':{lo:price}}})
  const now=Date.now()
  assert.equal(evaluateWatchAlerts(watches,null,market(now-700000,100),'server',now),null)
  assert.equal(evaluateWatchAlerts(watches,null,market(now,100,false),'server',now),null)
  let r=evaluateWatchAlerts(watches,null,market(now,100),'server',now)
  assert.equal(r.hits[0].price,100)
  assert.equal(evaluateWatchAlerts(watches,r,market(now,100),'server',now),null)
  r=evaluateWatchAlerts(watches,r,market(now+1,80),'server',now+1);assert.equal(r.hits.length,0)
  r=evaluateWatchAlerts(watches,r,market(now+2,null),'server',now+2);assert.equal(r.hits.length,0)
  r=evaluateWatchAlerts(watches,r,market(now+3,80),'server',now+3);assert.equal(r.hits.length,0)
  r=evaluateWatchAlerts(watches,r,market(now+4,150),'server',now+4);assert.equal(r.hits.length,0)
  r=evaluateWatchAlerts(watches,r,market(now+5,200),'server',now+5);assert.equal(r.hits[0].direction,'above')
  assert.equal(normalizeWatches(Array.from({length:120},(_,i)=>({key:i+'@SSR'}))).length,100)
  assert.deepEqual(describeListingDistribution({listings:[{key:'Dragon@SSR',price:100,qty:2},{key:'Dragon@SSR',price:100,qty:3},{key:'Dragon@SSR',price:200,qty:1},{key:'Other@SSR',price:1,qty:99}]},'Dragon@SSR'),{total:6,levelCount:2,levels:[[100,5],[200,1]]})
})
test('explicit market history periods are bounded, missing qty stays unknown', async()=>{
  for(const interval of ['5m','15m','1h','4h','1d']){
    const query=serverHistoryQuery('Dragon','SSR',90,5,interval);assert.equal(query.interval,interval);assert.ok(query.limit<=500)
  }
  const d=await requestServerHistory(hQ,{fetcher:async()=>hResponse({...hPayload,candles:hPayload.candles.map((b,i)=>({...b,totalQty:i+10}))})})
  assert.deepEqual(d.candles.map(b=>b.totalQty),[10,11])
})

test('leader accepted snapshots persist watch crossing state across engine recreation and 304', async()=>{
  let payload=snapshot(initial,[row('1',100)],'watch-1')
  const cache=new Map()
  const h=harness({cache,fetcher:async()=>response(payload)})
  const key=payload.listings[0].name+'@SSR'
  h.q.setWatch(key,{enabled:true,below:100})
  await h.q.refresh()
  assert.equal(cache.get('quotes-watch-alert-state:v1:server').rules[0].low,true)
  const first=cache.get('quotes-watch-alert-state:v1:server')
  h.q.dispose()
  const j=harness({cache,now:initial+SERVER_POLL_MS,fetcher:async()=>new Response(null,{status:304})})
  assert.equal(j.q.getWatches()[0].key,key)
  await j.q.refresh()
  assert.equal(cache.get('quotes-watch-alert-state:v1:server'),first)
  j.q.dispose()
})
test('server history visibility gating and watch edit through real engine board', async()=>{
  let count=0,visible=false
  const payload=snapshot(initial,[{id:'1',name:'Dragon',rarity:'SSR',price:110,qty:3}])
  const h=harness({fetcher:async()=>response(payload)})
  await h.q.refresh()
  const dom=new JSDOM('<div id="host"></div>',{pretendToBeVisual:true})
  const w=dom.window;w.HTMLCanvasElement.prototype.getContext=()=>null
  const b=createQuotesBoard(w.document.getElementById('host'),{doc:w.document,win:w,provider:h.q,isHistoryVisible:()=>visible,
    historyFetcher:async url=>{count++;const u=new URL(url),interval=u.searchParams.get('interval'),step=interval==='1h'?3600000:hQ.intervalMs,at=Math.floor(hNow/step)*step;return hResponse({...hPayload,interval,intervalMs:step,fetchedAt:at,candles:[{ts:at-3*step,open:90,high:120,low:80,close:100,totalQty:2},{ts:at-step,open:100,high:130,low:90,close:115,totalQty:3}]})}})
  try {
    await new Promise(r=>setTimeout(r,25));assert.equal(count,0)
    visible=true;b.update(null,{sync:true});await new Promise(r=>setTimeout(r,80));assert.equal(count,1)
    b.selectKey('Dragon@SSR');b.root.querySelector('[data-watch-toggle]').click();assert.equal(h.q.getWatches().length,1)
    b.root.querySelector('[data-alert-below]').value='100';b.root.querySelector('[data-alert-above]').value='200';b.root.querySelector('[data-alert-enabled]').checked=true;b.root.querySelector('[data-alert-save]').click()
    assert.deepEqual(h.q.getWatches()[0],{key:'Dragon@SSR',below:100,above:200,enabled:true})
    b.root.querySelector('[data-watch-view]').click();assert.equal(b.root.querySelectorAll('[data-watch-key]').length,1)
    const sel=b.root.querySelector('[data-history-period]');sel.value='1h';sel.dispatchEvent(new w.Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,80));assert.equal(count,2)
    b.update(null,{sync:true});assert.equal(count,2)
    b.root.querySelector('[data-watch-remove]').click();assert.equal(h.q.getWatches().length,0)
  }finally{b.dispose();w.close();h.q.dispose()}
})
