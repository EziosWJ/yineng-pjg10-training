try {
  await import('./devices/pjg-10/prepare.mjs')
} catch (error) {
  throw Error('pjg-10 资产生成失败 ' + error.message, { cause: error })
}
