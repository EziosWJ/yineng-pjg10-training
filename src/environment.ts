import { createFactory } from './factory'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import * as T from 'three'
import { rigs, type LightingPreset } from './lighting'

export type StagePreset = 'slate' | 'dark' | 'factory'

// Smooth angular super-ellipse window/softbox in (azimuth, elevation) space.
function softPatch(
  az: number,
  el: number,
  cAz: number,
  cEl: number,
  wAz: number,
  wEl: number,
  feather: number,
) {
  let dAz = az - cAz
  while (dAz > Math.PI) dAz -= Math.PI * 2
  while (dAz < -Math.PI) dAz += Math.PI * 2
  const ux = Math.abs(dAz) / wAz
  const uy = Math.abs(el - cEl) / wEl
  const d = Math.pow(Math.pow(ux, 4) + Math.pow(uy, 4), 0.25)
  return 1 - T.MathUtils.smoothstep(d, 1 - feather, 1 + feather)
}

function generateEquirectHDR(
  sample: (
    nx: number,
    ny: number,
    nz: number,
    az: number,
    el: number,
    out: [number, number, number],
    x: number,
    y: number,
  ) => void,
) {
  const width = 512,
    height = 256
  const data = new Float32Array(width * height * 4)
  const out: [number, number, number] = [0, 0, 0]
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height
    // DataTexture rows start at v=0 (−Y). Three uses atan(z, x) for longitude.
    const phi = (1 - v) * Math.PI
    const el = Math.PI / 2 - phi // +PI/2 zenith .. -PI/2 nadir
    const sinPhi = Math.sin(phi)
    const ny = Math.cos(phi)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const az = Math.PI / 2 - (u - 0.5) * Math.PI * 2
      const nx = sinPhi * Math.sin(az)
      const nz = sinPhi * Math.cos(az)
      sample(nx, ny, nz, az, el, out, x, y)
      const idx = (y * width + x) * 4
      data[idx] = Math.max(0, out[0])
      data[idx + 1] = Math.max(0, out[1])
      data[idx + 2] = Math.max(0, out[2])
      data[idx + 3] = 1
    }
  }
  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.colorSpace = T.LinearSRGBColorSpace
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

function buildStudioEnv() {
  // Large silk above the camera, two upright strips and a narrow kicker behind
  // the enclosure. Leave dark gaps between them for polished steel to reflect.
  return generateEquirectHDR((_x, y, _z, az, el, out) => {
    const black = 0.018 + 0.045 * Math.max(0, -y)
    const silk = 4.6 * softPatch(az, el, -0.68, 0.6, 0.56, 0.33, 0.48)
    const left = 5.5 * softPatch(az, el, -0.91, 0.05, 0.095, 0.72, 0.37)
    const right = 4.2 * softPatch(az, el, 2.25, 0.06, 0.12, 0.82, 0.35)
    const ceiling = 7.8 * softPatch(az, el, -0.25, 1.18, 1.18, 0.15, 0.32)
    const edge = 6 * softPatch(az, el, -2.6, 0.36, 0.42, 0.14, 0.38)
    const bounce = 0.52 * softPatch(az, el, 0.73, 0.1, 0.4, 0.6, 0.6)
    const warm = silk + left + ceiling
    const cool = edge + right + bounce
    out[0] = black + warm + cool * 0.48
    out[1] = black + warm * 0.97 + cool * 0.8
    out[2] = black + warm * 0.93 + cool * 1.05
  })
}

function workshopEnv(preset: LightingPreset, source: T.DataTexture | null) {
  const { key, workshop } = rigs[preset]
  const sun = new T.Vector3(...key.dir).normalize()
  const sunColor = new T.Color(key.color).toArray()
  const night = preset === 'night'
  const ambient = new T.Color(night ? 0x87b5ed : preset === 'dusk' ? 0xc1abef : 0xcde6ff).toArray()
  const pixels = source?.image.data as Float32Array | undefined
  const stride = (source?.image.width ?? 0) * 4
  const lastRow = (source?.image.height ?? 0) - 1
  const azimuth = Math.atan2(sun.x, sun.z)
  const elevation = Math.asin(sun.y)
  const step = Math.PI / 4
  // Preserve the real roof structure in reflections. Average 2x2 texels of
  // the 1K panorama in linear HDR, flipping the top-first Radiance rows.
  return generateEquirectHDR((nx, ny, nz, az, el, out, x, y) => {
    const i = (lastRow - y * 2) * stride + x * 8
    const sky = 0.08 + 0.06 * Math.max(0, ny)
    const window = softPatch(az, el, azimuth, elevation, 0.57, 0.14, 0.32)
    const light =
      workshop.sun * (window * 1.7 + 6 * Math.pow(Math.max(0, nx * sun.x + ny * sun.y + nz * sun.z), 70))
    const lamp =
      workshop.lamps *
      (12 * softPatch(az, el, Math.round(az / step) * step, 0.92, 0.14, 0.1, 0.5) +
        2.5 * softPatch(az, el, -0.72, 0.2, 0.29, 0.39, 0.65) +
        5 * softPatch(az, el, 2.28, 0.24, 0.11, 0.61, 0.35))
    for (let c = 0; c < 3; c++) {
      const j = i + c
      const raw = pixels
        ? (pixels[j] + pixels[j + 4] + pixels[j - stride] + pixels[j - stride + 4]) * 0.25
        : sky
      // At night attenuate the bright daylight apertures, leaving high bays as the main highlights.
      const reflected = night ? Math.min(raw * 0.48, 0.72) : raw * 0.64
      out[c] = (reflected + lamp) * ambient[c] + light * sunColor[c]
    }
  })
}

