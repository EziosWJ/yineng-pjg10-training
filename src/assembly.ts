import { inactivePlane } from './precompile.ts'
import { carriageDiagram, electrical, protectorPlate } from './electrical.ts'
import { teachingEmission } from './current.ts'
import { applySurfacePrint, finish, finishRole, sprayLogo } from './finish.ts'
import { keypadMesh } from './keypad.ts'
import {
  Box3,
  BoxGeometry,
  CatmullRomCurve3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  NoBlending,
  NormalBlending,
  type Material,
  Plane,
  type Raycaster,
  Vector3,
  type Texture,
} from 'three'
import { decode } from '#engine/platform/view/decode.ts'
import { batch, type BatchItem } from '#engine/platform/view/batch.ts'
import { createPicker, type Piece as ViewPiece } from '#engine/platform/view/picking.ts'
import { solveShutter, rockerAxis } from './linkage.ts'
import { fittings } from './service.ts'
import type { PoseState } from './motion'

type Joint =
  | `chain.${number}`
  | 'track'
  | 'legs'
  | 'boltL'
  | 'boltR'
  | 'earthBolt'
  | 'rocker'
  | 'upperLink'
  | 'lowerLink'
  | 'crossbar'
  | 'lockFork'
  | 'lockRear'
  | 'lockSleeve'
  | 'slide'
  | 'input'
  | 'spindle'
  | 'strap'
  | 'fixed'
  | 'crank'
  | 'door'
  | 'door.upper'
  | 'door.spring'
  | 'door.middle'
  | 'door.middle.spring'
  | 'door.lower'
  | 'door.lower.spring'
  | 'latch.left'
  | 'latch.right'
  | 'lock'
  | 'topKnob'
  | 'side.interlock'
  | 'side.pin'
  | 'side.rod'
  | 'side.breaker'
  | 'side.handle'
  | 'ground.op'
  | 'ground.rod'
  | 'ground'
  | 'core'
  | 'core.closeArm'
  | 'core.shutter'

type Layer = 'shell' | 'inside' | 'frame'
export type ClipAxis = 'off' | 'x' | 'y' | 'z'

interface Instance extends BatchItem {
  tag?: string
  key: number
  mat: string
  joint: Joint
  layer: Layer
  part: string
  title: string
  keypad?: boolean
}
export interface Rig {
  crankPivot: number[]
  crankRadians: number
  gripRadius: number
  chain: number[][]
  lift: number
  floorY: number
  trackPivot: number[]
  legPivot: number[]
  pivot: number[]
  previewRadians: number
  faceLocal: number[]
  travel: number
  springTravel: number
  auxTravel: number
  auxSpringTravel: number
  latchLeftPivot: number[]
  latchRightPivot: number[]
  latchUnlockRadians: number
  lockPivot: number[]
  topKnobPivot: number[]
  topKnobRestRadians: number
  lockTravelZ: number
  interlockPivot: number[]
  interlockRadians: number
  interlockPinTravelY: number
  interlockPinStart: number
  interlockRodTravelZ: number
  breakerPivot: number[]
  breakerRadians: number
  tripPivot: number[]
  tripRadians: number
  groundOpPivot: number[]
  groundBladePivot: number[]
  groundCrankArmYZ: number[]
  groundOpenRadians: number
  coreWorkTravelZ: number
  shutterTravelY: number
  coreRailBoundsZ: number[]
  coreCabinetRangeMm: number[]
  coreExternalRangeMm: number[]
}
interface MaterialSpec {
  color: string
  metalness: number
  roughness: number
  clearcoat?: number
  clearcoatRoughness?: number
  envMapIntensity?: number
  reflectivity?: number
  ior?: number
  sheen?: number
  sheenRoughness?: number
  sheenColor?: string
  transparent?: boolean
  opacity?: number
  depthWrite?: boolean
}
export type Piece = ViewPiece<Instance>
export type Mode = 'solid' | 'ghost' | 'hidden'
export const shellOpacity = { solid: 1, ghost: 0.115, hidden: 0 }

