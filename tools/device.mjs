// Select once per process. Vite and the asset compiler must agree on the same target.
const devices = new Map([
  [
    'pjg-10',
    {
      entry: 'src/devices/pjg-10/main.ts',
      outDir: 'dist',
      publicDir: 'public',
      inputs:
        /^(?:model(?:_v2)?\.glb|assets\/(?:materials\.json|motion\.json|plates\.(?:json|webp))|reports\/model-v2-baseline\.csv|tools\/(?:prepare|model|assembly-pack|encode|smooth|devices\/pjg-10\/[\w-]+)\.mjs)$/,
      prepare: './prepare.mjs',
    },
  ],
])

export function selectDevice(id = process.env.YINENG_DEVICE ?? 'pjg-10') {
  const config = devices.get(id)
  if (!config) throw Error('未知设备 ' + id + '，可选 ' + [...devices.keys()].join('、'))
  return { id, ...config }
}
