import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Motion } from '../src/motion.ts'

const settle = (m, seconds = 1) => m.advance(seconds)

test('双闭锁杆可独立部分转动并在缺口对准后继续入槽', () => {
  const m = new Motion()
  assert.equal(m.command(['topRod', 1]), true)
  settle(m)
  assert.equal(m.service.topRod, 0.45)
  assert.match(m.blockedReason, /顶部闭锁杆挡住/)
  assert.equal(m.command(['topRod', 0]), true)
  settle(m)
  assert.equal(m.service.topRod, 0)
  assert.equal(m.command(['topKnob', 1]), true)
  settle(m)
  assert.equal(m.command(['topRod', 1]), true)
  settle(m)
  assert.equal(m.service.topRod, 1)
})

test('关门在首次接触闭锁杆处停住并可反向恢复', () => {
  const m = new Motion()
  m.service.topRod = m.goals.topRod = 1
  m.door = m.target = 1
  assert.equal(m.command(['door', 0]), true)
  settle(m, 2)
  assert.equal(m.door, 0.08)
  assert.equal(m.target, 0.08)
  assert.match(m.blockedReason, /上部闭锁杆挡住门扇/)
  assert.equal(m.command(['door', 0]), true)
  settle(m)
  assert.equal(m.target, 1)
  assert.equal(m.door, 1)
})
