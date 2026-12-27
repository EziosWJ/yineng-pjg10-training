import { mkdirSync, mkdtempSync } from 'node:fs'
import { basename } from 'node:path'

export function viewerUrl(query = '') {
  const url = new URL(process.env.VIEWER_URL || 'http://127.0.0.1:4182/')
  for (const [key, value] of new URLSearchParams(query)) url.searchParams.set(key, value)
  return url.href
}

export function shotDir() {
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true })
    return process.env.SHOTS
  }
  mkdirSync('.visual', { recursive: true })
  const dir = mkdtempSync('.visual/' + basename(process.argv[1], '.mjs') + '-')
  console.log('Screenshots:', dir)
  return dir
}
