import test from 'node:test'
import assert from 'node:assert/strict'
import { fullCourse, Player } from '../src/player.ts'
import { Motion } from '../src/motion.ts'
import { doorCourse } from '../src/devices/pjg-10/door-course.ts'
import { CoursePlayer } from '#engine/platform/teaching/player.ts'

const { chapters, exercises } = fullCourse
const available = new Set(
  chapters.flatMap((c) =>
    c.steps.flatMap((s) => s.cues.flatMap((q) => [...q.highlight, ...(q.isolate ?? [])])),
  ),
)
const load = (content) => new Player(new Motion(), available, content)

test('PJG 交付课程保留章节顺序、步骤编号、镜头与题量', () => {
  assert.deepEqual(
    chapters.map((c) => c.id),
    ['01', '02', '03', '04', '04A', '04B', '05', '06', '07', '08'],
  )
  for (const c of chapters) c.steps.forEach((step, i) => assert.equal(step.id, c.id + '.' + (i + 1)))
  const steps = chapters.flatMap((c) => c.steps)
  assert.equal(steps.length, 52)
  assert.equal(steps.flatMap((s) => s.cues).length, 83)
  assert.equal(Object.keys(exercises).length, 21)
})

test('单章、倒序课程使用各自目录，预检不干扰当前设备', () => {
  for (const content of [doorCourse, { ...fullCourse, id: 'reordered', chapters: chapters.toReversed() }]) {
    const m = new Motion()
    assert.ok(m.command(['ground', 1]))
    m.advance(0.1)
    const snapshot = m.snapshot()
    const p = new Player(m, available, content)
    assert.deepEqual(m.snapshot(), snapshot)
    assert.equal(p.problems.size, 0)
    assert.equal(p.chapter, content.chapters[0])
    for (const [i, c] of content.chapters.entries()) {
      p.select(c)
      p.tick(180)
      assert.equal(p.state, 'ended', p.error)
      assert.equal(p.nextChapter, content.chapters[i + 1])
    }
  }
})

test('相同步骤在两门课程中使用独立题目、答案和进度', () => {
  const alternate = {
    ...doorCourse,
    id: 'other',
    exercises: {
      '01.1': {
        question: '动作结束时小车在哪里？',
        choices: ['隔离位', '工作位', '柜外'],
        correct: 0,
        hint: '看车轮位置',
      },
    },
  }
  const a = load(doorCourse)
  const b = load(alternate)
  for (const p of [a, b]) {
    p.setPractice(true)
    p.select(p.chapter)
    p.tick(1)
    assert.ok(p.waiting)
  }
  assert.notEqual(a.question.question, b.question.question)
  assert.equal(a.answer(0), false)
  assert.equal(b.answer(0), true)
  b.tick(180)
  assert.equal(b.state, 'ended')
  assert.deepEqual([...b.practised], ['01.1'])
  assert.equal(a.practised.size + a.seen.size, 0)
})

test('课程预检标明重复的章节和步骤、部件缺失、无法达到的终态', () => {
  const c = chapters[0]
  const cases = [
    [{ chapters: [c, c] }, /章节标识/],
    [{ chapters: [{ ...c, steps: [c.steps[0], c.steps[0]] }] }, /步骤标识/],
    [{ exercises: { '01.1': { ...exercises['01.1'], targets: ['absent'] } } }, /01\.1.*absent/],
    [{ chapters: [{ ...c, final: [] }] }, /终态/],
  ]
  for (const [overrides, reason] of cases) {
    const p = load({ ...doorCourse, ...overrides })
    p.select(p.chapter)
    assert.equal(p.state, 'error')
    assert.match(p.error, reason)
  }
})

test('改章节标识后仍按分镜显示主回路、低压、检修与跟随镜头', () => {
  for (const index of [4, 5, 7, 8, 9]) {
    const original = load(fullCourse)
    const renamed = load({ ...fullCourse, id: 'rename', chapters: [{ ...chapters[index], id: 'new' }] })
    original.select(chapters[index])
    renamed.select(renamed.chapter)
    while (original.playing) {
      original.tick(0.1)
      renamed.tick(0.1)
      for (const field of ['currentVisible', 'secondaryStatus', 'secondaryVisible', 'serviceVisible', 'to'])
        assert.deepEqual(renamed[field], original[field], field)
    }
    assert.equal(renamed.state, 'ended', renamed.error)
  }
})

test('共享播放流程可用独立的设备状态、动作与完成判定', () => {
  const camera = [0, 0, 0, 0, 0, 1, 1]
  const chapter = {
    id: 'light',
    initial: false,
    steps: [
      {
        id: 'light-on',
        title: '点亮',
        caption: '观察指示灯',
        hold: 1,
        cues: [{ camera, highlight: ['lamp'], value: true }],
      },
    ],
  }
  const device = {
    home: camera,
    create: () => ({ on: false }),
    preset: (m, on = false) => {
      m.on = on
    },
    beforeStep: () => {},
    start: (m, q) => {
      m.goal = q.value
    },
    advance: (m) => {
      m.on = m.goal
    },
    complete: (m, q) => m.on === q.value,
    settle: (m, q) => {
      m.on = q.value
    },
    checkFinal: (m) => assert.ok(m.on),
    camera: (_m, q) => q.camera,
  }
  const p = new CoursePlayer(
    device.create(),
    new Set(['lamp']),
    { id: 'lamp', chapters: [chapter], exercises: {} },
    device,
  )
  assert.equal(p.problems.size, 0)
  assert.equal(p.motion.on, false)
  p.select(chapter)
  p.tick(3)
  assert.equal(p.state, 'ended', p.error)
  assert.equal(p.motion.on, true)
})

test('与原型属性同名的步骤只使用题库自有题目', () => {
  for (const id of ['constructor', '__proto__', 'toString']) {
    const chapter = structuredClone(doorCourse.chapters[0])
    chapter.steps[0].id = id
    const task = exercises['01.1']
    for (const bank of [{}, Object.create({ [id]: { ...task, targets: ['absent'] } }), { [id]: task }]) {
      const p = load({ ...doorCourse, chapters: [chapter], exercises: bank })
      assert.equal(p.problems.size, 0)
      p.setPractice(true)
      p.select(chapter)
      p.tick(180)
      if (Object.hasOwn(bank, id)) {
        assert.equal(p.question, task)
        assert.ok(p.answer(task.correct))
        p.tick(180)
      }
      assert.equal(p.state, 'ended', id)
      assert.ok(p.seen.has(id))
    }
  }
})
