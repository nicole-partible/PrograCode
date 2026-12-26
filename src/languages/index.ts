import { python } from './python'
import type { Language } from './types'

/** Every language the learner can pick, in the order they’re listed. */
export const languages: Language[] = [python]

export const languageById = (id: string | null) => languages.find((language) => language.id === id) ?? python
