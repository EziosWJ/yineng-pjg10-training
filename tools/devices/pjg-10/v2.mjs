import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Box3, Vector3 } from 'three'

const digest = (data) => createHash('sha256').update(data).digest('hex')
const pinned = {
  'reports/model-v2-baseline.csv': 'f325d5e14f90f75740d5721b00f96e3db2cbeec60749226c0e7a0563765d9322',
  'assets/materials.json': 'fc2c45baa876214c87ca2364a8d94bd7dbec821ba3d3cb053c073b0cb8a9c189',
  'assets/motion.json': '0fb4b44494ed153e52cc93d214c85c7c0876b5bbf25f60a1f4fa3bbee81659ee',
  'assets/plates.json': '458232b1270c1940eb85440e26e5a8be2a4363570200e3f453690d7cf51f3921',
  'assets/plates.webp': 'f6ece6212f3a91c1119f11d3307769f6b12dac7edd33f90628ac31eb0f4408da', // atlas
}
export function checkInputs() {
  for (const [file, hash] of Object.entries(pinned))
    if (digest(readFileSync(file)) !== hash) throw Error('标定或迁移表版本变化，请重新核对 ' + file)
  return pinned
}

const review = new Map([
  [714, 308],
  [1618, 4189],
  [1619, 4190],
  [1620, 4191],
  [1621, 4192],
])
const mirrors = [2448, 2450, 2452, 2454, 2457, 2459, 2449, 2451, 2453, 2455, 2458, 2456]
function bounds(m, i) {
  const box = new Box3(),
    v = new Vector3()
  for (const p of m.meshes[m.nodes[i].mesh].primitives) {
    const a = m.data(p.attributes.POSITION)
    for (let k = 0; k < a.length; k += 3) box.expandByPoint(v.fromArray(a, k).applyMatrix4(m.world[i]))
  }
  return box
}
export function matchSources(model, old, table = readFileSync('reports/model-v2-baseline.csv', 'utf8')) {
  const refs = new Map(),
    used = new Set()
  // The digest-pinned table contains no quoted fields.
  for (const line of table.trim().split('\n').slice(1)) {
    const fields = line.split(',')
    const [path, , , prior, , , , , match] = fields
    const i = Number(path.split('/').at(-1)),
      j = Number(prior.split('/').at(-1))
    if (
      fields.length !== 14 ||
      model.nodes[i]?.mesh == null ||
      model.lineage(i).join('/') !== path ||
      refs.has(i)
    )
      throw Error('缺失或重复 V2 路径 ' + path)
    const added = i >= 2436 && i <= 2447
    if (added) {
      if (prior || match !== 'new') throw Error('新增件冲突 ' + i)
      refs.set(i, { path, match, mirror: mirrors[i - 2436] })
      continue
    }
    if (old.nodes[j]?.mesh == null || old.lineage(j).join('/') !== prior || used.has(j))
      throw Error('旧版对应冲突 ' + path + ' / ' + prior)
    used.add(j)
    const base = path.startsWith('2039/')
    const expected = base ? 'base_y+100' : review.has(i) ? 'review' : null
    if (
      (expected ? match !== expected : !['bounds', 'bounds+tri'].includes(match)) ||
      (review.has(i) && review.get(i) !== j)
    )
      throw Error('待复核 ' + path)
    const a = bounds(model, i),
      b = bounds(old, j)
    if (base) a.translate(new Vector3(0, -0.1, 0))
    const error =
      1000 *
      (a.getCenter(new Vector3()).distanceTo(b.getCenter(new Vector3())) +
        a.getSize(new Vector3()).distanceTo(b.getSize(new Vector3())))
    if (!(error < (review.has(i) ? 1.5 : 0.1))) throw Error('配对误差 ' + path + ' / ' + error)
    refs.set(i, { path, prior, j, match, errorMM: +error.toFixed(5) })
  }
  for (const [i, n] of model.nodes.entries())
    if (n.mesh != null && !/^Sphere\d+$/.test(model.names[i]) && !refs.has(i))
      throw Error('缺失 V2 绑定 ' + i)
  if (refs.size !== 3013 || used.size !== 3001) throw Error('迁移数量异常')
  return refs
}

