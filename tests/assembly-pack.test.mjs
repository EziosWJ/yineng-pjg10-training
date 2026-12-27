import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { createAssemblyPack } from '../tools/assembly-pack.mjs'

test('独立装配可复用相同几何，不沿用上一台设备的表和绑定', () => {
  const buffers = [
    Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
    Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1),
    Uint16Array.of(0, 1, 2),
  ]
  const model = {
    sha: 'fixture',
    doc: { accessors: [{ min: [0, 0, 0], max: [1, 1, 0] }] },
    data: (i) => buffers[i],
  }
  const mesh = { primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }
  function header(pack, items) {
    const bytes = gunzipSync(pack.encode({ items, materials: {}, rig: {} }))
    return JSON.parse(bytes.toString('utf8', 4, 4 + bytes.readUInt32LE(0)))
  }
  const first = createAssemblyPack(model)
  const items = ['a', 'b'].map((part) => ({ part, g: first.addMesh(mesh).index }))
  const data = header(first, items)
  assert.equal(data.geometry.length, 1)
  assert.equal(data.geometry[0].count, 3)
  assert.deepEqual(data.items, [
    { part: 'a', g: 0 },
    { part: 'b', g: 0 },
  ])
  const second = header(createAssemblyPack({ ...model, sha: 'other' }), [])
  assert.equal(second.sourceSha256, 'other')
  assert.deepEqual(second.items, [])
  assert.deepEqual(second.geometry, [])
})
