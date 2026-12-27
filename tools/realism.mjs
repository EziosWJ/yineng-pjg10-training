import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
const bench = process.argv.includes('--bench')
const stage = process.argv[2],
  dir = 'reports/realism/' + stage + '/'
if (!['V1', 'V2', 'V3', 'V4'].includes(stage)) throw Error('Expected V1–V4')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 440 } })
  await page.routeWebSocket('**/*', () => {})
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  await page.route('**/src/devices/pjg-10/main.ts*', async (r) => {
    const response = await r.fetch()
    const body = (await response.text()).replace(
      /performance.mark\(.assembly-ready.\)/,
      `$&
window.lab=async ([id,s,sub=0,guide=false],benchmark)=>{
tween=undefined
if(id){
player.select(player.course.chapters.find(c=>c.id===id.split('.')[0]))
player.seek(Number(id.split('.')[1])-1,false)
player.sub=sub
}else player.reset('free')
if(typeof setIntent==="function")setIntent(guide)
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
return times
}`,
    )
    await r.fulfill({ response, body })
  })
  await page.goto('http://127.0.0.1:4186/' + (stage === 'V1' ? '?baseline' : ''))
  await page.waitForFunction(() => window.lab !== undefined, null, { timeout: 120000 })
  const a = [-235, 807, 650, 0.54, 0.34, 1, 1.42],
    c = [-121, 961, 566, 0.17, 0.23, 1, 0.68],
    d = [-130, 650, 710, 0.55, 0.32, 1, 2.96]
  const shots = {
    A: ['07.1', a, 1],
    B: ['07.1', [-460, 855, 852, 1, 0.15, 0.47, 1], 1],
    C: ['07.1', c, 1],
    out: ['07.6', c],
    fold: ['06.1', d],
    D: ['06.5', d],
    closed: [null, [0, 640, 290, 0.48, 0.24, 1, 3.35]],
    guide: ['07.1', c, 1, true],
    repeat: ['07.1', a, 1],
  }
  for (const [name, s] of Object.entries({ A: a, C: c }))
    for (const x of [-0.23, 0, 0.94]) shots[name + x] = ['07.1', [...s.slice(0, 3), x, ...s.slice(4)], 1]
  const log = {}
  for (const [name, shot] of Object.entries(bench ? { A: shots.A } : shots)) {
    const [data, png] = await page.evaluate((s) => window.lab(s), shot)
    const pixels = Buffer.from(png.split(',')[1], 'base64')
    const file = dir + name + '.png'
    if (bench) {
      if (!pixels.equals(readFileSync(file))) throw Error('A differs from recorded view')
    } else writeFileSync(file, pixels)
    log[name] = data
    console.log(name, data.triangles)
  }
  if (['V1', 'V4'].includes(stage)) log.times = await page.evaluate((s) => window.lab(s, true), shots.A)
  writeFileSync(dir + (bench ? 'bench.json' : 'shots.json'), JSON.stringify(log, null, 2))
} finally {
  await browser.close()
}
