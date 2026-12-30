import { isName, isNumber, isText, split } from './words'

/** What can be told about a program without running it. */
export interface Facts {
  /** What a name holds, if it’s given a plain value once and no other line could change it. Otherwise empty. */
  value: (name: string) => string
  /** The things in a list, on the same terms. */
  items: (name: string) => string[] | null
  /** What the cases of a `switch` look for. */
  cases: string[]
  /** Whether a name holds a table that’s looked up by word, and not a list. */
  isTable: (name: string) => boolean
  /** What goes in the brackets where the program makes a command. `null` if it doesn’t make that one. */
  inputs: (command: string) => string | null
  /** The first place that runs a command, such as `greet("Ana")`. */
  callOf: (command: string) => string | null
  /** The class this line is in. */
  owner: string
}

const indentOf = (line: string) => /^\s*/.exec(line)![0].length

/** The lines that a line is inside of, from the nearest one outwards. */
function* around(lines: string[], here: number): Generator<string> {
  let indent = indentOf(lines[here] ?? '')
  for (let index = here - 1; index >= 0 && indent > 0; index--) {
    const line = lines[index]!
    // A brace on its own belongs to the line above it.
    if (indentOf(line) >= indent || !line.trim() || line.trim() === '{' || /^\s*(public|private|protected)\s*:/.test(line)) continue
    indent = indentOf(line)
    yield line.trim()
  }
}

const CLASS = /^(?:(?:export|default|public|private|protected|internal|abstract|final|static|sealed|partial)\s+)*(?:class|struct|interface|record)\s+([\w$]+)/

export function classAround(lines: string[], here: number): string {
  for (const line of around(lines, here)) {
    const name = CLASS.exec(line)?.[1]
    if (name) return name
  }
  return ''
}

/** Whether `break` leaves a `switch` here, and not a loop. */
export function isInSwitch(lines: string[], here: number): boolean {
  for (const line of around(lines, here)) {
    if (/^(case|default|switch)\b/.test(line)) return true
    if (/^(for|foreach|while|do)\b/.test(line)) return false
  }
  return false
}

