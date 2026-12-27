import { Box3, CanvasTexture, Mesh, MeshPhysicalMaterial, SRGBColorSpace, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const rows = [
  ['7', '8', '9', '', '↑', ''],
  ['4', '5', '6', '←', 'OK', '→'],
  ['1', '2', '3', '', '↓', ''],
  ['DEL', '0', '•', 'ENT', 'ESC', 'Ctrl'],
]

function legends() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 6 * 128
  canvas.height = 4 * 128
  const ctx = canvas.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  rows.forEach((row, r) =>
    row.forEach((label, c) => {
      const x = c * 128,
        y = r * 128
      ctx.fillStyle = '#393835'
      ctx.fillRect(x, y, 128, 128)
      ctx.fillStyle = '#edece6'
      ctx.beginPath()
      ctx.roundRect(x + 5, y + 5, 118, 118, 10)
      ctx.fill()
      ctx.fillStyle = '#111317'
      ctx.font = 'bold ' + (label.length > 1 ? 47 : 76) + 'px sans-serif'
      ctx.fillText(label, x + 64, y + 67, 100)
    }),
  )
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function keypadMesh(seat: Box3) {
  const center = seat.getCenter(new Vector3())
  const keys = rows.flatMap((row, r) =>
    row.flatMap((label, c) => {
      if (!label) return []
      const key = new RoundedBoxGeometry(0.018, 0.018, 0.0024, 2, 0.001)
      const pos = key.getAttribute('position'),
        uv = key.getAttribute('uv')
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (c + 0.5 + pos.getX(i) / 0.0182) / 6, 1 - (r + 0.5 - pos.getY(i) / 0.0182) / 4)
      }
      return [key.translate(center.x + (c - 2.5) * 0.022, center.y + (1.5 - r) * 0.022, seat.max.z + 0.001)]
    }),
  )
  const geometry = mergeGeometries(keys)
  geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i))
  geometry.computeBoundingBox()
  return new Mesh(
    geometry,
    new MeshPhysicalMaterial({ map: legends(), metalness: 0.45, roughness: 0.43, clipShadows: true }),
  )
}
