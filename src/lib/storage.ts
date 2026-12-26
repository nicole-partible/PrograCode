const PREFIX = 'progracode.'

/** Saves small settings in this browser. Private browsing can refuse, and the app works without it. */
export function save(key: string, value: string) {
  try {
    localStorage.setItem(PREFIX + key, value)
  } catch {
    // Nothing to do: it just won't be remembered next time.
  }
}

export function load(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key)
  } catch {
    return null
  }
}
