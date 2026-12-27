import type { Texture, MeshPhysicalMaterial } from 'three'

// Group only the two large inner mounting sheets separately from their fasteners.
export function finishRole(item: { title: string; mat: string; joint: string }) {
  if (item.joint === 'door' && item.title === '电度表') return 'meter'
  if (item.joint === 'door' && item.title.startsWith('开关电源（')) return 'supply'
  if (item.joint === 'door' && item.title === '通讯板Ⅱ') return 'board'
  if (
    item.joint === 'door' &&
    item.mat === 'steel' &&
    ['安装板', '显示屏安装板（三个按钮）'].includes(item.title)
  )
    return 'sheet'
  if (item.joint === 'door' && item.title === '交换机') return 'pcb'
  if (item.joint === 'door' && item.title.endsWith('接线端子')) return 'block'
  if (item.joint === 'core' && item.title === '面板' && item.mat === 'blue') return 'diagram'
  if (item.joint === 'fixed' && item.title.startsWith('箱门法兰')) return 'rim'
  if (item.title === '箱壳板') return 'wall'
  return item.mat
}

const finishes: Record<string, [number, number, number]> = {
  meter: [0xe4e2d9, 0.03, 0.42],
  supply: [0x303945, 0.08, 0.52],
  pcb: [0x075336, 0.025, 0.46],
  block: [0x308443, 0.02, 0.44],
  diagram: [0x086acc, 0.09, 0.32],
  rim: [0xdddeda, 0.66, 0.32],
  sheet: [0xd2cca9, 0.81, 0.29],
  steel: [0xc1c7c9, 0.86, 0.29],
  bright: [0xd7d9d8, 0.94, 0.22],
  copper: [0xdf804a, 0.94, 0.26],
  blue: [0x086acc, 0.09, 0.32],
  enamel: [0xb91d25, 0.04, 0.31],
  wall: [0xb91d25, 0.04, 0.31],
  resin: [0x73312b, 0, 0.39],
  board: [0x075b39, 0.02, 0.48],
  rubber: [0x17191d, 0, 0.64],
  terminal: [0xcf932c, 0.01, 0.46],
}

