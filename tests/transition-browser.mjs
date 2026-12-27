import { viewerUrl } from './browser-env.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const url = new URL(viewerUrl())
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const ready = async () => {
    await page.goto(url.href)
    await page.waitForSelector('#loading', { state: 'hidden' })
  }
  const canvas = page.locator('#viewport')
  const wait = async (selector) => {
    await page.waitForSelector('#viewport[aria-busy=false]' + selector)
    assert.ok(await page.locator('#view-transition').isHidden())
  }
  const state = () =>
    canvas.evaluate((c) =>
      ['door', 'core', 'latchLeft', 'latchRight', 'ground', 'breaker', 'crank'].map((k) => c.dataset[k]),
    )
  const change = async (selectors, label, animation = 'view-progress') => {
    const first = await page.evaluate(async (list) => {
      const c = document.querySelector('#viewport')
      const status = document.querySelector('#view-transition')
      for (const selector of list) document.querySelector(selector).click()
      await new Promise(requestAnimationFrame)
      const box = status.getBoundingClientRect()
      return {
        busy: c.ariaBusy,
        label: status.textContent,
        animation: getComputedStyle(status, '::before').animationName,
        visible: box.width > 0 && box.x > 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      }
    }, selectors)
    assert.equal(first.busy, 'true')
    assert.equal(first.visible, true)
    assert.match(first.label, label)
    assert.equal(first.animation, animation)
  }
  const mode = (id) => `button[data-mode=${id}]`
  const clip = (id) => `button[data-clip=${id}]`
  const display = (id) => `[data-display=${id}]`
  url.searchParams.set('quality', 'standard')
  await ready()
  const initial = await state()
  await change([mode('ghost')], /透视/)
  await wait(display('ghost'))
  await change([mode('hidden')], /隐藏外壳/)
  await wait(display('hidden'))
  await change([mode('solid'), mode('hidden'), mode('ghost'), mode('solid')], /实体/)
  await wait(display('solid'))
  assert.equal(await page.locator('.rail button[data-mode][aria-pressed=true]').count(), 1)
  assert.deepEqual(await state(), initial)
  console.log('Shell modes and rapid reversal passed')

  await page.click('#clip-toggle')
  await change([clip('x'), clip('y'), clip('z'), '#clip-invert'], /剖面/)
  await wait('[data-clip="z:50-"]')
  await page.locator('#clip-pos').evaluate((s) => {
    s.value = '71'
    s.dispatchEvent(new Event('input'))
  })
  await wait('[data-clip="z:71-"]')
  await page.evaluate(() => {
    document.querySelector('button[data-mode=ghost]').click()
    document.querySelector('#reset').click()
  })
  await wait('[data-clip=off][data-display=solid]')
  assert.ok(await page.locator('#clip-invert').isDisabled())
  assert.deepEqual(await state(), initial)
  console.log('Clip plane, slider, reset during transition passed')

  await page.click('#settings-toggle')
  await change(['#ultra', '#standard', '#balanced'], /均衡画质/)
  await wait('[data-quality=balanced][data-ao=true]')
  assert.equal(await page.locator('[aria-label=画质] [aria-pressed=true]').count(), 1)
  assert.equal(await page.getAttribute('#balanced', 'aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => localStorage.getItem('yineng.quality')), 'balanced')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const light = (id) => `button[data-lighting=${id}]`
  const scene = async (lighting, stage) => {
    await wait(`[data-lighting=${lighting}][data-stage=${stage}]`)
    const selected = (attr) => page.locator(`button[${attr}][aria-pressed=true]`).getAttribute(attr)
    assert.equal(await selected('data-lighting'), lighting)
    assert.equal(await selected('data-stage'), stage)
  }
  await scene('industrial', 'factory')
  await change([light('studio')], /光照/, 'none')
  await scene('studio', 'dark')
  for (const id of ['morning', 'industrial', 'dusk', 'night']) {
    await page.click(light(id))
    await scene(id, 'factory')
  }
  await change(['button[data-stage=slate]'], /背景/, 'none')
  await scene('night', 'slate')
  await page.click(light('studio'))
  await scene('studio', 'slate')
  await change([light('morning'), light('night'), light('dusk')], /光照/, 'none')
  await scene('dusk', 'factory')
  await page.click('button[data-stage=dark]')
  await scene('dusk', 'dark')
  await page.click('#settings-close')
  assert.deepEqual(await state(), initial)
  console.log('Exclusive quality selection, reduced motion and lighting passed')

  await page
    .locator('#snapshot-list')
    .getByText('低压已上电', { exact: true })
    .evaluate((b) => b.click())
  await wait(display('ghost'))
  await page.click('#flow-toggle')
  await wait(display('solid'))
  await page.click('#flow-toggle')
  await wait(display('ghost'))
  await page.click(mode('hidden'))
  await wait(display('hidden'))
  await page.click('#flow-toggle')
  await page.waitForSelector('#low-flow', { state: 'hidden' })
  await wait(display('hidden'))
  console.log('Power-triggered transparency and manual override passed')
  await ready()
  await wait('[data-quality=standard]')
  await scene('dusk', 'dark')
  url.searchParams.delete('quality')
  await ready()
  await wait('[data-quality=balanced]')
  assert.deepEqual(errors, [])
  console.log('Saved quality and URL override passed')
} finally {
  await browser.close()
}
