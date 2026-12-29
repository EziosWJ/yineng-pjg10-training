import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Motion } from '../src/motion.ts'
import { doorProgress } from '../src/door-guide.ts'
import { doorGoal, manualControls } from '../src/devices/pjg-10/operations.ts'
import { advanceSession } from '#engine/app/session.ts'

test('面板预检、手动开门和引导使用同一目标，重复到位不会反向关门', () => {
  const motion = new Motion()
  assert.ok(motion.command(['topRod', 1]))
  motion.advance(1)
  assert.equal(motion.service.topRod, 0.45)
  assert.ok(motion.command(['topRod', 0]))
  motion.advance(1)
  assert.equal(motion.service.topRod, 0)
})

test('操作中复原并进入教学，残留手势不修改新的设备状态', () => {
  const m = new Motion()
  let active = false
  const { dispatch, preview } = manualControls(m, () => active)
  assert.match(preview('ground'), /手柄/)
  assert.ok(dispatch('accessory', 'groundTool'))
  m.advance(0.01)
  m.reset()
  active = true
  assert.equal(dispatch('accessory', 'groundTool'), false)
  assert.equal(dispatch('press', 'upper'), false)
  assert.equal(dispatch('slide', 'core', 1), false)
  m.advance(5)
  assert.deepEqual(m, new Motion())
})

test('同一帧只有一个时间来源，暂停和教学结束不向自由模式补跳', () => {
  const playback = { active: true, playing: false }
  const log = []
  const step = () =>
    advanceSession(
      1,
      playback,
      (dt) => {
        log.push(['lesson', dt])
        playback.active = playback.playing = false
      },
      (dt) => log.push(['free', dt]),
    )
  step()
  assert.deepEqual(log, [])
  playback.playing = true
  step()
  assert.deepEqual(log, [['lesson', 0.15]])
  step()
  assert.deepEqual(log[1], ['free', 1])
})
