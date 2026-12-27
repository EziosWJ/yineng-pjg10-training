import { shotDir } from './browser-env.mjs'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const name of process.argv.slice(2)) {
    const dir = shotDir() + '/' + name
    mkdirSync(dir, { recursive: true })
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(120000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.route('**/*', (r) => {
      const u = new URL(r.request().url())
      if (u.host !== 'offline.test') throw Error(u.href)
      return r.fulfill({
        path:
          (name === 'final' ? 'dist' : '.visual/' + name) + (u.pathname === '/' ? '/index.html' : u.pathname),
      })
    })
    await page.goto('http://offline.test/?compare&quality=standard')
    await page.waitForSelector('#door')
    await page.waitForSelector('#loading', { state: 'hidden' })
    const press = (k) => page.keyboard.press(k)
    const click = (s) => page.evaluate((s) => document.querySelector(s).click(), s)
    async function shot(label) {
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
      )
      await page.waitForSelector('#viewport[aria-busy=true]', { state: 'hidden' })
      await page.screenshot({ path: dir + '/' + label + '.png' })
      console.log(name, label)
    }
    if (name === 'final') await shot('home')
    async function ao(label) {
      if (name !== 'final') return
      for (const enabled of [true, false]) {
        await click(enabled ? '#balanced' : '#standard')
        await page.waitForFunction((v) => document.querySelector('canvas').dataset.ao === String(v), enabled)
        if (enabled) await shot(label + '-balanced')
      }
    }
    await press('1')
    await shot('whole')
    await ao('whole')
    await press('2')
    await shot('handle')
    await ao('handle')
    await click('#mech-toggle')
    await page.click('#external > summary')
    for (const key of ['lowerRod', 'topKnob', 'topRod', 'latch-left']) {
      if ((await page.getAttribute('#' + key, 'aria-pressed')) !== 'true') await click('#' + key)
      await page.waitForSelector('#' + key + '[aria-pressed=true]')
    }
    await page.waitForFunction(() => +document.querySelector('canvas').dataset.latchRight === 1)
    await click('#mech-close')
    await click('#door')
    await page.waitForFunction(() => +document.querySelector('canvas').dataset.door === 1)
    await page.waitForTimeout(300)
    await press('3')
    await shot('open')
    await ao('open')
    if (name === 'final') {
      await click('#balanced')
      for (const [mode, enabled] of [
        ['ghost', false],
        ['hidden', true],
        ['solid', true],
      ]) {
        await click('button[data-mode=' + mode + ']')
        await page.waitForFunction((v) => document.querySelector('canvas').dataset.ao === String(v), enabled)
        await shot(mode)
      }
      await click('#clip-toggle')
      await click('button[data-clip=x]')
      await page.waitForFunction(() => document.querySelector('canvas').dataset.ao === 'false')
      await shot('clip')
      await click('#standard')
      await click('#reset')
      await shot('reset')
    }
    if (errors.length) throw Error(errors.join('\n'))
    await page.close()
  }
} finally {
  await browser.close()
}
