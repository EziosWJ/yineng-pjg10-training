import { Plane, Scene, Vector3, type WebGLRenderer, type Camera, type Group } from 'three'

// The cabinet fits inside +/- 2 m, including the opened door and extended track.
// Use one inactive plane beyond the model so moving or enabling the section never
// requires a different set of physical material programs.
export const inactivePlane = new Plane(new Vector3(1, 0, 0), 100)

export async function prepareMaterials(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  assembly: { group: Group; display(mode: 'solid' | 'ghost'): void },
) {
  // Three prepares clipping state during render. An empty pass establishes the
  // same plane count used by each cabinet material for compileAsync, without
  // submitting geometry. The floor and lights are not sectioned in the real scene.
  const previous = renderer.clippingPlanes
  try {
    renderer.clippingPlanes = [inactivePlane]
    renderer.render(new Scene(), camera)
    // The textured shell needs a second program for transparent atlas margins.
    assembly.display('ghost')
    try {
      await renderer.compileAsync(assembly.group, camera, scene)
    } finally {
      assembly.display('solid')
    }
    await renderer.compileAsync(assembly.group, camera, scene)
  } finally {
    renderer.clippingPlanes = previous
    renderer.shadowMap.needsUpdate = true
  }
}
