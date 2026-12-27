import { readFileSync } from 'node:fs'

// One isolated Chrome instance per benchmark. Keep GPU-process RSS separate,
// since it can include shared pages also counted by renderer processes.
export async function measureResets(browser, page) {
  const session = await browser.newBrowserCDPSession()
  const sample = async () => {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo')
    const rss = { renderer: 0, GPU: 0 }
    for (const { type, id } of processInfo) {
      if (!Object.hasOwn(rss, type)) continue
      try {
        const status = readFileSync('/proc/' + id + '/status', 'utf8')
        rss[type] += Number(status.match(/VmRSS:\s+(\d+)/)[1]) * 1024
      } catch (e) {
        if (e.code !== 'ENOENT') throw e
      }
    }
    return rss
  }
  const start = await sample(),
    peak = { ...start }
  let end
  for (let i = 0; i < 20; i++) {
    await page.evaluate(async () => {
      document.querySelector('#reset').click()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
    })
    end = await sample()
    for (const k of Object.keys(end)) peak[k] = Math.max(peak[k], end[k])
  }
  await session.detach()
  return { start, end, peak }
}
