import { viewerUrl, shotDir } from './browser-env.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const shots = shotDir()
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await b.newPage({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' })
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e)
    console.error(e)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  const url = new URL(process.env.VIEWER_URL || process.env.URL || viewerUrl())
  url.searchParams.set('quality', 'ultra')
  await p.goto(url.href)
  await p.waitForSelector('#viewport[data-ao=true]')
  await p.waitForSelector('#loading', { state: 'hidden' })
  const canvas = p.locator('#viewport')
  const chooseQuality = async (mode) => {
    await p.click('#settings-toggle')
    await p.click('#' + mode)
    await p.waitForSelector(`#viewport[aria-busy=false][data-quality=${mode}]`)
    await p.click('#settings-close')
  }
  console.log(
    await canvas.evaluate((c) => {
      const gl = c.getContext('webgl2')
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      return [debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL), gl.getParameter(gl.SAMPLES)]
    }),
  )
  for (const mode of ['ultra', 'standard']) {
    if (mode === 'standard') await chooseQuality(mode)
    await p.waitForSelector('#viewport[data-ao=' + (mode === 'ultra') + ']')
    await p.mouse.move(820, 340)
    await p.screenshot({ path: shots + '/' + mode + '.png' })
    const info = await canvas.evaluate((c) => [c.width, c.height, c.dataset.triangles])
    console.log(mode, info)
    assert.equal(info[0], mode === 'ultra' ? 2000 : 1000)
  }
  for (const mode of ['standard', 'ultra']) {
    if (mode === 'ultra') await chooseQuality(mode)
    await p.waitForSelector('#viewport[data-ao=' + (mode === 'ultra') + ']')
    await p.mouse.move(820, 340)
    const before = await canvas.getAttribute('data-triangles')
    await p.mouse.down()
    const times = []
    for (const x of [810, 790, 770, 750]) {
      await p.mouse.move(x, 340)
      times.push(
        await p.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now()))),
        ),
      )
    }
    console.log(mode, 'drag fps', ((times.length - 1) * 1000) / (times.at(-1) - times[0]))
    assert.equal(await canvas.getAttribute('data-triangles'), before)
    await p.mouse.up()
    if (mode === 'standard') await p.click('#reset')
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
