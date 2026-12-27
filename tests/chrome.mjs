import { chromium } from 'playwright-core'

// An isolated Windows Chrome can supply hardware WebGL to the WSL test runner.
// Each test still creates its own incognito context via browser.newPage().
export async function openChrome() {
  const port = process.env.TEST_CHROME_PORT
  if (port) {
    if (!/^\d{1,5}$/.test(port)) throw Error('TEST_CHROME_PORT must be a local port')
    const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port)
    console.log('Local CDP', browser.version(), 'port', port)
    return browser
  }
  return chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args:
      process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  })
}
