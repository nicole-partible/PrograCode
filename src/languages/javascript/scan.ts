import { closerOf, type Edit, openerOf, type Problem } from '../../lib/problems'

export interface Token {
  kind: 'word' | 'number' | 'text' | 'sign'
  text: string
  from: number
  to: number
  line: number
}

const SIGNS = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '**', '<<', '>>']

/** Splits code into words and signs, whatever state it's in, and reports quotes and brackets that don't match up. */
export function scan(source: string): { tokens: Token[]; problems: Problem[] } {
  const tokens: Token[] = []
  const problems: Problem[] = []
  let line = 1
  let at = 0
  const push = (kind: Token['kind'], to: number) => {
    tokens.push({ kind, text: source.slice(at, to), from: at, to, line })
    at = to
  }
  const lineEnd = (from: number) => {
    const end = source.indexOf('\n', from)
    return end < 0 ? source.length : end
  }

  while (at < source.length) {
    const char = source[at]!
    if (char === '\n') {
      line++
      at++
    } else if (/\s/.test(char)) at++
    else if (source.startsWith('//', at)) at = lineEnd(at)
    else if (source.startsWith('/*', at)) {
      const end = source.indexOf('*/', at + 2)
      const stop = end < 0 ? source.length : end + 2
      line += source.slice(at, stop).split('\n').length - 1
      at = stop
    } else if (char === '"' || char === "'") {
      let end = at + 1
      while (end < source.length && source[end] !== char && source[end] !== '\n') end += source[end] === '\\' ? 2 : 1
      if (source[end] === char) push('text', end + 1)
      else {
        const stop = lineEnd(at)
        const written = source.slice(at, stop).trimEnd()
        const tail = /[)\]};,]*(\s*\{)?$/.exec(written.slice(1))![0]
        const place = at + written.length - tail.length
        problems.push({ from: at, to: at + written.length, line, severity: 'error', title: 'This text never ends', detail: `Text needs a ${char} at both ends, so JavaScript knows where it stops.`, fix: { label: `Add ${char}`, edits: [{ from: place, to: place, insert: char }] }, unfinished: true })
        push('text', place)
      }
    } else if (char === '`') {
      const start = line
      let end = at + 1
      while (end < source.length && source[end] !== '`') end += source[end] === '\\' ? 2 : 1
      if (end >= source.length) problems.push({ from: at, to: source.length, line, severity: 'error', title: 'This text never ends', detail: 'Text that starts with ` keeps going until another `.', unfinished: true })
      const lines = source.slice(at, end).split('\n').length - 1
      push('text', Math.min(end + 1, source.length))
      tokens.at(-1)!.line = start
      line += lines
    } else if (/[“”‘’]/.test(char)) {
      const straight = /[“”]/.test(char) ? '"' : "'"
      const end = /[“”‘’]/g
      end.lastIndex = at + 1
      const close = end.exec(source.slice(0, lineEnd(at)))?.index
      problems.push({ from: at, to: (close ?? at) + 1, line, severity: 'error', title: 'These are the wrong kind of quotes', detail: 'Curly quotes come from documents and chat apps. Code needs straight ones.', fix: { label: 'Make them straight', edits: [at, ...(close === undefined ? [] : [close])].map((from) => ({ from, to: from + 1, insert: straight })) }, unfinished: false })
      push('text', (close ?? at) + 1)
    } else if (/\d/.test(char)) push('number', at + /^[\w.]+/.exec(source.slice(at))![0].length)
    else if (/[A-Za-z_$#\u0080-\uffff]/.test(char)) push('word', at + /^[\w$#\u0080-\uffff]+/.exec(source.slice(at))![0].length)
    else if (char === '/' && (!tokens.length || /^([=(,[{:;!&|?+]|=>|return|&&|\|\|)$/.test(tokens.at(-1)!.text))) {
      const pattern = /^\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/\w*/.exec(source.slice(at))
      push(pattern ? 'text' : 'sign', at + (pattern ? pattern[0].length : 1))
    } else push('sign', at + (SIGNS.find((sign) => source.startsWith(sign, at))?.length ?? 1))
  }

  if (!problems.length) brackets(source, tokens, problems)
  return { tokens, problems }
}

const indentAt = (source: string, position: number) => /^[ \t]*/.exec(source.slice(source.lastIndexOf('\n', position - 1) + 1))![0].length

function brackets(source: string, tokens: Token[], problems: Problem[]) {
  let open: Token[] = []
  const add = (token: Token, title: string, detail: string, label: string, edits: Edit[], unfinished: boolean) =>
    problems.push({ from: token.from, to: token.to, line: token.line, severity: 'error', title, detail, fix: { label, edits }, unfinished })

  /** Closes everything opened since `first`, at the end of a line. */
  const neverClosed = (first: Token, last: Token) => {
    const from = open.indexOf(first)
    const missing = open.slice(from)
    // `if (x > 5 {` needs its ) before the {.
    const brace = last.text === '{' && missing.at(-1) === last ? last : null
    const closing = missing.filter((token) => token !== brace)
    const closers = closing.map((token) => closerOf(token.text)).reverse().join('')
    const place = brace ? source.slice(0, brace.from).trimEnd().length : last.text === ';' ? last.from : last.to
    add(first, `This ${first.text} is never closed`, `Every ${first.text} needs a matching ${closerOf(first.text)}.`, `Add ${closers}`, [{ from: place, to: place, insert: closers }], true)
    open = [...open.slice(0, from), ...(brace ? [brace] : [])]
  }

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!
    if (token.kind === 'sign' && '([{'.includes(token.text)) open.push(token)
    if (token.kind === 'sign' && ')]}'.includes(token.text)) {
      const last = open.at(-1)
      if (last && closerOf(last.text) === token.text) open.pop()
      else if (last?.text === '{' || !last) {
        add(token, `This ${token.text} has no partner`, `Every ${token.text} needs a matching ${openerOf(token.text)} before it.`, `Remove ${token.text}`, [{ from: token.from, to: token.to, insert: '' }], false)
        return
      } else {
        add(token, `This ${token.text} has no partner`, `The last bracket opened was ${last.text}, so JavaScript expects ${closerOf(last.text)} here.`, `Change to ${closerOf(last.text)}`, [{ from: token.from, to: token.to, insert: closerOf(last.text) }], false)
        return
      }
    }
    const next = tokens[index + 1]
    if (next && next.line === token.line) continue
    // At the end of a line, a ( or [ from this line should usually be closed by now.
    const first = open.find((bracket) => bracket.text !== '{' && bracket.line === token.line)
    if (!first) continue
    const isBlock = token.text === '{'
    const before = tokens[index - 1]?.text
    const opensFunction = isBlock && (before === ')' || before === '=>') && open.at(-1) === token && open.at(-2) !== undefined && !/^(if|for|while|switch)$/.test(tokens[tokens.indexOf(first) - 1]?.text ?? '')
    if (opensFunction) continue
    const goesOn = !isBlock && next && (/^([,([+\-*/.:?<>=&|]|&&|\|\||\?\.|=>|\{)$/.test(token.text) || /^([)\]},.?:+*/]|&&|\|\||\?\.)$/.test(next.text))
    if (goesOn) continue
    neverClosed(first, token)
    return
  }

  if (!open.length) return
  // The block to blame is the innermost one whose lines stop being indented.
  let blamed = open[0]!
  for (const brace of open) {
    const inside = tokens.slice(tokens.indexOf(brace) + 1)
    const base = indentAt(source, brace.from)
    const outside = inside.find((token) => token.line > brace.line && indentAt(source, token.from) <= base && token.from === source.lastIndexOf('\n', token.from - 1) + 1 + indentAt(source, token.from) && token.text !== '}')
    if (outside) blamed = brace
  }
  const base = indentAt(source, blamed.from)
  const inside = tokens.slice(tokens.indexOf(blamed) + 1)
  const outside = inside.find((token) => token.line > blamed.line && indentAt(source, token.from) <= base && token.text !== '}')
  const last = outside ? tokens[tokens.indexOf(outside) - 1]! : tokens.at(-1)!
  add(blamed, `This ${blamed.text} is never closed`, `Every ${blamed.text} needs a matching ${closerOf(blamed.text)}.`, `Add ${closerOf(blamed.text)}`, [{ from: last.to, to: last.to, insert: blamed.text === '{' ? `\n${' '.repeat(base)}}` : closerOf(blamed.text) }], true)
}
