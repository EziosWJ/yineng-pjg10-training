import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Short-range obscurance for inspection. Opposite samples cancel on a sloping plane.
// A separate depth pass leaves MSAA, transparent surfaces and the inset untouched.
export function createOcclusion(renderer: T.WebGLRenderer) {
  const size = new T.Vector2()
  const target = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1) })
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
  const range = new T.Vector2()
  const quad = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms: { zBuffer: { value: target.depthTexture }, size: { value: size }, range: { value: range } },
      depthWrite: false,
      depthTest: false,
      transparent: true,
      blending: T.CustomBlending,
      blendSrc: T.ZeroFactor,
      blendDst: T.SrcColorFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      vertexShader: `varying vec2 coord;
    void main(){ coord=uv;gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `varying vec2 coord;
   uniform sampler2D zBuffer;
   uniform vec2 size,range;
   float distanceAt(vec2 p){
    return range.x*range.y/mix(range.y,range.x,texture2D(zBuffer,p).r);
   }
   void main(){
    float z=distanceAt(coord);
    // Beyond 10 m depth quantization on the workshop walls resembles small seams.
    if(z>=10.)discard;
    float amount=0.;
    for(int i=0;i<8;i++){
      float a=float(i)*2.4;
      vec2 delta=round(vec2(cos(a),sin(a))*(2.+float(i)*.75))/size;
      float l=z-distanceAt(coord-delta),r=z-distanceAt(coord+delta);
      float farthest=max(abs(l),abs(r));
      amount+=smoothstep(.002,.023,l+r)*(1.-smoothstep(.045,.13,farthest));
    }
    amount*=1.-smoothstep(5.,10.,z);
    gl_FragColor=vec4(vec3(1.-amount*.085),1.);
   }`,
    }),
  )
  return (scene: T.Scene, camera: T.PerspectiveCamera) => {
    renderer.getDrawingBufferSize(size).multiplyScalar(0.5).ceil()
    target.setSize(size.x, size.y)
    range.set(camera.near, camera.far)
    const skipped: T.Mesh[] = []
    const override = scene.overrideMaterial,
      clear = renderer.autoClear
    const previous = renderer.getRenderTarget()
    try {
      scene.traverseVisible((obj) => {
        if (!(obj instanceof T.Mesh)) return
        if (obj.material.transparent) {
          skipped.push(obj)
          obj.visible = false
        }
      })
      scene.overrideMaterial = depth
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(previous)
      renderer.autoClear = false
      quad.render(renderer)
    } finally {
      renderer.setRenderTarget(previous)
      renderer.autoClear = clear
      scene.overrideMaterial = override
      for (const mesh of skipped) mesh.visible = true
    }
  }
}
