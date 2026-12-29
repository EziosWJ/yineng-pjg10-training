import assert from 'node:assert/strict'
import { viewerUrl, shotDir } from './browser-env.mjs'
import { openChrome } from './chrome.mjs'
import { prepareInteraction } from './mechanism-browser-utils.mjs'

const browser = await openChrome()
const shots = shotDir()
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await prepareInteraction(page)
  page.setDefaultTimeout(45000)
  await page.goto(viewerUrl('quality=standard'))
  await page.waitForSelector('#loading', { state: 'hidden' })
  const jump = () => page.selectOption('#free-stage', { label: '前门已打开' }, { force: true })
  const warning = page.locator('#safety-warning')
  const clear = () => page.waitForSelector('#safety-warning[aria-hidden=true]', { state: 'attached' })
  const state = (text) => warning.getByText(text).waitFor()
  const capture = async (name) => {
    await page.waitForTimeout(450)
    await page.screenshot({ path: shots + '/' + name + '.png' })
  }
  await jump()
  await clear()
  await page.click('[data-mechanism=carriage]')
  await page.click('#core-btn')
  await state('柜门开启，低压回路已通电')
  await page.waitForSelector('#viewport[data-core="1.000"][data-breaker="0.000"]')
  assert.ok(await page.isVisible('#low-flow'))
  assert.equal(await warning.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
  await page.click('#mech-close')
  await page.waitForTimeout(2400)
  await capture('low')
  await page.click('#flow-options')
  await page.check('#incoming-live')
  await state('柜门开启，高压进线与低压回路均带电')
  await page.click('#flow-toggle')
  await page.waitForSelector('#low-flow', { state: 'hidden' })
  await page.click('#flow-close')
  assert.equal(await page.innerText('#risk-level'), '危险')
  await capture('both')
  await page.click('[data-mechanism=carriage]')
  await page.click('#core-btn')
  await page.waitForSelector('#viewport[data-core="0.000"]')
  await state('柜门开启，高压进线带电')
  await page.click('#mech-close')
  await page.click('#flow-options')
  await page.uncheck('#incoming-live')
  await clear()
  await page.check('#incoming-live')
  await page.click('#flow-close')
  await jump()
  await clear()
  assert.equal(await page.isChecked('#incoming-live'), false)
  await page.click('[data-mechanism=carriage]')
  await page.locator('#core-slider').fill('50')
  await state('柜门开启，小车未退至隔离位')
  await page.locator('#core-slider').fill('100')
  await state('柜门开启，低压回路已通电')
  await page.click('#mech-close')
  await page.click('#crank')
  for (const [width, height] of [
    [1366, 768],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await capture('crank-' + width)
    const a = await warning.boundingBox()
    const b = await page.locator('#drive').boundingBox()
    assert.ok(a.y + a.height <= b.y || a.x + a.width <= b.x, 'side view overlap ' + width)
    assert.ok(
      await page.locator('#drive').evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      'clipped side view ' + width,
    )
    assert.ok(a.x >= 0 && a.x + a.width <= width)
  }
  await page.click('#teach')
  await clear()
  await page.click('#teach')
  await clear()
  assert.deepEqual(errors, [])
  console.log('Open-door training, warnings and viewport checks passed')
} finally {
  await browser.close()
}
