import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Vector3 } from 'three'
import { fittings } from '../src/service.ts'

for (const enhanced of [false, true])
  test('FB-0001 两只插头向上拔出，线束从翻架左侧绕过 ' + (enhanced ? '增强' : '原版'), () =>
    checkClearance(enhanced),
  )

function checkClearance(enhanced) {
  const pivot = [0, 0, 0]
  const hinge = new Group()
  hinge.position.set(-0.4061, 0.752154, 0.579998)
  hinge.rotation.y = (-78 * Math.PI) / 180
  const f = fittings(
    new Group(),
    new Group(),
    new Group(),
    { pivot: hinge.position.toArray(), groundOpPivot: pivot, breakerPivot: pivot },
    hinge,
    enhanced,
  )
  // V2 697–708: above the car lid the nearest face is Z=574 mm (708).
  // Rotation about X at Y=411.654, Z=587.998 moves that face forward.
  const bounds = (tag) => {
    const box = new Box3()
    for (const [mesh, name] of f.tags) if (name === tag) box.expandByObject(mesh, true)
    assert.ok(!box.isEmpty(), tag)
    if (tag !== 'cables') assert.ok(box.max.z < 0.574, tag)
    return box
  }
  for (const direction of [1, -1]) {
    for (let j = 0; j <= 60; j++) {
      const t = direction === 1 ? j : 60 - j
      const service = {
        plugA: Math.min(t / 20, 1),
        plugB: Math.min(Math.max(t / 20 - 1, 0), 1),
        cables: Math.max(t / 20 - 2, 0),
        screw: 0,
      }
      f.pose({ door: 1, ground: 0, breaker: 0, service })
      f.fixed.updateMatrixWorld(true)
      f.moving.updateMatrixWorld(true)
      for (const [mesh, tag] of f.tags) {
        if (tag !== 'cables' && tag !== 'doorHarness') continue
        const pos = mesh.geometry.attributes.position
        const pt = new Vector3()
        for (let k = 0; k < pos.count; k++) {
          pt.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld)
          assert.ok(pt.x < -0.204 || pt.z < 0.574, '线束进入翻架区域')
        }
      }
      const top = bounds('socket').max.y
      for (const tag of ['plugA', 'plugB']) {
        const plug = bounds(tag)
        if (service[tag] >= 0.65) assert.ok(plug.min.y > top)
        if (service[tag] === 1) assert.ok(plug.max.x < -0.204)
      }
    }
  }
}

test('FB-0001 自由观察和演示共用插接件，开门、去壳、剖切和推进均保持连接', async () => {
  const { loadAssembly } = await import('../src/assembly.ts')
  const { readFileSync } = await import('node:fs')
  const { Texture } = await import('three')
  const a = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')), new Texture())
  const parts = () => {
    const result = {}
    a.group.traverseVisible((mesh) => {
      if (['plugA', 'plugB', 'socket', 'cables'].includes(mesh.name) && mesh.layers.isEnabled(0))
        (result[mesh.name] ??= new Box3()).expandByObject(mesh, true)
    })
    return result
  }
  function checkHarness() {
    const colors = []
    a.group.traverseVisible((mesh) => {
      if (mesh.name !== 'doorHarness' || !mesh.layers.isEnabled(0)) return
      const color = mesh.material.color.getHex()
      colors.push(color)
      const end = color === 0xff2736 ? new Vector3(-0.209, 0.61, 0.678) : new Vector3(-0.234, 0.716, 0.695)
      const path = mesh.geometry.parameters.path
      assert.ok(mesh.localToWorld(path.getPoint(0)).distanceTo(a.door.localToWorld(end)) < 1e-6)
    })
    assert.deepEqual(colors.sort(), [0xff2736, 0x138aff].sort())
  }
  a.teach(true, [])
  a.pose({ door: 1, service: { plugA: 0, plugB: 0, cables: 0, screw: 0 } })
  const connected = parts()
  assert.equal(Object.keys(connected).length, 4)
  a.pose({ door: 1, service: { plugA: 1, plugB: 1, cables: 1, screw: 0 } })
  assert.ok(parts().plugA.min.y > connected.socket.max.y)
  a.teach(false, [])
  for (const door of [1, 0.5]) {
    a.pose({ door })
    checkHarness()
    const now = parts()
    for (const tag of ['plugA', 'plugB', 'socket']) assert.deepEqual(now[tag], connected[tag])
  }
  a.pose({})
  assert.deepEqual(parts(), {})
  a.setClip('x')
  checkHarness()
  const now = parts()
  for (const tag of ['plugA', 'plugB', 'socket']) assert.deepEqual(now[tag], connected[tag])
  a.setClip('off')
  for (const mode of ['ghost', 'hidden']) {
    a.display(mode)
    for (const core of [0, 0.5, 1, 0]) {
      a.pose({ core })
      const now = parts()
      for (const tag of ['plugA', 'plugB', 'socket'])
        assert.ok(Math.abs(now[tag].min.z - connected[tag].min.z - core * a.rig.coreWorkTravelZ) < 1e-6)
      checkHarness()
    }
  }
})

test('LV01 LV04 顶部固定，柜口分束连续，门和插头独立运动，外抽时插座随车', async () => {
  const { loadAssembly } = await import('../src/assembly.ts')
  const { readFileSync } = await import('node:fs')
  const { Motion } = await import('../src/motion.ts')
  const { course } = await import('../src/course.ts')
  const { Player } = await import('../src/player.ts')
  const a = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
  const p = new Player(new Motion(), a.targetsAvailable)
  const named = (name) => {
    const meshes = []
    a.group.traverse((m) => {
      if (m.name === name) meshes.push(m)
    })
    return meshes
  }
  const sample = (m, t) => m.localToWorld(m.geometry.parameters.path.getPoint(t))
  const roof = named('roofHarness'),
    front = named('frontHarness'),
    door = named('doorHarness'),
    plug = named('cables')
  assert.deepEqual([roof.length, front.length, door.length, plug.length], [4, 2, 2, 2])
  const fixed = [...roof, ...front].map((m) => sample(m, 0.5))
  const verify = () => {
    a.pose(p.motion.snapshot())
    assert.deepEqual(
      [...roof, ...front].map((m) => sample(m, 0.5)),
      fixed,
    )
    for (const i of [0, 1]) {
      const anchor = sample(front[i], 1)
      assert.ok(anchor.distanceTo(sample(door[i], 1)) < 1e-6)
      assert.ok(anchor.distanceTo(sample(plug[i], 0)) < 1e-6)
      const tip = named(i ? 'plugB' : 'plugA')[0].parent.localToWorld(new Vector3(0, 0, 0.044))
      assert.ok(tip.distanceTo(sample(plug[i], 1)) < 1e-6)
    }
  }
  a.display('hidden')
  for (const id of ['01', '07', '08']) {
    p.select(course.find((c) => c.id === id))
    verify()
    const initial = plug.map((m) => sample(m, 1))
    const socket = named('socket')[0]
    const start = socket.getWorldPosition(new Vector3())
    while (p.playing) {
      p.tick(0.25)
      verify()
      if (id === '08') {
        assert.deepEqual(
          plug.map((m) => sample(m, 1)),
          initial,
        )
        assert.ok(
          Math.abs(socket.getWorldPosition(new Vector3()).z - start.z - p.motion.service.outside * 0.675) <
            1e-6,
        )
      }
    }
    assert.equal(p.state, 'ended', p.error)
  }
})
