import type { Camera } from 'three'
import type { Piece } from './assembly'

/** Find a visible point, then let the test use real pointer input. */
export function pickingProbe(
  canvas: HTMLCanvasElement,
  camera: Camera,
  targets: readonly Piece[],
  pick: (event: MouseEvent) => Piece | undefined,
) {
  const hit = (x: number, y: number) =>
    pick(new MouseEvent('mousemove', { clientX: x, clientY: y }))?.item.part
  return {
    hit,
    screenPoint(part: string) {
      const rect = canvas.getBoundingClientRect()
      for (const piece of targets) {
        if (piece.item.part !== part) continue
        const center = piece.bounds.getCenter(camera.position.clone())
        const pos = center.applyMatrix4(piece.mesh.matrixWorld).project(camera)
        const x = rect.left + ((1 + pos.x) * rect.width) / 2
        const y = rect.top + ((1 - pos.y) * rect.height) / 2
        if (hit(x, y) === part && document.elementFromPoint(x, y) === canvas) return [x, y]
      }
      throw Error('No visible target ' + part)
    },
  }
}
