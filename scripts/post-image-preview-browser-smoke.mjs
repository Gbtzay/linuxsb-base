import fs from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {JSDOM} from 'jsdom'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
const nativeJS=fs.readFileSync(process.env.LIGHTBOX_NATIVE_JS,'utf8')
const nativeCSS=fs.readFileSync(process.env.LIGHTBOX_NATIVE_CSS,'utf8')
const bundle=fs.readFileSync(join(root,'dist/linuxsb-extra.user.js'),'utf8')
const dom=new JSDOM(fs.readFileSync(join(root,'test/fixtures/topic1.html'),'utf8'))
const d=dom.window.document; d.querySelectorAll('script,link[rel="stylesheet"]').forEach(x=>x.remove())
const content=d.querySelector('li.post-entry .post-content')
if(!content)throw Error('post fixture missing')
content.innerHTML='<p><a href="/test-image-large.png"><img id="big" src="/test-image-large.png" alt="large"></a></p><p><img id="portrait" src="/test-image-portrait.png" alt="portrait"></p><p><img id="small" src="/test-image-small.png" alt="small"></p><p><img id="authored" src="/test-image-large.png" width="160" height="110" alt="authored"></p><p><img id="emoji" class="emoji image-lightbox-clickable" src="/test-image-small.png" width="160" alt="emoji"></p><p><img id="badge" class="badge image-lightbox-clickable" src="/test-image-large.png" width="700" alt="badge"></p><pre><code><img id="code" class="image-lightbox-clickable" src="/test-image-large.png" width="700" alt="code"></code></pre><form><img id="editor" class="image-lightbox-clickable" src="/test-image-large.png" width="700" alt="editor"></form><p><img id="sticker" class="image-lightbox-clickable" src="/app/upload/sticker_pack/test-image-large.png" width="700" alt="sticker"></p><div class="post-avatar"><img id="avatar" class="image-lightbox-clickable avatar-img" src="/test-image-large.png" width="80" alt="avatar"></div><p><img id="blur" class="image-lightbox-clickable" data-nb-editor-image-blur src="/test-image-large.png" width="700" alt="blur"></p>'
const style=d.createElement('style');style.textContent='*{box-sizing:border-box}body{margin:0;font:14px Arial;--backdrop:#000b;--panel:#fff;--inverse:#333;--inverse-text:white;--inverse-border:#666;--font-size-sm:14px;--font-size-xl:22px}main.wrap{max-width:1200px;margin:auto}.post-content img{max-width:100%;height:auto}'+nativeCSS;d.head.append(style)
const fixture=dom.serialize();dom.window.close()
let browser;for(const channel of [undefined,'msedge','chrome']){try{browser=await chromium.launch({headless:true,...(channel?{channel}:{})});break}catch(e){if(channel==='chrome')throw e}}
try{for(const mode of ['legacy','ios27'])for(const narrow of [false,true]){
 const ctx=await browser.newContext({viewport:narrow?{width:390,height:844}:{width:1440,height:900},isMobile:narrow,hasTouch:narrow})
 const page=await ctx.newPage()
 const images=await page.evaluate(()=>Object.fromEntries([['large',1600,1100],['portrait',900,1800],['small',160,110]].map(([k,w,h])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#f24';x.fillRect(0,0,w/2,h);x.fillStyle='#17e';x.fillRect(w/2,0,w/2,h);return[k,c.toDataURL().split(',')[1]]})))
 await ctx.route('**/*',async r=>{const u=r.request().url();const m=u.match(/test-image-(large|portrait|small)\.png/);if(m)await r.fulfill({status:200,contentType:'image/png',body:Buffer.from(images[m[1]],'base64')});else if(u.startsWith('https://linux.sb/')&&r.request().method()==='GET')await r.fulfill({status:200,contentType:'text/html',body:fixture});else await r.abort()})
 await page.goto('https://linux.sb/topic/1',{waitUntil:'domcontentloaded'})
 await page.evaluate(mode=>{localStorage.setItem('lsb_base:skin:__config',JSON.stringify({uiMode:mode}));localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1','true');localStorage.setItem('lsb_base:__core:rate','0');localStorage.setItem('lsb_base:__core:urlPoll','0')},mode)
 await page.addScriptTag({content:bundle});await page.addScriptTag({content:nativeJS})
 await page.waitForFunction(()=>['big','portrait','small','authored'].every(id=>document.querySelector('#'+id)?.classList.contains('image-lightbox-clickable')))
 const measures=()=>page.evaluate(()=>Object.fromEntries(['big','portrait','small','authored','emoji','badge','code','editor','blur','sticker','avatar'].map(id=>{const e=document.querySelector('#'+id),r=e.getBoundingClientRect(),s=getComputedStyle(e);return[id,{w:r.width,h:r.height,maxW:s.maxWidth,maxH:s.maxHeight,src:e.getAttribute('src'),naturalW:e.naturalWidth,naturalH:e.naturalHeight}]})))
 const before=await measures()
 console.log(JSON.stringify({mode,narrow,before}))
 if(process.env.PREVIEW_EXPECT==='old'){await ctx.close();continue}
 assert.ok(before.big.w<=540.5&&before.big.h<=340.5)
 assert.ok(before.portrait.w<=170.5&&before.portrait.h<=340.5)
 for(const k of ['small','authored'])assert.ok(before[k].w<=160.5&&before[k].h<=110.5)
 for(const k of ['big','portrait','small','authored'])assert.ok(Math.abs(before[k].w/before[k].h-before[k].naturalW/before[k].naturalH)<.03,k+' ratio')
 for(const k of ['emoji','badge','code','editor','blur','sticker','avatar'])assert.equal(before[k].maxH,'none',k+' excluded')
 assert.equal(before.big.src,'/test-image-large.png')
 await page.locator('#big').click();await page.locator('.image-lightbox-overlay').waitFor({state:'visible'})
 await page.waitForFunction(()=>document.querySelector('.image-lightbox-stage img').naturalWidth>0)
 const lb=page.locator('.image-lightbox-stage img'), initial=await lb.boundingBox()
 if(narrow){const cdp=await ctx.newCDPSession(page),x=initial.x+initial.width/2,y=initial.y+initial.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-35,y,id:1},{x:x+35,y,id:2}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-75,y,id:1},{x:x+75,y,id:2}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
 else {await page.mouse.move(initial.x+initial.width/2,initial.y+initial.height/2);await page.mouse.wheel(0,-200)}
 await page.waitForTimeout(100);const zoom=await lb.boundingBox();assert.ok(zoom.width>initial.width*1.15&&zoom.height>initial.height*1.15)
 await page.locator('.image-lightbox-close').click();assert.equal(await page.locator('.image-lightbox-overlay').isVisible(),false)
 assert.ok(Math.abs((await measures()).big.w-before.big.w)<1)
 await page.evaluate(()=>{const source=document.querySelector('#big');const li=document.createElement('li');li.className='post-item post-entry';li.innerHTML='<div class="post-content"><img src="/test-image-large.png" id="dynamic"></div>';source.closest('ul')?.append(li)})
 await page.waitForFunction(()=>document.querySelector('#dynamic')?.classList.contains('image-lightbox-clickable'))
 const dynamic=await page.locator('#dynamic').boundingBox();assert.ok(dynamic.width<=540.5&&dynamic.height<=340.5)
 await page.goto('https://linux.sb/topic/2',{waitUntil:'domcontentloaded'});await page.addScriptTag({content:bundle});await page.addScriptTag({content:nativeJS});await page.waitForFunction(()=>document.querySelector('#portrait')?.classList.contains('image-lightbox-clickable')&&document.documentElement.classList.contains('lsb-skin-preview-images'));assert.ok((await measures()).portrait.h<=340.5)
 // Toggle through the existing settings API; no additional scanner is involved.
 await page.evaluate(()=>LSB.register({id:'preview-smoke',name:'Preview smoke',version:'1.0.0',permissions:['ui']},api=>api.ui.openPluginSettings('skin')))
 const control=page.locator('label.lsb-field').filter({hasText:'小图预览'}).locator('input[type=checkbox]');await control.waitFor({state:'visible'});assert.equal(await control.isChecked(),true);await control.uncheck()
 await page.locator('.lsb-panel:visible .lsb-btn.is-primary').filter({hasText:'保存'}).click()
 await page.waitForFunction(()=>!document.documentElement.classList.contains('lsb-skin-preview-images'))
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lsb_base:skin:__config')).compactPostImages),false)
 await page.locator('.lsb-panel-close:visible').click()
 const off=await measures();assert.ok(off.portrait.h>before.portrait.h+5||off.big.w>before.big.w+5)
 console.log(JSON.stringify({mode,narrow,off:off.big,zoom:{initial,zoom},dynamic,passed:true}))
 await ctx.close()
}}finally{await browser.close()}
