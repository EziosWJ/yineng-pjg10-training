import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3, Texture } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { smooth } from '../tools/smooth.mjs'

test('右筒解码后 80 面径向连续，端面仍沿轴向', async () => {
  const ids = JSON.parse(readFileSync('reports/bindings.json')).instanceSourceNodes
  const a = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')), new Texture())
  const p = a.pieces.find((x) => ids[x.item.key] === 2808)
  const g = p.mesh.geometry
  let wall = 0,
    cap = 0,
    max = 0
  for (let i = p.start; i < p.start + p.count; i += 3) {
    const verts = [0, 1, 2].map((j) => {
      const k = g.index.getX(i + j)
      const v = new Vector3().fromBufferAttribute(g.attributes.position, k).multiplyScalar(1000)
      const n = new Vector3().fromBufferAttribute(g.attributes.normal, k).normalize()
      return { x: v.x, n, r: new Vector3(0, v.y - 935.654, v.z + 412.0025) }
    })
    const xs = verts.map((v) => v.x)
    const span = Math.max(...xs) - Math.min(...xs)
    if (
      verts.every((v) => Math.abs(v.r.length() - 234) < 0.02 && v.x >= 383.88 && v.x <= 733.92) &&
      span > 340
    ) {
      wall++
      for (const v of verts) max = Math.max(max, (v.n.angleTo(v.r) * 180) / Math.PI)
    }
    if (
      span < 0.01 &&
      verts.some((v) => Math.abs(v.r.length() - 234) < 0.02) &&
      verts.every((v) => Math.abs(v.n.x) > 0.999)
    )
      cap++
  }
  console.log({ wall, cap, max })
  assert.equal(wall, 80)
  assert.ok(max < 1 && cap > 0)
})
test('六角件 60° 折角不合并', () => {
  const pos = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, -0.5, 0.866]
  const n = new Float32Array(
    [...Array(3).fill([0, 0, 1]), ...Array(3).fill([0, Math.sqrt(0.75), 0.5])].flat(),
  )
  assert.deepEqual(smooth(pos, n, [0, 1, 2, 3, 4, 5]), n)
})
