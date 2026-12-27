import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const stage = process.argv[2],
  dir = (process.env.SHOTS || 'reports/realism/P1.5') + '/' + stage + '/'
assert.ok(['final', 'orbit', 'photo-final'].includes(stage), '仅重测最终画面，P1 和中间版本已封存')
assert.ok(!existsSync(dir + 'A.png'), '已有采集，请通过 SHOTS 指定新的输出目录')

mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 440 } })
  await page.routeWebSocket('**/*', () => {})
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (stage.startsWith('photo') || m.type() === 'error') console.log(m.text())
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
const data={projection:[camera.near,camera.far,camera.fov],id,s,sub,guide,eye:camera.position.toArray(),target:controls.target.toArray(),state:motion.snapshot(),exposure:renderer.toneMappingExposure,env:scene.environmentIntensity,ratio:renderer.getPixelRatio(),gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),ready:performance.getEntriesByName('assembly-ready')[0].startTime,...canvas.dataset}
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
  await page.goto('http://127.0.0.1:4182/?review=' + stage)
  await page.waitForFunction(() => window.lab !== undefined, null, { timeout: 420000 })
  const shots = {
    A: ['07.1', [-235, 807, 650, 0.54, 0.34, 1, 1.42], 1],
    door: ['07.1', [-555, 820, 800, 1, 0.14, 0.49, 0.85], 1],
    plug: ['07.1', [-121, 961, 566, 0.17, 0.23, 1, 0.68], 1],
    moved: ['07.6', [-121, 961, 566, 0.17, 0.23, 1, 0.68]],
    closed: [null, [0, 640, 290, 0.48, 0.24, 1, 3.35]],
  }
  if (stage === 'final') {
    shots.left = ['07.1', [-235, 807, 650, 0.3, 0.34, 1, 1.42], 1]
    shots.right = ['07.1', [-235, 807, 650, 0.79, 0.34, 1, 1.42], 1]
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
  for (const [name, shot] of Object.entries(stage === 'final' ? shots : { A: shots.A })) {
    const [data, png] = await page.evaluate(([s, n]) => window.lab(s, false, n), [shot, name])
    writeFileSync(dir + name + '.png', Buffer.from(png.split(',')[1], 'base64'))
    if (stage.startsWith('photo')) {
      const before = await rss()
      await page.evaluate(() => document.querySelector('#flow-toggle').click())
      const started = await page.evaluate(() => {
        const c = document.querySelector('#bounce')
        window.passes = []
        new MutationObserver(() => {
          const n = Number(c.dataset.samples)
          if ([1, 4, 8, 16].includes(n)) {
            console.log('pass', n, performance.now() - window.start)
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
          document.querySelector('#bounce').dataset.samples === '16' ||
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
      const endRSS = await rss()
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
      assert.equal(result.samples, '16')
      assert.equal(result.curve.length, 4)
      assert.ok(result.curve[0].mae > result.curve[2].mae)
      const png = await page.evaluate(() => document.querySelector('#bounce').toDataURL())
      writeFileSync(dir + 'bounce.png', Buffer.from(png.split(',')[1], 'base64'))
      writeFileSync(
        dir + 'photo.json',
        JSON.stringify({ data, before, endRSS, after: await rss(), result }, null, 2),
      )
      await page.screenshot({ path: dir + 'result.png', timeout: 420000 })
      await page.addStyleTag({ content: 'main > :not(#viewport,#bounce){visibility:hidden!important}' })
      await page.locator('main').screenshot({ path: dir + 'frame.png', timeout: 420000 })
      break
    }
    log[name] = {
      data,
      rss: await rss(),
      orbit:
        name === 'A' &&
        stage === 'orbit' &&
        (await page.evaluate(([s, n]) => window.lab(s, n), [shot, name])),
    }
    writeFileSync(dir + 'bench.json', JSON.stringify(log, null, 2))
    console.log(stage, name, log[name].orbit?.times)
  }
} finally {
  await browser.close()
}