// A single motion parent per instance. Tags only select teaching highlights.
const rules = new Map()
function assign(indices, joint, reason, part, tag) {
  for (const i of indices) {
    if (rules.has(i)) throw Error('重复机构归属 ' + i)
    rules.set(i, { joint, reason, part, tag })
  }
}
assign([3354, 3355, 2976, 2984, 2985], 'topKnob', '拨片、缺口套、方轴及紧固件绕机盖横轴一同转动', 'topKnob')
assign([2037], 'lock', '旋钮缺口对准后转杆入槽，杆端与门缝齐平')
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k)
assign([90, 209, 125, 127, 129, 131, 211, 213, 215, 217], 'fixed', '下抓钩从背面栓接柜下法兰，门下缘向上脱钩')
assign(
  [92, 135, 137, 139, 141, 143, 145, 147, 149, 151, 153, 2965, 3263, 3162, 3163],
  'fixed',
  '座板及背栓固定在柜侧',
)
assign([218, 234, 235], 'fixed', '左法兰内侧配对件，两个横向螺钉进入柜侧法兰')
assign([231, 233, 236], 'fixed', '操作轴套及止挡在柜侧，摇把保持插入')
assign([631, 649, 663, 693, 695, 201], 'door', '门侧铰链与法兰螺接，销与顶丝同轴随升降')
assign([697, 708, 706, 707], 'track', '梁端与托架接合，侧支架孔绕柜侧轴颈', 'core.rack', 'frame')
assign([698, 703, 704, 705], 'track', '外轨及端部铰接螺钉', 'core.rack')
assign([699, 700, 701, 702], 'legs', '支腿组焊件绕端部螺钉', 'core.rack')
assign([710, 717, 718], 'earthBolt', '铜带上端连接随车，检修拆下')
assign([711, 715, 716], 'boltL', '左拉杆端固定与垫片，检修拆下')
assign([712, 713, 714], 'boltR', '右拉杆端固定与垫片，714 与 712 同心')
assign(
  [746, 753, 1489, 1490, 1491, 1492, ...range(1563, 1580), 1585, 1586, ...range(1593, 1611), 1616, 1617],
  'core',
  '本体压敏电阻、面板支柱或车轮支架紧固，与车架同移',
  'core',
)
assign(range(1618, 1621), 'core', '四个薄标记位于本体内同一斜列，沿用 V2 实位，标识用途待核', 'core')
assign([756], 'strap', '接地块至右连接螺钉，柜端保留，挠曲及翻离示意', 'fixed', 'strap')
assign(
  [933, 934, 1406, 1407, 1498, ...range(1502, 1507), 1538, 1544, 1545, 1558, 1559, 1560, 1641, 1642],
  'slide',
  '丝母滑块、夹板与双拉杆只作柜内推进，拆栓后留柜',
  'fixed',
  'drive',
)
assign([1497, 1508, 3314, 3315], 'spindle', '丝杆与联轴器轴向固定，转数示意', 'fixed', 'drive')
assign([3309, 3311], 'fixed', '轴承座夹持于柜侧链轮组', 'fixed', 'drive')
assign([3310, 3312, 3313, 3299], 'spindle', '上链轮、键、圈与传动轴同轴，仅转动', 'fixed', 'drive')
assign([2914, 3305, 3304, 3307], 'input', '下链轮及操作轴，轴向留柜', 'fixed', 'drive')
// Chain centres in pitch order, starting at the centre of the upper wrap.
export const chain = [
  3280, 3273, 3281, 3274, 3282, 3275, 3283, 3276, 3284, 3288, 3294, 3289, 3295, 3290, 3296, 3291, 3297, 3292,
  3298, 3293, 3285, 3277, 3286, 3278, 3287, 3271, 3279, 3272,
]
chain.forEach((i, k) => assign([i], 'chain.' + k, '两只 9 齿链轮之间沿节距循环，示意', 'fixed', 'drive'))
assign([2937, 2938, 2939], 'side.interlock', '连接板下端销及紧固件随闭锁轴转动', 'side.interlock')
assign([3325, 3324], 'lockFork', '前叉与螺母绕连接板下端销摆动', 'side.interlock')
assign([3323], 'lockSleeve', '闭锁拉杆套筒沿两端销心连线滑移示意', 'side.interlock')
assign([720], 'lockRear', '后叉随横向连锁杆移动并绕右端销摆动', 'side.interlock')
assign([721, 722, 741, 742, 1543], 'crossbar', '横向连锁杆与两端销，沿 Z 滑移', 'core.shutter')
assign([1494, 1561], 'lowerLink', '两端孔距与双行程不相容，中段滑移示意', 'core.shutter', 'slidingTie')
assign([1495, 1562, 739, 740, 747, 748], 'lowerLink', '下拉杆、销与止退件，跟随拐臂输入孔', 'core.shutter')
assign([1676, 1678], 'rocker', '绕柜侧转轴 2432/2434', 'core.shutter')
assign(
  [1679, 1680, 1681, 1686, 1687, 2903],
  'upperLink',
  '上拉杆焊接销及弹簧挡片，两端孔约束',
  'core.shutter',
)
assign([1682, 1683, 1684, 1685, 1688], 'core.shutter', '台阶销、左右挡圈与隔板沿导向升降', 'core.shutter')
assign([2946, 3321], 'side.breaker', '合闸拨叉及紧定螺钉随柜侧操作轴转动', 'fixed', 'side.breaker')
assign(
  [1037, 1038, 1040, 1041, 1042, 1445, 1627, 1647],
  'core.closeArm',
  '合闸拉簧、吊杆与支架随合闸拐臂抬升，保持弹簧组件与拨叉同步',
)
assign(
  [811, 812, 813, 1425, 1433, 1434, 1435],
  'core.closeArm',
  '小车合闸拐臂、销轴、滚套及紧固件随车，滚套受拨叉槽约束',
)
export function resolve(i, ref, part, joint, tag) {
  const rule = rules.get(i)
  let reason = '沿用复核后的旧版对应与标定'
  if (rule) {
    part = rule.part ?? part
    joint = rule.joint
    tag = rule.tag ?? tag
    reason = rule.reason
  } else if (ref.mirror) {
    reason = '右后法兰孔，镜像核对 ' + ref.mirror
    part = 'case'
  } else if (ref.path.startsWith('88/')) {
    if (joint === 'fixed') joint = 'door'
    if (part === 'fixed') part = 'door'
    reason = joint === 'door' ? '门侧法兰、上抓钩、弯钩或面板附件刚接' : '门下局部操动'
  } else if (ref.path.startsWith('719/')) {
    reason =
      joint === 'core'
        ? '车体及安装件随车'
        : joint === 'side.handle'
          ? '柜侧停止杆同轴'
          : '柜底滑台、辅助开关或柜侧支件固定'
  } else if (ref.match === 'base_y+100') reason = '柜底安装，世界 Y 下移 100 mm'
  return { part, joint, tag, reason }
}
