import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Raycaster, Vector3 } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'
import { course } from '../src/course.ts'

const model = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
const player = () => new Player(new Motion(), model.targetsAvailable)

test('T01 T05 冷选、运动中切章、连续退出清空目标和工具', () => {
  const p = player()
  assert.equal(p.problems.size, 0)
  p.reset('catalog')
  assert.equal(p.state, 'catalog')
  for (const n of [9, 3, 10, 5, 1, 8, 7, 4, 2, 6]) {
    const c = course[n - 1]
    p.select(c)
    const m = new Motion()
    m.reset()
    for (const k of c.initial) {
      assert.ok(m.command([k, 1]))
      m.advance(3)
    }
    assert.deepEqual(p.motion, m)
    p.seek(c.steps.findIndex((s) => s.cues[0].action.length > 0))
    p.tick(1.1)
    assert.ok(!p.motion.stable)
  }
  p.reset('free')
  p.reset('free')
  p.tick(900)
  assert.deepEqual(p.motion, new Motion())
})
test('T02 T04 52 步逐帧顺播与跳步、单步、三挡终态一致', () => {
  assert.equal(course.flatMap((c) => c.steps).length, 52)
  const p = player(),
    q = player()
  for (const rate of [0.5, 1, 1.5]) {
    p.rate = rate
    for (const c of course) {
      p.select(c)
      q.select(c)
      let t = 0
      for (const [i, s] of c.steps.entries()) {
        q.seek(i, false)
        assert.equal(p.index, i)
        assert.deepEqual(p.motion, q.motion, s.id)
        assert.deepEqual(p.from, q.from, s.id)
        assert.deepEqual(p.cue, q.cue)
        if (s.id === '03.4') assert.equal(p.motion.ground, 0)
        if (s.id === '03.4' || s.id === '03.5') {
          assert.equal(p.motion.service.groundTool, 1)
          for (const part of ['groundTool', 'ground.op', 'ground.rod', 'ground.blades'])
            assert.ok(p.cue.isolate.includes(part), s.id + ' ' + part)
        }
        q.seek(i, true, true)
        q.tick(60)
        assert.equal(q.state, 'paused', s.id)
        assert.equal(q.index, i)
        assert.ok(q.motion.stable)
        if (s.id === '05.3') {
          assert.equal(q.motion.closeStroke, 0)
          assert.equal(q.motion.breaker, 1)
          assert.equal(q.motion.service.breakerTool, 1)
        }
        if (s.id === '05.4') assert.equal(q.motion.trip + q.motion.breaker, 0)
        if (s.id === '08.2') assert.equal(q.motion.service.outside, 1)
        while (p.index === i && p.playing && t++ < 60000) {
          const before = p.progress
          p.tick(0.01 / rate)
          assert.ok(p.progress >= before)
        }
        q.resume()
        q.tick(0.01)
        assert.equal(p.state, q.state, s.id)
        assert.deepEqual(p.motion, q.motion, s.id)
      }
      assert.equal(p.state, 'ended', p.error)
      assert.equal(p.progress, 1)
      assert.equal(p.rate, rate)
    }
  }
})
test('T03 镜头、动作、停留及停止杆按下期间冻结', () => {
  const p = player()
  p.select(course[6])
  for (const seconds of [0.42, 1.12, 2.4]) {
    p.seek(3, true)
    p.tick(seconds)
    p.pause()
    const before = JSON.stringify(p)
    p.tick(60)
    assert.equal(JSON.stringify(p), before)
    p.resume()
    p.tick(40)
    assert.equal(p.state, 'ended')
  }
})
test('T06 T07 逐项缺失支撑、连接和线束均拒绝外抽，外抽期间禁止收轨、关门、推入及合闸', () => {
  const m = new Motion()
  for (const axis of course[9].initial) {
    assert.equal(m.command(['outside', 1]), false, axis)
    assert.ok(m.command([axis, 1]), axis)
    m.advance(5)
  }
  assert.ok(m.command(['outside', 1]))
  for (const dt of [0, 0.9, 1]) {
    m.advance(dt)
    for (const k of ['legs', 'rack', 'door', 'plugA']) assert.equal(m.command([k, 0]), false)
    assert.equal(m.setCore(1), false)
    assert.equal(m.setBreaker(1), false)
  }
  assert.ok(m.command(['outside', 0]))
  m.advance(2)
  assert.equal(m.command(['legs', 0]), false, '推回后连接未复装，禁止收腿')
  for (const cue of course[8].steps.find((step) => step.id === '07.6').cues) {
    for (const command of cue.action) assert.ok(m.command(command))
    m.advance(2)
  }
  assert.ok(m.command(['legs', 0]))
})
test('T07 原托架对接、支腿落地、滚轮支撑和面板同车，固定轨不动', (t) => {
  const p = player()
  p.select(course[9])
  const tagged = (k) => model.pieces.filter((x) => x.item.tag === k || x.item.part === k)
  const box = (x) => x.bounds.clone().applyMatrix4(x.mesh.matrixWorld)
  const ranges = (k) => tagged(k).map(box)
  const m = p.motion
  model.pose(m.snapshot())
  const fixed = ranges('rail.right')
  const panel = ranges('panel')[0]
  const rails = ranges('rack')
  assert.equal(rails.length, 2)
  for (const bridge of model.bridges) {
    const lip = new Box3().setFromObject(bridge)
    assert.ok(Math.abs(lip.min.z - fixed[0].max.z) < 0.00001)
    assert.ok(Math.abs(rails[0].min.z - lip.max.z) < 0.001)
  }
  assert.ok(Math.abs(Math.min(...ranges('legs').map((b) => b.min.y)) - model.rig.floorY) < 0.001)
  assert.ok(m.command(['outside', 1]))
  let maxGap = 0
  const supports = [
    ...new Set(['rail.left', 'rail.right', 'rack'].flatMap(tagged).map((x) => x.mesh)),
    ...model.bridges,
  ]
  const down = new Vector3(0, -1, 0)
  for (const wheel of ranges('wheels')) {
    const center = wheel.getCenter(new Vector3())
    for (let k = 0; k <= 40; k++) {
      center.z = 0.595998 + k * 0.0001
      const hits = new Raycaster(center, down).intersectObjects(supports)
      const gap = Math.min(...hits.map((h) => Math.abs(h.point.y - wheel.min.y)))
      assert.ok(gap < 0.001, '轨缝 Z = ' + center.z)
      maxGap = Math.max(maxGap, gap)
    }
  }
  t.diagnostic('轨缝 596–600 mm 每 0.1 mm 最大高差 mm ' + maxGap * 1000)
  maxGap = 0
  for (let i = 0; i <= 40; i++) {
    model.pose(m.snapshot())
    assert.deepEqual(ranges('rail.right'), fixed)
    assert.deepEqual(ranges('rack'), rails)
    assert.ok(Math.abs(ranges('panel')[0].min.z - panel.min.z - (0.675 * i) / 40) < 1e-6)
    const wheels = ranges('wheels')
    assert.equal(wheels.length, 4)
    for (const w of wheels) {
      const center = w.getCenter(new Vector3())
      const ray = new Raycaster(center, new Vector3(0, -1, 0))
      const hits = ray.intersectObjects(supports)
      maxGap = Math.max(maxGap, Math.min(...hits.map((h) => Math.abs(h.point.y - (center.y - 0.026)))))
      assert.ok(
        hits.some((h) => Math.abs(h.point.y - (center.y - 0.026)) < 0.001),
        JSON.stringify([i, center, hits.map((h) => h.point.y)]),
      )
    }
    m.advance(1.8 / 40)
  }
  t.diagnostic('41 位置四轮与承托面最大高差 mm ' + maxGap * 1000)
})
test('T08 目标缺失与拒绝后可换章、退出', () => {
  const available = new Set(model.targetsAvailable)
  available.delete('strap')
  const p = new Player(new Motion(), available)
  p.select(course[8])
  assert.equal(p.state, 'error')
  assert.match(p.error, /07.1.*strap/)
  p.select(course[0])
  p.seek(6)
  p.motion.setLatch('left', 0)
  p.motion.advance(1)
  p.tick(5)
  assert.equal(p.state, 'error')
  assert.match(p.error, /01\.7.*手把/)
  p.select(course[2])
  p.tick(60)
  assert.equal(p.state, 'ended')
  p.reset('free')
  assert.equal(p.state, 'free')
})

