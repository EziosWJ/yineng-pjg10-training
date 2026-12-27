import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { checkInputs, matchSources, resolve } from './v2.mjs'
import { legacy, readModel } from './model.mjs'
import { bindParts } from './parts.mjs'
import { createAssemblyPack } from '../../assembly-pack.mjs'
import { calibrate } from './rig.mjs'

const inputs = checkInputs()
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const materials = json('assets/materials.json')
const plates = json('assets/plates.json').nodes
const rig = json('assets/motion.json')
const model = readModel()
const old = readModel('model.glb', legacy)
const refs = matchSources(model, old)
const trace = []
const { nodes, meshes, world, names, lineage, boxes, sha } = model
if (old.sha !== rig.sourceSha256) throw Error('运动清单与原件版本不一致')
const { byId, bound, label } = bindParts(old, rig)
byId.set('topKnob', {
  id: 'topKnob',
  name: '顶部电气锁旋钮',
  note: '原装拨片与缺口套绕 X 轴转动，转角示意',
})
const pack = createAssemblyPack(model)
const items = []
const omitted = []
const extent = new Box3()
let triangles = 0,
  interior = 0
const round = (a) => a.map((v) => +v.toFixed(8))
const toMM = (v) => v.toArray().map((n) => Math.round(n * 1000))

const DOOR_SUBJOINTS = new Set([
  'door.upper',
  'door.spring',
  'door.middle',
  'door.middle.spring',
  'door.lower',
  'door.lower.spring',
])
const DIRECT_JOINTS = new Set([
  'crank',
  'latch.left',
  'latch.right',
  'lock',
  'side.interlock',
  'side.pin',
  'side.rod',
  'side.breaker',
  'side.handle',
  'ground.op',
  'ground.rod',
  'core.shutter',
])

// Source-specific selection stays here, guarded by readModel's SHA check.
const teaching = new Map()
for (const [tag, indices] of Object.entries({
  upperContacts: [1204, 1237, 1261],
  drive: [2597, 2689],
  boltL: [277, 307, 2563],
  boltR: [278, 308, 2564],
  earthBolt: [282, 310, 3142],
  carrierPlate: [
    1190, 1192, 1194, 1196, 1198, 3579, 3581, 3583, 3585, 3591, 3593, 3595, 3597, 3599, 3601, 3641, 3643,
    3645, 3647,
  ],
  rack: [4159, 4173],
  legs: [4161, 4163, 4165, 4171],
  hingeBolt: [4175, 4177],
  wheels: [5493, 5495, 5497, 5499],
  conductors: [5632, 5634, 5654, 5656, 5658, 5664],
  panel: [4167],
  groundPlate: [3665],
  stopPlate: [3675],
}))
  for (const index of indices) {
    if (teaching.has(index)) throw Error('重复教学标签 ' + index)
    teaching.set(index, tag)
  }

const trainingTitles = new Map([
  ['电度表（安德利）', '电度表'],
  ['嵌入式一体化触摸屏（TPC1071Gi）', '一体化触摸屏'],
  ['HDR-15-12开关电源', '开关电源（DC 12 V）'],
  ['HDR-30-24开关电源', '开关电源（DC 24 V）'],
  ['NDR-480-48开关电源', '开关电源（DC 48 V）'],
  ['2DM860H-RS485电机控制器', '电机控制器（RS-485）'],
  ['HX-RTAG01无线采集网关', '无线采集网关（RS-485）'],
  ['BC98-12-22T交流接触器', '交流接触器'],
  ['CJX2交流接触器', '交流接触器'],
  ['C45开关', '开关'],
  ['FK10-Ⅰ-5-0辅助开关', '辅助开关'],
  ['FK10-Ⅱ-62辅助开关', '辅助开关'],
  ['TD-12／630-12.5型真空开关管', '真空开关管'],
  ['保护器6A3', '保护器 6A3'],
  ['保险管M12', '保险管'],
  ['小型继电器(JQX-13F2Z-DC48', '小型继电器（DC 48 V）'],
  ['延时继电器(JSZ3F-DC24V)', '延时继电器（DC 24 V）'],
  ['按钮SLA7', '按钮'],
  ['接线柱M4^5BD.516.044四芯接', '四芯接线柱（M4）'],
  ['链轮（9Z 081 9SC75H12L1', '链轮（9 齿）'],
  ['轴承16004', '轴承'],
  ['轴承61901', '轴承'],
  ['轴承6205', '轴承'],
  ['26芯航空插头-1-solid1', '26芯航空插头'],
  ['26芯航空插座-1-solid1', '26芯航空插座'],
])

