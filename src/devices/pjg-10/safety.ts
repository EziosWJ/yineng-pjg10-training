import type { Motion } from '../../motion.ts'

// The incoming supply is a separate training scenario. A closed breaker or visible
// path is not evidence of voltage on the incoming terminals.
export function riskDetail(m: Motion, incoming: boolean) {
  if (!m.door) return ''
  const low = m.secondaryPower === '已上电'
  if (incoming) return low ? '柜门开启，高压进线与低压回路均带电' : '柜门开启，高压进线带电'
  if (low) return '柜门开启，低压回路已通电'
  if (m.coreTarget > m.core) return '柜门开启，正在推进小车'
  if (m.coreTarget < m.core) return '柜门开启，小车正在退出'
  return m.core ? '柜门开启，小车未退至隔离位' : ''
}

export function mountSafety(m: Motion) {
  const banner = document.getElementById('safety-warning')!
  const detail = document.getElementById('risk-detail')!
  const level = document.getElementById('risk-level')!
  const demo = document.getElementById('incoming-demo')!
  const incoming = document.getElementById('incoming-live') as HTMLInputElement

  let previous = ''
  function sync(teaching: boolean) {
    const hidden = teaching || m.door !== 1 || m.target !== 1
    if (demo.hidden !== hidden) demo.hidden = hidden
    if (incoming.checked && (teaching || !m.door)) incoming.checked = false
    const text = teaching ? '' : riskDetail(m, incoming.checked)
    if (previous === text) return
    previous = text
    banner.setAttribute('aria-hidden', String(!text))
    if (!text) return
    detail.textContent = text
    level.textContent = incoming.checked ? '危险' : '警告'
    banner.classList.toggle('danger', incoming.checked)
  }
  return {
    sync,
    reset() {
      incoming.checked = false
    },
  }
}
