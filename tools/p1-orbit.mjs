import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const paths = { before: process.argv[2], after: process.argv[3] || 'dist' }
assert.ok(paths.before)
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const report = { browser: browser.version() }
try {
  for (const [version, dir] of Object.entries(paths)) {
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(300000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => {
      const u = new URL(r.request().url())
      if (u.origin !== 'http://offline.test') {
        errors.push(u.href)
        return r.abort()
      }
      return r.fulfill({ path: dir + (u.pathname === '/' ? '/index.html' : u.pathname) })
    })
    await page.goto('http://offline.test/?quality=standard')
    const canvas = page.locator('#viewport[data-triangles]')
    await canvas.waitFor()
    report[version] = {}
    for (const scene of ['closed', 'ghost', 'open']) {
      await page.evaluate(async (s) => {
        const click = (id) => document.querySelector(id).click()
        if (s === 'ghost') click('[data-mode=ghost]')
        if (s === 'open') {
          click('[data-mode=solid]')
          click('#teach')
          Array.from(document.querySelectorAll('#lessons button'))
            .find((b) => b.querySelector('b').textContent === '07')
            .click()
          click('#play')
          click('#intent')
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      }, scene)
      const box = await canvas.boundingBox()
      const x = box.x + 0.79 * box.width,
        y = box.y + box.height * 0.48
      await page.mouse.move(x, y)
      await page.mouse.down()
      const data = await canvas.evaluate(
        async (c, { x, y }) => {
          const gl = c.getContext('webgl2')
          const frame = () => new Promise((r) => requestAnimationFrame(r))
          await frame()
          gl.finish()
          const start = performance.now()
          let prev = start
          const samples = []
          for (let i = 0; prev - start < 30000 || i < 3; i++) {
            const dx = 42 * Math.sin((i + 1) * 0.85)
            c.dispatchEvent(
              new PointerEvent('pointermove', {
                pointerId: 1,
                pointerType: 'mouse',
                isPrimary: true,
                buttons: 1,
                bubbles: true,
                clientX: x + dx,
                clientY: y,
              }),
            )
            await frame()
            gl.finish()
            const now = performance.now()
            samples.push({ ms: now - prev, dx, calls: c.dataset.calls, triangles: c.dataset.triangles })
            prev = now
          }
          return { width: c.width, height: c.height, door: c.dataset.door, ao: c.dataset.ao, samples }
        },
        { x, y },
      )
      await page.mouse.up()
      assert.equal(data.door, scene === 'open' ? '1.000' : '0.000')
      assert.deepEqual(errors, [])
      report[version][scene] = data
      writeFileSync('reports/realism/P1/orbit1080.json', JSON.stringify(report, null, 2))
      console.log(version, scene, data)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
