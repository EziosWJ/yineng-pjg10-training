import { viewerUrl, shotDir } from './browser-env.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { prepareInteraction, releaseGround } from './mechanism-browser-utils.mjs'

const url = viewerUrl()
const out = shotDir()
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL ?? 'chrome',args:['--enable-unsafe-swiftshader']})
const errors = []
const page = await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1, reducedMotion:'reduce'})
page.on('pageerror', e=>errors.push(e.message))
page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT ?? 120000))
const canvas=page.locator('#viewport')
const state=()=>canvas.evaluate(c=>({...c.dataset}))
const click=selector=>page.locator(selector).click()
const wait=async (key,value)=>page.waitForFunction(([key,value])=>Number(document.querySelector('canvas').dataset[key])===value, [key,value])
async function shot(name) {
  await page.mouse.move(1160,120)
  await page.waitForTimeout(300)
  await page.screenshot({path:`${out}/${name}.jpg`,quality:94})
}
async function check() {
  await prepareInteraction(page)
  if(process.argv.includes("--offline")) await page.route("**/*", route=>{
    const u=new URL(route.request().url())
    assert.equal(u.origin,new URL(url).origin)
    return route.fulfill({path:"dist"+(u.pathname==="/"?"/index.html":u.pathname)})
  })
  await page.route('**/generated/assembly.bin',route=>route.fulfill({status:503,body:'unavailable'}),{times:1})
  await page.goto(url)
  await click('#loading button')
  await page.waitForSelector('#door')
  await page.waitForSelector('#loading',{state:'hidden'})
  const rect=await canvas.boundingBox()
  const point=(dx,dy)=>[rect.x+rect.width/2+dx*rect.height,rect.y+(0.5+dy)*rect.height]
  await shot('home')
  await click('[data-view=front]')
  await shot('front')
  await page.mouse.dblclick(...point(0,-0.052))
  await page.waitForSelector('#back')
  await shot('nameplate')
  await click('#back')
  await click('#panel')
  await shot('panel')
  for (let i=0;i<10;i++) {
    await page.mouse.move(...point(0.004,-0.165))
    await page.mouse.down()
    await wait('press',1)
    if (i===0) await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    await page.mouse.move(950,40)
    await page.mouse.up()
    if(i===0) await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await wait('press',0)
    assert.equal(Number((await state()).door),0)
  }
  console.log('10 presses and releases passed')
  await click('#crank')
  const dragTo=async angle=>page.mouse.move(...point(0.267*Math.sin(angle),0.267*Math.cos(angle)))
  await dragTo(0)
  await page.mouse.down()
  await dragTo(Math.PI/2)
  await page.mouse.up()
  assert.match(await page.innerText('#drive-note'),/接地刀闸已合闸，请先分闸/)
  assert.equal(Number((await state()).core),0)
  await releaseGround(page)
  await dragTo(0)
  await page.mouse.down()
  for(let i=1;i<=6;i++)await dragTo(i*Math.PI/12)
  await page.mouse.up()
  await shot('crank')
  const turn=Number((await state()).crank)
  assert.ok(Math.abs(turn-1/12)<0.002, `crank ${turn}`)
  assert.ok(Math.abs(Number((await state()).core)-turn)<0.001)
  await dragTo(Math.PI/2)
  await page.mouse.down()
  for(let i=5;i>=0;i--)await dragTo(i*Math.PI/12)
  await page.mouse.up()
  await wait('crank',0)
  console.log('Crank forward and reverse passed')
  await click('#reset')
  await click('[data-view=front]')
  await page.mouse.move(...point(-0.134,-0.129))
  await page.mouse.down()
  await page.mouse.move(630,340,{steps:3})
  await page.mouse.up()
  await page.waitForTimeout(300)
  assert.equal(Number((await state()).door),0)
  // M2 interlock: locked door refuses to open until both latches are lifted.
  await click('[data-view=front]')
  await page.mouse.click(...point(-0.134,-0.129))
  await page.waitForTimeout(200)
  assert.equal(Number((await state()).door),0)
  await click('#guide-close')
  console.log('Door locked, guide opened')
  await click('[data-view=front]')
  await click('#mech-toggle')
  await page.click('#external > summary')
  for(const key of ['lowerRod','topRod']) {
    await click('#'+key)
    await page.waitForSelector('#'+key+'[aria-pressed="true"]')
  }
  await click('#latch-left')
  await wait('latchLeft',1)
  await wait('latchRight',1)
  await click('#mech-close')
  await page.mouse.click(...point(-0.134,-0.129))
  await wait('door',1)
  console.log('Manual unlock and opening passed')
  await click('#settings-toggle')
  await click('button[data-lighting=industrial]')
  await click('button[data-stage=slate]')
  await click('#settings-close')
  await shot('open')
  await click('#settings-toggle')
  await click('button[data-stage=dark]')
  await click('#settings-close')
  await click('[data-mode=ghost]')
  await shot('ghost')
  await click('[data-view=inside]')
  await shot('inside')
  assert.equal(Number((await state()).door),1)
  await click('#reset')
  await wait('door',0)
  assert.equal((await state()).stage,'dark')
  assert.equal((await state()).lighting,'industrial')
  await page.setViewportSize({width:1920,height:1080})
  await shot('dark')
  assert.deepEqual(errors,[])
  console.log('Retry, plate, crank, door drag, HDR, three display modes and reset passed')
}

