import { useEffect, useState, useSyncExternalStore } from 'react'
import { load, save } from './storage'

export type Look = 'day' | 'night'

const DARK = '(prefers-color-scheme: dark)'

function watchComputer(changed: () => void) {
  const query = matchMedia(DARK)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

const savedLook = (): Look | null => {
  const saved = load('look')
  return saved === 'day' || saved === 'night' ? saved : null
}

/** Day or night: what the learner picked, or what their computer uses until they pick. */
export function useLook(): [Look, (look: Look) => void] {
  const [picked, setPicked] = useState(savedLook)
  const isDark = useSyncExternalStore(watchComputer, () => matchMedia(DARK).matches)
  const look = picked ?? (isDark ? 'night' : 'day')

  // index.html sets this too, before anything is drawn.
  useEffect(() => {
    document.documentElement.dataset.look = look
  }, [look])

  return [
    look,
    (next) => {
      setPicked(next)
      save('look', next)
    },
  ]
}
