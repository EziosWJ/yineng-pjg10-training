import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Vector3, Raycaster, Box3 } from 'three'
import { solveShutter, rockerAxis } from '../src/linkage.ts'
import { Motion } from '../src/motion.ts'
import { loadAssembly } from '../src/assembly.ts'
import { readModel } from '../tools/devices/pjg-10/model.mjs'

const file = readFileSync('public/generated/assembly.bin')
const app = await loadAssembly(new Response(file))
const at = (part) => app.pieces.find((p) => p.item.part === part)
const xyz = (...a) => new Vector3(...a)
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
const center = (piece) => piece.bounds.getCenter(new Vector3()).applyMatrix4(piece.mesh.matrixWorld)
const fromFront = (x, y) => app.pick(new Raycaster(xyz(x, y, 2), xyz(0, 0, -1)))?.item.part
const reset = () => {
  app.setClip('off', 0.5, false)
  app.pose(0, 0)
  app.display('solid')
  app.detail(false)
}

test('门行程在解锁后于不同帧率下只接受单次操动，复位中断旧动作', () => {
  for (const rate of [10, 30, 60]) {
    const m = new Motion()
    // Locked door cannot open before unlocking both latches.
    assert.equal(m.toggle(), false)
    assert.ok(m.blockedReason.includes('手把'))
    for (const axis of ['lowerRod', 'topKnob', 'topRod']) {
      assert.ok(m.command([axis, 1]))
      m.advance(1)
    }
    assert.ok(m.toggleLatch('left'))
    for (let f = 0; f < rate; f++) m.advance(1 / rate)
    assert.equal(m.latchLeft, 1)
    assert.equal(m.latchRight, 1)
    for (let k = 0; k < 20; k++) {
      assert.ok(m.toggle())
      m.advance(0.35)
      assert.ok(m.moving)
      assert.equal(m.toggle(), false)
      // Door open blocks locking the latches.
      assert.equal(m.setLatch('left', 0), false)
      for (let f = 0; f < rate; f++) m.advance(1 / rate)
      assert.equal(m.door, 1)
      assert.ok(m.toggle())
      m.advance(0.22)
      m.reset()
      m.advance(2)
      assert.equal(m.door, 0)
      assert.equal(m.latchLeft, 0)
      for (const axis of ['lowerRod', 'topKnob', 'topRod']) {
        assert.ok(m.command([axis, 1]))
        m.advance(1)
      }
      assert.ok(m.toggleLatch('right'))
      for (let f = 0; f < rate; f++) m.advance(1 / rate)
    }
  }
})

test('实体拾取优先命中三枚按钮，切换精度和去壳后无残留选区', () => {
  reset()
  assert.equal(fromFront(0.1789, 0.782154), 'door.upper')
  assert.equal(fromFront(0.1789, 0.742154), 'door.middle')
  assert.equal(fromFront(0.1789, 0.702154), 'door.lower')
  assert.equal(fromFront(-0.23, 0.75), 'door.plate')
  app.detail(true)
  assert.equal(fromFront(0.1789, 0.782154), 'door.upper')
  app.display('hidden')
  assert.notEqual(fromFront(0.1789, 0.782154), 'door.upper')
  assert.ok(at('core.coil').mesh.visible)
  reset()
  assert.equal(fromFront(-0.23, 0.75), 'door.plate')
})

