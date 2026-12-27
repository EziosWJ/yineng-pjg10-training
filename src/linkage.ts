// YZ coordinates in metres in the isolated position. X is the common axis.
// Both sides have the same four pin centres.
import { Vector2 } from 'three'
const pivot = new Vector2(0.525654, -0.097002)
const input = new Vector2(0.475103, -0.034998)
const output = new Vector2(0.455813, -0.136011)
const top = new Vector2(0.919812, -0.135002)
const slide = new Vector2(0.473654, 0.179998)
const angle = (p: Vector2, q: Vector2) => Math.atan2(q.y - p.y, q.x - p.x)
const length = top.distanceTo(output)
const reach = slide.distanceTo(input)
export const rockerAxis = [0, pivot.x, pivot.y]

export function solveShutter(rise: number, travel: number = 0) {
  // Intersect the rocker circle with the upper tie-rod circle. Choose the
  // assembly branch passing through the measured rest position.
  const end = top.clone()
  end.x += rise
  const d = end.distanceTo(pivot),
    r = output.distanceTo(pivot)
  const turn =
    angle(pivot, end) - Math.acos((d * d + r * r - length * length) / (2 * d * r)) - angle(pivot, output)
  const out = output.clone().rotateAround(pivot, turn)
  const pin = input.clone().rotateAround(pivot, turn)
  const bar = new Vector2(slide.x, slide.y + travel)
  const rigidTravel = pin.y + Math.sqrt(reach * reach - (pin.x - slide.x) ** 2) - slide.y
  // A rigid 215 mm link cannot close at the specified -160/+120 end stops.
  // Illustrate the missing sliding travel in the straight section, never at a bore.
  const slip = bar.distanceTo(pin) - reach
  const axis = slide.clone().sub(input).normalize()
  return {
    turn,
    upper: angle(out, end) - angle(output, top),
    lower: angle(pin, bar) - angle(input, slide),
    rigidTravel,
    slip: axis.multiplyScalar(slip),
    upperOrigin: [0, output.x, output.y],
    lowerOrigin: [0, input.x, input.y],
  }
}
