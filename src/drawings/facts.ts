import { around, indentOf, inputsAround, loopAround } from './blocks'
import { type Found, itemsIn, look, seenAt, textOf } from './found'
import { likelyInput, usual } from './likely'
import { isName, isNumber, isText, split } from './words'

/** What’s known about a line, from reading the program and from trying it out. */
export interface Facts {
  /** What a name holds when the line runs, if that’s a number, some text, or true or false. Otherwise empty. */
  value: (name: string) => string
  /** The same for anything at all, such as `[4, 7, 1]` or `Dog`. It also knows the way to one thing: `nums[0]`. */
  inside: (way: string) => string
  /** The things in a list. */
  items: (name: string) => string[] | null
  /** Whether what it holds is only an example, because nothing has put anything in it yet. */
  isExample: (name: string) => boolean
  /** Whether a loop puts something else in it each time round. */
  varies: (name: string) => boolean
  /** Whether any line could have made a box with this name. */
  isMade: (name: string) => boolean
  /** The code that fills a name, if that happens once and no other line could change it. */
  source: (name: string) => string
  /** What a name holds once the line has run. Empty if nobody has tried it. */
  becomes: (name: string) => string
  /** What the line itself put on the screen when it was tried. */
  shown: string | null
  /** What it sent back, if it’s a `return`. */
  gave: string
  /** What was typed, if it asks something. */
  typed: string
  /** What kind of box a name is, where the code says so: `int`. */
  typeOf: (name: string) => string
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

const CLASS = /^(?:(?:export|default|public|private|protected|internal|abstract|final|static|sealed|partial)\s+)*(?:class|struct|interface|record)\s+([\w$]+)/

export function classAround(lines: string[], here: number): string {
  for (const index of around(lines, here)) {
    const name = CLASS.exec(lines[index]!.trim())?.[1]
    if (name) return name
  }
  return ''
}

/** Whether `break` leaves a `switch` here, and not a loop. */
export function isInSwitch(lines: string[], here: number): boolean {
  for (const index of around(lines, here)) {
    if (/^\s*(case|default|switch)\b/.test(lines[index]!)) return true
    if (/^\s*(for|foreach|while|do)\b/.test(lines[index]!)) return false
  }
  return false
}

const isPlain = (value: string) => isNumber(value) || isText(value) || /^(true|false)$/i.test(value)

/** Showing a name doesn’t make it. */
const SHOWS = /^\s*(?:print\w*|cout|console\.\w+|System\.out\.\w+|Console\.Write\w*)\b/

/** The things in a list, as it’s written in the code. */
function itemsOf(code: string): string[] | null {
  const inside = /^(?:new\s[\w\s<>,[\]]*(?:\(\s*\)\s*)?)?(?:\[(.*)\]|\{(.*)\})$/.exec(code)
  const items = inside && split(inside[1] ?? inside[2] ?? '')
  return items && !items.some((item) => split(item, ':').length > 1) ? items : null
}

export function factsAt(lines: string[], here: number, found: Found | null = null): Facts {
  const bare = lines.map((line) => line.replace(/\s*(#(?!include)|\/\/).*$/, '').replace(/\bstd::/g, ''))
  const wordFor = (name: string) => `(?<![\\w$.])${name.replace(/[$.]/g, '\\$&')}(?![\\w$])`
  /** Lines that give a name its value, and lines that could change it. */
  const patternsFor = (name: string) => {
    const word = wordFor(name)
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
    return { gives, changes }
  }
  const given = (name: string) => {
    if (!isName(name)) return ''
    const { gives, changes } = patternsFor(name)
    let value = ''
    for (const [index, line] of bare.entries()) {
      if (index === here) continue
      const found = gives.exec(line)?.[1]
      if (found && !value && index < here) value = found
      else if (found || changes.test(line)) return ''
    }
    return value
  }

  const seen = found && seenAt(found, lines, here)
  const isChangedIn = (lines: string[], way: string) => {
    const name = /^[\w$.]*/.exec(way)![0]
    if (!isName(name)) return false
    const { gives, changes } = patternsFor(name)
    return lines.some((line) => gives.test(line) || changes.test(line))
  }
  /** With a line left out, a box can be empty that never is when the whole program runs. */
  const isSound = (text: string) => !found?.skipped.size || !/\b(?:undefined|NaN|None|null)\b/.test(text)
  const box = (name: string) => {
    const known = seen && !isChangedIn(seen.loops, name) ? look(seen.before, name, seen.isRun) : undefined
    return known && isSound(textOf(known)) ? known : undefined
  }

  const typeOf = (name: string, isEmpty = false) => {
    if (!/^[\w$]+$/.test(name)) return ''
    const made = new RegExp(`^\\s*((?:[\\w<>,[\\]]+\\s+)*[\\w<>,[\\]]+)${isEmpty ? '' : '\\b[^;()=]*?'}[\\s*&]+${wordFor(name)}\\s*(?:\\[\\w*\\]\\s*)?${isEmpty ? ';' : ''}`)
    // One line can make several boxes: `string name; int age;`
    const statement = bare.slice(0, here).flatMap((line) => line.split(/(?<=;)/)).findLast((each) => made.test(each))
    const type = made.exec(statement ?? '')?.[1] ?? ''
    return /\b(return|new|else|import|using|delete|goto)\b/.test(type) ? '' : type
  }

  /** What could go into a command that nothing runs yet, or into the boxes of a thing that nobody has made. */
  const example = (name: string): string => {
    const inputs = isName(name) && inputsAround(bare, here)
    if (!inputs) return ''
    const place = inputs.findIndex((input) => input.name === name)
    const code = bare.join('\n')
    if (place >= 0) return likelyInput(inputs[place]!, place, code)
    if (seen) return ''
    const own = /^(?:self|this)\.(\w+)$/.exec(name)?.[1]
    const type = typeOf(own ?? name, true)
    return own || type ? likelyInput({ name: own ?? name, type }, 0, code) : ''
  }

  const itemsAt = (name: string) => {
    const known = box(name)
    return known ? itemsIn(known) : itemsOf(given(name))
  }
  /** Without trying the program, only a plain value can be known. */
  const read = (name: string) => [given(name)].find(isPlain) ?? ''
  const value = (name: string) => {
    const known = box(name)
    return known ? ([textOf(known)].find(isPlain) ?? '') : read(name) || example(name)
  }
  const inside = (way: string) => {
    const known = box(way)
    if (known) return textOf(known)
    const [, list, place] = /^([\w$.]+)\[(\d+)\]$/.exec(way) ?? []
    const items = itemsOf(given(list ?? way))
    return value(way) || (items ? (list ? (items[Number(place)] ?? '') : `[${items.join(', ')}]`) : '')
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
    value,
    inside,
    items: itemsAt,
    // What comes from an example is one as well.
    isExample: (name) => (box(name) ? !!seen?.isExample && !!look(seen.before.slice(-1), name) : !read(name) && !!(example(name) || (inputsAround(bare, here) && given(name)))),
    varies: (name) => isChangedIn(loopAround(bare, here), name),
    isMade: (name) => {
      const word = new RegExp(wordFor(name))
      // A command can run after lines that are further down.
      const lines = inputsAround(bare, here) ? bare.filter((_, index) => index !== here) : bare.slice(0, here)
      return lines.some((line) => !SHOWS.test(line) && word.test(line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""')))
    },
    source: given,
    becomes: (name) => {
      const after = seen && look(seen.after, name, seen.isRun)
      return after && isSound(textOf(after)) ? textOf(after) : ''
    },
    shown: seen?.wrote && !isSound(seen.wrote) ? null : (seen?.wrote ?? null),
    gave: seen && isSound(seen.gave) ? seen.gave : '',
    typed: seen?.typed ?? '',
    typeOf,
    cases: casesOf(bare, here),
    isTable: (name) => {
      if (!isName(name)) return false
      const known = box(name)
      if (known) return known.kind === 'dict'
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

const lists: Record<string, string[]> = { fruits: ['"apple"', '"mango"', '"plum"'], nums: ['4', '7', '1'], names: ['"Ben"', '"Cy"'] }

/** What the names in the guide’s own examples hold, so there’s something to draw. */
export const guideFacts: Facts = {
  value: (name) => usual[name] ?? '',
  inside: (name) => usual[name] ?? (lists[name] ? `[${lists[name].join(', ')}]` : ''),
  items: (name) => lists[name] ?? null,
  isExample: () => false,
  varies: () => false,
  isMade: () => true,
  source: () => '',
  becomes: () => '',
  shown: null,
  gave: '',
  typed: '',
  typeOf: () => '',
  cases: ['1', '2'],
  isTable: () => false,
  inputs: () => null,
  callOf: () => null,
  owner: '',
}