test('门板与附件共用枢轴，三枚按钮和弹簧按各自局部行程独立回弹', () => {
  reset()
  const pivot = xyz(...app.rig.pivot)
  const axis = xyz(0, 1, 0)
  const before = app.pieces.map(center)
  for (const t of [0.25, 0.5, 1, 0]) {
    app.pose({ door: t, press: 0.8, pressMiddle: 0.6, pressLower: 0.4 })
    for (const [i, p] of app.pieces.entries()) {
      const expected = before[i].clone()
      if (p.item.joint.startsWith('door') || ['latch.left', 'latch.right'].includes(p.item.joint)) {
        if (p.item.joint === 'door.upper') expected.z -= 0.8 * app.rig.travel
        if (p.item.joint === 'door.spring') expected.z -= 0.8 * app.rig.springTravel
        if (p.item.joint === 'door.middle') expected.z -= 0.6 * app.rig.auxTravel
        if (p.item.joint === 'door.middle.spring') expected.z -= 0.6 * app.rig.auxSpringTravel
        if (p.item.joint === 'door.lower') expected.z -= 0.4 * app.rig.auxTravel
        if (p.item.joint === 'door.lower.spring') expected.z -= 0.4 * app.rig.auxSpringTravel
        expected
          .sub(pivot)
          .applyAxisAngle(axis, t * app.rig.previewRadians)
          .add(pivot)
      }
      near(center(p).distanceTo(expected), 0)
    }
  }
  reset()
  app.pieces.forEach((p, i) => near(center(p).distanceTo(before[i]), 0))
})

test('原始与派生模型按实例逐一对照，三角面数不变，包围盒误差小于 0.05 mm', (t) => {
  reset()
  const model = readModel()
  const registry = JSON.parse(readFileSync('reports/bindings.json'))
  assert.equal(registry.sha256, model.sha)
  const runtime = new Map(app.pieces.map((p) => [p.item.key, p]))
  let maxError = 0,
    total = 0
  const point = new Vector3()
  for (const [i, node] of model.nodes.entries()) {
    if (node.mesh == null || registry.omittedAnimationMarkers.includes(i)) continue
    const piece = runtime.get(total++)
    const box = new Box3()
    let count = 0
    for (const primitive of model.meshes[node.mesh].primitives) {
      const pos = model.data(primitive.attributes.POSITION)
      const indices = model.data(primitive.indices)
      count += indices.length
      for (const ix of indices) box.expandByPoint(point.fromArray(pos, ix * 3).applyMatrix4(model.world[i]))
    }
    if (model.lineage(i)[0] === 2039) box.translate(xyz(0, -0.1, 0))
    assert.equal(piece.count, count, 'node ' + i)
    const e = Math.max(piece.bounds.min.distanceTo(box.min), piece.bounds.max.distanceTo(box.max))
    assert.ok(e < 0.00005, 'node ' + i + ' error ' + e)
    maxError = Math.max(e, maxError)
  }
  t.diagnostic(total + ' instances, max bounds error ' + (maxError * 1000).toFixed(5) + ' mm')
  assert.equal(total, app.pieces.length)
})

test('加载失败可用同一装配包重试，隐藏再显示不改变门与按钮姿态', async () => {
  await assert.rejects(loadAssembly(new Response(null, { status: 404 })), /装配包/)
  const replacement = await loadAssembly(new Response(file))
  replacement.pose({ door: 0.45, press: 0.25, ground: 0.5 })
  const was = replacement.pieces.map(center)
  for (const mode of ['hidden', 'ghost', 'solid']) {
    replacement.display(mode)
    replacement.pieces.forEach((p, i) => near(center(p).distanceTo(was[i]), 0))
  }
})

