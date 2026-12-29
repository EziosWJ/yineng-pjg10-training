import { course, type Chapter } from './course.ts'
import { exercises } from './exercises.ts'
import type { Motion } from './motion.ts'
import type { Course } from '#engine/platform/teaching/course.ts'
import { CoursePlayer } from '#engine/platform/teaching/player.ts'
import { teaching } from './devices/pjg-10/teaching.ts'

export const fullCourse: Course<Chapter> = { id: 'pjg-full', chapters: course, exercises }

export class Player extends CoursePlayer<Motion, Chapter> {
  constructor(m: Motion, available: Set<string>, content: Course<Chapter> | Chapter[] = fullCourse) {
    const selected = Array.isArray(content) ? { ...fullCourse, chapters: content } : content
    super(m, available, selected, teaching)
  }
  get serviceVisible() {
    return !this.active
      ? !!this.motion.service.rack
      : !this.error && this.state !== 'catalog' && this.chapter.effect === 'service'
  }
  get secondaryStatus() {
    if (
      this.chapter?.effect !== 'secondary' ||
      !['playing', 'waiting', 'paused', 'ended'].includes(this.state)
    )
      return ''
    return this.step.cues.some((c) => c.highlight.includes('topKnob'))
      ? this.motion.secondaryPower
      : '走线示意'
  }
  get secondaryVisible() {
    return this.motion.secondaryFlowVisible && (this.state === 'free' || this.secondaryStatus === '已上电')
  }
  get currentVisible() {
    const m = this.motion
    return (
      (!this.active ||
        ((this.playing || this.waiting || this.state === 'paused') && this.chapter.effect === 'primary')) &&
      m.ground === 1 &&
      m.core === 1 &&
      m.interlock === 1 &&
      m.breaker === 1 &&
      m.breakerTarget === 1
    )
  }
}
