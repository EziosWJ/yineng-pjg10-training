// A deterministic orthographic depth raster. Source and decoded geometry share a
// camera and a palette, but use independent position, transform and index data.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'
import { Euler, Matrix4, Vector3 } from 'three'
import { loadAssembly } from '../src/assembly.ts'
import { readModel } from './devices/pjg-10/model.mjs'

const out = 'reports/compare-v2'
const model = readModel()
const registry = JSON.parse(readFileSync('reports/bindings.json'))
assert.equal(registry.sha256, model.sha)
const app = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
const nodes = model.nodes.flatMap((node, i) =>
  node.mesh != null && !registry.omittedAnimationMarkers.includes(i) ? [i] : [],
)
assert.equal(nodes.length, app.pieces.length)
app.detail(false)
app.pose(0, 0)
mkdirSync(out, { recursive: true })

const W = 1920,
  H = 1536
function raster() {
  const rgb = new Uint8ClampedArray(W * H * 3).fill(238),
    depth = new Float32Array(W * H).fill(-Infinity)
  const point = new Vector3(),
    normal = new Vector3(),
    edge = new Vector3()
  const light = new Vector3(0.42, -0.68, 0.6).normalize()
  function draw(positions, indices, matrix, color) {
    const transformed = new Float64Array(positions.length)
    for (let i = 0; i < positions.length; i += 3)
      point.fromArray(positions, i).applyMatrix4(matrix).toArray(transformed, i)
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        c = indices[i + 2] * 3
      const x = transformed[a],
        y = transformed[a + 1],
        z = transformed[a + 2]
      const u = transformed[b] - x,
        v = transformed[b + 1] - y,
        w = transformed[b + 2] - z
      const l = transformed[c] - x,
        m = transformed[c + 1] - y,
        n = transformed[c + 2] - z
      const det = u * m - v * l
      if (Math.abs(det) < 1e-8) continue
      const x0 = Math.max(0, Math.ceil(x + Math.min(u, l, 0))),
        x1 = Math.min(W - 1, Math.floor(x + Math.max(u, l, 0)))
      const y0 = Math.max(0, Math.ceil(y + Math.min(v, m, 0))),
        y1 = Math.min(H - 1, Math.floor(y + Math.max(v, m, 0)))
      if (x0 > x1 || y0 > y1) continue
      normal
        .set(u, v, w)
        .cross(edge.set(l, m, n))
        .normalize()
      const shade = 0.48 + 0.62 * Math.abs(normal.dot(light))
      for (let j = y0; j <= y1; j++)
        for (let k = x0; k <= x1; k++) {
          const s = ((k - x) * m - (j - y) * l) / det,
            t = ((j - y) * u - (k - x) * v) / det
          if (s < 0 || t < 0 || s + t > 1) continue
          const index = j * W + k,
            d = z + s * w + t * n
          if (d <= depth[index]) continue
          depth[index] = d
          for (let ch = 0; ch < 3; ch++) rgb[index * 3 + ch] = color[ch] * shade
        }
    }
  }
  return { draw, rgb, depth }
}

