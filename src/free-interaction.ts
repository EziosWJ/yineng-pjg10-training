import { Ray, Vector3 } from 'three'
import type { Accessory, Motion } from './motion'
import type { Piece } from './assembly'

const operations = {
  groundTool: ['地刀手柄', '装入', '拔出'],
  breakerTool: ['断路器手柄', '装入', '拔出'],
  rack: ['检修外轨', '放平', '收回'],
  screw: ['支架螺丝', '拧下', '固定'],
  legs: ['支腿', '放下', '折叠'],
  boltL: ['左固定螺栓', '拆下', '拧紧'],
  boltR: ['右固定螺栓', '拆下', '拧紧'],
  earthBolt: ['铜带螺丝', '拆下', '装回'],
  strap: ['接地铜带', '移开', '接回'],
  plugA: ['插头 A', '拔出', '插回'],
  plugB: ['插头 B', '拔出', '插回'],
  cables: ['小车线束', '移开', '复位'],
} satisfies Partial<Record<Accessory, string[]>>

export type ServiceKey = keyof typeof operations

export function serviceKey({ tag, joint }: Piece['item']): ServiceKey | undefined {
  if (joint === 'track') return 'rack'
  if (tag === 'screwSeat') return 'screw'
  if (tag && Object.hasOwn(operations, tag)) return tag as ServiceKey
}

export function operationLabel(key: ServiceKey, motion: Motion) {
  const [name, forward, reverse] = operations[key]
  return (motion.service[key] === 1 ? reverse : forward) + name
}

// Tool changes require a deliberate hold. Keyboard and assistive clicks are explicit activations.
export function toolPresses(prompt: () => void) {
  let pending: HTMLButtonElement | undefined
  let timer: number | undefined
  function cancel() {
    clearTimeout(timer)
    pending?.removeAttribute('data-holding')
    pending = undefined
  }
  function bind(button: HTMLButtonElement, act: () => void, needsHold = () => true) {
    let fired = false
    button.onpointerdown = (event) => {
      if (!event.isPrimary || event.button !== 0) return
      cancel()
      fired = false
      if (!needsHold()) return
      pending = button
      button.setAttribute('data-holding', '')
      timer = window.setTimeout(() => {
        cancel()
        if (button.disabled || !button.getClientRects().length || !needsHold()) return
        fired = true
        act()
      }, 550)
    }
    // Touch capture can keep delivering moves to the button without a pointerleave.
    button.onpointermove = (event) => {
      if (pending !== button || !event.isPrimary) return
      const { left, right, top, bottom } = button.getBoundingClientRect()
      const { clientX: x, clientY: y } = event
      if (x < left || x >= right || y < top || y >= bottom) cancel()
    }
    const stop = (event: PointerEvent) => {
      if (event.isPrimary && pending === button) cancel()
    }
    button.onpointerup = button.onpointerleave = button.onpointercancel = button.onlostpointercapture = stop
    button.onclick = (event) => {
      if (event.detail && fired) return
      if (event.detail && needsHold()) prompt()
      else act()
    }
  }
  return { bind, cancel }
}

export function servicePanel(
  panel: HTMLElement,
  motion: Motion,
  act: (key: ServiceKey) => void,
  presses: ReturnType<typeof toolPresses>,
) {
  const support: ServiceKey[] = ['rack', 'screw', 'legs']
  const buttons = (Object.keys(operations) as ServiceKey[]).map((key) => {
    const tool = key === 'groundTool' || key === 'breakerTool'
    const group = tool ? key : support.includes(key) ? 'support'
      : key === 'boltL' || key === 'boltR' ? 'connections' : 'optional-connections'
    const row = document.createElement('div')
    row.className = 'mech-row'
    const state = document.createElement('span')
    const reading = document.createElement('small')
    state.append(operations[key][0] + ' ', reading)
    row.append(state)
    panel.querySelector('#' + group)!.append(row)
    const button = document.createElement('button')
    button.className = 'mini'
    button.dataset.service = key
    if (key === 'groundTool' || key === 'breakerTool') presses.bind(button, () => act(key))
    else button.onclick = () => act(key)
    row.append(button)
    return { key, button, reading, tool }
  })

  return () => {
    const done = support.filter((key) => motion.service[key] === 1).length
    panel.querySelector('#support-count')!.textContent = '检修支撑 · ' + done + '/' + support.length
    for (const { key, button, reading, tool } of buttons) {
      const value = motion.service[key]
      const [, forward, reverse] = operations[key]
      reading.textContent = value === 1 ? '已' + forward : value ? '动作中' : tool ? '未安装' : '未' + forward
      const label = (tool ? '长按' : '') + (value === 1 ? reverse : forward)
      button.setAttribute('aria-label', (tool ? '长按' : '') + operationLabel(key, motion))
      if (button.textContent !== label) button.textContent = label
      button.disabled = key === 'groundTool' || key === 'breakerTool' ? !motion.toolIdle(key) : !motion.stable
    }
  }
}

// Translate the picked point with the carriage. Projection onto that segment
// keeps the grip under the pointer even at oblique perspective angles.
export function railDrag(hit: Vector3, travel: Vector3, outside: number) {
  const start = hit.clone().addScaledVector(travel, -outside)
  const end = start.clone().add(travel)
  const closest = new Vector3()
  return (ray: Ray) => {
    if (ray.direction.clone().cross(travel).lengthSq() < 0.0025 * travel.lengthSq()) return undefined
    ray.distanceSqToSegment(start, end, undefined, closest)
    const progress = closest.sub(start).dot(travel) / travel.lengthSq()
    // Snap roundoff at both stops so interlocks can reliably compare exact positions.
    return progress < 1e-8 ? 0 : progress > 1 - 1e-8 ? 1 : progress
  }
}