test('T05 T07 紧固件与工具连续运动，复装和复原恢复初态、图层及材质', () => {
  const p = player()
  const byTag = (id) => model.pieces.filter((x) => x.item.tag === id)
  const bounds = (id) => byTag(id).map((x) => x.bounds.clone().applyMatrix4(x.mesh.matrixWorld))
  const render = () => {
    model.teach(+p.chapter.id >= 6, p.cue.highlight, p.cue.isolate)
    model.pose(p.motion.snapshot())
  }
  p.select(course[8])
  render()
  const start = bounds('boltL')
  assert.equal(start.length, 3)
  p.seek(1, true)
  p.tick(1.75)
  render()
  assert.ok(bounds('boltL')[0].min.z > start[0].min.z + 0.02)
  assert.equal(p.motion.service.boltR, 0)
  p.tick(90)
  render()
  assert.deepEqual(bounds('boltL'), start)
  for (const [i, key] of [
    [2, 'groundTool'],
    [6, 'breakerTool'],
  ]) {
    p.select(course[i])
    p.seek(1)
    p.tick(1.55)
    render()
    assert.ok(p.motion.service[key] > 0 && p.motion.service[key] < 1)
    p.tick(60)
    render()
    assert.equal(p.motion.service[key], 0)
  }
  p.select(course[2])
  p.seek(4)
  render()
  assert.equal(byTag('panel')[0].mesh.layers.mask, 2)
  p.reset('free')
  model.teach(false, [])
  model.pose(p.motion.snapshot())
  for (const x of model.pieces) {
    assert.equal(x.mesh.layers.mask, 1)
    assert.equal(x.mesh.material.emissive.getHex(), 0)
  }
})
test('T05 开门、地刀和外抽中切章均取消旧时钟', () => {
  for (const [i, j, axis] of [
    [0, 6, 'door'],
    [1, 0, 'door'],
    [2, 2, 'ground'],
    [9, 1, 'outside'],
  ]) {
    const p = player()
    p.select(course[i])
    p.seek(j)
    p.tick(1.5)
    assert.ok(p.motion.value(axis) > 0 && p.motion.value(axis) < 1)
    p.select(course[2])
    p.pause()
    p.tick(90)
    const initial = new Motion()
    initial.reset()
    assert.deepEqual(p.motion, initial)
    assert.equal(p.progress, 0)
  }
})

