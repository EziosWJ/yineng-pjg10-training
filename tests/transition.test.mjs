import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { loadAssembly, shellOpacity } from '../src/assembly.ts'
import { initialQuality, shellTransition, softwareRendering } from '../src/transition.ts'

test('软件渲染优先标准档，硬件优先均衡档，网址和用户选择可以覆盖默认值', () => {
  const context = (name) => ({
    getExtension: () => name && { UNMASKED_RENDERER_WEBGL: 0 },
    getParameter: () => name,
  })
  for (const name of ['ANGLE (SwiftShader Device)', 'mesa llvmpipe 64', 'Microsoft Basic Render Driver'])
    assert.equal(softwareRendering(context(name)), true)
  for (const name of [null, 'Intel Iris Xe Graphics', 'NVIDIA RTX'])
    assert.equal(softwareRendering(context(name)), false)
  assert.equal(initialQuality(true, null, null), 'standard')
  assert.equal(initialQuality(false, null, null), 'balanced')
  assert.equal(initialQuality(false, 'ultra', 'standard'), 'ultra')
  assert.equal(initialQuality(true, 'unrecognized', 'ultra'), 'ultra')
  assert.equal(initialQuality(true, null, 'invalid'), 'standard')
})

test('透视、去壳与实体互切时从当前透明度反转，结束或取消时恢复壳体和内部可见性', async () => {
  const assembly = await loadAssembly(new Response(readFileSync('public/generated/assembly.bin')))
  const fade = shellTransition(assembly)
  const shell = assembly.pieces.find((p) => p.item.layer === 'shell' && !p.mesh.material.transparent).mesh
  const inside = assembly.pieces.find((p) => p.item.layer === 'inside').mesh
  const opacity = () => shell.material.opacity
  const checkSolid = () => {
    assert.equal(shell.visible, true)
    assert.equal(inside.visible, false)
    assert.equal(shell.castShadow, true)
    assert.equal(shell.material.transparent, false)
    assert.equal(shell.material.depthWrite, true)
    assert.equal(opacity(), 1)
  }
  checkSolid()
  fade.change('hidden', 0, true)
  fade.advance(110, false)
  const midway = opacity()
  assert.ok(midway < 1 && midway > shellOpacity.ghost)
  assert.equal(inside.visible, true)
  assert.equal(shell.material.depthWrite, true)
  fade.change('solid', 110, true)
  fade.advance(110, false)
  assert.equal(opacity(), midway)
  fade.advance(190, false)
  assert.ok(opacity() > midway)
  fade.advance(450, false)
  checkSolid()
  fade.change('ghost', 600, true)
  fade.advance(1100, false)
  assert.equal(opacity(), shellOpacity.ghost)
  assert.equal(inside.visible, true)
  fade.change('hidden', 1110, true)
  fade.advance(1240, false)
  assert.ok(opacity() < shellOpacity.ghost && opacity() > 0)
  fade.advance(1500, false)
  assert.equal(shell.visible, false)
  assert.equal(inside.visible, true)
  fade.change('ghost', 1600, true)
  fade.advance(1680, false)
  assert.equal(shell.visible, true)
  assert.ok(opacity() > 0 && opacity() < shellOpacity.ghost)
  fade.change('solid', 1700, false)
  assert.equal(fade.advance(2100, false), false)
  checkSolid()
  fade.change('hidden', 2200, true)
  fade.advance(2201, true)
  assert.equal(fade.active, false)
  assert.equal(shell.visible, false)
  fade.change('solid', 2300, false)
  checkSolid()
})

test('预编译失败也会还原实体、裁切面和首帧阴影', async () => {
  const { prepareMaterials, inactivePlane } = await import('../src/precompile.ts')
  const planes = []
  const states = []
  const assembly = { group: {}, display: (mode) => states.push(mode) }
  const renderer = {
    clippingPlanes: planes,
    shadowMap: { needsUpdate: false },
    render() {
      assert.deepEqual(this.clippingPlanes, [inactivePlane])
    },
    async compileAsync(group) {
      assert.equal(group, assembly.group)
      throw Error('模拟预编译错误')
    },
  }
  await assert.rejects(prepareMaterials(renderer, {}, {}, assembly), /模拟预编译错误/)
  assert.deepEqual(states, ['ghost', 'solid'])
  assert.equal(renderer.clippingPlanes, planes)
  assert.equal(renderer.shadowMap.needsUpdate, true)
})
