import { viewerUrl, shotDir } from './browser-env.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { prepareInteraction } from './mechanism-browser-utils.mjs'
const shots = shotDir()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 0.65,
    hasTouch: true,
  })
  const interactionOnly = process.env.INTERACTION_ONLY === '1'
  await prepareInteraction(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT ?? 90000))
  await page.goto(viewerUrl('baseline&quality=standard'))
  await page.waitForSelector('#free-stage:enabled', { state: 'attached' })
  await page.waitForSelector('#loading', { state: 'hidden' })
  await page.click('#snapshots summary')
  const jump = (name) => page.locator('#snapshot-list').getByText(name, { exact: true }).click()
  const canvas = page.locator('#viewport')
  const read = (key) => canvas.evaluate((element, name) => Number(element.dataset[name]), key)
  const wait = (key, value) =>
    page.waitForFunction(
      ([key, value]) => Number(document.querySelector('#viewport').dataset[key]) === value,
      [key, value],
    )
  const support = ['rack', 'screw', 'legs']
  const operate = async (key) => {
    const button = page.locator('[data-service="' + key + '"]')
    const before = await button.textContent()
    await button.click()
    await page.waitForFunction(
      ([key, before]) => {
        const target = document.querySelector('[data-service="' + key + '"]')
        return !target.disabled && target.textContent !== before
      },
      [key, before],
    )
  }
  await page.locator('#mech-toggle').click()
  await page.click('#external > summary')
  assert.equal(await page.locator('#topKnob').getAttribute('aria-pressed'), 'true')
  for (const id of ['lowerRod', 'topRod', 'latch-left']) {
    await page.locator('#' + id).click()
    await page.waitForSelector('#' + id + '[aria-pressed=true]')
    await page.waitForSelector('[data-service=rack]:enabled', { state: 'attached' })
  }
  await page.locator('#door').click()
  await wait('door', 1)
  await page.click('#service > summary')
  for (const key of support) await operate(key)
  await page.locator('#mech-close').click()
  await page.locator('[data-view=home]').click()
  await page.waitForTimeout(600)
  await wait('legs', 1)
  const { mouse } = page
  const rect = await canvas.boundingBox()
  const point = (dx, dy) => [rect.x + rect.width / 2 + dx * rect.height, rect.y + (0.5 + dy) * rect.height]
  await mouse.move(...point(-0.062, -0.072))
  await mouse.down()
  await mouse.move(...point(-0.141, -0.046))
  await mouse.up()
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('小车停留'))
  const fraction = await read('outside')
  assert.ok(fraction > 0 && fraction < 1)
  await mouse.move(...point(-0.141, -0.046))
  await mouse.down()
  await mouse.move(...point(-0.335, 0.014))
  await mouse.up()
  await wait('outside', 1)
  assert.match(await page.locator('#status').textContent(), /小车已抽出/)
  if (!interactionOnly) await page.screenshot({ path: shots + '/free-interaction-cart.jpg' })
  await page.locator('#mech-toggle').click()
  await page.locator('#move-cart').click()
  await wait('outside', 0)
  await page.locator('#mech-close').click()
  await page.locator('#refit-left').click()
  await page.locator('#refit-right').click()
  await page.waitForSelector('#cart-refit', { state: 'hidden' })
  await page.locator('#mech-toggle').click()
  for (const key of support.reverse()) await operate(key)
  await wait('rack', 0)
  await page.locator('#mech-close').click()
  await page.locator('#door').click()
  await wait('door', 0)
  await jump('断路器已合闸')
  await wait('breaker', 1)
  await jump('低压未上电')
  await wait('breaker', 0)
  if (!interactionOnly) await page.screenshot({ path: shots + '/free-interaction-knob.jpg' })
  await page.touchscreen.tap(...point(0.114, -0.006))
  await page.waitForSelector('#flow-toggle[data-power="已上电"]')
  assert.deepEqual(errors, [])
  console.log('Cart drag, partial stop, return, manual assembly and snapshots passed')
} finally {
  await browser.close()
}
