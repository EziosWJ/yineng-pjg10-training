import * as T from 'three'

// The jacket is composited over the conductors in one opaque pass, so the
// depth buffer and clipping always see one surface, including in close-ups.
export function jacket(material: T.MeshStandardMaterial, turns = 47) {
  material.customProgramCacheKey = () => `jacket-${turns}`
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 jacketUV;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\njacketUV=uv;')
    shader.fragmentShader =
      'varying vec2 jacketUV;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
 float u=jacketUV.x, v=jacketUV.y;
 float strand=cos(6.283185*(v*7.+u*2.));
 float turn=u*${turns.toFixed(1)}-v;
 float fade=1.-smoothstep(.23,.7,fwidth(turn));
 float edge=abs(fract(turn)-.5);
 float cover=fade*(1.-smoothstep(.408,.49,edge));
 diffuseColor.rgb*=.62+.23*strand*fade;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.77,.78,.73),.32*cover);
 roughnessFactor=mix(.59,.24,cover);
 float ridge=fade*(.13*strand+.26*cover);
 normal=normalize(normal+dFdx(ridge)*normalize(dFdx(vViewPosition))+dFdy(ridge)*normalize(dFdy(vViewPosition)));`,
      )
  }
}

const steps = 192,
  sides = 21
// Keep indices, UVs and GPU buffers across all poses. The grooves stay
// within the original cable envelope. End rings are centred on the spline.
export function bend(mesh: T.Mesh, path: T.CatmullRomCurve3, radius: number) {
  if (!(mesh.geometry instanceof T.TubeGeometry)) {
    mesh.geometry.dispose()
    mesh.geometry = new T.TubeGeometry(path, steps, radius, sides)
  }
  const geo = mesh.geometry as T.TubeGeometry
  // The 04B overlay projects this same curve. Keep the parameters reference live.
  const curve = geo.parameters.path as T.CatmullRomCurve3
  if (curve !== path) {
    curve.points = path.points
    curve.updateArcLengths()
    path = curve
  }
  const frames = path.computeFrenetFrames(steps, false)
  const { position, normal } = geo.attributes
  const center = new T.Vector3(),
    axis = new T.Vector3()
  for (let i = 0; i <= steps; i++) {
    path.getPointAt(i / steps, center)
    for (let j = 0; j <= sides; j++) {
      const a = (j * 2 * Math.PI) / sides,
        k = i * (sides + 1) + j
      axis
        .copy(frames.normals[i])
        .multiplyScalar(-Math.cos(a))
        .addScaledVector(frames.binormals[i], Math.sin(a))
      normal.setXYZ(k, axis.x, axis.y, axis.z)
      const r = radius * (0.966 + 0.034 * Math.cos(7 * a + (4 * Math.PI * i) / steps))
      axis.multiplyScalar(r).add(center)
      position.setXYZ(k, axis.x, axis.y, axis.z)
    }
  }
  position.needsUpdate = normal.needsUpdate = true
  geo.computeBoundingSphere()
  geo.computeBoundingBox()
}
