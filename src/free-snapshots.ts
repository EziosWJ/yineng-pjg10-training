import { freeStages } from './course'
import type { Motion } from './motion'

const panel = document.querySelector<HTMLDetailsElement>('#snapshots')!
const summary = panel.querySelector('summary')!
const list = document.querySelector('#snapshot-list')!
const select = document.querySelector<HTMLSelectElement>('#free-stage')!
const compact = matchMedia('(max-width: 1100px), (max-height: 640px)')

function collapse() {
  panel.open = false
  summary.focus({ preventScroll: true })
}

const buttons: HTMLButtonElement[] = []
let current = -1
let loadedPose = ''

export function markSnapshot(index: number, motion: Motion) {
  buttons[current]?.removeAttribute('aria-current')
  current = index
  buttons[current]?.setAttribute('aria-current', 'true')
  loadedPose = index < 0 ? '' : JSON.stringify(motion.snapshot())
}

export function syncSnapshot(motion: Motion) {
  if (current >= 0 && (!motion.stable || JSON.stringify(motion.snapshot()) !== loadedPose)) {
    markSnapshot(-1, motion)
  }
}

export function mountSnapshots(motion: Motion) {
  let group: HTMLElement | undefined
  for (const stage of freeStages) {
    if (!group || group.getAttribute('aria-label') !== stage.group) {
      group = document.createElement('section')
      group.setAttribute('aria-label', stage.group)
      const heading = document.createElement('h2')
      heading.textContent = stage.group
      group.append(heading)
      list.append(group)
    }
    const button = document.createElement('button')
    const option = new Option(stage.label)
    select.add(option)
    buttons.push(button)
    button.textContent = stage.label
    button.onclick = () => {
      select.selectedIndex = option.index
      select.dispatchEvent(new Event('change', { bubbles: true }))
      if (compact.matches) collapse()
    }
    group.append(button)
  }
  panel.open = false
  select.disabled = false
  panel.hidden = false
  markSnapshot(0, motion)
}

compact.addEventListener('change', () => {
  panel.open = false
})
panel.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && panel.open) {
    event.stopPropagation()
    collapse()
  }
})
