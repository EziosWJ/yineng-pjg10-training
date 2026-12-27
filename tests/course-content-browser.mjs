import { exerciseFor } from '#engine/platform/teaching/course.ts'
import { openChrome } from './chrome.mjs'
import assert from 'node:assert/strict'
import { fullCourse } from '../src/player.ts'
import { doorCourse } from '../src/devices/pjg-10/door-course.ts'

// Development only. The delivered menu always uses the full training course.
const browser = await openChrome()
try {
  for (const content of [doorCourse, fullCourse]) {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      deviceScaleFactor: 0.65,
      reducedMotion: 'reduce',
    })
    const errors = []
    await page.routeWebSocket(/^wss?:/, () => {})
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(120000)
    const url = new URL(process.env.VIEWER_URL ?? 'http://127.0.0.1:4182/')
    url.searchParams.set('quality', 'standard')
    if (content === doorCourse) {
      url.searchParams.set('course', 'door')
      url.searchParams.set('shot', '07.1')
    }
    console.log(content.id, 'loading', url.href)
    await page.goto(url.href)
    await page.waitForSelector('#loading', { state: 'hidden' })
    const state = (value) => page.waitForSelector('#playback[data-state="' + value + '"]')
    console.log(content.id, 'ready')
    await page.click('#teach')
    const chapters = page.locator('#lessons button')
    assert.equal(await chapters.count(), content.chapters.length)
    const first = content.chapters[0]
    const total = content.chapters.flatMap((c) => c.steps).length
    assert.equal(await page.innerText('#lesson-total'), content.chapters.length + ' 章 · ' + total + ' 步')
    await page.click('#practice-lesson')
    await chapters.first().click()
    await state('waiting')
    console.log(content.id, 'waiting for answer')
    const question = exerciseFor(content.exercises, first.steps[0].id)
    assert.equal(await page.innerText('#step'), question.question)
    await page.locator('#answers button').nth(question.correct).click()
    await state('playing')
    await page.click('#play')
    await state('paused')
    await page.click('#play')
    await state('playing')
    await page.selectOption('#speed', '1.5')
    await page.selectOption('#step-select', { index: first.steps.length - 1 })
    await state('ended')
    await page.waitForSelector('#viewport[data-door="1.000"]')
    console.log(content.id, 'chapter ended')
    const next = page.locator('#continue-lesson')
    assert.equal(await next.isVisible(), content.chapters.length > 1)
    if (content.chapters.length > 1) {
      await next.click()
      assert.match(await page.innerText('#lesson-current'), /关门与复位/)
      await chapters.first().click()
    }
    await page.click('#restart')
    await state('waiting')
    assert.equal(await page.locator('#step-select').evaluate((el) => el.selectedIndex), 0)
    await page.click('#teach')
    await page.waitForSelector('#playback', { state: 'hidden' })
    await page.waitForSelector('#viewport[data-door="0.000"]')
    assert.deepEqual(errors, [])
    console.log(content.id, total, 'steps, practice/pause/resume/final/restart/exit OK')
    await page.close()
  }
} finally {
  await browser.close()
}
