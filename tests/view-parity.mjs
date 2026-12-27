// Compare two local production builds in independent contexts on the same GPU.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { openChrome } from './chrome.mjs'
import { shotDir } from './browser-env.mjs'

const baseline = process.argv[2]
assert.ok(baseline && resolve(baseline) !== resolve('dist'), 'Pass a separate baseline dist directory')
const output = shotDir()
const browser = await openChrome()

async function capture(root, label) {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(120000)
  // The procedural factory surface uses Math.random. Match its grain in both captures.
  await page.addInitScript(() => {
    let seed = 42
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    assert.equal(u.origin, 'http://offline.test')
    return route.fulfill({ path: join(root, u.pathname === '/' ? 'index.html' : u.pathname) })
  })
  const frames = new Map()
  const shot = async (name) => {
    await page.mouse.move(0, 0)
    await page.waitForSelector('#viewport[aria-busy=false]')
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(800)
    // aria-busy covers the transition, but deferred redraws can still reach the compositor.
    // Require three identical full frames independently in each build.
    let frame = await page.screenshot()
    let matches = 0
    const deadline = Date.now() + 10000
    while (matches < 2) {
      assert.ok(Date.now() < deadline, label + '-' + name + ' did not settle')
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      const next = await page.screenshot()
      matches = frame.equals(next) ? matches + 1 : 0
      frame = next
    }
    await writeFile(join(output, label + '-' + name + '.png'), frame)
    frames.set(name, frame)
  }
  await page.goto('http://offline.test/?quality=balanced')
  await page.waitForSelector('#loading', { state: 'hidden' })
  await shot('closed')
  await page.click('#snapshots summary')
  await page.locator('#snapshot-list').getByText('前门已打开', { exact: true }).click()
  await page.waitForSelector('#viewport[data-door="1.000"]')
  await shot('open')
  await page.click('#reset')
  await page.click('[data-mode=hidden]')
  await page.waitForSelector('#viewport[data-display=hidden]')
  await shot('shell')
  await page.click('#reset')
  await page.click('#clip-toggle')
  await page.click('[data-clip=x]')
  await shot('clip')
  await page.click('#reset')
  await page.click('#crank')
  await page.waitForSelector('#drive:not([hidden])')
  await shot('crank')
  assert.deepEqual(errors, [])
  await page.close()
  return frames
}

try {
  const previous = await capture(baseline, 'baseline')
  const current = await capture('dist', 'current')
  const changed = [...previous.keys()].filter((name) => !previous.get(name).equals(current.get(name)))
  console.log('PNG differences requiring review:', changed)
  assert.deepEqual(changed, [], 'Review the paired screenshots in ' + output)
} finally {
  await browser.close()
}
