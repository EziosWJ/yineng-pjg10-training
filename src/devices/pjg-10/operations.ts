import { type Motion, type ButtonId, type Accessory, type doorLocks } from '../../motion.ts'

type DoorAxis = 'door' | 'latchLeft' | 'latchRight' | 'interlock' | (typeof doorLocks)[number]
export type DoorGoal = { axis: DoorAxis; value: 0 | 1 }

// Manual operation has tool and hold requirements that a preset cannot express.
export type Operation =
  | ['door', DoorGoal]
  | ['accessory', Exclude<Accessory, 'outside'>]
  | ['ground', 1?]
  | ['close' | 'stop' | 'core' | 'releaseTrip' | 'cancelPresses']
  | ['cart', number?]
  | ['turn', number, number]
  | ['slide', 'ground' | 'core', number]
  | ['press', ButtonId | null]

export function operate(m: Motion, op: Operation): boolean {
  switch (op[0]) {
    case 'door':
      return m.command([op[1].axis, op[1].value])
    case 'accessory':
      return m.command([op[1], m.service[op[1]] ? 0 : 1])
    case 'ground':
      return m.operateGround(op[1])
    case 'close':
      return m.manualClose()
    case 'stop':
      return m.manualStop()
    case 'core':
      return m.toggleCore()
    case 'cart':
      return m.moveFreeCart(op[1])
    case 'turn':
      return m.turn(op[1], op[2])
    case 'slide':
      return m.slide(op[1], op[2])
    case 'press':
      m.pressButton(op[1])
      return !m.blockedReason
    case 'releaseTrip':
      m.setTrip(false)
      return true
    case 'cancelPresses':
      m.cancelPresses()
      return true
  }
}

export function doorGoal(m: Motion, axis: DoorAxis): DoorGoal {
  const target =
    axis === 'door'
      ? m.target
      : axis === 'latchLeft' || axis === 'latchRight'
        ? m.latchLeftTarget
        : axis === 'interlock'
          ? m.interlockTarget
          : m.service[axis]
  return { axis, value: target ? 0 : 1 }
}

export function manualControls(motion: Motion, teaching: () => boolean) {
  return {
    preview: (...op: Operation) => motion.previewBlock((copy) => operate(copy, op)),
    dispatch: (...op: Operation) => !teaching() && operate(motion, op),
  }
}
