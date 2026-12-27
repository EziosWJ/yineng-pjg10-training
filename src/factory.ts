import * as T from 'three'
import type { LightRig } from './lighting'

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function floorMap() {
  return paint(2048, 2048, (c) => {
    c.translate(1024, 1024)
    c.scale(64, 64)
    c.fillStyle = '#417369'
    c.fillRect(-16, -16, 32, 32)
    c.fillStyle = '#948f82'
    c.fillRect(-2, -2, 4, 4)
    c.fillRect(7, -16, 9, 32)
    c.fillRect(-16, -16, 6, 32)
    c.fillStyle = '#ebbb42'
    for (const x of [-10, -6.1, -5.92, -2.1, 6.9]) c.fillRect(x, -16, 0.09, 32)
    for (const sign of [-1, 1]) {
      c.save()
      c.scale(sign, sign)
      for (let i = 0; i < 2; i++) {
        c.fillStyle = '#242523'
        c.fillRect(-2, 1.9, 4, 0.1)
        c.fillStyle = '#f8c441'
        for (let j = 0; j < 20; j++) {
          c.beginPath()
          const x = -2 + j * 0.2
          c.moveTo(x, 2)
          c.lineTo(x + 0.1, 2)
          c.lineTo(x + 0.2, 1.9)
          c.lineTo(x + 0.1, 1.9)
          c.fill()
        }
        c.rotate(Math.PI / 2)
      }
      c.restore()
    }
    for (const z of [-10, -3, 4, 11]) {
      c.fillStyle = '#eac976'
      c.beginPath()
      c.moveTo(-4, z - 1)
      c.lineTo(-4.55, z)
      c.lineTo(-3.45, z)
      c.fill()
      c.fillRect(-4.16, z, 0.32, 1.2)
    }
    for (let i = -15; i <= 15; i += 3) {
      c.fillStyle = 'rgba(26,36,39,.22)'
      c.fillRect(i + 1.5, -16, 0.02, 32)
      c.fillRect(-16, i + 1.5, 32, 0.02)
    }
    for (const x of [-10, 10])
      for (let z = -12; z <= 12; z += 6) {
        const shade = c.createRadialGradient(x, z, 0.2, x, z, 1.8)
        shade.addColorStop(0, '#101920cc')
        shade.addColorStop(1, '#10192000')
        c.fillStyle = shade
        c.fillRect(x - 2, z - 2, 4, 4)
      }
    // Contact shading beneath the rows of switchgear.
    for (const sign of [-1, 1]) {
      for (let z = -12; z <= 12; z += 6) {
        c.save()
        c.translate(sign * 13.4, z)
        c.scale(2.95, 1.02)
        const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1)
        shade.addColorStop(0, '#0c161dd9')
        shade.addColorStop(0.62, '#0c161d9e')
        shade.addColorStop(1, '#0c161d00')
        c.fillStyle = shade
        c.fillRect(-1, -1, 2, 2)
        c.restore()
      }
    }
    const pixels = c.getImageData(0, 0, 2048, 2048)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = (Math.random() - 0.5) * 18
      for (let j = 0; j < 3; j++) pixels.data[i + j] += noise
    }
    c.putImageData(pixels, 0, 0)
  })
}

function displayMap() {
  return paint(1024, 640, (c) => {
    c.fillStyle = '#192334'
    c.fillRect(0, 0, 1024, 640)
    c.textAlign = 'center'
    c.fillStyle = '#dcefff'
    c.font = 'bold 96px sans-serif'
    c.fillText('亿 能 欢 迎 您', 512, 116)
    const blue = c.createLinearGradient(0, 160, 0, 640)
    blue.addColorStop(0, '#154381')
    blue.addColorStop(1, '#097faf')
    c.fillStyle = blue
    c.fillRect(16, 160, 992, 464)
    c.fillStyle = 'white'
    c.font = 'bold 58px sans-serif'
    c.fillText('电气设备操作实训', 512, 265)
    c.font = '40px sans-serif'
    for (const [i, label] of ['作业准备', '模拟操作', '复盘讲评'].entries()) {
      const x = 208 + 304 * i
      c.strokeStyle = '#75dcff'
      c.lineWidth = 4
      c.strokeRect(x - 135, 330, 270, 208)
      c.fillStyle = '#89eaff'
      c.fillText('0' + (i + 1), x, 410)
      c.fillStyle = 'white'
      c.fillText(label, x, 485)
    }
  })
}

