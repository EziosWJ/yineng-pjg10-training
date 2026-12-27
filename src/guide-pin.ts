import { Vector3, type Camera } from 'three'
import type { Piece } from './assembly'

export function placePin(
  pin: HTMLElement,
  canvas: HTMLCanvasElement,
  camera: Camera,
  pieces: Piece[],
  parts: string[],
  pick: (event: MouseEvent) => Piece | undefined,
) {
  pin.hidden = true
  const rect = canvas.getBoundingClientRect()
  const p = new Vector3()
  const hits = pieces.filter((piece) => parts.includes(piece.item.part))
  // A bounding-box center can land in a hole or behind another part.
  for (const [u, v] of [
    [0.5, 0.5],
    [0.25, 0.5],
    [0.75, 0.5],
    [0.5, 0.25],
    [0.5, 0.75],
    [0.25, 0.25],
    [0.75, 0.75],
  ]) {
    for (const piece of hits) {
      piece.bounds.getCenter(p).applyMatrix4(piece.mesh.matrixWorld).project(camera)
      if (p.z < -1 || p.z > 1) continue
      if (u !== 0.5 || v !== 0.5) {
        const box = piece.bounds
          .clone()
          .applyMatrix4(piece.mesh.matrixWorld)
          .applyMatrix4(camera.matrixWorldInverse)
          .applyMatrix4(camera.projectionMatrix)
        p.x = box.min.x + u * (box.max.x - box.min.x)
        p.y = box.min.y + v * (box.max.y - box.min.y)
      }
      const x = ((1 + p.x) * rect.width) / 2,
        y = ((1 - p.y) * rect.height) / 2
      if (x < 24 || x > rect.width - 24 || y < 90 || y > rect.height - 24) continue
      const clientX = x + rect.left,
        clientY = y + rect.top
      if (document.elementFromPoint(clientX, clientY) !== canvas) continue
      if (!parts.includes(pick(new MouseEvent('mousemove', { clientX, clientY }))?.item.part ?? '')) continue
      pin.style.left = x + 'px'
      pin.style.top = y + 'px'
      pin.hidden = false
      return
    }
  }
}
