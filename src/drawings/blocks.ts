import { split } from './words'

/* Which lines are inside which. Lines are counted from 0. */

export const indentOf = (line: string) => /^\s*/.exec(line)![0].length

/** Lines that only close a block, or open one that belongs to the line above. */
const isBare = (line: string) => /^[\s{}]*$/.test(line) || /^\s*(public|private|protected)\s*:/.test(line)

/** The lines that a line is inside of, from the nearest one outwards. */
export function* around(lines: string[], here: number): Generator<number> {
  let indent = indentOf(lines[here] ?? '')
  for (let index = here - 1; index >= 0 && indent > 0; index--) {
    const line = lines[index]!
    if (indentOf(line) >= indent || isBare(line)) continue
    indent = indentOf(line)
    yield index
  }
}

/** The lines above that were certainly passed on the way here: the ones beside it, and the ones it’s inside of. */
export function* leadingTo(lines: string[], here: number): Generator<number> {
  let indent = indentOf(lines[here] ?? '')
  for (let index = here - 1; index >= 0; index--) {
    const line = lines[index]!
    if (indentOf(line) > indent || isBare(line)) continue
    indent = indentOf(line)
    yield index
  }
}

const NO_COMMAND = /^(?:\}\s*)?(?:if|else|elif|for|foreach|while|do|switch|match|case|default|catch|except|try|finally|with|using|lock|return|new|await|throw|yield)\b/
const WORD = '[\\w$<>,[\\]?*&:~]+[\\s*&]+'
const COMMANDS = [
  /^(?:async\s+)?def\s+\w+\s*\((.*)\)/,
  /\bfunction\b\s*\*?\s*[\w$]*\s*\(([^()]*)\)/,
  /\(([^()]*)\)\s*(?:=>|->)|(?<![\w$.])([\w$]+)(?:\s*=>|\s+->\s)/,
  new RegExp(`^(?:${WORD})*[\\w$#~:]+\\s*\\(([^()]*)\\)\\s*(?:const|override|noexcept|(?:throws|where|:)[^{]*)?\\{`),
  // The brace can be on the line below.
  new RegExp(`^(?:${WORD})+[\\w$~:]+\\s*\\(([^()]*)\\)\\s*(?:const|override|throws[^{;]*)?$`),
]

/** What goes into the command that a line makes, as it’s written in the brackets. `null` if it doesn’t make one. */
export function inputsIn(line: string): string | null {
  const text = line.trim()
  if (NO_COMMAND.test(text)) return null
  for (const command of COMMANDS) {
    const found = command.exec(text)
    if (found) return found[1] ?? found[2] ?? ''
  }
  return null
}

export interface Input {
  name: string
  /** Empty if the code doesn’t say. */
  type: string
}

/** `int width`, `width: int` and `width = 4` all have the name `width`. */
export function inputsOf(inputs: string): Input[] {
  return split(inputs).flatMap((input) => {
    const bare = split(input, '=')[0] ?? ''
    const [, first, hint] = /^\**(\w+)\s*:\s*(.+)$/.exec(bare) ?? []
    if (first) return [{ name: first, type: hint! }]
    const [, type, name, places = ''] = /^(.*?)([\w$]+)(\[\w*\])?$/.exec(bare) ?? []
    // Python’s `self` isn’t something you put in.
    return name && !/^(void|self|cls)$/.test(name) ? [{ name, type: `${type}${places}`.trim() }] : []
  })
}

/** What goes into the commands that a line is part of, itself included. `null` outside of any command. */
export function inputsAround(lines: string[], here: number): Input[] | null {
  const all = [here, ...around(lines, here)].map((index) => inputsIn(lines[index] ?? '')).filter((inputs) => inputs !== null)
  return all.length ? all.flatMap(inputsOf) : null
}

const isLoop = (line: string) => /^\s*(for|foreach|while|do)\b/.test(line)

/** The lines of a block, from the one that starts it. */
function blockAt(lines: string[], first: number): string[] {
  const end = lines.findIndex((line, index) => index > first && !!line.trim() && line.trim() !== '{' && indentOf(line) <= indentOf(lines[first]!))
  return lines.slice(first, end < 0 ? undefined : end)
}

/** All of the loop that comes just before a line, if there’s one between it and `above`. */
export const loopsBetween = (lines: string[], above: number, here: number): string[] =>
  lines.flatMap((line, index) => (index >= above && index < here && isLoop(line) && index + blockAt(lines, index).length <= here ? blockAt(lines, index) : []))

/** The widest loop that a line is in. */
export function loopAround(lines: string[], here: number): string[] {
  let first = -1
  for (const index of around(lines, here)) {
    if (inputsIn(lines[index]!) !== null) break
    if (isLoop(lines[index]!)) first = index
  }
  return first < 0 ? [] : blockAt(lines, first)
}
