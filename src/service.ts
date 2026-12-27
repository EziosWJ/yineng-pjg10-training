import { bend, jacket } from './harness.ts'
import * as T from 'three'
import type { PoseState } from './motion'
import type { Rig } from './assembly'

// Illustrative fittings. Dimensions below in mm, separate from the calibrated rig.
export function fittings(
  root: T.Group,
  car: T.Group,
  support: T.Group,
  rig: Rig,
  hinge: T.Group,
  realistic = false,
) {
  const tags = new Map<T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>, string>()
  function group(parent: T.Group, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    g.position.set(x, y, z).multiplyScalar(0.001)
    parent.add(g)
    return g
  }
  const metal = 0xaab8bf,
    dark = 0x223343,
    brass = 0xdd9346
  function shape(
    parent: T.Group,
    tag: string,
    geometry: T.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const m = new T.MeshStandardMaterial({ color, metalness: 0.42, roughness: 0.36 })
    if (realistic) {
      const conductive = color === metal || color === brass
      if (color === dark) m.color.setHex(0x181e26)
      if (color === metal && (tag === 'socket' || tag.startsWith('plug'))) {
        m.color.setHex(0xc2cbd0)
        // Narrow reflections of the vertical opening on turned collars.
        m.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
          vec3 r=reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
          float strip=1.-smoothstep(.035,.26,abs(r.x+.43));
          reflectedLight.indirectSpecular+=vec3(.50,.55,.62)*strip*smoothstep(.2,.7,r.z);`,
          )
        }
      }
      m.metalness = conductive ? 0.88 : 0.015
      m.roughness = conductive ? 0.21 : color === dark ? 0.6 : 0.43
    }
    const mesh = new T.Mesh(geometry, m)
    if (realistic) {
      mesh.castShadow = mesh.receiveShadow = true
      m.clipShadows = true
    }
    tags.set(mesh, tag)
    mesh.name = tag
    mesh.position.set(x, y, z).multiplyScalar(0.001)
    parent.add(mesh)
    return mesh
  }
  function box(
    p: T.Group,
    tag: string,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    return shape(p, tag, new T.BoxGeometry(w / 1000, h / 1000, d / 1000), c, x, y, z)
  }
  function round(p: T.Group, tag: string, c: number, r: number, d: number, z: number, n = 32) {
    const mesh = shape(p, tag, new T.CylinderGeometry(r / 1000, r / 1000, d / 1000, n), c, 0, 0, z)
    mesh.rotation.x = Math.PI / 2
    return mesh
  }
  const fixed = group(root),
    moving = group(car)
  const seat = group(support, -163.6, 780.5, 606.22)
  seat.rotation.y = Math.PI / 2
  round(seat, 'screwSeat', dark, 8, 2, 0)
  const screw = group(support)
  screw.position.copy(seat.position)
  screw.rotation.y = Math.PI / 2
  function fastener(g: T.Group, tag: string) {
    round(g, tag, metal, 5, 40, -18)
    round(g, tag, brass, 11, 10, 5, 6)
    box(g, tag, dark, 0, 0, 10, 12, 2, 1)
  }
  fastener(screw, 'screw')
  const point = (x: number, y: number, z: number) => new T.Vector3(x, y, z).multiplyScalar(0.001)

  function tube(points: T.Vector3[], radius: number) {
    return new T.TubeGeometry(new T.CatmullRomCurve3(points), Math.max(24, points.length * 10), radius, 10)
  }
  // FB-0025: bundle locations, not electrical junctions. The rear run is only traced where visible.
  const front = [point(-275, 1065, 552), point(-239, 1039, 552)]
  const secondaryRoutes: { mesh: T.Mesh; reverse: boolean; firstPoint: number; stage: number }[] = []
  function route(mesh: T.Mesh, reverse = false, firstPoint = 0, stage = 0) {
    secondaryRoutes.push({ mesh, reverse, firstPoint, stage })
    return mesh
  }
  const trunk = point(-278, 1100, 390)
  for (const z of [158, 253, 393]) {
    route(
      shape(
        fixed,
        'roofHarness',
        tube(
          [point(-44, 1115, z), point(-60, 1100, z), point(-235, 1100, z), point(-278, 1100, z + 14)],
          0.004,
        ),
        0xc74a54,
      ),
    )
  }
  route(
    shape(
      fixed,
      'roofHarness',
      tube(
        [
          point(-280, 634, -206),
          point(-280, 1050, -206),
          point(-278, 1100, -170),
          point(-278, 1100, 172),
          point(-278, 1100, 267),
          trunk,
        ],
        0.008,
      ),
      0x994055,
    ),
    false,
    3,
    1,
  ) // Start at the first top connection, excluding the rear drop.
  for (const [i, anchor] of front.entries()) {
    route(
      shape(
        fixed,
        'frontHarness',
        tube([trunk, point(-278, 1100, 407), point(-278 + i * 12, 1094, 500), anchor], i ? 0.006 : 0.009),
        i ? 0x138aff : 0xff2736,
      ),
      false,
      0,
      2,
    )
  }
  const plugs = ['plugA', 'plugB'].map((tag, i) => {
    const x = i ? -56 : -144
    // FB-0001: 824732 at 00:03 and 0fea17 at 00:19 show upward sockets
    // on the car lid (Y=893 mm), with the harness behind the folded rails.
    const socket = group(moving, x, 903, 530)
    socket.rotation.x = -Math.PI / 2
    box(socket, 'socket', metal, 0, 0, -5, 66, 66, 10)
    round(socket, 'socket', metal, 30, 26, 4)
    round(socket, 'socket', dark, 24, 2, 18)
    for (let j = 0; j < 6; j++)
      box(socket, 'socket', brass, 13 * Math.sin(j * 1.047), 13 * Math.cos(j * 1.047), 20, 4, 4, 5)
    const plug = group(fixed)
    round(plug, tag, dark, 29, 44, 24, 16)
    round(plug, tag, metal, 31, 12, 7, 16)
    box(plug, tag, brass, 0, 28, 25, 6, 5, 32)
    plug.rotation.x = socket.rotation.x
    if (realistic) {
      for (const x of [-27, 27])
        for (const y of [-27, 27]) {
          round(group(socket, x, y), 'socket', metal, 4, 3, 1.5, 6)
        }
      for (const z of [2, 12, 38, 45]) round(plug, tag, z < 20 ? metal : dark, z < 20 ? 30.9 : 29.6, 2, z)
      for (let j = 0; j < 24; j++) {
        const ring = group(plug)
        ring.rotation.z = (j * Math.PI) / 12
        box(ring, tag, metal, 0, 29.85, 7, 2, 2, 8)
      }
      round(plug, tag, dark, 19, 8, 49)
      for (let j = 0; j < 4; j++) round(plug, tag, dark, 17 - j * 1.55, 3, 54 + j * 4)
      round(plug, tag, metal, 18, 3, 51)
    }
    // FB-0025: door coordinates are measured with the door closed.
    const doorPath = i
      ? [
          point(-234, 716, 695),
          point(-248, 716, 661),
          point(-254, 752, 645),
          point(-254, 980, 645),
          point(-254, 1024, 636),
        ]
      : [
          point(-209, 610, 678),
          point(-218, 636, 651),
          point(-272, 655, 640),
          point(-278, 715, 640),
          point(-278, 995, 640),
          point(-278, 1048, 630),
        ]
    const pivot = new T.Vector3().fromArray(rig.pivot)
    const color = i ? 0x138aff : 0xff2736
    const radius = i ? 0.006 : 0.009
    const doorCable = shape(fixed, 'doorHarness', new T.BufferGeometry(), color)
    const cable = shape(fixed, 'cables', new T.BufferGeometry(), color)
    route(doorCable, true, 0, 3)
    route(cable, false, 0, 3)
    const y = front[i].y
    const bands = realistic
      ? [0.23, 0.43, 0.62, 0.77].map((t) => {
          const band = group(fixed)
          const r = radius + 0.00085
          shape(band, 'doorHarness', new T.CylinderGeometry(r, r, 0.004, 24), 0xdad5c5)
          box(band, 'doorHarness', 0xdad5c5, 0, 0, r * 1000, 4, 4, 2)
          return { t, band }
        })
      : []
    if (realistic) {
      jacket(doorCable.material)
      jacket(cable.material, 12)
    }
    let lastPart = -1,
      lastClear = -1,
      lastTravel = NaN,
      lastAngle = NaN,
      lastHeight = NaN
    return (part = 0, clear = 0, travel = 0) => {
      const angle = hinge.rotation.y,
        height = hinge.position.y
      if (angle !== lastAngle || height !== lastHeight) {
        lastAngle = angle
        lastHeight = height
        const points = doorPath.map((p) =>
          p.clone().sub(pivot).applyQuaternion(hinge.quaternion).add(hinge.position),
        )
        // Cross the gap between jamb and folded rail.
        points.push(new T.Vector3(i ? -0.246 : -0.277, y, 0.594), front[i])
        if (realistic) {
          const path = new T.CatmullRomCurve3(points)
          bend(doorCable, path, radius)
          for (const { t, band } of bands) {
            path.getPointAt(t, band.position)
            band.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), path.getTangentAt(t))
          }
        } else {
          doorCable.geometry.dispose()
          doorCable.geometry = tube(points, radius)
        }
      }
      if (part === lastPart && clear === lastClear && travel === lastTravel) return
      lastPart = part
      lastClear = clear
      lastTravel = travel
      const lift = T.MathUtils.smoothstep(part, 0.3, 0.65)
      const park = T.MathUtils.smoothstep(part, 0.65, 1)
      plug.rotation.z = Math.min(1, part / 0.35) * Math.PI * 1.5
      plug.position
        .set(x + (-235 - x) * park - 24 * clear, 919 + 48 * lift, 530 - (i ? 0 : 70) * park)
        .multiplyScalar(0.001)
      plug.position.z += travel
      const end = plug.position.clone()
      end.y += 0.044
      const points = [
        front[i],
        new T.Vector3(end.x - 0.035 * (1 - park), y, end.z + (i ? 0 : 0.035 * park)),
        new T.Vector3(end.x, end.y + 0.028, end.z),
        end,
      ]
      if (realistic) bend(cable, new T.CatmullRomCurve3(points), radius)
      else {
        cable.geometry.dispose()
        cable.geometry = tube(points, radius)
      }
    }
  })
  function tool(tag: string, x: number, pivot: number[], length: number) {
    const g = group(root)
    const sleeve = group(g)
    sleeve.rotation.y = Math.PI / 2
    round(sleeve, tag, metal, 26, 74, 23, 8)
    box(g, tag, metal, 50, length / 2, 0, 19, length, 19)
    box(g, tag, 0xe99931, 50, length - 40, 0, 29, 100, 29)
    return (amount: number, angle: number) => {
      g.visible = amount > 0
      g.position.set(x + 0.17 * (1 - amount), pivot[1], pivot[2])
      g.rotation.x = angle
    }
  }
  const lower = tool('groundTool', 0.353, rig.groundOpPivot, 230)
  const upper = tool('breakerTool', 0.398, rig.breakerPivot, 315)
  function pose(s: PoseState, travel = 0) {
    const a = s.service
    // Connected plugs follow the internal slide. During extraction only the sockets travel.
    plugs[0](a?.plugA, a?.cables, travel)
    plugs[1](a?.plugB, a?.cables, travel)
    screw.visible = !!a && s.door === 1
    lower(a?.groundTool ?? 0, s.ground * rig.groundOpenRadians)
    upper(a?.breakerTool ?? 0, s.closeStroke * rig.breakerRadians)
    if (!a) return
    screw.position.x = seat.position.x + a.screw * 0.068
    screw.rotation.order = 'YXZ'
    screw.rotation.z = a.screw * 10
    screw.visible &&= a.screw < 1
  }
  return { tags, secondaryRoutes, pose, fixed, moving, screw, seat }
}
