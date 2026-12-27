import { smooth } from './smooth.mjs'
import { MeshoptEncoder as encoder, MeshoptSimplifier as simplifier } from 'meshoptimizer'
await Promise.all([encoder.ready, simplifier.ready])

// Mesh-local 16-bit coordinates, signed 8-bit normals, then meshopt lossless coding.
export function encodeMesh(mesh, { doc, data }) {
  const chunks = mesh.primitives.map((p) => ({
    pos: data(p.attributes.POSITION),
    normal: data(p.attributes.NORMAL),
    idx: data(p.indices),
    bounds: doc.accessors[p.attributes.POSITION],
  }))
  for (const chunk of chunks) chunk.normal = smooth(chunk.pos, chunk.normal, chunk.idx)
  const count = chunks.reduce((s, c) => s + c.idx.length, 0)
  const min = [0, 1, 2].map((j) => Math.min(...chunks.map((c) => c.bounds.min[j])))
  const scale = min.map((v, j) => (Math.max(...chunks.map((c) => c.bounds.max[j])) - v) / 65535)
  const indices = new Uint32Array(count)
  let offset = 0,
    base = 0
  for (const { pos, idx } of chunks) {
    for (const index of idx) indices[offset++] = base + index
    base += pos.length / 3
  }
  let [map, used] = encoder.reorderMesh(indices, true, true)
  const vertex = new Uint8Array(used * 12)
  const positions = new Float32Array(used * 3)
  const u16 = new Uint16Array(vertex.buffer)
  let src = 0
  for (const { pos, normal } of chunks) {
    for (let i = 0; i < pos.length; i += 3) {
      const target = map[src++]
      if (target >= used) continue
      for (let d = 0; d < 3; d++) {
        positions[3 * target + d] = pos[i + d]
        const q = scale[d] ? Math.round((pos[i + d] - min[d]) / scale[d]) : 0
        if (q < 0 || q > 65535) throw Error('坐标超出范围')
        u16[6 * target + d] = q
        vertex[12 * target + 6 + d] = Math.round(normal[i + d] * 127)
      }
    }
  }
  // V2 exports many CAD triangles with separate, byte-identical corners.
  // Weld only when both packed position and normal agree, within one source mesh.
  const unique = new Map()
  const weld = new Uint32Array(used)
  const bytes = Buffer.from(vertex.buffer)
  for (let i = 0; i < used; i++) {
    const key = bytes.toString('latin1', i * 12, i * 12 + 9)
    if (!unique.has(key)) {
      const target = unique.size
      unique.set(key, target)
      vertex.copyWithin(target * 12, i * 12, i * 12 + 12)
      positions.copyWithin(target * 3, i * 3, i * 3 + 3)
    }
    weld[i] = unique.get(key)
  }
  for (let i = 0; i < count; i++) indices[i] = weld[indices[i]]
  used = unique.size
  const v = encoder.encodeVertexBuffer(vertex.subarray(0, used * 12), used, 12)
  const idx = encoder.encodeIndexBuffer(new Uint8Array(indices.buffer), count, 4)
  let [preview] =
    count > 360
      ? simplifier.simplify(indices, positions, 3, Math.max(108, Math.floor(count / 100) * 3), 0.016, [
          'Prune',
        ])
      : [indices]
  // Very detailed CAD meshes have many coincident seams. Cluster small features
  // only in the navigation index stream. The precise stream stays intact.
  if (preview.length > 1200) {
    const grid = (Math.max(...scale) * 65535) / (preview.length > 300000 ? 25 : 60)
    const cells = new Map(),
      remap = new Uint32Array(used)
    for (let i = 0; i < used; i++) {
      const xyz = [0, 1, 2].map((j) => Math.round((positions[i * 3 + j] - min[j]) / grid))
      const key = xyz[0] + 128 * xyz[1] + 16384 * xyz[2]
      if (!cells.has(key)) cells.set(key, i)
      remap[i] = cells.get(key)
    }
    const out = []
    for (let j = 0; j < preview.length; j += 3) {
      const a = remap[preview[j]],
        b = remap[preview[j + 1]],
        c = remap[preview[j + 2]]
      if (a !== b && b !== c && c !== a) out.push(a, b, c)
    }
    if (out.length >= 90) preview = new Uint32Array(out)
  }
  const lod =
    preview.length && preview.length < count
      ? encoder.encodeIndexBuffer(
          new Uint8Array(preview.buffer, preview.byteOffset, preview.byteLength),
          preview.length,
          4,
        )
      : new Uint8Array(0)
  return {
    info: {
      min,
      scale,
      count,
      used,
      v: v.length,
      i: idx.length,
      l: lod.length,
      low: lod.length ? preview.length : count,
    },
    v,
    idx,
    lod,
  }
}
