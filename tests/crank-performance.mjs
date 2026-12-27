import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 960, height: 640 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(120000)
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    assert.equal(u.origin, 'http://offline.test')
    return r.fulfill({ path: 'dist' + (u.pathname === '/' ? '/index.html' : u.pathname) })
  })
  await page.goto('http://offline.test/')
  await page.click('#crank')
  await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.insetCalls) > 0)
  console.log(
    browser.version(),
    await page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    }),
  )
  for (const visible of [true, false, true, false]) {
    const result = await page.evaluate(async (visible) => {
      const canvas = document.querySelector('canvas')
      const gl = canvas.getContext('webgl2')
      let clears = 0
      const clear = gl.clear
      gl.clear = function (bits) {
        if (
          !gl.getParameter(gl.FRAMEBUFFER_BINDING) &&
          gl.isEnabled(gl.SCISSOR_TEST) &&
          bits & gl.DEPTH_BUFFER_BIT
        )
          clears++
        return clear.call(gl, bits)
      }
      if (document.querySelector('#inset').hidden === visible) document.querySelector('#inset-toggle').click()
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())))
      const times = []
      let t = await frame()
      for (let i = 0; i < 9; i++) {
        if (i === 2) clears = 0
        document.querySelector('button[data-stage="dark"]').click()
        const next = await frame()
        if (i >= 2) times.push(Math.round(next - t))
        t = next
      }
      gl.clear = clear
      return { visible, times, clears, main: canvas.dataset.calls, inset: canvas.dataset.insetCalls }
    }, visible)
    console.log(JSON.stringify(result))
    assert.equal(result.clears, visible ? 7 : 0)
    assert.equal(Number(result.inset) > 0, visible)
  }
} finally {
  await browser.close()
}
