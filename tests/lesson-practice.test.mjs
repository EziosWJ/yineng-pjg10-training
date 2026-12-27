import { exerciseFor } from '#engine/platform/teaching/course.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { course } from '../src/course.ts'
import { exercises } from '../src/exercises.ts'
import { Motion } from '../src/motion.ts'
import { Player } from '../src/player.ts'

const steps = course.flatMap((chapter) => chapter.steps)
const available = new Set(
  steps.flatMap((step) => step.cues.flatMap((cue) => [...cue.highlight, ...(cue.isolate ?? [])])),
)
function practice() {
  const p = new Player(new Motion(), available)
  assert.equal(p.problems.size, 0)
  p.setPractice(true)
  return p
}

test('互动题绑定当前真实步骤，每章均可练习且每个题目只有一个选项答案', () => {
  for (const chapter of course)
    assert.ok(
      chapter.steps.some((s) => exerciseFor(exercises, s.id)),
      chapter.id,
    )
  for (const [id, exercise] of Object.entries(exercises)) {
    assert.ok(
      steps.some((step) => step.id === id),
      id,
    )
    assert.equal(new Set(exercise.choices).size, 3, id)
    assert.ok(exercise.choices[exercise.correct] && exercise.question && exercise.hint, id)
    for (const target of exercise.targets ?? []) assert.ok(available.has(target), id + ' ' + target)
  }
})

test('三种倍率下每个互动点等待稳定、答错保留姿态、答对经统一动画到达与自动播放一致的终态', () => {
  for (const rate of [0.5, 1, 1.5]) {
    const p = practice()
    const auto = new Player(new Motion(), available)
    p.rate = rate
    for (const chapter of course) {
      p.select(chapter)
      auto.select(chapter)
      auto.tick(300)
      for (const [index, step] of chapter.steps.entries()) {
        const exercise = exerciseFor(exercises, step.id)
        if (!exercise) continue
        const reference = new Player(new Motion(), available)
        reference.select(chapter)
        reference.seek(index, false)
        p.tick(300)
        assert.equal(p.rate, rate)
        assert.equal(p.state, 'waiting', step.id)
        assert.equal(p.step, step)
        assert.equal(p.cameraFraction, 1)
        assert.equal(p.sub, 0)
        assert.equal(p.question, exercise)
        assert.deepEqual(reference.motion, p.motion)
        const snapshot = p.motion.snapshot()
        const progress = p.progress
        p.pause()
        p.resume()
        p.tick(300)
        assert.equal(p.state, 'waiting')
        if (exercise.targets) assert.deepEqual(p.highlights, [])
        assert.equal(p.answer('fixed'), false)
        assert.equal(p.answer((exercise.correct + 1) % 3), false)
        assert.equal(p.result, 'retry')
        assert.equal(p.state, 'waiting')
        if (exercise.targets) assert.deepEqual(p.highlights, exercise.targets)
        p.tick(300)
        assert.equal(p.progress, progress)
        assert.deepEqual(p.motion.snapshot(), snapshot)
        assert.equal(p.answer((rate === 1 && exercise.targets?.[0]) || exercise.correct), true)
        assert.equal(p.result, 'answered')
        assert.equal(p.answer(exercise.correct), false)
        assert.equal(p.playing, true)
        assert.equal(p.question, undefined)
        assert.deepEqual(p.highlights, p.cue.highlight)
        assert.equal(p.practised.has(step.id), false)
        assert.deepEqual(p.motion.snapshot(), snapshot)
        p.tick(0.01 / rate)
        assert.equal(p.step, step)
        reference.resume()
        while (reference.playing && reference.cameraFraction < 1) reference.tick(0.01)
        assert.deepEqual(p.motion, reference.motion, step.id)
      }
      p.tick(300)
      assert.equal(p.state, 'ended', p.error)
      assert.equal(p.progress, 1)
      assert.deepEqual(p.motion, auto.motion)
    }
    assert.equal(p.seen.size, steps.length)
    assert.equal(p.practised.size, Object.keys(exercises).length)
    assert.equal(auto.seen.size, steps.length)
    assert.equal(auto.practised.size, 0)
  }
})

test('选择看演示、跳步和切章均不误记为跟练完成，单步重做保留题目', () => {
  const p = practice()
  p.select(course[0])
  p.tick(2)
  p.watch()
  assert.equal(p.playing, true)
  assert.equal(p.result, 'watched')
  p.tick(30)
  assert.equal(p.step.id, '01.4')
  assert.deepEqual([...p.seen], ['01.1', '01.2', '01.3'])
  assert.equal(p.practised.size, 0)
  p.seek(5)
  assert.equal(p.playing, true)
  assert.equal(p.result, undefined)
  p.tick(2)
  assert.equal(p.step.id, '01.6')
  assert.ok(p.answer('latch.right'))
  p.tick(0.5)
  p.select(course[1])
  p.tick(2)
  assert.equal(p.step.id, '02.1')
  assert.equal(p.result, undefined)
  assert.equal(p.practised.size, 0)
  p.seek(0, true, true)
  p.tick(300)
  assert.equal(p.waiting, true)
  p.answer(1)
  p.tick(300)
  assert.equal(p.state, 'paused')
  assert.equal(p.motion.door, 0)
  p.seek(0, true, true)
  p.tick(2)
  assert.equal(p.waiting, true)
  assert.equal(p.motion.door, 1)
  assert.deepEqual([...p.practised], ['02.1'])
  p.reset('free')
  assert.equal(p.practice, false)
  assert.equal(p.question, undefined)
  assert.equal(p.answer(1), false)
  p.watch()
  assert.equal(p.state, 'free')
  assert.deepEqual(p.motion, new Motion())
})

test('模式切换、低压状态和三相回路不跨章串联', () => {
  const p = practice()
  p.select(course[4])
  p.seek(1)
  p.tick(2)
  assert.ok(p.waiting && p.currentVisible)
  assert.equal(p.secondaryStatus, '')
  p.setPractice(false)
  assert.equal(p.state, 'paused')
  assert.equal(p.question, undefined)
  p.resume()
  p.tick(60)
  assert.equal(p.state, 'ended')
  assert.equal(p.currentVisible, false)
  p.select(course[5])
  p.seek(4)
  p.setPractice(true)
  p.tick(2)
  assert.equal(p.secondaryStatus, '未上电')
  assert.ok(p.answer('topKnob'))
  p.tick(0.2)
  assert.equal(p.secondaryStatus, '转动中')
  p.tick(2)
  assert.equal(p.secondaryStatus, '已上电')
  assert.ok(!p.currentVisible && p.secondaryVisible)
  p.pause()
  const before = p.progress
  p.tick(120)
  assert.equal(p.progress, before)
  p.resume()
  p.tick(120)
  assert.equal(p.state, 'ended')
  assert.equal(p.secondaryStatus, '未上电')
})

test('跟练选对后仍执行机械联锁，拒绝动作不记完成', () => {
  const p = practice()
  p.select(course[0])
  p.seek(5)
  p.tick(2)
  assert.ok(p.waiting)
  assert.ok(p.motion.command(['topRod', 0]))
  p.motion.advance(2)
  assert.ok(p.answer('latch.left'))
  p.tick(0.2)
  assert.equal(p.state, 'error')
  assert.match(p.error, /01.6/)
  assert.equal(p.practised.size, 0)
  p.select(course[2])
  p.tick(20)
  assert.equal(p.state, 'waiting')
})
