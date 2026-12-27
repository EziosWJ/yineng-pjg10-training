import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Matrix4, Vector3, Texture, Raycaster } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { Motion } from '../src/motion.ts'
import { readModel, legacy } from '../tools/devices/pjg-10/model.mjs'
import { matchSources } from '../tools/devices/pjg-10/v2.mjs'
import { contacts } from '../tools/contact.mjs'
const registry = JSON.parse(readFileSync('reports/bindings.json'))
const a = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')), new Texture())
const ids = registry.instanceSourceNodes
const pieces = new Map(a.pieces.map((p) => [ids[p.item.key], p]))
const matrix = (i) => pieces.get(i).mesh.matrixWorld
const origin = (i) => pieces.get(i).bounds.getCenter(new Vector3())
const mm = (x, y, z) => new Vector3(x, y, z).multiplyScalar(0.001)
const point = (i, v) => v.clone().applyMatrix4(matrix(i))
const close = (v, w, t = 1e-6) => assert.ok(v.distanceTo(w) < t, JSON.stringify([v, w]))
const same = (m, n) => assert.ok(m.elements.every((v, k) => Math.abs(v - n.elements[k]) < 1e-8))
const stationary = (...indices) => indices.forEach((i) => same(matrix(i), new Matrix4()))
const seq = (start, end) => Array.from({ length: end - start + 1 }, (_, k) => k + start)
const positions = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0]
const unlocked = { latchLeft: 1, latchRight: 1 }
const open = { ...unlocked, door: 1 }
const group = (pattern) => ids.filter((i) => pattern.test(pieces.get(i).item.joint))
const leaf = group(/^(door|latch)/)
const car = group(/^core$/)
const frame = seq(697, 708)
// Count actual decoded bore/shaft vertices on both sides of each axis.
function verifyRing(nodes, axis, first, z, radius) {
  for (const i of nodes) {
    const p = pieces.get(i),
      g = p.mesh.geometry
    const indices = new Set(g.index.array.subarray(p.start, p.start + p.count))
    const quadrants = new Set()
    for (const k of indices) {
      const v = new Vector3().fromBufferAttribute(g.attributes.position, k).multiplyScalar(1000)
      const u = v[axis === 'x' ? 'y' : 'x'] - first,
        w = v.z - z
      if (Math.abs(Math.hypot(u, w) - radius) < 0.02) quadrants.add(Math.sign(u) + ',' + Math.sign(w))
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) assert.ok(quadrants.has(x + ',' + y), '孔或轴缺失 ' + i)
  }
}
test('V01 摘要、源路径、配对冲突、运行反查与新增孔位', () => {
  assert.throws(() => readModel('model.glb'), /版本/)
  const source = readModel(),
    old = readModel('model.glb', legacy)
  const csv = readFileSync('reports/model-v2-baseline.csv', 'utf8').trim().split('\n')
  assert.throws(() => matchSources(source, old, csv.slice(0, -1).join('\n')), /缺失 V2 绑定 3355/)
  assert.throws(() => matchSources(source, old, [csv[0], csv[1], csv[1]].join('\n')), /重复.*90/)
  assert.throws(
    () => matchSources(source, old, [csv[0], csv[1].replace('bounds+tri', 'review')].join('\n')),
    /待复核.*90/,
  )
  assert.equal(pieces.size, 3013)
  const base = registry.instances.filter((r) => r.path.startsWith('2039/'))
  assert.equal(base.length, 67)
  for (const r of base) {
    assert.equal(r.match, 'base_y+100')
    assert.ok(r.errorMM < 0.001)
    assert.ok(Math.abs(r.rest[10] - source.world[r.source].elements[13] + 0.1) < 1e-8)
  }
  assert.equal(registry.omittedAnimationMarkers.length, 69)
  assert.deepEqual(registry.cameras, [3356])
  assert.deepEqual(
    registry.instances.filter((r) => r.match === 'review').map((p) => p.source),
    [714, 1618, 1619, 1620, 1621],
  )
  const holes = new Map()
  for (const row of registry.instances) {
    const { item, count } = pieces.get(row.source)
    assert.equal(row.instance, item.key)
    assert.equal(row.path, source.lineage(row.source).join('/'))
    assert.deepEqual(
      [item.joint, item.part, item.mat, item.layer],
      [row.joint, row.pick, row.material, row.layer],
    )
    if (!row.mirror) continue
    const c = origin(row.source),
      target = origin(row.mirror)
    assert.equal(count, pieces.get(row.mirror).count)
    close(c, mm(-2.2 - target.x * 1000, target.y * 1000, target.z * 1000), 0.0001)
    const key = [Math.round(c.y * 1000), Math.round(c.z * 1000)].join()
    holes.set(key, [...(holes.get(key) ?? []), row.source])
  }
  assert.equal(holes.size, 6)
  for (const pair of holes.values()) assert.equal(pair.length, 2)
})
test('V02 角钢逐三角面穿插、柜底贴面和槽孔', (t) => {
  a.pose({})
  const p = pieces.get(2062)
  const targets = [2264, 2268, 2269, 2296, 2914, ...seq(3271, 3316)]
  const measure = () => contacts(pieces)([2062], targets).map((p) => p[1])
  assert.deepEqual(measure(), [])
  const mesh = p.mesh.clone()
  mesh.matrixWorld.makeTranslation(0, 0.1, 0)
  const raw = new Map(pieces)
  raw.set(2062, { ...p, mesh })
  const before = contacts(raw)([2062], targets).map((pair) => pair[1])
  t.diagnostic('2062 before ' + before + ' after []')
  for (const i of [2264, 2268, 2269, 2296, 2914, 3305, 3289, 3292, 3294, 3298]) assert.ok(before.includes(i))
  for (const i of [2086, 2092, 2096, 2101])
    assert.ok(Math.abs(pieces.get(i).bounds.max.y - pieces.get(2342).bounds.min.y) < 0.00001)
  for (const i of [2081, 2105]) assert.ok(Math.abs(pieces.get(i).bounds.min.y - a.rig.floorY) < 0.00001)
  for (const i of [2076, 2078, 2082, 2084, 2087, 2089, 2099, 2104]) {
    const c = origin(i)
    const rod = new Raycaster(new Vector3(c.x, 0.32, c.z), new Vector3(0, -1, 0), 0, 0.1)
    const rail = pieces.get(c.x > 0 ? 2060 : 2068)
    rail.mesh.geometry.setDrawRange(rail.start, rail.count)
    const hits = rod.intersectObject(rail.mesh)
    rail.mesh.geometry.setDrawRange(0, Infinity)
    assert.equal(hits.length, 0, '孔位 ' + i)
  }
})
function unlockDoor(m) {
  for (const axis of ['lowerRod', 'topKnob', 'topRod']) {
    assert.ok(m.command([axis, 1]))
    m.advance(1)
  }
}
test('V03 V04 双把随门、摇把留在柜侧插口，开门后按钮拾取、闭锁与盖板', () => {
  verifyRing([92, 2965, 649, 663, 693], 'y', -406.1, 579.998, 10)
  verifyRing([687, 95], 'x', 966.654, 608.998, 5)
  for (const side of ['left', 'right']) {
    const m = new Motion()
    unlockDoor(m)
    assert.ok(m.toggleLatch(side))
    m.advance(0.2)
    assert.ok(m.latchLeft > 0 && m.latchLeft < 1)
    assert.equal(m.latchLeft, m.latchRight)
    assert.equal(m.toggle(), false)
    m.advance(1)
    assert.ok(m.toggle())
    m.advance(2)
    assert.equal(m.toggleLatch(side), false)
    assert.ok(m.toggle())
    m.advance(2)
    assert.ok(m.toggleLatch(side))
    m.advance(0.2)
    assert.ok(m.latchLeft > 0 && m.latchLeft < 1)
    assert.equal(m.latchLeft, m.latchRight)
    m.advance(1)
    assert.equal(m.latchLeft, 0)
    assert.equal(m.latchRight, 0)
  }
  a.display('solid')
  a.pose(unlocked)
  const rel = new Map(leaf.map((i) => [i, matrix(601).clone().invert().multiply(matrix(i))]))
  assert.equal(leaf.length, 373 - 27 - 4)
  for (const t of positions) {
    a.pose({ ...unlocked, door: t })
    for (const i of leaf) same(matrix(i), matrix(601).clone().multiply(rel.get(i)))
    stationary(...group(/^crank$/), 92, 90, 209, 2205, 2206, 2207, 2208, 2965, 3263, 233)
    const axis = mm(-406.1, 721.65, 579.998)
    close(point(693, axis), axis.add(mm(0, 28, 0)))
    same(a.keypad.mesh.matrixWorld, matrix(601))
    assert.equal(
      a.pick(
        new Raycaster(point(601, mm(-56, 795, 850)), new Vector3(0, 0, -1).transformDirection(matrix(601))),
      ),
      a.keypad,
    )
    for (const [id, y] of [
      ['door.upper', 782.154],
      ['door.middle', 742.154],
      ['door.lower', 702.154],
    ]) {
      const ray = new Raycaster(
        point(601, mm(178.9, y, 850)),
        new Vector3(0, 0, -1).transformDirection(matrix(601)),
      )
      assert.equal(a.pick(ray)?.item.part, id)
    }
  }
  a.pose({ ...open, crank: 1 / 12 })
  const grip = origin(243)
  const local = grip
    .clone()
    .sub(new Vector3(...a.rig.crankPivot))
    .applyAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
    .add(new Vector3(...a.rig.crankPivot))
  close(point(243, grip), local)
  a.display('hidden')
  assert.equal(a.keypad.mesh.visible, false)
  a.display('solid')
})
test('V05 12 件正反翻放、孔轴与足底', () => {
  verifyRing([706, 707, 3130, 2466], 'x', 411.654, 587.998, 11)
  verifyRing([704, 705], 'x', 1080.5, 608.834, 5)
  for (const t of positions) {
    a.pose({ ...open, service: { rack: t } })
    for (const i of frame) same(matrix(i), matrix(698))
    stationary(3130, 2466, 2291, 2292)
    for (const i of [706, 707]) {
      const v = mm(origin(i).x * 1000, 411.654, 587.998)
      close(point(i, v), v)
    }
    a.pose({ ...open, service: { rack: 1, legs: t } })
    for (const i of [697, 703, 704, 705, 706, 707, 708]) same(matrix(i), matrix(698))
    for (const i of [699, 700, 701, 702]) {
      same(matrix(i), matrix(700))
      const v = mm(168.9, 1080.5, 608.834)
      close(point(i, v), point(704, v))
      if (t === 1 && [700, 702].includes(i))
        assert.ok(
          Math.abs(pieces.get(i).bounds.clone().applyMatrix4(matrix(i)).min.y - a.rig.floorY) < 0.00001,
        )
    }
  }
})
test('V06 完整门扇、轨架与车底正反向，驱动件在外抽时留柜', () => {
  for (const t of seq(0, 40)) {
    a.pose({
      ...open,
      service: { rack: 1, legs: 1, boltL: 1, boltR: 1, earthBolt: 1, strap: 1, outside: t / 40 },
    })
    const scan = contacts(pieces)
    assert.deepEqual(scan(leaf, [...car, ...frame]), [])
    assert.deepEqual(scan([697, 708], car), [])
    stationary(1497, 1498, 1499, 1502, 1503, 1538, 1629, 1630, 3309, 3310, 3311, 3312, 3313, 2291, 2292, 1688)
    for (const i of [746, 749, 753, 1490, 1491, 1492, 1493, 1585, 1616, 1618, 1621])
      same(matrix(i), new Matrix4().makeTranslation(0, 0, (t * 0.675) / 40))
  }
  for (const outside of positions) {
    a.pose({ ...open, service: { rack: 1, legs: 1, strap: 1, outside } })
    for (const i of car) {
      if (pieces.get(i).item.tag === 'wheels') {
        const axle = origin(i)
        assert.ok(point(i, axle).distanceTo(point(749, axle)) < 1e-6)
      } else same(matrix(i), matrix(749))
    }
  }
})
test('V07 双向孔销闭合、导向挡圈、传动中心与滑块紧固件', () => {
  for (let step = 0; step <= 40; step++) {
    a.pose({ ground: 1, core: step / 40 })
    assert.deepEqual(
      contacts(pieces)([1543, 1688, 1686, 1687, 1494, 1561, 1676, 1678], car),
      [],
      '隔板机构与车体 ' + step,
    )
  }
  for (const core of positions) {
    a.pose({ ground: 1, core })
    stationary(2432, 2434, 1499, 1629, 1630, 1500, 1501, 3309, 3311)
    for (const i of [1498, 1502, 1503, 1504, 1506, 1538, 1543, 1544, 1558, 1641, 1642, 933, 934, 1406, 1407])
      same(matrix(i), matrix(749))
    for (const i of [1497, 3310, 3312, 3313]) {
      const q = mm(-1.1, 424.154, 504)
      close(point(i, q), q)
      const offset = mm(7, 0, 0)
      close(
        point(i, q.clone().add(offset)),
        q.clone().add(offset.applyAxisAngle(new Vector3(0, 0, 1), 6 * Math.PI * core)),
      )
    }
    for (const i of seq(3271, 3298)) {
      const p = origin(i)
      if (core === 0) close(point(i, p), p)
      else assert.ok(point(i, p).distanceTo(p) > 0.005, '链节滞留 ' + i)
    }
    for (const i of [1682, 1683, 1684, 1685]) same(matrix(i), matrix(1688))
    for (const [arm, long, short, bar] of [
      [1676, 1687, 1494, 722],
      [1678, 1686, 1561, 741],
    ]) {
      const pivot = mm(0, 525.654, -97.002)
      close(point(arm, pivot), pivot)
      for (const [left, right, y, z] of [
        [arm, long, 455.813, -136.011],
        [arm, short, 475.103, -34.998],
        [long, 1688, 919.812, -135.002],
      ]) {
        const q = mm(0, y, z)
        close(point(left, q), point(right, q))
      }
      const p = pieces.get(short)
      const attrs = p.mesh.geometry.attributes.position
      const pin = mm(origin(short).x * 1000, 473.654, 179.998)
      const holes = new Set(p.mesh.geometry.index.array.subarray(p.start, p.start + p.count))
      let n = 0
      for (const k of holes) {
        const v = point(short, new Vector3().fromBufferAttribute(attrs, k)).sub(point(bar, pin))
        const d = Math.hypot(v.y, v.z)
        if (d < 0.008) {
          assert.ok(Math.abs(d - 0.006) < 0.00002)
          n++
        }
      }
      assert.ok(n >= 12)
    }
  }
})
test('V08 A10 连续 20 轮完整开关与复原，无残余姿态', () => {
  const m = new Motion()
  for (let k = 0; k < 20; k++) {
    for (const axis of ['lowerRod', 'topKnob', 'topRod', 'latchLeft', 'latchRight', 'door', 'door']) {
      assert.ok(m.command([axis, axis === 'door' && m.door === 1 ? 0 : 1]))
      const dt = k % 2 ? 1 / 60 : 1 / 7
      while (!m.stable) m.advance(dt)
      a.pose(m.snapshot())
      if (m.door === 1) assert.ok(Math.abs(matrix(601).elements[0] - Math.cos((78 * Math.PI) / 180)) < 1e-8)
    }
    m.reset()
    a.pose(m.snapshot())
    stationary(...leaf, ...car, ...frame)
  }
})

