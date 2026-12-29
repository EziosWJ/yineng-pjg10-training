import test from 'node:test'
import assert from 'node:assert/strict'
import { doorLocks, Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'
import { course, initialFreeAxes } from '../src/course.ts'

const open = [...doorLocks, 'latchLeft', 'door']
const supported = [...open, 'rack', 'screw', 'legs']
const links = ['boltL', 'boltR', 'earthBolt', 'strap', 'plugA', 'plugB', 'cables']
const work = ['ground', 'core', 'interlock']

function free(axes = []) {
  const p = new Player(new Motion(), new Set(), [])
  p.reset('free', axes)
  return p
}

function settle(m, key, to = 1) {
  assert.ok(m.command([key, to]), key + ' ' + m.blockedReason)
  m.advance(3)
  assert.equal(m.value(key), to)
}

test('F01 任一侧驱动整组，反向、跳转及章节回放无单侧动作', () => {
  const targets = new Set(
    course.flatMap((c) =>
      c.steps.flatMap((s) => s.cues.flatMap((q) => [...q.highlight, ...(q.isolate ?? [])])),
    ),
  )
  const p = new Player(new Motion(), targets)
  const m = p.motion
  function check() {
    assert.equal(m.latchLeft, m.latchRight)
    assert.equal(m.latchLeftTarget, m.latchRightTarget)
  }
  p.reset('free', [...doorLocks])
  for (const side of ['left', 'right']) {
    assert.ok(m.toggleLatch(side))
    m.advance(0.15)
    check()
    assert.equal(m.toggle(), false)
    assert.ok(m.toggleLatch(side === 'left' ? 'right' : 'left'))
    m.advance(0.05)
    check()
    p.reset('free', [...doorLocks])
    check()
  }
  settle(m, 'latchRight')
  settle(m, 'door')
  assert.equal(m.toggleLatch('left'), false)
  for (const c of course.slice(0, 2)) {
    p.select(c)
    for (let i = 0; p.playing && i < 3000; i++) {
      p.tick(0.05)
      check()
    }
    assert.equal(p.state, 'ended', p.error)
  }
})

test('F03–05 拆装与连续推拉共用闭锁，推回后须复装才能收架', () => {
  const m = free(open).motion
  assert.equal(m.setOutside(0.5), false)
  assert.equal(m.command(['legs', 1]), false)
  for (const key of ['rack', 'screw', 'legs']) settle(m, key)
  assert.equal(m.command(['strap', 1]), false)
  assert.equal(m.command(['cables', 1]), false)
  for (const key of links) {
    assert.equal(m.command(['outside', 1]), false)
    assert.equal(m.setOutside(0.4), false)
    settle(m, key)
    assert.equal(m.command(['legs', 0]), false)
  }
  for (const x of [0.4, 1.1, 0.2]) {
    assert.ok(m.setOutside(x))
    assert.equal(m.service.outside, Math.min(x, 1))
    assert.ok(m.stable)
    assert.equal(m.advance(2), false)
    assert.equal(m.command(['boltL', 0]), false)
    assert.equal(m.toggle(), false)
    assert.equal(m.setCore(1), false)
  }
  assert.equal(m.setOutside(NaN), false)
  assert.equal(m.service.outside, 0.2)
  settle(m, 'outside', 1)
  assert.ok(m.setOutside(-0.1))
  assert.equal(m.service.outside, 0)
  assert.equal(m.command(['earthBolt', 0]), false)
  assert.equal(m.command(['plugB', 0]), false)
  for (const key of [...links].reverse()) settle(m, key, 0)
  for (const key of ['legs', 'screw', 'rack', 'door', 'latchRight', ...[...doorLocks].reverse()])
    settle(m, key, 0)
  assert.deepEqual(m.snapshot(), new Motion().snapshot())
})

test('F04 独立螺栓和插头可左右互换拆装，任一未复装禁止收架', () => {
  for (const key of ['boltR', 'boltL', 'plugB', 'plugA', 'earthBolt']) {
    const m = free([...supported, key]).motion
    assert.equal(m.command(['legs', 0]), false)
    settle(m, key, 0)
    settle(m, 'legs', 0)
  }
})

test('F06 工具独立装卸，复原与切换模式清空工具及目标', () => {
  const p = free()
  const m = p.motion
  for (const tool of ['groundTool', 'breakerTool']) {
    settle(m, tool)
    settle(m, tool, 0)
    assert.ok(m.command([tool, 1]))
    m.advance(0.2)
    p.reset('catalog')
    assert.equal(m.service[tool], 0)
    assert.ok(m.stable)
    p.reset('free')
  }
})

test('F07 低压未上电和转动时拒绝电合电分，按钮仍回弹；上电后仍校验联锁', () => {
  const m = new Motion()
  for (const id of ['upper', 'middle']) {
    m.reset()
    assert.ok(m.command(['topKnob', 1]))
    for (const state of ['转动中', '未上电']) {
      assert.equal(m.secondaryPower, state)
      m.pressButton(id)
      assert.match(m.blockedReason, /低压/)
      m.advance(0.15)
      assert.equal(m.press + m.pressMiddle, 1)
      m.pressButton(null)
      m.advance(1)
      assert.equal(m.press + m.pressMiddle, 0)
    }
  }
  m.reset()
  m.pressButton('upper')
  assert.match(m.blockedReason, /工作位/)
  m.pressButton(null)
  m.advance(2)
  settle(m, 'ground')
  settle(m, 'core')
  m.pressButton('upper')
  assert.match(m.blockedReason, /闭锁/)
  assert.equal(m.breakerTarget, 0)
})

test('F07–08 电合到位才显示主回路，手分不被长按重合，复位不改变机构，电分立即熄灭', () => {
  const p = free(work)
  const m = p.motion
  assert.ok(p.secondaryVisible && !p.currentVisible)
  m.pressButton('upper')
  m.advance(0.2)
  assert.equal(p.currentVisible, false)
  m.advance(0.2)
  assert.equal(p.currentVisible, true)
  m.setTrip(true)
  m.setTrip(false)
  m.pressButton('upper')
  assert.equal(m.breakerTarget, 0)
  assert.equal(p.currentVisible, false)
  m.pressButton(null)
  m.advance(1)
  p.reset('free', [...work, 'breaker'])
  m.pressButton('lower')
  assert.match(m.blockedReason, /示意/)
  m.advance(1)
  assert.equal(m.pressLower, 1)
  assert.equal(p.currentVisible, true)
  m.pressButton(null)
  m.pressButton('middle')
  assert.equal(p.currentVisible, false)
  assert.equal(p.secondaryVisible, true)
  m.advance(1)
  assert.equal(m.breaker, 0)
})

test('自由推拉自动解除剩余连接，支持双向点击和中途换向', () => {
  const m = free(open).motion
  assert.equal(m.moveFreeCart(), false)
  for (const key of [...supported.slice(open.length), 'boltL']) settle(m, key)
  assert.ok(m.moveFreeCart())
  m.advance(3)
  assert.equal(m.service.outside, 1)
  for (const key of links) assert.equal(m.service[key], 1)
  assert.ok(m.moveFreeCart())
  m.advance(1)
  assert.ok(m.service.outside > 0)
  for (const key of links) assert.equal(m.service[key], 1)
  m.advance(0.9)
  assert.equal(m.service.outside, 0)
  assert.ok(m.cartReconnecting)
  assert.equal(m.command(['boltL', 0]), false)
  m.advance(2)
  for (const key of links) assert.equal(m.service[key], Number(key === 'boltL' || key === 'boltR'))
  assert.ok(m.cartNeedsRefit)
  assert.equal(m.command(['legs', 0]), false)
  for (const key of ['boltL', 'boltR', 'legs', 'screw', 'rack']) {
    assert.ok(m.command([key, 0]), m.blockedReason)
    m.advance(2)
  }
  assert.equal(m.cartNeedsRefit, false)
  assert.ok(m.toggle(), m.blockedReason)
  const other = free(supported).motion
  for (const x of [0.3, 1, 0.52, 0]) {
    assert.ok(other.moveFreeCart(x))
    assert.equal(other.service.outside, x)
  }
  assert.ok(other.cartReconnecting)
  other.advance(2)
  for (const key of links) assert.equal(other.service[key], Number(key === 'boltL' || key === 'boltR'))
})

test('手柄装卸与分合闸独立，合闸和停止均在触发行程后回弹', () => {
  const m = free(work).motion
  assert.equal(m.manualClose(), false)
  settle(m, 'breakerTool')
  assert.equal(m.breaker, 0)
  assert.ok(m.manualClose())
  m.advance(0.2)
  assert.equal(m.closeStroke, 0.5)
  assert.equal(m.breaker, 0)
  assert.equal(m.command(['breakerTool', 0]), false)
  m.advance(0.2)
  assert.equal(m.closeStroke, 1)
  m.advance(1)
  assert.equal(m.closeStroke, 0)
  assert.equal(m.breaker, 1)
  assert.equal(m.manualClose(), false)
  settle(m, 'breakerTool', 0)
  assert.equal(m.breaker, 1)
  m.manualStop()
  m.advance(0.07)
  assert.equal(m.trip, 0.5)
  assert.equal(m.breaker, 1)
  m.advance(1)
  assert.equal(m.trip, 0)
  assert.equal(m.breaker, 0)
  m.pressButton('upper')
  m.advance(0.2)
  assert.equal(m.closeStroke, 0)
})

test('接地手柄必须装到位，可反复操作，断路器手柄受联锁限制', () => {
  const m = new Motion()
  assert.equal(m.operateGround(), false)
  settle(m, 'breakerTool')
  assert.equal(m.manualClose(), false)
  settle(m, 'groundTool')
  for (const target of [1, 0]) {
    assert.ok(m.operateGround())
    m.advance(1)
    assert.equal(m.ground, target)
    assert.equal(m.service.groundTool, 1)
  }
  settle(m, 'groundTool', 0)
  assert.equal(m.operateGround(), false)
})

test('F07 隔离位不亮，工作位旋钮转动立即断开低压示意', () => {
  const player = free()
  const m = player.motion
  assert.equal(player.secondaryVisible, false)
  for (const target of [1, 0]) {
    assert.ok(m.command(['lowerRod', target]))
    for (const dt of [0, 0.3, 1]) {
      m.advance(dt)
      assert.equal(player.secondaryVisible, false)
      assert.equal(m.snapshot().secondaryPowered, false)
    }
  }
  settle(m, 'ground')
  settle(m, 'core')
  assert.ok(player.secondaryVisible)
  assert.ok(m.command(['topKnob', 1]))
  assert.equal(player.secondaryVisible, false)
  m.advance(1)
  settle(m, 'topKnob', 0)
  assert.ok(player.secondaryVisible)
  for (const axes of [open, [...doorLocks, 'latchLeft'], [...doorLocks]]) {
    player.reset('free', axes)
    assert.equal(player.secondaryVisible, false)
  }
})

test('旋钮解锁时摇进工作位，可原位恢复低压并电合、电分', () => {
  const m = free(initialFreeAxes).motion
  settle(m, 'ground')
  assert.ok(m.turn(1, 1))
  assert.equal(m.core, 1)
  assert.equal(m.secondaryPower, '未上电')
  for (const axis of ['lowerRod', 'topRod']) {
    assert.equal(m.command([axis, 1]), false)
    assert.match(m.blockedReason, /隔离位/)
  }
  settle(m, 'topKnob', 0)
  assert.equal(m.secondaryPower, '已上电')
  settle(m, 'interlock')
  for (const [button, target] of [
    ['upper', 1],
    ['middle', 0],
  ]) {
    m.pressButton(button)
    m.pressButton(null)
    m.advance(2)
    assert.equal(m.breaker, target)
    assert.equal(m.core, 1)
    if (target) assert.equal(m.command(['topKnob', 1]), false)
  }
  settle(m, 'topKnob')
  assert.equal(m.secondaryPower, '未上电')
})

test('右侧下盘与顶部旋钮、顶部杆可先后或同时操作，同侧缺口仍相互限制', () => {
  for (const axes of [[], ['topKnob'], ['topKnob', 'topRod']]) {
    const m = free(['ground', ...axes]).motion
    const before = m.snapshot()
    settle(m, 'interlock')
    assert.deepEqual(m.service, before.service)
    assert.equal(m.snapshot().secondaryPowered, before.secondaryPowered)
    assert.equal(m.toggle(), false)
    assert.equal(m.command(['lowerRod', 1]), false)
    settle(m, 'interlock', 0)
    assert.deepEqual(m.snapshot(), before)
  }
  const m = free(['ground']).motion
  assert.ok(m.setInterlock(1))
  assert.equal(m.command(['lowerRod', 1]), false)
  assert.ok(m.command(['topKnob', 1]))
  assert.equal(m.command(['topRod', 1]), false)
  m.advance(1)
  assert.ok(m.command(['topRod', 1]))
  assert.ok(m.setInterlock(0))
  m.advance(1)
  assert.ok(m.command(['lowerRod', 1]))
  assert.ok(m.command(['topRod', 0]))
  for (const dt of [0, 0.25, 1]) {
    m.advance(dt)
    assert.equal(m.setInterlock(1), false)
    assert.match(m.blockedReason, /下部闭锁杆/)
    assert.doesNotMatch(m.blockedReason, /顶部/)
  }
  assert.ok(m.command(['lowerRod', 0]))
  assert.equal(m.setInterlock(1), false)
  m.advance(1)
  assert.ok(m.setInterlock(1))
})

test('从默认未上电姿态推进后可切下盘、手合手分，电合电分仍须低压', () => {
  const p = free(initialFreeAxes)
  const m = p.motion
  assert.equal(m.toggleInterlock(), false)
  assert.match(m.blockedReason, /接地刀闸/)
  settle(m, 'ground')
  settle(m, 'core')
  settle(m, 'interlock')
  assert.equal(m.secondaryPower, '未上电')
  m.pressButton('upper')
  assert.match(m.blockedReason, /低压/)
  m.pressButton(null)
  settle(m, 'breakerTool')
  assert.ok(m.manualClose())
  m.advance(2)
  assert.ok(p.currentVisible)
  assert.equal(p.secondaryVisible, false)
  m.pressButton('middle')
  assert.match(m.blockedReason, /低压/)
  m.pressButton(null)
  assert.equal(m.breakerTarget, 1)
  assert.equal(m.toggleInterlock(), false)
  assert.ok(m.manualStop())
  m.advance(2)
  assert.equal(m.breaker, 0)
  assert.equal(m.service.topKnob, 1)
})

test('手柄只等待自身和对应机构，另一手柄或旋钮动作不影响装卸', () => {
  const m = free(initialFreeAxes).motion
  assert.ok(m.command(['topKnob', 0]))
  assert.ok(m.command(['groundTool', 1]))
  assert.ok(m.command(['breakerTool', 1]))
  assert.equal(m.operateGround(), false)
  m.advance(1)
  assert.ok(m.operateGround())
  assert.equal(m.command(['groundTool', 0]), false)
  assert.ok(m.command(['breakerTool', 0]))
  m.advance(1)
  assert.ok(m.command(['groundTool', 0]))
  assert.equal(m.operateGround(), false)
  m.advance(1)
  settle(m, 'core')
  settle(m, 'interlock')
  settle(m, 'breakerTool')
  assert.ok(m.command(['breakerTool', 0]))
  assert.equal(m.manualClose(), false)
  m.advance(1)
  settle(m, 'breakerTool')
  assert.ok(m.command(['groundTool', 1]))
  assert.ok(m.manualClose())
  assert.equal(m.command(['breakerTool', 0]), false)
  m.advance(1)
  assert.equal(m.breaker, 1)
  assert.equal(m.operateGround(), false)
})

test('面板预查闭锁和自动拆卸不会改变当前动作、连接件或提示', () => {
  const m = new Motion()
  assert.match(m.previewBlock(model => model.operateGround()), /手柄/)
  assert.equal(m.blockedReason, '')
  for (const key of supported) {
    assert.ok(m.command([key, 1]), m.blockedReason)
    for(let i=0;i<180;i++) m.advance(1/60)
  }
  const before = structuredClone(m)
  assert.equal(m.previewBlock(model => model.moveFreeCart()), '')
  assert.deepEqual(structuredClone(m), before)
})