for (const [i, n] of nodes.entries()) {
  if (n.mesh == null) continue
  if (/^Sphere\d+$/.test(names[i])) {
    omitted.push(i)
    continue
  }
  const ref = refs.get(i)
  const j = ref.j ?? refs.get(ref.mirror).j
  const { role: originalRole, shell } = materials.nodes[j]
  const role = i === 756 ? 'copper' : originalRole
  if (!materials.roles[role]) throw Error('未绑定材质 ' + i)
  if (ref.match === 'base_y+100') {
    world[i].elements[13] -= 0.1
    boxes[i].translate(new Vector3(0, -0.1, 0))
  }
  const { index: g, triangles: amount } = pack.addMesh(meshes[n.mesh])
  const path = bound(j)
  const previous = path.at(-1) ?? 'fixed'
  let driver = 'fixed'
  if (path.includes('door')) driver = DOOR_SUBJOINTS.has(previous) ? previous : 'door'
  else if (DIRECT_JOINTS.has(previous)) driver = previous
  else if (path.includes('ground')) driver = 'ground'
  else if (path.includes('core') || teaching.get(j) === 'carrierPlate') driver = 'core'
  const { part, joint, tag, reason } = resolve(i, ref, previous, driver, teaching.get(j))
  const door = ref.path.startsWith('88/') && joint !== 'fixed'
  const enclosed =
    boxes[i].min.x > -0.3 &&
    boxes[i].max.x < 0.3 &&
    boxes[i].min.y > 0.39 &&
    boxes[i].max.y < 1.12 &&
    boxes[i].max.z < 0.58 &&
    boxes[i].min.z > -0.22
  // V2 door interior: mounting plate, controls, terminals, supports and power supplies.
  // Exclude the adjacent nameplates, window bezel, keypad face and door casting.
  const doorInterior =
    door &&
    (i === 321 ||
      (i >= 325 && i <= 432) ||
      (i >= 435 && i <= 443) ||
      (i >= 446 && i <= 456) ||
      (i >= 488 && i <= 549) ||
      (i >= 556 && i <= 587) ||
      (i >= 603 && i <= 621))
  const layer =
    !doorInterior && (door || shell)
      ? 'shell'
      : doorInterior ||
          enclosed ||
          path.includes('core') ||
          path.includes('ground') ||
          part === 'core.shutter'
        ? 'inside'
        : 'frame'
  const semantic = byId.get(part)
  const rawLabel = ref.mirror ? (i >= 2441 && i <= 2446 ? '法兰螺栓' : '法兰弹垫') : label(j)
  const title =
    semantic && !['door', 'case', 'core'].includes(part)
      ? semantic.name
      : rawLabel || semantic?.name || '结构件'
  const plate = plates[j]
  if (Boolean(plate && !plate.cover) !== (role === 'platePrint')) throw Error('标牌材质不匹配 ' + i)
  triangles += amount
  if (layer === 'inside') interior += amount
  extent.union(boxes[i])
  items.push({
    key: items.length,
    tag,
    g,
    mat: role,
    joint,
    layer,
    part,
    title:
      i >= 482 && i <= 485
        ? '面板键盘'
        : (plate?.title ?? trainingTitles.get(title) ?? title.replace('凤凰端子', '接线端子')),
    ...(i === 483 && { keypad: true }),
    ...(plate && !plate.cover && { plate: { face: plate.face, uv: plate.uv } }),
    m: round(
      world[i]
        .toArray()
        .slice(0, 12)
        .filter((_, idx) => idx % 4 !== 3)
        .concat(world[i].elements.slice(12, 15)),
    ),
  })
  trace.push({
    ...ref,
    source: i,
    rawName: n.name,
    legacyLabel: ref.mirror ? undefined : old.names[old.parents.get(j)],
    decoded: lineage(i).map((k) => names[k]),
    instance: items.length - 1,
    part,
    pick: part,
    joint,
    tag,
    layer,
    material: items.at(-1).mat,
    plate,
    reason,
    rest: items.at(-1).m,
  })
}
if (omitted.length !== 69 || trace.length !== 3013 || triangles !== 2365732)
  throw Error('V2 实例或三角面数不符')
if (
  trace.filter((row) => row.plate && !row.plate.cover).length !== 16 ||
  trace.filter((row) => row.plate?.cover).length !== 1
)
  throw Error('标牌或盖板缺失')
for (const [j, tag] of teaching)
  if (!trace.some((p) => p.j === j && p.tag === tag)) throw Error('教学绑定缺失 ' + tag + ' / ' + j)
const calibrated = calibrate(rig, boxes)
const MODE_LABELS = {
  crank: '旋转操动',
  door: '开合（受闭锁约束）',
  'door.upper': '按压回弹',
  'door.spring': '随动',
  'door.middle': '按压回弹',
  'door.middle.spring': '随动',
  'door.lower': '按压回弹',
  'door.lower.spring': '随动',
  'latch.left': '抬起解锁',
  'latch.right': '抬起解锁',
  topKnob: '旋转对准缺口',
  lock: '旋转入槽',
  'side.interlock': '旋转联锁',
  'side.pin': '随动落销',
  'side.rod': '随动锁门',
  'side.breaker': '旋转分合（受闭锁）',
  'side.handle': '摆动分闸',
  'ground.op': '旋转操动',
  'ground.rod': '四连杆平动',
  ground: '同步旋转（受闭锁）',
  'ground.blades': '随接地刀轴',
  core: '沿固定导轨移动',
  'core.shutter': '随本体抬升',
}

