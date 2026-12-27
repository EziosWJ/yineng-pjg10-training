import { viewerUrl, shotDir } from './browser-env.mjs'
// Vite dev only. Freeze rAF's lesson clock, inject elapsed seconds into the same player.
// Capture the final cue of each step without waiting on software WebGL in real time.
import { openChrome } from './chrome.mjs'
import assert from 'node:assert/strict'
import { course } from '../src/course.ts'
import { Player } from '../src/player.ts'
import { Motion } from '../src/motion.ts'
const dir = shotDir()
const b = await openChrome()
console.log('Chrome', b.version())
try {
  const p = await b.newPage({ viewport: { width: 1152, height: 680 }, deviceScaleFactor: 0.65 })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(120000)
  await p.goto(viewerUrl('verify=lesson'))
  await p.waitForSelector('#loading', { state: 'hidden' })
  assert.ok(await p.evaluate(() => !!window.__trainingTest), 'Requires a Vite dev server')
  await p.waitForSelector('#teach:enabled')
  await p.click('#teach')
  const sim = new Player(
    new Motion(),
    new Set(
      course.flatMap((c) =>
        c.steps.flatMap((s) => s.cues.flatMap((q) => [...q.highlight, ...(q.isolate ?? [])])),
      ),
    ),
  )
  for (const [i, c] of course.entries()) {
    if (process.env.CHAPTERS && !process.env.CHAPTERS.split(',').includes(c.id)) continue
    await p.evaluate((i) => document.querySelectorAll('#lessons button')[i].click(), i)
    sim.select(c)
    for (const [j, s] of c.steps.entries()) {
      let ticks = 0
      while (sim.playing && sim.index === j) {
        sim.tick(0.01)
        ticks++
      }
      assert.ok(ticks > 0, sim.error)
      const dt = ticks / 100 + (j === 0 ? -0.55 : sim.state === 'ended' ? 0.6 : 0)
      await p.evaluate((t) => window.__trainingTest.lessonFrame(t), dt)
      const label = await p.innerText('#step')
      console.log(label)
      assert.ok(label.includes(s.title))
      if (process.env.STEPS && !process.env.STEPS.split(',').includes(s.id)) continue
      await p.screenshot({ path: dir + '/' + s.id + '.jpg', quality: 86, timeout: 60000 })
    }
    assert.equal(await p.innerText('#play'), '已结束')
  }
  const checks = await p.evaluate(() => {
    const click = (id) => document.getElementById(id).click()
    const select = (i) => document.querySelectorAll('#lessons button')[i - 1].click()
    const { lessonFrame, player, motion, camera, available, controls } = window.__trainingTest
    const results = []
    for (const t of [0.38, 1.66, 3.8]) {
      select(1)
      player.seek(player.chapter.steps.length - 1)
      lessonFrame(t)
      click('play')
      const frozen = player.progress
      const pose = JSON.stringify(motion.snapshot())
      const eye = camera.position.clone()
      camera.position.x += 0.3
      controls.update()
      click('play')
      lessonFrame(0.29)
      const mid = eye.distanceTo(camera.position)
      lessonFrame(0.31)
      results.push(
        mid > 0.001 &&
          mid < 0.3 &&
          camera.position.distanceTo(eye) < 1e-6 &&
          player.progress === frozen &&
          pose === JSON.stringify(motion.snapshot()),
      )
    }
    click('repeat')
    lessonFrame(20)
    results.push(player.state === 'paused' && motion.door === 1)
    click('play')
    lessonFrame(1)
    lessonFrame(0.1)
    results.push(player.state === 'ended' && motion.door === 1)
    available.delete('strap')
    select(9)
    results.push(document.querySelector('#step').textContent.includes('strap') && player.state === 'error')
    available.add('strap')
    select(1)
    player.seek(player.chapter.steps.length - 1)
    motion.setLatch('left', 0)
    motion.advance(1)
    lessonFrame(2)
    results.push(player.state === 'error' && document.querySelector('#step').textContent.includes('手把'))
    select(3)
    results.push(player.playing && motion.ground === 0)
    click('reset')
    results.push(player.state === 'free' && controls.enabled)
    return results
  })
  console.log('camera, single replay and error recovery', checks)
  assert.ok(checks.every(Boolean))
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
