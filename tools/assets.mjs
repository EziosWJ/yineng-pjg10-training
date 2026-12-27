import { selectDevice } from './device.mjs'

const target = selectDevice()
if (target.prepare) await import(target.prepare)
else console.log(target.id + ' 使用内置几何，无需生成装配包')
