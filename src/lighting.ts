export type LightingPreset = 'studio' | 'morning' | 'industrial' | 'dusk' | 'night'
type Beam = { color: number; intensity: number; dir: [number, number, number] }

export interface LightRig {
  envIntensity: number
  exposure: number
  key: Beam
  rim: Beam
  fill: Beam
  hemi: { sky: number; ground: number; intensity: number }
  opening: number
  shadow: number
  // Linear intensities for light through the windows and the 6 m grid of high bays.
  workshop: { window: number; daylight: number; floor: number; sun: number; lamps: number }
}

export const rigs: Record<LightingPreset, LightRig> = {
  studio: {
    envIntensity: 0.94,
    exposure: 1.05,
    key: { color: 0xfff3e7, intensity: 2.05, dir: [-3.6, 4.6, 4.8] },
    rim: { color: 0xb0dfff, intensity: 1.95, dir: [2.1, 2.4, -5] },
    fill: { color: 0xc4dfff, intensity: 0.36, dir: [4.2, 0.8, 2.5] },
    hemi: { sky: 0xecf6ff, ground: 0x364456, intensity: 0.14 },
    opening: 0.27,
    shadow: 0.24,
    workshop: { window: 0xa7c8e9, daylight: 0.72, floor: 0x798da4, sun: 0, lamps: 0.8 },
  },
  morning: {
    envIntensity: 0.71,
    exposure: 1.06,
    key: { color: 0xffce8b, intensity: 3.5, dir: [-5, 2.28, 2.25] },
    rim: { color: 0xa2d8ff, intensity: 1.33, dir: [3.5, 3.4, -3] },
    fill: { color: 0xcbe7ff, intensity: 0.5, dir: [2.8, 1.2, 4] },
    hemi: { sky: 0xb6dfff, ground: 0x46404b, intensity: 0.26 },
    opening: 0.31,
    shadow: 0.51,
    workshop: { window: 0xffe2b0, daylight: 2.2, floor: 0x96adc2, sun: 2.45, lamps: 0.12 },
  },
  // Keep the original industrial ID for saved preferences.
  industrial: {
    envIntensity: 0.65,
    exposure: 1.03,
    key: { color: 0xfffaf0, intensity: 2.35, dir: [1.1, 6, 1.6] },
    rim: { color: 0xe1f3ff, intensity: 0.76, dir: [-2.3, 3, -4] },
    fill: { color: 0xdcefff, intensity: 0.64, dir: [-4, 1.1, 3] },
    hemi: { sky: 0xcde6ff, ground: 0x464342, intensity: 0.24 },
    opening: 0.46,
    shadow: 0.44,
    workshop: { window: 0xb9deff, daylight: 2.35, floor: 0xc0d0da, sun: 0.95, lamps: 0.09 },
  },
  dusk: {
    envIntensity: 0.6,
    exposure: 1.03,
    key: { color: 0xff994f, intensity: 2.65, dir: [5, 0.91, -2.6] },
    rim: { color: 0x9aabff, intensity: 1.46, dir: [-4, 2.6, -3] },
    fill: { color: 0xffe6dc, intensity: 1.24, dir: [-2.6, 2.9, 4.5] },
    hemi: { sky: 0xb3c3ff, ground: 0x522f3a, intensity: 0.21 },
    opening: 0.4,
    shadow: 0.55,
    workshop: { window: 0xff934d, daylight: 1.65, floor: 0x726384, sun: 2.35, lamps: 0.28 },
  },
  night: {
    envIntensity: 0.88,
    exposure: 1.04,
    key: { color: 0xddf4ff, intensity: 3.25, dir: [0.85, 5.6, 2.45] },
    rim: { color: 0x65caff, intensity: 2.35, dir: [3.8, 1.9, -4] },
    fill: { color: 0xffcca1, intensity: 0.93, dir: [-4, 1.1, 2.8] },
    hemi: { sky: 0x659fff, ground: 0x21274c, intensity: 0.19 },
    opening: 0.42,
    shadow: 0.6,
    workshop: { window: 0x234986, daylight: 0.58, floor: 0x293f60, sun: 0, lamps: 0.86 },
  },
}

export function isLightingPreset(value: string | null): value is LightingPreset {
  return value !== null && Object.hasOwn(rigs, value)
}