test('V07 行程命令及反向接近端点时不得提前解锁', () => {
  const m = new Motion()
  assert.ok(m.setGround(1))
  m.advance(1)
  for (const travel of [0.000001, 0.5, 1]) {
    assert.ok(m.setCore(travel))
    assert.equal(m.toggle(), false)
    assert.equal(m.toggleGround(), false)
    m.advance(2)
    assert.ok(m.setCore(0))
    m.advance(travel * 1.05 * 0.999999)
    assert.ok(m.core > 0)
    assert.equal(m.command(['lowerRod', 1]), false)
    assert.equal(m.toggle(), false)
    assert.equal(m.setGround(0), false)
    m.advance(2)
  }
  unlockDoor(m)
  assert.ok(m.toggleLatch('right'))
  m.advance(1)
  assert.ok(m.toggle())
  assert.equal(m.setCore(0.000001), false)
})

test('V09 精度切换后各部件近表面拾取与剖切', () => {
  a.display('solid')
  a.pose(open)
  a.detail(false)
  const probes = new Map()
  for (const spec of registry.parts) {
    for (const key of spec.instances) {
      const p = pieces.get(ids[key])
      if (!p.mesh.visible) continue
      const g = p.mesh.geometry
      for (let i = p.start; i < p.start + p.count; i += Math.max(3, Math.floor(p.count / 48) * 3)) {
        const [x, y, z] = [0, 1, 2].map((k) =>
          new Vector3()
            .fromBufferAttribute(g.attributes.position, g.index.getX(i + k))
            .applyMatrix4(p.mesh.matrixWorld),
        )
        const dir = y.clone().sub(x).cross(z.clone().sub(x)).normalize()
        const pt = x
          .add(y)
          .add(z)
          .multiplyScalar(1 / 3)
        const ray = new Raycaster(pt.addScaledVector(dir, -0.00001), dir, 0, 0.00002)
        if (a.pick(ray)?.item.key === key) {
          probes.set(spec.id, { key, ray })
          break
        }
      }
      if (probes.has(spec.id)) break
    }
    assert.ok(probes.has(spec.id), spec.id)
  }
  for (const low of [true, false])
    for (const { key, ray } of probes.values()) {
      a.detail(low)
      assert.equal(a.pick(ray)?.item.key, key)
    }
  a.setClip('z', 0)
  assert.equal(a.pick(probes.get('door.upper').ray), undefined)
  a.setClip('off')
  a.pose({})
})
test('FB-0003 原机盖旋钮绕横轴转动，缺口对准后闭锁杆入槽，门开时不再推杆', () => {
  const knob = [2976, 2984, 2985, 3354, 3355]
  assert.deepEqual(group(/^topKnob$/), knob)
  verifyRing([2783, 2976], 'x', 1177.654, 492.998, 6)
  verifyRing([3355], 'x', 1177.654, 492.998, 13.5)
  const pivot = mm(151.9, 1177.654, 492.998)
  const tab = pivot.clone().add(mm(0, 25, 0))
  const pose = (topKnob, topRod) => {
    a.pose({ service: { topKnob, topRod } })
    stationary(2230, 2783, 2787)
    assert.deepEqual(contacts(pieces)(knob, [2037]), [])
  }
  pose(0, 0)
  const start = point(3354, tab)
  const rod = matrix(2037).clone()
  for (let i = 0; i <= 20; i++) {
    pose(i / 20, 0)
    const angle = (-30 + 30 * (i / 20)) * (Math.PI / 180)
    close(point(3354, tab), pivot.clone().add(mm(0, 25 * Math.cos(angle), 25 * Math.sin(angle))))
    for (const node of knob) {
      same(matrix(node), matrix(3354))
      close(point(node, pivot), pivot)
    }
    same(matrix(2037), rod)
  }
  close(point(3354, tab), tab)
  const ray = new Raycaster(mm(180, 1198, 492.998), new Vector3(-1, 0, 0))
  assert.equal(a.pick(ray)?.item.part, 'topKnob')
  for (let i = 0; i <= 20; i++) {
    pose(1, i / 20)
    stationary(...knob)
  }
  stationary(2037)
  const tip = pieces.get(2037).bounds.max.z
  assert.ok(Math.abs(tip - pieces.get(665).bounds.min.z) < 0.00001)
  a.pose({ ...open, service: { topKnob: 1, topRod: 1 } })
  stationary(...knob, 2037)
  a.pose({})
  close(point(3354, tab), start)
  same(matrix(2037), rod)
})

