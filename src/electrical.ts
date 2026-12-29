import { CanvasTexture, Mesh, MeshPhysicalMaterial, PlaneGeometry, SRGBColorSpace, type Texture } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Context = CanvasRenderingContext2D

function texture(w: number, h: number, draw: (ctx: Context) => void) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.textBaseline = 'middle'
  draw(ctx)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

function print(
  c: Context,
  x: number,
  y: number,
  text: string,
  size: number,
  color = '#ebf8ff',
  width?: number,
) {
  c.fillStyle = color
  c.font = 'bold ' + size + 'px sans-serif'
  c.fillText(text, x, y, width)
}

// Display training measurements without reference readings.
function touchPanel(closed: boolean, logo?: Texture) {
  return texture(1024, 576, (c) => {
    const cyan = '#55f5ee',
      lime = '#9cff63',
      state = closed ? '#ff7056' : lime
    const bg = c.createLinearGradient(0, 0, 0, 576)
    bg.addColorStop(0, '#174782')
    bg.addColorStop(0.35, '#081932')
    bg.addColorStop(1, '#0a213d')
    c.fillStyle = bg
    c.fillRect(0, 0, 1024, 576)
    function panel(x: number, y: number, w: number, h: number, bevel = 12) {
      c.strokeStyle = cyan
      c.lineWidth = h > 50 ? 3 : 4
      c.stroke(
        new Path2D(
          `M${x + bevel} ${y} h${w - 2 * bevel} l${bevel} ${bevel} v${h - 2 * bevel}
         l${-bevel} ${bevel} h${2 * bevel - w} l${-bevel} ${-bevel} v${2 * bevel - h} Z`,
        ),
      )
    }
    if (logo?.image) c.drawImage(logo.image, 38, 6, 60, 60)
    c.strokeStyle = '#56bbff'
    c.lineWidth = 3
    c.stroke(new Path2D('M158 2L204 62H810L856 2Z'))
    c.textAlign = 'center'
    print(c, 507, 19, '矿用隔爆兼本质安全型高压永磁机构真空配电装置', 24)
    print(c, 507, 46, 'PJG - 10(6)', 23)
    print(c, 936, 38, '实训示意', 21, lime)
    panel(10, 74, 242, 360)
    c.fillStyle = '#ff564f'
    c.fillRect(74, 87, 114, 4)
    c.strokeStyle = '#378bff'
    c.lineWidth = 4
    c.stroke(
      new Path2D(
        'M131 91V350 M119 118L131 106L143 118 M119 127L131 115L143 127 ' +
          'M119 180L131 192L143 180 M119 189L131 201L143 189 M65 350V250H197V350',
      ),
    )
    c.fillStyle = state
    c.fillRect(122, 136, 18, 34)
    for (const x of [65, 131, 197]) {
      print(c, x, 215, '○', 23, '#56bbff')
      print(c, x, 234, '○', 23, '#56bbff')
      print(c, x, 299, '▼', 26, '#378bff')
      print(c, x, 324, '○', 23, '#56bbff')
    }
    print(c, 96, 379, '开关状态：', 26)
    print(c, 208, 379, closed ? '合闸' : '分闸', 31, state)
    c.fillStyle = lime
    c.fillRect(97, 399, 147, 25)
    print(c, 170, 412, '系统运行中', 20, '#174782')

    function measurements(x: number, w: number, h: number, title: string, rows: string[][]) {
      panel(x, 74, w, h)
      const spacing = (h - 56) / title.length
      Array.from(title).forEach((letter, i) => {
        print(c, x + 26, 102 + spacing * (i + 0.5), letter, 25, lime)
      })
      const step = (h - 64) / (rows.length - 1)
      rows.forEach(([label, unit], i) => {
        if (!label) return
        const y = 109 + step * i
        c.fillStyle = cyan
        c.fillRect(x + 60, y + 13, w - 78, 1.5)
        print(c, x + w / 2 - 24, y, label + ' =', 21, undefined, w - 172)
        print(c, x + w - 63, y, '— ' + unit, 20, undefined, 83)
      })
    }
    measurements(298, 360, 406, '一次测量参数', [
      ['A相电流 Ia', 'A'],
      ['C相电流 Ic', 'A'],
      [],
      ['线电压 Uab', 'kV'],
      ['线电压 Ubc', 'kV'],
      ['线电压 Uca', 'kV'],
      [],
      ['绝缘电阻 R', 'Ω'],
      ['功率因数 PF', '%'],
      ['视在功率 S', 'kVA'],
      [],
      ['零序电压 U₀', 'V'],
      ['零序电流 I₀', 'A'],
    ])
    measurements(694, 312, 248, '二次测量参数', [
      ['A相电流 Ia', 'A'],
      ['C相电流 Ic', 'A'],
      [],
      ['相电压 Ua', 'V'],
      ['相电压 Ub', 'V'],
      ['相电压 Uc', 'V'],
    ])
    panel(694, 362, 312, 118)
    ;['A', 'B', 'C'].forEach((phase, i) => {
      print(c, 802, 388 + 33 * i, phase + '相输出触头温度', 20)
      print(c, 943, 388 + 33 * i, '— °C', 20)
    })
    print(c, 88, 455, '小车位置：—', 22)
    print(c, 78, 512, '控制方式：', 22)
    print(c, 78, 546, '电子挂牌：', 22)
    panel(138, 498, 56, 28, 5)
    panel(138, 532, 56, 28, 5)
    print(c, 166, 512, '就地', 21, '#ffeb45')
    print(c, 166, 546, 'OFF', 21, '#ff7056')
    panel(240, 490, 68, 32, 6)
    panel(240, 532, 68, 32, 6)
    print(c, 274, 506, '复归(7)', 17)
    print(c, 274, 548, '照明(9)', 17)
    c.stroke(new Path2D('M338 566Q354 508 410 508H1006'))
    ;['保护设置', '电机操作', '电表计量', '开关试验', '触头温度', '时间设置'].forEach((t, i) => {
      panel(374 + i * 106, 526, 94, 36, 6)
      print(c, 421 + i * 106, 544, `${t}(${i + 1})`, 17, undefined, 85)
    })
  })
}