async function benchmark(){
  await page.setViewportSize({width:1920,height:1080})
  const results = { browser:browser.version(),runs:[],rotation:[] }
  for(let i=0;i<4;i++) {
    if(i<3) {
      const session=await page.context().newCDPSession(page)
      await session.send('Network.clearBrowserCache')
      await session.detach()
    }
    await page.goto(url)
    await page.waitForSelector('#door')
    const run = await page.evaluate(()=>{
      const gl=document.querySelector('canvas').getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      const resources=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
      return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',readyMs:Math.round(performance.getEntriesByName('assembly-ready')[0].startTime),bytes:resources.reduce((sum,r)=>sum+r.transferSize,0)}
    })
    const original=await page.locator('#axis').innerHTML()
    await page.mouse.move(350,350)
    await page.mouse.down()
    await page.mouse.move(375,350)
    await page.mouse.up()
    await page.waitForFunction(prev=>document.querySelector('#axis').innerHTML!==prev,original)
    run.orbitConfirmedMs=Math.round(await page.evaluate(()=>performance.now()))
    console.log(run)
    results.runs.push(run)
  }
  if(process.argv.includes('--memory')) {
    const {measureResets}=await import('./visual-memory.mjs')
    results.rssBytes=await measureResets(browser,page)
    console.log(results.rssBytes)
  }
  for(const scene of ['closed','open','ghost']) {
    await click('#reset')
    if(scene==='open') {
      await click('#mech-toggle')
      await page.click('#external > summary')
      for(const key of ['lowerRod','topRod']) {
        await click('#'+key)
        await page.waitForSelector('#'+key+'[aria-pressed="true"]')
      }
      await click('#latch-right')
      await wait('latchLeft',1)
      await wait('latchRight',1)
      await click('#mech-close')
      await click('#door')
      await wait('door',1)
      await page.mouse.move(980,550)
      await page.mouse.wheel(0,-400)
    }
    if(scene==='ghost')await click('[data-mode=ghost]')
    await page.waitForTimeout(600)
    await page.mouse.move(240,270)
    await page.mouse.down()
    const data=await page.evaluate(async()=>{
      const canvas=document.querySelector('canvas')
      const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      const start=await raf(),samples=[]
      let t=start
      while(t-start<30000){
        canvas.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,buttons:1,clientX:240+(t-start)*0.03,clientY:270}))
        const next=await raf()
        samples.push(next-t)
        t=next
      }
      samples.sort((a,b)=>a-b)
      return {frames:samples.length,medianMs:samples[Math.floor(samples.length/2)],p95Ms:samples[Math.ceil(samples.length*0.95)-1],calls:Number(canvas.dataset.calls),triangles:Number(canvas.dataset.triangles)}
    })
    await page.mouse.up()
    console.log(scene,data)
    results.rotation.push({scene,...data})
  }
  assert.deepEqual(errors,[])
  writeFileSync(`${out}/performance.json`,JSON.stringify(results,null,2)+'\n')
}
try {
 if(process.argv.includes('--benchmark'))await benchmark()
 else await check()
} catch(error) {
 console.error(await state(),errors)
 await page.screenshot({path:`${out}/failure.jpg`})
 throw error
} finally {await browser.close()}