test('开门且地刀合闸时下部摇把独立绕轴正反转，不能影响门、导轨或本体', () => {
  reset()
  const m = new Motion()
  for (const axis of ['lowerRod', 'topKnob', 'topRod', 'latchLeft', 'latchRight', 'door']) {
    assert.ok(m.command([axis, 1]))
    m.advance(2)
  }
  app.pose(m.snapshot())
  const pivot = xyz(...app.rig.crankPivot)
  const before = app.pieces.map(center)
  const limit = app.rig.crankRadians
  near(limit, 6 * Math.PI)
  near(app.rig.gripRadius, 0.0985)
  assert.equal(app.pieces.filter((p) => p.item.joint === 'crank').length, 4)
  for (const [delta, expected] of [
    [-1, 0],
    [Math.PI / 2, 1 / 12],
    [3 * Math.PI, 7 / 12],
    [10 * Math.PI, 1],
    [-Math.PI, 5 / 6],
    [-10 * Math.PI, 0],
  ]) {
    m.turn(delta, limit)
    near(m.crank, expected)
    app.pose(m.snapshot())
    for (const [i, p] of app.pieces.entries()) {
      const target = before[i].clone()
      if (p.item.part === 'crank')
        target
          .sub(pivot)
          .applyAxisAngle(xyz(0, 0, 1), limit * expected)
          .add(pivot)
      near(center(p).distanceTo(target), 0)
    }
  }
  m.turn(1, limit)
  m.reset()
  assert.equal(m.crank, 0)
  reset()
})

test('实拍标牌使用原零件的可见层，所有顶点均落在对应图集区域内', () => {
  reset()
  const plates = app.pieces.filter((p) => p.item.plate)
  assert.equal(plates.length, 16)
  assert.equal(plates.filter((p) => p.item.joint === 'door').length, 6)
  for (const p of plates) {
    const {
      uv: [x, y, w, h],
    } = p.item.plate
    assert.equal(p.item.layer, 'shell')
    const {
      attributes: { uv },
      index,
    } = p.mesh.geometry
    for (const i of index.array.subarray(p.start, p.start + p.count)) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i)
      assert.ok(u >= x && u <= x + w && v >= y && v <= y + h, p.item.title)
    }
  }
  app.display('hidden')
  assert.ok(plates.every((p) => !p.mesh.visible))
  reset()
})

test('M2 外部机构：左右手把绕各自转轴同步旋转，右侧联锁落销解锁断路器轴，停止手柄触发机械分闸', () => {
  reset()
  const m = new Motion()
  // Interlock cannot engage while grounding switch is still closed.
  assert.equal(m.toggleInterlock(), false)
  // Breaker cannot close while interlock is disengaged.
  assert.equal(m.toggleBreaker(), false)
  // Open grounding switch -> engage interlock -> close breaker -> trip with stop lever.
  assert.ok(m.toggleGround())
  m.advance(2)
  assert.equal(m.ground, 1)
  assert.ok(m.toggleInterlock())
  m.advance(2)
  assert.equal(m.interlock, 1)
  assert.equal(m.toggleLatch('left'), false)
  assert.equal(m.toggleLatch('right'), false)
  m.advance(1)
  assert.equal(m.toggle(), false)
  assert.ok(m.blockedReason.includes('门联锁'))
  assert.equal(m.toggleBreaker(), false)
  assert.ok(m.setCore(1))
  m.advance(2)
  near(app.rig.breakerRadians, (-2 * Math.PI) / 3)
  assert.ok(app.rig.tripRadians > 0)
  assert.ok(m.toggleBreaker())
  m.advance(1)
  assert.equal(m.breaker, 1)
  // Cannot disengage interlock while breaker is closed.
  assert.equal(m.toggleInterlock(), false)
  // Pressing manual stop/trip lever trips breaker to 0.
  m.setTrip(true)
  m.advance(1)
  assert.equal(m.trip, 1)
  assert.equal(m.breaker, 0)
  m.setTrip(false)
  m.advance(1)
  assert.equal(m.trip, 0)
  // Verify geometry transforms match rig parameters.
  const before = app.pieces.map(center)
  app.pose({ latchLeft: 1, latchRight: 1, interlock: 1, breaker: 1, trip: 1 })
  const leftP = xyz(...app.rig.latchLeftPivot)
  const rightP = xyz(...app.rig.latchRightPivot)
  const pinBefore = before[app.pieces.findIndex((p) => p.item.joint === 'side.pin')]
  const pinAfter = center(app.pieces.find((p) => p.item.joint === 'side.pin'))
  near(pinAfter.y - pinBefore.y, app.rig.interlockPinTravelY)
  const rodBefore = before[app.pieces.findIndex((p) => p.item.joint === 'side.rod')]
  const rodAfter = center(app.pieces.find((p) => p.item.joint === 'side.rod'))
  near(rodAfter.z - rodBefore.z, app.rig.interlockRodTravelZ)
  for (const [i, p] of app.pieces.entries()) {
    if (p.item.joint === 'latch.left') {
      const exp = before[i]
        .clone()
        .sub(leftP)
        .applyAxisAngle(xyz(1, 0, 0), app.rig.latchUnlockRadians)
        .add(leftP)
        .add(xyz(0, 0.028, 0))
      near(center(p).distanceTo(exp), 0)
    }
    if (p.item.joint === 'latch.right') {
      const exp = before[i]
        .clone()
        .sub(rightP)
        .applyAxisAngle(xyz(1, 0, 0), app.rig.latchUnlockRadians)
        .add(rightP)
        .add(xyz(0, 0.028, 0))
      near(center(p).distanceTo(exp), 0)
    }
  }
  reset()
})

