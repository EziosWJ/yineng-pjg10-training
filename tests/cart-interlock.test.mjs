import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { loadAssembly } from '../src/assembly.ts'

const app = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
const center = (p) => p.bounds.getCenter(new Vector3()).applyMatrix4(p.mesh.matrixWorld)

test('FB-0053 闭锁轴连接件随小车行程同步，推进和退出回到原位', () => {
  app.pose({ core: 0, interlock: 0 })
  const parts = app.pieces.filter((p) => ['lockFork', 'lockRear', 'lockSleeve'].includes(p.item.joint))
  const before = app.pieces.filter((p) => p.item.joint === 'side.interlock').map(center)
  app.pose({ core: 1, interlock: 1 })
  const after = app.pieces.filter((p) => p.item.joint === 'side.interlock').map(center)
  assert.ok(after.some((p, i) => p.distanceTo(before[i]) > 0.001))
  app.pose({ core: 0, interlock: 0 })
  const restored = app.pieces.filter((p) => p.item.joint === 'side.interlock').map(center)
  restored.forEach((p, i) => assert.ok(p.distanceTo(before[i]) < 1e-6))
})
