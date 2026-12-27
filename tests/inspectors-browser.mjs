import { viewerUrl, shotDir } from './browser-env.mjs'
import { chromium } from 'playwright-core'
import { prepareInteraction } from './mechanism-browser-utils.mjs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 820 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  await prepareInteraction(page)
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const click = (selector) => page.locator(selector).click()
  const shots = process.env.SHOTS && shotDir()
  const shot = async (name) => {
    if (shots) await page.screenshot({ path: shots + '/inspect-' + name + '.jpg' })
  }
  await page.goto(viewerUrl('quality=standard'))
  await page.waitForSelector('#loading', { state: 'hidden', timeout: 90000 })
  await click('#flow-options')
  await page.waitForSelector('#flow-pause:disabled')
  await shot('flow')
  await page.mouse.move(720, 410)
  await page.mouse.down()
  await page.mouse.move(750, 420)
  await page.mouse.up()
  assert.ok(await page.isVisible('#flow-panel'))
  await click('#flow-toggle')
  await page.waitForSelector('#flow-low:disabled')
  await click('#flow-toggle')
  await click('#flow-high')
  assert.match(await page.innerText('#flow-feedback'), /低压已上电/)
  await click('[data-mechanism=carriage]')
  assert.ok(await page.isHidden('#flow-panel'))
  assert.ok(await page.isHidden('#telemetry'))
  assert.ok(await page.isVisible('#core-slider'))
  assert.ok((await page.locator('#mech-panel').boundingBox()).x > 950)
  await shot('carriage')
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('#telemetry'))
  assert.ok(await page.locator('[data-mechanism=carriage]').evaluate((b) => b === document.activeElement))
  await click('[data-mechanism=external]')
  await shot('door')
  await click('#mech-close')
  await click('#snapshots summary')
  await page.locator('#snapshot-list').getByText('低压已上电').click()
  await click('#snapshots summary')
  await click('#flow-options')
  await click('#flow-pause')
  await page.getByText('低压路径已暂停').waitFor()
  await click('#flow-replay')
  await page.getByText('低压路径演示中').waitFor()
  await click('#meter-preview summary')
  await page.waitForSelector('#meter-preview canvas')
  await shot('meter')
  await click('#flow-close')
  for (const [width, height] of [
    [1101, 641],
    [1024, 768],
    [844, 390],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(250)
    for (const id of ['flow', 'mech']) {
      await page.tap(id === 'flow' ? '#flow-options' : '#mech-toggle')
      if (id === 'mech' && !(await page.isVisible('#support-count'))) await page.tap('#service summary')
      const panel = page.locator('#' + id + '-panel')
      const r = await panel.boundingBox()
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height, JSON.stringify(r))
      assert.ok(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), id + ' overflow ' + width)
      const overlap = await panel.evaluate((e) => {
        const p = e.getBoundingClientRect()
        return [...document.querySelectorAll('.rail, .flow-tools, nav')].some((control) => {
          const c = control.getBoundingClientRect()
          return (
            Math.min(p.right, c.right) > Math.max(p.left, c.left) &&
            Math.min(p.bottom, c.bottom) > Math.max(p.top, c.top)
          )
        })
      })
      assert.equal(overlap, false, id + ' covers another control at ' + width)
      await shot(id + width)
      if (id === 'mech') await page.locator('#move-cart').scrollIntoViewIfNeeded()
      await page.tap('#' + id + '-close')
      assert.ok(await panel.isHidden())
    }
  }
  assert.deepEqual(errors, [])
  console.log('Current display, mechanism shortcuts, playback, focus, responsive touch panels passed')
} finally {
  await browser.close()
}
