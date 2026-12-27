import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { load, save } from './storage'

const page = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8')
const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!

/** Runs the script at the top of the page, the way a browser would. */
function openPage({ saved = {} as Record<string, string>, isDark = false, isRefused = false }) {
  const root = { dataset: {} as { look?: string } }
  const storage = {
    getItem: (key: string) => {
      if (isRefused) throw new Error('refused')
      return saved[key] ?? null
    },
    setItem: (key: string, value: string) => void (saved[key] = value),
  }
  new Function('localStorage', 'matchMedia', 'document', script)(storage, () => ({ matches: isDark }), { documentElement: root })
  return { look: root.dataset.look, storage }
}

describe('the look of the page before anything is drawn', () => {
  it('follows the computer until one is picked', () => {
    expect(openPage({ isDark: false }).look).toBe('day')
    expect(openPage({ isDark: true }).look).toBe('night')
    expect(openPage({ isDark: true, isRefused: true }).look).toBe('night')
  })

  it('is the one the learner picked, saved the way the app saves it', () => {
    const saved = {}
    vi.stubGlobal('localStorage', openPage({ saved }).storage)
    save('look', 'night')
    expect(load('look')).toBe('night')
    expect(openPage({ saved, isDark: false }).look).toBe('night')
    save('look', 'day')
    expect(openPage({ saved, isDark: true }).look).toBe('day')
    vi.unstubAllGlobals()
  })
})