test('FB-0005 摇入及退回时后挡板与底部滑动件同步反向复位', () => {
  for (const core of positions) {
    a.pose({ ground: 1, core })
    for (const i of group(/^core\.shutter$/))
      close(point(i, origin(i)), origin(i).add(new Vector3(0, core * a.rig.shutterTravelY, 0)))
    for (const i of [1498, 1544, 1545])
      close(point(i, origin(i)), origin(i).add(mm(0, 0, -160 * core)))
  }
  assert.ok(a.rig.shutterTravelY > 0)
  assert.ok(group(/^core\.shutter$/).length)
})

test('FB-0004 右下闭锁杆边转边入槽，抬把开门时杆端保持与门缝齐平', () => {
  const rod = group(/^side\.rod$/)
  const tip = pieces.get(2111).bounds.max.z
  const seam = pieces.get(665).bounds.min.z
  for (const lowerRod of positions) {
    a.pose({ service: { lowerRod } })
    for (const i of rod) same(matrix(i), matrix(2111))
    const angle = (lowerRod * Math.PI) / 2
    close(
      point(2111, mm(366.9, 577.654, tip * 1000)),
      mm(356.9 + 10 * Math.cos(angle), 577.654 + 10 * Math.sin(angle), 634 - 8 * lowerRod),
      0.00001,
    )
    assert.deepEqual(contacts(pieces)(rod, [2036, 2792]), [])
  }
  const service = { lowerRod: 1, topKnob: 1, topRod: 1 }
  a.pose({ service })
  const seated = matrix(2111).clone()
  assert.ok(Math.abs(tip + seated.elements[14] - seam) < 0.00001)
  for (const state of [{ latchLeft: 1 }, unlocked, open]) {
    a.pose({ ...state, service })
    same(matrix(2111), seated)
  }
  a.pose({})
  stationary(...rod)
})

