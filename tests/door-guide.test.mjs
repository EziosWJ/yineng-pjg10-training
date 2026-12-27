import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'
import { initialFreeAxes } from '../src/course.ts'
import { doorProgress } from '../src/door-guide.ts'

test('引导从初始、带电和部分解锁姿态走到开门，每步符合联锁', () => {
  for (const [axes, total] of [
    [initialFreeAxes, 4],
    [[], 5],
    [['lowerRod', 'topKnob'], 3],
    [['ground', 'interlock'], 6],
  ]) {
    const motion = new Motion()
    new Player(motion, new Set(), []).reset('free', axes)
    let plan = doorProgress(motion, [])
    assert.equal(plan.steps.length, total)
    for (let i = 1; i <= total; i++) {
      const { current, steps, index } = plan
      assert.equal(index, i)
      assert.ok(motion.command([current.axis, current.value]), current.label)
      motion.advance(5)
      plan = doorProgress(motion, steps)
    }
    assert.equal(motion.door, 1)
    assert.equal(plan.current, undefined)
  }
})

test('重新锁上旋钮会补回解锁步骤', () => {
  const motion = new Motion()
  new Player(motion, new Set(), []).reset('free', initialFreeAxes)
  const start = doorProgress(motion, [])
  for (const command of [
    ['lowerRod', 1],
    ['topKnob', 0],
  ]) {
    assert.ok(motion.command(command))
    motion.advance(5)
  }
  const next = doorProgress(motion, start.steps)
  assert.equal(next.current.axis, 'topKnob')
  assert.equal(next.index, 2)
  assert.equal(next.steps.length, 5)
})
