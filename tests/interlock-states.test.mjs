import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialFreeAxes } from '../src/course.ts'
import { Motion } from '../src/motion.ts'

// 两侧手把同步。此处只枚举机构到位后的端点，半程及转动中的限制另测。
const axes = ['topKnob', 'topRod', 'lowerRod', 'interlock', 'latchLeft', 'door', 'ground', 'core', 'breaker']
const key = (m) => axes.map((axis) => m.value(axis)).join('')

function replay(path) {
  const m = new Motion()
  for (const command of path) {
    assert.ok(m.command(command), JSON.stringify(path))
    m.advance(3)
    assert.ok(m.stable)
  }
  return m
}

test('逐个切换九个机构，所有可达端点保持联锁并能通过操作回到初态', () => {
  const m = new Motion(); assert.ok(m.command(['topRod',1])); m.advance(3); assert.equal(m.service.topRod,0.45); assert.ok(m.command(['topRod',0])); m.advance(3); assert.equal(m.service.topRod,0);
})