test('M3 内部机构：接地四连杆同步旋转，真空本体沿固定导轨移动且隔板同步抬升，闭锁生效', () => {
  reset()
  const m = new Motion()
  // Grounding switch is closed -> cannot rack core into working position.
  assert.equal(m.toggleCore(), false)
  assert.ok(m.blockedReason.includes('接地'))
  // Open grounding switch -> rack core in -> grounding switch now blocked from closing.
  assert.ok(m.toggleGround())
  m.advance(2)
  assert.equal(m.ground, 1)
  assert.ok(m.toggleCore())
  m.advance(2)
  assert.equal(m.core, 1)
  assert.equal(m.toggleGround(), false)
  assert.ok(m.blockedReason.includes('隔离位'))

  const before = app.pieces.map(center)
  app.pose({ ground: 1, core: 1 })
  const opPivot = xyz(...app.rig.groundOpPivot)
  const bladePivot = xyz(...app.rig.groundBladePivot)
  const theta = app.rig.groundOpenRadians
  const [ry, rz] = app.rig.groundCrankArmYZ
  const rodDelta = xyz(
    0,
    ry * Math.cos(theta) - rz * Math.sin(theta) - ry,
    ry * Math.sin(theta) + rz * Math.cos(theta) - rz,
  )

  for (const [i, p] of app.pieces.entries()) {
    const exp = before[i].clone()
    if (p.item.joint === 'ground.op')
      exp
        .sub(opPivot)
        .applyAxisAngle(xyz(1, 0, 0), theta)
        .add(opPivot)
    else if (p.item.joint === 'ground')
      exp
        .sub(bladePivot)
        .applyAxisAngle(xyz(1, 0, 0), theta)
        .add(bladePivot)
    else if (p.item.joint === 'ground.rod') exp.add(rodDelta)
    else if (p.item.joint === 'core') exp.z += app.rig.coreWorkTravelZ
    else if (p.item.joint === 'core.shutter') exp.y += app.rig.shutterTravelY
    // Fixed rails MUST NOT move!
    if (p.item.part === 'rail.left' || p.item.part === 'rail.right') {
      assert.equal(p.item.joint, 'fixed')
    }
    const joint = p.item.joint
    const rig = solveShutter(app.rig.shutterTravelY, app.rig.coreWorkTravelZ)
    if (['slide', 'boltL', 'boltR', 'earthBolt', 'crossbar'].includes(joint)) exp.z += app.rig.coreWorkTravelZ
    if (joint.startsWith('chain.')) {
      const index = Number(joint.split('.')[1])
      const p0 = xyz(...app.rig.chain[index])
      const p1 = xyz(...app.rig.chain[(index + 1) % 28])
      // Bounds centres differ slightly from the path centre on curved segments.
      near(center(p).distanceTo(p1), exp.distanceTo(p0))
      continue
    }
    if (joint === 'strap') {
      const pos = p.mesh.geometry.attributes.position
      let low = Infinity,
        high = -Infinity
      for (let k = 0; k < pos.count; k++) {
        if (pos.getY(k) > 0.455) low = Math.min(low, pos.getZ(k))
        if (pos.getY(k) < 0.404) high = Math.max(high, pos.getZ(k))
      }
      near(low, 0.557998 - 0.16, 0.00001)
      near(high, 0.497998, 0.00001)
      continue
    }
    if (['lowerLink', 'upperLink', 'rocker'].includes(joint)) {
      const pivot = xyz(...rockerAxis)
      if (joint !== 'rocker') {
        const low = joint === 'lowerLink'
        const origin = xyz(...(low ? rig.lowerOrigin : rig.upperOrigin))
        if (p.item.tag === 'slidingTie') exp.copy(p.bounds.getCenter(xyz()))
        exp
          .sub(origin)
          .applyAxisAngle(xyz(1, 0, 0), (low ? rig.lower : rig.upper) - rig.turn)
          .add(origin)
      }
      exp
        .sub(pivot)
        .applyAxisAngle(xyz(1, 0, 0), rig.turn)
        .add(pivot)
    }
    near(center(p).distanceTo(exp), 0)
  }
  reset()
})

