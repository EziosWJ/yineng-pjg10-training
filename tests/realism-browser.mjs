import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 440 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.origin !== 'http://offline.test') {
      errors.push(u.origin)
      return r.abort()
    }
    return r.fulfill({ path: 'dist' + (u.pathname === '/' ? '/index.html' : u.pathname) })
  })
  const click = (id) => page.locator(id).evaluate((b) => b.click())
  const frame = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => resolve({ ...document.querySelector('#viewport').dataset })),
        ),
    )
  await page.goto('http://offline.test/?quality=ultra')
  await page.waitForSelector('#viewport[data-ao=true]')
  await page.waitForSelector('#loading', { state: 'hidden' })
  const flow = page.locator('#low-flow')
  assert.ok(await flow.isHidden())
  await click('#flow-auto')
  await page
    .locator('#snapshot-list')
    .getByText('低压已上电', { exact: true })
    .evaluate((b) => b.click())
  await flow.waitFor()
  const flowImage = () => flow.evaluate((canvas) => canvas.toDataURL())
  const first = await flowImage()
  await frame()
  assert.ok((await flowImage()) !== first)
  await click('#flow-toggle')
  await flow.waitFor({ state: 'hidden' })
  await click('#flow-toggle')
  await flow.waitFor()
  await click('#reset')
  const initial = await frame()
  const box = await page.locator('#viewport').boundingBox()
  const x = box.width * 0.77,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const dx of [8, 16]) {
    await page.mouse.move(x + dx, y)
    const d = await frame()
    assert.equal(d.triangles, initial.triangles)
    assert.equal(d.ao, 'true')
    console.log('drag', d.triangles, d.ao)
  }
  await page.mouse.up()
  assert.equal((await frame()).triangles, initial.triangles)
  await click('#teach')
  assert.equal(await page.locator('body.teaching').count(), 1)
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('#lessons button'))
      .find((b) => b.querySelector('b').textContent === '07')
      .click()
    document.querySelector('#play').click()
  })
  await frame()
  await flow.waitFor({ state: 'hidden' })
  const frozen = () =>
    page.evaluate(() => [
      document.querySelector('progress').value,
      document.querySelector('#play').textContent,
      ...['door', 'rack', 'legs', 'core', 'outside', 'triangles'].map(
        (k) => document.querySelector('#viewport').dataset[k],
      ),
    ])
  const state = await frozen()
  assert.equal(state[1], '继续')
  await page.waitForSelector('#viewport[data-ao=true]')
  assert.deepEqual(await frozen(), state)
  await click('#teach')
  assert.equal(await page.locator('body.teaching').count(), 0)
  await click('#standard')
  await page.waitForSelector('#viewport[aria-busy=false][data-quality=standard]')
  assert.equal((await frame()).ao, 'false')
  await page.goto('http://offline.test/?baseline&quality=standard')
  await page.waitForSelector('#viewport[data-ao=false]')
  assert.equal(await page.locator('#intent, #trace, #bounce, #occlusion').count(), 0)
  assert.equal(await page.getAttribute('#standard', 'aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log('offline fallback, no external requests or console errors', browser.version())
} finally {
  await browser.close()
}
