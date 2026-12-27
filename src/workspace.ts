export function workspace(pauseLesson: () => void) {
  const get = (id: string) => document.getElementById(id)!
  const handbook = get('handbook') as HTMLDialogElement
  const settings = get('settings')
  const toggle = get('settings-toggle')
  const snapshots = get('snapshots') as HTMLDetailsElement
  const compact = matchMedia('(max-width: 1100px), (max-height: 640px)')
  const rail = document.querySelector('.rail')!
  function arrangeControls() {
    const actions = [get('door'), get('panel'), get('crank')]
    if (compact.matches) rail.append(...actions, get('mech-toggle'))
    else {
      get('quick').append(...actions)
      get('telemetry').append(get('mech-toggle'))
    }
  }
  arrangeControls()
  compact.addEventListener('change', arrangeControls)
  function showSettings(open: boolean) {
    if (open) {
      if (!get('mech-panel').hidden) get('mech-close').click()
      if (!get('flow-panel').hidden) get('flow-close').click()
      toggle.focus()
    }
    settings.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
  }
  toggle.onclick = () => showSettings(settings.hidden)
  get('settings-close').onclick = () => {
    showSettings(false)
    toggle.focus()
  }
  function dismiss(event: Event) {
    const target = event.target as Element
    if (!settings.hidden && !target.closest('#settings, #settings-toggle')) showSettings(false)
    if (snapshots.open && compact.matches && !snapshots.contains(target)) snapshots.open = false
  }
  document.addEventListener('pointerdown', dismiss)
  document.addEventListener('focusin', dismiss)

  get('help').onclick = () => {
    if (document.body.classList.contains('teaching')) pauseLesson()
    handbook.showModal()
  }
  handbook.onclick = (event) => {
    if (event.target !== handbook) return
    const rect = handbook.getBoundingClientRect()
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      handbook.close()
  }
  get('guide-start').onclick = () => {
    handbook.close()
    get('reset').click()
    get('door').click()
  }
  get('guide-lessons').onclick = () => {
    handbook.close()
    if (!document.body.classList.contains('teaching')) get('teach').click()
    else if (get('chapters').hidden) get('catalog').click()
  }
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (handbook.open) {
        // Let the native dialog close without exiting the lesson as well.
      } else if (!settings.hidden) get('settings-close').click()
      else if (!get('flow-panel').hidden) get('flow-close').click()
      else if (snapshots.open && compact.matches) snapshots.open = false
      else if (!get('mech-panel').hidden) get('mech-close').click()
      else if (!get('clip-bar').hidden) get('clip-toggle').click()
      else return
      event.stopImmediatePropagation()
    },
    true,
  )
}
