const splash = document.querySelector<HTMLElement>('#loading')!
const message = splash.querySelector('strong')!
const retry = splash.querySelector('button')!
const header = document.querySelector('header')!
const main = document.querySelector('main')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const started = performance.now()
const minDisplay = 1800
let failed = false

retry.onclick = () => location.reload()
const slow = setTimeout(() => {
  // Loading can still succeed, even on a slow graphics adapter.
  retry.hidden = false
}, 25000)

function fail(reason: string) {
  if (failed) return
  failed = true
  clearTimeout(slow)
  header.inert = main.inert = true
  document.querySelector<HTMLDialogElement>('dialog[open]')?.close()
  splash.hidden = retry.hidden = false
  splash.dataset.stage = 'error'
  message.textContent = reason
  retry.focus()
}

document.querySelector('#viewport')!.addEventListener('webglcontextlost', () => {
  fail('三维视图已中断，请重新加载。若问题持续，请检查显卡和硬件加速设置。')
})

function nextPaint() {
  return new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
}

async function stage(name: string, label: string) {
  if (failed) throw Error('三维视图已中断')
  splash.dataset.stage = name
  message.textContent = label
  await nextPaint()
}

async function boot() {
  const { run } = await import('@device')
  await run(stage)
  await stage('ready', '模型已就绪')
  clearTimeout(slow)
  retry.hidden = true
  if (!reduced.matches) {
    const remaining = minDisplay - (performance.now() - started)
    if (remaining > 0) await new Promise((done) => setTimeout(done, remaining))
    if (failed) return
    await splash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in-out' }).finished
  }
  if (failed) return
  splash.hidden = true
  header.inert = main.inert = false
  performance.mark('viewer-interactive')
}

const authorizationDeadline = new Date(2027, 6, 1)
const expiryDialog = document.querySelector<HTMLDialogElement>('#authorization-expired')!
const nativeHost = window as Window & {
  runtime?: { Quit?: () => void }
  Capacitor?: { Plugins?: { Authorization?: { closeApp: () => Promise<void> } } }
}

function checkAuthorization() {
  if (new Date() < authorizationDeadline) return true

  failed = true
  clearTimeout(slow)
  clearInterval(authorizationCheck)
  header.inert = main.inert = true
  expiryDialog.addEventListener('cancel', (event) => event.preventDefault())
  expiryDialog.showModal()

  setTimeout(() => {
    expiryDialog.querySelector('p')!.textContent = '授权已到期，系统已停止使用。'
    if (nativeHost.runtime?.Quit) nativeHost.runtime.Quit()
    else if (nativeHost.Capacitor?.Plugins?.Authorization) {
      void nativeHost.Capacitor.Plugins.Authorization.closeApp().catch(console.error)
    } else window.close()
  }, 15000)

  return false
}

const authorizationCheck = setInterval(checkAuthorization, 1000)
if (checkAuthorization()) boot().catch((error) => {
  console.error(error)
  if (failed) return
  if (/webgl/i.test(String(error))) fail('无法启动三维视图，请启用硬件加速并使用支持 WebGL 2 的浏览器。')
  else if (splash.dataset.stage === 'assembly') fail('模型装配失败，请确认使用完整的同一版本资源后重试。')
  else fail('资源加载失败，请检查网络连接或安装包是否完整，然后重试。')
})
