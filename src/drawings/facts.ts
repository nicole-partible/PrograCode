import { isName, isNumber, isText, split } from './words'

/** What can be told about a program without running it. */
export interface Facts {
  /** What a name holds, if it’s given a plain value once and no other line could change it. Otherwise empty. */
  value: (name: string) => string
  /** The things in a list, on the same terms. */
  items: (name: string) => string[] | null
  /** What the cases of a `switch` look for. */
  cases: string[]
}

export function factsAt(lines: string[], here: number): Facts {
  const bare = lines.map((line) => line.replace(/\s*(#(?!include)|\/\/).*$/, ''))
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

  const cases: string[] = []
  let depth = 0
  for (const line of bare.slice(here)) {
    const found = /^\s*case\s+(.+?)\s*:/.exec(line)?.[1]
    if (found && depth === 1) cases.push(found)
    const braces = line.replace(/"[^"]*"/g, '')
    depth += (braces.match(/\{/g)?.length ?? 0) - (braces.match(/\}/g)?.length ?? 0)
    if (depth <= 0) break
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
    cases,
  }
}

const values: Record<string, string> = { score: '12', age: '12', lives: '3', day: '2', number: '4', width: '4', height: '3', name: '"Ana"' }
const lists: Record<string, string[]> = { fruits: ['"apple"', '"mango"', '"plum"'], nums: ['4', '7', '1'], names: ['"Ben"', '"Cy"'] }

/** What the names in the guide’s own examples hold, so there’s something to draw. */
export const guideFacts: Facts = { value: (name) => values[name] ?? '', items: (name) => lists[name] ?? null, cases: ['1', '2'] }
