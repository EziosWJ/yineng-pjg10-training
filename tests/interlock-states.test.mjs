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
  const initial = initialFreeAxes.map((axis) => [axis, 1])
  const start = key(replay(initial))
  const paths = new Map([[start, initial]])
  const predecessors = new Map()
  // 迭代过程中新增的姿态也会被访问。用真实指令重放，避免直接设置位置绕过联锁。
  for (const [id, path] of paths) {
    const m = replay(path)
    const { topKnob, topRod, lowerRod } = m.service
    assert.equal(m.secondaryPower, m.core && !topKnob ? '已上电' : '未上电', id)
    if (topRod) assert.ok(topKnob, id)
    if (m.interlock) assert.ok(!lowerRod && m.ground, id)
    if (m.core) assert.ok(!lowerRod && !topRod && m.ground && !m.door, id)
    if (m.breaker) assert.ok(m.core && m.interlock && m.ground, id)
    if (m.latchLeft) assert.ok(topRod && lowerRod, id)
    if (m.door) assert.ok(m.latchLeft && !m.core && !m.interlock, id)

    for (const axis of axes) {
      const next = replay(path)
      const command = [axis, 1 - m.value(axis)]
      const accepted = next.command(command)
      if (axis === 'interlock' && !m.interlock) assert.equal(accepted, !!m.ground && !m.door && !lowerRod, id)
      if (!accepted) continue
      next.advance(3)
      const target = key(next)
      if (!paths.has(target)) paths.set(target, [...path, command])
      if (!predecessors.has(target)) predecessors.set(target, [])
      predecessors.get(target).push(id)
    }
  }
  const canReturn = new Set([start])
  for (const id of canReturn) {
    for (const source of predecessors.get(id) ?? []) canReturn.add(source)
  }
  for (const [id, path] of paths) assert.ok(canReturn.has(id), JSON.stringify(path))
})
