import { readGlb } from '../../model.mjs'

const v2 = '0e06698707405030adda16456bbc3dfff10459a0cac29bfbb5321a7d63becb38'
export const legacy = 'cf8aa99085deb68f00ec7ace4e9232837bd555bb7bf4b19ef89452ba07395bee'
export function readModel(path = 'model_v2.glb', expected = v2) {
  return readGlb(path, expected)
}