export function factsAt(lines: string[], here: number): Facts {
  const bare = lines.map((line) => line.replace(/\s*(#(?!include)|\/\/).*$/, '').replace(/\bstd::/g, ''))
  const given = (name: string) => {
    if (!isName(name)) return ''
    const word = `(?<![\\w$.])${name.replace(/[$.]/g, '\\$&')}(?![\\w$])`
    const gives = new RegExp(`^\\s*(?:[\\w<>,[\\]]+\\s+)*\\*?${word}(?:\\[\\w*\\])?\\s*=(?!=)\\s*(.+?)\\s*;?\\s*$`)
    const changes = new RegExp(
      [
        `${word}(?:\\[[^\\]]*\\])?\\s*(?:[-+*/%]{0,2}=(?!=)|\\+\\+|--)`,
        `(?:\\+\\+|--|>>\\s*|&\\s*|(?:fgets|getline)\\(.*)${word}`,
        `${word}\\.\\w+\\(`,
        `\\bfor(?:each)?\\b.*${word}\\s*(?:in\\b|of\\b|:)`,
        // The way into a function: `def f(name)`, or a type in front of it.
        `\\b(?:def|function)\\b.*${word}`,
        `\\([^)]*[\\w>\\]]\\s+&?${word}[^)]*\\)\\s*\\{`,
      ].join('|'),
    )
    let value = ''
    for (const [index, line] of bare.entries()) {
      if (index === here) continue
      const found = gives.exec(line)?.[1]
      if (found && !value && index < here) value = found
      else if (found || changes.test(line)) return ''
    }
    return value
  }

  /** The way into a command, where the program makes it. */
  const makes = (command: string) => {
    const word = command.replace(/\$/g, '\\$&')
    return new RegExp(
      [
        `^\\s*(?:(?:async\\s+)?(?:def|function)\\s+|(?!(?:return|new|else|throw|await|yield)\\b)(?:[\\w<>,[\\]]+[\\s*&]+)+)${word}\\s*\\(([^)]*)\\)`,
        `^\\s*(?:const|let|var)\\s+${word}\\s*=\\s*(?:async\\s*)?(?:function\\s*)?\\(?([^()=]*)\\)?\\s*(?:=>|\\{)`,
        // In a class, JavaScript and constructors have no word in front.
        `^\\s*${word}\\s*\\(([^)]*)\\)\\s*(?:\\{|:.*[{}]$)`,
      ].join('|'),
    )
  }

  return {
    value: (name) => {
      const value = given(name)
      return isNumber(value) || isText(value) || /^(true|false)$/i.test(value) ? value : ''
    },
    items: (name) => {
      const inside = /^(?:new\s[\w\s<>,[\]]*(?:\(\s*\)\s*)?)?(?:\[(.*)\]|\{(.*)\})$/.exec(given(name))
      const items = inside && split(inside[1] ?? inside[2] ?? '')
      return items && !items.some((item) => split(item, ':').length > 1) ? items : null
    },
    cases: casesOf(bare, here),
    isTable: (name) => {
      if (!isName(name)) return false
      const word = name.replace(/[$.]/g, '\\$&')
      const made = new RegExp(`^\\s*(?:(?:let|const|var)\\s+)?${word}\\s*=\\s*(?:\\{|dict\\()|\\b(?:map|Map|HashMap|Dictionary)\\b.*(?<![\\w$.])${word}(?![\\w$])|\\bvar\\s+${word}\\s*=\\s*new\\s+(?:HashMap|Dictionary)\\b`)
      return bare.some((line) => made.test(line))
    },
    inputs: (command) => {
      if (!/^[\w$]+$/.test(command)) return null
      const made = makes(command)
      for (const [index, line] of bare.entries()) {
        const found = index === here ? null : made.exec(line)
        if (found) return (found[1] ?? found[2] ?? found[3] ?? '').trim()
      }
      return null
    },
    callOf: (command) => {
      if (!/^[\w$]+$/.test(command)) return null
      const made = makes(command)
      const calls = new RegExp(`(?:\\bnew\\s+)?(?<![\\w$.])(?:[\\w$]+(?:\\.|->))*${command.replace(/\$/g, '\\$&')}\\((?:[^()"']|"[^"]*"|'[^']*')*\\)`)
      const named = new RegExp(`^\\s*(${command.replace(/\$/g, '\\$&')}\\s+\\w+\\([^()]*\\))\\s*;`)
      for (const [index, line] of bare.entries()) {
        if (index === here || made.test(line)) continue
        // In C++, `Dog rex("Rex");` makes a `Dog`.
        const found = calls.exec(line)?.[0] ?? named.exec(line)?.[1]
        if (found) return found
      }
      return null
    },
    owner: classAround(lines, here),
  }
}

/** The values a `switch` or a `match` looks for. The last resort, `default` or `_`, isn’t one. */
function casesOf(bare: string[], here: number): string[] {
  const cases: string[] = []
  const first = bare[here] ?? ''
  const isMatch = /^\s*match\b/.test(first)
  let depth = 0
  let isOpen = false
  for (const line of bare.slice(here)) {
    const found = /^\s*case\s+(.+?)\s*:/.exec(line)?.[1]
    if (isMatch) {
      if (line !== first && line.trim() && indentOf(line) <= indentOf(first)) break
      if (found && found !== '_') cases.push(found)
      continue
    }
    if (found && depth === 1) cases.push(found)
    const braces = line.replace(/"[^"]*"/g, '')
    depth += (braces.match(/\{/g)?.length ?? 0) - (braces.match(/\}/g)?.length ?? 0)
    if (depth > 0) isOpen = true
    // The brace can be on the line below.
    else if (isOpen || line !== first) break
  }
  return cases
}

const values: Record<string, string> = { score: '12', age: '12', lives: '3', day: '2', number: '4', width: '4', height: '3', name: '"Ana"' }
const lists: Record<string, string[]> = { fruits: ['"apple"', '"mango"', '"plum"'], nums: ['4', '7', '1'], names: ['"Ben"', '"Cy"'] }

/** What the names in the guide’s own examples hold, so there’s something to draw. */
export const guideFacts: Facts = {
  value: (name) => values[name] ?? '',
  items: (name) => lists[name] ?? null,
  cases: ['1', '2'],
  isTable: () => false,
  inputs: () => null,
  callOf: () => null,
  owner: '',
}
