import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Box3, Matrix4, Vector3, Quaternion } from 'three'

export function readGlb(path, expected) {
  const bytes = readFileSync(path)
  const sha = createHash('sha256').update(bytes).digest('hex')
  if (sha !== expected) throw Error('模型版本已变动，请重新核对部件、材质与机构绑定 ' + path)
  const end = 20 + bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, end))
  const { nodes, meshes, accessors, bufferViews } = doc
  const decode = new TextDecoder('gb18030', { fatal: true })
  const parents = new Map()
  const world = [],
    names = [],
    boxes = []
  function visit(i, parent) {
    if (parents.has(i)) throw Error('装配循环或多重父级 ' + i)
    parents.set(i, parent)
    const n = nodes[i]
    try {
      names[i] = /[^\x00-\xff]/.test(n.name)
        ? n.name
        : decode.decode(Uint8Array.from(n.name, (c) => c.charCodeAt(0)))
    } catch {
      names[i] = n.name
    }
    world[i] = new Matrix4().compose(
      new Vector3(...(n.translation ?? [])),
      new Quaternion(...(n.rotation ?? [])),
      new Vector3(...(n.scale ?? [1, 1, 1])),
    )
    if (parent !== null) world[i].premultiply(world[parent])
    const box = (boxes[i] = new Box3())
    if (n.mesh != null)
      for (const p of meshes[n.mesh].primitives) {
        const a = accessors[p.attributes.POSITION]
        box.union(new Box3(new Vector3(...a.min), new Vector3(...a.max)).applyMatrix4(world[i]))
      }
    for (const c of n.children ?? []) {
      visit(c, i)
      box.union(boxes[c])
    }
  }
  for (const i of doc.scenes[doc.scene].nodes) visit(i, null)
  if (parents.size !== nodes.length) throw Error('发现游离节点')
  function data(id) {
    const a = accessors[id],
      v = bufferViews[a.bufferView]
    const T = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]
    const dim = { SCALAR: 1, VEC3: 3, VEC2: 2, VEC4: 4 }[a.type]
    if (v.byteStride && v.byteStride !== T.BYTES_PER_ELEMENT * dim) throw Error('未处理的交错数据')
    return new T(
      bytes.buffer,
      bytes.byteOffset + end + 8 + (v.byteOffset || 0) + (a.byteOffset || 0),
      a.count * dim,
    )
  }
  const lineage = (i) => (i == null ? [] : [...lineage(parents.get(i)), i])
  return { doc, sha, nodes, meshes, parents, world, names, boxes, data, lineage }
}
