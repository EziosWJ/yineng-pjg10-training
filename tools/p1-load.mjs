// Serve only build artifacts, on an ephemeral loopback port for Chrome's HTTP cache.
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { measureResets } from '../tests/visual-memory.mjs'
import assert from 'node:assert/strict'
const dir = 'reports/realism/P1/'
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  webp: 'image/webp',
  bin: 'application/octet-stream',
}
const builds = { before: process.argv[2], after: process.argv[3] || 'dist' }
assert.ok(builds.before, 'Pass the e4ad482 production build directory')
let current
const server = createServer((req, res) => {
  const path = '/' + current + new URL(req.url, 'http://localhost').pathname
  const match = /^\/(before|after)\/((?:assets|generated)\/[\w.-]+|index\.html)$/.exec(path)
  if (match && !match[2].includes('..')) {
    const [, name, file] = match
    try {
      const data = readFileSync(builds[name] + '/' + file)
      res.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)], 'Cache-Control': 'max-age=600' })
      return res.end(data)
    } catch {}
  }
  res.writeHead(404).end()
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const log = { browser: browser.version(), before: [], after: [] }
try {
  for (let i = 0; i < 3; i++)
    for (const name of i === 1 ? ['after', 'before'] : ['before', 'after']) {
      const page = await browser.newPage({
        viewport: { width: 640, height: 440 },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      })
      page.setDefaultTimeout(240000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (r) => {
        if (!r.url().startsWith(base + '/')) errors.push(r.url())
      })
      async function load() {
        current = name
        await page.goto(base + '/index.html?quality=standard')
        await page.waitForSelector('#viewport[data-triangles]')
        return page.evaluate(async () => {
          const canvas = document.querySelector('#viewport')
          const gl = canvas.getContext('webgl2')
          const mark = performance.getEntriesByName('assembly-ready')[0]
          const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
          const original = canvas.dataset.triangles
          document.querySelector('[data-view=front]').click()
          await frame()
          gl.finish()
          const response = performance.now()
          const files = ['navigation', 'resource']
            .flatMap((type) => performance.getEntriesByType(type))
            .map((e) => [e.name.split('/').pop(), e.transferSize, e.decodedBodySize])
          return {
            ready: mark.startTime,
            response,
            original,
            files,
            transfer: files.reduce((a, f) => a + f[1], 0),
          }
        })
      }
      const result = { cold: await load() }
      if (i === 2) {
        result.hot = await load()
        result.resets = await measureResets(browser, page)
      }
      assert.deepEqual(errors, [])
      log[name].push(result)
      console.log(name, i, result.cold.ready, result.cold.response, result.cold.transfer)
      writeFileSync(dir + 'load.json', JSON.stringify(log, null, 2))
      await page.close()
    }
} finally {
  await browser.close()
  server.close()
}
