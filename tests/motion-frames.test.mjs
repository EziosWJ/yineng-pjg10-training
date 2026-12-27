import assert from 'node:assert/strict'
import { test } from 'node:test'
import { course } from '../src/course.ts'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'

test('两条滑杆连续拖动即停，地刀必须装手柄，断路器与空柜沿用原闭锁', () => {
  const m = new Motion()
  assert.equal(m.slide('ground', 1), false)
  assert.equal(m.slide('core', 1), false)
  assert.ok(m.command(['groundTool', 1]))
  assert.equal(m.slide('ground', 1), false)
  m.advance(1)
  for (const value of [0.01, 0.6, 0.5, 0.99, 1]) {
    assert.ok(m.slide('ground', value))
    assert.equal(m.advance(2), false)
    assert.equal(m.ground, value)
    if (value < 1) assert.equal(m.slide('core', 0.25), false)
  }
  for (const value of [0.12, 0.5, 0.4, 0.39, 0.99, 1]) {
    assert.ok(m.slide('core', value))
    assert.deepEqual([m.core, m.coreTarget, m.crank], [value, value, value])
    assert.equal(m.slide('ground', 0.99), false)
    assert.equal(m.advance(2), false)
  }
  assert.ok(m.setInterlock(1))
  m.advance(1)
  assert.ok(m.setBreaker(1))
  assert.equal(m.slide('core', 0), false)
  assert.equal(m.slide('core', NaN), false)
  assert.equal(m.core, 1)
  const p = new Player(m, new Set(), [])
  p.reset('free', ['ground', ...course.at(-1).initial, 'outside'])
  assert.ok(m.emptyCabinet)
  assert.equal(m.slide('core', 0.5), false)
  assert.equal(m.drive, 0)
})

test('帧间轻点有按下与回弹，失焦和复原清除按压，重复推进不重复触发', () => {
  for (const [id, key] of [['upper', 'press'], ['middle', 'pressMiddle'], ['lower', 'pressLower']]) {
    const m = new Motion()
    const tap = () => {
      m.pressButton(id)
      m.pressButton(null)
    }
    tap()
    assert.equal(m.stable, false)
    for (const value of [0.5, 1, 0.5, 0]) {
      assert.ok(m.advance(0.06, true))
      assert.equal(m[key], value)
      assert.equal(m.anyMoving, value !== 0)
    }
    assert.ok(m.stable)
    m.pressButton(id)
    m.advance(1, true)
    assert.equal(m.anyMoving, false)
    assert.equal(m.stable, false)
    m.pressButton(null)
    assert.equal(m.anyMoving, true)
    m.advance(1, true)
    assert.ok(m.stable)
    for (const clear of ['reset', 'cancelPresses']) {
      tap()
      m.advance(0.04, true)
      m[clear]()
      assert.equal(m.advance(1, true), false)
      assert.equal(m[key], 0)
    }
    tap()
    m.advance(1)
    assert.ok(m.stable)
  }
})

test('空载手分拨杆到达峰值后仍在回弹', () => {
  const m = new Motion()
  assert.ok(m.manualStop())
  m.advance(1, true)
  assert.equal(m.trip, 1)
  assert.ok(m.anyMoving)
  m.advance(0.07, true)
  assert.equal(m.trip, 0.5)
  assert.ok(m.anyMoving)
  m.advance(0.07, true)
  assert.ok(m.stable)
})

test('慢帧保留一次合闸、手分与按钮峰值，其他部件不随之减速', () => {
  const m = new Motion()
  new Player(m, new Set(), []).reset('free', ['ground', 'core', 'interlock', 'breakerTool'])
  assert.ok(m.command(['groundTool', 1]))
  assert.ok(m.manualClose())
  m.advance(2, true)
  assert.deepEqual([m.closeStroke, m.breaker, m.service.groundTool], [1, 1, 1])
  m.advance(2, true)
  assert.ok(m.stable)
  assert.ok(m.manualStop())
  m.pressButton('lower')
  m.pressButton(null)
  m.advance(2, true)
  assert.deepEqual([m.trip, m.pressLower, m.breaker], [1, 1, 0])
  m.advance(2, true)
  assert.ok(m.stable)
})