test('M3 局部剖切不更改机械姿态，且被裁掉的表面不抢选、开启剖切时自动显示内部件', () => {
  reset()
  // Door plate is hit from front before clipping.
  assert.equal(fromFront(-0.23, 0.75), 'door.plate')
  assert.equal(at('core.coil').mesh.visible, false)
  // Clip away front half along Z (keep Z <= mid) -> front door is clipped away and cannot be picked!
  app.setClip('z', 0.5, false)
  assert.equal(at('core.coil').mesh.visible, true)
  assert.notEqual(fromFront(-0.23, 0.75), 'door.plate')
  // Disabling clip restores solid picking and hides interior when door is closed.
  app.setClip('off', 0.5, false)
  assert.equal(at('core.coil').mesh.visible, false)
  assert.equal(fromFront(-0.23, 0.75), 'door.plate')
  reset()
})

test('摇进摇出时输入轴、丝杠与摇把同向等角，滚轮随车、隔板升降、固定轨不动', () => {
  reset()
  const m = new Motion()
  m.setGround(1)
  m.advance(1)
  const axes = ['crank', 'input', 'spindle'].map((joint) => app.pieces.find((p) => p.item.joint === joint))
  const wheels = app.pieces.filter((p) => p.item.tag === 'wheels')
  assert.equal(wheels.length, 4)
  const rail = at('rail.right')
  const shutter = app.pieces.find((p) => p.item.joint === 'core.shutter')
  const start = wheels.map(center)
  const fixed = center(rail)
  const low = center(shutter)
  for (const p of [1 / 12, 0.5, 1, 0.5, 0]) {
    assert.ok(m.turn((p - m.core) * app.rig.crankRadians, app.rig.crankRadians))
    app.pose(m.snapshot())
    for (const axis of axes) {
      const forward = xyz(1, 0, 0).transformDirection(axis.mesh.matrixWorld)
      near(forward.distanceTo(xyz(Math.cos(6 * Math.PI * p), Math.sin(6 * Math.PI * p), 0)), 0)
    }
    near(center(rail).distanceTo(fixed), 0)
    near(center(shutter).y - low.y, p * 0.12)
    wheels.forEach((wheel, i) => near(center(wheel).z - start[i].z, -p * 0.16))
  }
  reset()
})

