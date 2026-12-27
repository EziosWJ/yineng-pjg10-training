import { shotDir } from './browser-env.mjs'
import { openChrome } from './chrome.mjs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../' + (process.env.VIEWER_DIST || 'dist') + '/', import.meta.url))
const shots = shotDir()
const browser = await openChrome()
console.log('Chrome', browser.version())
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const failures = []
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => failures.push(String(e)))
  const shot = async (name) => {
    await page.waitForTimeout(250)
    await page.screenshot({ path: join(shots, name + '.jpg'), quality: 92 })
  }
  const origin = 'http://offline.test'
  let fail = true
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    assert.equal(url.origin, origin)
    if (fail && url.pathname === '/generated/assembly.bin') {
      fail = false
      return route.fulfill({ status: 503, body: 'unavailable' })
    }
    return route.fulfill({ path: join(root, url.pathname === '/' ? 'index.html' : url.pathname) })
  })
  const click = (id) => page.locator(id).click()
  const ready = () => page.locator('#loading').waitFor({ state: 'hidden' })
  const idle = () => page.locator('#viewport[aria-busy=false]').waitFor()
  const url = origin + '/' + (process.env.VIEWER_QUERY || '')
  if (!process.argv.includes('--perf')) {
    await page.goto(url)
    await page.waitForSelector('#loading[data-stage=error] button')
    assert.equal(await page.locator('header').evaluate((h) => h.inert), true)
    await shot('retry')
    await click('#loading button')
    await page.waitForSelector('#loading:not([hidden])')
    await shot('splash')
  } else {
    fail = false
    await page.goto(url)
  }
  await ready()
  assert.equal(await page.evaluate(() => '__trainingTest' in window), false)
  const info = await page.evaluate(() => {
    const canvas = document.querySelector('#viewport')
    const gl = canvas.getContext('webgl2')
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
      quality: canvas.dataset.quality,
      marks: Object.fromEntries(
        performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]),
      ),
    }
  })
  console.log(info)
  assert.ok(info.marks['viewer-interactive'] >= 1800)
  assert.equal(await page.locator('header').evaluate((h) => h.inert), false)
  assert.equal(await page.locator('#snapshot-list [aria-current=true]').textContent(), '初始状态')
  await shot('desktop')
  if (process.argv.includes('--perf')) {
    for (const display of ['ghost', 'hidden', 'solid', 'ghost', 'hidden', 'solid']) {
      const result = await page.evaluate(async (display) => {
        const canvas = document.querySelector('#viewport')
        const t = performance.now()
        document.querySelector('[data-mode=' + display + ']').click()
        const shown = !document.querySelector('#view-transition').hidden
        let frames = 0
        while (canvas.getAttribute('aria-busy') === 'true' && performance.now() - t < 60000) {
          await new Promise((resolve) => requestAnimationFrame(resolve))
          frames++
        }
        return { display: canvas.dataset.display, shown, frames, ms: Math.round(performance.now() - t) }
      }, display)
      assert.equal(result.display, display)
      assert.equal(result.shown, true)
      console.log(result)
    }
    for (const quality of ['balanced', 'standard', 'ultra']) {
      await page.evaluate((q) => document.getElementById(q).click(), quality)
      await idle()
      await page.mouse.move(340, 345)
      await page.mouse.down()
      const times = await page.evaluate(async () => {
        const canvas = document.querySelector('#viewport')
        const next = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())))
        const emit = (name, x) =>
          canvas.dispatchEvent(
            new PointerEvent(name, {
              pointerType: 'mouse',
              pointerId: 1,
              clientX: x,
              clientY: 345,
              isPrimary: true,
              buttons: name === 'pointerup' ? 0 : 1,
              bubbles: true,
            }),
          )
        const times = []

        let t = await next()
        for (let i = 1; i <= 36; i++) {
          emit('pointermove', 340 + i * 8)
          const now = await next()
          times.push(Math.round(now - t))
          t = now
        }

        return times
      })
      await page.mouse.up()
      const sorted = times.slice(4).sort((a, b) => a - b)
      console.log(quality, {
        median: sorted[16],
        p95: sorted[30],
        max: sorted.at(-1),
        fps: Math.round((1000 * sorted.length) / sorted.reduce((a, b) => a + b, 0)),
      })
      await shot('orbit-' + quality)
      await click('#reset')
      await page.waitForTimeout(500)
    }
  } else {
    await click('#settings-toggle')
    await shot('settings')
    await click('button[data-stage=dark]')
    await idle()
    await page.keyboard.press('Escape')
    assert.ok(await page.isHidden('#settings'))
    await shot('dark')
    await click('#help')
    await shot('help')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#handbook', { state: 'hidden' })
    await click('#settings-toggle')
    await click('button[data-stage=slate]')
    await idle()
    await click('#settings-close')
    await click('#mech-toggle')
    await shot('mechanism')
    await click('#service > summary')
    await page.locator('#service #support-count').waitFor()
    assert.equal(await page.locator('#connections button').count(), 2)
    assert.equal(await page.locator('#optional-connections button').count(), 5)
    await shot('tools')
    await click('#flow-options')
    assert.ok(await page.isHidden('#mech-panel'))
    assert.ok(await page.isVisible('#flow-panel'))
    await click('#mech-toggle')
    assert.ok(await page.isHidden('#flow-panel'))
    await click('#external > summary')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#mech-panel', { state: 'hidden' })
    await click('#snapshots summary')
    await page.locator('#snapshot-list').getByText('前门已解锁', { exact: true }).click()
    assert.equal(await page.locator('#snapshot-list [aria-current=true]').textContent(), '前门已解锁')
    await click('#door')
    await page.waitForSelector('#viewport[data-door="1.000"]')
    assert.equal(await page.locator('#snapshot-list [aria-current=true]').count(), 0)
    await click('#reset')
    await click('#help')
    await click('#guide-start')
    await page.waitForSelector('#guide-pin')
    await shot('guide')
    await page.keyboard.press('Escape')
    assert.ok(await page.isHidden('#door-guide'))
    await click('#reset')
    await click('#help')
    await click('#guide-lessons')
    await page.waitForSelector('#lessons button')
    await shot('catalog')
    await click('#practice-lesson')
    await click('#lessons button:first-child')
    await page.waitForSelector('#answers button:enabled')
    await shot('practice')
    await click('#help')
    await page.keyboard.press('Escape')
    assert.ok(await page.isVisible('#playback'))
    for (const [width, height] of [
      [1024, 720],
      [852, 640],
      [745, 620],
      [667, 375],
      [390, 844],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height })
      await shot('practice-' + width)
      const overflow = await page.evaluate(() =>
        ['header', '#playback', '#script', '#transport'].filter((selector) => {
          const el = document.querySelector(selector)
          return el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2
        }),
      )
      if (overflow.length) failures.push(['lesson', width, height, overflow])
      console.log('lesson', width, height, overflow)
    }
    await click('#teach')
    const sizes = [
      [1440, 860],
      [1280, 720],
      [1101, 716],
      [1110, 645],
      [1024, 768],
      [960, 600],
      [800, 560],
      [700, 545],
      [601, 565],
      [540, 720],
      [844, 390],
      [667, 375],
      [390, 844],
      [375, 667],
      [360, 640],
      [320, 568],
    ]
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(450)
      await shot('size-' + width)
      const layout = await page.evaluate(() => {
        const selectors = [
          'header>button',
          'header h1',
          'header .signature',
          'header .model',
          '.rail',
          '#quick',
          '#telemetry',
          'nav',
          '.flow-tools',
          '.state',
          '#snapshots',
          '#axis',
          '.instructions',
          '#caption',
        ]
        const items = [...document.querySelectorAll(selectors.join(','))]
          .map((el) => ({ name: el.id || el.className || el.tagName, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width * r.height)
        const errors = []
        for (const [i, { name, r }] of items.entries()) {
          if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5)
            errors.push(name + ' clipped')
          for (const { name: b, r: q } of items.slice(i + 1)) {
            if (
              Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 &&
              Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 1
            )
              errors.push(name + ' overlaps ' + b)
          }
        }
        return errors
      })
      if (layout.length) failures.push([width, height, layout])
      console.log(width, height, layout)
      if (width <= 844) {
        await click('#settings-toggle')
        await shot('settings-' + width)
        await page.keyboard.press('Escape')
      }
    }
  }
  if (!process.argv.includes('--perf')) {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() =>
      document
        .querySelector('#viewport')
        .getContext('webgl2')
        .getExtension('WEBGL_lose_context')
        .loseContext(),
    )
    await page.waitForSelector('#loading[data-stage=error] button')
    assert.match(await page.innerText('#loading strong'), /三维视图已中断/)
    assert.equal(await page.locator('main').evaluate((m) => m.inert), true)
    await click('#loading button')
    await ready()
    assert.equal(await page.locator('main').evaluate((m) => m.inert), false)
    console.log('Context loss and reduced-motion reload passed')
  }
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
