import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const home = read('../test/fixtures/home.html')
const extra = read('../dist/linuxsb-extra.user.js')
const base = read('../dist/linuxsb-base.user.js')
const oxygen = read('../dist/linuxsb-suite.user.js')
let browser
try { browser = await chromium.launch({ headless: true }) }
catch { browser = await chromium.launch({ headless: true, channel: 'msedge' }) }
let count = 0
try {
  for (const width of [1251, 390]) for (const uiMode of ['legacy', 'ios27']) for (const separate of [false, true]) {
    const label = width + 'px/' + uiMode + '/' + (separate ? 'hydrogen-oxygen-extra' : 'all-in-one')
    const context = await browser.newContext({ viewport: {width,height:878}, isMobile: width === 390, hasTouch: width === 390, colorScheme:'dark' })
    try {
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || url.origin !== 'https://linux.sb') return route.abort()
        if (url.pathname === '/') return route.fulfill({contentType:'text/html; charset=utf-8',body:home})
        if (/\.(png|jpe?g|gif|webp|svg|ico)$/i.test(url.pathname)) return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16"/></svg>'})
        return route.fulfill({status:200,body:''})
      })
      const page = await context.newPage()
      await page.goto('https://linux.sb/', { waitUntil:'domcontentloaded' })
      await page.evaluate(uiMode => {
        document.documentElement.setAttribute('data-themes-color-mode','dark')
        localStorage.setItem('lsb_base:skin:__config',JSON.stringify({uiMode,topicSpa:true}))
        localStorage.setItem('lsb_base:skin:topicSpaNewWorldDefaultMigrationV1','true')
        localStorage.setItem('lsb_base:__core:rate','0')
        localStorage.setItem('lsb_base:__core:urlPoll','0')
      },uiMode)
      if (separate) { await page.addScriptTag({content:base}); await page.addScriptTag({content:oxygen}) }
      await page.addScriptTag({content:extra})
      await page.waitForFunction(() => window.LSB?.info().plugins.some(p => p.id==='social-tools' && p.state==='active') && window.LSB?.info().plugins.some(p => p.id==='points-title-workbench-extra' && p.state==='active'))
      await page.locator('li.post-item .post-meta .lsb-social-note:visible').first().waitFor({state:'visible'})
      const report = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('li.post-item')].filter(r => r.getBoundingClientRect().width>0 && r.querySelector('.lsb-social-note'))
        const issues=[]
        for (const row of rows) {
          const buttons=[...row.querySelectorAll('.lsb-social-note')]
          if(buttons.length!==1) issues.push('duplicates')
          if(row.querySelector('.post-avatar .lsb-social-note')) issues.push('avatar contaminated')
          const note=buttons[0], nr=note.getBoundingClientRect(), rr=row.getBoundingClientRect(), avatar=row.querySelector('.post-avatar'), ar=avatar?.getBoundingClientRect()
          if (nr.width<1 || nr.height<1) issues.push('invisible note')
          if(nr.right>rr.right+2 || nr.left<rr.left-2) issues.push('outside row')
          if(ar?.width>0 && Math.min(ar.right,nr.right)>Math.max(ar.left,nr.left) && Math.min(ar.bottom,nr.bottom)>Math.max(ar.top,nr.top)) issues.push('avatar overlap')
        }
        return {rows:rows.length,issues}
      })
      assert.ok(report.rows>0,label+' no visible rows')
      assert.deepEqual(report.issues,[],label+' geometry')
      const target=page.locator('li.post-item .post-meta .lsb-social-note:visible').first()
      let dialogSeen=false
      page.once('dialog',async dialog=>{dialogSeen=true;assert.equal(dialog.type(),'prompt');await dialog.accept('sample private note')})
      await target.click()
      await page.waitForFunction(()=>[...document.querySelectorAll('.lsb-social-note')].some(el=>el.textContent.includes('sample private note')))
      assert.ok(dialogSeen,label+' no edit prompt')
      assert.match(await target.textContent(),/sample private note/)
      const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('lsb_base:social-tools:note:5372:2093')||'null'))
      assert.equal(saved,'sample private note',label+' note storage')
      console.log('PASS',label,JSON.stringify(report))
      count++
    } finally { await context.close() }
  }
} finally { await browser.close() }
console.log('Social notes browser:',count+'/8')
