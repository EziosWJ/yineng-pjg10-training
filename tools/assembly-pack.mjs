import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { encodeMesh } from './encode.mjs'

// One table of unique encoded meshes per package. Different nodes and even
// different GLB meshes may resolve to the same geometry.
export function createAssemblyPack(model) {
  const packed = new Map()
  const geometry = []
  const streams = []

  function addMesh(mesh) {
    const { info, v, idx, lod } = encodeMesh(mesh, model)
    const key = createHash('sha256')
      .update(JSON.stringify(info))
      .update(v)
      .update(idx)
      .update(lod)
      .digest('hex')
    if (!packed.has(key)) {
      packed.set(key, geometry.length)
      geometry.push(info)
      streams.push(v, idx, lod)
    }
    return { index: packed.get(key), triangles: info.count / 3 }
  }

  function encode({ items, materials, rig }) {
    const meta = { version: 3, sourceSha256: model.sha, geometry, items, materials, rig }
    const header = Buffer.from(JSON.stringify(meta))
    const head = Buffer.alloc(4)
    head.writeUInt32LE(header.length)
    return gzipSync(Buffer.concat([head, header, ...streams]), { level: 6 })
  }

  return { addMesh, encode }
}
