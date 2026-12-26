import { Facet } from '@codemirror/state'
import { python } from '../languages/python'
import type { Language } from '../languages/types'

/** The language being written, so every part of the editor can ask it. */
export const languageOf = Facet.define<Language, Language>({ combine: (values) => values[0] ?? python })
