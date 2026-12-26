import type { SyntaxNode } from '@lezer/common'
import { parser } from '@lezer/python'

export interface Edit {
  from: number
  to: number
  insert: string
}

export interface Problem {
  from: number
  to: number
  /** 1-based. */
  line: number
  severity: 'error' | 'warning'
  title: string
  detail: string
  fix?: { label: string; edits: Edit[] }
  /** True when the line may simply not be finished, so it can wait until the learner moves on. */
  unfinished: boolean
}

const HEADERS = ['if', 'elif', 'else', 'for', 'while', 'def', 'class', 'try', 'except', 'finally', 'with']
const INDENT = '    '

const BUILTINS = new Set(
  `abs all any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex delattr dict dir divmod
  enumerate eval exec filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass
  iter len list locals map max memoryview min next object oct open ord pow print property range repr reversed round set
  setattr slice sorted staticmethod str sum super tuple type vars zip __name__ __file__ __doc__ self cls
  Exception BaseException ValueError TypeError NameError IndexError KeyError ZeroDivisionError AttributeError RuntimeError
  StopIteration FileNotFoundError ImportError ModuleNotFoundError KeyboardInterrupt ArithmeticError OverflowError LookupError
  AssertionError NotImplementedError RecursionError EOFError OSError UnicodeError NotImplemented Ellipsis`.split(/\s+/),
)

/** The built-in names a beginner is likely to be reaching for when they mistype something. */
const COMMON = 'print input range len int float str list dict set sum max min abs round sorted enumerate zip type reversed True False None'.split(' ')

/** Spellings from other languages, or wrong capitals, that Python doesn't use. */
const WRONG_WORDS: Record<string, string> = {
  true: 'True',
  false: 'False',
  TRUE: 'True',
  FALSE: 'False',
  null: 'None',
  nil: 'None',
  NULL: 'None',
  none: 'None',
  undefined: 'None',
}

interface Line {
  number: number
  from: number
  /** The code with string contents and comments blanked out, so rules can't trip over them. */
  code: string
  indent: string
  blank: boolean
  /** Starts inside a bracket or a long string that began on an earlier line. */
  continued: boolean
}

