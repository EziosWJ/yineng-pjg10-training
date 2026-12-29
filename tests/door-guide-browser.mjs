import { viewerUrl, shotDir } from './browser-env.mjs'
import assert from 'node:assert/strict'
import { openChrome } from './chrome.mjs'
import { prepareInteraction } from './mechanism-browser-utils.mjs'
const shots = shotDir()
const browser = await openChrome()
try {
  const page = await browser.newPage({
    viewport: process.env.GUIDE_COMPACT ? { width: 844, height: 390 } : { width: 1366, height: 768 },
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error))
  page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT ?? 120000))
  await prepareInteraction(page, !process.env.GUIDE_RENDER)
  await page.goto(viewerUrl('quality=standard'))
  await page.waitForSelector('#free-stage:enabled', { state: 'attached' })
  await page.waitForSelector('#loading', { state: 'hidden' })
  const click = (id) => page.locator('#' + id).evaluate((e) => e.click())
  const pin = page.locator('#guide-pin')
  const step = async (name, count) => {
    await page.waitForFunction(
      (text) => document.querySelector('#guide-action').textContent.includes(text),
      name,
      { timeout: 20000 },
    )
    assert.equal(await page.textContent('#guide-count'), count)
    await pin.waitFor({ timeout: 20000 })
    console.log(name, await pin.boundingBox())
    if (process.env.GUIDE_RENDER)
      await page.screenshot({ path: shots + '/guide-' + count.replace(' / ', '-') + '-' + name + '.jpg' })
    await pin.click({ timeout: 15000 })
  }
  await click('door')
  await step('下部', '1 / 4')
  await step('顶部闭锁杆', '2 / 4')
  await step('手把', '3 / 4')
  // A software-rendered frame can outlast the two-second toast. Observe before the click.
  await page.locator('#guide-toast').evaluate((toast) => {
    const observer = new MutationObserver(() => {
      if (toast.textContent !== '✓ 前门已打开' || !toast.checkVisibility()) return
      window.guideCompleted = true
      observer.disconnect()
    })
    observer.observe(toast, { attributes: true, childList: true })
  })
  await step('前门', '4 / 4')
  await page.waitForFunction(() => window.guideCompleted)
  await page.waitForSelector('#viewport[data-door="1.000"]')
  assert.ok(await page.locator('#door-guide').isHidden())
  assert.ok(await pin.isHidden())
  await page.selectOption('#free-stage', { label: '低压已上电' }, { force: true })
  await click('mech-toggle')
  if (!(await page.locator('#carriage').evaluate((el) => el.open))) await click('carriage > summary')
  await click('core-btn')
  await page.waitForSelector('#viewport[data-core="0.000"]')
  await click('mech-close')
  await click('door')
  await step('下部', '1 / 5')
  await step('旋钮', '2 / 5')
  await page.click('#guide-close')
  assert.ok(await pin.isHidden())
  await click('reset')
  await click('door')
  await click('reset')
  assert.ok(await page.locator('#door-guide').isHidden())
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
