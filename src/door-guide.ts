import type { DoorGoal } from './devices/pjg-10/operations.ts'
import type { Motion } from './motion.ts'
import type { Shot } from './course.ts'

export interface DoorStep extends DoorGoal {
  label: string
  parts: string[]
  shot: Shot
}

const front: Shot = [0, 620, 460, 0, 0.05, 1, 2.65]
export const doorSteps: DoorStep[] = [
  {
    axis: 'interlock',
    value: 0,
    label: '将右侧门联锁转至隔离位',
    parts: ['side.interlock'],
    shot: [353, 580, 431, 1, 0.25, 0.4, 0.72],
  },
  {
    axis: 'lowerRod',
    value: 1,
    label: '点击下部闭锁杆',
    parts: ['side.rod'],
    shot: [353, 580, 431, 1, 0.25, 0.4, 0.85],
  },
  {
    axis: 'topKnob',
    value: 1,
    label: '转动顶部旋钮解锁',
    parts: ['topKnob'],
    shot: [152, 1178, 507, 1, 0.16, 0.12, 0.32],
  },
  {
    axis: 'topRod',
    value: 1,
    label: '点击顶部闭锁杆',
    parts: ['lock'],
    shot: [152, 1178, 554, 1, 0.35, 0.2, 0.48],
  },
  {
    axis: 'latchLeft',
    value: 1,
    label: '点击任一侧手把抬起',
    parts: ['latch.left', 'latch.right'],
    shot: [0, 850, 460, 0, 0.05, 1, 2.65],
  },
  { axis: 'door', value: 1, label: '点击前门打开', parts: ['door.plate'], shot: front },
]

export function doorProgress(motion: Motion, included: DoorStep[]) {
  const pending = doorSteps.filter((step) => motion.value(step.axis) !== step.value)
  const steps = doorSteps.filter((step) => included.includes(step) || pending.includes(step))
  return { steps, current: pending[0], index: steps.length - pending.length + 1 }
}
