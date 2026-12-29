import { doorLocks, type Axis, type Command } from './motion.ts'
import type { Mode } from './assembly'
import type { Shot, TeachingCue } from '#engine/platform/teaching/course.ts'
export type { Shot } from '#engine/platform/teaching/course.ts'

export interface Cue extends TeachingCue {
  display: Mode
  action: Command[]
}
export interface Step {
  id: string
  title: string
  caption: string
  cues: Cue[]
  hold: number
  replay?: Axis
}
export interface Chapter {
  effect?: 'primary' | 'secondary' | 'service'
  id: string
  title: string
  initial: Axis[]
  final: Axis[]
  steps: Step[]
  evidence: string
  illustration: string
}
const knob: Shot = [152, 1178, 507, 1, 0.16, 0.12, 0.235]
const topLock: Shot = [152, 1178, 554, 1, 0.35, 0.2, 0.38]
const whole: Shot = [0, 640, 290, 0.48, 0.24, 1, 3.35]
const right: Shot = [220, 650, 260, 1, 0.18, 0.3, 3.1]
const door: Shot = [-120, 710, 795, 0.62, 0.36, 1, 2.85]
const disc: Shot = [360, 588, 368, 1, 0.12, 0.14, 0.82]
const earth: Shot = [350, 456, 502, 1, 0.1, 0.28, 0.63]
const side: Shot = [380, 590, 465, 1, 0.12, 0.28, 1.52]
const upper: Shot = [385, 742, 373, 1, 0.1, 0.22, 0.71]
const carrier: Shot = [0, 721, 600, 0.25, 0.19, 1, 1.72]
const track: Shot = [0, 527, 827, 1, 0.37, 0.74, 2.65]
const foot: Shot = [0, 258, 1100, 0.94, 0.32, 1, 1.56]
const bolts: Shot = [0, 444, 575, 0.18, 0.28, 1, 0.48]
const strap: Shot = [99, 434, 576, 0.38, 0.27, 1, 0.43]
const plugs: Shot = [-121, 961, 566, 0.17, 0.23, 1, 0.68]
const circuit: Shot = [-150, 832, -228, -1, 0.46, 0.62, 1.31]
const haul: Shot = [0, 539, 834, 1, 0.22, 0.5, 2.67]
const cue = (camera: Shot, parts: string, ...action: Command[]): Cue => ({
  camera,
  highlight: parts.split(' '),
  display: 'solid',
  action,
})
const inside = (...args: Parameters<typeof cue>): Cue => ({ ...cue(...args), display: 'hidden' })
const ghost = (...args: Parameters<typeof cue>): Cue => ({ ...cue(...args), display: 'ghost' })
const isolate = (context: string, ...args: Parameters<typeof cue>): Cue => {
  const view = inside(...args)
  view.isolate = [...view.highlight, ...context.split(' ')]
  return view
}
const unlocked: Axis[] = [...doorLocks, 'latchLeft', 'latchRight']
const open: Axis[] = [...unlocked, 'door']
const isolated: Axis[] = ['ground']
const doorOpen: Axis[] = [...isolated, ...open]
const supported: Axis[] = [...open, 'rack', 'screw', 'legs']
const released: Axis[] = [...supported, 'boltL', 'boltR', 'earthBolt', 'strap', 'plugA', 'plugB', 'cables']
export const initialFreeAxes: Axis[] = ['topKnob']
export const freeStages: { group: string; label: string; axes: Axis[]; focus?: 'knob' }[] = [
  { group: '基础', label: '初始状态', axes: initialFreeAxes },
  { group: '基础', label: '前门已解锁', axes: unlocked },
  { group: '基础', label: '前门已打开', axes: doorOpen },
  { group: '检修', label: '检修架已放下', axes: supported },
  { group: '检修', label: '小车可抽出', axes: released },
  { group: '检修', label: '小车已抽出', axes: ['ground', ...released, 'outside'] },
  { group: '运行', label: '工作位待合闸', axes: ['ground', 'core', 'interlock'] },
  { group: '运行', label: '断路器已合闸', axes: ['ground', 'core', 'interlock', 'breaker'] },
  { group: '低压', label: '低压未上电', axes: ['ground', 'core', 'topKnob'], focus: 'knob' },
  { group: '低压', label: '低压已上电', axes: ['ground', 'core'], focus: 'knob' },
]

