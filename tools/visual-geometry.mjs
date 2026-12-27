import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { MeshoptDecoder } from 'meshoptimizer'
import assert from 'node:assert/strict'
await MeshoptDecoder.ready
function decode(path) {
  const raw = gunzipSync(readFileSync(path + '/generated/assembly.bin'))
  let at = raw.readUInt32LE() + 4
  const meta = JSON.parse(raw.subarray(4, at))
  const triangles = meta.geometry.map(({ v, i, l, used, count }) => {
    const bytes = new Uint8Array(used * 12),
      idx = new Uint32Array(count)
    MeshoptDecoder.decodeVertexBuffer(bytes, used, 12, raw.subarray(at, at + v))
    at += v
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), count, 4, raw.subarray(at, at + i))
    at += l + i
    const xyz = new Uint16Array(bytes.buffer)
    const points = Array.from(idx, (k) => xyz[k * 6] * 2 ** 32 + xyz[k * 6 + 1] * 65536 + xyz[k * 6 + 2])
    // meshopt may cyclically rotate a triangle. Compare oriented tuples.
    const faces = []
    for (let k = 0; k < count; k += 3) {
      const [a, b, c] = points.slice(k, k + 3)
      faces.push([a + ',' + b + ',' + c, b + ',' + c + ',' + a, c + ',' + a + ',' + b].sort()[0])
    }
    return faces.sort()
  })
  const total = (key) => meta.items.reduce((s, item) => s + meta.geometry[item.g][key] / 3, 0)
  console.log(path, { full: total('count'), preview: total('low'), instances: meta.items.length })
  return { meta, triangles }
}
const a = decode('.visual/original'),
  b = decode('dist')
assert.deepEqual(a.meta.rig, b.meta.rig)
assert.equal(a.meta.items.length, b.meta.items.length)
for (const [i, { g, ...item }] of a.meta.items.entries()) {
  const { g: h, ...after } = b.meta.items[i]
  assert.deepEqual(item, after)
  for (const k of ['min', 'scale', 'count']) assert.deepEqual(a.meta.geometry[g][k], b.meta.geometry[h][k])
  assert.ok(
    a.triangles[g].every((x, j) => x === b.triangles[h][j]),
    'instance ' + i,
  )
}
console.log('All full-detail positions, winding, instance attributes and rig match.')