test('FB-0003 第一章从两锁闭锁连续播到开门，第二章从开门播到锁紧', () => {
  const p = player()
  const m = p.motion
  p.select(course[0])
  const axes = ['lowerRod', 'topKnob', 'topRod', 'latchLeft', 'latchRight', 'door']
  const positions = () => axes.map((axis) => m.value(axis))
  const changes = []
  let previous = positions()
  assert.deepEqual(previous, [0, 0, 0, 0, 0, 0])
  assert.equal(m.interlock, 1)
  assert.equal(m.core, 1)
  for (let i = 0; p.playing && i < 12000; i++) {
    p.tick(0.01)
    const current = positions()
    current.forEach((value, j) => {
      if (value === previous[j]) return
      assert.equal(m.core, 0)
      assert.equal(m.interlock, 0)
      assert.ok(value > previous[j])
      if (previous[j] === 0) changes.push(axes[j])
    })
    previous = current
  }
  assert.equal(p.state, 'ended', p.error)
  assert.deepEqual(changes, axes)
  assert.deepEqual(positions(), [1, 1, 1, 1, 1, 1])
  const end = m.snapshot()
  p.select(course[1])
  assert.deepEqual(m.snapshot(), end)
  p.tick(120)
  assert.equal(p.state, 'ended', p.error)
  assert.deepEqual(positions(), [0, 0, 0, 0, 0, 0])
})

