import type { Language } from './types'

/**
 * Half-typed code can still surprise the code that reads it. When that happens, the page goes
 * without an explanation until the next key, instead of disappearing.
 */
export function steady(language: Language): Language {
  const attempt = <T>(work: () => T, otherwise: T): T => {
    try {
      return work()
    } catch (error) {
      console.error(`PrograCode couldn’t read this ${language.name} code.`, error)
      return otherwise
    }
  }
  return {
    ...language,
    explain: (source) => attempt(() => language.explain(source), []),
    check: (source) => attempt(() => language.check(source), []),
    detectShape: (lines, index) => attempt(() => language.detectShape(lines, index), null),
  }
}