const companyName = '霍州煤电集团亿能电气股份有限公司'
const brandRed = '#ac1726'

export function protectorPlate(logo?: Texture) {
  const mark = logo?.image
  return texture(900, 460, (c) => {
    c.fillStyle = '#eef0eb'
    c.fillRect(0, 0, 900, 460)
    c.strokeStyle = '#919c9c'
    c.lineWidth = 4
    c.strokeRect(13, 13, 874, 434)
    if (mark) c.drawImage(mark, 40, 38, 103, 103)
    print(c, 166, 90, companyName, 42, brandRed, 690)
    c.fillStyle = brandRed
    c.fillRect(42, 160, 816, 5)
    print(c, 55, 267, '保护器', 76, '#27363a')
    print(c, 485, 267, '6A3', 124, '#27363a')
  })
}

export function carriageDiagram(logo?: Texture) {
  const mark = logo?.image
  return texture(900, 512, (c) => {
    c.fillStyle = '#e5e7df'
    c.fillRect(0, 0, 900, 512)
    c.strokeStyle = '#35444a'
    c.lineWidth = 4
    c.strokeRect(18, 18, 864, 476)
    if (mark) c.drawImage(mark, 42, 32, 56, 56)
    print(c, 111, 60, companyName, 29, brandRed)
    print(c, 605, 60, '一次回路实训示意', 31, '#26373d')
    c.textAlign = 'center'
    print(c, 190, 137, '进线触头', 29, '#26373d')
    print(c, 450, 137, '真空断路器', 29, '#26373d')
    print(c, 710, 137, '出线触头', 29, '#26373d')
    for (const [i, phase] of ['A', 'B', 'C'].entries()) {
      const y = 206 + i * 84
      print(c, 97, y, phase, 30, '#26373d')
      c.stroke(
        new Path2D(
          `M200 ${y}H416 L475 ${y - 27} M484 ${y}H700
         M199 ${y}a9 9 0 1 0 -18 0a9 9 0 1 0 18 0
         M719 ${y}a9 9 0 1 0 -18 0a9 9 0 1 0 18 0`,
        ),
      )
    }
    print(c, 450, 454, '图示为分闸状态', 26, '#35444a')
  })
}

function meterPanel() {
  return texture(512, 416, (c) => {
    const bg = c.createRadialGradient(256, 208, 24, 256, 208, 310)
    bg.addColorStop(0, '#008fff')
    bg.addColorStop(1, '#013dbe')
    c.fillStyle = bg
    c.fillRect(0, 0, 512, 416)
    c.shadowBlur = 8
    c.shadowColor = '#64efff'
    ;['a', 'b', 'c'].forEach((phase, i) => {
      const y = 54 + i * 98
      print(c, 54, y, phase, 42)
      print(c, 432, y, 'A', 36)
      // Seven-segment zero readings from the reference meter.
      for (const x of [114, 198, 271, 344]) {
        c.strokeStyle = '#b7fbff'
        c.lineWidth = 9
        c.strokeRect(x, y - 34, 46, 68)
      }
      c.fillStyle = '#b7fbff'
      c.fillRect(174, y + 26, 11, 11)
    })
    print(c, 48, 353, 'Σ', 36)
    print(c, 142, 353, '—', 56)
    print(c, 398, 352, 'kWh', 31)
  })
}

