import assert from 'node:assert/strict'
import test from 'node:test'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'
import { freeStages } from '../src/course.ts'
import { manualControls } from '../src/devices/pjg-10/operations.ts'

function setup() {
  const motion = new Motion()
  const player = new Player(motion, new Set(), [])
  player.reset('free', freeStages.find((stage) => stage.label === '前门已打开').axes)
  const controls = manualControls(motion, () => player.active)
  return { motion, player, controls }
}

test('低压流光仅在小车接入、旋钮关闭且未合闸时显示', () => {
  const { motion, player, controls } = setup()
  assert.ok(controls.dispatch('core'))
  motion.advance(2)
  assert.equal(motion.secondaryPower, '已上电')
  assert.equal(motion.service.topKnob, 1)
  assert.equal(player.secondaryVisible, false)

  for (const [label, visible] of [
    ['低压未上电', false],
    ['低压已上电', true],
    ['断路器已合闸', false],
  ]) {
    player.reset('free', freeStages.find((stage) => stage.label === label).axes)
    assert.equal(player.secondaryVisible, visible, label)
  }
  assert.equal(motion.snapshot().secondaryPowered, true)
})
