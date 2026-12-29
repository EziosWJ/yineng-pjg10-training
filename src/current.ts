import * as T from 'three'

// Preserve the sheath colors during route inspection. No branch current is inferred.
export function teachingEmission(tag: string, highlighted: boolean, color: T.Color) {
  if (!highlighted) return 0
  if (['roofHarness', 'frontHarness', 'doorHarness', 'cables'].includes(tag)) return color.getHex()
  return 0x008e79
}

// V2 terminal centres in mm, with the carriage advanced 160 mm.
function primaryPaths() {
  return [
    [-151, 981, -333],
    [-1, 981, -491],
    [149, 830, -412],
  ].map(([x, y, z]) => {
    const path = new T.CurvePath<T.Vector3>()
    const points = [
      [-536, y, z],
      [x, y, z],
      [x, 906, -356],
      [x, 906, 28],
      [x, 686, 28],
      [x, 686, -397],
    ].map((p) => new T.Vector3(...p).multiplyScalar(0.001))
    for (let i = 1; i < points.length; i++) path.add(new T.LineCurve3(points[i - 1], points[i]))
    return path
  })
}

type Route = { mesh: T.Mesh; reverse: boolean; firstPoint: number; stage: number }
type Point = { x: number; y: number; d: number }
const colors = ['#ffb020', '#35ed79']

export function createFlow(canvas: HTMLCanvasElement, camera: T.Camera, routes: Route[]) {
  const ctx = canvas.getContext('2d')!
  const primary = primaryPaths()
  const v = new T.Vector3()
  const times = [0, 0]
  let lines: { side: number; stage: number; points: Point[]; phase?: string }[] = []
  function project(curve: T.Curve<T.Vector3>, n: number, route?: Route) {
    const points: Point[] = []
    const start = route ? route.firstPoint / ((curve as T.CatmullRomCurve3).points.length - 1) : 0
    let d = 0
    for (let i = 0; i <= n; i++) {
      const t = start + (1 - start) * (route?.reverse ? 1 - i / n : i / n)
      curve.getPoint(t, v)
      if (route) v.applyMatrix4(route.mesh.matrixWorld)
      v.project(camera)
      const x = ((1 + v.x) * canvas.clientWidth) / 2,
        y = ((1 - v.y) * canvas.clientHeight) / 2
      const prev = points.at(-1)
      if (Math.abs(v.z) > 1) {
        if (prev && Number.isFinite(prev.x)) points.push({ x: NaN, y: NaN, d })
        continue
      }
      if (prev && Number.isFinite(prev.x)) d += Math.hypot(x - prev.x, y - prev.y)
      points.push({ x, y, d })
    }
    return points
  }
  function draw(points: Point[], color: string, age: number, progress: number, phase?: string) {
    const end = (points.at(-1)?.d ?? 0) * Math.min(1, progress)
    if (end <= 0) return
    const path = new Path2D(),
      arrows = new Path2D()
    let next = 14 + ((age * 48) % 68)
    for (let i = 0; i < points.length; i++) {
      const b = points[i],
        a = points[i - 1]
      if (!Number.isFinite(b.x)) continue
      if (!a || !Number.isFinite(a.x)) {
        path.moveTo(b.x, b.y)
        continue
      }
      const len = b.d - a.d
      if (!len) continue
      const dx = (b.x - a.x) / len,
        dy = (b.y - a.y) / len
      const stop = Math.min(end, b.d)
      path.lineTo(a.x + dx * (stop - a.d), a.y + dy * (stop - a.d))
      while (next <= stop) {
        const x = a.x + dx * (next - a.d),
          y = a.y + dy * (next - a.d)
        arrows.moveTo(x, y)
        arrows.lineTo(x - 11 * dx + 5 * dy, y - 11 * dy - 5 * dx)
        arrows.lineTo(x - 11 * dx - 5 * dy, y - 11 * dy + 5 * dx)
        arrows.closePath()
        next += 68
      }
      if (b.d >= end) break
    }
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.strokeStyle = color + '45'
    ctx.lineWidth = 10
    ctx.stroke(path)
    ctx.strokeStyle = '#07172899'
    ctx.lineWidth = 5
    ctx.stroke(path)
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.stroke(path)
    ctx.strokeStyle = '#071728aa'
    ctx.lineWidth = 1.4
    ctx.stroke(arrows)
    ctx.fillStyle = 'white'
    ctx.fill(arrows)
    const origin = points[0]
    if (phase && origin && Number.isFinite(origin.x)) {
      ctx.font = 'bold 13px sans-serif'
      ctx.lineWidth = 4
      ctx.strokeStyle = '#172533'
      ctx.strokeText(phase, origin.x - 5, origin.y - 8)
      ctx.fillText(phase, origin.x - 5, origin.y - 8)
    }
  }
  return (high: boolean, low: boolean, dt: number, redraw: boolean, replay: boolean) => {
    const visible = [high, low]
    if (replay) times.fill(0)
    visible.forEach((on, i) => (times[i] = on ? times[i] + dt : 0))
    if (!high && !low) {
      canvas.hidden = true
      return
    }
    const refresh = canvas.hidden || redraw
    canvas.hidden = false
    const scale = Math.min(devicePixelRatio, 2),
      w = canvas.clientWidth,
      h = canvas.clientHeight
    if (refresh) {
      if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale)
      if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale)
      lines = primary.map((curve, i) => ({ side: 0, stage: 0, phase: 'ABC'[i], points: project(curve, 180) }))
      for (const route of routes) {
        const { path, tubularSegments } = (route.mesh.geometry as T.TubeGeometry).parameters
        lines.push({ side: 1, stage: route.stage, points: project(path, tubularSegments, route) })
      }
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, w, h)
    for (const { side, stage, points, phase } of lines) {
      if (!visible[side]) continue
      const age = times[side]
      draw(points, colors[side], age, side === 0 ? age / 2.4 : age / 0.65 - stage, phase)
    }
  }
}