export function finish(m: MeshPhysicalMaterial, role: string) {
  const tuning = finishes[role]
  if (tuning) {
    m.color.setHex(tuning[0])
    m.metalness = tuning[1]
    m.roughness = tuning[2]
  }
  const sheet = role === 'sheet',
    wall = role === 'wall'
  const paint = ['enamel', 'blue', 'base', 'wall'].includes(role)
  const brushed = role === 'steel' || role === 'rim' || role === 'bright'
  const textured = paint || sheet || brushed
  m.userData.role = role
  if (paint || role === 'diagram') {
    m.clearcoat = 0.38
    m.clearcoatRoughness = 0.25
  }
  // Only GLSL differences require distinct programs. Colors and metalness are uniforms.
  const variant = brushed ? 'brushed' : sheet ? 'sheet' : wall ? 'wall' : paint ? 'paint' : 'plain'
  m.customProgramCacheKey = () => 'finish-' + variant
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
 // Inverse view transform keeps the cavity fixed as the carriage leaves it.
 vec3 cabinetP=cameraPosition-vViewPosition*mat3(viewMatrix);
 float walls=(1.-smoothstep(.29,.32,abs(cabinetP.x)))*(1.-smoothstep(.355,.39,abs(cabinetP.y-.75)));
 float access=1.-.89*walls*smoothstep(.0,.46,.645-cabinetP.z)*smoothstep(-.24,-.21,cabinetP.z);
 reflectedLight.indirectDiffuse*=access;
 // Project the reflected ray onto the front aperture. The walls mask the distant warehouse.
 vec3 reflected=reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
 vec2 mouth=cabinetP.xy+reflected.xy*max(.0,.64-cabinetP.z)/max(.01,reflected.z);
 float windowMask=(1.-smoothstep(.18,.38,abs(mouth.x)))*(1.-smoothstep(.26,.43,abs(mouth.y-.75)))*smoothstep(.0,.21,reflected.z);
 reflectedLight.indirectSpecular*=mix(access,.18+.82*windowMask,walls*smoothstep(.0,.17,.64-cabinetP.z));`,
    )
    if (!textured) return
    shader.vertexShader =
      'varying vec3 localP; varying vec3 localN; varying mat3 basis;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 localP=position; localN=normal; basis=normalMatrix;`,
      )
    shader.fragmentShader =
      'varying vec3 localP; varying vec3 localN; varying mat3 basis;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
 vec3 g=localP*${brushed ? 'vec3(24.,1750.,1750.)' : 'vec3(1040.)'};
 float aa=1.-smoothstep(.42,1.65,length(fwidth(g)));
 ${brushed ? 'g.y+=g.x*.09;g.z+=g.x*.09;' : ''}
 vec3 cell=fract(floor(g)*vec3(.1031,.11369,.13787));
 cell+=dot(cell,cell.yzx+19.19);
 vec3 grain=fract((cell.xxy+cell.yzz)*cell.zyx)-.5;
 vec3 slope=basis*grain;
 normal=normalize(normal+aa*${sheet ? '.026' : brushed ? '.017' : '.14'}*(slope-normal*dot(normal,slope)));
 roughnessFactor+=aa*${sheet ? '.04' : brushed ? '.04' : '.16'}*grain.z;
 ${
   sheet
     ? `
 vec2 uv=localP.xy;
 float film=dot(normalize(vNormal),normalize(vViewPosition))*9.+uv.y*14.+uv.x*8.+sin(uv.x*25.+sin(uv.y*23.))+sin(uv.y*78.+uv.x*43.)*.21;
 diffuseColor.rgb*=.92+.215*cos(film+vec3(0.,2.1,4.2));
 `
     : ''
 }
 ${
   wall
     ? `
 if(dot(localN,vec3(0.,.75,.35)-localP)>0.){
 diffuseColor.rgb=vec3(.085,.097,.103);
 metalnessFactor=.52;
 roughnessFactor=.53;
 }`
     : ''
 }`,
      )
  }
}

export function applySurfacePrint(
  material: MeshPhysicalMaterial,
  map: Texture,
  surface: 'diagram' | 'protector',
) {
  const projection = {
    diagram: 'vec3((position.xy - vec2(-.15,.599)) / vec2(.298,.17), normal.z)',
    protector: 'vec3((position.zy - vec2(.308,.602)) / vec2(.18,.092), -normal.x * step(position.x, -.288))',
  }[surface]
  const finishPaint = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-print-' + surface
  material.onBeforeCompile = (shader, renderer) => {
    finishPaint.call(material, shader, renderer)
    shader.uniforms.surfacePrintMap = { value: map }
    shader.vertexShader =
      'varying vec3 surfacePrintCoord;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        surfacePrintCoord = ${projection};`,
      )
    shader.fragmentShader =
      'uniform sampler2D surfacePrintMap; varying vec3 surfacePrintCoord;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (surfacePrintCoord.z > .9 && all(greaterThanEqual(surfacePrintCoord.xy, vec2(0.))) &&
            all(lessThanEqual(surfacePrintCoord.xy, vec2(1.)))) {
          diffuseColor.rgb = texture2D(surfacePrintMap, surfacePrintCoord.xy).rgb;
          roughnessFactor = .72;
          metalnessFactor = 0.;
        }`,
      )
  }
}

// Project the PNG alpha onto the original CAD surfaces before lighting.
export function sprayLogo(material: MeshPhysicalMaterial, logo: Texture, surface: 'door' | 'cylinder') {
  const projection = {
    door: 'vec3((position.xy - vec2(.216, .922)) / .098, position.z - .763)',
    // Centre the 116 mm mark 64 mm up the arc, clear of the left cable outlet.
    cylinder:
      'vec3((vec2(position.x - sign(position.x) * .559, .234 * atan(position.y - .936, position.z + .412) - .064)) / .116, position.z + .24)',
  }[surface]
  const finishPaint = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-logo-' + surface
  material.onBeforeCompile = (shader, renderer) => {
    finishPaint.call(material, shader, renderer)
    shader.uniforms.logoMask = { value: logo }
    shader.vertexShader =
      'varying vec3 logoCoord;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      logoCoord = ${projection};`,
      )
    shader.fragmentShader =
      'uniform sampler2D logoMask; varying vec3 logoCoord;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      float ink = texture2D(logoMask, logoCoord.xy + .5).a;
      if (logoCoord.z > 0. && all(lessThan(abs(logoCoord.xy), vec2(.5)))) {
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .73, .71), ink);
      }`,
      )
  }
}
