import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createServer as createViteServer } from 'vite'

if (process.env.YINENG_DEVICE && process.env.YINENG_DEVICE !== 'pjg-10')
  throw Error('verify 验证 PJG，仅支持 pjg-10')
const suite = process.argv[2] ?? 'quick'
if (!['quick', 'browser', 'release'].includes(suite))
  throw Error('Usage: npm run verify -- [quick|browser|release]')

mkdirSync('.visual', { recursive: true })
const dir = mkdtempSync('.visual/verify-' + suite + '-')
console.log('Verification output:', dir)
const report = {
  suite,
  started: new Date().toISOString(),
  node: process.version,
  system: process.platform + '/' + process.arch,
  steps: [],
}
function save() {
  writeFileSync(dir + '/report.json', JSON.stringify(report, null, 2) + '\n')
}

const env = { ...process.env }
for (const key of [
  'CHROME_CHANNEL',
  'INTERACTION_ONLY',
  'VIEWER_URL',
  'VIEWER_QUERY',
  'VIEWER_DIST',
  'CHAPTERS',
  'STEPS',
  'GUIDE_COMPACT',
  'QUALITY',
  'TEACHING_DPR',
])
  delete env[key]
async function run(name, args, variables = {}) {
  console.log('▶', name)
  const step = { name, args, started: new Date().toISOString() }
  report.steps.push(step)
  save()
  const child = spawn(process.execPath, args, { env: { ...env, SHOTS: dir + '/' + name, ...variables } })
  for (const channel of ['stdout', 'stderr']) {
    child[channel].on('data', (chunk) => {
      process[channel].write(chunk)
      appendFileSync(dir + '/' + name + '.log', chunk)
    })
  }
  step.exit = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  if (step.exit !== 0) throw Error(name + ' failed, see ' + dir)
}

try {
  if (process.env.npm_execpath == null) throw Error('Run via npm run verify')
  report.revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  report.dirty = Boolean(execFileSync('git', ['status', '--porcelain', '--', '.']).length)
  const release = suite === 'release'
  const prepare = release ? 'build' : 'assets'
  await run(prepare, [process.env.npm_execpath, 'run', prepare])
  const { sha256, calibrationSha256, inputs } = JSON.parse(readFileSync('reports/bindings.json'))
  report.model = { sha256, calibrationSha256, inputs }
  if (!release) await run('types', ['node_modules/typescript/bin/tsc', '--noEmit'])
  await run('tests', [process.env.npm_execpath, 'test'])

  if (suite === 'browser') {
    // Bind an ephemeral port inside this worktree. Never attach to another tree's Vite process.
    const vite = await createViteServer({ server: { middlewareMode: true, hmr: false } })
    const server = createServer(vite.middlewares)
    try {
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      report.url = 'http://127.0.0.1:' + server.address().port + '/'
      env.VIEWER_URL = report.url
      await run('manual-tools', ['tests/manual-tools-browser.mjs'])
      await run('frames', ['tests/teaching-frames.mjs'], { STEPS: '01.1,04A.2,04B.3,07.1' })
      await run('guide', ['tests/door-guide-browser.mjs'], { GUIDE_RENDER: '1' })
      await run('course-content', ['tests/course-content-browser.mjs'])
      await run('practice', ['tests/lesson-practice-browser.mjs'])
    } finally {
      server.close()
      await vite.close()
    }
  }
  if (release) {
    await run('workspace', ['tests/workspace-browser.mjs'], { VIEWER_QUERY: '?verify=lesson' })
    await run('teaching', ['tests/teaching-browser.mjs'])
    await run('crank', ['tests/crank-browser.mjs'])
  }
  report.passed = true
} catch (error) {
  report.passed = false
  report.error = String(error)
  throw error
} finally {
  report.finished = new Date().toISOString()
  save()
  console.log('Verification report:', dir + '/report.json')
}
