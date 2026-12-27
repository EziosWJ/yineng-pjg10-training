import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const stage = process.argv[2],
  dir = 'reports/realism/P1/' + stage + '/'
if (!['before', 'after', 'standard', 'balanced', 'trace'].includes(stage)) throw Error(stage)
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', ...(stage === 'trace' ? ['--enable-unsafe-webgpu'] : [])],
})
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 440 } })
  await page.routeWebSocket('**/*', () => {})
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (stage === 'trace' || m.type() === 'error') console.log(m.text())
  })
  await page.route('**/src/devices/pjg-10/main.ts*', async (r) => {
    const response = await r.fetch()
    const body = (await response.text()).replace(
      /performance.mark\(.assembly-ready.\)/,
      `$&
window.lab=async ([id,s,sub=0,guide=false],benchmark,ghost)=>{
tween=undefined
if(id){
player.select(player.course.chapters.find(c=>c.id===id.split('.')[0]))
player.seek(Number(id.split('.')[1])-1,false)
player.sub=sub
}else player.reset('free')
display((ghost||benchmark)==='ghost'?'ghost':'solid'); if(typeof setIntent==="function")setIntent(guide)
assembly.teach(!!id,guide?player.cue.highlight:[])
pose()
const shot=cameraShot(s)
controls.target.copy(shot.center)
camera.position.copy(shot.eye)
controls.update()
renderer.shadowMap.needsUpdate=true
const tick=()=>new Promise(resolve=>{dirty=true;requestAnimationFrame(resolve)})
await tick()
const gl=renderer.getContext()
const data={id,s,sub,guide,eye:camera.position.toArray(),target:controls.target.toArray(),state:motion.snapshot(),exposure:renderer.toneMappingExposure,env:scene.environmentIntensity,ratio:renderer.getPixelRatio(),gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),ready:performance.getEntriesByName('assembly-ready')[0].startTime,...canvas.dataset}
if(!benchmark)return [data,canvas.toDataURL()]
const times=[],start=performance.now()
let prev=start
while(performance.now()-start<30000){
camera.position.copy(shot.eye).sub(shot.center).applyAxisAngle(v(0,1,0),.32*Math.sin((prev-start)*.00021)).add(shot.center)
controls.update()
await tick()
gl.finish()
const now=performance.now()
times.push(now-prev);prev=now
}
return {times,...canvas.dataset}
}`,
    )
    await r.fulfill({ response, body })
  })
  await page.goto('http://127.0.0.1:4182/?quality=' + stage)
  await page.waitForFunction(() => window.lab !== undefined, null, { timeout: 120000 })
  const shots = {
    A: ['07.1', [-235, 807, 650, 0.54, 0.34, 1, 1.42], 1],
    closed: [null, [0, 640, 290, 0.48, 0.24, 1, 3.35]],
  }
  const log = { browser: browser.version() }
  const session = await browser.newBrowserCDPSession()
  async function rss() {
    const totals = { renderer: 0, GPU: 0 }
    for (const { id, type } of (await session.send('SystemInfo.getProcessInfo')).processInfo) {
      if (type in totals)
        try {
          totals[type] +=
            Number(readFileSync('/proc/' + id + '/status', 'utf8').match(/VmRSS:\s+(\d+)/)[1]) * 1024
        } catch {}
    }
    return totals
  }
  for (const [name, shot] of Object.entries({ A: shots.A, closed: shots.closed, ghost: shots.closed })) {
    const [data, png] = await page.evaluate(([s, n]) => window.lab(s, false, n), [shot, name])
    writeFileSync(dir + name + '.png', Buffer.from(png.split(',')[1], 'base64'))
    if (stage === 'trace') {
      const before = await rss()
      const started = await page.evaluate(() => {
        const c = document.querySelector('#bounce')
        window.passes = []
        new MutationObserver(() => {
          const n = Number(c.dataset.samples)
          if ([1, 8, 16, 32].includes(n)) {
            window.passes.push({
              n,
              ms: performance.now() - window.start,
              image: c.getContext('2d').getImageData(0, 0, c.width, c.height),
            })
          }
        }).observe(c, { attributes: true, attributeFilter: ['data-samples'] })
        window.start = performance.now()
        document.querySelector('#trace').click()
        return performance.now()
      })
      await page.waitForFunction(
        () =>
          document.querySelector('#bounce').dataset.samples === '32' ||
          document.querySelector('#trace').textContent.includes('回退'),
        null,
        { timeout: 360000 },
      )
      console.log(
        await page.evaluate(() => [
          document.querySelector('#trace').title,
          { ...document.querySelector('#bounce').dataset },
          isSecureContext,
          !!navigator.gpu,
        ]),
      )
      const result = await page.evaluate((started) => {
        const c = document.querySelector('#bounce')
        const end = window.passes.at(-1).image.data
        const curve = window.passes.map(({ n, ms, image }) => {
          let pixels = 0,
            sum = 0
          for (let i = 0; i < end.length; i += 4) {
            if (!end[i + 3]) continue
            for (let j = i; j < i + 3; j++) sum += Math.abs(image.data[j] - end[j])
            pixels++
          }
          return { n, ms, pixels, mae: sum / (3 * pixels) }
        })
        return { elapsed: performance.now() - started, ...c.dataset, curve }
      }, started)
      assert.equal(result.samples, '32')
      assert.equal(result.curve.length, 4)
      assert.ok(result.curve[0].mae > result.curve[2].mae)
      const png = await page.evaluate(() => document.querySelector('#bounce').toDataURL())
      writeFileSync(dir + 'bounce.png', Buffer.from(png.split(',')[1], 'base64'))
      writeFileSync(dir + 'trace.json', JSON.stringify({ data, before, after: await rss(), result }, null, 2))
      await page.screenshot({ path: dir + 'result.png', timeout: 120000 })
      break
    }
    log[name] = {
      data,
      rss: await rss(),
      orbit: await page.evaluate(([s, n]) => window.lab(s, n), [shot, name]),
    }
    writeFileSync(dir + 'bench.json', JSON.stringify(log, null, 2))
    console.log(stage, name, log[name].orbit.times)
  }
} finally {
  await browser.close()
}