// Project daylight through the two rows of side windows or the roof lights.
// The high bays share a 6 m grid, so one floor pass covers all 25 fixtures.
function floorMaterial(map: T.Texture) {
  return new T.ShaderMaterial({
    uniforms: {
      paint: { value: map },
      sunDir: { value: new T.Vector3() },
      sun: { value: new T.Color() },
      bounce: { value: new T.Color() },
      sky: { value: new T.Color() },
      lamps: { value: 0 },
    },
    vertexShader: `
      varying vec3 world;
      void main(){
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform sampler2D paint;
      uniform vec3 sunDir, sun, bounce, sky;
      uniform float lamps;
      float daylight(vec2 p) {
        if (sunDir.y > abs(sunDir.x)) {
          vec2 roof = p + 10.46 * sunDir.xz / sunDir.y;
          float strip = abs(mod(roof.x,4.) - 2.);
          return (1. - smoothstep(.22, .85, strip)) * (.8 - .2 * cos(roof.y * 6.283));
        }
        // Trace towards the key until we reach the east or west wall.
        float t = (sign(sunDir.x)*15.84-p.x)/sunDir.x;
        float height = t * sunDir.y;
        float z = p.y + t * sunDir.z;
        float row = min(abs(height-2.8),abs(height-7.6));
        float pane = 1. - smoothstep(.58,.83,row);
        float bars = smoothstep(.0,.115,abs(fract(z+.5)-.5)) * smoothstep(0.,.09,row);
        return pane * (.25 + .75 * bars) * (1. - smoothstep(15.7,16.,abs(z)));
      }
      void main(){
        vec2 p = world.xz;
        vec3 albedo = texture2D(paint, .5 + vec2(p.x,-p.y)/32.).rgb;
        vec2 bay = mod(p + 3.,6.) - 3.;
        vec3 pool = lamps * vec3(.72,.9,1.15) * exp(-dot(bay,bay)*.25);
        vec3 irradiance = bounce + sun * daylight(p) + pool;
        // Broad, view-dependent sheen of the window bands in the epoxy floor.
        vec3 v = normalize(cameraPosition-world);
        vec2 wall = (15.84 + sign(v.xz)*p) / max(abs(v.xz), vec2(.001));
        float h = min(wall.x,wall.y) * v.y;
        float reflection = exp(-abs(h-2.8)*1.65) + .55 * exp(-abs(h-7.6));
        vec3 sheen = sky * reflection * pow(1. - clamp(v.y,0.,1.), 4.) * .105;
        gl_FragColor = vec4(albedo * irradiance + sheen, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export function createFactory() {
  const room = new T.Group()
  room.name = '实训厂区'
  const floor = floorMap()
  const screen = displayMap()
  const ground = new T.Mesh(new T.PlaneGeometry(32, 32), floorMaterial(floor))
  ground.rotation.x = -Math.PI / 2
  const panel = new T.Mesh(new T.PlaneGeometry(4.8, 3), new T.MeshBasicMaterial({ map: screen }))
  panel.position.set(-6, 4.8, -13.8)
  room.add(ground, panel)
  const matrices: T.Matrix4[] = []
  const windows: T.Matrix4[] = [],
    bulbs: T.Matrix4[] = []
  const colors: T.Color[] = []
  const part = new T.Object3D()
  function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    part.position.set(x, y, z)
    part.scale.set(w, h, d)
    part.rotation.z = angle
    part.updateMatrix()
    const transform = part.matrix.clone()
    if (color === glass || color === skylight) windows.push(transform)
    else if (color === lamp) bulbs.push(transform)
    else {
      matrices.push(transform)
      colors.push(new T.Color(color))
    }
  }
  const lamp = 0xffffff,
    skylight = 0xe5f7ff
  const steel = 0xbac1c1,
    shadow = 0x626d75,
    glass = 0xcce9fb,
    yellow = 0xe4ae37
  box(0x929693, 0, 10.6, 0, 32, 0.2, 32)
  for (let x = -14; x < 16; x += 4) {
    box(skylight, x, 10.46, 0, 1, 0.06, 32)
    for (const dx of [-0.55, 0.55]) box(shadow, x + dx, 10.36, 0, 0.075, 0.22, 32)
  }
  for (let z = -15; z <= 15; z++) box(shadow, 0, 10.33, z, 32, 0.08, 0.055)
  for (const s of [-1, 1]) {
    const x = s * 16
    box(steel, x, 5, 0, 0.2, 11, 32)
    box(steel, 0, 5, x, 32, 11, 0.2)
    box(0x75878a, x * 0.99, 1, 0, 0.1, 2, 32)
    box(0x75878a, 0, 1, x * 0.99, 32, 2, 0.1)
    for (const y of [2.8, 7.6]) {
      box(glass, x * 0.99, y, 0, 0.1, 1.4, 32)
      box(glass, 0, y, x * 0.99, 32, 1.4, 0.1)
      box(shadow, x * 0.984, y, 0, 0.06, 0.05, 32)
      box(shadow, 0, y, x * 0.984, 32, 0.05, 0.06)
      for (let t = -16; t <= 16; t++) {
        box(shadow, x * 0.984, y, t, 0.07, 1.5, 0.045)
        box(shadow, t, y, x * 0.984, 0.045, 1.5, 0.07)
      }
    }
    box(shadow, s * 10, 6.65, 0, 0.55, 0.5, 32)
    box(yellow, s * 10, 6.97, 0, 0.62, 0.14, 32)
    for (let z = -12; z <= 12; z += 6) {
      box(steel, s * 10, 5, z, 0.52, 10, 0.52)
      box(shadow, s * 10, 0.55, z, 0.65, 1.1, 0.65)
      for (const y of [0.35, 0.75]) box(yellow, s * 10, y, z, 0.66, 0.16, 0.66)
      for (const dx of [-0.28, 0.28]) box(steel, s * 10 + dx, 5.3, z, 0.055, 8.4, 0.68)
      for (let j = 0; j < 5; j++) {
        const a = s * (12 + j * 0.68)
        box(0x8b999f, a, 1, z, 0.66, 2, 1)
        box(0xc4cbca, a, 1, z + 0.51, 0.635, 1.91, 0.035)
        box(shadow, a, 1.57, z + 0.54, 0.43, 0.24, 0.04)
        box(0x39464f, a, 0.09, z, 0.69, 0.18, 1.08)
      }
    }
  }
  for (let z = -12; z <= 12; z += 6) {
    for (const y of [9, 10.15]) box(shadow, 0, y, z, 32, 0.19, 0.23)
    for (let i = -16; i < 16; i++) box(steel, i + 0.5, 9.57, z, 1.53, 0.09, 0.12, i % 2 ? 0.85 : -0.85)
    for (const x of [-12, -6, 0, 6, 12]) {
      box(shadow, x, 8.5, z, 0.035, 1, 0.035)
      box(shadow, x, 8, z, 0.59, 0.15, 0.59)
      box(lamp, x, 7.9, z, 0.51, 0.06, 0.51)
    }
  }
  box(0x364351, -6, 2.7, -15.6, 6, 5.4, 0.25)
  box(0xb0cfdd, -6, 2.4, -15.4, 5.5, 4.8, 0.1)
  for (const x of [-8.55, -7.28, -6, -4.72, -3.45]) box(shadow, x, 1.65, -15.3, 0.06, 3.3, 0.06)
  for (const y of [0.35, 2.6]) box(shadow, -6, y, -15.3, 5.5, 0.09, 0.06)
  for (const x of [-6.15, -5.85]) box(steel, x, 1.15, -15.22, 0.045, 0.65, 0.09)
  box(0x122239, -6, 4.8, -14, 5, 3.2, 0.3)
  for (const x of [-8, -4]) box(shadow, x, 8.4, -14, 0.095, 4.2, 0.095)
  const frame = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), matrices.length)
  matrices.forEach((m, i) => {
    frame.setMatrixAt(i, m)
    frame.setColorAt(i, colors[i])
  })
  function luminous(parts: T.Matrix4[]) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), parts.length)
    parts.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    return mesh
  }
  const panes = luminous(windows)
  const fixtures = luminous(bulbs)
  // Keep the roof, columns and distant switchgear in one instanced draw.
  // Soften the light near the floor and let each high bay wash the wall below.
  frame.material.onBeforeCompile = (shader) => {
    shader.uniforms.lamps = ground.material.uniforms.lamps
    shader.uniforms.sky = ground.material.uniforms.sky
    shader.fragmentShader =
      'uniform float lamps; uniform vec3 sky;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 p = cameraPosition - vViewPosition * mat3(viewMatrix);
        vec2 grid = mod(p.xz + 3., 6.) - 3.;
        float wash = exp(-.22 * min(grid.x*grid.x, grid.y*grid.y));
        float sill = exp(-abs(p.y-2.8)*1.5) + exp(-abs(p.y-7.6)*1.5);
        outgoingLight *= .45 + .55 * smoothstep(0., 3., p.y);
        outgoingLight += diffuseColor.rgb * (sky * sill * .24 + lamps * wash * vec3(.23,.39,.61));
        #include <opaque_fragment>`,
      )
  }
  // A brighter horizon fading to cooler glass towards the top of each window.
  const glassBox = panes.geometry
  const tint = new T.BufferAttribute(new Float32Array(glassBox.attributes.position.count * 3), 3)
  for (let i = 0; i < tint.count; i++) {
    if (glassBox.attributes.position.getY(i) > 0) tint.setXYZ(i, 0.22, 0.45, 0.9)
    else tint.setXYZ(i, 1.8, 1.28, 0.92)
  }
  glassBox.setAttribute('color', tint)
  panes.material.vertexColors = true
  room.add(frame, panes, fixtures)
  return {
    room,
    illuminate({ key, workshop }: LightRig) {
      const { window, daylight, floor, sun, lamps } = workshop
      panes.material.color.setHex(window).multiplyScalar(daylight)
      fixtures.material.color.setHex(0xeaf7ff).multiplyScalar(1 + 4 * lamps)
      frame.material.emissive.setHex(floor).multiplyScalar(0.14)
      frame.material.color.setHex(floor).lerp(new T.Color(0xffffff), 0.32)
      const light = ground.material.uniforms
      light.sunDir.value.set(...key.dir)
      light.sun.value.setHex(key.color).multiplyScalar(sun)
      light.bounce.value.setHex(floor)
      light.sky.value.copy(panes.material.color)
      light.lamps.value = lamps
    },
    dispose() {
      for (const mesh of [frame, panes, fixtures]) mesh.dispose()
      for (const mesh of [frame, panes, fixtures, ground, panel]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      floor.dispose()
      screen.dispose()
    },
  }
}
