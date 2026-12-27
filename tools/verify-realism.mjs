import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const base = 'reports/realism/'
const read = (n, file) => readFileSync(base + 'V' + n + '/' + file)
const load = (n) => JSON.parse(read(n, 'shots.json'))
const original = load(1)
for (let n = 1; n <= 4; n++) {
  const shots = load(n)
  for (const [name, shot] of Object.entries(original)) {
    if (name === 'times') continue
    for (const field of [
      'eye',
      'target',
      's',
      'id',
      'sub',
      'state',
      'guide',
      'ratio',
      'clip',
      'gpu',
      'stage',
    ])
      assert.deepEqual(shots[name][field], shot[field], name + ' ' + field)
    const file = read(n, name + '.png')
    assert.equal(file.readUInt32BE(16), 1280)
    assert.equal(file.readUInt32BE(20), 792)
  }
  assert.ok(read(n, 'A.png').equals(read(n, 'repeat.png')))
  const sample = shots.times ? JSON.parse(read(n, 'bench.json')) : shots
  for (const key of ['eye', 'target', 'state', 'gpu', 'calls', 'triangles', 'ao'])
    assert.deepEqual(sample.A[key], shots.A[key])
  const { calls, triangles, ao, ready } = sample.A
  const times = sample.times?.sort((a, b) => a - b)
  console.log('V' + n, { calls, triangles, ao, ready })
  if (times) {
    const k = Math.floor(times.length / 2)
    console.log({
      times,
      median: (times[k] + times[times.length - 1 - k]) / 2,
      p95: times[Math.ceil(0.95 * times.length) - 1],
    })
  }
}
