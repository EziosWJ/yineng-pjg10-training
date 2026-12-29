import { advanceSession } from '#engine/app/session.ts'
import { manualControls, doorGoal, type DoorGoal } from './operations'
import { markSnapshot, mountSnapshots } from '../../free-snapshots'
import { prepareMaterials } from '../../precompile'
import { workspace } from '../../workspace'
import { booleanPreference, readPreference, savePreference } from '../../preferences'
import { doorProgress } from '../../door-guide'
import { placePin } from '../../guide-pin'
import { operationLabel, railDrag, serviceKey, toolPresses, type ServiceKey } from '../../free-interaction'
import {
  initialQuality,
  qualityLevels,
  softwareRendering,
  viewTransition,
  type Quality,
} from '../../transition'
import '../../transition.css'
import { mountFlow } from './flow-panel'
import { mountMechanisms, BUTTON_LABELS } from './mechanisms'
import { interpolate, type Shot } from '#engine/platform/view/camera.ts'
import { createOcclusion } from '../../occlusion'
import { createInset } from '../../inset'
import { Player, fullCourse } from '../../player'
import { lessonPanel } from '../../lesson'
import { freeStages, initialFreeAxes, type Shot as LessonShot } from '../../course'
import * as T from 'three'
import { createViewport } from '#engine/platform/view/viewport.ts'
import { loadAssembly, type ClipAxis, type Mode, type Piece } from '../../assembly'
import { createEnvironment, type StagePreset } from '../../environment'
import { isLightingPreset, type LightingPreset } from '../../lighting'
import { Motion, type Axis, type ButtonId } from '../../motion'

const el = (id: string) => document.getElementById(id)!
const canvas = el('viewport') as HTMLCanvasElement
const viewButtons = document.querySelectorAll<HTMLButtonElement>('[data-view]')
const modes = document.querySelectorAll<HTMLButtonElement>('[data-mode]')
const lightingButtons = document.querySelectorAll<HTMLButtonElement>('button[data-lighting]')
const stageButtons = document.querySelectorAll<HTMLButtonElement>('button[data-stage]')
const clipButtons = document.querySelectorAll<HTMLButtonElement>('button[data-clip]')
const focusButtons = document.querySelectorAll<HTMLButtonElement>('[data-focus]')
const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
const hint = el('hint')
const clipToggle = el('clip-toggle') as HTMLButtonElement
const clipBar = el('clip-bar')
const clipPos = el('clip-pos') as HTMLInputElement
const clipVal = el('clip-val') as HTMLOutputElement
const clipInvert = el('clip-invert') as HTMLButtonElement
const mechToggle = el('mech-toggle') as HTMLButtonElement
const mechPanel = el('mech-panel')
const reduced = matchMedia('(prefers-reduced-motion:reduce)')
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const STAGE_THEME_COLOR: Record<StagePreset, string> = {
  slate: '#232a32',
  factory: '#417369',
  dark: '#10151c',
}