test('FB-0016 至 0021：模型拾取使用修订后的部件名称', () => {
  for (const [node, title] of [
    [368, '5G模块'],
    [372, '交换机'],
    [2108, '手分操作杆'],
    [2109, '手分操作杆'],
    [1418, '保护器 6A3'],
    [402, '隔离板'],
    [331, '本安继电器'],
  ]) {
    assert.equal(pieces.get(node).item.title, title, '节点 ' + node)
  }
})

test('去壳保留门背电器与安装件，随门转动，隐藏门盖和外面板', () => {
  const surfaces = ['doorEquipmentLabels', 'energyMeter'].map((name) => a.door.getObjectByName(name))
  const front = a.door.getObjectByName('touchPanel')
  a.display('ghost')
  a.fadeShell(0.1)
  for (const mesh of surfaces) {
    assert.ok(mesh.visible)
    assert.equal(mesh.material.opacity, 1)
  }
  const hardware = [321, 327, 331, 345, 372, 404, 607, 611, 615, 619]
  a.display('hidden')
  for (const door of positions) {
    a.pose({ ...unlocked, door })
    assert.equal(front.visible, false)
    for (const mesh of surfaces) {
      assert.ok(mesh.visible)
      same(mesh.matrixWorld, matrix(601))
    }
    for (const id of hardware) {
      assert.ok(pieces.get(id).mesh.visible, String(id))
      same(matrix(id), matrix(601))
    }
    for (const id of [601, 483, 591]) assert.equal(pieces.get(id).mesh.visible, false)
  }
  a.display('solid')
  a.pose(open)
  assert.ok(front.visible && surfaces.every((mesh) => mesh.visible))
  for (const id of [...hardware, 601, 483, 591]) assert.ok(pieces.get(id).mesh.visible)
  a.pose({})
})