function chapter(
  id: string,
  title: string,
  initial: Axis[],
  evidence: string,
  illustration: string,
  steps: Step[],
  final: Axis[] = initial,
): Chapter {
  return { id, title, initial, final: [...final], evidence, illustration, steps }
}
function step(id: string, title: string, caption: string, cues: Cue[], replay?: Axis): Step {
  return { id, title, caption, cues, replay, hold: Math.max(2, caption.length * 0.095) }
}
function withEffect(effect: Chapter['effect'], ...args: Parameters<typeof chapter>): Chapter {
  return { ...chapter(...args), effect }
}
export const course: Chapter[] = [
  chapter(
    '01',
    '开门',
    ['ground', 'core', 'interlock'],
    'FB-0003',
    '旋钮转角及闭锁杆行程示意',
    [
      step(
        '01.1',
        '顺时针转动摇杆，退出小车',
        '断路器已分闸。面对柜门，顺时针转动小车摇杆，确认小车退至隔离位、插接触头断开。',
        [
          cue([0, 242, 750, 0.19, 0.25, 1, 0.86], 'crank', ['core', 0]),
          ghost([0, 697, 179, 1, 0.24, 0.46, 1.85], 'wheels core.shutter'),
        ],
      ),
      step('01.2', '将右侧缺口转向上方', '转动机盖右侧下盘，让缺口朝上，对准下部闭锁杆。', [
        cue(disc, 'side.interlock side.pin side.rod', ['interlock', 0]),
      ]),
      step(
        '01.3',
        '机械解锁',
        '转动下部闭锁杆，同时向缺口内推，直至另一端与门缝齐平。此时顶部电气锁仍锁住前门。',
        [ghost([353, 580, 431, 1, 0.25, 0.4, 0.62], 'side.rod side.interlock', ['lowerRod', 1])],
      ),
      step('01.4', '对准顶部旋钮', '正对旋钮，逆时针转动机盖顶部的拨片 30°，让圆套上的缺口对准闭锁杆。', [
        cue(knob, 'topKnob', ['topKnob', 1]),
      ]),
      step('01.5', '电气解锁', '转动顶部闭锁杆进入缺口，确认另一端与门缝齐平。', [
        cue(topLock, 'lock', ['topRod', 1]),
      ]),
      step('01.6', '抬起两侧手把', '机械锁和电气锁均已解开，点击任一侧手把，两侧同时抬起。', [
        cue(whole, 'latch.left latch.right', ['latchLeft', 1], ['latchRight', 1]),
      ]),
      step('01.7', '打开前门', '两侧手把抬到位后，打开前门。', [cue(door, 'door.plate', ['door', 1])]),
    ],
    doorOpen,
  ),
  chapter(
    '02',
    '关门与复位',
    doorOpen,
    'FB-0003',
    '关门复位顺序示意',
    [
      step('02.1', '合上前门', '小车已在柜内，撑杆已收回。保持两侧手把抬起，合上前门。', [
        cue(door, 'door.plate', ['door', 0]),
      ]),
      step('02.2', '压下两侧手把', '确认前门合拢后，点击任一侧手把，两侧同时压下。', [
        cue(whole, 'latch.left latch.right', ['latchLeft', 0], ['latchRight', 0]),
      ]),
      step('02.3', '复位两道锁', '依次复位顶部闭锁杆、顶部旋钮和下部闭锁杆。', [
        cue(topLock, 'lock', ['topRod', 0]),
        cue(knob, 'topKnob', ['topKnob', 0]),
        ghost(disc, 'side.rod', ['lowerRod', 0]),
        cue(whole, 'door.plate'),
      ]),
    ],
    isolated,
  ),
  chapter('03', '接地开关分合闸', [], '0fea17', '手柄示意', [
    step('03.1', '辨认标牌', '接地开关标牌上方为合，下方为分。', [
      cue(right, 'ground.op'),
      cue(earth, 'ground.op groundPlate'),
    ]),
    step('03.2', '装入手柄', '长按接地操作轴，装入手柄。', [
      cue([404, 501, 508, 1, 0.55, 0.65, 0.85], 'groundTool', ['groundTool', 1]),
    ]),
    step('03.3', '接地分闸', '点击手柄。手柄逆时针转至分位，刀片放下。完全分闸后才允许摇入小车。', [
      cue(side, 'ground.op groundTool', ['ground', 1]),
    ]),
    step(
      '03.4',
      '观察传动',
      '拉杆传递运动，三相刀片一起放平。',
      [
        isolate(
          'isolation groundTool',
          [180, 510, 165, 1, 0.38, 0.16, 1.38],
          'ground.rod ground ground.blades ground.op',
          ['ground', 1],
        ),
      ],
      'ground',
    ),
    step('03.5', '接地合闸', '确认小车已退至隔离位，顺时针转动右侧开关，三相接地刀向上转入接口。', [
      isolate(
        'ground ground.rod ground.op groundTool',
        [180, 510, 165, 1, 0.46, 0.48, 1.38],
        'ground.blades isolation',
        ['ground', 0],
      ),
    ]),
    step('03.6', '确认合位', '确认指针回到合位后，长按手柄将其取下。', [
      cue([392, 522, 531, 1, 0.35, 0.62, 1.01], 'groundTool ground.op', ['groundTool', 0]),
      cue(earth, 'ground.op'),
    ]),
  ]),
  chapter('04', '断路器小车摇进摇出', ['ground'], '0fea17 / 1f2477 / 3eaf6a', '传动比例示意', [
    step('04.1', '确认位置', '小车处于柜内隔离位，上排静触头被隔板遮挡。', [
      ghost([0, 697, 179, 1, 0.24, 0.46, 1.85], 'rail.right panel core.shutter'),
    ]),
    step('04.2', '逆时针摇进', '面对柜门，逆时针转动摇把，小车向插口推进。转数与行程比例仅作示意。', [
      cue([0, 242, 750, 0.19, 0.25, 1, 0.86], 'crank', ['core', 0.5]),
    ]),
    step(
      '04.3',
      '看推进',
      '继续逆时针摇进，直到小车插入插口。后挡板升起，底部滑板同步向后移动。拉杆中段滑移为示意。',
      [inside([0, 678, 140, 1, 0.1, -0.23, 1.78], 'rail.right wheels core.shutter drive', ['core', 1])],
    ),
    step('04.4', '工作位近看', '隔板升起，露出上排静触头。', [
      isolate('upperContacts', [0, 939, -127, 0.63, 0.3, 1, 0.98], 'conductors core.shutter'),
    ]),
    step('04.5', '顺时针摇出', '顺时针转动摇把，小车退出插口，退回柜内隔离位，仍停留在固定轨上。', [
      ghost([0, 600, 232, 1, 0.19, 0.31, 2.17], 'crank core.shutter wheels', ['core', 0]),
    ]),
  ]),
  withEffect('primary', '04A', '合闸后的电流方向', ['ground', 'core', 'interlock'], 'FB-0010', '单向流动示意', [
    step('04A.1', '断路器合闸', '接地开关已分闸，小车在工作位。合闸到位后观察三相回路。', [
      inside(circuit, 'upperContacts', ['breakerTool', 1]),
      inside(circuit, 'upperContacts', ['breaker', 1]),
    ]),
    {
      ...step(
        '04A.2',
        '三相电流方向',
        '橙黄箭头示意三相回路路径，不代表交流瞬时方向。从进线端经上排触头进入断路器，再由下排流出。',
        [inside(circuit, 'upperContacts')],
      ),
      hold: 10,
    },
    step('04A.3', '分闸断流', '按下停止杆，断路器分闸，三路箭头同时消失。', [
      inside(circuit, 'upperContacts', ['trip', 1]),
      inside(circuit, 'upperContacts', ['trip', 0]),
      cue(upper, 'side.breaker', ['breakerTool', 0]),
    ]),
  ]),
  withEffect('secondary', '04B', '低压走线与上电', ['ground', 'core', 'topKnob'], 'FB-0025 · 95d18c', '低压状态示意', [
    step('04B.1', '顶板接线', '沿顶板下方查看接线束，左后方还有一段沿壁向下。描亮仅表示走线。', [
      isolate('fixed frontHarness', [-162, 981, 114, -1, -0.66, 0.23, 1.38], 'roofHarness'),
    ]),
    step('04B.2', '柜口分束', '沿左上角看到柜口。多根线在这里捆扎，各芯线的接法需查端子图。', [
      inside([-249, 1060, 450, 0.88, 0.55, 0.54, 0.85], 'frontHarness'),
    ]),
    step('04B.3', '门侧与小车', '红束接门内下方圆接头，蓝束到端子排。再看小车顶的两只插头。', [
      { ...ghost([-232, 842, 604, -1, 0.22, 0.42, 1.23], 'doorHarness'), dwell: 2.1 },
      inside(plugs, 'cables plugA plugB'),
    ]),
    step('04B.4', '对照拨片', '缺口对准闭锁杆，视频中此位置为低压未上电。断路器合闸与低压上电分别判断。', [
      cue(knob, 'topKnob'),
    ]),
    {
      ...step(
        '04B.5',
        '上电与低压电流',
        '小车已在工作位。拨片到位后，观察绿色箭头从顶板向门侧和小车移动。方向为走线示意，未逐芯核实。',
        [
          { ...cue(knob, 'topKnob', ['topKnob', 0]), dwell: 1.2 },
          ghost([-165, 865, 410, -1, 0.58, 0.56, 1.58], 'frontHarness doorHarness cables'),
        ],
      ),
      hold: 9,
    },
    step('04B.6', '返回未上电位', '拨片转回，缺口重新对准闭锁杆。观察低压状态变化。', [
      cue(knob, 'topKnob', ['topKnob', 1]),
    ]),
  ]),
  chapter(
    '05',
    '断路器手动分合闸',
    ['ground', 'lowerRod'],
    '1f2477 / 3e28dd',
    '长柄示意',
    [
      step(
        '05.1',
        '插入并解锁',
        '将右侧闭锁杆转出缺口，逆时针摇入小车。下盘缺口转向下方，观察上方球头与缺口的配合。',
        [
          ghost(disc, 'side.rod side.interlock', ['lowerRod', 0]),
          inside([0, 678, 140, 1, 0.1, -0.23, 1.78], 'crank core.shutter drive', ['core', 1]),
          ghost(side, 'side.interlock side.pin side.breaker', ['interlock', 1]),
          cue(upper, 'side.breaker side.handle'),
        ],
      ),
      step('05.2', '安装长柄', '长按断路器合闸轴，装入长柄。', [
        cue([450, 860, 331, 1, 0.39, 0.61, 1.28], 'breakerTool', ['breakerTool', 1]),
      ]),
      step('05.3', '手动合闸', '确认小车插入到位后，点击长柄合闸。长柄自动回弹，断路器保持合闸。', [
        cue([415, 833, 260, 1, 0.14, 0.18, 1.04], 'side.breaker breakerTool', ['breaker', 1]),
      ]),
      step('05.4', '手动分闸', '点击停止拨杆分闸。拨杆自动回弹，断路器保持分闸。', [
        cue([390, 718, 389, 1, 0.19, 0.27, 0.71], 'side.handle stopPlate side.breaker', ['trip', 1]),
        cue(upper, 'side.handle', ['trip', 0]),
      ]),
      step('05.5', '取下长柄', '长按长柄将其取下。', [
        cue([450, 854, 352, 1, 0.22, 0.55, 1.28], 'breakerTool', ['breakerTool', 0]),
        cue(right, 'side.handle side.breaker'),
      ]),
    ],
    ['ground', 'core', 'interlock'],
  ),
  withEffect('service', '06', '检修导轨展开与收回', open, '824732 / edb8d5', '固定与收纳示意', [
    step('06.1', '找到托架', '蓝色面板前的框架可向外翻放。', [
      cue(whole, 'rack'),
      cue(carrier, 'rack frame legs'),
    ]),
    step('06.2', '向外放下撑杆', '将撑杆向外旋转放平，展开检修外轨。', [
      cue(track, 'rack frame', ['rack', 1]),
    ]),
    step('06.3', '拧下支架螺丝', '撑杆放平后，拧下撑杆支架内侧的固定螺丝。', [
      cue([-145, 397, 957, 1, 0.52, 0.4, 0.32], 'screw screwSeat', ['screw', 1]),
    ]),
    step('06.4', '放下撑杆支架', '支架落地支稳外轨后，才能推出小车。', [cue(foot, 'legs', ['legs', 1])]),
    step('06.5', '观察支撑', '导轨放平和支腿落地是两个不同状态。', [
      cue([0, 302, 799, 1, 0.12, 0.35, 1.96], 'rack frame legs rail.right'),
    ]),
    step('06.6', '收回示意', '这里展示机构如何收拢，收纳顺序为示意。', [
      cue(foot, 'legs', ['legs', 0]),
      cue([-145, 397, 957, 1, 0.52, 0.4, 0.32], 'screw screwSeat', ['screw', 0]),
      cue(track, 'rack frame', ['rack', 0]),
    ]),
  ]),
  withEffect('service', '07', '断路器小车连接拆装', supported, '824732 / 0c2418 / 0fea17', '连接位置及复装顺序示意', [
    step('07.1', '识别连接', '观察下部固定点、接地铜带和两只圆形插头。', [
      cue(bolts, 'boltL boltR strap'),
      cue(plugs, 'plugA plugB'),
    ]),
    step('07.2', '拆下底部螺栓', '逐一拧下左右两颗底部固定螺栓，任一未拆都不能推出小车。', [
      cue(bolts, 'boltL', ['boltL', 1]),
      cue(bolts, 'boltR', ['boltR', 1]),
    ]),
    step('07.3', '铜带连接', '铜带的连接点与柜后的接地刀闸位置不同。', [
      cue(strap, 'earthBolt', ['earthBolt', 1]),
      cue(strap, 'strap', ['strap', 1]),
    ]),
    step('07.4', '第一只插头', '插头旋松后离开插座。', [
      cue([-175, 954, 579, 0.39, 0.28, 1, 0.49], 'plugA', ['plugA', 1]),
    ]),
    step('07.5', '第二只插头', '两只圆形插座都已露出。', [
      cue(plugs, 'plugB', ['plugB', 1]),
      cue(plugs, 'cables socket', ['cables', 1]),
    ]),
    step('07.6', '复装示意', '对照各连接点的安装位置，复装顺序为示意。', [
      cue(plugs, 'cables', ['cables', 0]),
      cue(plugs, 'plugB', ['plugB', 0]),
      cue(plugs, 'plugA', ['plugA', 0]),
      cue(strap, 'strap', ['strap', 0]),
      cue(strap, 'earthBolt', ['earthBolt', 0]),
      cue(bolts, 'boltL', ['boltL', 0]),
      cue(bolts, 'boltR', ['boltR', 0]),
    ]),
  ]),
  withEffect('service', '08', '断路器小车抽出与复装', released, '0fea17 / 3eaf6a / 3e28dd', '外抽行程与推回示意', [
    step('08.1', '看交接处', '小车从柜内隔离位开始沿检修外轨移动。', [
      ghost([182, 421, 591, 0.83, 0.25, 1, 0.96], 'wheels rail.right rack frame'),
    ]),
    step('08.2', '沿轨抽出', '蓝色面板随本体一起移出，支架留在原位。', [
      cue(haul, 'wheels rack frame', ['outside', 1]),
    ]),
    step('08.3', '看柜内', '小车移出后，可以看到柜底机构和柜后刀片。', [
      isolate(
        'ground ground.op isolation rail.left rail.right rack frame legs',
        [0, 490, 154, 0.82, 0.79, 0.24, 1.77],
        'ground.blades ground.rod drive',
      ),
    ]),
    step('08.4', '看小车', '对照随小车移动的部件与留在柜内的部件。', [
      cue([0, 466, 1064, 1, 0.16, 0.31, 1.23], 'wheels'),
      isolate('panel wheels core.ct conductors', [0, 681, 966, 1, 0.37, -0.55, 1.65], 'core.insulator'),
      isolate('panel core.insulator core.ct', [0, 795, 808, 0.87, 0.34, -0.66, 1.25], 'conductors'),
    ]),
    step('08.5', '推回复位', '推回到柜口内的隔离位，后续连接复装见第 07 章。', [
      cue(haul, 'wheels', ['outside', 0]),
    ]),
  ]),
]