function makeContactPad() {
  const pad = document.createElement('canvas')
  pad.width = pad.height = 512
  const ctx = pad.getContext('2d')!
  function shade(x: number, y: number, w: number, h: number, alpha: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(w, h)
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, `rgba(14,22,30,${alpha})`)
    grad.addColorStop(0.55, `rgba(14,22,30,${alpha * 0.45})`)
    grad.addColorStop(1, 'rgba(14,22,30,0)')
    ctx.fillStyle = grad
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  shade(252, 265, 242, 224, 0.22)
  shade(256, 294, 130, 166, 0.24)
  for (const x of [202, 310]) shade(x, 263, 17, 143, 0.72)
  const tex = new T.CanvasTexture(pad)
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2.75, 2.75),
    new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.0005
  mesh.renderOrder = 1
  return { mesh, tex }
}

function makeStagePool() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(211, 231, 255, 0.46)')
  grad.addColorStop(0.45, 'rgba(157, 196, 239, 0.21)')
  grad.addColorStop(0.78, 'rgba(101, 144, 203, 0.025)')
  grad.addColorStop(1, 'rgba(140, 165, 195, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new T.CanvasTexture(canvas)
  const mesh = new T.Mesh(
    new T.PlaneGeometry(4.6, 4.6),
    new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -0.0005
  return { mesh, tex }
}

export async function createEnvironment(scene: T.Scene, renderer: T.WebGLRenderer, realistic: boolean) {
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = rigs.studio.exposure
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.shadowMap.enabled = true
  // The light and the assembly are fixed during camera orbit, zoom and hover.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap

  const pmrem = new T.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envCache: Partial<Record<LightingPreset, T.WebGLRenderTarget>> = {}

  const warehouse = realistic
    ? await new HDRLoader()
        .setDataType(T.FloatType)
        .loadAsync(new URL('../assets/empty_warehouse_01_1k.hdr', import.meta.url).href)
        .catch((error) => {
          console.warn('HDRI', error)
          return null
        })
    : null
  const opening = new T.PointLight(0xe1efff, 0, 1.65, 2)
  opening.position.set(-0.14, 1.34, 1.29)
  if (realistic) scene.add(opening)
  const key = new T.DirectionalLight(0xfff8f0, 1.05)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.near = 0.5
  key.shadow.camera.far = 15
  key.shadow.camera.left = -1.55
  key.shadow.camera.right = 1.55
  key.shadow.camera.top = 1.65
  key.shadow.camera.bottom = -1.4
  key.shadow.bias = -0.00023
  key.shadow.normalBias = 0.0012
  key.target.position.set(0, 0.55, 0.06)

  const rim = new T.DirectionalLight(0xd0e2f5, 0.54)
  const fill = new T.DirectionalLight(0xe4edf6, 0.18)
  const hemi = new T.HemisphereLight(0xeef3f8, 0x262d35, 0.16)
  scene.add(key, key.target, rim, fill, hemi)

  const shadowMat = new T.ShadowMaterial({ color: 0x0b1520, opacity: 0.16 })
  const shadowReach = { value: 6 }
  // Feather the cast shadow before the edge of the receiver at low sun angles.
  shadowMat.onBeforeCompile = (shader) => {
    shader.uniforms.shadowReach = shadowReach
    shader.vertexShader =
      'varying vec2 receiver;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n receiver = position.xy;',
      )
    shader.fragmentShader =
      'uniform float shadowReach; varying vec2 receiver;\n' +
      shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        'gl_FragColor.a *= 1. - smoothstep(.4 * shadowReach, shadowReach, length(receiver));\n#include <tonemapping_fragment>',
      )
  }
  const shadowCatcher = new T.Mesh(new T.PlaneGeometry(12, 12), shadowMat)
  shadowCatcher.rotation.x = -Math.PI / 2
  shadowCatcher.position.y = 0.001
  shadowCatcher.receiveShadow = true
  shadowCatcher.renderOrder = 2

  const contact = makeContactPad()
  const pool = makeStagePool()
  scene.add(pool.mesh, contact.mesh, shadowCatcher)

  let lighting: LightingPreset = realistic ? 'industrial' : 'studio'
  let stage: StagePreset = 'dark'
  let workshop: ReturnType<typeof createFactory> | undefined

  function getEnv(preset: LightingPreset) {
    const cached = envCache[preset]
    if (cached) return cached.texture
    const source =
      preset === 'studio'
        ? buildStudioEnv()
        : preset === 'industrial' && warehouse
          ? warehouse
          : workshopEnv(preset, warehouse)
    const target = pmrem.fromEquirectangular(source)
    if (source !== warehouse) source.dispose()
    envCache[preset] = target
    return target.texture
  }

  function applyTuning() {
    const cfg = rigs[lighting]
    opening.intensity = cfg.opening
    scene.environmentRotation.y = lighting === 'industrial' && warehouse ? 0.31 : 0
    key.shadow.radius = ((lighting === 'studio' ? 4 : 1.6) * key.shadow.mapSize.x) / 1024
    if (stage === 'factory') workshop?.illuminate(cfg)
    scene.environment = getEnv(lighting)
    scene.environmentIntensity = cfg.envIntensity
    renderer.toneMappingExposure = cfg.exposure

    key.color.setHex(cfg.key.color)
    key.intensity = cfg.key.intensity
    key.position.set(...cfg.key.dir).add(key.target.position)
    renderer.shadowMap.needsUpdate = true

    rim.color.setHex(cfg.rim.color)
    rim.intensity = cfg.rim.intensity
    rim.position.set(...cfg.rim.dir)

    fill.color.setHex(cfg.fill.color)
    fill.intensity = cfg.fill.intensity
    fill.position.set(...cfg.fill.dir)

    hemi.color.setHex(cfg.hemi.sky)
    hemi.groundColor.setHex(cfg.hemi.ground)
    hemi.intensity = cfg.hemi.intensity

    shadowReach.value = lighting === 'studio' ? 1.8 : 6
    shadowMat.opacity = cfg.shadow
    contact.mesh.material.opacity = stage === 'dark' ? 0.88 : stage === 'slate' ? 0.92 : 0.84
    pool.mesh.visible = stage !== 'factory'
    pool.mesh.material.opacity = stage === 'dark' ? 0.8 : 0.42
  }

  function setLighting(next: LightingPreset) {
    lighting = next
    applyTuning()
  }

  function setStage(next: StagePreset) {
    stage = next
    if (next === 'factory' && !workshop) {
      workshop = createFactory()
      scene.add(workshop.room)
    }
    if (workshop) {
      workshop.room.visible = next === 'factory'
      workshop.room.position.y = shadowCatcher.position.y - 0.002
    }
    applyTuning()
  }

  applyTuning()

  return {
    setUltra(enabled: boolean) {
      const size = Math.min(enabled ? 2048 : 1024, renderer.capabilities.maxTextureSize)
      if (size === key.shadow.mapSize.x) return
      key.shadow.map?.dispose()
      key.shadow.map = null
      const oldSize = key.shadow.mapSize.x
      key.shadow.mapSize.setScalar(size)
      key.shadow.radius *= size / oldSize
      renderer.shadowMap.needsUpdate = true
    },
    floor(y: number) {
      shadowCatcher.position.y = y
      if (workshop) workshop.room.position.y = y - 0.002
      contact.mesh.position.y = y - 0.0005
      pool.mesh.position.y = y - 0.0015
    },
    setLighting,
    setStage,
    getLighting: () => lighting,
    getStage: () => stage,
    dispose() {
      workshop?.dispose()
      warehouse?.dispose()
      for (const target of Object.values(envCache)) {
        target.dispose()
      }
      for (const mesh of [contact.mesh, pool.mesh, shadowCatcher]) {
        mesh.material.dispose()
        mesh.geometry.dispose()
      }
      key.dispose()
      pmrem.dispose()
      contact.tex.dispose()
      pool.tex.dispose()
    },
  }
}
