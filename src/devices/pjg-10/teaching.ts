import type { Chapter, Shot } from '../../course.ts'
import { Motion, type Axis, type Command } from '../../motion.ts'
import type { TeachingDevice } from '#engine/platform/teaching/course.ts'

function issue(m: Motion, commands: Command[]) {
  for (const command of commands)
    if (!m.command(command)) throw Error(m.blockedReason || '机构拒绝动作 ' + command[0])
}
function complete(m: Motion, commands: Command[]) {
  return m.stable && commands.every(([key, v]) => m.value(key) === v)
}
function settle(m: Motion, ...commands: Command[]) {
  issue(m, commands)
  m.advance(10)
  if (!complete(m, commands)) throw Error('机构未到位 ' + commands.map((c) => c[0]))
}
function preset(m: Motion, axes: Axis[]) {
  m.reset()
  m.teachingMode = true
  for (const axis of axes) settle(m, [axis, 1])
}
function checkFinal(m: Motion, c: Chapter) {
  const expected = new Motion()
  preset(expected, c.final)
  if (!m.stable || JSON.stringify(expected.snapshot()) !== JSON.stringify(m.snapshot()))
    throw Error('终态不符')
}

export const teaching: TeachingDevice<Motion, Chapter> = {
  home: [0, 640, 315, 0.56, 0.25, 1, 3.42],
  create: () => { const m = new Motion(); m.teachingMode = true; return m },
  preset: (m, axes = []) => preset(m, axes),
  beforeStep(m, step) {
    if (step.replay) settle(m, [step.replay, 0])
  },
  start: (m, cue) => issue(m, cue.action),
  // Teaching slows mechanical travel to make the movement visible.
  advance: (m, seconds) => m.advance(seconds * 0.4),
  complete: (m, cue) => complete(m, cue.action),
  settle: (m, cue) => settle(m, ...cue.action),
  checkFinal,
  camera(m, q) {
    const s: Shot = [...q.camera]
    const a = m.service
    if (q.action.some(([k]) => k === 'outside')) s[2] += (a.outside - 0.5) * 450
    if (q.action.some(([k]) => k === 'rack')) {
      s[1] += 140 * (1 - a.rack)
      s[2] += 180 * (a.rack - 0.5)
    }
    return s
  },
}
