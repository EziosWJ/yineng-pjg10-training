// Node numbers are scoped to the input digest in model.mjs. The viewer only uses part IDs.
// Display names for individual legacy meshes within larger assemblies (FB-0016–0021).
const displayNames = new Map([
  [3332, '5G模块'],
  [3336, '交换机'],
  [5652, '保护器6A3'],
  [3366, '隔离板'],
  [3295, '本安继电器'],
])

const parts = [
  ['door', '前门总成', [3159], '门盖与面板随动，座板留柜，门侧铰链随门'],
  ['door.plate', '前门盖', [3514], '门板点击区（需左右门手把解锁且门联锁释放）'],
  ['door.window', '显示窗', [3226, 3534], '不加载原动画中的屏幕画面'],
  ['door.seat', '按钮座', [3502], '三个按钮共用安装位'],
  ['door.upper', '电合（上按钮）', [3538], '源轨道驱动 6.87 mm，释放回弹'],
  ['door.spring', '上按钮弹簧', [3536], '随上按钮杆同步平移 3.87 mm'],
  ['door.middle', '电分（中按钮）', [3214], '同型号杆件，按 SLA7 终点标定 3.87 mm，释放回弹'],
  ['door.middle.spring', '中按钮弹簧', [3212], '随中按钮杆同步压缩平移'],
  ['door.lower', '复位（下按钮）', [3272], '同型号杆件，按 SLA7 终点标定 3.87 mm，释放回弹'],
  ['door.lower.spring', '下按钮弹簧', [3274], '随下按钮杆同步压缩平移'],
  ['latch.left', '左门手把', [32], '绕偏心轮轴抬起 68° 解锁前门，压下锁紧'],
  ['latch.right', '右门手把', [25], '绕偏心轮轴抬起 68° 解锁前门，压下锁紧'],
  ['hinge', '门侧铰链', [8, 10, 12], '法兰连接，左侧绕销'],
  ['pin', '门轴销组件', [20], '固定于上铰链，穿过柜侧座板'],
  ['lock', '顶部闭锁杆', [963], '顶部旋钮对准后转杆入槽，轴向行程 18 mm 示意'],
  ['side.handle', '手分操作杆', [3671, 3673, 1449, 1451, 2569, 1429], '绕 X 轴前摆 28° 手动分闸，松手回弹'],
  ['side.breaker', '断路器操作轴', [3666, 3676], '受垂直联锁销闭锁，解锁后带动拨叉转动 120° 合闸，松手回弹'],
  [
    'side.interlock',
    '下联锁盘及传动轴',
    [3678, 3669, 1861, 1863],
    '源轨道转 +55.58°，联动落销解锁断路器并闭锁前门',
  ],
  ['side.pin', '垂直联锁销', [3677, 3679], '源轨道随下联锁盘下落 -7.26 mm 释放断路器轴'],
  ['side.rod', '门联锁杆', [4132, 4133, 4135], '随下联锁盘前伸 +14 mm 闭锁前门法兰'],
  ['side.link', '侧面联锁支件', [4130, 4131, 4134], '右侧联锁固定支承与挡板'],
  ['crank', '下部摇把', [3652], '接合后双向联动小车，开门后局部空转；3 圈为传动比例示意'],
  [
    'ground.op',
    '接地开关操作轴',
    [3661, 3663, 3664, 2575],
    '绕 X 轴转 +89°（合→分），经四连杆驱动柜内接地刀闸',
  ],
  ['ground.rod', '接地开关拉杆', [2577, 3146, 3147], 'R=55 mm 平行四边形四连杆拉杆，随操作轴圆弧平动'],
  ['ground', '接地刀轴装配', [2841, 3113], '与操作轴同步绕 X 轴转 +89°（0° 合闸接地，89° 分闸断开）'],
  ['ground.blades', '接地刀片', [2847, 2854, 2861], '三相铜质接地刀片，随接地刀轴同步分/合闸'],
  ['isolation', '隔离刀头', [1283, 2473, 2502], '下静隔离刀头（接地合闸时被接地刀片夹持）'],
  ['rail.left', '左导轨', [3829], '柜侧固定导轨（Z=97..597 mm）'],
  ['rail.right', '右导轨', [3827], '柜侧固定导轨（Z=97..597 mm）'],
  [
    'core',
    '真空本体小车',
    [4194, 4166, 4168, 4178, 4180, 4182],
    '沿固定导轨柜内行程 -160..0 mm（教学检修另行外抽 675 mm）',
  ],
  ['core.shutter', '上绝缘隔板', [1326], '随本体推入工作位沿 +Y 同步抬升 +120 mm 露出上静触头'],
  [
    'core.rack',
    '前部导轨托架',
    [4158, 4160, 4162, 4164, 4170, 4172, 4174, 4176, 4184, 4186],
    '柜内收纳的外接检修导轨框架',
  ],
  ['core.ct', '电流互感器', [5659, 5661], '两相安装，随本体移动'],
  ['core.insulator', '绝缘子', [4706, 4717, 4728], '三处支承，随本体移动'],
  ['core.contact', '触头弹簧', [4755, 4757, 4759], '保留螺旋细节，随本体移动'],
  ['case', '主箱体', [3685], '柜体装配'],
  ['case.panels', '箱壳板', [3687, 3689, 3691, 3693, 3695], '外壳分层'],
]
export function bindParts(model, rig) {
  const { names, nodes, lineage } = model
  const roots = new Map(),
    byId = new Map()
  const coils = names.flatMap((n, i) => (n.includes('合分闸线圈_') ? [i] : []))
  for (const [id, name, indices, note] of [
    ...parts,
    ['core.coil', '合分闸线圈', coils, '保留本体内原位置，随本体移动'],
  ]) {
    if (!indices.length || byId.has(id)) throw Error('缺失或重复部件 ' + id)
    for (const i of indices) {
      if (!nodes[i] || roots.has(i)) throw Error('绑定冲突 ' + id + ' / ' + i)
      roots.set(i, id)
    }
    byId.set(id, { id, name, indices, note })
  }
  const checks = [
    [rig.door.node, 'door'],
    [rig.crank.node, 'crank'],
    [rig.button.node, 'door.upper'],
    [rig.button.springNode, 'door.spring'],
    [rig.button.middleNode, 'door.middle'],
    [rig.button.middleSpringNode, 'door.middle.spring'],
    [rig.button.lowerNode, 'door.lower'],
    [rig.button.lowerSpringNode, 'door.lower.spring'],
    [rig.latches.left.node, 'latch.left'],
    [rig.latches.right.node, 'latch.right'],
    [rig.latches.lock.node, 'lock'],
    ...rig.side.interlock.diskNodes.map((n) => [n, 'side.interlock']),
    ...rig.side.interlock.pinNodes.map((n) => [n, 'side.pin']),
    ...rig.side.interlock.rodNodes.map((n) => [n, 'side.rod']),
    ...rig.side.breaker.nodes.map((n) => [n, 'side.breaker']),
    ...rig.side.trip.nodes.map((n) => [n, 'side.handle']),
    ...rig.ground.opNodes.map((n) => [n, 'ground.op']),
    ...rig.ground.rodNodes.map((n) => [n, 'ground.rod']),
    ...rig.ground.bladeNodes.map((n) => [n, 'ground']),
    [rig.core.node, 'core'],
    ...rig.core.frontCoverNodes.map((n) => [n, 'core']),
    [rig.core.shutterNode, 'core.shutter'],
  ]
  for (const [i, id] of checks) {
    if (roots.get(i) !== id) throw Error('动作绑定不一致 ' + id + ' / ' + i)
  }
  const bound = (i) =>
    lineage(i)
      .map((x) => roots.get(x))
      .filter(Boolean)
  const label = (i) => {
    if (displayNames.has(i)) return displayNames.get(i)
    const path = lineage(i).reverse()
    const found = path
      .map((j) => names[j])
      .find(
        (n) =>
          /[\u4e00-\u9fff]/.test(n) &&
          !/^(组\d|切除|圆角|倒角|拉伸|凸台|扫描|旋转|镜向|直线阵列|曲线阵列|圆周阵列|组合|加厚|抽壳|放样|M\d|\?)/.test(
            n,
          ),
      )
    if (!found) return ''
    if (/螺|垫圈|平垫|弹垫|螺柱|紧固/.test(found)) return '紧固件'
    return found
      .replace(/^\dBD[.\d]+/, '')
      .split('_')[0]
      .replace(/ \(\d+\)$/, '')
      .slice(0, 20)
  }
  return { byId, bound, label }
}
