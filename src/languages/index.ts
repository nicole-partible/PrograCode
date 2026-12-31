import { c } from './c'
import { cpp } from './cpp'
import { csharp } from './csharp'
import { javascript } from './javascript'
import { java } from './java'
import { python } from './python'
import { sql } from './sql'
import { steady } from './steady'
import type { Language } from './types'

/** Every language the learner can pick, in the order they’re listed. */
export const languages: Language[] = [python, javascript, java, c, cpp, csharp, sql].map(steady)

export const languageById = (id: string | null) => languages.find((language) => language.id === id) ?? languages[0]!
