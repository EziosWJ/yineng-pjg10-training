// Diagnostic sweep. Preserve all contacts, including source fit surfaces.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { loadAssembly } from '../src/assembly.ts'
import { solveShutter } from '../src/linkage.ts'
import { contacts } from './contact.mjs'
import { Vector3 } from 'three'
const model = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
const { instanceSourceNodes: ids } = JSON.parse(readFileSync('reports/bindings.json'))
const pieces = new Map(model.pieces.map((p) => [ids[p.item.key], p]))
const selected = (re) => ids.filter((i) => re.test(pieces.get(i).item.joint))
const leaf = selected(/^(door|latch)/),
  car = selected(/^core$/),
  rails = selected(/^(track|legs)$/)
const cabinet = selected(/^(fixed|side.rod|lock|crank|input)$/).filter((i) => pieces.get(i).bounds.max.z > 0.45)
mkdirSync('reports/v2', { recursive: true })
const rows = ['stage,value,unit,triangles_crossing_node_pairs']
function sample(label, value, unit, left, right) {
  const hits = contacts(pieces)(left, right)
  rows.push([label, +value.toFixed(4), unit, hits.map((a) => a.join('/')).join(' ')].join(','))
}
const raised = { latchLeft: 1, latchRight: 1 }
const open = { ...raised, door: 1 }
for (let i = 0; i <= 20; i++) {
  const s = i / 20
  for (const [label, state] of [
    ['left', { latchLeft: s }],
    ['rightOnly', { latchRight: s }],
    ['right', { latchLeft: 1, latchRight: s }],
    ['both', { latchLeft: s, latchRight: s }],
  ]) {
    model.pose(state)
    sample(label, i * 5, '%', leaf, cabinet)
  }
}
for (let i = 0; i <= 79; i++) {
  model.pose({ ...raised, door: i / 78 })
  sample('open', i, 'deg', leaf, cabinet.concat(rails))
}
for (let i = 0; i <= 40; i++) {
  const t = i / 40
  model.pose({ ...open, service: { rack: t } })
  sample('deploy', i * 2.5, '%', rails, leaf.concat(car))
  model.pose({
    ...open,
    service: { rack: 1, legs: 1, strap: 1, boltL: 1, boltR: 1, earthBolt: 1, outside: t },
  })
  sample('pull', 675 * t, 'mm', car, rails.concat(leaf))
  model.pose({ ground: 1, core: t })
  sample('bar', -160 * t, 'mm', [1543], car)
  sample('shutter', 120 * t, 'mm', [1688, 1686, 1687, 1494, 1561, 1676, 1678], car)
  sample('shutterContacts', 120 * t, 'mm', [1688], [1764, 1770, 1792])
}
// The screw nut is nominally 140 mm from the bearing. Refine the last 20 mm.
for (let mm = 0; mm <= 160; mm += mm < 140 ? 4 : 1) {
  model.pose({ ground: 1, core: mm / 160 })
  sample(
    'drive',
    -mm,
    'mm',
    [1493, 1498, 1502, 1503, 1538, 1543, 1544, 1545, 1641, 1642, 933, 934, 1406, 1407],
    [1499, 1500, 1501, 1511, 1629, 1630, 3309, 3310, 3313, 3314, 3315],
  )
}
const high = (i) => {
  const p = pieces.get(i),
    g = p.mesh.geometry,
    v = new Vector3()
  let y = -Infinity,
    z = -Infinity
  for (const ix of g.index.array.subarray(p.start, p.start + p.count)) {
    v.fromBufferAttribute(g.attributes.position, ix).applyMatrix4(p.mesh.matrixWorld)
    y = Math.max(y, v.y)
    z = Math.max(z, v.z)
  }
  return [y * 1000, z * 1000]
}
model.pose({ ...open, service: { rack: 1, legs: 1, outside: 1 } })
for (const i of [697, 698, 706, 708, 746, 1348]) console.log(i, high(i))
console.log('Rigid slide at +120 mm', solveShutter(0.12, -0.16).rigidTravel * 1000)
writeFileSync('reports/v2/clearance.csv', rows.join('\n') + '\n')
