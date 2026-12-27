import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Motion } from '../src/motion.ts'

function prepare(position) {
  const m = new Motion()
  assert.ok(m.setGround(1))
  m.advance(2)
  assert.ok(m.setCore(position))
  m.advance(2)
  assert.ok(m.setInterlock(1))
  m.advance(2)
  return m
}

function expectBlocked(m, reason) {
  assert.equal(m.toggleBreaker(), false)
  assert.match(m.blockedReason, reason)
  assert.equal(m.breakerTarget, 0)
  assert.equal(m.setBreaker(0), true)
}

for (const lockFirst of [false, true]) {
  test(`半程禁止合闸（${lockFirst ? '先运行闭锁' : '先调行程'}）`, () => {
    const m = prepare(lockFirst ? 0 : 0.5)
    if (lockFirst) {
      assert.ok(m.setCore(0.5))
      m.advance(2)
    }
    assert.equal(m.core, 0.5)
    expectBlocked(m, /本体.*端点/)
  })
}

for (const start of [0, 1]) {
  test(`从行程 ${start * 100}% 发出移动命令即禁止合闸，仅插入到位后恢复`, () => {
    const m = prepare(start)
    assert.ok(m.setCore(1 - start))
    assert.equal(m.core, start)
    expectBlocked(m, /本体.*移动/)
    m.advance(0.3)
    assert.ok(m.core > 0 && m.core < 1)
    expectBlocked(m, /本体.*移动/)
    m.advance(2)
    assert.equal(m.core, 1 - start)
    if (start === 1) return expectBlocked(m, /插入端点/)
    assert.ok(m.toggleBreaker())
    m.advance(1)
    assert.equal(m.breaker, 1)
    m.setTrip(true)
    m.advance(1)
    assert.equal(m.breaker, 0)
  })
}
