import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { Motion } from '../src/motion.ts'

const app = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
const joint = (name) => app.pieces.find((p) => p.item.joint === name).mesh
const x = new Vector3(1, 0, 0)
const axis = new Vector3(...app.rig.interlockPivot)
const front = new Vector3(0.2639, 0.445145, 0.418295)
const rear = new Vector3(0.2639, 0.473654, 0.179998)
const along = rear.clone().sub(front).normalize()
const near = (a, b) => assert.ok(a.distanceTo(b) < 0.00001, a.toArray() + ' vs ' + b.toArray())

function check(m) {
  app.pose(m.snapshot())
  assert.equal(m.interlock, m.core)
  const a = front
    .clone()
    .sub(axis)
    .applyAxisAngle(x, m.core * app.rig.interlockRadians)
    .add(axis)
  const b = rear.clone().addScaledVector(new Vector3(0, 0, 1), m.drive * app.rig.coreWorkTravelZ)
  near(joint('side.interlock').localToWorld(front.clone()), a)
  near(joint('lockFork').localToWorld(front.clone()), a)
  near(joint('lockRear').localToWorld(rear.clone()), b)
  const sleeve = joint('lockSleeve')
  assert.ok(sleeve.matrixWorld.elements.every(Number.isFinite))
  // V2 sleeve faces measured from the fork pins. Each end stays on its own threaded stem.
  for (const [pin, distance, end] of [
    [front, 0.0644, a],
    [rear, -0.0606, b],
  ]) {
    const face = pin.clone().addScaledVector(along, distance)
    near(sleeve.localToWorld(face), end.clone().addScaledVector(b.clone().sub(a).normalize(), distance))
  }
}

test('FB-0053 仅操作小车，闭锁轴和拉杆套筒两端全程连接，反转、停留、复位同步', () => {
  const m = new Motion()
  assert.equal(m.toggleCore(), false)
  assert.ok(m.setGround(1))
  m.advance(2)
  for (const target of [1, 0]) {
    assert.ok(m.toggleCore())
    assert.equal(m.interlock, 1 - target)
    check(m)
    for (let i = 0; i < 22; i++) {
      m.advance(0.05)
      check(m)
    }
    assert.equal(m.interlock, target)
  }
  assert.ok(m.slide('core', 0.75))
  m.advance(2)
  check(m)
  assert.ok(m.turn(-0.25, 1))
  assert.equal(m.interlock, 0.5)
  check(m)
  m.reset()
  check(m)
})
