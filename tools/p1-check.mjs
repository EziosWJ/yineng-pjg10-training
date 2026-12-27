import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (file) => readFileSync('reports/realism/P1/' + file)
const parsed = (file) => JSON.parse(read(file))
const base = parsed('before/bench.json')
const stages = ['before', 'after', 'balanced', 'standard']
const images = ['closed', 'A', 'ghost']
for (const stage of stages) {
  const report = parsed(stage + '/bench.json')
  assert.equal(report.browser, base.browser)
  for (const name of images) {
    const { data, orbit, rss } = report[name]
    const ref = base[name].data
    for (const k of [
      'state',
      'eye',
      'target',
      'sub',
      'gpu',
      'exposure',
      'env',
      'lighting',
      'clip',
      'stage',
      'guide',
      'calls',
      'triangles',
    ]) {
      assert.deepEqual(data[k], ref[k], stage + '/' + name + '/' + k)
    }
    if (stage === 'after')
      assert.deepEqual(read(stage + '/' + name + '.png'), read('before/' + name + '.png'))
    assert.ok(orbit.times.reduce((a, b) => a + b, 0) >= 30000)
    const sorted = orbit.times.toSorted((a, b) => a - b)
    const n = sorted.length
    const mid = (sorted[Math.floor(n / 2)] + sorted[Math.floor((n - 1) / 2)]) / 2
    console.log(
      '|',
      stage,
      '|',
      name,
      '|',
      n,
      '|',
      Math.round(mid),
      '|',
      Math.round(sorted[Math.ceil(n * 0.95) - 1]),
      '|',
      data.calls,
      '/',
      data.triangles,
      '|',
      Math.round(rss.renderer / 1e6),
      '/',
      Math.round(rss.GPU / 1e6),
      '|',
    )
  }
}
assert.deepEqual(read('trace/A.png'), read('before/A.png'))
const trace = parsed('trace/trace.json')
assert.equal(trace.result.samples, '32')
console.log('WebGPU', trace.result)

const orbit = parsed('orbit1080.json')
for (const scene of ['closed', 'ghost', 'open']) {
  const row = [scene]
  for (const stage of ['before', 'after']) {
    const { samples, width, height, door } = orbit[stage][scene]
    const ref = orbit.before[scene]
    assert.deepEqual([width, height, door], [ref.width, ref.height, ref.door])
    const ms = samples.map((s) => s.ms)
    assert.ok(ms.reduce((a, b) => a + b, 0) >= 30000)
    const sorted = ms.slice(1).sort((a, b) => a - b)
    const n = sorted.length
    row.push(
      n,
      Math.round((sorted[Math.floor(n / 2)] + sorted[Math.floor((n - 1) / 2)]) / 2),
      Math.round(sorted[Math.ceil(n * 0.95) - 1]),
    )
  }
  console.log(row.join(' | '))
}