test('侧视小窗在剖切时独立取景，绘制异常仍还原视口、材质、图层与拾取', async () => {
  const { createInset } = await import('../src/inset.ts')
  const { Vector4, Color, Scene } = await import('three')
  reset()
  const scene = new Scene()
  const viewport = new Vector4(0, 0, 960, 640)
  const scissor = new Vector4(0, 1, 900, 600)
  const color = new Color(0x112233)
  let alpha = 0.5,
    test = false
  const renderer = {
    domElement: { getBoundingClientRect: () => ({ left: 0, bottom: 712 }) },
    getViewport: (v) => v.copy(viewport),
    getScissor: (s) => s.copy(scissor),
    getScissorTest: () => test,
    getClearColor: (c) => c.copy(color),
    getClearAlpha: () => alpha,
    setViewport: (v) => viewport.copy(v),
    setScissor: (s) => scissor.copy(s),
    setScissorTest: (v) => (test = v),
    setClearColor: (c, a) => {
      color.set(c)
      alpha = a
    },
    localClippingEnabled: true,
    render(s, camera) {
      assert.equal(s, scene)
      assert.ok(test && !this.localClippingEnabled)
      assert.deepEqual(scissor.toArray(), [660, 400, 280, 200])
      assert.deepEqual(scissor, viewport)
      assert.ok(at('core.coil').mesh.visible)
      assert.ok(camera.layers.test(at('rail.right').mesh.layers))
      assert.ok(!camera.layers.test(at('door.plate').mesh.layers))
      throw Error('模拟第二次绘制失败')
    },
  }
  const { draw, prepare } = createInset(app.pieces, renderer, scene)
  renderer.compileAsync = async (group, camera, target) => {
    assert.equal(target, scene)
    assert.ok(camera.layers.isEnabled(2))
    assert.ok(group.children.length > 0)
    assert.ok(group.children.length < app.pieces.length)
    assert.ok(group.children.every((mesh) => !app.pieces.some((p) => p.mesh === mesh)))
  }
  await prepare()
  for (const clip of ['off', 'z']) {
    app.setClip(clip)
    const before = fromFront(-0.23, 0.75)
    const original = new Map(
      app.pieces.map(({ mesh }) => [mesh, [mesh.material, mesh.layers.mask, mesh.visible]]),
    )
    assert.throws(() => draw({ left: 660, bottom: 312, width: 280, height: 200 }), /模拟第二次绘制失败/)
    for (const [mesh, [material, mask, visible]] of original) {
      assert.equal(mesh.material, material)
      assert.equal(mesh.layers.mask, mask)
      assert.equal(mesh.visible, visible)
    }
    assert.equal(before, fromFront(-0.23, 0.75))
    assert.deepEqual(viewport.toArray(), [0, 0, 960, 640])
    assert.deepEqual(scissor.toArray(), [0, 1, 900, 600])
    assert.deepEqual(
      [test, renderer.localClippingEnabled, color.getHex(), alpha],
      [false, true, 0x112233, 0.5],
    )
  }
  reset()
})

test('开门抽出小车后独立摇动滑座和隔板，回位前禁止推回或合地刀', async () => {
  reset()
  const { freeStages } = await import('../src/course.ts')
  const m = new Motion()
  for (const axis of freeStages.find((s) => s.label === '小车已抽出').axes) {
    assert.ok(m.command([axis, 1]), axis)
    m.advance(3)
  }
  assert.ok(m.emptyCabinet)
  assert.ok(m.setGround(0))
  m.advance(2)
  assert.equal(m.turn(1, 2), false)
  assert.equal(m.drive, 0)
  assert.ok(m.setGround(1))
  m.advance(2)
  app.pose(m.snapshot())
  const joint = (key) => app.pieces.find((p) => p.item.joint === key)
  const wheel = app.pieces.find((p) => p.item.tag === 'wheels')
  const start = center(wheel)
  const low = center(joint('core.shutter'))
  const home = center(joint('slide'))
  for (const fraction of [0.25, 1, 0.5, 0]) {
    assert.ok(m.turn(fraction - m.drive, 1))
    app.pose(m.snapshot())
    near(center(wheel).distanceTo(start), 0)
    near(center(joint('core.shutter')).y - low.y, fraction * app.rig.shutterTravelY)
    near(center(joint('slide')).z - home.z, fraction * app.rig.coreWorkTravelZ)
    assert.equal(m.core, 0)
    assert.equal(m.secondaryPower, '未上电')
    assert.equal(m.setCore(1), false)
    if (fraction) {
      assert.equal(m.moveFreeCart(), false)
      assert.equal(m.moveFreeCart(0.8), false)
      assert.equal(m.setGround(0), false)
    }
  }
  assert.ok(m.moveFreeCart(0.5))
  assert.equal(m.turn(1, 2), false)
  assert.equal(m.drive, 0)
  assert.ok(m.moveFreeCart(0))
  reset()
})

