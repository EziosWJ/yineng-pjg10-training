import { shotDir } from './browser-env.mjs'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const dir = shotDir()
  const page = await browser.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(120000)
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.origin !== 'http://offline.test') throw Error(u.href)
    return r.fulfill({ path: 'dist' + (u.pathname === '/' ? '/index.html' : u.pathname) })
  })
  await page.goto('http://offline.test/?compare')
  await page.waitForSelector('#door')
  await page.keyboard.press('1')
  await page.mouse.move(185, 212)
  await page.mouse.down()
  for (let i = 0; i < 36; i++) {
    await page.mouse.move(186 + i, 212)
    await page.screenshot({ path: dir + '/' + i + '.png' })
  }
  await page.mouse.up()
  await page.waitForTimeout(600)
  await page.screenshot({ path: dir + '/36.png' })
} finally {
  await browser.close()
}