test('FB-0006 隔离后可先解顶部锁，单锁解开仍禁止抬把和推进', () => {
  const p = player()
  p.select(course[0])
  p.seek(1, false)
  const m = p.motion
  const move = (axis, v = 1) => {
    assert.ok(m.command([axis, v]), axis)
    m.advance(2)
  }
  assert.equal(m.command(['lowerRod', 1]), false)
  assert.equal(m.command(['topRod', 1]), false)
  move('topKnob')
  move('topRod')
  assert.equal(m.service.lowerRod, 0)
  assert.equal(m.command(['topKnob', 0]), false)
  assert.equal(m.command(['latchLeft', 1]), false)
  assert.equal(m.command(['core', 1]), false)
  move('interlock', 0)
  move('interlock')
  assert.equal(m.service.topRod, 1)
  assert.equal(m.command(['lowerRod', 1]), false)
  move('interlock', 0)
  move('lowerRod')
  move('latchLeft')
})

test('FB-0003 机械解锁后仍需电气解锁，防止提前抬把、开门和推出小车', () => {
  const p = player()
  p.select(course[0])
  const m = p.motion
  const move = (axis, v = 1) => m.command([axis, v])
  assert.equal(move('lowerRod'), false)
  assert.equal(move('topRod'), false)
  assert.match(m.blockedReason, /隔离位/)
  p.seek(3, false)
  assert.equal(m.service.lowerRod, 1)
  assert.equal(move('topRod'), false)
  assert.equal(move('latchLeft'), false)
  assert.ok(move('topKnob'))
  assert.equal(move('topRod'), false)
  m.advance(2)
  assert.ok(move('topRod'))
  assert.equal(move('latchLeft'), false)
  m.advance(2)
  assert.ok(move('lowerRod', 0))
  m.advance(2)
  assert.equal(move('latchLeft'), false)
  assert.ok(move('lowerRod'))
  m.advance(2)
  assert.equal(move('core'), false)
  assert.equal(move('interlock'), false)
  assert.ok(move('latchLeft'))
  m.advance(2)
  assert.ok(move('door'))
  m.advance(2)
  assert.equal(move('screw'), false)
  for (const axis of ['rack', 'screw', 'legs']) {
    assert.equal(move('outside'), false)
    if (axis === 'screw') assert.equal(move('legs'), false)
    assert.ok(move(axis))
    m.advance(2)
    assert.equal(move('door', 0), false)
  }
})

test('04A 只在合闸到位后显示三相电流，分闸及切章清除', () => {
  const p = player()
  p.select(course[4])
  assert.equal(p.currentVisible, false)
  p.seek(1)
  assert.equal(p.currentVisible, true)
  p.pause()
  assert.equal(p.currentVisible, true)
  p.seek(2, true)
  p.tick(1)
  assert.equal(p.currentVisible, false)
  p.seek(1)
  p.select(course[6])
  p.seek(3)
  assert.equal(p.currentVisible, false)
})

test('FB-0011 反复跳步时摇把与小车同步，退出恢复自由联动', () => {
  const p = player()
  for (const [chapter, index, start, end] of [
    [0, 0, [1, 1], [0, 0]],
    [3, 1, [0, 0], [0.5, 0.5]],
    [3, 2, [0.5, 0.5], [1, 1]],
    [3, 3, [1, 1], [1, 1]],
    [3, 4, [1, 1], [0, 0]],
  ]) {
    p.select(course[chapter])
    const m = p.motion
    for (let i = 0; i < 2; i++) {
      p.seek(index, true, true)
      assert.deepEqual([m.crank, m.core], start)
      const angle = m.crank * model.rig.crankRadians
      for (let frame = 0; frame < 180; frame++) {
        p.tick(1 / 60)
        assert.equal(m.crank, m.core)
      }
      assert.equal(Math.sign(m.crank * model.rig.crankRadians - angle), Math.sign(end[1] - start[1]))
      p.tick(60)
      assert.deepEqual([m.crank, m.core], end)
    }
    p.reset('free')
    assert.equal(m.turn(1, 2), false)
    m.setGround(1)
    m.advance(1)
    m.setCore(0.5)
    m.advance(2)
    assert.deepEqual([m.crank, m.core], [0.5, 0.5])
  }
})

