import assert from 'node:assert/strict'
import { test } from 'node:test'
import { electrical } from '../src/electrical.ts'

test('FB-26 显示窗保留企业标志、分合闸状态和实拍分区', (t) => {
  const image = {}
  globalThis.Path2D = class {}
  globalThis.document = {
    createElement() {
      const labels = new Map()
      const images = []
      const context = {
        fillText(text, x, y) {
          labels.set(text, { x, y })
        },
        drawImage(source) {
          images.push(source)
        },
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} }),
      }
      return {
        labels,
        images,
        getContext: () =>
          new Proxy(context, {
            get: (target, key) => target[key] ?? (() => {}),
          }),
      }
    },
  }
  t.after(() => {
    delete globalThis.document
    delete globalThis.Path2D
  })
  const device = electrical({ image })
  for (const breaker of [0, 1]) {
    device.update(true, breaker)
    const { labels, images } = device.hmi.material.emissiveMap.image
    assert.ok(images.includes(image))
    assert.ok(labels.has(breaker ? '合闸' : '分闸'))
    for (const label of ['绝缘电阻 R =', '零序电流 I₀ =', '电机操作(2)', '复归(7)', '照明(9)', '— Ω']) {
      assert.ok(labels.has(label), label)
    }
    assert.ok(labels.get('零序电流 I₀ =').x < labels.get('相电压 Uc =').x)
    assert.ok(labels.get('相电压 Uc =').y < labels.get('A相输出触头温度').y)
    assert.doesNotMatch([...labels.keys()].join(''), /通讯故障/)
  }
})
