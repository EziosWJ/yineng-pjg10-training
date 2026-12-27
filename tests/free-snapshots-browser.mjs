import { viewerUrl, shotDir } from './browser-env.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const shots = shotDir()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const errors = []
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce',
    hasTouch: true,
  })
  page.setDefaultTimeout(90000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(viewerUrl('quality=balanced'))
  const panel = page.locator('#snapshots')
  const summary = panel.locator('summary')
  const isOpen = () => panel.evaluate((node) => node.open)
  const screenshot = (name) =>
    page.screenshot({ path: shots + '/snapshots-' + name + '.jpg' })
  await page.waitForSelector('#loading', { state: 'hidden' })
  await panel.waitFor()
  assert.equal(await isOpen(), false)
  assert.equal(await page.getAttribute('body', 'data-stage'), 'factory')
  assert.equal(await page.locator('button[data-stage=light]').count(), 0)
  await screenshot('default')
  await summary.click()
  assert.ok(await isOpen())
  assert.ok(await page.isHidden('#free-stage'))
  assert.equal(await panel.locator('button').count(), 10)
  assert.ok(
    await page.locator('#snapshot-list').evaluate((el) =>
      el.clientHeight > 200 && getComputedStyle(el).overflowY === 'auto',
    ),
  )
  const bounds = await panel.boundingBox()
  const axis = await page.locator('#axis').boundingBox()
  assert.ok(bounds.x > 1100 && bounds.y >= axis.y + axis.height)
  assert.ok(bounds.y + bounds.height < 700)
  await screenshot('desktop')
  await page.evaluate(() => {
    window.changes = 0
    document.querySelector('#free-stage').addEventListener('change', () => window.changes++)
  })
  await panel.getByText('前门已解锁').press('Enter')
  assert.match(await page.innerText('#status'), /前门已解锁/)
  await panel.getByText('小车已抽出').click()
  assert.match(await page.innerText('#status'), /小车已抽出/)
  assert.equal(await page.evaluate(() => window.changes), 2)
  await page.click('#teach')
  assert.ok(await panel.isHidden())
  await page.click('#teach')
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForSelector('#snapshots:not([open])')
  await summary.tap()
  await screenshot('touch')
  await panel.getByText('断路器已合闸').tap()
  assert.equal(await isOpen(), false)
  assert.match(await page.textContent('#status'), /断路器已合闸/)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
