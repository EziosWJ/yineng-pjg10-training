import { shotDir } from './browser-env.mjs'
import { openChrome } from './chrome.mjs'
import assert from 'node:assert/strict'
import { prepareInteraction, releaseGround } from './mechanism-browser-utils.mjs'
const dir = shotDir()
const browser = await openChrome()
const errors = []
async function check(touch) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1366, height: 768 }
  const page = await browser.newPage({
    viewport,
    hasTouch: touch,
    deviceScaleFactor: touch ? 1.5 : 1,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(Number(process.env.BROWSER_TIMEOUT ?? 120000))
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  await prepareInteraction(page)
  if (!process.env.VIEWER_URL) await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    assert.equal(u.origin, 'http://offline.test')
    return r.fulfill({ path: 'dist' + (u.pathname === '/' ? '/index.html' : u.pathname) })
  })
  const shot = async (name) => {
    await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 92, timeout: 120000 })
    console.log(name, await page.innerText('#drive'))
  }
  const click = (sel) => (touch ? page.tap(sel) : page.click(sel))
  const wait = (key, value) =>
    page.waitForFunction(
      ([key, value]) => Number(document.querySelector('canvas').dataset[key]) === value,
      [key, value],
    )
  const data = () => page.locator('#viewport').evaluate((c) => ({ ...c.dataset }))
  const cdp = await page.context().newCDPSession(page)
  const url = new URL(process.env.VIEWER_URL ?? 'http://offline.test/')
  if (process.env.QUALITY) url.searchParams.set('quality', process.env.QUALITY)
  await page.goto(url.href)
  await click('#crank')
  const canvas = await page.locator('#viewport').boundingBox()
  const x = canvas.x + canvas.width / 2,
    y = canvas.y + canvas.height / 2,
    r = canvas.height * (touch ? 0.165 : 0.267)
  const point = (a) => [x + r * Math.sin((a * Math.PI) / 2), y + r * Math.cos((a * Math.PI) / 2)]
  async function send(type, a) {
    const [x, y] = point(a)
    if (touch)
      return cdp.send('Input.dispatchTouchEvent', {
        type: 'touch' + type,
        touchPoints: type === 'End' || type === 'Cancel' ? [] : [{ x, y }],
      })
    if (type === 'Start') {
      await page.mouse.move(x, y)
      return page.mouse.down()
    }
    if (type === 'Move') return page.mouse.move(x, y)
    return page.mouse.up()
  }
  async function drag(from, to) {
    await send('Start', from)
    for (let a = from; a !== to; ) {
      a += Math.sign(to - from)
      await send('Move', a)
    }
    await send('End', to)
  }
  try {
    await drag(0, 1)
    assert.match(await page.innerText('#drive-note'), /接地刀闸已合闸，请先分闸/)
    assert.equal(Number((await data()).core), 0)
    if (!touch) await shot('blocked')
    await releaseGround(page, touch)
    assert.doesNotMatch(await page.innerText('#drive-note'), /接地/)
    await drag(0, 6)
    await wait('core', 0.5)
    await shot(touch ? 'touch-half' : 'half')
    assert.match(await page.innerText('#travel'), /摇进 · 1.50 圈 · 已推进 80 mm/)
    assert.equal(await page.textContent('#core-val'), '-80 mm')
    assert.equal(await page.textContent('#carriage-state'), '行程中')
    assert.ok(Number((await data()).insetCalls) > 0)
    if (touch) {
      await send('Start', 6)
      await send('Move', 5)
      await send('Cancel', 5)
      await wait('crank', 0.41667)
      await drag(5, 4)
      await wait('crank', 0.33333)
      await click('#inset-toggle')
      await wait('insetCalls', 0)
      await click('#inset-toggle')
      await page.setViewportSize({ width: 812, height: 375 })
      await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.insetCalls) > 0)
      await shot('landscape')
      // The grip is at six o'clock. Start away from it and resume from a different angle.
      const box = await page.locator('#viewport').boundingBox()
      const cx = box.x + box.width / 2,
        cy = box.y + box.height / 2
      const swipe = async (x, y, endX, endY) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: endX, y: endY }],
        })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      await swipe(cx + 74, cy, cx, cy - 74)
      await wait('crank', 0.41667)
      await swipe(cx, cy + 74, cx - 74, cy)
      await wait('crank', 0.33333)
      await page.touchscreen.tap(cx, cy + 90)
      assert.match(await page.innerText('#hint'), /下部摇把/)
      assert.ok(await page.isVisible('#hint'))
      await click('[data-view=front]')
      await page.touchscreen.tap(cx, 200)
      assert.match(await page.innerText('#hint'), /产品铭牌/)
      assert.ok(await page.isVisible('#hint'))
      await page.touchscreen.tap(cx, 226)
      await page.waitForSelector('#guide-toast.warning')
      assert.match(await page.innerText('#guide-toast'), /闭锁.*隔离位/)
      assert.ok(await page.isHidden('#door-guide'))
      await page.touchscreen.tap(140, 160)
      assert.ok(await page.isHidden('#hint'))
      await click('#crank')
      await click('#back')
      assert.ok(await page.isHidden('#drive'))
      await page.setViewportSize({ width: 1366, height: 768 })
      await click('[data-view=front]')
      // Front view, one full turn already applied. Pick the grip without a close-up.
      const desktop = await page.locator('#viewport').boundingBox()
      const point = (dx, dy) => [
        desktop.x + desktop.width / 2 + dx * desktop.height,
        desktop.y + (0.5 + dy) * desktop.height,
      ]
      await page.mouse.move(...point(0, 0.201))
      await page.mouse.down()
      await page.mouse.move(...point(0.06, 0.141))
      await page.mouse.up()
      assert.ok(await page.isVisible('#drive'))
      assert.ok(Math.abs(Number((await data()).core) - 5 / 12) < 0.01)
      await click('#mech-toggle')
      await page.click('#carriage > summary')
      await page.locator('#core-slider').evaluate((s) => {
        s.value = '50'
        s.dispatchEvent(new Event('input'))
      })
      await wait('crank', 0.5)
      await click('#core-btn')
      await wait('crank', 1)
      await click('#mech-close')
      await click('#crank')
      await page.mouse.move(...point(0, 0.267))
      await page.mouse.down()
      await page.mouse.move(...point(0.267, 0))
      await page.evaluate(() => document.querySelector('#reset').click())
      await page.mouse.move(...point(0, -0.267))
      await page.mouse.up()
      await wait('crank', 0)
    } else {
      await drag(6, 13)
      await wait('core', 1)
      assert.equal(await page.innerText('#drive-note'), '已到工作位')
      await shot('work')
      await drag(12, 0)
      await wait('core', 0)
      assert.equal(await page.innerText('#drive-note'), '已回隔离位')
      await shot('isolated')
      await click('#clip-toggle')
      await click('[data-clip=x]')
      await page.waitForSelector('canvas[data-clip^="x:"]')
      await click('#inset-toggle')
      await wait('insetCalls', 0)
      await click('#inset-toggle')
      await click('[data-clip=off]')
      await click('#clip-toggle')
      await click('[data-view=front]')
      assert.ok(await page.isHidden('#drive'))
      await click('#crank')
      await click('#teach')
      assert.ok(await page.isHidden('#drive'))
      await click('#teach')
    }
    await click('#reset')
    await wait('ground', 0)
    await wait('insetCalls', 0)
    assert.ok(await page.isHidden('#drive'))
    assert.deepEqual(errors, [])
  } catch (e) {
    console.error(await data(), errors)
    await shot('failure')
    throw e
  } finally {
    await page.close()
  }
}
try {
  if (!process.argv.includes('--desktop')) await check(true)
  if (!process.argv.includes('--touch')) await check(false)
  console.log('passed', browser.version())
} finally {
  await browser.close()
}
