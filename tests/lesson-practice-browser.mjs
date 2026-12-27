import { exerciseFor } from '#engine/platform/teaching/course.ts'
import { viewerUrl } from './browser-env.mjs'
import assert from 'node:assert/strict'
import { openChrome } from './chrome.mjs'
import { course } from '../src/course.ts'
import { exercises } from '../src/exercises.ts'
import { prepareInteraction } from './mechanism-browser-utils.mjs'

// Offsets from the optical centre at the chapter's own camera angle, in canvas
// heights. Hit test against the real CAD scene with mouse and touch events.
const points = {
  '01.1': [-0.018, 0.018],
  '01.4': [0.054, 0.054],
  '01.6': [0.089, -0.036],
  '02.3': [0.018, 0],
  '03.3': [-0.036, -0.054],
  '03.4': [-0.054, 0.125],
  '04.4': [0.125, -0.125],
  '04B.5': [0.054, 0.054],
  '05.3': [-0.161, 0.161],
  '05.4': [-0.089, 0.125],
  '06.3': [-0.018, -0.018],
  '06.4': [0.161, -0.161],
  '07.4': [0.089, 0.071],
  '07.5': [0.125, 0.071],
  '08.2': [0.018, -0.018],
}
const browser = await openChrome()
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
    deviceScaleFactor: 0.65,
    reducedMotion: 'reduce',
  })
  await prepareInteraction(page)
  page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT ?? 120000))
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(viewerUrl('quality=standard'))
  await page.waitForSelector('#loading', { state: 'hidden' })
  const click = (selector) => page.locator(selector).click()
  const state = (key) => page.waitForSelector('#playback[data-state="' + key + '"]')
  const progress = () => page.locator('#timeline').evaluate((t) => t.value)
  const jump = (index) => page.selectOption('#step-select', { index })
  const select = (i) => page.locator('#lessons button').nth(i).click()
  const answer = (i) => page.locator('#answers button').nth(i).click()
  const canvas = page.locator('#viewport')
  async function pick([x, y], touch) {
    const box = await canvas.boundingBox()
    const scale = Math.min(box.height, box.width / 1.42)
    const target = [box.x + box.width / 2 + x * scale, box.y + box.height / 2 + y * scale]
    if (touch) await page.touchscreen.tap(...target)
    else await page.mouse.click(...target)
  }
  await click('#teach')
  await click('#practice-lesson')
  await select(0)
  await state('waiting')
  const before = await progress()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  assert.equal(await progress(), before)
  await pick([0, -0.32])
  assert.match(await page.innerText('#caption-text'), /再试一次/)
  assert.equal(await progress(), before)
  await click('#play')
  await state('playing')
  assert.match(await page.innerText('#caption-text'), /下部摇把/)
  await page.selectOption('#speed', '0.5')
  await select(1)
  assert.equal(await page.inputValue('#speed'), '0.5')
  await page.selectOption('#speed', '1.5')
  let n = 0
  for (const [i, chapter] of course.entries()) {
    await select(i)
    for (const [j, step] of chapter.steps.entries()) {
      const task = exerciseFor(exercises, step.id)
      if (!task) continue
      if (j > 0) await jump(j)
      await state('waiting')
      assert.equal(await page.innerText('#step'), task.question)
      const frozen = await progress()
      await answer((task.correct + 1) % 3)
      assert.match(await page.innerText('#caption-text'), /再试一次/)
      assert.equal(await progress(), frozen)
      if (task.targets) await pick(points[step.id], n % 2 === 0)
      else await answer(task.correct)
      assert.match(await page.innerText('#caption-text'), /选对了/, step.id)
      console.log(step.id, task.targets?.join('/') ?? task.choices[task.correct])
      n++
    }
  }
  assert.equal(n, Object.keys(exercises).length)
  await state('ended')
  assert.equal(await progress(), 1)
  await select(0)
  await state('waiting')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('#catalog')
  await page.keyboard.press('Escape')
  await state('waiting')
  await pick(points['01.1'], true)
  assert.match(await page.innerText('#caption-text'), /选对了/)
  await page.setViewportSize({ width: 812, height: 375 })
  await jump(3)
  await state('waiting')
  await click('#lesson-switch')
  await state('playing')
  await click('#play')
  await state('paused')
  await click('#catalog')
  await select(4)
  await jump(2)
  await state('ended')
  await click('#continue-lesson')
  assert.match(await page.innerText('#lesson-current'), /04B/)
  await click('#teach')
  await click('#teach')
  assert.equal(await page.getAttribute('#auto-lesson', 'aria-pressed'), 'true')
  await click('#teach')
  assert.deepEqual(errors, [])
  console.log('Practice mode, replay, reset, all questions and CAD picks passed')
} finally {
  await browser.close()
}
