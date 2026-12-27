import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeStages } from '../src/course.ts'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'

test('自由阶段可打断运动、跨阶段切换并继续受联锁约束', () => {
  const m = new Motion()
  const player = new Player(m, new Set(), [])
  function jump(label) {
    player.reset('free', freeStages.find((stage) => stage.label === label).axes)
    assert.equal(player.active, false)
    assert.ok(m.stable)
  }
  jump('前门已打开')
  assert.equal(m.door, 1)
  assert.equal(m.service.rack, 0)
  jump('检修架已放下')
  assert.equal(m.service.legs, 1)
  assert.equal(m.command(['outside', 1]), false)
  jump('小车可抽出')
  assert.ok(m.command(['outside', 1]))
  m.advance(0.2)
  assert.ok(m.service.outside > 0 && m.service.outside < 1)
  jump('断路器已合闸')
  assert.equal(m.service.outside, 0)
  assert.equal(m.breaker, 1)
  assert.equal(m.toggleCore(), false)
  assert.ok(m.toggleBreaker())
  jump('小车已抽出')
  assert.equal(m.service.outside, 1)
  assert.ok(m.command(['outside', 0]))
  jump('工作位待合闸')
  assert.ok(m.toggleBreaker())
  jump('初始状态')
  const expected = new Motion().snapshot()
  expected.service.topKnob = 1
  expected.secondaryPowered = false
  assert.deepEqual(m.snapshot(), expected)
})
