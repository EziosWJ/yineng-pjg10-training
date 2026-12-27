import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const base = 'reports/realism/P1.5/'
const read = (path) => JSON.parse(readFileSync(base + path))
const first = read('before/bench.json')
for (const group of ['material', 'lighting', 'combined', 'refined', 'after', 'final', 'photo-final']) {
  const photo = group.startsWith('photo')
  const shots = photo ? { A: read(group + '/photo.json') } : read(group + '/bench.json')
  for (const id of Object.keys(first).filter((id) => id !== 'browser')) {
    if (!shots[id] && !['after', 'final'].includes(group)) continue
    const a = first[id].data,
      b = shots[id].data
    for (const k of [
      'eye',
      'target',
      's',
      'state',
      'guide',
      'stage',
      'clip',
      'quality',
      'ratio',
      'triangles',
      'ao',
    ])
      assert.deepEqual(a[k], b[k], group + ' ' + id + ' ' + k)
    const png = readFileSync(base + group + '/' + id + '.png')
    assert.deepEqual(png.subarray(16, 24), readFileSync(base + 'before/' + id + '.png').subarray(16, 24))
    console.log(group, id, b.triangles, png.readUInt32BE(16), png.readUInt32BE(20))
  }
}
assert.deepEqual(readFileSync(base + 'photo-final/A.png'), readFileSync(base + 'final/A.png'))
console.log('photo input identical')
