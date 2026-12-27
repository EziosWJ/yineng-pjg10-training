import { viewerUrl } from './browser-env.mjs'
import assert from 'node:assert/strict'

export async function prepareInteraction(page, skipRaster = process.env.INTERACTION_ONLY === '1') {
  // A source save in another session must not reset the machine midway through this run.
  const host = new URL(viewerUrl()).host
  await page.routeWebSocket((url) => url.host === host, () => {})
  if (!skipRaster) return
  console.log('Interaction only, CAD rasterization skipped')
  await page.addInitScript(() => {
    WebGL2RenderingContext.prototype.drawElements = () => {}
    WebGL2RenderingContext.prototype.drawArrays = () => {}
  })
}

export async function releaseGround(page, touch = false) {
  const button = page.locator('#drive-ground')
  assert.match(await button.innerText(), /长按/)
  const viewport = page.locator('#viewport')
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    const { x, y, width, height } = await button.boundingBox()
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
    })
    await page.waitForTimeout(700)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else await button.click({ delay: 700 })
  await page.waitForSelector('#viewport[data-ground-tool="1"]')
  assert.equal(await viewport.getAttribute('data-ground'), '0.000')
  assert.equal(await button.innerText(), '接地分闸')
  if (touch) await button.tap()
  else await button.click()
  await page.waitForSelector('#viewport[data-ground="1.000"]')
}
