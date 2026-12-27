import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3, TubeGeometry } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { Player } from '../src/player.ts'
import { Motion } from '../src/motion.ts'
import { course } from '../src/course.ts'

const load = (enhanced) =>
  loadAssembly(new Response(readFileSync('public/generated/assembly.bin')), undefined, enhanced)
test('P0 保持实例、教学目标和剖切层，增强件跟随原件', async () => {
  const a = await load(true),
    b = await load(false)
  assert.deepEqual(a.targetsAvailable, b.targetsAvailable)
  assert.equal(a.pieces.length, 3013)
  const index = (x) => x.pieces.map((p) => [p.item.key, p.item.joint]).sort()
  assert.deepEqual(index(a), index(b))
  const at = (k) => a.pieces.find((p) => p.item.key === k).mesh
  assert.notEqual(at(145).material, at(148).material)
  assert.equal(at(423).material.color.getHex(), 0x086acc)
  assert.equal(at(423).material.clearcoat, 0.38)
  a.pose({ door: 1 })
  a.teach(true, ['panel'], ['panel'])
  assert.ok(at(423).layers.isEnabled(0))
  a.setClip('x')
  let count = 0
  a.group.traverse((o) => {
    if (['doorHarness', 'cables'].includes(o.name)) {
      count++
      assert.ok(!o.layers.isEnabled(0))
      assert.equal(o.material.clippingPlanes.length, 1)
    }
  })
  assert.equal(count, 20)
  a.teach(false, [])
  a.setClip('off')
  a.display('hidden')
  assert.equal(at(145).visible, true) // 显示屏安装板
  assert.equal(at(300).visible, false) // 前门盖
  a.display('solid')
  assert.equal(at(300).visible, true)
  assert.equal(at(145).visible, true)
})

test('P0 逐章检查套管复用、门端及插头端、插接随车与拔出留柜', async () => {
  const a = await load(true),
    p = new Player(new Motion(), a.targetsAvailable)
  const cables = [],
    plugs = []
  a.group.traverse((o) => {
    if (o.name === 'cables' && o.geometry instanceof TubeGeometry) cables.push(o)
    if (
      ['plugA', 'plugB'].includes(o.name) &&
      o.geometry.type === 'CylinderGeometry' &&
      o.geometry.parameters.height === 0.044
    )
      plugs.push(o.parent)
  })
  assert.equal(cables.length, 2)
  const routes = (name) => a.secondaryRoutes.filter((r) => r.mesh.name === name).map((r) => r.mesh)
  const doors = routes('doorHarness'),
    front = routes('frontHarness')
  assert.equal(a.secondaryRoutes.length, 10)
  assert.deepEqual(routes('cables'), cables)
  const buffers = cables.map((m) => m.geometry.attributes.position)
  for (const c of course) {
    p.select(c)
    let t = 0
    while (p.playing && t++ < 1500) {
      p.tick(0.1)
      a.pose(p.motion.snapshot())
      for (const [i, m] of cables.entries()) {
        const path = m.geometry.parameters.path
        const door = doors[i].geometry.parameters.path
        const anchor = front[i].geometry.parameters.path.getPoint(1)
        assert.ok(anchor.distanceTo(door.getPoint(1)) < 1e-6)
        assert.ok(anchor.distanceTo(path.getPoint(0)) < 1e-6)
        assert.equal(m.geometry.attributes.position, buffers[i])
        const end = i ? new Vector3(-0.234, 0.716, 0.695) : new Vector3(-0.209, 0.61, 0.678)
        assert.ok(door.getPoint(0).distanceTo(a.door.localToWorld(end)) < 1e-6, p.step.id)
        assert.ok(
          path.getPoint(1).distanceTo(plugs[i].localToWorld(new Vector3(0, 0, 0.044))) < 1e-6,
          p.step.id,
        )
        if (p.motion.service.outside > 0)
          assert.ok(plugs[i].position.x < -0.204 && plugs[i].position.z <= 0.531)
      }
    }
    assert.equal(p.state, 'ended', p.error)
  }
})
