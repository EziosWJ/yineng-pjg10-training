import { type ButtonId, type Motion, doorLocks } from '../../motion'
import type { Rig } from '../../assembly'
import { syncSnapshot } from '../../free-snapshots'
import { servicePanel, type ServiceKey, type toolPresses } from '../../free-interaction'
import { doorGoal, type DoorGoal, type manualControls } from './operations'

const el = (id: string) => document.getElementById(id)!
const button = (id: string) => el(id) as HTMLButtonElement
export const BUTTON_LABELS: Record<ButtonId, string> = {
  upper: '电合按钮',
  middle: '电分按钮',
  lower: '复位按钮',
}

interface Bindings {
  motion: Motion
  rig: Rig
  manual: ReturnType<typeof manualControls>
  presses: ReturnType<typeof toolPresses>
  operateDoor: (goal: DoorGoal) => void
  operateService: (key: ServiceKey) => void
  tryAction: (ok: boolean) => boolean
  pose: () => void
  teaching: () => boolean
  travelFeedback: () => void
}

export function mountMechanisms({
  motion,
  rig,
  manual: { dispatch, preview },
  presses,
  operateDoor,
  operateService,
  tryAction,
  pose,
  teaching,
  travelFeedback,
}: Bindings) {
  const mechPanel = el('mech-panel')
  const doorButton = button('door')
  const statusText = el('status')
  const needsGroundTool = () => motion.service.groundTool !== 1
  const latchLeftBtn = el('latch-left') as HTMLButtonElement
  const latchRightBtn = el('latch-right') as HTMLButtonElement
  const interlockBtn = el('side-interlock') as HTMLButtonElement
  const breakerBtn = el('side-breaker') as HTMLButtonElement
  const tripBtn = el('side-trip') as HTMLButtonElement
  const groundBtn = el('ground-btn') as HTMLButtonElement
  const groundSlider = el('ground-slider') as HTMLInputElement
  const groundVal = el('ground-val') as HTMLOutputElement
  const coreBtn = el('core-btn') as HTMLButtonElement
  const coreSlider = el('core-slider') as HTMLInputElement
  const coreVal = el('core-val') as HTMLOutputElement

  const refreshService = servicePanel(mechPanel, motion, operateService, presses)
  const refitLeft = el('refit-left') as HTMLButtonElement
  const refitRight = el('refit-right') as HTMLButtonElement
  refitLeft.onclick = () => operateService('boltL')
  refitRight.onclick = () => operateService('boltR')
  function updateState() {
    syncSnapshot(motion)

    const doorState = motion.heldButton
      ? `${BUTTON_LABELS[motion.heldButton]}按下`
      : motion.tripHeld
        ? '手分操作杆按下'
        : motion.moving
          ? motion.target
            ? '前门开启中'
            : '前门关闭中'
          : motion.door === 1
            ? `前门已开启 · ${Math.round((-rig.previewRadians * 180) / Math.PI)}°`
            : motion.latchLeft > 0.99 && motion.latchRight > 0.99
              ? '前门已解锁'
              : '前门已锁闭'
    const groundMoving = motion.ground !== motion.groundTarget
    const groundState = groundMoving
      ? '地刀动作中'
      : motion.ground === 1
        ? '接地分闸'
        : motion.ground === 0
          ? '接地合闸'
          : '地刀行程中'
    const coreMm = Math.round(motion.core * rig.coreWorkTravelZ * 1000)
    const position = motion.core === 1 ? '工作位' : motion.core === 0 ? '隔离位' : '行程中'
    const { outside, legs } = motion.service
    const preparation = motion.cartPreparation
    const reconnecting = motion.cartReconnecting
    const refit = !teaching() && motion.cartNeedsRefit
    el('cart-refit').hidden = !refit
    if (refit) {
      const label = reconnecting ? '小车已到位，连接件正在复位' : '拧紧左右固定螺栓'
      const status = el('cart-refit-status')
      if (status.textContent !== label) status.textContent = label
      refitLeft.disabled = !motion.stable || motion.service.boltL !== 1
      refitRight.disabled = !motion.stable || motion.service.boltR !== 1
      const leftLabel = motion.service.boltL ? '拧紧左螺栓' : '左螺栓已紧固'
      const rightLabel = motion.service.boltR ? '拧紧右螺栓' : '右螺栓已紧固'
      if (refitLeft.textContent !== leftLabel) refitLeft.textContent = leftLabel
      if (refitRight.textContent !== rightLabel) refitRight.textContent = rightLabel
    }
    const cart = button('move-cart')
    cart.textContent = preparation || (outside ? '推回小车' : '抽出小车')
    let coreState = position + ' (' + coreMm + 'mm)'
    if (motion.breaker === 1) coreState = '工作位 · 断路器已合闸'
    else if (outside) {
      const distance = Math.round(outside * rig.coreExternalRangeMm[1])
      coreState =
        (outside === 1 ? '小车已抽出' : motion.stable ? '小车停留' : '小车移动中') + ' (' + distance + 'mm)'
    } else if (preparation) coreState = preparation
    else if (motion.cartReleased) coreState = '小车可抽出'
    else if (legs === 1) coreState = '检修架已放下'
    if (motion.emptyCabinet)
      coreState += ' · 空柜推进 ' + Math.round(motion.drive * Math.abs(rig.coreWorkTravelZ) * 1000) + ' mm'
    travelFeedback()
    statusText.textContent = `${doorState} · ${groundState} · ${coreState}`

    doorButton.disabled = motion.moving
    doorButton.querySelector('span')!.textContent = motion.target ? '关门' : '开门'

    const state = (id: string, value: string) => {
      el(id + '-state').textContent = value
      if (id !== 'service') el(id + '-reading').textContent = value
    }
    state(
      'carriage',
      outside
        ? '柜外 ' + Math.round(outside * rig.coreExternalRangeMm[1]) + ' mm'
        : motion.core !== motion.coreTarget
          ? '移动中'
          : position,
    )
    groundSlider.disabled = needsGroundTool() || !motion.toolIdle('groundTool')
    groundSlider.value = String(Math.round(motion.ground * 100))
    groundVal.textContent =
      Math.round(motion.ground * Math.abs((rig.groundOpenRadians * 180) / Math.PI)) + '°'

    coreSlider.value = String(Math.round(motion.core * 100))
    coreVal.textContent = `${coreMm} mm`
    const service = motion.service
    state(
      'external',
      motion.moving
        ? '动作中'
        : motion.door
          ? '已开启'
          : motion.latchLeft === 1
            ? '已解锁'
            : service.lowerRod || service.topRod
              ? '未完全解锁'
              : '已锁闭',
    )
    state('earthing', groundState.replace('接地', '已'))
    state(
      'breaker',
      motion.breaker !== motion.breakerTarget ? '动作中' : motion.breaker ? '已合闸' : '已分闸',
    )
    if (mechPanel.hidden) return
    refreshService()
    const check = (id: string, control: HTMLButtonElement, action: 'close' | 'ground' | 'core') => {
      const reason = preview(action)
      el(id + '-reason').textContent = reason
      control.disabled = !!reason
    }
    state(
      'service',
      outside === 1
        ? '已抽出'
        : outside
          ? '外抽行程中'
          : motion.cartReleased
            ? '连接已解除'
            : legs === 1
              ? '已支撑'
              : service.rack
                ? '外轨展开'
                : '未展开',
    )
    for (const key of doorLocks) {
      el(key).setAttribute('aria-pressed', String(service[key] === 1))
      const knob = key === 'topKnob'
      el(key + '-value').textContent =
        service[key] === 1 ? (knob ? '已对准' : '已入槽') : service[key] ? '动作中' : '原位'
      el(key).textContent = service[key] ? '复位' : knob ? '对准缺口' : '转入槽内'
    }
    for (const handle of [latchLeftBtn, latchRightBtn]) {
      handle.setAttribute('aria-pressed', String(motion.latchLeft === 1))
      el(handle.id + '-value').textContent =
        motion.latchLeft === 1 ? '已抬起' : motion.latchLeft ? '动作中' : '已压下'
      handle.textContent = motion.latchLeftTarget ? '压下' : '抬起'
    }
    el('side-interlock-value').textContent =
      motion.interlock === 1 ? '运行闭锁' : motion.interlock ? '动作中' : '隔离解锁'
    interlockBtn.textContent = motion.interlockTarget ? '切至解锁' : '切至闭锁'
    el('panel-door').textContent = motion.target ? '关闭前门' : '打开前门'
    el('external-reason').textContent = preview('door', doorGoal(motion, 'door'))
    button('panel-door').disabled = motion.moving
    el('requirements').textContent = [
      [motion.core === 1 && motion.coreTarget === 1 && !outside, '小车到工作位'],
      [motion.interlock === 1 && motion.interlockTarget === 1, '运行联锁到位'],
      [service.breakerTool === 1, '已安装断路器手柄'],
    ]
      .map(([ok, label]) => (ok ? '✓ ' : '○ ') + label)
      .join('\n')
    check('breaker', breakerBtn, 'close')
    groundBtn.textContent = motion.groundTarget > 0.5 ? '接地合闸' : '接地分闸'
    check('earthing', groundBtn, 'ground')
    coreBtn.textContent = motion.coreTarget > 0.5 ? '退至隔离位' : '移至工作位'
    check('carriage', coreBtn, 'core')
    coreSlider.disabled = coreBtn.disabled

    if (!outside && !motion.cartReleased && !preparation) cart.textContent = '自动拆卸连接件并抽出小车'
    const cartBlock = motion.stable ? preview('cart') : '请等待机构停稳'
    cart.disabled = !!cartBlock
    el('service-reason').textContent = reconnecting ? '正在复位小车连接件' : cartBlock
  }

  for (const key of doorLocks) el(key).onclick = () => operateDoor(doorGoal(motion, key))
  latchLeftBtn.onclick = () => operateDoor(doorGoal(motion, 'latchLeft'))
  latchRightBtn.onclick = () => operateDoor(doorGoal(motion, 'latchRight'))
  interlockBtn.onclick = () => operateDoor(doorGoal(motion, 'interlock'))
  breakerBtn.onclick = () => tryAction(dispatch('close'))
  tripBtn.onclick = () => tryAction(dispatch('stop'))

  button('move-cart').onclick = () => tryAction(dispatch('cart'))
  groundBtn.onclick = () => tryAction(dispatch('ground'))
  coreBtn.onclick = () => tryAction(dispatch('core'))
  for (const [slider, axis] of [
    [groundSlider, 'ground'],
    [coreSlider, 'core'],
  ] as const)
    slider.oninput = () => {
      if (tryAction(dispatch('slide', axis, slider.valueAsNumber / 100))) pose()
      else slider.value = String(Math.round(motion.value(axis) * 100))
    }

  doorButton.onclick = button('panel-door').onclick = () => operateDoor(doorGoal(motion, 'door'))
  return updateState
}
