import assert from 'node:assert/strict'
import { openChrome } from './chrome.mjs'

const url = new URL(process.env.VIEWER_URL || 'http://127.0.0.1:4183/')
url.searchParams.set('compare', '')
url.searchParams.set('quality', process.env.QUALITY || 'balanced')
const viewport = { width: 1920, height: 1080 }
const duration = 30000

// Use a new context per cold load (and a new profile unless attached over CDP). Measure browser frame intervals with
// the real OrbitControls handler and a captured mouse, excluding browser IPC.
for (let trial = 1; trial <= 3; trial++) {
  const browser = await openChrome()
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.setDefaultTimeout(120000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const ready = async (load) => {
      await page.goto(url.href)
      await page.waitForSelector('#loading', { state: 'hidden' })
      const info = await page.evaluate(() => {
        const canvas = document.getElementById('viewport')
        const gl = canvas.getContext('webgl2')
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        return {
          ms: Math.round(performance.getEntriesByName('viewer-interactive')[0].startTime),
          renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '',
          quality: canvas.dataset.quality,
          bytes: [
            ...performance.getEntriesByType('navigation'),
            ...performance.getEntriesByType('resource'),
          ].reduce((total, entry) => total + entry.transferSize, 0),
        }
      })
      console.log({ load, trial, browser: browser.version(), ...info })
      // Confirm the first drag actually updates the projected axis.
      const axis = page.locator('#axis svg')
      const before = await axis.innerHTML()
      await page.mouse.move(352, 425)
      await page.mouse.down()
      await page.mouse.move(410, 425)
      await page.mouse.up()
      await page.waitForFunction((s) => document.querySelector('#axis svg').innerHTML !== s, before)
      await page.click('#reset')
    }
    await ready('cold')
    if (trial === 3) {
      await ready('warm')
      for (const name of ['closed', 'open', 'ghost']) {
        await page.click('#reset')
        if (name === 'open') {
          await page.click('#snapshots summary')
          await page.locator('#snapshot-list').getByText('前门已打开', { exact: true }).click()
          await page.waitForSelector('#viewport[data-door="1.000"]')
          await page.keyboard.press('3')
        }
        if (name === 'ghost') {
          await page.click('button[data-mode=ghost]')
          await page.waitForSelector('#viewport[aria-busy=false][data-display=ghost]')
        }
        await page.waitForTimeout(800)
        await page.mouse.move(320, 450)
        await page.mouse.down()
        const result = await page.evaluate(async (duration) => {
          const canvas = document.querySelector('#viewport')
          const next = () => new Promise((done) => requestAnimationFrame(() => done(performance.now())))
          const times = []
          let last = await next()
          const start = last
          const axis = document.querySelector('#axis svg')
          const projections = new Set()
          while (last - start < duration) {
            const x = 320 + (last - start) * 0.04
            canvas.dispatchEvent(
              new PointerEvent('pointermove', {
                pointerType: 'mouse',
                pointerId: 1,
                clientX: x,
                clientY: 450,
                isPrimary: true,
                buttons: 1,
                bubbles: true,
              }),
            )
            const t = await next()
            times.push(t - last)
            last = t
            projections.add(axis.innerHTML)
          }
          const sorted = times.sort((a, b) => a - b)
          const percentile = (p) => Math.round(sorted[Math.ceil(sorted.length * p) - 1] * 10) / 10
          const { calls, triangles, ao, display, door } = canvas.dataset
          return {
            ms: Math.round(last - start),
            frames: times.length,
            projections: projections.size,
            fps: Math.round((10000 * times.length) / (last - start)) / 10,
            median: percentile(0.5),
            p95: percentile(0.95),
            max: percentile(1),
            calls,
            triangles,
            ao,
            display,
            door,
          }
        }, duration)
        await page.mouse.up()
        console.log(name, result)
        assert.ok(result.projections > result.frames * 0.85)
        if (name !== 'ghost' && process.env.QUALITY !== 'standard')
          await page.waitForSelector('#viewport[data-ao=true]')
      }
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