// Door-local CAD dimensions in mm. Rear labels face -Z so text reads left to right from inside.
function face(x: number, y: number, z: number, w: number, h: number, front = false) {
  const g = new PlaneGeometry(w / 1000, h / 1000)
  if (!front) g.rotateY(Math.PI)
  return g.translate(x / 1000, y / 1000, z / 1000)
}

function equipment() {
  const planes: PlaneGeometry[] = []
  let left = 0,
    top = 0,
    height = 0
  const size = 2048,
    scale = 5
  function label(x: number, y: number, z: number, w: number, h: number, draw: (c: Context) => void) {
    if (left + w * scale + 16 > size) {
      left = 0
      top += height + 16
      height = 0
    }
    const g = face(x, y, z, w, h),
      uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (left + 8 + w * scale * uv.getX(i)) / size,
        1 - (top + 8 + h * scale * (1 - uv.getY(i))) / size,
      )
    planes.push(g)
    tiles.push({ x: left + 8, y: top + 8, draw })
    left += w * scale + 16
    height = Math.max(height, h * scale)
  }
  const tiles: { x: number; y: number; draw: (c: Context) => void }[] = []
  label(198.6, 1019, 637.7, 76, 75, (c) => {
    c.fillStyle = '#151d28'
    c.fillRect(0, 0, 76, 75)
  })
  label(186, 974.4, 636.8, 48, 4, (c) => {
    c.fillStyle = '#dddcd4'
    c.fillRect(0, 0, 48, 4)
    c.textAlign = 'center'
    ;['←', '◀', '▶', 'Menu'].forEach((key, i) => print(c, 6 + 12 * i, 2, key, 3, '#212830', 11))
  })
  for (const [x, y, z, w, h, kind, name, parameter] of [
    [241, 872, 636, 17, 38, 'supply', '开关电源', 'DC 12 V'],
    [214.5, 872, 636, 34, 38, 'supply', '开关电源', 'DC 24 V'],
    [-14, 575, 651.7, 123, 122, 'supply', '开关电源', 'DC 48 V'],
    [154, 578, 685.7, 146, 87, 'motor', '电机控制器', 'RS-485'],
    [154, 463, 648.9, 108, 73, 'gateway', '无线采集网关', 'RS-485'],
    [-91, 756, 670.2, 84, 100, 'modem', '通信模块', '5G'],
  ] as const) {
    label(x, y, z, w, h, (c) => {
      const small = w < 40
      const gateway = kind === 'gateway'
      const motor = kind === 'motor'
      c.fillStyle = gateway ? '#dedfda' : motor ? '#24292e' : '#303b47'
      if (gateway) {
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#16212a'
        c.fillRect(6, 9, w - 12, 45)
        print(c, 10, 19, name, 7)
        print(c, 10, 31, parameter, 5, '#a9c6ca')
        for (let i = 0; i < 5; i++) {
          c.fillStyle = '#30493f'
          c.fillRect(10 + i * 18, 42, 11, 6)
        }
        return
      }
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#87949a'
      c.fillRect(1, h * 0.32, w - 2, 0.35)
      print(c, 1.5, h * 0.22, name, small ? 3 : 10, '#f1f2e8', w - 3)
      print(c, 1.5, h * 0.46, parameter, small ? 2.8 : 7, '#c7d5df', w - 3)
      c.fillStyle = '#0a1018'
      for (let i = 1; i < w - 2; i += small ? 2 : 4) {
        c.fillRect(i, 1, small ? 1 : 2, h * 0.07)
        c.fillRect(i, h * 0.78, small ? 1 : 2, h * 0.18)
      }
      if (motor || (kind === 'supply' && !small)) {
        for (let i = 0; i < 12; i++) {
          c.fillStyle = motor ? '#17734e' : '#3e4954'
          c.fillRect(6 + 7 * i, h * 0.8, 6.7, h * 0.15)
          c.fillStyle = '#9da4a7'
          c.beginPath()
          c.arc(9 + 7 * i, h * 0.875, 1.8, 0, Math.PI * 2)
          c.fill()
        }
      }
      if (kind === 'supply') print(c, 1.5, h * 0.65, 'DC OK', small ? 2 : 4, '#b9c9ce', w - 3)
      if (kind === 'modem') print(c, 1.5, h * 0.65, '● PWR   ○ STATUS', 4, '#b9c9ce', w - 3)
    })
  }
  for (const [x, y, z, w, h, title] of [
    [119, 763, 690, 44, 75, 'RS-485'],
    [67, 764, 690.2, 52, 84, '通讯板 Ⅱ'],
  ] as const) {
    label(x, y, z, w, h, (c) => {
      c.fillStyle = '#075940'
      c.fillRect(0, 0, w, h)
      print(c, 4, 14, title, 4)
      for (let i = 0; i < 8; i++) {
        c.strokeStyle = '#318c65'
        c.lineWidth = 0.4
        c.beginPath()
        c.moveTo(4 + i * 4, h - 4)
        c.lineTo(4 + i * 4, 44 + i)
        c.lineTo(12 + i * 4, 36 + i)
        c.lineTo(12 + i * 4, 19)
        c.stroke()
        c.fillStyle = '#b0b9aa'
        c.fillRect(8, 22 + i * 2, 23, 1)
        c.fillRect(w - 7, 22 + i * 4, 4, 2)
        c.fillStyle = '#22292e'
        c.fillRect(w - 6, 22 + i * 4, 2, 2)
      }
      c.fillRect(11, 20, 17, 19)
      print(c, 13, 25, 'U1', 3, '#89928a')
    })
  }
  const map = texture(size, size, (c) => {
    for (const tile of tiles) {
      c.save()
      c.translate(tile.x, tile.y)
      c.scale(scale, scale)
      tile.draw(c)
      c.restore()
    }
  })
  return new Mesh(mergeGeometries(planes), new MeshPhysicalMaterial({ map, roughness: 0.55 }))
}

