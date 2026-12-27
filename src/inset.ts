import * as T from 'three'
import type { Piece } from './assembly'

// Limit the second pass to the carriage and its fixed references. Layer 1
// belongs to lesson isolation. The inset never changes the picking layer.
export function createInset(pieces: Piece[], renderer: T.WebGLRenderer, scene: T.Scene) {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5)
  camera.layers.set(2)
  camera.position.set(2, 0.97, -0.14)
  camera.lookAt(0, 0.717, 0.213)
  const material = (color: number) => new T.MeshStandardMaterial({ color, side: T.DoubleSide })
  const rail = material(0x30537d),
    shutter = material(0xf18b25),
    wheel = material(0x009c94)
  const colors = new Map<string, T.Material>([
    ['rail.left', rail],
    ['rail.right', rail],
    ['core.shutter', shutter],
    ['wheels', wheel],
    ['panel', material(0x278198)],
    ['upperContacts', material(0x93432b)],
  ] as const)
  const members = new Set(['core', 'core.ct', 'core.insulator', 'core.coil', 'conductors', 'carrierPlate'])
  const meshes = new Map<
    T.Mesh,
    { original: T.Material | T.Material[]; tint: T.Material | T.Material[]; visible: boolean; mask: number }
  >()
  for (const { mesh, item } of pieces) {
    const tag = item.tag ?? item.part
    const tint = colors.get(tag)
    if (!tint && !members.has(tag)) continue
    meshes.set(mesh, { original: mesh.material, tint: tint ?? mesh.material, visible: false, mask: 0 })
  }
  const viewport = new T.Vector4(),
    scissor = new T.Vector4(),
    color = new T.Color()
  async function prepare() {
    // Layer 2 uses a different set of lights. Warm just the meshes used by
    // this camera without changing their parent, visibility or picking layers.
    const models = new T.Group()
    for (const [mesh, { tint }] of meshes) models.add(new T.Mesh(mesh.geometry, tint))
    await renderer.compileAsync(models, camera, scene)
  }
  function draw(box: DOMRect) {
    const canvas = renderer.domElement.getBoundingClientRect()
    const aspect = box.width / box.height
    const half = Math.max(0.405, 0.46 / aspect)
    camera.top = half
    camera.bottom = -half
    camera.right = half * aspect
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    renderer.getViewport(viewport)
    renderer.getScissor(scissor)
    renderer.getClearColor(color)
    const alpha = renderer.getClearAlpha(),
      test = renderer.getScissorTest(),
      clip = renderer.localClippingEnabled
    for (const [mesh, m] of meshes) {
      m.mask = mesh.layers.mask
      m.visible = mesh.visible
      mesh.layers.set(2)
      mesh.visible = true
      mesh.material = m.tint
    }
    try {
      renderer.localClippingEnabled = false
      // WebGLRenderer scales CSS coordinates by its configured pixel ratio.
      const rect = new T.Vector4(box.left - canvas.left, canvas.bottom - box.bottom, box.width, box.height)
      renderer.setViewport(rect)
      renderer.setScissor(rect)
      renderer.setScissorTest(true)
      renderer.setClearColor(0xe3edf3, 1)
      // autoClear clears both color and depth inside this scissor.
      renderer.render(scene, camera)
    } finally {
      renderer.setViewport(viewport)
      renderer.setScissor(scissor)
      renderer.setScissorTest(test)
      renderer.setClearColor(color, alpha)
      renderer.localClippingEnabled = clip
      for (const [mesh, m] of meshes) {
        mesh.layers.mask = m.mask
        mesh.visible = m.visible
        mesh.material = m.original
      }
    }
  }
  return { prepare, draw }
}
