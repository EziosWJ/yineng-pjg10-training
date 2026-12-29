import assert from 'node:assert/strict'
import test from 'node:test'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'
import { freeStages } from '../src/course.ts'
import { manualControls } from '../src/devices/pjg-10/operations.ts'
import { riskDetail } from '../src/devices/pjg-10/safety.ts'

function setup() {
  const m = new Motion()
  const p = new Player(m, new Set(), [])
  p.reset('free', freeStages.find((s) => s.label === '前门已打开').axes)
  return { m, p, ...manualControls(m, () => p.active) }
}

test('开门摇进和摇出仅在工作端点上电，进线危险优先，合闸和检修仍受限', () => {
  const { m, p, dispatch, preview } = setup()
  assert.equal(m.command(['core', 1]), false)
  assert.equal(preview('core'), '')
  assert.equal(riskDetail(m, false), '')
  assert.match(riskDetail(m, true), /高压进线带电/)
  assert.ok(dispatch('core'))
  assert.match(riskDetail(m, false), /推进/)
  assert.equal(m.toggle(), false)
  m.advance(0.8)
  assert.ok(m.core > 0 && m.core < 1)
  assert.equal(m.core, m.crank)
  assert.equal(p.secondaryVisible, false)
  m.advance(1)
  assert.ok(m.snapshot().secondaryPowered)
  assert.equal(p.secondaryVisible, false)
  assert.match(riskDetail(m, false), /低压回路已通电/)
  assert.match(riskDetail(m, true), /均带电/)
  assert.equal(p.currentVisible, false)
  assert.equal(m.setInterlock(1), false)
  assert.equal(m.setBreaker(1), false)
  assert.equal(m.setGround(0), false)
  assert.equal(m.command(['rack', 1]), false)
  assert.equal(m.toggle(), false)
  assert.ok(dispatch('core'))
  assert.equal(p.secondaryVisible, false)
  assert.match(riskDetail(m, false), /退出/)
  m.advance(2)
  assert.equal(riskDetail(m, false), '')
  assert.ok(m.toggle())
  assert.equal(dispatch('core'), false)
})

test('自由观察摇把和滑杆同步，展轨、接地、教学中不允许带车推进', () => {
  const { m, p, dispatch } = setup()
  assert.ok(dispatch('slide', 'core', 0.7))
  assert.equal(m.secondaryPower, '未上电')
  assert.ok(dispatch('turn', 0.3, 1))
  assert.equal(m.secondaryPower, '已上电')
  assert.ok(dispatch('turn', -1, 1))
  assert.ok(m.command(['rack', 1]))
  for (const seconds of [0, 2]) {
    m.advance(seconds)
    assert.equal(dispatch('core'), false)
    assert.equal(dispatch('turn', 1, 1), false)
    assert.equal(m.core, 0)
  }
  assert.ok(m.command(['rack', 0]))
  m.advance(2)
  assert.ok(m.setGround(0))
  assert.equal(dispatch('core'), false)
  m.advance(2)
  assert.equal(dispatch('slide', 'core', 1), false)
  p.reset('catalog')
  assert.equal(dispatch('core'), false)
  assert.equal(riskDetail(m, true), '')
})
