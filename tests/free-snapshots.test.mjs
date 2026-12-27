import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeStages } from '../src/course.ts'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'

test('设备快照分组完整，从任意状态重复载入都能恢复对应姿态', () => {
  const motion = new Motion()
  const player = new Player(motion, new Set(), [])
  const load = (stage) => {
    player.reset('free', stage.axes)
    assert.ok(motion.stable)
    assert.equal(player.active, false)
    return motion.snapshot()
  }
  assert.deepEqual([...new Set(freeStages.map((s) => s.group))], ['基础', '检修', '运行', '低压'])
  assert.equal(new Set(freeStages.map((s) => s.label)).size, 10)
  for (const target of freeStages) {
    const expected = load(target)
    for (const origin of freeStages) {
      load(origin)
      assert.deepEqual(load(target), expected, origin.label + ' → ' + target.label)
    }
  }
})

test('解锁快照保持门关闭，双手把同步到位，可直接开门', () => {
  const motion = new Motion()
  const player = new Player(motion, new Set(), [])
  player.reset('free', freeStages.find((s) => s.label === '前门已解锁').axes)
  assert.equal(motion.door, 0)
  assert.equal(motion.latchLeft, 1)
  assert.equal(motion.latchRight, 1)
  assert.ok(motion.toggle())
})

test('低压快照定位旋钮，保留断路器分闸，可继续手动切换供电示意', () => {
  const motion = new Motion()
  const player = new Player(motion, new Set(), [])
  for (const state of ['已上电', '未上电']) {
    const stage = freeStages.find((s) => s.label === '低压' + state)
    assert.equal(stage.focus, 'knob')
    player.reset('free', stage.axes)
    assert.equal(motion.secondaryPower, state)
    assert.equal(motion.breaker, 0)
    assert.ok(motion.command(['topKnob', state === '已上电' ? 1 : 0]))
    motion.advance(2)
    assert.notEqual(motion.secondaryPower, state)
  }
})
