import { readModel } from './devices/pjg-10/model.mjs'
import { Vector3 } from 'three'
import { readFileSync, writeFileSync } from 'node:fs'
const a = readModel(),
  b = readModel('model_v3.glb', 'ee9afa25695a02843063bdd3f5d6bebe68e783facd2706e21e89963e9ae81309')
const { instances } = JSON.parse(readFileSync('reports/bindings.json'))
const key = (v) =>
  v
    .toArray()
    .map((x) => Math.round(x * 1e5))
    .join(',')
function scan(model, i, old) {
  const { nodes, meshes, data, world } = model
  meshes[nodes[i].mesh].primitives.forEach((p, j) => {
    const xyz = data(p.attributes.POSITION),
      idx = data(p.indices)
    const keys = [],
      parent = new Map()
    function root(x) {
      while (parent.has(x)) x = parent.get(x)
      return x
    }
    const tri = (k) =>
      [0, 1, 2].map((d) => {
        const t = idx[k + d]
        return (keys[t] ??= key(new Vector3().fromArray(xyz, 3 * t).applyMatrix4(world[i])))
      })
    if (!old)
      for (let k = 0; k < idx.length; k += 3) {
        const [u, v, w] = tri(k).map(root)
        if (v !== u) parent.set(v, u)
        if (w !== u) parent.set(w, u)
      }
    for (let k = 0; k < idx.length; k += 3 * (old ? Math.max(1, Math.floor(idx.length / 96)) : 1)) {
      const t = tri(k),
        id = t.sort().join('/')
      if (old) {
        samples.set(id, samples.has(id) ? null : old)
        continue
      }
      const item = samples.get(id)
      if (!item) continue
      const dest = [i, b.names[i], j, root(t[0])].join('/')
      if (!hits.has(dest)) hits.set(dest, new Set())
      hits.get(dest).add(item.part + '#' + item.source)
    }
  })
}
const samples = new Map(),
  hits = new Map()
for (const row of instances) scan(a, row.source, row)
b.nodes.forEach((n, i) => {
  if (n.mesh != null) scan(b, i)
})
const matched = new Set([...hits.values()].flatMap((s) => [...s]))
const missed = instances
  .filter((r) => !matched.has(r.part + '#' + r.source))
  .map((r) => r.part + '#' + r.source)
console.log(matched.size, missed.length)
writeFileSync(
  'reports/visual/map.json',
  JSON.stringify({ missed, components: Object.fromEntries([...hits].map(([k, v]) => [k, [...v]])) }, null, 1),
)
