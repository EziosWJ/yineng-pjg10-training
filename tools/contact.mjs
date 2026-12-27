// Strict transverse triangle crossings, excluding coplanar contact. Distances in m.
import { Box3, Vector3, Ray } from 'three'
const ray = new Ray(),
  hit = new Vector3()
function pierces([a, b, c], tri) {
  for (const [p, q] of [
    [a, b],
    [b, c],
    [c, a],
  ]) {
    ray.origin.copy(p)
    const length = ray.direction.subVectors(q, p).length()
    ray.direction.normalize()
    if (ray.intersectTriangle(...tri, false, hit)) {
      const d = p.distanceTo(hit)
      if (d > 1e-5 && d < length - 1e-5) return true
    }
  }
  return false
}
function branch(tris) {
  const box = new Box3()
  for (const t of tris) box.union(t.box)
  if (tris.length <= 8) return { box, tris }
  const size = box.getSize(new Vector3())
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z'
  tris.sort((a, b) => a.center[axis] - b.center[axis])
  const mid = tris.length >> 1
  return { box, left: branch(tris.slice(0, mid)), right: branch(tris.slice(mid)) }
}
function tree({ mesh, start, count }) {
  const tris = []
  const { attributes, index } = mesh.geometry
  for (let j = start; j < start + count; j += 3) {
    const vertices = [0, 1, 2].map((i) =>
      new Vector3()
        .fromBufferAttribute(attributes.position, index.getX(j + i))
        .applyMatrix4(mesh.matrixWorld),
    )
    const box = new Box3().setFromPoints(vertices)
    tris.push({ box, vertices, center: box.getCenter(new Vector3()) })
  }
  return branch(tris)
}
function cross(a, b) {
  if (!a.box.intersectsBox(b.box)) return false
  if (!a.tris) return cross(a.left, b) || cross(a.right, b)
  if (!b.tris) return cross(a, b.left) || cross(a, b.right)
  for (const t of a.tris)
    for (const u of b.tris)
      if (t.box.intersectsBox(u.box) && (pierces(t.vertices, u.vertices) || pierces(u.vertices, t.vertices)))
        return true
  return false
}
export function contacts(pieces) {
  const boxes = new Map(),
    trees = new Map()
  const lookup = (cache, p, create) => {
    if (!cache.has(p)) cache.set(p, create(p))
    return cache.get(p)
  }
  const box = (p) => lookup(boxes, p, (p) => p.bounds.clone().applyMatrix4(p.mesh.matrixWorld))
  return (left, right) => {
    const pairs = []
    for (const i of left)
      for (const j of right) {
        const a = pieces.get(i),
          b = pieces.get(j)
        if (box(a).intersectsBox(box(b)) && cross(lookup(trees, a, tree), lookup(trees, b, tree)))
          pairs.push([i, j])
      }
    return pairs
  }
}
