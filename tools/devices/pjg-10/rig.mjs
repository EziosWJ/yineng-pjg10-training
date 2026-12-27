import { Vector3 } from 'three'
import { chain } from './v2.mjs'

export function calibrate(rig, boxes) {
  const pivot = [-0.4061, 0.752154, 0.579998],
    previewRadians = (-78 * Math.PI) / 180
  const { faceLocal, travel, springTravel, auxTravel, auxSpringTravel } = rig.button
  if (!pivot || !faceLocal || !travel || !springTravel || !auxTravel || !auxSpringTravel || !previewRadians)
    throw Error('门或按钮动作参数缺失')
  const { pivot: crankPivot, previewRadians: crankRadians, gripRadius } = rig.crank
  if (!crankPivot || !crankRadians || !gripRadius) throw Error('缺少 crank 运动参数')
  const { left: latchLeft, right: latchRight, lock } = rig.latches
  const { interlock, breaker, trip } = rig.side
  const { ground, core } = rig
  if (!latchLeft || !latchRight || !lock || !interlock || !breaker || !trip || !ground || !core)
    throw Error('缺少 M2/M3 运动参数')

  return {
    pivot,
    previewRadians,
    faceLocal: faceLocal.map((n, k) => n + rig.door.pivot[k] - pivot[k]),
    travel,
    springTravel,
    auxTravel,
    auxSpringTravel,
    crankPivot,
    crankRadians,
    gripRadius,
    latchLeftPivot: [-0.3781, 0.966654, 0.608998],
    latchRightPivot: [0.3759, 0.966654, 0.608998],
    latchUnlockRadians: (-68 * Math.PI) / 180,
    lift: 0.028,
    chain: chain.map((i) => boxes[i].getCenter(new Vector3()).toArray()),
    trackPivot: [0, 0.411654, 0.587998],
    legPivot: [0, 1.0805, 0.608834],
    floorY: 0.005654,
    // Centres of the rod and the concentric sleeve/shaft in model_v2.glb.
    lockPivot: [0.1519, 1.177654, 0],
    topKnobPivot: [0, 1.177654, 0.492998],
    topKnobRestRadians: -Math.PI / 6,
    lockTravelZ: lock.travelZ,
    interlockPivot: interlock.pivot,
    interlockRadians: interlock.radians,
    interlockPinTravelY: interlock.pinTravelY,
    interlockPinStart: interlock.pinEngageStart,
    interlockRodTravelZ: interlock.rodTravelZ,
    breakerPivot: breaker.pivot,
    breakerRadians: breaker.radians,
    tripPivot: trip.pivot,
    tripRadians: trip.radians,
    groundOpPivot: ground.opPivot,
    groundBladePivot: ground.bladePivot,
    groundCrankArmYZ: ground.crankArmYZ,
    groundOpenRadians: ground.openRadians,
    coreWorkTravelZ: core.workTravelZ,
    shutterTravelY: core.shutterTravelY,
    coreRailBoundsZ: core.railBoundsZ,
    coreCabinetRangeMm: core.cabinetRangeMm,
    coreExternalRangeMm: [0, 675],
  }
}