const rows = [],
  registry = []
for (const part of byId.values()) {
  const { id, name, note } = part
  const instances = items.flatMap((x, index) => (x.part === id ? [index] : []))
  if (!instances.length) throw Error('缺少可拾取实例 ' + id)
  const indices = instances.map((k) => trace[k].source)
  const roots = instances.map((k) => ({ node: trace[k].source, joint: trace[k].joint }))
  const box = new Box3()
  for (const i of indices) box.union(boxes[i])
  if (box.isEmpty()) throw Error('未找到部件几何 ' + id)
  const mode =
    (id === 'hinge' || id === 'pin' ? '随门' : id === 'core.rack' ? '检修翻放' : MODE_LABELS[id]) ??
    (id.startsWith('door.') ? '随门' : id.startsWith('core.') && id !== 'core.rack' ? '随本体' : '观察')
  const record = {
    id,
    name,
    roots,
    instances,
    mode,
    note,
    geometry: 'V2 逐件几何，详见 instances',
    motion: mode === '观察' ? '未启用' : '见 V2 验收报告与 rig',
    layers: [...new Set(instances.map((i) => items[i].layer))],
  }
  registry.push(record)
  rows.push(
    '| ' +
      [
        id,
        name,
        indices.length > 20 ? indices.length + ' 件，见清单' : indices.join('、'),
        toMM(box.getCenter(new Vector3())).join(', '),
        mode,
        note,
      ].join(' | ') +
      ' |',
  )
}
const originalNodes = nodes.flatMap((n, i) => (n.mesh != null && !omitted.includes(i) ? [i] : []))
const log = {
  instanceSourceNodes: originalNodes,
  sha256: sha,
  calibrationSha256: old.sha,
  inputs,
  corrections: [{ path: '2039', worldDeltaMM: [0, -100, 0] }],
  cameras: nodes.flatMap((n, i) => (n.camera == null ? [] : [i])),
  supplements: ['实拍螺钉盖', '支腿固定螺丝与座', '插头、插座、线束', '地刀与断路器工具', '轨缝承托片'],
  rig: calibrated,
  instances: trace,
  units: 'm',
  instanceIndex: 'assembly.bin / items，按最内层部件归属',
  omittedAnimationMarkers: omitted,
  parts: registry,
}
const file = pack.encode({ items, materials: materials.roles, rig: calibrated })
mkdirSync('public/generated', { recursive: true })
writeFileSync('public/generated/assembly.bin', file)

const { instances, ...summary } = log
const lines = instances.map((row) => '    ' + JSON.stringify(row))
writeFileSync(
  'reports/bindings.json',
  JSON.stringify(summary, null, 2).slice(0, -2) + ',\n  "instances": [\n' + lines.join(',\n') + '\n  ]\n}\n',
)
const md = [
  '# 装配核对与交接（V2）',
  '',
  '源 GLB 的 SHA-256 为 ' +
    sha +
    '。V2 派生坐标（组059 下移 100 mm），+Y 向上，正面朝 +Z。中心为包围盒中心，单位毫米，不能用作轴心。',
  '',
  '运行包保留 ' +
    items.length +
    ' 个几何实例，共 ' +
    triangles.toLocaleString('en-US') +
    ' 个实例三角面。仅略去 ' +
    omitted.length +
    ' 个源动画球形标记和源相机。模型包 ' +
    (file.length / 1e6).toFixed(2) +
    ' MB，未计网页资源。默认闭门且未开启剖切时可跳过本体、地刀及箱内件共 ' +
    interior.toLocaleString('en-US') +
    ' 个三角面。外接包围盒估算尺寸为 ' +
    toMM(extent.getSize(new Vector3())).join(' × ') +
    ' mm，不能替代工程尺寸。',
  '',
  '见 [源节点和运行实例](bindings.json)、[V2 核验](model-v2.md)。旧版依据包括 [STEP 对照](cad.md)、[运动核对](motion.md)、[材质分区](materials.md)。M2/M3 已接入三按钮独立按压、左右门手把解锁与门联锁、右侧下联锁盘/落销/断路器轴/手分操作杆联动、接地刀闸四连杆、真空本体沿固定导轨工作行程及上绝缘隔板同步抬升。',
  '',
  '| 部件 ID | 名称 | 源节点 | 中心 XYZ | 当前用途 | 证据与待核项 |',
  '|---|---|---|---|---|---|',
  ...rows,
  '',
]
writeFileSync('reports/assembly.md', md.join('\n'))
console.log(md[4])