const BUTTON_PARTS: Partial<Record<string, ButtonId>> = {
  'door.upper': 'upper',
  'door.middle': 'middle',
  'door.lower': 'lower',
}
export async function run(stage: (name: string, label: string) => Promise<void>) {
  await stage('assets', '正在加载模型与材质')
  const { renderer, camera, scene, controls, pointerRay, pointer, caster } = createViewport(canvas)
  const task = new T.TextureLoader()
    .loadAsync(new URL('../../../assets/plates.webp', import.meta.url).href)
    .then((atlas) => {
      atlas.colorSpace = T.SRGBColorSpace
      atlas.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      return atlas
    })
  const model = fetch('./generated/assembly.bin')
  const realistic = !new URLSearchParams(location.search).has('baseline')
  const environment = createEnvironment(scene, renderer, realistic)
  const logoTask = new T.TextureLoader().loadAsync(new URL('../../../assets/logo.png', import.meta.url).href)
  const [texture, response, env, logo] = await Promise.all([task, model, environment, logoTask])
  if (!response.ok) throw Error('模型装配包不可用')
  await stage('assembly', '正在装配机构与回路')
  const assembly = await loadAssembly(response, texture, realistic, logo)
  scene.add(assembly.group)
  env.floor(assembly.rig.floorY)
  const motion = new Motion()
  const manual = manualControls(motion, () => player.active)
  const { dispatch } = manual
  const insetView = createInset(assembly.pieces, renderer, scene)
  const drive = el('drive'),
    inset = el('inset'),
    note = el('drive-note')
  const meter = el('travel-meter') as HTMLMeterElement
  const rounds = Math.abs(assembly.rig.crankRadians / (2 * Math.PI))
  let insetExpanded = booleanPreference('inset', true)
  let lastCore = 0,
    direction = ''
  function expandInset(expanded: boolean) {
    inset.hidden = !expanded
    el('inset-toggle').textContent = expanded ? '收起' : '展开'
    el('inset-toggle').setAttribute('aria-expanded', String(expanded))
    invalidate()
  }
  el('inset-toggle').onclick = () => {
    insetExpanded = inset.hidden
    expandInset(insetExpanded)
    savePreference('inset', insetExpanded)
  }
  const driveGround = el('drive-ground') as HTMLButtonElement
  const presses = toolPresses(() => notify('请按住按钮，直到手柄开始装卸', false))
  const needsGroundTool = () => motion.service.groundTool !== 1
  presses.bind(
    driveGround,
    () => (needsGroundTool() ? operateService('groundTool') : tryAction(dispatch('ground', 1))),
    needsGroundTool,
  )
  new ResizeObserver(invalidate).observe(inset)
  const outline = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      color: 0x28cec0,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -1,
      side: T.DoubleSide,
    }),
  )
  outline.visible = false
  outline.matrixAutoUpdate = false
  outline.renderOrder = 5
  scene.add(outline)

  const software = softwareRendering(renderer.getContext())
  const transition = viewTransition(canvas, assembly, reduced, software)
  let mode: Mode = 'solid',
    view = '',
    dirty = true
  function invalidate() {
    dirty = true
  }
  const query = new URLSearchParams(location.search)
  let quality = initialQuality(software, query.get('quality'), readPreference('quality'))
  let renderedQuality: Quality | undefined
  function reflectQuality() {
    for (const level of qualityLevels) el(level).setAttribute('aria-pressed', String(level === quality))
  }
  function setQuality(next: Quality) {
    savePreference('quality', next)
    if (quality === next) return
    quality = next
    reflectQuality()
    transition.begin(`正在切换${el(quality).textContent}画质`)
    invalidate()
  }
  function renderQuality() {
    if (renderedQuality === quality) return
    const highDetail = quality !== 'standard'
    assembly.setUltra(highDetail)
    env.setUltra(highDetail)
    const anisotropy = Math.min(highDetail ? 16 : 4, renderer.capabilities.getMaxAnisotropy())
    if (texture.anisotropy !== anisotropy) {
      texture.anisotropy = anisotropy
      texture.needsUpdate = true
    }
    sizeBuffer(canvas.clientWidth, canvas.clientHeight)
    renderedQuality = quality
    canvas.dataset.quality = quality
  }
  let occlude: ReturnType<typeof createOcclusion> | undefined
  let clipAxis: ClipAxis = 'off',
    clipRatio = 0.5,
    clipInverted = false
  let hovered: Piece | undefined, lastClick: Piece | undefined
  let gesture: { x: number; y: number; id: number; piece?: Piece; drag: boolean } | undefined
  let pulling: ReturnType<typeof railDrag> | undefined
  let toolTimer: number | undefined
  let turning: { plane: T.Plane; angle?: number } | undefined
  let hoverEvent: PointerEvent | undefined
  const activeTouches = new Set<number>()
  let lastTap: { time: number; x: number; y: number; piece: Piece } | undefined
  const endTouch = (e: PointerEvent) => {
    if (e.pointerType === 'touch') activeTouches.delete(e.pointerId)
  }
  window.addEventListener('pointerup', endTouch, true)
  window.addEventListener('pointercancel', endTouch, true)
  // These gestures run entirely on pointer events. Suppress the browser's synthetic fling,
  // which can otherwise consume the next tap on a nearby control.
  canvas.addEventListener(
    'touchstart',
    (event) => {
      if (event.cancelable && (turning || pulling)) event.preventDefault()
    },
    { passive: false },
  )
  const axes = [
    ['X', '#bb4551', v(1, 0, 0)],
    ['Y', '#218575', v(0, 1, 0)],
    ['Z', '#3e77b3', v(0, 0, 1)],
  ] as const

  function drawAxes() {
    const inverse = camera.quaternion.clone().invert()
    el('axis').querySelector('svg')!.innerHTML = axes
      .map(([name, color, axis]) => {
        const a = axis.clone().applyQuaternion(inverse)
        const x = 27 * a.x,
          y = -27 * a.y
        return {
          z: a.z,
          svg:
            '<g stroke="' +
            color +
            '"><path d="M0 0L' +
            x +
            ' ' +
            y +
            '" stroke-width="1.6"/><circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="9" fill="var(--axis-fill,white)"/><text x="' +
            x +
            '" y="' +
            y +
            '" stroke="none" fill="' +
            color +
            '">' +
            name +
            '</text></g>',
        }
      })
      .sort((a, b) => a.z - b.z)
      .map((a) => a.svg)
      .join('')
  }

  function hintText(s = '') {
    hint.textContent = s
    hint.hidden = !s
  }

  function isCartJoint(joint: Piece['item']['joint']) {
    return joint === 'core' || joint === 'core.closeArm'
  }

  function actionLabel(item: Piece['item']) {
    const { part } = item
    const key = serviceKey(item)
    if (key === 'groundTool') return '点击切换接地开关的分合状态 · 长按取下手柄'
    if (key === 'breakerTool') return '点击合闸，长柄自动回弹 · 长按取下长柄'
    if (key) return '点击' + operationLabel(key, motion)
    if (isCartJoint(item.joint) && motion.door === 1) {
      if (motion.service.legs !== 1) return '请先放平检修架并放下支腿'
      return motion.service.outside ? '点击推回小车 · 可沿轨拖动' : '点击抽出小车 · 可沿轨拖动'
    }
    if (part === 'ground.op' || part === 'side.breaker')
      return motion.service[part === 'ground.op' ? 'groundTool' : 'breakerTool']
        ? '点击手柄操作，长按取下'
        : '长按操作轴装入手柄'
    if (part === 'door.plate') return '点击开合前门'
    if (part in BUTTON_PARTS) return '按住下压，松开回弹'
    if (part === 'crank') return motion.driveBlock || '逆时针摇进 · 顺时针摇出'
    if (part === 'latch.left' || part === 'latch.right') return '点击任一侧，两侧同时抬起解锁或压下锁紧'
    if (part === 'side.rod') return '点击转动下部闭锁杆'
    if (part === 'topKnob') return '点击转动顶部电气锁旋钮'
    if (part === 'lock') return '先转动旁边的旋钮对准缺口，再点击转动顶部闭锁杆'
    if (part === 'side.interlock' || part === 'side.pin') return '闭锁轴随小车摇进、摇出联动'
    if (part === 'side.handle') return '点击分闸，拨杆自动回弹'
    if (part === 'ground' || part === 'ground.blades' || part === 'ground.rod') return '请使用接地手柄操作'
    if (
      part === 'core' ||
      part === 'core.ct' ||
      part === 'core.insulator' ||
      part === 'core.contact' ||
      part === 'core.coil'
    )
      return '点击沿固定导轨切换隔离位 / 工作位'
    return '双击聚焦'
  }

  function highlight(piece?: Piece) {
    if (hovered === piece) return
    hovered = piece
    invalidate()
    outline.visible = !!piece
    canvas.style.cursor = piece ? 'pointer' : 'grab'
    if (!piece) {
      hintText()
      return
    }
    const { mesh, item, start, count } = piece
    const geo = outline.geometry
    geo.setAttribute('position', mesh.geometry.getAttribute('position'))
    geo.setIndex(mesh.geometry.index)
    geo.setDrawRange(start, count)
    geo.boundingSphere = mesh.geometry.boundingSphere
    outline.matrix.copy(mesh.matrixWorld)
    outline.matrixWorldNeedsUpdate = true
    hintText(item.title + '  ·  ' + actionLabel(item))
  }

  function clear() {
    hoverEvent = undefined
    highlight()
    hintText()
  }

  function display(next: Mode, instant = false) {
    flow.clearAutoGhost()
    if (mode === next && !instant) return
    mode = next
    transition.display(mode, instant || player.active)
    renderer.shadowMap.needsUpdate = true
    modes.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)))
    if ((view === 'inside' && mode !== 'hidden') || (view === 'panel' && mode !== 'solid')) active('')
    clear()
    invalidate()
  }

  function applyClip(axis: ClipAxis, ratio = clipRatio, invert = clipInverted) {
    if (axis !== clipAxis || invert !== clipInverted)
      transition.begin(axis === 'off' ? '正在关闭剖切' : '正在更新剖面')
    clipAxis = axis
    clipRatio = ratio
    clipInverted = invert
    const plane = assembly.setClip(axis, ratio, invert)
    outline.material.clippingPlanes = plane ? [plane] : []
    clipButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.clip === axis)))
    clipInvert.disabled = clipPos.disabled = axis === 'off'
    clipPos.value = String(Math.round(ratio * 100))
    clipVal.textContent = Math.round(ratio * 100) + '%'
    clipInvert.setAttribute('aria-pressed', String(invert))
    clipToggle.setAttribute('aria-pressed', String(!clipBar.hidden || axis !== 'off'))
    clear()
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }

  const emptyDrive = el('empty-drive') as HTMLInputElement
  emptyDrive.oninput = () => {
    if (!motion.emptyCabinet) return
    if (tryAction(dispatch('turn', Number(emptyDrive.value) / 100 - motion.drive, 1))) pose()
    else updateState()
  }

  function travelFeedback() {
    const mm = Math.round(motion.drive * assembly.rig.coreWorkTravelZ * 1000)
    const { drive: core, crank, driveBlock, emptyCabinet } = motion
    if (core !== lastCore) direction = core > lastCore ? '摇进' : '摇出'
    lastCore = core
    if (drive.hidden) return
    const local = motion.door === 1 && !!driveBlock
    emptyDrive.hidden = !emptyCabinet
    emptyDrive.disabled = !!driveBlock
    emptyDrive.value = String(Math.round(core * 100))
    const action = emptyCabinet ? '空柜推进' : local ? '空转' : direction || '摇把'
    el('travel').textContent =
      action + ' · ' + (crank * rounds).toFixed(2) + ' 圈 · 已推进 ' + Math.abs(mm) + ' mm'
    meter.value = core
    const blocked = driveBlock || (turning && motion.core !== motion.coreTarget ? '请等待小车停稳' : '')
    const message =
      blocked ||
      (emptyCabinet
        ? core
          ? '小车在柜外 · 摇回原位后可推回小车'
          : '拖动摇把或滑杆，观察隔板升降'
        : core === 1
          ? '已到工作位'
          : core === 0
            ? direction
              ? '已回隔离位'
              : '绕轴滑动 · 逆时针摇进 · 顺时针摇出'
            : '行程中')
    if (note.textContent !== message) note.textContent = message
    note.toggleAttribute('data-blocked', !!blocked)
    driveGround.hidden = !driveBlock.includes('接地刀闸') || motion.groundTarget === 1
    driveGround.disabled = !motion.toolIdle('groundTool')
    const label = needsGroundTool() ? '长按装手柄' : '接地分闸'
    if (driveGround.textContent !== label) driveGround.textContent = label
  }

  function operateService(key: ServiceKey) {
    const action = operationLabel(key, motion)
    return tryAction(dispatch('accessory', key), action)
  }
  const updateState = mountMechanisms({
    motion,
    rig: assembly.rig,
    manual,
    presses,
    operateDoor,
    operateService,
    tryAction,
    pose,
    teaching: () => player.active,
    travelFeedback,
  })

  function tryAction(ok: boolean, successHint?: string) {
    if (!ok) {
      if (motion.blockedReason) notify(motion.blockedReason)
      return false
    }
    if (toast.classList.contains('warning')) toast.hidden = true
    hintText(successHint)
    updateState()
    invalidate()
    return true
  }

  function operateDoor(goal: DoorGoal) {
    const ok = dispatch('door', goal)
    if (goal.axis !== 'door') {
      tryAction(ok)
      return
    }
    if (!ok && !player.active && motion.stable && !motion.door && !motion.core && !motion.breaker) {
      if (progress) locateStep()
      else syncGuide()
      return
    }
    if (!tryAction(ok)) return
    if (view === 'panel' || view === 'inside' || view === 'crank' || view === 'focus') go('home')
    if (mode !== 'solid') display('solid')
    clear()
    updateState()
  }

  let previous: Shot | undefined
  let navigating = false,
    scrollUntil = 0
  let tween: { from: Shot; to: Shot; start: number } | undefined
  const current = (): Shot => ({ eye: camera.position.clone(), center: controls.target.clone(), name: view })
  function active(name: string) {
    if (turning || pulling) release()
    if (!drive.hidden) invalidate()
    drive.hidden = name !== 'crank'
    if (!drive.hidden) {
      expandInset(insetExpanded)
      updateState()
    }
    view = name
    viewButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)))
    for (const id of ['panel', 'crank']) el(id).setAttribute('aria-pressed', String(name === id))
    el('back').hidden = !previous
  }
  function move(to: Shot, instant = false) {
    const from = current()
    clear()
    active(to.name)
    tween = undefined
    if (instant || reduced.matches) {
      camera.position.copy(to.eye)
      controls.target.copy(to.center)
      controls.update()
      invalidate()
    } else tween = { from, to, start: performance.now() }
  }
  function go(name: string, instant = false) {
    previous = undefined
    const dir: Record<string, T.Vector3> = {
      home: v(0.79, 0.29, 1.15),
      front: v(0, 0.01, 1),
      left: v(-1, 0.01, 0),
      right: v(1, 0.01, 0),
      rear: v(0, 0.01, -1),
      top: v(0, 1, 0.0005),
      inside: v(1.15, 0.59, 0.58),
    }
    const center =
      name === 'inside' ? v(0, 0.64, 0.13) : name === 'home' ? v(0, 0.56, 0.055) : v(0, 0.53, 0.06)
    if (name === 'home' && motion.service.rack) center.set(0, 0.49, 0.32)
    const dist =
      (name === 'inside'
        ? 2.94
        : name === 'top'
          ? 3.94
          : name === 'home'
            ? motion.service.rack
              ? 4.45
              : 3.82
            : 3.72) * Math.max(1, 1.19 / camera.aspect)
    if (name === 'inside') display('hidden')
    move({ eye: dir[name].normalize().multiplyScalar(dist).add(center), center, name }, instant)
  }
  function focus(center: T.Vector3, dir: T.Vector3, dist: number, name = 'focus') {
    if (!previous) previous = current()
    move({ eye: dir.normalize().multiplyScalar(dist).add(center), center, name })
  }
  function back() {
    if (!previous) return
    const dest = previous
    previous = undefined
    move(dest)
  }
  function panel() {
    if (motion.moving) return
    display('solid')
    const focusPoint = new T.Vector3()
      .fromArray(assembly.rig.faceLocal)
      .add(new T.Vector3().fromArray(assembly.rig.pivot))
    const center = assembly.door.localToWorld(focusPoint.add(v(0, -0.04, 0)))
    const dir = v(0.44, 0.16, 1).applyQuaternion(assembly.door.getWorldQuaternion(new T.Quaternion()))
    focus(center, dir, 0.44, 'panel')
  }
  const pivot = new T.Vector3().fromArray(assembly.rig.crankPivot)
  function crankDistance() {
    return Math.max(0.79, 0.54 / camera.aspect, camera.aspect < 1 ? 1.18 : 0.79)
  }
  function crankView() {
    if (motion.moving) return hintText('摇把未接合，请等待前门停稳')
    showPanel(null)
    display('solid')
    focus(
      assembly.group.localToWorld(pivot.clone()),
      v(0, 0, 1).transformDirection(assembly.group.matrixWorld),
      crankDistance(),
      'crank',
    )
  }
  function focusMechanism(which: string) {
    if (which === 'side') {
      display('solid')
      focus(v(0.35, 0.62, 0.42), v(1, 0.12, 0.35), 0.85, 'focus')
    } else if (which === 'lockTie') {
      display('hidden')
      focus(v(0.28, 0.529, 0.24), v(1, 0.24, 0.28), 0.93, 'focus')
    } else if (which === 'ground') {
      display('hidden')
      focus(v(0.05, 0.54, -0.1), v(0.9, 0.35, 0.65), 1.35, 'focus')
    } else if (which === 'core') {
      display('hidden')
      focus(v(0, 0.66, 0.22), v(1.1, 0.38, 0.65), 1.95, 'focus')
    }
  }

  function sizeBuffer(w: number, h: number) {
    // Bound MSAA and depth allocations on high-resolution displays.
    const limit = renderer.capabilities.maxTextureSize
    const target =
      quality === 'ultra' ? 2 : quality === 'balanced' ? 1 : Math.min(1.5, window.devicePixelRatio)
    const ratio = Math.min(target, Math.sqrt(8400000 / Math.max(1, w * h)), limit / Math.max(1, w, h))
    if (
      renderer.getPixelRatio() !== ratio ||
      canvas.width !== Math.floor(w * ratio) ||
      canvas.height !== Math.floor(h * ratio)
    )
      renderer.setDrawingBufferSize(w, h, ratio)
  }

  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    sizeBuffer(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (view === 'home') go('home', true)
    if (view === 'crank') {
      tween = undefined
      const center = assembly.group.localToWorld(pivot.clone())
      move(
        {
          center,
          eye: v(0, 0, 1)
            .transformDirection(assembly.group.matrixWorld)
            .multiplyScalar(crankDistance())
            .add(center),
          name: view,
        },
        true,
      )
    }
    invalidate()
  }
  reflectQuality()
  resize()
  go('home', true)
  window.addEventListener('resize', resize)
  for (const level of qualityLevels) {
    el(level).removeAttribute('disabled')
    el(level).onclick = () => setQuality(level)
  }
  controls.addEventListener('change', invalidate)
  controls.addEventListener('start', () => {
    tween = undefined
    clear()
  })
  controls.addEventListener('end', () => {
    if (navigating) {
      navigating = false
      invalidate()
    }
  })
  canvas.addEventListener(
    'wheel',
    () => {
      takeLessonView()
      scrollUntil = performance.now() + 135
      active('')
    },
    { passive: true },
  )
  canvas.addEventListener('pointermove', (e) => {
    // Ignore finger jitter before OrbitControls or the crank consumes the move.
    if (gesture?.id === e.pointerId && !gesture.drag) {
      const distance = Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y)
      if (e.pointerType === 'touch' && distance < 9) {
        e.stopImmediatePropagation()
        return
      }
      gesture.drag = distance > 5
      if (gesture.drag) {
        lastTap = undefined
        clearTimeout(toolTimer)
      }
    }
    if (player.active) {
      if (e.buttons && canvas.hasPointerCapture(e.pointerId)) takeLessonView()
      return
    }
    if (pulling && gesture?.id === e.pointerId) {
      if (!gesture.drag) return
      const amount = pulling(pointerRay(e).ray)
      if (amount === undefined) return hintText('请从斜侧面沿导轨拖动小车')
      if (tryAction(dispatch('cart', amount))) {
        pose()
        hintText(
          '外抽距离 · ' + Math.round(motion.service.outside * assembly.rig.coreExternalRangeMm[1]) + ' mm',
        )
      }
      return
    }
    if (
      e.buttons &&
      canvas.hasPointerCapture(e.pointerId) &&
      !motion.heldButton &&
      !motion.tripHeld &&
      !turning
    ) {
      navigating = true
      active('')
    }
  })
  const pick = (e: MouseEvent) => assembly.pick(pointerRay(e))
  const crankPiece = assembly.pieces.find((p) => p.item.part === 'crank')!
  function nearCrank() {
    if (clipAxis !== 'off' || mode !== 'solid') return false
    const box = canvas.getBoundingClientRect()
    const grip = pivot.clone()
    grip.y -= assembly.rig.gripRadius
    grip.z = crankPiece.bounds.max.z
    grip.applyMatrix4(crankPiece.mesh.matrixWorld).project(camera)
    if (grip.z < -1 || grip.z > 1) return false
    const dx = ((pointer.x - grip.x) * box.width) / 2
    const dy = ((pointer.y - grip.y) * box.height) / 2
    if (view === 'crank') {
      // In the close-up, allow resuming anywhere along the circular path.
      const radius = Math.hypot(grip.x * box.width, grip.y * box.height) / 2
      const distance = Math.hypot(pointer.x * box.width, pointer.y * box.height) / 2
      return distance >= radius * 0.45 && distance <= radius * 1.4
    }
    if (Math.hypot(dx, dy) > 24) return false
    // Don't grab a hidden handle through the cabinet in other views.
    const probe = new T.Raycaster()
    probe.setFromCamera(new T.Vector2(grip.x, grip.y), camera)
    return assembly.pick(probe)?.item.part === 'crank'
  }
  function turnCrank(e: PointerEvent) {
    if (!turning) return
    const pt = pointerRay(e).ray.intersectPlane(turning.plane, new T.Vector3())
    if (!pt || assembly.group.worldToLocal(pt).sub(pivot).setZ(0).length() < assembly.rig.gripRadius * 0.15) {
      turning.angle = undefined
      return
    }
    const angle = Math.atan2(pt.y, pt.x)
    if (turning.angle !== undefined) {
      const delta = angle - turning.angle
      const previous = motion.crank
      dispatch('turn', Math.atan2(Math.sin(delta), Math.cos(delta)), assembly.rig.crankRadians)
      if (motion.crank !== previous) pose()
      updateState()
    }
    turning.angle = angle
  }
  function pose() {
    assembly.pose(motion.snapshot())
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }
  function release() {
    presses.cancel()
    if (navigating) invalidate()
    navigating = false
    clearTimeout(toolTimer)
    pulling = undefined
    const old = gesture
    gesture = undefined
    if (old && canvas.hasPointerCapture(old.id)) canvas.releasePointerCapture(old.id)
    if (turning) {
      turning = undefined
      updateState()
      invalidate()
      clear()
    }
    if (motion.heldButton) {
      dispatch('press', null)
      updateState()
      clear()
    }
    if (!player.active && motion.tripHeld) {
      dispatch('releaseTrip')
      updateState()
      clear()
    }
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (player.active) return
      // Don't let OrbitControls turn an early grab of the crank into a camera orbit.
      if (transition.pending || (view === 'crank' && tween) || turning || pulling) {
        e.stopImmediatePropagation()
        return
      }
      if (e.pointerType === 'touch') {
        activeTouches.add(e.pointerId)
        if (activeTouches.size > 1) {
          if (gesture && !turning && !motion.heldButton && !motion.tripHeld) gesture = undefined
          lastTap = undefined
          return
        }
      }
      if (!e.isPrimary || e.button !== 0) return
      tween = undefined
      lastClick = undefined
      const hit = new T.Vector3()
      const piece = assembly.pick(pointerRay(e), hit)
      gesture = { x: e.clientX, y: e.clientY, id: e.pointerId, piece, drag: false }
      clear()
      const part = piece?.item.part
      if (piece && isCartJoint(piece.item.joint) && motion.door === 1 && !serviceKey(piece.item)) {
        const travel = v(0, 0, 1)
          .transformDirection(assembly.group.matrixWorld)
          .multiplyScalar(assembly.rig.coreExternalRangeMm[1] / 1000)
        pulling = railDrag(hit, travel, motion.service.outside)
        e.stopImmediatePropagation()
        canvas.setPointerCapture(e.pointerId)
        return
      }
      const tag = piece?.item.tag
      const tool =
        tag === 'groundTool' || tag === 'breakerTool'
          ? tag
          : part === 'ground.op'
            ? 'groundTool'
            : part === 'side.breaker'
              ? 'breakerTool'
              : undefined
      if (tool && motion.toolIdle(tool) && motion.service[tool] === Number(tag === tool)) {
        toolTimer = window.setTimeout(() => {
          if (!gesture || gesture.id !== e.pointerId || gesture.drag) return
          gesture.drag = true
          operateService(tool)
        }, 550)
      }
      if (part === 'crank' && motion.moving) {
        e.stopImmediatePropagation()
        gesture = undefined
        hintText('摇把未接合，请等待前门停稳')
        return
      }
      if (part === 'crank' || (e.pointerType === 'touch' && !motion.moving && nearCrank())) {
        const grip = crankPiece.bounds.getCenter(new T.Vector3()).applyMatrix4(crankPiece.mesh.matrixWorld)
        const plane = new T.Plane().setFromNormalAndCoplanarPoint(
          v(0, 0, 1).transformDirection(assembly.group.matrixWorld),
          grip,
        )
        const pt = caster.ray.intersectPlane(plane, new T.Vector3())
        if (
          pt &&
          assembly.group.worldToLocal(pt).sub(pivot).setZ(0).length() > assembly.rig.gripRadius * 0.15
        ) {
          e.stopImmediatePropagation()
          canvas.setPointerCapture(e.pointerId)
          turning = { plane }
          turnCrank(e)
          if (part === 'crank') drive.hidden = false
          invalidate()
          updateState()
        }
      } else if (part && part in BUTTON_PARTS) {
        const btn = BUTTON_PARTS[part]!
        e.stopImmediatePropagation()
        canvas.setPointerCapture(e.pointerId)
        dispatch('press', btn)
        updateState()
        hintText(motion.blockedReason || `${BUTTON_LABELS[btn]} · 松开回弹`)
      }
    },
    true,
  )
  canvas.addEventListener('pointermove', (e) => {
    if (player.active) return
    if (gesture) {
      if (e.pointerId !== gesture.id) return
      if (turning) {
        drive.hidden = false
        turnCrank(e)
      }
    } else if (!e.buttons && !tween && !transition.pending && e.pointerType !== 'touch') hoverEvent = e
  })
  function focusPiece(piece: Piece) {
    const plate = piece.item.plate
    if (plate) {
      const normal = {
        front: v(0, 0, 1),
        rear: v(0, 0, -1),
        left: v(-1, 0, 0),
        right: v(1, 0, 0),
        top: v(0, 1, 0.0005),
      }[plate.face]
      const size = piece.bounds.getSize(new T.Vector3())
      const distance =
        Math.max(size.y, size.x / camera.aspect, plate.face === 'top' ? size.z : size.z / camera.aspect) * 2.7
      focus(
        piece.bounds.getCenter(new T.Vector3()).applyMatrix4(piece.mesh.matrixWorld),
        normal.transformDirection(piece.mesh.matrixWorld),
        Math.max(0.14, distance),
      )
      return
    }
    const box = piece.bounds.clone().applyMatrix4(piece.mesh.matrixWorld)
    focus(
      box.getCenter(new T.Vector3()),
      camera.position.clone().sub(controls.target),
      T.MathUtils.clamp(box.getSize(new T.Vector3()).length() * 1.85, 0.15, 3.4),
    )
  }
  canvas.addEventListener('pointerup', (e) => {
    if (!gesture || gesture.id !== e.pointerId) return
    if (gesture.drag || navigating) invalidate()
    const { drag, piece } = gesture,
      wasHold = !!motion.heldButton || motion.tripHeld || (!!turning && piece?.item.part === 'crank')
    const buttonMessage = motion.heldButton && motion.blockedReason
    release()
    const touch = e.pointerType === 'touch'
    if (drag) return
    if (wasHold) {
      if (buttonMessage) hintText(buttonMessage)
      else if (touch && piece) hintText(piece.item.title + ' · ' + actionLabel(piece.item))
      return
    }
    if (piece && !mechPanel.hidden) {
      const { part, joint } = piece.item
      const key = serviceKey(piece.item)
      const group =
        key === 'groundTool' || part.startsWith('ground')
          ? 'earthing'
          : key === 'breakerTool' || part === 'side.breaker' || part === 'side.handle'
            ? 'breaker'
            : key
              ? 'service'
              : part.startsWith('core') || part === 'crank' || isCartJoint(joint)
                ? 'carriage'
                : /^(door[.]|latch[.]|side[.]|lock$|topKnob$)/.test(part)
                  ? 'external'
                  : ''
      if (group) {
        const section = el(group) as HTMLDetailsElement
        section.open = true
        section.scrollIntoView({ block: 'nearest' })
      }
    }
    lastClick = piece
    const part = piece?.item.part
    if (!piece || !part) {
      lastTap = undefined
      return
    }
    const key = serviceKey(piece.item)
    if (key === 'groundTool') tryAction(dispatch('ground'))
    else if (key === 'breakerTool') tryAction(dispatch('close'))
    else if (part === 'side.handle') tryAction(dispatch('stop'))
    else if (key) operateService(key)
    else if (isCartJoint(piece.item.joint) && motion.door === 1) tryAction(dispatch('cart'))
    else if (part === 'door.plate') operateDoor(doorGoal(motion, 'door'))
    else if (part === 'latch.left') operateDoor(doorGoal(motion, 'latchLeft'))
    else if (part === 'latch.right') operateDoor(doorGoal(motion, 'latchRight'))
    else if (part === 'side.rod') operateDoor(doorGoal(motion, 'lowerRod'))
    else if (part === 'topKnob') operateDoor(doorGoal(motion, 'topKnob'))
    else if (part === 'lock') operateDoor(doorGoal(motion, 'topRod'))
    else if (part === 'side.interlock' || part === 'side.pin') hintText(actionLabel(piece.item))
    else if (part === 'side.breaker') hintText(actionLabel(piece.item))
    else if (part === 'ground.op' || part === 'ground' || part === 'ground.blades' || part === 'ground.rod')
      hintText(actionLabel(piece.item))
    else if (
      part === 'core' ||
      part === 'core.ct' ||
      part === 'core.insulator' ||
      part === 'core.contact' ||
      part === 'core.coil'
    )
      tryAction(dispatch('core'))
    else if (
      touch &&
      lastTap &&
      performance.now() - lastTap.time < 340 &&
      Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 32 &&
      lastTap.piece === piece
    ) {
      lastTap = undefined
      focusPiece(piece)
      return
    } else {
      lastTap = touch ? { time: performance.now(), x: e.clientX, y: e.clientY, piece } : undefined
      highlight(piece)
      return
    }
    if (touch) {
      lastTap = undefined
      hintText(hint.hidden ? piece.item.title : piece.item.title + ' · ' + hint.textContent)
    }
  })
  function cancelPointer(e: PointerEvent) {
    if (gesture?.id === e.pointerId) release()
  }
  canvas.addEventListener('pointercancel', cancelPointer)
  canvas.addEventListener('lostpointercapture', cancelPointer)
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return
    hoverEvent = undefined
    if (!motion.heldButton && !motion.tripHeld && !turning) highlight()
  })
  canvas.addEventListener('dblclick', () => {
    if (
      !lastClick ||
      serviceKey(lastClick.item) ||
      lastClick.item.part === 'door.plate' ||
      lastClick.item.part in BUTTON_PARTS ||
      lastClick.item.part === 'side.handle'
    )
      return
    focusPiece(lastClick)
  })

  const savedLighting = readPreference('lighting')
  const savedStage = readPreference('stage')
  const defaultLighting = realistic ? 'industrial' : 'studio'
  let lighting: LightingPreset = isLightingPreset(savedLighting) ? savedLighting : defaultLighting
  let background: StagePreset = savedStage === 'slate' || savedStage === 'dark' ? savedStage : 'factory'
  function applyLightingAndStage(light: LightingPreset, backdrop: StagePreset) {
    if (lighting !== light) transition.begin('正在调整光照')
    else if (background !== backdrop) transition.begin('正在切换背景')
    lighting = light
    background = backdrop
    document.body.dataset.stage = backdrop
    if (themeMeta) themeMeta.content = STAGE_THEME_COLOR[backdrop]
    lightingButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lighting === light)))
    stageButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stage === backdrop)))
    invalidate()
  }
  applyLightingAndStage(lighting, background)

  const curriculum =
    import.meta.env.DEV && new URLSearchParams(location.search).get('course') === 'door'
      ? (await import('./door-course')).doorCourse
      : fullCourse
  const player = new Player(motion, assembly.targetsAvailable, curriculum)
  player.reset('free', initialFreeAxes)
  const button = (id: string) => el(id) as HTMLButtonElement
  const compact = matchMedia('(max-width:1100px),(max-height:640px)')
  const main = canvas.parentElement!
  const lessons = lessonPanel(player, canvas, compact, {
    startStep,
    freeze,
    resume: resumeLesson,
    emphasize: emphasis,
    pick: (event) => {
      const item = pick(event)?.item
      return item?.tag ?? item?.part
    },
  })
  let manualView = false
  let returning: { from: Shot; elapsed: number } | undefined
  function takeLessonView() {
    if (!player.active || player.state === 'catalog' || player.error) return
    manualView = true
    el('lesson-return').hidden = false
    returning = undefined
  }
  let inLesson = false
  const taskLight = new T.PointLight(0xfff6e5, 0, 0.68, 2)
  if (realistic) scene.add(taskLight)
  const guide = el('door-guide'),
    pin = button('guide-pin'),
    toast = el('guide-toast')
  let toastTimer = 0
  let progress: ReturnType<typeof doorProgress> | undefined
  let locatePin = false
  window.addEventListener('resize', () => {
    if (progress) locatePin = true
  })
  controls.addEventListener('change', () => {
    if (progress) locatePin = true
  })
  function notify(text: string, warning = true) {
    clearTimeout(toastTimer)
    toast.textContent = text
    toast.classList.toggle('warning', warning)
    toast.hidden = false
    toastTimer = window.setTimeout(() => (toast.hidden = true), warning ? 3200 : 2000)
  }
  function cancelGuide() {
    toast.hidden = guide.hidden = pin.hidden = true
    if (!progress) return
    progress = undefined
    clear()
    emphasis()
  }
  function locateStep() {
    if (!progress || !motion.stable) return
    if (mode !== 'solid') display('solid')
    if (clipAxis !== 'off') applyClip('off')
    move({ ...cameraShot(progress.current.shot), name: 'focus' })
    locatePin = true
  }
  function syncGuide() {
    if (player.active || motion.core || motion.breaker) return cancelGuide()
    if (!motion.stable) {
      pin.hidden = true
      locatePin = true
      return
    }
    const next = doorProgress(motion, progress?.steps ?? [])
    if (!next.current) {
      cancelGuide()
      notify('✓ 前门已打开', false)
      return
    }
    if (
      progress?.current !== next.current ||
      progress.index !== next.index ||
      progress.steps.length !== next.steps.length
    ) {
      progress = next
      toast.hidden = true
      guide.hidden = false
      el('guide-count').textContent = next.index + ' / ' + next.steps.length
      el('guide-action').textContent = next.current.label
      pin.setAttribute('aria-label', next.current.label)
      const bar = el('guide-progress') as HTMLProgressElement
      bar.max = next.steps.length
      bar.value = next.index
      emphasis()
      locateStep()
    }
    if (tween || navigating) {
      pin.hidden = true
      locatePin = true
    } else if (locatePin) {
      camera.updateMatrixWorld()
      placePin(pin, canvas, camera, assembly.pieces, next.current.parts, pick)
      locatePin = false
    }
  }
  el('guide-close').onclick = cancelGuide
  el('guide-locate').onclick = locateStep
  pin.onclick = () => {
    if (progress && motion.stable && !pin.hidden) operateDoor(progress.current)
  }

  function emphasis() {
    const active = player.active && player.state !== 'catalog' && !player.error
    const cue = active ? player.cue : null
    assembly.teach(
      player.serviceVisible,
      progress?.current.parts ?? (cue ? player.highlights : []),
      cue?.isolate,
    )
    taskLight.intensity = 0
    if (cue && realistic) {
      const { eye, center } = cameraShot(player.to)
      taskLight.position.copy(eye).sub(center).setLength(0.26).add(center)
      taskLight.intensity = 0.062
    }
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }
  function screen() {
    if (inLesson !== player.active) {
      inLesson = player.active
      emphasis()
    }
    const showing = player.active && player.state !== 'catalog'
    document.body.classList.toggle('teaching', player.active)
    main.classList.toggle('show-player', showing)
    el('teach').textContent = player.active ? '自由观察' : '操作演示'
    lessons.layout()
    resize()
  }
  compact.addEventListener('change', screen)
  function cameraShot([x, y, z, a, b, c, d]: LessonShot): Shot {
    const center = v(x, y, z).multiplyScalar(0.001)
    return {
      center,
      eye: v(a, b, c)
        .normalize()
        .multiplyScalar(d * Math.max(1, 1.42 / camera.aspect))
        .add(center),
      name: 'lesson',
    }
  }
  function lessonShot() {
    return interpolate(cameraShot(player.from), cameraShot(player.to), player.cameraFraction)
  }
  window.addEventListener('resize', () => {
    if (view === 'lesson' && !manualView && !returning) move(lessonShot(), true)
  })
  function showCue() {
    if (player.error) {
      assembly.teach(false, [])
      display('solid')
      go('home', true)
    } else {
      if (mode !== player.cue.display) display(player.cue.display)
      emphasis()
      if (!manualView) move(lessonShot(), true)
    }
    pose()
    lessons.render()
  }
  function startStep() {
    manualView = false
    el('lesson-return').hidden = true
    returning = undefined
    release()
    screen()
    showCue()
  }
  function freeze() {
    player.pause()
    if (returning) takeLessonView()
    returning = undefined
    release()
    lessons.render()
  }
  button('teach').disabled = false
  el('teach').onclick = () => {
    const enter = !player.active
    reset()
    if (enter) {
      player.reset('catalog')
      screen()
    }
  }
  function returnToLesson() {
    manualView = false
    el('lesson-return').hidden = true
    const from = current()
    const target = lessonShot()
    const changed =
      from.eye.distanceToSquared(target.eye) + from.center.distanceToSquared(target.center) > 1e-8
    if (changed && player.playing && !reduced.matches) {
      tween = undefined
      returning = { from, elapsed: 0 }
    } else move(target, !changed)
  }
  el('lesson-return').onclick = returnToLesson
  function resumeLesson() {
    release()
    player.resume()
    returnToLesson()
    lessons.render()
  }
  function lessonFrame(dt: number) {
    if (returning) {
      returning.elapsed += dt * player.rate
      move(interpolate(returning.from, lessonShot(), returning.elapsed / 0.58), true)
      if (returning.elapsed >= 0.58) returning = undefined
      return
    }
    const still = player.holding
    const old = player.cue
    player.tick(dt)
    if (old !== player.cue || !player.playing) showCue()
    else {
      if (!still) {
        if (!manualView) move(lessonShot(), true)
        pose()
      }
      lessons.updateTime()
    }
  }

  const stageSelect = document.querySelector<HTMLSelectElement>('#free-stage')!
  mountSnapshots(motion)
  stageSelect.onchange = () => {
    const stage = freeStages[stageSelect.selectedIndex - 1]
    stageSelect.value = ''
    if (stage && !player.active) {
      reset(stage.axes)
      if (stage.focus === 'knob') {
        previous = current()
        move({ ...cameraShot([152, 1178, 507, 1, 0.16, 0.12, 0.235]), name: 'focus' }, true)
      }
    }
  }

  function reset(axes: Axis[] = initialFreeAxes) {
    cancelGuide()
    flow.reset()
    showPanel(null)
    returning = undefined
    player.reset('free', axes)
    direction = ''
    lastCore = motion.core
    emphasis()
    release()
    activeTouches.clear()
    lastTap = undefined
    screen()
    lastClick = undefined
    scrollUntil = 0
    applyClip('off', 0.5, false)
    pose()
    display('solid', true)
    go('home', true)
    updateState()
    markSnapshot(
      freeStages.findIndex((s) => s.axes === axes),
      motion,
    )
  }

  modes.forEach((b) => (b.onclick = () => display(b.dataset.mode as Mode)))
  viewButtons.forEach((b) => (b.onclick = () => go(b.dataset.view!)))
  lightingButtons.forEach((b) => {
    const value = b.dataset.lighting as LightingPreset
    b.onclick = () => {
      const backdrop = value === 'studio' ? (background === 'slate' ? 'slate' : 'dark') : 'factory'
      applyLightingAndStage(value, backdrop)
      savePreference('lighting', value)
      savePreference('stage', backdrop)
    }
  })
  stageButtons.forEach((b) => {
    const value = b.dataset.stage as StagePreset
    b.onclick = () => {
      applyLightingAndStage(lighting, value)
      savePreference('stage', value)
    }
  })
  for (const section of mechPanel.querySelectorAll<HTMLDetailsElement>('details[name]')) {
    section.ontoggle = () => {
      if (section.open && !mechPanel.hidden) section.scrollIntoView({ block: 'start' })
    }
  }
  el('panel-crank').onclick = crankView
  focusButtons.forEach(
    (b) =>
      (b.onclick = () => {
        const view = b.dataset.focus!
        if (view === 'service') go('front')
        else focusMechanism(view)
        const part =
          view === 'ground'
            ? 'ground.blades'
            : view === 'core'
              ? 'core'
              : view === 'service'
                ? 'track'
                : b.closest('#breaker')
                  ? 'side.breaker'
                  : 'side.interlock'
        highlight(
          assembly.pieces.find(
            (p) => p.item.part === part || (view === 'service' && p.item.joint === 'track'),
          ),
        )
      }),
  )

  function showPanel(panel: HTMLElement | null) {
    mechPanel.hidden = panel !== mechPanel
    flow.show(panel)
    clipBar.hidden = panel !== clipBar
    mechToggle.setAttribute('aria-expanded', String(!mechPanel.hidden))
    clipToggle.setAttribute('aria-pressed', String(!clipBar.hidden || clipAxis !== 'off'))
    if (panel === mechPanel) updateState()
  }

  clipToggle.onclick = () => showPanel(clipBar.hidden ? clipBar : null)
  clipButtons.forEach((b) => (b.onclick = () => applyClip(b.dataset.clip as ClipAxis)))
  clipPos.oninput = () => applyClip(clipAxis, Number(clipPos.value) / 100, clipInverted)
  clipInvert.onclick = () => applyClip(clipAxis, clipRatio, !clipInverted)

  let mechOrigin: HTMLButtonElement = mechToggle
  function openMechanism(origin: HTMLButtonElement) {
    mechOrigin = origin
    showPanel(mechPanel)
    const group = origin.dataset.mechanism
    if (group) (el(group) as HTMLDetailsElement).open = true
    const selected = mechPanel.querySelector<HTMLElement>('details[open] > summary')
    const target = selected ?? el('mech-close')
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'nearest' })
  }
  for (const row of document.querySelectorAll<HTMLButtonElement>('[data-mechanism]')) {
    row.onclick = () => openMechanism(row)
  }
  mechToggle.onclick = () => (mechPanel.hidden ? openMechanism(mechToggle) : showPanel(null))
  el('mech-close').onclick = () => {
    showPanel(null)
    mechOrigin.focus({ preventScroll: true })
  }

  el('back').onclick = back
  el('panel').onclick = panel
  el('crank').onclick = crankView
  el('reset').onclick = () => reset()
  const nativeHost = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean }
    go?: { main?: { App?: { ToggleFullscreen?: () => Promise<boolean> } } }
  }
  const isNativeMobile = Boolean(nativeHost.Capacitor?.isNativePlatform?.())
  if (isNativeMobile) {
    document.body.classList.add('native-mobile')
    el('full').hidden = true
  }
  const toggleFullscreen = async () => {
    if (nativeHost.go?.main?.App?.ToggleFullscreen) {
      await nativeHost.go.main.App.ToggleFullscreen()
      return
    }
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  workspace(freeze)
  el('full').onclick = () => toggleFullscreen().catch(() => notify('当前窗口不支持全屏显示'))
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lessons.closeMenu()) return
    if (e.key === 'Escape') progress ? cancelGuide() : player.active ? reset() : back()
    else if (e.key === 'F11' && nativeHost.go?.main?.App?.ToggleFullscreen) {
      e.preventDefault()
      void toggleFullscreen()
    }
  })

  let last = performance.now(),
    paused = false
  function pause() {
    activeTouches.clear()
    lastTap = undefined
    if (player.active) {
      freeze()
      paused = true
      return
    }
    release()
    dispatch('cancelPresses')
    updateState()
    pose()
    clear()
    paused = true
    invalidate()
  }
  function resume() {
    last = performance.now()
    paused = false
  }
  window.addEventListener('blur', pause)
  window.addEventListener('focus', resume)
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()))

  const flow = mountFlow(camera, assembly, player, showPanel, () => mode, display)
  let refineAt = 0,
    lastPreview = false
  pose()
  updateState()
  applyClip('off', 0.5, false)

  function freeFrame(dt: number) {
    if (!motion.advance(dt, true)) return
    pose()
    updateState()
    invalidate()
  }

  const probe = import.meta.env.DEV && new URLSearchParams(location.search).get('verify')
  if (probe === 'manual') {
    const { pickingProbe } = await import('../../verification')
    Object.assign(window, { __trainingTest: pickingProbe(canvas, camera, assembly.pickTargets, pick) })
  }
  if (probe === 'lesson') {
    const available = assembly.targetsAvailable
    Object.assign(window, { __trainingTest: { lessonFrame, player, motion, camera, controls, available } })
  }

  function frame(now: number) {
    const dt = Math.max(0, now - last) / 1000
    last = now
    if (!paused && (probe !== 'lesson' || !player.active)) advanceSession(dt, player, lessonFrame, freeFrame)
    if (tween) {
      const { from, to, start } = tween
      const t = Math.min(1, (now - start) / 430)
      const shot = interpolate(from, to, t)
      controls.target.copy(shot.center)
      camera.position.copy(shot.eye)
      controls.update()
      if (t === 1) {
        tween = undefined
        if (view === 'panel') hintText('按住电合 / 电分 / 复位按钮，松开回弹')
      }
    }
    if (progress) syncGuide()
    if (hoverEvent && !motion.moving && !gesture) {
      highlight(pick(hoverEvent))
      hoverEvent = undefined
    }
    // A circuit question needs the full route, even after a direct step jump.
    const animateFlow = player.playing || (player.waiting && player.currentVisible)
    const flowTime = paused || returning ? 0 : !player.active ? dt : animateFlow ? dt * player.rate : 0
    const paths = flow.observe()
    if (!transition.ready()) {
      requestAnimationFrame(frame)
      return
    }
    if (transition.advance(now)) {
      if (!transition.fading) renderer.shadowMap.needsUpdate = true
      invalidate()
    }
    const redraw =
      dirty || (refineAt > 0 && now >= refineAt && (!gesture?.drag || motion.heldButton !== null))
    if (redraw) {
      renderQuality()
      if (env.getLighting() !== lighting) env.setLighting(lighting)
      if (env.getStage() !== background) env.setStage(background)
      const highDetail = quality !== 'standard'
      const preview =
        (player.playing && !player.holding) ||
        !!turning ||
        !!tween ||
        motion.anyMoving ||
        (!navigating && now < scrollUntil)
      if (!highDetail && lastPreview && !preview) renderer.shadowMap.needsUpdate = true
      lastPreview = preview
      assembly.detail(!highDetail && preview)
      refineAt = preview ? now + 180 : 0
      if (realistic && player.active && player.state === 'catalog') {
        taskLight.position.copy(camera.position).sub(controls.target).setLength(0.32).add(controls.target)
        taskLight.intensity = 0.085
      }
      drawAxes()
      renderer.render(scene, camera)
      dirty = false
      if (!transition.fading) canvas.dataset.display = mode
      canvas.dataset.clip =
        clipAxis === 'off' ? 'off' : `${clipAxis}:${Math.round(clipRatio * 100)}${clipInverted ? '-' : '+'}`
      canvas.dataset.lighting = lighting
      canvas.dataset.stage = background
      canvas.dataset.door = motion.door.toFixed(3)
      canvas.dataset.crank = motion.crank.toFixed(5)
      canvas.dataset.press = motion.press.toFixed(3)
      canvas.dataset.pressMiddle = motion.pressMiddle.toFixed(3)
      canvas.dataset.pressLower = motion.pressLower.toFixed(3)
      canvas.dataset.latchLeft = motion.latchLeft.toFixed(3)
      canvas.dataset.latchRight = motion.latchRight.toFixed(3)
      canvas.dataset.interlock = motion.interlock.toFixed(3)
      canvas.dataset.breaker = motion.breaker.toFixed(3)
      canvas.dataset.closeStroke = motion.closeStroke.toFixed(3)
      canvas.dataset.groundTool = String(motion.service.groundTool)
      canvas.dataset.breakerTool = String(motion.service.breakerTool)
      canvas.dataset.trip = motion.trip.toFixed(3)
      canvas.dataset.ground = motion.ground.toFixed(3)
      canvas.dataset.drive = motion.drive.toFixed(3)
      canvas.dataset.core = motion.core.toFixed(3)
      canvas.dataset.outside = motion.service.outside.toFixed(3)
      canvas.dataset.rack = motion.service.rack.toFixed(3)
      canvas.dataset.legs = motion.service.legs.toFixed(3)
      canvas.dataset.triangles = String(renderer.info.render.triangles)
      canvas.dataset.calls = String(renderer.info.render.calls)
      const enhance =
        highDetail &&
        (quality === 'ultra' || (!preview && !navigating)) &&
        !transition.fading &&
        mode !== 'ghost' &&
        clipAxis === 'off' &&
        (!player.active || realistic) &&
        drive.hidden
      if (enhance) {
        occlude ??= createOcclusion(renderer)
        occlude(scene, camera)
      }
      canvas.dataset.ao = String(enhance)
      const visible = !drive.hidden && !inset.hidden
      if (visible) insetView.draw(inset.getBoundingClientRect())
      canvas.dataset.insetCalls = visible ? String(renderer.info.render.calls) : '0'
      transition.drawn()
    }
    flow.draw(paths, flowTime, redraw)
    requestAnimationFrame(frame)
  }
  // Opt-in fixed shots for repeatable material comparisons. Keep orbit and mechanism controls live.
  if (new URLSearchParams(location.search).has('compare')) {
    window.addEventListener('keydown', ({ key }) => {
      if (key === '1') focus(v(0, 0.53, 0.06), v(0.74, 0.33, 1.15), 3.72)
      if (key === '2') focus(v(0.36, 0.795, 0.735), v(0.72, 0.28, 1), 0.94)
      if (key === '3') focus(v(0, 0.68, 0.24), v(0.12, 0.12, 1), 2.25)
    })
  }
  const inspection = curriculum.chapters.find((c) => c.steps[0]?.id === '07.1')
  if (inspection && new URLSearchParams(location.search).get('shot') === '07.1') {
    player.rebuild(inspection, 0)
    tween = undefined
    assembly.teach(true, [])
    pose()
    updateState()
    const shot = cameraShot([-235, 807, 650, 0.54, 0.34, 1, 1.42])
    controls.target.copy(shot.center)
    camera.position.copy(shot.eye)
    controls.update()
    renderer.shadowMap.needsUpdate = true
  }
  await stage('shaders', '正在准备表面材质与光照')
  renderQuality()
  if (env.getLighting() !== lighting) env.setLighting(lighting)
  if (env.getStage() !== background) env.setStage(background)
  await insetView.prepare()
  await prepareMaterials(renderer, scene, camera, assembly)
  await stage('render', '正在绘制首帧')
  last = performance.now()
  frame(last)
  performance.mark('assembly-ready')
  document.querySelector<HTMLElement>('.tools')!.hidden = false
}
