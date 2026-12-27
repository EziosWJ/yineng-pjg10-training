// Join only two-sided, oppositely wound edges inside one primitive.
// Angle weights keep a triangulated quad's diagonal from pulling the highlight.
import { Vector3 } from 'three'
export function smooth(pos, normal, idx) {
  const ids = new Uint32Array(pos.length / 3),
    points = new Map()
  for (let i = 0; i < ids.length; i++) {
    const key = pos[3 * i] + ',' + pos[3 * i + 1] + ',' + pos[3 * i + 2]
    if (!points.has(key)) points.set(key, points.size)
    ids[i] = points.get(key)
  }
  const parent = ids.map((_, i) => i),
    pairs = new Map(),
    weights = new Float32Array(ids.length)
  function root(i) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  const limit = Math.cos(Math.PI / 7.5)
  function join(i, j) {
    if (a.fromArray(normal, 3 * i).dot(b.fromArray(normal, 3 * j)) >= limit) parent[root(i)] = root(j)
  }
  const next = (k) => (k % 3 === 2 ? k - 2 : k + 1)
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k],
      j = idx[next(k)],
      h = idx[next(next(k))]
    a.fromArray(pos, 3 * i)
    b.fromArray(pos, 3 * j).sub(a)
    c.fromArray(pos, 3 * h).sub(a)
    weights[i] += b.angleTo(c)
    const u = ids[i],
      v = ids[j],
      key = Math.min(u, v) * points.size + Math.max(u, v)
    if (u === v) continue
    const prev = pairs.get(key)
    if (prev === undefined) pairs.set(key, k)
    else if (typeof prev === 'number' && ids[idx[prev]] === v) pairs.set(key, [prev, k])
    else pairs.set(key, null)
  }
  for (const pair of pairs.values())
    if (Array.isArray(pair)) {
      const [k, l] = pair
      join(idx[k], idx[next(l)])
      join(idx[next(k)], idx[l])
    }
  const sum = new Float64Array(normal.length),
    out = normal.slice()
  for (let i = 0; i < ids.length; i++) {
    const r = root(i)
    for (let d = 0; d < 3; d++) sum[3 * r + d] += weights[i] * normal[3 * i + d]
  }
  for (let i = 0; i < ids.length; i++) {
    a.fromArray(sum, 3 * root(i)).normalize()
    if (a.dot(b.fromArray(normal, 3 * i)) >= limit) a.toArray(out, 3 * i)
  }
  return out
}