function makePivot(parent: Group, coords: number[]) {
  const pivot = new Group()
  const holder = new Group()
  pivot.position.fromArray(coords)
  holder.position.copy(pivot.position).negate()
  parent.add(pivot)
  pivot.add(holder)
  return { pivot, holder }
}

export async function loadAssembly(response?: Response, plates?: Texture, realistic = false, logo?: Texture) {
  const { meta, shapes } = await decode<Instance, Rig, MaterialSpec>(
    response ?? (await fetch('./generated/assembly.bin')),
  )
  // Facing the cabinet, insertion is counterclockwise (+Z). Keep the CAD turn count.
  const rig = { ...meta.rig, crankRadians: Math.abs(meta.rig.crankRadians) }
  const group = new Group()

  const { pivot: hinge, holder: door } = makePivot(group, rig.pivot)
  const buttonUpper = new Group(),
    springUpper = new Group(),
    buttonMiddle = new Group(),
    springMiddle = new Group(),
    buttonLower = new Group(),
    springLower = new Group()
  door.add(buttonUpper, springUpper, buttonMiddle, springMiddle, buttonLower, springLower)

  const { pivot: axle, holder: crank } = makePivot(group, rig.crankPivot)
  const { pivot: latchLeftPivot, holder: latchLeft } = makePivot(door, rig.latchLeftPivot)
  const { pivot: latchRightPivot, holder: latchRight } = makePivot(door, rig.latchRightPivot)
  const { pivot: lockPivot, holder: lockGroup } = makePivot(group, rig.lockPivot)
  const knob = makePivot(group, rig.topKnobPivot)

  const { pivot: interlockPivot, holder: sideInterlock } = makePivot(group, rig.interlockPivot)
  const sidePin = new Group()
  group.add(sidePin)
  const { pivot: rodPivot, holder: sideRod } = makePivot(group, [0.3569, 0.577654, 0])
  const { pivot: breakerPivot, holder: sideBreaker } = makePivot(group, rig.breakerPivot)
  const { pivot: tripPivot, holder: sideHandle } = makePivot(group, rig.tripPivot)

  const { pivot: groundOpPivot, holder: groundOp } = makePivot(group, rig.groundOpPivot)
  const { pivot: groundBladePivot, holder: groundBlade } = makePivot(group, rig.groundBladePivot)
  const groundRod = new Group()
  group.add(groundRod)

  const coreGroup = new Group(),
    shutterGroup = new Group()
  group.add(coreGroup, shutterGroup)
  const closeArm = makePivot(coreGroup, [0, 0.738654, 0.483998])

  const track = makePivot(group, rig.trackPivot)
  const support = makePivot(track.holder, rig.legPivot)
  const slide = new Group(),
    crossbar = new Group()
  group.add(slide, crossbar)
  // V2 pin centres (2937 on the crank plate, 722 on the crossbar), in metres.
  const forkPin = new Vector3(0.2639, 0.445145, 0.418295)
  const rearPin = new Vector3(0.2639, 0.473654, 0.179998)
  const lockFork = makePivot(sideInterlock, forkPin.toArray())
  const lockRear = makePivot(crossbar, rearPin.toArray())
  const lockSleeve = makePivot(group, forkPin.clone().lerp(rearPin, 0.5).toArray())
  const lockTieRest = rearPin.clone().sub(forkPin)
  const lockShaft = new Mesh(
    new BoxGeometry(0.022, 0.022, lockTieRest.length()),
    new MeshPhysicalMaterial({ color: 0x4b5058, metalness: 0.82, roughness: 0.3 }),
  )
  lockSleeve.pivot.add(lockShaft)
  const tieAngle = Math.atan2(-lockTieRest.y, lockTieRest.z)
  lockSleeve.holder.rotation.x = -tieAngle
  const pinOffset = forkPin.clone().sub(interlockPivot.position)
  const xAxis = new Vector3(1, 0, 0)

  function poseLockTie() {
    const turn = interlockPivot.rotation.x
    const front = pinOffset.clone().applyAxisAngle(xAxis, turn).add(interlockPivot.position)
    const rear = rearPin.clone().add(crossbar.position)
    const tie = rear.clone().sub(front)
    const angle = Math.atan2(-tie.y, tie.z)
    lockFork.pivot.rotation.x = angle - tieAngle - turn
    lockRear.pivot.rotation.x = angle - tieAngle
    // Share the ~20 mm change in pin spacing between the two threaded ends.
    lockSleeve.pivot.position.copy(front).lerp(rear, 0.5)
    lockSleeve.pivot.rotation.x = angle
    // Empty-cabinet travel moves only the crossbar. Extend the schematic sleeve
    // past the thread overlap without rotating the stationary lock shaft.
    lockSleeve.pivot.scale.z = tie.length() / lockTieRest.length
  }

  const rocker = makePivot(group, rockerAxis)
  const rest = solveShutter(0)
  const upper = makePivot(rocker.holder, rest.upperOrigin)
  const lower = makePivot(rocker.holder, rest.lowerOrigin)
  const spindle = makePivot(group, [-0.0011, 0.424154, 0])
  const input = makePivot(group, [-0.0011, 0.304154, 0])
  const strap = makePivot(group, [0.0989, 0.40215, 0.487998])
  const bolts = {
    boltL: makePivot(slide, [-0.0411, 0.429154, 0.568]),
    boltR: makePivot(slide, [0.0389, 0.429154, 0.568]),
    earthBolt: makePivot(slide, [0.0989, 0.461654, 0.561]),
  }
  const path = new CatmullRomCurve3(
    rig.chain.map((p) => new Vector3().fromArray(p)),
    true,
    'catmullrom',
  )
  const links = rig.chain.map((p, i) => {
    const link = makePivot(group, p)
    const tangent = path.getTangent(i / rig.chain.length)
    return { ...link, angle: Math.atan2(tangent.y, tangent.x) }
  })
  const joints: Record<Joint, Group> = {
    track: track.holder,
    legs: support.holder,
    slide,
    crossbar,
    lockFork: lockFork.holder,
    lockRear: lockRear.holder,
    lockSleeve: lockSleeve.holder,
    rocker: rocker.holder,
    upperLink: upper.holder,
    lowerLink: lower.holder,
    spindle: spindle.holder,
    input: input.holder,
    strap: strap.holder,
    boltL: bolts.boltL.holder,
    boltR: bolts.boltR.holder,
    earthBolt: bolts.earthBolt.holder,
    fixed: group,
    door,
    'door.upper': buttonUpper,
    'door.spring': springUpper,
    'door.middle': buttonMiddle,
    'door.middle.spring': springMiddle,
    'door.lower': buttonLower,
    'door.lower.spring': springLower,
    crank,
    'latch.left': latchLeft,
    'latch.right': latchRight,
    lock: lockGroup,
    topKnob: knob.holder,
    'side.interlock': sideInterlock,
    'side.pin': sidePin,
    'side.rod': sideRod,
    'side.breaker': sideBreaker,
    'side.handle': sideHandle,
    'ground.op': groundOp,
    'ground.rod': groundRod,
    ground: groundBlade,
    core: coreGroup,
    'core.closeArm': closeArm.holder,
    'core.shutter': shutterGroup,
  }

  links.forEach((link, i) => (joints[`chain.${i}`] = link.holder))
  const extras = fittings(group, coreGroup, support.holder, rig, hinge, realistic)
  const labels = new Map<Mesh<BufferGeometry, MeshPhysicalMaterial>, string>()
  const targetsAvailable = new Set(extras.tags.values())
  let servicing = false
  function teach(service: boolean, highlights: string[], isolate?: string[]) {
    servicing = service
    keypad.mesh.layers.set(isolate ? 1 : 0)
    for (const mesh of [devices.hmi, ...devices.interior]) mesh.layers.set(isolate ? 1 : 0)
    for (const [mesh, id] of [...labels, ...extras.tags]) {
      const target = id === 'slidingTie' ? 'core.shutter' : id
      mesh.layers.set(!isolate || isolate.includes(target) ? 0 : 1)
      mesh.material.emissive.setHex(teachingEmission(target, highlights.includes(target), mesh.material.color))
    }
  }
  const wheels: { pivot: Group; radius: number }[] = []
  // Only the two barrel shells receive paint. Their cable flanges share the same enamel.
  const isBarrel = (item: Instance) => item.title.endsWith('筒(10KV) - φ468')
  const diagram = realistic ? carriageDiagram(logo) : null
  const protector = protectorPlate(logo)
  const includeInPreview = (item: Instance, diagonal: number) =>
    diagonal > 0.032 ||
    item.joint !== 'fixed' ||
    (item.part !== 'fixed' && item.part !== 'case' && item.part !== 'core')
  const batches = new Map<string, Instance[]>()
  for (const item of meta.items) {
    const key =
      protector && item.title === '保护器 6A3'
        ? 'print/protector'
        : logo && isBarrel(item)
          ? 'logo/barrels'
          : item.tag === 'wheels'
            ? `wheel/${item.key}`
            : [item.joint, item.layer, realistic ? finishRole(item) : item.mat, item.tag ?? item.part].join(
                '/',
              )
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key)!.push(item)
  }
  const pieces: Piece[] = []
  const levels: ReturnType<typeof batch>[] = []
  const allMaterials: Material[] = Array.from(extras.tags.keys(), (mesh) => mesh.material)
  const shell: {
    mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>
    baseTransparent: boolean
    baseOpacity: number
    baseClearcoat: number
  }[] = []
  const inside: Mesh[] = []
  const overallBounds = new Box3()

  const finishes: Array<{ material: MeshPhysicalMaterial; spec: MaterialSpec; enamel: boolean }> = []
  for (const items of batches.values()) {
    const { mat, joint, layer } = items[0]
    const spec = meta.materials[mat]
    const material = new MeshPhysicalMaterial({
      ...spec,
      map: items[0].plate ? (plates ?? null) : null,
      side: DoubleSide,
      clipShadows: true,
    })
    const role = finishRole(items[0])
    if (realistic) finish(material, role)
    else if (mat === 'enamel' || mat === 'steel' || mat === 'bright') {
      finishes.push({ material, spec, enamel: mat === 'enamel' })
    }
    if (!realistic && mat === 'enamel') {
      // Local coordinates keep the powder coat attached during door motion.
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 paintPosition;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\npaintPosition = position;',
          )
        shader.fragmentShader =
          'varying vec3 paintPosition;\n' +
          shader.fragmentShader.replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
          vec3 grain = paintPosition * 900.0;
          float weight = 1.0 - smoothstep(0.45, 1.6, length(fwidth(grain)));
          vec3 cell = fract(floor(grain) * vec3(.1031,.11369,.13787));
          cell += dot(cell, cell.yzx + 19.19);
          roughnessFactor += weight * .085 * (fract((cell.x + cell.y) * cell.z) - .5);`,
          )
      }
    }
    if (diagram && role === 'diagram') applySurfacePrint(material, diagram, 'diagram')
    if (protector && items[0].title === '保护器 6A3') applySurfacePrint(material, protector, 'protector')
    if (logo) {
      if (items.some((item) => item.title === '前门盖')) sprayLogo(material, logo, 'door')
      else if (isBarrel(items[0])) sprayLogo(material, logo, 'cylinder')
    }
    allMaterials.push(material)
    const baseTransparent = Boolean(spec.transparent)
    // The two-sided protective glass also attenuates the backlit LCD behind it.
    const baseOpacity = mat === 'glass' ? 0.17 : spec.opacity ?? 1
    material.opacity = baseOpacity
    material.depthWrite = spec.depthWrite ?? !baseTransparent
    const baseClearcoat = material.clearcoat
    const level = batch(items, shapes, material, pieces, includeInPreview)
    levels.push(level)
    const { mesh } = level
    mesh.castShadow = !baseTransparent
    mesh.receiveShadow = true
    if (layer === 'shell') {
      shell.push({ mesh, baseTransparent, baseOpacity, baseClearcoat })
    }
    if (layer === 'inside') inside.push(mesh)
    const tag = items[0].tag ?? items[0].part
    targetsAvailable.add(tag)
    labels.set(mesh, tag)
    if (tag === 'wheels') {
      const { bounds } = pieces[pieces.length - 1]
      const { pivot, holder } = makePivot(coreGroup, bounds.getCenter(new Vector3()).toArray())
      holder.add(mesh)
      wheels.push({ pivot, radius: (bounds.max.z - bounds.min.z) / 2 })
    } else joints[joint].add(mesh)
  }

  // The two source rails stop 2 mm short of the deployed frame. Keep the
  // source faces intact, and model the contact strip separately.
  const bridges = [-0.1826, 0.1804].map((x) => {
    const material = new MeshPhysicalMaterial(meta.materials.steel)
    allMaterials.push(material)
    const lip = new Mesh(new BoxGeometry(0.015, 0.003, 0.002), material)
    lip.position.set(x, 0.400154, 0.597998)
    group.add(lip)
    labels.set(lip, x < 0 ? 'rail.left' : 'rail.right')
    return lip
  })
  const tie = pieces.find((p) => p.item.tag === 'slidingTie')!
  const tiePos = tie.mesh.geometry.getAttribute('position') as BufferAttribute
  const tieRest = tiePos.array.slice()
  const ends = pieces
    .filter((p) => p.mesh === tie.mesh)
    .map((p) => {
      const indices = p.mesh.geometry.index!.array.subarray(p.start, p.start + p.count)
      return { p, indices }
    })
  function slideTies(slip: { x: number; y: number }) {
    for (let i = 0; i < tiePos.count; i++) {
      const y = tieRest[i * 3 + 1],
        z = tieRest[i * 3 + 2]
      if (z > 0.07) tiePos.setXYZ(i, tieRest[i * 3], y + slip.x, z + slip.y)
    }
    tiePos.needsUpdate = true
    tie.mesh.geometry.computeBoundingSphere()
    const v = new Vector3()
    for (const { p, indices } of ends) {
      p.bounds.makeEmpty()
      for (const k of indices) p.bounds.expandByPoint(v.fromBufferAttribute(tiePos, k))
    }
  }
  const copper = pieces.find((p) => p.item.joint === 'strap')!
  const attr = copper.mesh.geometry.getAttribute('position') as BufferAttribute
  const original = attr.array.slice()
  let lastTravel = 0
  function flex(travel: number) {
    if (lastTravel === travel) return
    lastTravel = travel
    for (let i = 0; i < attr.count; i++) {
      const y = original[i * 3 + 1],
        z = original[i * 3 + 2]
      // Preserve both end tabs. The return bend takes half of the stroke.
      const weight =
        y < 0.43
          ? Math.min(0.5, Math.max(0, (0.473 - z) / 0.032))
          : Math.min(1, Math.max(0.5, 0.5 + (z - 0.473) / 0.156))
      attr.setZ(i, z + weight * travel)
    }
    attr.needsUpdate = true
    copper.mesh.geometry.computeBoundingBox()
    copper.mesh.geometry.computeBoundingSphere()
    copper.bounds.copy(copper.mesh.geometry.boundingBox!)
  }

  for (const piece of pieces) overallBounds.union(piece.bounds)

  const seat = pieces.find((p) => p.item.keypad)!
  const keys = keypadMesh(seat.bounds)
  const devices = electrical(logo)
  for (const mesh of [keys, devices.hmi]) {
    door.add(mesh)
    allMaterials.push(mesh.material)
    shell.push({ mesh, baseTransparent: false, baseOpacity: 1, baseClearcoat: 0 })
  }
  for (const mesh of devices.interior) {
    door.add(mesh)
    allMaterials.push(mesh.material)
    inside.push(mesh)
  }
  // Keep untextured surfaces on the same shader program in both modes. NoBlending
  // is the solid draw state, but does not force Three to compile an OPAQUE variant.
  // Textured solids still force alpha to one, including transparent atlas margins.
  for (const { mesh, baseTransparent } of shell) {
    const m = mesh.material
    if (!baseTransparent && !m.map) m.blending = NoBlending
  }
  const keypad: Piece = {
    mesh: keys,
    item: seat.item,
    bounds: keys.geometry.boundingBox!,
    start: 0,
    count: keys.geometry.index!.count,
  }
  const targets: Piece[] = [...pieces, keypad]
  for (const mesh of bridges) {
    const part = labels.get(mesh)!
    const template = pieces.find((p) => p.item.part === part)!
    mesh.geometry.computeBoundingBox()
    const title = '轨缝承托片（示意）'
    targets.push({
      mesh,
      item: { ...template.item, title, plate: undefined, keypad: undefined },
      bounds: mesh.geometry.boundingBox!,
      start: 0,
      count: mesh.geometry.index!.count,
    })
  }
  let reducedDetail: boolean | undefined
  function detail(low: boolean) {
    if (low === reducedDetail) return
    reducedDetail = low
    for (const { mesh, full, low: reduced } of levels) mesh.geometry.setIndex(low ? reduced : full)
  }

  let mode: Mode = 'solid',
    open = 0,
    clipAxis: ClipAxis = 'off',
    clipPlane: Plane | null = null

  function syncInsideVisibility() {
    const show = mode !== 'solid' || open > 0 || clipAxis !== 'off'
    extras.fixed.visible = extras.moving.visible = show
    for (const mesh of inside) mesh.visible = show
  }

  function pose(stateOrDoor: number | Partial<PoseState>, press = 0, turns = 0) {
    const s: PoseState =
      typeof stateOrDoor === 'number'
        ? {
            door: stateOrDoor,
            press,
            pressMiddle: 0,
            pressLower: 0,
            crank: turns,
            latchLeft: 0,
            latchRight: 0,
            interlock: 0,
            closeStroke: 0,
            breaker: 0,
            trip: 0,
            ground: 0,
            core: 0,
          }
        : {
            service: stateOrDoor.service,
            door: stateOrDoor.door ?? 0,
            press: stateOrDoor.press ?? 0,
            pressMiddle: stateOrDoor.pressMiddle ?? 0,
            pressLower: stateOrDoor.pressLower ?? 0,
            crank: stateOrDoor.crank ?? 0,
            latchLeft: stateOrDoor.latchLeft ?? 0,
            latchRight: stateOrDoor.latchRight ?? 0,
            interlock: stateOrDoor.interlock ?? 0,
            closeStroke: stateOrDoor.closeStroke ?? 0,
            breaker: stateOrDoor.breaker ?? 0,
            trip: stateOrDoor.trip ?? 0,
            ground: stateOrDoor.ground ?? 0,
            core: stateOrDoor.core ?? 0,
          }

    open = s.door
    devices.update(typeof stateOrDoor !== 'number' && !!stateOrDoor.secondaryPowered, s.breaker, s.door === 1)
    const unlock = Math.max(s.latchLeft, s.latchRight)
    // Sampled cam/seat clearance in mm, keyed to the 68 degree preview.
    const cam = unlock * 68
    const rise = cam < 40 ? cam * 0.3 : cam < 48 ? 12 + (cam - 40) * 0.625 : 17 + (cam - 48) * 0.55
    hinge.position.y = rig.pivot[1] + (rig.lift * rise) / 28
    hinge.rotation.y = s.door * rig.previewRadians
    buttonUpper.position.z = -s.press * rig.travel
    springUpper.position.z = -s.press * rig.springTravel
    buttonMiddle.position.z = -s.pressMiddle * rig.auxTravel
    springMiddle.position.z = -s.pressMiddle * rig.auxSpringTravel
    buttonLower.position.z = -s.pressLower * rig.auxTravel
    springLower.position.z = -s.pressLower * rig.auxSpringTravel

    axle.rotation.z = s.crank * rig.crankRadians
    latchLeftPivot.rotation.x = s.latchLeft * rig.latchUnlockRadians
    latchRightPivot.rotation.x = s.latchRight * rig.latchUnlockRadians
    const topRod = s.service?.topRod ?? 0
    // V2 is drawn with the rod seated in the notch and flush with the door seam.
    knob.pivot.rotation.x = (1 - (s.service?.topKnob ?? 0)) * rig.topKnobRestRadians
    lockPivot.rotation.z = ((topRod - 1) * Math.PI) / 2
    lockPivot.position.z = (1 - topRod) * rig.lockTravelZ
    const lowerRod = s.service?.lowerRod ?? 0
    rodPivot.rotation.z = (lowerRod * Math.PI) / 2

    interlockPivot.rotation.x = s.interlock * rig.interlockRadians
    const pinT = Math.max(0, Math.min(1, (s.interlock - rig.interlockPinStart) / (1 - rig.interlockPinStart)))
    sidePin.position.y = pinT * rig.interlockPinTravelY
    // V2 rod tip starts at z = 634 mm, the door seam is at 626 mm.
    rodPivot.position.z = s.interlock * rig.interlockRodTravelZ - lowerRod * 0.008
    breakerPivot.rotation.x = s.closeStroke * rig.breakerRadians
    const fork = breakerPivot.rotation.x
    closeArm.pivot.rotation.x = fork - Math.asin((24 * Math.sin(fork)) / 68)
    tripPivot.rotation.x = s.trip * rig.tripRadians

    const groundTheta = s.ground * rig.groundOpenRadians
    groundOpPivot.rotation.x = groundTheta
    groundBladePivot.rotation.x = groundTheta
    const [ry, rz] = rig.groundCrankArmYZ
    const c = Math.cos(groundTheta),
      sn = Math.sin(groundTheta)
    groundRod.position.set(0, ry * c - rz * sn - ry, ry * sn + rz * c - rz)

    const flat = (89.5 * Math.PI) / 180
    track.pivot.rotation.x = (s.service?.rack ?? 0) * flat
    support.pivot.rotation.x = -(s.service?.legs ?? 0) * flat
    for (const key of Object.keys(bolts) as (keyof typeof bolts)[]) {
      const t = s.service?.[key] ?? 0
      const { pivot, holder } = bolts[key]
      pivot.position.z = -holder.position.z + 0.105 * t
      pivot.rotation.z = t * 12
      pivot.visible = t < 1
    }
    extras.seat.visible = servicing || !!s.service?.rack

    const drive = typeof stateOrDoor === 'number' ? s.core : stateOrDoor.drive ?? s.core
    const cartTravel = s.core * rig.coreWorkTravelZ
    slide.position.z = drive * rig.coreWorkTravelZ
    spindle.pivot.rotation.z = input.pivot.rotation.z = drive * rig.crankRadians
    if (lastTravel !== slide.position.z)
      links.forEach(({ pivot, angle }, i) => {
        const u = ((i + links.length - 27 * drive) / links.length) % 1
        const tangent = path.getTangent(u)
        path.getPoint(u, pivot.position)
        pivot.rotation.z = Math.atan2(tangent.y, tangent.x) - angle
      })

    strap.pivot.rotation.x = (s.service?.strap ?? 0) * 0.55
    coreGroup.position.z = cartTravel + ((s.service?.outside ?? 0) * rig.coreExternalRangeMm[1]) / 1000
    for (const { pivot, radius } of wheels) pivot.rotation.x = coreGroup.position.z / radius
    extras.pose(s, cartTravel)
    extras.screw.visible &&= extras.seat.visible
    shutterGroup.position.y = drive * rig.shutterTravelY
    const linkage = solveShutter(shutterGroup.position.y, slide.position.z)
    if (lastTravel !== slide.position.z) slideTies(linkage.slip)
    flex(slide.position.z)
    rocker.pivot.rotation.x = linkage.turn
    upper.pivot.rotation.x = linkage.upper - linkage.turn
    lower.pivot.rotation.x = linkage.lower - linkage.turn
    crossbar.position.z = slide.position.z
    poseLockTie()

    syncInsideVisibility()
    group.updateMatrixWorld(true)
  }

  function fadeShell(opacity: number) {
    for (const { mesh, baseOpacity } of shell) {
      mesh.material.opacity = Math.min(baseOpacity, opacity)
    }
  }

  function display(next: Mode) {
    mode = next
    for (const entry of shell) {
      const ghost = mode === 'ghost'
      const { mesh, baseTransparent, baseOpacity, baseClearcoat } = entry
      const m = mesh.material
      mesh.visible = mode !== 'hidden'
      mesh.castShadow = !ghost && !baseTransparent
      // Draw the shell over the internal hover highlight and retain its own depth.
      // Otherwise the rear plates and cable boxes pop in front of the fading door.
      mesh.renderOrder = ghost ? 10 : 0
      const transparent = ghost || baseTransparent
      if ((m.map && m.transparent !== transparent) || (baseTransparent && m.forceSinglePass !== ghost))
        m.needsUpdate = true
      m.transparent = transparent
      m.blending = transparent || m.map ? NormalBlending : NoBlending
      m.opacity = ghost ? Math.min(baseOpacity, shellOpacity.ghost) : baseOpacity
      m.clearcoat = ghost ? baseClearcoat * 0.2 : baseClearcoat
      m.forceSinglePass = ghost
    }
    syncInsideVisibility()
  }

  function setClip(axis: ClipAxis, ratio = 0.5, invert = false) {
    clipAxis = axis
    if (axis === 'off') {
      clipPlane = null
      const planes = [inactivePlane]
      for (const m of allMaterials) m.clippingPlanes = planes
    } else {
      const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
      const min = overallBounds.min.getComponent(idx)
      const max = overallBounds.max.getComponent(idx)
      const coord = min + Math.min(1, Math.max(0, ratio)) * (max - min)
      const sign = invert ? 1 : -1
      const normal = new Vector3(axis === 'x' ? sign : 0, axis === 'y' ? sign : 0, axis === 'z' ? sign : 0)
      // Keeps half-space normal · p + constant >= 0
      clipPlane = new Plane(normal, -sign * coord)
      const planes = [clipPlane]
      for (const m of allMaterials) m.clippingPlanes = planes
    }
    syncInsideVisibility()
    return clipPlane
  }

  const hitTest = createPicker(targets, (item) => item.layer !== 'shell' || mode !== 'ghost')
  function pick(caster: Raycaster, point?: Vector3) {
    detail(false)
    return hitTest(caster, point, clipPlane)
  }

  pose(0, 0)
  const fittingNames: Record<string, string> = {
    screwSeat: '支架螺丝座', screw: '支架螺丝', plugA: '插头 A', plugB: '插头 B',
    cables: '小车线束', groundTool: '地刀手柄', breakerTool: '断路器手柄',
  }
  for (const [mesh, tag] of extras.tags) {
    if (!Object.hasOwn(fittingNames, tag)) continue
    targets.push({
      mesh,
      item: { key: -1, g: -1, mat: '', joint: 'fixed', layer: 'inside', part: tag, tag, title: fittingNames[tag], m: [] },
      // The cable geometry changes when plugs move, including its index buffer in baseline mode.
      get bounds() {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        return mesh.geometry.boundingBox!
      },
      start: 0,
      get count() { return mesh.geometry.index!.count },
    })
  }
  return {
    group,
    door,
    rig,
    teach,
    targetsAvailable,
    pickTargets: targets as readonly Piece[],
    secondaryRoutes: extras.secondaryRoutes,
    bounds: overallBounds,
    pick,
    pose,
    display,
    fadeShell,
    setClip,
    pieces,
    bridges,
    detail,
    setUltra(enabled: boolean) {
      for (const { material, spec, enamel } of finishes) {
        material.roughness = enabled ? (enamel ? 0.4 : spec.roughness * 0.85) : spec.roughness
        if (enamel) material.clearcoatRoughness = enabled ? 0.31 : (spec.clearcoatRoughness ?? 0)
        material.envMapIntensity = (spec.envMapIntensity ?? 1) * (enabled && !enamel ? 1.12 : 1)
      }
    },
    meterCanvas: devices.meterCanvas,
    keypad,
  }
}