// Illustrative LED centres on the rear faces, in door-local millimetres.
function powerIndicators() {
  const centres = [
    [166, 987, 636], // meter
    [241, 866, 635],
    [203, 866, 635],
    [35, 555, 650], // supplies
    [94, 564, 684],
    [113, 456, 647],
    [-122, 742, 669], // motor, gateway, modem
    [103, 781, 689],
    [48, 790, 689],
    [-195, 965, 689], // boards and switch
    [-117, 550, 647],
    [-96, 425, 659],
    [-129, 448, 672], // relays
    [-78, 907, 683], // rear of HMI
  ]
  const map = texture(64, 64, (c) => {
    const glow = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    glow.addColorStop(0, '#ddffe0')
    glow.addColorStop(0.32, '#66ff88')
    glow.addColorStop(0.43, '#16ff56')
    glow.addColorStop(0.48, '#0bff5280')
    glow.addColorStop(1, '#0bff5200')
    c.fillStyle = glow
    c.fillRect(0, 0, 64, 64)
  })
  const lights = new Mesh(
    mergeGeometries(centres.map(([x, y, z]) => face(x, y, z, 21, 21))),
    new MeshPhysicalMaterial({
      map,
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: 0,
      envMapIntensity: 0,
    }),
  )
  lights.name = 'doorPowerIndicators'
  return lights
}

export function electrical(logo?: Texture) {
  const lights = powerIndicators()
  const open = touchPanel(false, logo),
    closed = touchPanel(true, logo)
  const glass = {
    color: 0x0c141d,
    roughness: 0.28,
    envMapIntensity: 0.18,
    emissive: 0xffffff,
    toneMapped: false,
  }
  const hmi = new Mesh(
    // Between display insert 310 (751.75 mm) and protective glass 94 (759 mm).
    face(-1.1, 967, 752.1, 207, 116, true),
    new MeshPhysicalMaterial({ ...glass, emissiveMap: open }),
  )
  const meter = new Mesh(
    face(198.6, 1020, 637.4, 65, 53),
    new MeshPhysicalMaterial({ ...glass, emissiveMap: meterPanel() }),
  )
  const labels = equipment()
  labels.name = 'doorEquipmentLabels'
  hmi.name = 'touchPanel'
  meter.name = 'energyMeter'
  return {
    meterCanvas: meter.material.emissiveMap?.image as HTMLCanvasElement | undefined,
    hmi,
    interior: [meter, labels, lights],
    update(powered: boolean, breaker: number, doorOpen = false) {
      hmi.material.emissiveMap = breaker === 1 ? closed : open
      hmi.material.emissiveIntensity = powered ? 1.3 : 0
      meter.material.emissiveIntensity = powered ? 1 : 0
      const indicatorsOn = powered || doorOpen
      lights.material.emissiveIntensity = indicatorsOn ? 1.5 : 0
      lights.material.opacity = indicatorsOn ? 1 : 0
    },
  }
}
