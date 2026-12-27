// Project the actual assembly into an orthographic line drawing for the launch screen.
// Run after npm run assets. ImageMagick encodes the generated grayscale mask.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { Vector3 } from 'three'
import { loadAssembly } from '../src/assembly.ts'

const { group } = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
group.updateMatrixWorld()
const size = 2400
const depth = new Float32Array(size * size).fill(-Infinity)
const normals = new Int8Array(size * size * 3)
const eye = new Vector3(0.84, 0.52, 1.18).normalize()
const right = new Vector3().crossVectors(new Vector3(0, 1, 0), eye).normalize()
const up = new Vector3().crossVectors(eye, right)
const center = new Vector3(0.02, 0.61, 0.04)
const v = new Vector3(),
  n = new Vector3(),
  edge = new Vector3()
group.traverseVisible((mesh) => {
  if (!mesh.isMesh || mesh.material.opacity < 0.5) return
  const { attributes, index } = mesh.geometry
  const points = Array.from({ length: attributes.position.count }, (_, i) => {
    v.fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld).sub(center)
    return new Vector3(size / 2 + v.dot(right) * 1160, size / 2 - v.dot(up) * 1160, v.dot(eye) * 1160)
  })
  const get = (i) => points[index ? index.getX(i) : i]
  const count = index?.count ?? points.length
  for (let i = 0; i < count; i += 3) {
    const a = get(i),
      b = get(i + 1),
      c = get(i + 2)
    n.subVectors(b, a).cross(edge.subVectors(c, a))
    if (Math.abs(n.z) < 1e-5) continue
    const inv = 1 / n.z
    n.normalize().multiplyScalar(Math.sign(n.z) * 127)
    const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))),
      x1 = Math.min(size - 1, Math.max(a.x, b.x, c.x))
    const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y))),
      y1 = Math.min(size - 1, Math.max(a.y, b.y, c.y))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * (c.y - a.y) - (y - a.y) * (c.x - a.x)) * inv
        const w = ((y - a.y) * (b.x - a.x) - (x - a.x) * (b.y - a.y)) * inv
        if (u < 0 || w < 0 || u + w > 1) continue
        const p = y * size + x,
          z = a.z + u * (b.z - a.z) + w * (c.z - a.z)
        if (z <= depth[p]) continue
        depth[p] = z
        normals[3 * p] = n.x
        normals[3 * p + 1] = n.y
        normals[3 * p + 2] = n.z
      }
  }
})
const mask = Buffer.alloc(size * size)
for (let p = size + 1; p < depth.length - size - 1; p++) {
  if (!normals[p * 3 + 2]) continue
  mask[p] = 10
  for (const d of [-1, 1, -size, size]) {
    const q = p + d
    if (
      !normals[q * 3 + 2] ||
      Math.abs(depth[q] - depth[p]) > 10 ||
      normals[p * 3] * normals[q * 3] +
        normals[p * 3 + 1] * normals[q * 3 + 1] +
        normals[p * 3 + 2] * normals[q * 3 + 2] <
        13300
    ) {
      mask[p] = 255
      break
    }
  }
}
const raw = 'public/generated/splash.gray'
writeFileSync(raw, mask)
try {
  execFileSync(
    'convert',
    [
      '-size',
      size + 'x' + size,
      '-depth',
      '8',
      'gray:' + raw,
      '-define',
      'webp:lossless=true',
      'assets/outline.webp',
    ],
    { stdio: 'inherit' },
  )
} finally {
  unlinkSync(raw)
}
