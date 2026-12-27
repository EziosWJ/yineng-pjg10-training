import { shellOpacity, type Mode } from './assembly.ts'

export const qualityLevels = ['standard', 'balanced', 'ultra'] as const
export type Quality = (typeof qualityLevels)[number]

export function softwareRendering(gl: WebGLRenderingContext) {
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const name = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : ''
  return /swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(name)
}

export function initialQuality(software: boolean, query: string | null, saved: string | null): Quality {
  const valid = (value: string | null): value is Quality => qualityLevels.some((level) => level === value)
  if (valid(query)) return query
  if (valid(saved)) return saved
  return software ? 'standard' : 'balanced'
}

const modeLabel = { solid: '正在恢复实体', ghost: '正在切换透视', hidden: '正在隐藏外壳' }
type Shell = { display(mode: Mode): void; fadeShell(opacity: number): void }

// Keep the current opacity when the user changes direction mid-fade.
export function shellTransition(assembly: Shell) {
  let value = shellOpacity.solid
  let fade: { start: number; from: number; target: Mode } | undefined
  function settle(mode: Mode) {
    value = shellOpacity[mode]
    fade = undefined
    assembly.display(mode)
  }
  return {
    get active() {
      return !!fade
    },
    change(mode: Mode, now: number, animate: boolean) {
      if (!animate || value === shellOpacity[mode]) return settle(mode)
      if (!fade) assembly.display('ghost')
      fade = { start: now, from: value, target: mode }
    },
    advance(now: number, reduced: boolean) {
      if (!fade) return false
      const t = Math.max(0, (now - fade.start) / 320)
      if (t >= 1 || reduced) settle(fade.target)
      else {
        value = fade.from + (shellOpacity[fade.target] - fade.from) * t * t * (3 - 2 * t)
        assembly.fadeShell(value)
      }
      return true
    },
  }
}

export function viewTransition(
  canvas: HTMLCanvasElement,
  assembly: Shell,
  reduced: MediaQueryList,
  software: boolean,
) {
  const status = document.createElement('div')
  status.id = 'view-transition'
  status.setAttribute('role', 'status')
  status.hidden = true
  canvas.parentElement!.append(status)
  canvas.setAttribute('aria-busy', 'false')
  const shell = shellTransition(assembly)
  let phase: 'idle' | 'feedback' | 'render' | 'present' = 'idle'
  function begin(label: string) {
    if (phase === 'idle') phase = 'feedback'
    else if (phase === 'present') phase = 'render'
    status.textContent = label
    status.hidden = false
    canvas.setAttribute('aria-busy', 'true')
  }
  function clear() {
    phase = 'idle'
    status.hidden = true
    canvas.setAttribute('aria-busy', 'false')
  }
  return {
    begin,
    get pending() {
      return phase !== 'idle'
    },
    display(mode: Mode, instant: boolean) {
      if (instant) clear()
      else begin(modeLabel[mode])
      shell.change(mode, performance.now(), !instant && !software && !reduced.matches)
    },
    // Let the browser paint feedback before submitting the expensive WebGL frame.
    // A single render loop consumes the latest state, with no delayed commands to cancel.
    ready() {
      if (phase === 'feedback') {
        phase = 'render'
        return false
      }
      if (phase === 'present') clear()
      return true
    },
    advance: (now: number) => shell.advance(now, reduced.matches),
    drawn() {
      if (phase === 'render' && !shell.active) phase = 'present'
    },
    get fading() {
      return shell.active
    },
  }
}
