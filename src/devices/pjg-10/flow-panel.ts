import type { Camera } from 'three'
import type { loadAssembly, Mode } from '../../assembly'
import type { Player } from '../../player'
import { booleanPreference, savePreference } from '../../preferences'
import { mountSafety } from './safety'
import { createFlow } from '../../current'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => el(id) as HTMLButtonElement

export function mountFlow(
  camera: Camera,
  assembly: Awaited<ReturnType<typeof loadAssembly>>,
  player: Player,
  showPanel: (panel: HTMLElement | null) => void,
  mode: () => Mode,
  display: (next: Mode) => void,
) {
  const motion = player.motion
  const safety = mountSafety(motion)
  let autoGhost = false
  const updateFlow = createFlow(el('low-flow') as HTMLCanvasElement, camera, assembly.secondaryRoutes)
  const flowToggle = button('flow-toggle'),
    options = button('flow-options'),
    flowPanel = el('flow-panel')
  const high = el('flow-high') as HTMLInputElement,
    low = el('flow-low') as HTMLInputElement,
    auto = el('flow-auto') as HTMLInputElement
  let flowEnabled = booleanPreference('flow.enabled', true)
  flowToggle.setAttribute('aria-pressed', String(flowEnabled))
  high.checked = booleanPreference('flow.high', true)
  low.checked = booleanPreference('flow.low', true)
  auto.checked = booleanPreference('flow.auto', true)
  const meterPreview = el('meter-preview') as HTMLDetailsElement
  if (assembly.meterCanvas) {
    meterPreview.append(assembly.meterCanvas)
    meterPreview.ontoggle = () => {
      if (meterPreview.open) meterPreview.scrollIntoView({ block: 'nearest' })
    }
  } else meterPreview.hidden = true
  const pauseFlow = button('flow-pause')
  let frozen = false,
    replay = false
  let previousHigh = false,
    previousLow = player.secondaryVisible
  function setFlowPaused(value: boolean) {
    frozen = value
    pauseFlow.textContent = value ? '继续流动' : '暂停流动'
    if (!flowPanel.hidden) syncFlowControls()
  }
  options.onclick = () => {
    showPanel(flowPanel.hidden ? flowPanel : null)
    if (!flowPanel.hidden) {
      syncFlowControls()
      el('flow-close').focus({ preventScroll: true })
    }
  }
  el('flow-close').onclick = () => {
    showPanel(null)
    options.focus({ preventScroll: true })
  }
  flowToggle.onclick = () => {
    flowEnabled = !flowEnabled
    flowToggle.setAttribute('aria-pressed', String(flowEnabled))
    savePreference('flow.enabled', flowEnabled)
    setFlowPaused(false)
  }
  pauseFlow.onclick = () => setFlowPaused(!frozen)
  const replayFlow = button('flow-replay')
  replayFlow.onclick = () => {
    replay = true
    setFlowPaused(false)
  }
  auto.onchange = () => {
    savePreference('flow.auto', auto.checked)
    previousHigh = previousLow = false
  }
  const feedback = el('flow-feedback')
  function visiblePaths() {
    const enabled = flowEnabled
    const hv = player.currentVisible && (player.active || (enabled && high.checked))
    const lv = player.secondaryVisible && (player.active || (enabled && low.checked))
    return { enabled, hv, lv }
  }
  high.onchange = () => {
    savePreference('flow.high', high.checked)
    syncFlowControls()
  }
  low.onchange = () => {
    savePreference('flow.low', low.checked)
    syncFlowControls()
  }
  function syncFlowControls({ enabled, hv, lv } = visiblePaths()) {
    const active = hv || lv
    const message = !enabled
      ? '路径已隐藏，请打开电流观察旁的总开关。'
      : !high.checked && !low.checked
        ? '请选择要显示的回路。'
        : !active
          ? '所选回路暂无电流。可从设备快照载入' +
            (high.checked ? '「断路器已合闸」' : '「低压已上电」') +
            '。'
          : (hv && lv ? '高压与低压' : hv ? '高压' : '低压') + (frozen ? '路径已暂停' : '路径演示中')
    if (feedback.textContent === message) return
    feedback.textContent = message
    pauseFlow.disabled = replayFlow.disabled = !active
    high.disabled = low.disabled = auto.disabled = !enabled
    feedback.classList.toggle('active', active && !frozen)
  }
  function observe() {
    safety.sync(player.active)
    const paths = visiblePaths()
    const { hv, lv } = paths
    if (flowToggle.dataset.power !== motion.secondaryPower) {
      flowToggle.dataset.power = motion.secondaryPower
      el('low-state').textContent = motion.secondaryPower
    }
    if (!player.active) {
      if (!flowPanel.hidden) syncFlowControls(paths)
      const state =
        motion.breaker !== motion.breakerTarget ? '动作中' : motion.breaker === 1 ? '已合闸' : '未合闸'
      if (el('high-state').textContent !== state) el('high-state').textContent = state
      if (autoGhost && (!auto.checked || (!hv && !lv))) display('solid')
      if (
        auto.checked &&
        mode() === 'solid' &&
        ((hv && !previousHigh) || (lv && !previousLow) || (replay && (hv || lv)))
      ) {
        display('ghost')
        autoGhost = true
      }
    }
    previousHigh = hv
    previousLow = lv
    return paths
  }

  return {
    observe,
    clearAutoGhost() {
      autoGhost = false
    },
    show(panel: HTMLElement | null) {
      flowPanel.hidden = panel !== flowPanel
      options.setAttribute('aria-expanded', String(!flowPanel.hidden))
    },
    reset() {
      safety.reset()
      setFlowPaused(false)
      previousHigh = previousLow = false
      replay = true
    },
    draw({ hv, lv }: ReturnType<typeof observe>, elapsed: number, redraw: boolean) {
      updateFlow(hv, lv, frozen && !player.active ? 0 : elapsed, redraw, replay)
      replay = false
    },
  }
}