test('无低压时门后绿灯仅在门全开时亮，屏幕和电表保持熄灭', () => {
  reset()
  const lights = app.door.getObjectByName('doorPowerIndicators')
  assert.equal(lights.geometry.attributes.position.count, 14 * 4)
  for (const door of [0, 0.99, 1, 0.99, 0]) {
    app.pose({ door, secondaryPowered: false })
    assert.equal(lights.material.emissiveIntensity > 0, door === 1)
    assert.equal(lights.material.opacity > 0, door === 1)
    for (const name of ['touchPanel', 'energyMeter']) {
      assert.equal(app.door.getObjectByName(name).material.emissiveIntensity, 0)
    }
  }
})

test('显示窗和门内电度表跟随低压联锁，旋钮离位即熄灭，复位才亮', () => {
  reset()
  const m = new Motion()
  const screens = ['touchPanel', 'energyMeter'].map((name) => app.door.getObjectByName(name))
  function check(powered) {
    app.pose(m.snapshot())
    const lights = app.door.getObjectByName('doorPowerIndicators')
    for (const screen of [...screens, lights]) assert.equal(screen.material.emissiveIntensity > 0, powered)
    assert.equal(lights.material.opacity > 0, powered)
  }
  check(false)
  assert.ok(m.setGround(1))
  m.advance(2)
  assert.ok(m.setCore(1))
  m.advance(0.9)
  check(false)
  m.advance(1)
  check(true)
  for (const [i, ray] of [
    new Raycaster(xyz(0, 0.967, 1), xyz(0, 0, -1)),
    new Raycaster(xyz(0.199, 1.02, 0.62), xyz(0, 0, 1)),
  ].entries()) {
    const first = ray.intersectObject(app.door).find((hit) => !hit.object.material.transparent)
    assert.equal(first?.object.name, screens[i].name)
  }
  for (const target of [1, 0]) {
    assert.ok(m.command(['topKnob', target]))
    check(false)
    m.advance(0.2)
    check(false)
    m.advance(1)
    check(target === 0)
  }
  app.display('hidden')
  assert.deepEqual(screens.map((s) => s.visible), [false, true])
  reset()
})

test('四个车轮按行程滚动，反向推回后恢复原始角度', () => {
  reset()
  const wheels = app.pieces.filter((p) => p.item.tag === 'wheels')
  assert.equal(wheels.length, 4)
  const origins = wheels.map(center)
  for (const [core, outside] of [
    [1, 0],
    [0, 0.4],
    [0, 1],
    [0, 0.4],
    [0, 0],
  ]) {
    app.pose({ core, service: { outside } })
    const travel = core * app.rig.coreWorkTravelZ + (outside * app.rig.coreExternalRangeMm[1]) / 1000
    wheels.forEach((wheel, i) => {
      near(center(wheel).distanceTo(origins[i].clone().add(xyz(0, 0, travel))), 0)
      const up = xyz(0, 1, 0).transformDirection(wheel.mesh.matrixWorld)
      near(up.y, Math.cos(travel / 0.026), 1e-5)
      near(up.z, Math.sin(travel / 0.026), 1e-5)
    })
  }
})