test('FB-0005 支架按序落地，左右底部螺栓任一未拆均禁止推出', () => {
  const p = player()
  p.select(course[7])
  const m = p.motion
  assert.equal(m.command(['screw', 1]), false)
  assert.equal(m.command(['legs', 1]), false)
  assert.ok(m.command(['rack', 1]))
  m.advance(2)
  assert.equal(m.command(['legs', 1]), false)
  for (const bolt of ['boltL', 'boltR']) {
    p.select(course[9])
    assert.ok(m.command([bolt, 0]))
    m.advance(2)
    assert.equal(m.command(['outside', 1]), false, bolt)
  }
})

test('FB-0022 支架螺丝由内侧退出，螺座随支腿落下', () => {
  const p = player()
  p.select(course.find((c) => c.id === '06'))
  p.seek(2)
  const state = p.motion.snapshot()
  const seat = model.group.getObjectByName('screwSeat')
  const screw = model.group.getObjectByName('screw').parent
  const leg = model.pieces.find((x) => x.item.tag === 'legs' && x.bounds.max.x < 0)
  model.teach(true, [])
  model.pose(state)
  const start = seat.getWorldPosition(new Vector3())
  assert.ok(Math.abs(start.x - leg.bounds.max.x) < 1e-6)
  assert.ok(screw.visible)
  assert.equal(screw.getWorldPosition(new Vector3()).distanceTo(start), 0)
  state.service.screw = 0.5
  model.pose(state)
  assert.ok(screw.getWorldPosition(new Vector3()).x > start.x)
  state.service.screw = state.service.legs = 1
  model.pose(state)
  assert.equal(screw.visible, false)
  assert.ok(seat.getWorldPosition(new Vector3()).y < start.y)
  model.teach(false, [])
})

test('LV02–03 查线、拨片到位与三相通流独立，暂停冻结，退出清除', () => {
  const p = player()
  p.select(course.find((c) => c.id === '04B'))
  const seen = []
  while (p.playing) {
    assert.equal(p.currentVisible, false)
    if (seen.at(-1) !== p.secondaryStatus) seen.push(p.secondaryStatus)
    if (p.secondaryStatus === '已上电') {
      assert.equal(p.motion.breaker, 0)
      assert.equal(p.motion.service.topKnob, 0)
    }
    p.tick(0.04)
  }
  assert.deepEqual(seen, ['走线示意', '未上电', '转动中', '已上电', '转动中', '未上电'])
  p.seek(4, true)
  p.tick(1.12)
  p.pause()
  p.tick(10)
  assert.equal(p.secondaryStatus, '转动中')
  p.select(course.find((c) => c.id === '04A'))
  assert.equal(p.secondaryStatus, '')
  p.reset('free')
  assert.equal(p.secondaryStatus, '')
})

test('LV06 初始及复原熄屏，工作位旋钮及 04B 全景控制流光', () => {
  const p = player()
  assert.equal(p.secondaryVisible, false)
  p.reset('free', ['ground', 'core'])
  assert.equal(p.secondaryVisible, true)
  assert.equal(p.motion.command(['topKnob', 1]), true)
  assert.equal(p.secondaryVisible, false)
  p.motion.advance(3)
  assert.equal(p.secondaryVisible, false)
  assert.equal(p.motion.command(['topKnob', 0]), true)
  assert.equal(p.secondaryVisible, false)
  p.motion.advance(3)
  assert.equal(p.secondaryVisible, true)
  p.reset('catalog')
  assert.equal(p.secondaryVisible, false)
  p.select(course.find((c) => c.id === '04B'))
  assert.equal(p.secondaryVisible, false)
  p.seek(4, true)
  p.tick(6)
  assert.equal(p.cue.display, 'ghost')
  assert.ok(p.holding && p.secondaryVisible && !p.currentVisible)
  p.pause()
  assert.ok(p.secondaryVisible)
  p.resume()
  p.tick(20)
  assert.equal(p.secondaryVisible, false)
  p.select(course.find((c) => c.id === '04A'))
  assert.equal(p.secondaryVisible, false)
  p.reset('free')
  assert.equal(p.secondaryVisible, false)
})
