import { parse } from 'acorn-loose'
import type { Statement } from '../clike/ast'
import { explainProgram } from '../clike/explain'

export const read = (source: string) =>
  parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowAwaitOutsideFunction: true }).body as unknown as Statement[]

export const explain = (source: string) => explainProgram(read(source), source, { id: 'javascript', name: 'JavaScript' })