export function check(source: string): Problem[] {
  const problems: Problem[] = []
  const lines = scan(source, problems)
  checkLines(source, lines, problems)
  checkNames(source, lines, problems)
  const seen = new Set<string>()
  return problems
    .sort((a, b) => a.from - b.from)
    .filter((problem) => {
      const key = `${problem.line}:${problem.title}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/**
 * Adds the brackets, quotes and colons a half-typed program is still missing, so it can be read.
 * `positions` maps each place in the result back to the original.
 */
export function complete(source: string): { source: string; positions: number[] } {
  const positions = Array.from({ length: source.length + 1 }, (_, index) => index)
  // A missing quote can hide a missing bracket, which can hide a missing colon.
  for (let round = 0; round < 3; round++) {
    const problems: Problem[] = []
    checkLines(source, scan(source, problems), problems)
    const missing = problems
      .flatMap((problem) => problem.fix?.edits ?? [])
      .filter((edit) => edit.from === edit.to && /^[)\]}"':]+$/.test(edit.insert))
      .sort((a, b) => b.from - a.from)
    if (!missing.length) break
    for (const { from, insert } of missing) {
      source = source.slice(0, from) + insert + source.slice(from)
      positions.splice(from, 0, ...Array.from(insert, () => positions[from]!))
    }
  }
  return { source, positions }
}

export function applyEdits(source: string, edits: Edit[]): string {
  return [...edits]
    .sort((a, b) => b.from - a.from)
    .reduce((text, edit) => text.slice(0, edit.from) + edit.insert + text.slice(edit.to), source)
}

/** Reads the source once, blanking strings and comments, and reports quotes and brackets that never close. */
function scan(source: string, problems: Problem[]): Line[] {
  const lines: Line[] = []
  const rawLines = source.split('\n')
  let from = 0
  let longQuote: string | null = null
  let open: { char: string; pos: number; line: number }[] = []

  rawLines.forEach((raw, index) => {
    const number = index + 1
    const continued = longQuote !== null || open.length > 0
    let code = ''
    let i = 0
    while (i < raw.length) {
      if (longQuote) {
        const end = raw.indexOf(longQuote, i)
        const stop = end < 0 ? raw.length : end
        code += '·'.repeat(stop - i)
        i = stop
        if (end >= 0) {
          code += longQuote
          i += 3
          longQuote = null
        }
        continue
      }
      const char = raw[i]!
      if (char === '#') {
        code += ' '.repeat(raw.length - i)
        break
      }
      if (char === '"' || char === "'") {
        if (raw.startsWith(char.repeat(3), i)) {
          longQuote = char.repeat(3)
          code += longQuote
          i += 3
          continue
        }
        let end = i + 1
        while (end < raw.length && raw[end] !== char) end += raw[end] === '\\' ? 2 : 1
        if (end >= raw.length) {
          problems.push(unclosedQuote(raw, from, i, char, number, open.length > 0))
          code += char + '·'.repeat(raw.length - i - 1)
          i = raw.length
          // The missing quote hides any closing bracket after it, so don't also report the bracket.
          open = []
          continue
        }
        code += char + '·'.repeat(end - i - 1) + char
        i = end + 1
        continue
      }
      if ('([{'.includes(char)) open.push({ char, pos: from + i, line: number })
      if (')]}'.includes(char)) {
        const last = open.at(-1)
        if (last && closerOf(last.char) === char) open.pop()
        else {
          problems.push({
            from: from + i,
            to: from + i + 1,
            line: number,
            severity: 'error',
            title: `This ${char} has no partner`,
            detail: last
              ? `The last bracket opened was ${last.char}, so Python expects ${closerOf(last.char)} here.`
              : `Every ${char} needs a matching ${openerOf(char)} before it.`,
            fix: last
              ? { label: `Change to ${closerOf(last.char)}`, edits: [{ from: from + i, to: from + i + 1, insert: closerOf(last.char) }] }
              : { label: `Remove ${char}`, edits: [{ from: from + i, to: from + i + 1, insert: '' }] },
            unfinished: false,
          })
          if (last) open.pop()
        }
      }
      code += char
      i++
    }

    const trimmed = code.trim()
    lines.push({ number, from, code, indent: /^[ \t]*/.exec(raw)![0], blank: trimmed === '', continued })

    if (open.length && trimmed && !longQuote && !bracketContinues(code, rawLines.slice(index + 1))) {
      const first = open[0]!
      const closers = open.map((bracket) => closerOf(bracket.char)).reverse().join('')
      const end = from + code.trimEnd().length
      const beforeColon = code.trimEnd().endsWith(':') && HEADERS.includes(firstWord(code))
      const at = beforeColon ? end - 1 : end
      problems.push({
        from: first.pos,
        to: first.pos + 1,
        line: first.line,
        severity: 'error',
        title: `This ${first.char} is never closed`,
        detail: `Every ${first.char} needs a matching ${closerOf(first.char)}.`,
        fix: { label: `Add ${closers}`, edits: [{ from: at, to: at, insert: closers }] },
        unfinished: true,
      })
      open = []
    }
    from += raw.length + 1
  })

  if (longQuote) {
    const last = lines.at(-1)!
    problems.push({
      from: last.from,
      to: last.from + last.code.length,
      line: last.number,
      severity: 'error',
      title: 'This long text never ends',
      detail: `Text that starts with ${longQuote} keeps going until another ${longQuote}.`,
      fix: { label: `Add ${longQuote}`, edits: [{ from: source.length, to: source.length, insert: longQuote }] },
      unfinished: true,
    })
  }
  return lines
}

function unclosedQuote(raw: string, from: number, start: number, quote: string, line: number, inBracket: boolean): Problem {
  const end = raw.trimEnd().length
  const tail = /[)\]}]*:?$/.exec(raw.slice(start + 1, end))![0]
  const at = from + (inBracket ? end - tail.length : end)
  return {
    from: from + start,
    to: from + end,
    line,
    severity: 'error',
    title: 'This text never ends',
    detail: `Text needs a ${quote} at both ends, so Python knows where it stops.`,
    fix: { label: `Add ${quote}`, edits: [{ from: at, to: at, insert: quote }] },
    unfinished: true,
  }
}

/** Whether an open bracket plausibly carries on to the next line, as in a list written over several lines. */
function bracketContinues(code: string, following: string[]): boolean {
  const next = following.find((line) => line.trim() !== '')
  if (next === undefined) return false
  if (/[,([{+\-*/=]\s*$/.test(code)) return true
  const word = firstWord(next)
  if (HEADERS.includes(word)) {
    if (next.trimEnd().endsWith(':') || singleEquals(next) >= 0) return false
    // Inside brackets, only [… for … if …] and (… if … else …) can start a line like this.
    if (word === 'if') return /\b(for|if)\b/.test(code) || following.slice(0, 4).some((line) => /\belse\b(?!\s*:)/.test(line))
    return word === 'for' || word === 'else'
  }
  if (['return', 'import', 'from', 'print', 'break', 'continue', 'pass'].includes(word)) return false
  return !/^\s*[A-Za-z_]\w*\s*[+\-*/]?=[^=]/.test(next)
}

function checkLines(source: string, lines: Line[], problems: Problem[]) {
  const at = (line: Line, start: number, length: number) => ({ from: line.from + start, to: line.from + start + length, line: line.number })
  const blocks: string[] = ['']
  let previous: { line: Line; opens: boolean; end: number; hasColon: boolean } | null = null

  for (const [index, line] of lines.entries()) {
    if (line.blank || line.continued) continue
    // A statement can run over several lines inside brackets. Read it as one.
    let last = index
    while (lines[last + 1]?.continued) last++
    const code = lines.slice(index, last + 1).map((part) => part.code).join('\n')
    const trimmedEnd = code.trimEnd().length
    const start = line.indent.length
    const word = firstWord(code)

    // Indentation
    const current = blocks.at(-1)!
    if (previous?.opens) {
      if (line.indent.length <= current.length) {
        problems.push({
          ...at(line, start, trimmedEnd - start),
          severity: 'error',
          title: 'This line needs to move in',
          detail: `It comes after a line ending in “:”, so it belongs inside. Start it with ${current.length + 4} spaces.`,
          fix: { label: 'Move it in', edits: [{ from: line.from, to: line.from + start, insert: current + INDENT }] },
          unfinished: true,
        })
      }
      blocks.push(line.indent.length > current.length ? line.indent : current + INDENT)
    } else if (line.indent.length > current.length) {
      problems.push({
        ...at(line, 0, Math.max(start, 1)),
        severity: 'error',
        title: 'This line is too far in',
        detail: previous
          ? `Only lines inside a “:” block move in. Line ${previous.line.number} doesn’t open one.`
          : 'The first line of a program starts at the left edge.',
        fix: { label: 'Move it back', edits: [{ from: line.from, to: line.from + start, insert: current }] },
        unfinished: false,
      })
    } else {
      while (blocks.length > 1 && line.indent.length < blocks.at(-1)!.length) blocks.pop()
      const target = blocks.at(-1)!
      if (line.indent.length !== target.length) {
        problems.push({
          ...at(line, 0, Math.max(start, 1)),
          severity: 'error',
          title: 'This line doesn’t line up',
          detail: 'Lines in the same block start at the same distance from the left.',
          fix: { label: 'Line it up', edits: [{ from: line.from, to: line.from + start, insert: target }] },
          unfinished: false,
        })
      }
    }

    // Lines that open a block
    const isHeader = HEADERS.includes(word)
    if (isHeader) {
      const elseIf = /^(\s*)else\s+if\b/.exec(code)
      if (elseIf) {
        problems.push({
          ...at(line, start, elseIf[0].length - start),
          severity: 'error',
          title: 'Python writes this as elif',
          detail: '“else if” is one word in Python: elif.',
          fix: { label: 'Change to elif', edits: [{ from: line.from + start, to: line.from + elseIf[0].length, insert: 'elif' }] },
          unfinished: false,
        })
      }
      if (!elseIf && word === 'else' && /^\s*else\s+[^:\s]/.test(code)) {
        problems.push({
          ...at(line, start, trimmedEnd - start),
          severity: 'error',
          title: 'else doesn’t take a condition',
          detail: 'else catches everything that’s left. To test something else, use elif.',
          fix: { label: 'Change to elif', edits: [{ from: line.from + start, to: line.from + start + 4, insert: 'elif' }] },
          unfinished: false,
        })
      }
      if (colonAt(code) < 0) {
        problems.push({
          ...at(line, trimmedEnd - 1, 1),
          severity: 'error',
          title: `This ${word} line needs a colon`,
          detail: 'The “:” at the end says “what comes next goes inside”.',
          fix: { label: 'Add :', edits: [{ from: line.from + trimmedEnd, to: line.from + trimmedEnd, insert: ':' }] },
          unfinished: true,
        })
      }
      if (word === 'if' || word === 'elif' || word === 'while') {
        const single = singleEquals(code)
        if (single >= 0) {
          problems.push({
            ...at(line, single, 1),
            severity: 'error',
            title: 'Use == to compare',
            detail: 'One = stores a value. Two == asks whether two things are equal.',
            fix: { label: 'Change to ==', edits: [{ from: line.from + single, to: line.from + single + 1, insert: '==' }] },
            unfinished: false,
          })
        }
      }
    }

    // Habits from other languages
    for (const [pattern, title, insert, detail] of [
      [/&&/, 'Python writes this as and', 'and', 'Python uses the word “and” instead of &&.'],
      [/\|\|/, 'Python writes this as or', 'or', 'Python uses the word “or” instead of ||.'],
      [/!(?=[A-Za-z_(])/, 'Python writes this as not', 'not ', 'Python uses the word “not” instead of !.'],
      [/\+\+/, 'Python has no ++', ' += 1', 'To add one, write += 1.'],
    ] as const) {
      const match = pattern.exec(code)
      if (!match) continue
      if (insert === ' += 1' && !/^\s*\w+\s*\+\+\s*;?\s*$/.test(code)) continue
      const spaceBefore = insert === ' += 1' ? /\s*$/.exec(code.slice(0, match.index))![0].length : 0
      problems.push({
        ...at(line, match.index, match[0].length),
        severity: 'error',
        title,
        detail,
        fix: { label: `Change to ${insert.trim()}`, edits: [{ from: line.from + match.index - spaceBefore, to: line.from + match.index + match[0].length, insert }] },
        unfinished: false,
      })
    }

    const bare = /^(\s*)print\s+(?=[^\s(=.])/.exec(code)
    if (bare) {
      const argument = source.slice(line.from + bare[0].length, line.from + trimmedEnd)
      problems.push({
        ...at(line, start, trimmedEnd - start),
        severity: 'error',
        title: 'print needs round brackets',
        detail: 'Put what you want to show between ( and ).',
        fix: { label: 'Add ( )', edits: [{ from: line.from + start, to: line.from + trimmedEnd, insert: `print(${argument})` }] },
        unfinished: false,
      })
    }

    const colon = colonAt(code)
    previous = { line, opens: isHeader && (colon < 0 || colon === trimmedEnd - 1), end: line.from + trimmedEnd, hasColon: colon >= 0 }
  }

  if (previous?.opens && previous.hasColon) {
    const { line, end } = previous
    problems.push({
      from: end - 1,
      to: end,
      line: line.number,
      severity: 'error',
      title: 'Nothing is inside this block yet',
      detail: `Add at least one line under it, moved in ${line.indent.length + 4} spaces.`,
      unfinished: true,
    })
  }
}

/** Finds names Python won't recognise, and text being used as a number. */
function checkNames(source: string, lines: Line[], problems: Problem[]) {
  const tree = parser.parse(source)
  const text = (node: SyntaxNode) => source.slice(node.from, node.to)
  const lineOf = (pos: number) => lines.findLast((line) => line.from <= pos)!.number
  /** Each name, and the first line that gives it a value. */
  const defined = new Map<string, number>()
  const uses: SyntaxNode[] = []
  const values = new Map<string, SyntaxNode[]>()
  let importsEverything = false

  tree.iterate({
    enter(ref) {
      const node = ref.node
      if (node.name === 'ImportStatement' && node.getChild('*')) importsEverything = true
      if (node.name !== 'VariableName') return
      const role = roleOf(node)
      if (role === 'use') uses.push(node)
      else if (role !== 'label') {
        if (!defined.has(text(node))) defined.set(text(node), lineOf(node.from))
        const list = values.get(text(node)) ?? []
        list.push(role === 'define' ? node : role)
        values.set(text(node), list)
      }
    },
  })

  if (!importsEverything) {
    for (const node of uses) {
      const name = text(node)
      if (defined.has(name) || BUILTINS.has(name) || insideBrokenLine(node, source)) continue
      problems.push(unknownName(node, name, defined, lineOf(node.from)))
    }
  }

  const everyValue = (name: string, test: (value: SyntaxNode) => boolean) => {
    const list = values.get(name)
    return !!list?.length && list.every(test)
  }
  const callsTo = (node: SyntaxNode, names: string[]) => node.name === 'CallExpression' && names.includes(text(node.firstChild!))
  const isTypedText = (node: SyntaxNode) => node.name === 'VariableName' && everyValue(text(node), (value) => callsTo(value, ['input']))
  const isText = (node: SyntaxNode) => node.name === 'String' || node.name === 'FormatString'
  const isNumber = (node: SyntaxNode) =>
    node.name === 'Number' ||
    callsTo(node, ['int', 'float', 'len']) ||
    (node.name === 'VariableName' && everyValue(text(node), (value) => value.name === 'Number' || callsTo(value, ['int', 'float', 'len'])))

  tree.iterate({
    enter(ref) {
      if (ref.name !== 'BinaryExpression') return
      const node = ref.node
      const left = node.firstChild!
      const op = left.nextSibling
      const right = node.lastChild!
      if (!op || right.from <= op.from || (op.name !== 'CompareOp' && op.name !== 'ArithOp')) return

      const typed = [left, right].find(isTypedText)
      const other = typed === left ? right : left
      if (typed && isNumber(other)) {
        const wrap = other.name === 'Number' && text(other).includes('.') ? 'float' : 'int'
        problems.push({
          from: typed.from,
          to: typed.to,
          line: lineOf(typed.from),
          severity: 'error',
          title: `${text(typed)} is text, not a number`,
          detail: `input() always gives text, even when someone types 5. Turn it into a number with ${wrap}().`,
          fix: {
            label: `Wrap input in ${wrap}()`,
            edits: values.get(text(typed))!.flatMap((call) => [
              { from: call.from, to: call.from, insert: `${wrap}(` },
              { from: call.to, to: call.to, insert: ')' },
            ]),
          },
          unfinished: false,
        })
        return
      }

      if (text(op) === '+') {
        const number = isText(left) && isNumber(right) ? right : isText(right) && isNumber(left) ? left : null
        if (number) {
          problems.push({
            from: number.from,
            to: number.to,
            line: lineOf(number.from),
            severity: 'error',
            title: 'Text and a number can’t be joined with +',
            detail: 'Turn the number into text first with str().',
            fix: { label: 'Wrap in str()', edits: [{ from: number.from, to: number.to, insert: `str(${text(number)})` }] },
            unfinished: false,
          })
        }
      }
    },
  })

  tree.iterate({
    enter(ref) {
      if (ref.name !== 'ExpressionStatement') return
      const inner = ref.node.firstChild
      const op = inner?.name === 'BinaryExpression' ? inner.getChild('CompareOp') : null
      if (!op || text(op) !== '==' || inner!.firstChild!.name !== 'VariableName') return
      problems.push({
        from: op.from,
        to: op.to,
        line: lineOf(op.from),
        severity: 'warning',
        title: 'This compares, but doesn’t store anything',
        detail: 'To put a value in a box, use one =.',
        fix: { label: 'Change to =', edits: [{ from: op.from, to: op.to, insert: '=' }] },
        unfinished: false,
      })
    },
  })
}

function unknownName(node: SyntaxNode, name: string, defined: Map<string, number>, line: number): Problem {
  const base = { from: node.from, to: node.to, line, severity: 'error' as const, unfinished: true }
  const change = (insert: string) => ({ label: `Change to ${insert}`, edits: [{ from: node.from, to: node.to, insert }] })
  const wrong = WRONG_WORDS[name]
  if (wrong) return { ...base, title: `Python spells this ${wrong}`, detail: 'Capital letters matter in Python.', fix: change(wrong) }

  const earlier = [...defined].filter(([, definedAt]) => definedAt < line).map(([other]) => other)
  const close = nearest(name, [...earlier, ...COMMON])
  if (close) return { ...base, title: `Did you mean ${close}?`, detail: `Nothing is called ${name}, but ${close} is very close.`, fix: change(close) }

  const wantsText = node.parent?.name === 'ArgList' || node.parent?.name === 'AssignStatement'
  return {
    ...base,
    title: `Python doesn’t know ${name}`,
    detail: wantsText
      ? `Give ${name} a value on an earlier line. If you mean the word itself, put quotes around it.`
      : `Give ${name} a value on an earlier line before using it.`,
    fix: wantsText ? { label: 'Add quotes', edits: [{ from: node.from, to: node.to, insert: `"${name}"` }] } : undefined,
  }
}

/** What a name is doing: being used, being given a value (which one, if known), or just labelling an argument. */
function roleOf(node: SyntaxNode): 'use' | 'define' | 'label' | SyntaxNode {
  const parent = node.parent!
  const next = node.nextSibling
  switch (parent.name) {
    case 'AssignStatement': {
      const op = parent.getChild('AssignOp')
      if (!op || node.from > op.from) {
        // In `a = b = 1`, b is also being given a value.
        return next?.name === 'AssignOp' ? 'define' : 'use'
      }
      const simple = node.prevSibling === null && next?.name === 'AssignOp' && op.nextSibling && !op.nextSibling.nextSibling
      return simple ? op.nextSibling! : 'define'
    }
    case 'UpdateStatement':
      return 'use'
    case 'ForStatement':
    case 'ArrayComprehensionExpression':
    case 'ComprehensionExpression':
    case 'SetComprehensionExpression':
    case 'DictionaryComprehensionExpression':
      return betweenForAndIn(node) ? 'define' : 'use'
    case 'TupleExpression':
    case 'ArrayExpression':
      return isTarget(parent) ? 'define' : 'use'
    case 'FunctionDefinition':
    case 'ClassDefinition':
    case 'ImportStatement':
    case 'ScopeStatement':
      return 'define'
    case 'ParamList':
      return node.prevSibling?.name === 'AssignOp' ? 'use' : 'define'
    case 'ArgList':
      return next?.name === 'AssignOp' ? 'label' : 'use'
    case 'NamedExpression':
      return node.prevSibling === null ? 'define' : 'use'
    case 'TryStatement':
    case 'WithStatement':
      return node.prevSibling?.name === 'as' ? 'define' : 'use'
    default:
      return 'use'
  }
}

function isTarget(node: SyntaxNode) {
  const parent = node.parent
  if (parent?.name === 'AssignStatement') return node.nextSibling?.name === 'AssignOp'
  return betweenForAndIn(node)
}

function betweenForAndIn(node: SyntaxNode) {
  for (let sibling = node.prevSibling; sibling; sibling = sibling.prevSibling) {
    if (sibling.name === 'for') return true
    if (sibling.name === 'in' || sibling.name === 'if') return false
  }
  return false
}

/** A line Python can't read is already reported, and guesses about its names would be noise. */
function insideBrokenLine(node: SyntaxNode, source: string) {
  const start = source.lastIndexOf('\n', node.from - 1) + 1
  const newline = source.indexOf('\n', node.from)
  const end = newline < 0 ? source.length : newline
  let statement = node
  while (statement.parent && statement.parent.name !== 'Script' && statement.parent.name !== 'Body') statement = statement.parent
  let broken = false
  statement.cursor().iterate((ref) => {
    if (ref.type.isError && ref.from >= start && ref.from < end) broken = true
  })
  return broken
}

/** Position of the colon that ends a block header, ignoring those in brackets. */
function colonAt(code: string) {
  let depth = 0
  for (let i = 0; i < code.length; i++) {
    const char = code[i]!
    if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
    else if (char === ':' && depth <= 0 && code[i + 1] !== '=') return i
  }
  return -1
}

function singleEquals(code: string) {
  let depth = 0
  for (let i = 0; i < code.length; i++) {
    const char = code[i]!
    if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
    else if (char === '=' && depth <= 0 && code[i + 1] !== '=' && !'=!<>:+-*/%'.includes(code[i - 1] ?? ' ')) return i
  }
  return -1
}

function firstWord(code: string) {
  return /^\s*([A-Za-z_]\w*)/.exec(code)?.[1] ?? ''
}

function closerOf(char: string) {
  return { '(': ')', '[': ']', '{': '}' }[char]!
}

function openerOf(char: string) {
  return { ')': '(', ']': '[', '}': '{' }[char]!
}

function nearest(name: string, candidates: string[]): string | null {
  if (name.length < 3) return null
  const limit = name.length <= 5 ? 1 : 2
  let best: string | null = null
  let bestDistance = limit + 1
  for (const candidate of candidates) {
    if (candidate.length < 3) continue
    const distance = candidate.toLowerCase() === name.toLowerCase() ? 0.5 : editDistance(name, candidate)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return best
}

/** Letters to add, remove, change or swap to get from one word to the other. */
function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      let cost = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, rows[i - 2]![j - 2]! + 1)
      rows[i]![j] = cost
    }
  }
  return rows[a.length]![b.length]!
}
