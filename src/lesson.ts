import { exerciseFor } from '#engine/platform/teaching/course.ts'
import type { Chapter } from './course'
import type { Player } from './player'
import { readPreference, savePreference } from './preferences'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => el(id) as HTMLButtonElement
type Actions = {
  startStep: () => void
  freeze: () => void
  resume: () => void
  emphasize: () => void
  pick: (event: PointerEvent) => string | undefined
}

export function lessonPanel(
  player: Player,
  canvas: HTMLCanvasElement,
  compact: MediaQueryList,
  actions: Actions,
) {
  const { chapters: course, exercises } = player.course
  const chapters = el('chapters')
  const catalog = button('catalog')
  const play = button('play')
  const onward = button('continue-lesson')
  const selector = el('step-select') as HTMLSelectElement
  const speed = el('speed') as HTMLSelectElement
  const savedSpeed = readPreference('lesson.speed')
  let playbackRate = savedSpeed === '0.5' || savedSpeed === '1.5' ? Number(savedSpeed) : 1
  const secondary = el('secondary')
  const timeline = el('timeline') as HTMLProgressElement
  const choices = el('answers').querySelectorAll('button')
  const steps = course.flatMap((chapter) => chapter.steps)
  const details = course.map((chapter) => {
    const b = document.createElement('button')
    const id = document.createElement('b')
    const status = document.createElement('small')
    id.textContent = chapter.id
    b.append(id, chapter.title, status)
    b.onclick = () => select(chapter)
    el('lessons').append(b)
    return { b, status, chapter, tasks: chapter.steps.filter((s) => exerciseFor(exercises, s.id)) }
  })
  let current: Chapter | undefined
  let press: { id: number; x: number; y: number } | undefined

  function select(chapter: Chapter) {
    player.select(chapter)
    actions.startStep()
    if (compact.matches) play.focus({ preventScroll: true })
  }
  function menu(open: boolean) {
    const overlay = open && compact.matches && player.state !== 'catalog'
    chapters.hidden = !open
    catalog.setAttribute('aria-expanded', String(open))
    el('lesson-close').hidden = el('lesson-shade').hidden = !overlay
    el('playback').inert = overlay
    canvas.inert = overlay
    if (overlay) {
      const active = chapters.querySelector<HTMLButtonElement>('button[aria-current="true"]')
      active?.focus()
    }
  }
  function closeMenu() {
    if (el('lesson-shade').hidden) return false
    menu(false)
    catalog.focus()
    return true
  }
  function layout() {
    press = undefined
    const showing = player.active && player.state !== 'catalog'
    catalog.hidden = !showing
    menu(player.active && (!showing || !compact.matches))
    el('playback').hidden = !showing
    if (!showing) {
      el('lesson-return').hidden = true
      canvas.classList.remove('picking')
    }
    player.rate = playbackRate
    speed.value = String(playbackRate)
    if (player.state === 'catalog') render()
  }
  function modes(enable: boolean) {
    const resume = !enable && player.waiting && el('lesson-shade').hidden
    player.setPractice(enable)
    actions.emphasize()
    if (resume) actions.resume()
    else render()
  }
  function updateList() {
    const { practice, chapter } = player
    button('auto-lesson').setAttribute('aria-pressed', String(!practice))
    for (const id of ['practice-lesson', 'lesson-switch'])
      button(id).setAttribute('aria-pressed', String(practice))
    el('lesson-total').textContent = course.length + ' 章 · ' + steps.length + ' 步'
    el('lesson-intro').textContent = practice
      ? '在关键步骤点选模型，或选择答案。'
      : '任选一章连续播放，章末停留。'
    for (const { b, status, chapter: item, tasks } of details) {
      const group = practice ? tasks : item.steps
      const done = group.filter((step) => (practice ? player.practised : player.seen).has(step.id)).length
      const count = group.length
      const unit = practice ? '题' : '步'
      const selected = item === chapter && player.state !== 'catalog'
      if (selected && b.getAttribute('aria-current') !== 'true' && !compact.matches)
        b.scrollIntoView({ block: 'nearest' })
      b.setAttribute('aria-current', String(selected))
      b.classList.toggle('complete', done === count)
      status.textContent = done === count ? '✓' : done ? done + '/' + count : count + ' ' + unit
      b.title = item.title + ' · ' + (practice ? '已跟练 ' : '已播放 ') + done + ' / ' + count + ' ' + unit
      b.setAttribute('aria-label', item.id + ' ' + b.title)
    }
  }
  function updateTime() {
    timeline.value = player.error ? 0 : player.progress
    const status = player.secondaryStatus
    if (secondary.textContent === status) return
    secondary.textContent = status
    secondary.hidden = !status
    secondary.classList.toggle('energized', status === '已上电')
  }
  function caption() {
    const { error, question, waiting, playing, result, step } = player
    if (error) return '请选择其他章节或返回自由观察'
    if (!question) {
      const exercise = exerciseFor(exercises, step.id)
      if (result === 'watched' && exercise)
        return '答案是' + exercise.choices[exercise.correct] + '。' + step.caption
      return (result === 'answered' ? '选对了。' : '') + step.caption
    }
    if (result === 'retry') return '再试一次。' + question.hint
    if (!waiting) return playing ? '镜头就位后作答' : '点继续，镜头就位后作答'
    return question.targets ? '点选模型中的部件，或选择下面的答案。' : '观察画面，选择下面的答案。'
  }
  function render() {
    const { state, chapter, playing, waiting, question, index, error, result } = player
    if (!player.active) return
    updateList()
    if (state === 'catalog') return
    const ended = state === 'ended'
    const next = player.nextChapter
    if (current !== chapter) {
      current = chapter
      selector.replaceChildren(...chapter.steps.map((step, i) => new Option(i + 1 + '　' + step.title)))
    }
    selector.disabled = !!error
    selector.selectedIndex = index
    el('step-count').textContent = index + 1 + ' / ' + chapter.steps.length
    el('lesson-current').textContent = chapter.id + '　' + chapter.title
    el('playback').dataset.state = state
    el('playback').dataset.result = result ?? ''
    button('prev').disabled = !!error || !index
    button('next').disabled = !!error || index === chapter.steps.length - 1
    button('repeat').disabled = !!error
    play.disabled = !!error || ended
    play.textContent = waiting ? '看演示' : playing ? '暂停' : ended ? '已结束' : '继续'
    play.hidden = ended && !!next
    onward.hidden = !play.hidden
    if (next) onward.title = '下一章 · ' + next.title
    el('step').textContent = error || question?.question || player.step.title
    el('caption-text').textContent = caption()
    el('answers').hidden = !question
    if (question) {
      choices.forEach((button, i) => {
        button.textContent = question.choices[i]
        button.disabled = !waiting
      })
    }
    canvas.classList.toggle('picking', waiting && !!question?.targets)
    el('note').hidden = !!question
    el('note').textContent = [
      ended ? '本章结束' : '',
      player.step?.replay ? '换角度回看' : '',
      chapter.illustration,
      player.step?.cues[player.sub]?.isolate ? '局部剖视' : '',
      '仅供教学',
    ]
      .filter(Boolean)
      .join(' · ')
    updateTime()
  }

  function answer(choice: number | string) {
    if (!player.waiting) return
    if (player.answer(choice)) actions.resume()
    else render()
    actions.emphasize()
  }
  choices.forEach((button, i) => (button.onclick = () => answer(i)))
  canvas.addEventListener('pointerdown', (e) => {
    press =
      player.waiting && player.question?.targets && e.isPrimary && e.button === 0
        ? { id: e.pointerId, x: e.clientX, y: e.clientY }
        : undefined
  })
  canvas.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press = undefined
  })
  canvas.addEventListener('pointercancel', () => (press = undefined))
  canvas.addEventListener('pointerup', (e) => {
    if (!press || press.id !== e.pointerId) return
    press = undefined
    const target = actions.pick(e)
    if (target) answer(target)
  })

  catalog.setAttribute('aria-controls', 'chapters')
  catalog.onclick = () => {
    if (closeMenu()) return
    actions.freeze()
    menu(true)
  }
  el('lesson-shade').onclick = el('lesson-close').onclick = closeMenu
  button('auto-lesson').onclick = () => modes(false)
  button('practice-lesson').onclick = () => modes(true)
  button('lesson-switch').onclick = () => modes(!player.practice)
  play.onclick = () => {
    if (player.playing) actions.freeze()
    else {
      if (player.waiting) {
        player.watch()
        actions.emphasize()
      }
      actions.resume()
    }
  }
  function jump(index: number) {
    player.seek(index)
    actions.startStep()
  }
  selector.onchange = () => jump(selector.selectedIndex)
  button('prev').onclick = () => jump(player.index - 1)
  button('next').onclick = () => jump(player.index + 1)
  button('repeat').onclick = () => {
    player.seek(player.index, true, true)
    actions.startStep()
  }
  button('restart').onclick = () => select(player.chapter)
  onward.onclick = () => {
    if (player.nextChapter) select(player.nextChapter)
  }
  speed.onchange = () => {
    player.rate = playbackRate = Number(speed.value)
    savePreference('lesson.speed', speed.value)
  }
  return { layout, render, updateTime, closeMenu }
}