function png(name, rgb) {
  const u32 = (x) => {
    const b = Buffer.alloc(4)
    b.writeUInt32BE(x)
    return b
  }
  function chunk(type, bytes) {
    const block = Buffer.concat([Buffer.from(type), bytes])
    return Buffer.concat([u32(bytes.length), block, u32(crc32(block))])
  }
  const pixels = Buffer.alloc((H / 2) * (1 + (W * 3) / 2))
  let j = 0
  for (let y = 0; y < H; y += 2) {
    j++
    for (let x = 0; x < W; x += 2)
      for (let k = 0; k < 3; k++) {
        const i = (y * W + x) * 3 + k
        pixels[j++] = Math.round((rgb[i] + rgb[i + 3] + rgb[i + W * 3] + rgb[i + W * 3 + 3]) / 4)
      }
  }
  writeFileSync(
    out + '/' + name + '.png',
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', Buffer.concat([u32(W / 2), u32(H / 2), Buffer.from([8, 2, 0, 0, 0])])),
      chunk('IDAT', deflateSync(pixels)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  )
}

const rows = []
for (const [key, title, tilt, yaw, scale, target] of [
  ['outside', '闭门整机', 0.22, -0.76, 900, [0.04, 0.62, 0]],
  ['inside', '去壳内部', 0.35, 0.54, 955, [-0.1, 0.59, 0.125]],
]) {
  app.display(key === 'inside' ? 'hidden' : 'solid')
  const view = new Matrix4()
    .makeTranslation(W / 2, H / 2, 0)
    .multiply(new Matrix4().makeScale(scale, -scale, scale))
    .multiply(new Matrix4().makeRotationFromEuler(new Euler(tilt, yaw, 0)))
    .multiply(new Matrix4().makeTranslation(...target.map((v) => -v)))
  const raw = raster(),
    before = raster(),
    after = raster(),
    matrix = new Matrix4()
  let triangles = 0
  for (const { item, mesh, start, count } of app.pieces) {
    if (!mesh.visible) continue
    const node = nodes[item.key]
    const hex = mesh.material.color.getHex(),
      color = [hex >> 16, (hex >> 8) & 255, hex & 255]
    const primitives = model.meshes[model.nodes[node].mesh].primitives
    matrix.multiplyMatrices(view, model.world[node])
    let size = 0
    for (const p of primitives) {
      const indices = model.data(p.indices)
      raw.draw(model.data(p.attributes.POSITION), indices, matrix, color)
      const corrected =
        model.lineage(node)[0] === 2039
          ? view
              .clone()
              .multiply(new Matrix4().makeTranslation(0, -0.1, 0))
              .multiply(model.world[node])
          : matrix
      before.draw(model.data(p.attributes.POSITION), indices, corrected, color)
      size += indices.length
    }
    assert.equal(size, count)
    triangles += count / 3
    drawPiece(after, view, mesh, start, count, color)
  }
  let overlap = 0,
    union = 0,
    error = 0
  for (let i = 0; i < W * H; i++) {
    const a = before.depth[i],
      b = after.depth[i]
    if (!isFinite(a) && !isFinite(b)) continue
    union++
    if (isFinite(a) && isFinite(b)) overlap++
    for (let ch = i * 3; ch < i * 3 + 3; ch++) error += Math.abs(before.rgb[ch] - after.rgb[ch])
  }
  const iou = overlap / union,
    mae = error / (union * 3)
  assert.ok(iou > 0.995 && mae < 2, key + ' projected geometry differs')
  png(key + '-raw', raw.rgb)
  png(key + '-source', before.rgb)
  png(key + '-runtime', after.rgb)
  rows.push(
    '| ' + title + ' | ' + triangles + ' | ' + (iou * 100).toFixed(4) + '% | ' + mae.toFixed(3) + ' |',
  )
}
writeFileSync(
  out + '/README.md',
  [
    '# V2 同镜头几何对照',
    '',
    '在 second/ 下运行 `npm run assets && node tools/compare.mjs`。左列取 model_v2.glb 原始顶点和世界变换，仅对 2039 组应用世界 Y −100 mm。另存 [未校正整机](outside-raw.png) 和 [未校正去壳](inside-raw.png)，右列取 assembly.bin 经运行时解码后的全精度网格。两边使用相同的部件显隐、材质分色、初始姿态、正交相机和软件光栅化。',
    '',
    '| 原始几何 | 运行版几何 |',
    '|---|---|',
    '| ![整机原件](outside-source.png) | ![整机运行版](outside-runtime.png) |',
    '| ![去壳原件](inside-source.png) | ![去壳运行版](inside-runtime.png) |',
    '',
    '| 视图 | 各自三角面数 | 轮廓交并比 | RGB 平均绝对偏差 |',
    '|---|---:|---:|---:|',
    ...rows,
    '',
    '使用 1920×1536 深度缓冲，在两侧可见像素的并集内计算 RGB 通道偏差（0–255），再缩至 960×768 输出。不计独立教学补件及实拍盖。比较覆盖这两个视角下的可见几何，不验证浏览器材质光照、被遮挡的零件或实机还原度。',
    '',
  ].join('\n'),
)
console.log(rows.join('\n'))

function drawPiece(after, view, mesh, start, count, color) {
  const geometry = mesh.geometry
  // Batch indices are absolute in the combined geometry.
  const indices = geometry.index.array.subarray(start, start + count)
  let first = Infinity,
    last = -1
  for (const i of indices) {
    first = Math.min(first, i)
    last = Math.max(last, i)
  }
  const coords = geometry.attributes.position.array.subarray(3 * first, 3 * (last + 1))
  after.draw(
    coords,
    indices.map((i) => i - first),
    new Matrix4().multiplyMatrices(view, mesh.matrixWorld),
    color,
  )
}
const byMesh = new Map()
for (const p of app.pieces) {
  if (!byMesh.has(p.mesh)) byMesh.set(p.mesh, [])
  byMesh.get(p.mesh).push(p)
}
const raised = { latchLeft: 1, latchRight: 1 }
const open = { ...raised, door: 1 }
const placed = { rack: 1, screw: 1, legs: 1 }
const released = { ...placed, boltL: 1, boltR: 1, earthBolt: 1, strap: 1, plugA: 1, plugB: 1, cables: 1 }
const front = [0.25, -0.46, 838, [-0.07, 0.64, 0.32]]
const hinge = [0.32, 0.75, 876, [-0.1, 0.66, 0.52]]
const rail = [0.28, -0.87, 820, [-0.12, 0.6, 0.55]]
const bottom = [0.85, -0.86, 2410, [0, 0.42, 0.3]]
const shutter = [0.1, -1.06, 1560, [0, 0.73, 0]]
for (const [name, pose, [tilt, yaw, scale, target], filter] of [
  ['closed', {}, front],
  ['half', { ...raised, door: 0.5 }, front],
  ['open', open, front],
  ['hinge-half', { ...raised, door: 0.5 }, hinge],
  ['hinge-open', open, hinge],
  ['deploy', { ...open, service: { rack: 0.5 } }, rail],
  ['legs', { ...open, service: placed }, rail],
  ['pull', { ...open, service: { ...released, outside: 1 } }, rail],
  ...[0, 0.5, 1].flatMap((core) => [
    [
      'drive-' + core,
      { ground: 1, core },
      bottom,
      (p) =>
        p.item.tag === 'drive' ||
        ['slide', 'input', 'spindle', 'strap', 'boltL', 'boltR', 'earthBolt'].includes(p.item.joint) ||
        ['carrierPlate', 'wheels'].includes(p.item.tag) ||
        [1629, 1630, 1499, 1500, 1501, 1511, 2291, 2292].includes(nodes[p.item.key]),
    ],
    [
      'shutter-' + core,
      { ground: 1, core },
      shutter,
      (p) =>
        ['core.shutter', 'rail.right'].includes(p.item.part) ||
        ['upperContacts', 'conductors', 'wheels'].includes(p.item.tag) ||
        [2432, 2434].includes(nodes[p.item.key]),
    ],
  ]),
]) {
  app.display(filter ? 'hidden' : 'solid')
  app.pose(pose)
  const view = new Matrix4()
    .makeTranslation(W / 2, H / 2, 0)
    .multiply(new Matrix4().makeScale(scale, -scale, scale))
    .multiply(new Matrix4().makeRotationFromEuler(new Euler(tilt, yaw, 0)))
    .multiply(new Matrix4().makeTranslation(...target.map((n) => -n)))
  const frame = raster()
  app.group.traverseVisible((mesh) => {
    if (!mesh.isMesh) return
    if (!filter && app.bridges.includes(mesh))
      drawPiece(frame, view, mesh, 0, mesh.geometry.index.count, [116, 138, 152])
    for (const p of byMesh.get(mesh) ?? []) {
      if (filter && !filter(p)) continue
      const hex = mesh.material.color.getHex()
      drawPiece(frame, view, mesh, p.start, p.count, [hex >> 16, (hex >> 8) & 255, hex & 255])
    }
  })
  png(name, frame.rgb)
}

// Actual triangle-plane intersections at the crank centreline.
const cut = []
for (const node of [2342, 2269, 2296, 2914, 3305, 3310, 3308, 2062]) {
  let path = ''
  for (const primitive of model.meshes[model.nodes[node].mesh].primitives) {
    const ix = model.data(primitive.indices),
      v = model.data(primitive.attributes.POSITION)
    for (let t = 0; t < ix.length; t += 3) {
      const triangle = [0, 1, 2].map((j) =>
        new Vector3()
          .fromArray(v, 3 * ix[t + j])
          .applyMatrix4(model.world[node])
          .multiplyScalar(1000),
      )
      const line = []
      triangle.forEach((a, j) => {
        const b = triangle[(j + 1) % 3]
        if (a.x < -1.1 === b.x < -1.1) return
        const p = a.clone().lerp(b, (-1.1 - a.x) / (b.x - a.x))
        line.push([(p.z - 370).toFixed(3), (400 - p.y).toFixed(3)].join(','))
      })
      if (line.length === 2) path += 'M' + line.join('L')
    }
  }
  cut.push(
    `<path d="${path}" stroke="${node === 2062 ? '#dc3136' : '#27566d'}" transform="translate(0 OFFSET)"><title>${node}</title></path>`,
  )
}
writeFileSync(
  out + '/base.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 550 310" width="1100" height="620"><rect width="100%" height="100%" fill="#f8fafc"/>
${[0, 100].map((dy, i) => `<g transform="translate(${15 + 270 * i},62)"><text font-size="12" fill="#194056" y="-34">X = −1.1 mm　·　2062 ΔY = −${dy} mm</text><g fill="none" stroke-width="1.1">${cut.map((p, k) => p.replace('OFFSET', k === cut.length - 1 ? dy : 0)).join('')}</g></g>`).join('')}</svg>`,
)
