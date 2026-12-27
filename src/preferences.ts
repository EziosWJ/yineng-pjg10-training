export function readPreference(key: string): string | null {
  try {
    return localStorage.getItem('yineng.' + key)
  } catch {
    return null
  }
}

export function booleanPreference(key: string, fallback: boolean) {
  const value = readPreference(key)
  return value === 'true' ? true : value === 'false' ? false : fallback
}

export function savePreference(key: string, value: string | boolean) {
  try {
    localStorage.setItem('yineng.' + key, String(value))
  } catch {
    // The controls still work for this session if storage is unavailable.
  }
}
