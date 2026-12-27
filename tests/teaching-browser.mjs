import { shotDir } from './browser-env.mjs'
import { openChrome } from './chrome.mjs'
import assert from 'node:assert/strict'
import { prepareInteraction } from './mechanism-browser-utils.mjs'
const browser = await openChrome()
const dir = shotDir()
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: Number(process.env.TEACHING_DPR ?? 0.65),
  })
  await prepareInteraction(page)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 160))
  })
  page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT ?? 120000))
  const url = process.env.VIEWER_URL ?? 'http://offline.test/'
  if (!process.env.VIEWER_URL)
    await page.route('**/*', (r) => {
      const u = new URL(r.request().url())
      if (u.origin !== new URL(url).origin) {
        errors.push(u.href)
        return r.abort()
      }
      const path = (process.env.VIEWER_DIST ?? 'dist') + (u.pathname === '/' ? '/index.html' : u.pathname)
      return r.fulfill({ path })
    })
  const click = (sel) => page.locator(sel).evaluate((b) => b.click())
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.jpg', quality: 85 })
  const chapter = (i) => click('#lessons button:nth-child(' + i + ')')
  await page.goto(url + (process.env.QUALITY ? '?quality=' + process.env.QUALITY : ''))
  await page.waitForSelector('#loading', { state: 'hidden' })
  await page.waitForSelector('#teach:enabled')
  console.log('ready', browser.version(), await page.evaluate(() => devicePixelRatio))
  const flow = page.locator('#low-flow')
  const moving = () =>
    flow.evaluate(async (c) => {
      const first = c.toDataURL()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return c.toDataURL() !== first
    })
  await flow.waitFor({ state: 'hidden' })
  const powerOn = () => page.selectOption('#free-stage', { label: '低压已上电' }, { force: true })
  await powerOn()
  await flow.waitFor()
  assert.ok(await moving())
  await click('#flow-toggle')
  await flow.waitFor({ state: 'hidden' })
  await click('#reset')
  await flow.waitFor({ state: 'hidden' })
  await powerOn()
  await page.waitForSelector('#flow-toggle[data-power="已上电"][aria-pressed=false]', { state: 'attached' })
  await flow.waitFor({ state: 'hidden' })
  await click('#flow-toggle')
  await flow.waitFor()
  await page.click('#teach')
  await flow.waitFor({ state: 'hidden' })
  await chapter(6)
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++) document.querySelector('#next').click()
  })
  await page.waitForFunction(() => document.querySelector('#timeline').value > 0.815)
  assert.deepEqual(await flow.boundingBox(), await page.locator('#viewport').boundingBox())
  assert.ok(await moving())
  await click('#play')
  assert.equal(await moving(), false)
  await click('#next')
  await click('#play')
  await flow.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('#lessons button').count(), 10)
  for (const i of [9, 3, 10, 6, 5, 1]) {
    await page.evaluate((i) => {
      document.querySelectorAll('#lessons button')[i - 1].click()
      document.querySelector('#play').click()
    }, i)
    console.log(await page.innerText('#step'))
    assert.equal(await page.innerText('#play'), '继续')
  }
  assert.ok(await page.isDisabled('#prev'))
  await page.click('#next')
  assert.match(await page.innerText('#step'), /将右侧缺口转向上方/)
  await page.click('#prev')
  await shot('desktop')
  await page.selectOption('#speed', '1.5')
  await page.click('#play')
  await page.waitForFunction(() => document.querySelector('#timeline').value > 0)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal(await page.innerText('#play'), '继续')
  const progress = () => page.locator('#timeline').evaluate((x) => x.value)
  const frozen = await progress()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.mouse.move(805, 325)
  await page.mouse.down()
  await page.mouse.move(903, 376)
  await page.mouse.up()
  await page.mouse.wheel(0, -230)
  assert.equal(await progress(), frozen)
  await page.click('#play')
  await page.waitForFunction((v) => document.querySelector('#timeline').value > v, frozen)
  await page.click('#restart')
  await page.click('#play')
  await page.setViewportSize({ width: 812, height: 375 })
  await page.click('#catalog')
  await page.locator('#lessons button').nth(8).click()
  assert.equal(await page.inputValue('#speed'), '1.5')
  await click('#play')
  await page.click('#next')
  await shot('mobile')
  assert.ok(
    await page.evaluate(() =>
      ['#step', '#caption-text', '#speed', '#play', '#restart'].every((sel) => {
        const b = document.querySelector(sel).getBoundingClientRect()
        return (
          b.x >= 0 &&
          b.right <= innerWidth &&
          b.bottom <= innerHeight &&
          b.y >= document.querySelector('canvas').getBoundingClientRect().bottom
        )
      }),
    ),
  )
  await page.setViewportSize({ width: 1920, height: 1080 })
  await shot('large')
  console.log('desktop, mobile and large captured')
  await click('#reset')
  await click('#reset')
  await page.waitForSelector('#door')
  await page.click('#mech-toggle')
  await page.click('#external > summary')
  assert.equal(await page.getAttribute('#topKnob', 'aria-pressed'), 'true')
  for (const key of ['lowerRod', 'topRod']) {
    console.log('manual', key)
    await click('#' + key)
    await page.waitForSelector('#' + key + '[aria-pressed="true"]')
  }
  await page.click('#latch-left')
  await page.waitForFunction(() => document.querySelector('canvas').dataset.latchLeft === '1.000')
  await page.click('#reset')
  await page.waitForFunction(() => document.querySelector('canvas').dataset.latchLeft === '0.000')
  assert.deepEqual(errors, [])
  console.log('offline layouts, switching, navigation, freeze, resume and manual latch passed')
} finally {
  await browser.close()
}
