import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Ray, Raycaster, Vector3 } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { freeStages } from '../src/course.ts'
import { Motion } from '../src/motion.ts'
import { serviceKey, railDrag } from '../src/free-interaction.ts'

test('检修位拖动在斜视角保留抓取点，往返精确抵达两端', () => {
  const eye = new Vector3(2, 1, 3)
  const at = (t) => new Vector3(0.03, 0.7, 0.558 + t * 0.675)
  const drag = railDrag(at(0.37), new Vector3(0, 0, 0.675), 0.37)
  const read = (t) => drag(new Ray(eye, at(t).sub(eye).normalize()))
  assert.ok(Math.abs(read(0.7) - 0.7) < 1e-8)
  for (const t of [-0.1, 0, 1, 1.1]) assert.equal(read(t), Math.min(1, Math.max(0, t)))
  assert.equal(drag(new Ray(eye, new Vector3(0, 0, -1))), undefined)
})

test('自由操作拾取原模型和动态附件，隐藏工具无碰撞', async () => {
  const app = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
  const motion = new Motion()
  function set(key) {
    assert.ok(motion.command([key, 1]))
    motion.advance(10)
  }
  for (const key of freeStages.find((stage) => stage.label === '前门已打开').axes) set(key)
  for (const key of ['rack', 'groundTool', 'breakerTool']) set(key)
  app.pose(motion.snapshot())
  const cad = new Set(app.pieces.map((piece) => serviceKey(piece.item)))
  for (const key of ['rack', 'legs', 'boltL', 'boltR', 'earthBolt', 'strap']) assert.ok(cad.has(key), key)
  const fittings = new Set(['screw', 'plugA', 'plugB', 'cables', 'groundTool', 'breakerTool'])
  const toolRays = []
  app.group.traverseVisible((mesh) => {
    if (!mesh.isMesh || !fittings.has(mesh.name)) return
    const geometry = mesh.geometry
    const vertex = (i) =>
      new Vector3()
        .fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i))
        .applyMatrix4(mesh.matrixWorld)
    for (let i = 0; i < geometry.index.count; i += 3) {
      const a = vertex(i),
        b = vertex(i + 1),
        c = vertex(i + 2)
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      if (!normal.lengthSq()) continue
      const origin = a.add(b).add(c).divideScalar(3).addScaledVector(normal, 0.00001)
      const ray = new Raycaster(origin, normal.negate(), 0, 0.00002)
      const hit = app.pick(ray)
      if (hit && serviceKey(hit.item) === mesh.name) {
        fittings.delete(mesh.name)
        if (mesh.name.endsWith('Tool')) toolRays.push(ray)
        break
      }
    }
  })
  assert.deepEqual([...fittings], [])
  motion.reset()
  app.pose(motion.snapshot())
  for (const ray of toolRays) assert.ok(!app.pick(ray)?.item.part.endsWith('Tool'))
})