test('一键外抽先解除剩余连接，支撑、乱序操作与中途复原沿用联锁', () => {
  const m = new Motion()
  const p = new Player(m, new Set(), [])
  const supported = course.find((c) => c.id === '07').initial
  for (const extra of [[], ['plugB', 'boltL'], ['earthBolt', 'strap'], ['plugA', 'plugB', 'cables']]) {
    p.reset('free', [...supported, ...extra])
    const start = m.snapshot()
    assert.equal(m.command(['outside', 1]), false)
    assert.ok(m.moveFreeCart())
    assert.deepEqual(m.snapshot(), start)
    for (const duration of [0.28, 0.55]) {
      m.advance(duration)
      assert.ok(!m.stable && m.cartPreparation)
      assert.equal(m.service.outside, 0)
      assert.equal(m.command(['legs', 0]), false)
      assert.equal(m.command(['plugA', 0]), false)
      assert.equal(m.moveFreeCart(0.5), false)
      for (const key of extra) assert.equal(m.service[key], 1)
      if (duration === 0.28) {
        assert.ok(m.service.boltR > 0 && m.service.boltR < 1)
        assert.equal(m.service.strap, start.service.strap)
        assert.equal(m.service.cables, start.service.cables)
      } else {
        assert.equal(m.service.earthBolt, 1)
        assert.equal(m.service.plugA, 1)
        assert.equal(m.service.plugB, 1)
        assert.ok(m.service.strap > 0 && m.service.cables > 0)
      }
    }
    m.advance(0.62)
    assert.ok(m.cartReleased && !m.cartPreparation)
    assert.ok(m.service.outside > 0 && m.service.outside < 1)
    m.advance(2)
    assert.equal(m.service.outside, 1)
    assert.ok(m.stable)
  }
  for (const duration of [0.1, 0.88, 1.28]) {
    p.reset('free', supported)
    assert.ok(m.moveFreeCart())
    m.advance(duration)
    p.reset('free')
    assert.equal(m.advance(8), false)
    assert.deepEqual(m.snapshot(), new Motion().snapshot())
  }
})

test('十章逐镜头以波动帧间隔播放，姿态连续且各操动经中间姿态到位', (t) => {
  const cues = course.flatMap((c) => c.steps.flatMap((s) => s.cues))
  const available = new Set(cues.flatMap((q) => [...q.highlight, ...(q.isolate ?? [])]))
  const player = new Player(new Motion(), available)
  const m = player.motion
  const channels = () => {
    const { secondaryPowered, service, ...pose } = m.snapshot()
    return { ...pose, ...service }
  }
  const seen = new Set()
  const moved = new Set()
  const intervals = [1 / 30, 1 / 120, 1 / 60, 1 / 48, 1 / 20]
  let frames = 0
  for (const chapter of course) {
    player.select(chapter)
    let before = channels()
    while (player.playing && ++frames < 50000) {
      const dt = intervals[frames % intervals.length]
      const prev = player.step
      player.tick(dt)
      const now = channels()
      const shot = player.cue
      const label = player.step.id
      for (const [axis, x] of Object.entries(now)) {
        assert.ok(x >= 0 && x <= 1, label + ' ' + axis)
        if (prev !== player.step && player.step.replay === axis) continue
        // The shortest full travel is 140 ms. Allow one extra player clock tick.
        assert.ok(Math.abs(x - before[axis]) <= ((dt + 0.01) * 0.4) / 0.14, label + ' ' + axis)
      }
      assert.equal(m.crank, m.core, label)
      assert.equal(m.latchLeft, m.latchRight, label)
      assert.equal(m.core * m.service.outside, 0, label)
      if (shot.action.length && shot.action.every(([axis]) => now[axis] > 0 && now[axis] < 1))
        moved.add(shot)
      if (player.holding && !seen.has(shot)) {
        assert.ok(m.stable, label)
        for (const [axis, target] of shot.action) assert.equal(now[axis], target, label + ' ' + axis)
        if (shot.action.length) assert.ok(moved.has(shot), label + ' 未观察到中间姿态')
        seen.add(shot)
      }
      before = now
    }
    assert.equal(player.state, 'ended', player.error)
  }
  assert.equal(seen.size, cues.length)
  t.diagnostic(`${seen.size} 个镜头，${moved.size} 个动作镜头，${frames} 个采样帧`)
})
