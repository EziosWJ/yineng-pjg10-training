import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Motion } from '../src/motion.ts'

test('从发出合闸指令到分闸完成，本体点选、按钮和行程滑杆均被闭锁', () => {
  const motion = new Motion()
  motion.reset()
  assert.equal(motion.setGround(1), true)
  motion.advance(2)
  assert.equal(motion.setCore(1), true)
  motion.advance(2)
  assert.equal(motion.setInterlock(1), true)
  motion.advance(2)
  assert.equal(motion.setBreaker(1), true)

  function checkLocked() {
    assert.equal(motion.turn(Math.PI, 6 * Math.PI), false)
    assert.match(motion.blockedReason, /断路器.*分闸/)
    assert.equal(motion.crank, 1)
    assert.equal(motion.toggleCore(), false)
    assert.match(motion.blockedReason, /断路器.*分闸/)
    assert.equal(motion.coreTarget, 1)
    for (const target of [0, 0.01, 0.5, 0.99, 1]) {
      assert.equal(motion.setCore(target), false)
      assert.match(motion.blockedReason, /断路器.*分闸/)
      assert.equal(motion.coreTarget, 1)
      assert.equal(motion.core, 1)
    }
  }

  checkLocked()
  motion.advance(0.2)
  checkLocked()
  motion.advance(1)
  assert.equal(motion.breaker, 1)
  checkLocked()
  assert.equal(motion.setBreaker(0), true)
  motion.advance(0.39999)
  assert.ok(motion.breaker > 0)
  checkLocked()
  motion.advance(1)
  assert.equal(motion.breaker, 0)
  assert.equal(motion.setCore(0.5), true)
  assert.equal(motion.blockedReason, '')
  motion.advance(2)
  assert.equal(motion.core, 0.5)
  assert.equal(motion.toggleCore(), true)
  motion.advance(2)
  assert.equal(motion.core, 1)
  assert.equal(motion.toggleCore(), true)
  motion.advance(2)
  assert.equal(motion.core, 0)
})

const range = 6 * Math.PI
test('接地动作完成后摇进，松手停留，半程换滑杆，端点反转无空程', () => {
  const m = new Motion()
  const check = (p) => assert.deepEqual([m.core, m.coreTarget, m.crank], [p, p, p])
  assert.equal(m.turn(range, range), false)
  assert.match(m.blockedReason, /接地刀闸已合闸，请先分闸/)
  m.setGround(1)
  m.advance(0.71)
  assert.equal(m.turn(range, range), false)
  check(0)
  m.advance(1)
  assert.ok(m.turn(range / 2, range))
  m.advance(10)
  check(0.5)
  m.setCore(0.75)
  m.advance(0.1)
  assert.equal(m.crank, m.core)
  const before = m.core
  assert.equal(m.turn(-range, range), false)
  assert.equal(m.core, before)
  assert.equal(m.coreTarget, 0.75)
  m.advance(1)
  check(0.75)
  m.turn(range * 2, range)
  check(1)
  m.turn(-range / 2, range)
  check(0.5)
  m.turn(-range, range)
  check(0)
  m.turn(range / 2, range)
  check(0.5)
  m.reset()
  check(0)
})

test('开门过程中禁止推进，门全开后允许手动摇进，回到隔离位才可关门', () => {
  const m = new Motion(); m.setGround(1); m.advance(2); assert.ok(m.command(['topRod',1])); m.advance(1); assert.equal(m.service.topRod,0.45); assert.ok(m.command(['topRod',0])); m.advance(1); assert.equal(m.service.topRod,0);
})

test('连续跨角的四分之一圈增量在两端消除浮点尾差，微小真实行程仍闭锁', () => {
  const m = new Motion()
  m.setGround(1)
  m.advance(2)
  for (let i = 0; i < 12; i++) assert.ok(m.turn(Math.PI / 2, range))
  assert.equal(m.core, 1)
  for (let i = 0; i < 12; i++) assert.ok(m.turn(-Math.PI / 2, range))
  assert.equal(m.core, 0)
  assert.ok(m.setGround(0))
  m.setGround(1)
  assert.ok(m.turn(0.000001, range))
  assert.equal(m.setGround(0), false)
})

test('仅解锁顶部电气旋钮不阻挡推进，两根闭锁杆分别提示', () => {
  const m = new Motion(); assert.ok(m.command(['topRod',1])); m.advance(1); assert.equal(m.service.topRod,0.45); assert.match(m.blockedReason,/顶部闭锁杆/); assert.ok(m.command(['topRod',0])); m.advance(1); assert.equal(m.service.topRod,0);
})
