import { exerciseFor } from '#engine/platform/teaching/course.ts'
import { fullCourse } from '../../player.ts'

const door = fullCourse.chapters.find((c) => c.id === '01')!
export const doorCourse = {
  id: 'pjg-door',
  chapters: [door],
  exercises: Object.fromEntries(door.steps.map(({ id }) => [id, exerciseFor(fullCourse.exercises, id)])),
}
