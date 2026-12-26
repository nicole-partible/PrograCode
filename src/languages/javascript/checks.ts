import type { AnyNode, Expression, Program } from 'acorn'
import { type Edit, nearest, type Problem, tidy } from '../../lib/problems'
import { scan, type Token } from './scan'
import { childrenOf, type FunctionNode, isFunction, namesIn, parseStrictly } from './weave'

/** Finds mistakes without running anything. */
export function check(source: string): Problem[] {
  let program: Program
  try {
    program = parseStrictly(source)
  } catch (error) {
    return tidy(whyUnreadable(source, error as SyntaxError & { pos: number }))
  }
  return tidy(new Checker(source, program).problems)
}

type Options = { label?: string; edits?: Edit[]; severity?: Problem['severity']; unfinished?: boolean }

const problemAt = (source: string, from: number, to: number, title: string, detail: string, { label, edits, severity = 'error', unfinished = false }: Options = {}): Problem => ({
  from,
  to: Math.max(to, from + 1),
  line: source.slice(0, from).split('\n').length,
  severity,
  title,
  detail,
  fix: label && edits ? { label, edits } : undefined,
  unfinished,
})

// When JavaScript can't read the code at all

const TYPE_WORDS = new Set(['int', 'float', 'double', 'char', 'String', 'string', 'bool', 'boolean', 'auto', 'str'])
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await'.split(' '))

/** Works out what stopped the code from being read, from the words and signs in it. */
function whyUnreadable(source: string, error: { message: string; pos: number }): Problem[] {
  const { tokens, problems } = scan(source)
  if (problems.length) return problems
  const say = (from: number, to: number, title: string, detail: string, options?: Options) => [problemAt(source, from, to, title, detail, options)]
  const change = (token: Token, insert: string): Pick<Options, 'label' | 'edits'> => ({ label: `Change to ${insert.trim()}`, edits: [{ from: token.from, to: token.to, insert }] })
  const lineOf = (index: number) => {
    const rest: Token[] = []
    for (let i = index; tokens[i]?.line === tokens[index]!.line; i++) rest.push(tokens[i]!)
    return rest
  }

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!
    const next = tokens[index + 1]
    const before = tokens[index - 1]
    if (token.kind !== 'word' || before?.text === '.') continue
    const isFirst = !before || before.line < token.line || [';', '{', '}'].includes(before.text)
    const line = lineOf(index)
    const last = line.at(-1)!

    if (token.text === 'elif' || token.text === 'elseif') return say(token.from, token.to, 'JavaScript writes this as else if', 'It’s two words here.', change(token, 'else if'))
    if (isFirst && (token.text === 'def' || token.text === 'func' || token.text === 'fun') && next?.kind === 'word') {
      return say(token.from, token.to, 'JavaScript makes commands with function', `${token.text} is from another language.`, change(token, 'function'))
    }
    if (token.text === 'function' && next?.kind === 'word' && tokens[index + 2]?.text !== '(') {
      return say(next.from, next.to, `${next.text} needs ( ) after its name`, 'What the command is given goes between them, even when that’s nothing.', { label: 'Add ( )', edits: [{ from: next.to, to: next.to, insert: '()' }], unfinished: true })
    }
    if (['if', 'while', 'for', 'switch'].includes(token.text) && next?.text !== '(' && next?.text !== 'await') {
      const end = last.text === '{' || last.text === ':' ? last : null
      const from = next && next.line === token.line && next !== end ? next.from : null
      const to = end ? source.slice(0, end.from).trimEnd().length : last.to
      const edits = from === null ? undefined : [{ from, to: from, insert: '(' }, { from: to, to: end?.text === ':' ? end.to : to, insert: end?.text === ':' ? ') {' : ')' }]
      return say(token.from, last.to, `${token.text} needs round brackets`, token.text === 'for' ? 'What it goes through goes between ( and ).' : `What it ${token.text === 'switch' ? 'looks at' : 'tests'} goes between ( and ).`, { label: 'Add ( )', edits, unfinished: true })
    }
    if (token.text === 'for' && next?.text === '(') {
      const inside: Token[] = []
      let depth = 0
      for (let i = index + 1; i < tokens.length; i++) {
        if ('([{'.includes(tokens[i]!.text)) depth++
        if (')]}'.includes(tokens[i]!.text) && --depth === 0) break
        if (depth === 1) inside.push(tokens[i]!)
      }
      const semicolons = inside.filter(({ text }) => text === ';').length
      const commas = inside.filter(({ text }) => text === ',')
      const isEach = inside.some(({ text }) => text === 'of' || text === 'in')
      const colon = inside.find(({ text }) => text === ':')
      if (colon && inside.length < 7) return say(colon.from, colon.to, 'JavaScript uses “of” here', 'for (const thing of things) goes through a list.', change(colon, 'of'))
      if (!isEach && semicolons < 2) {
        const label = commas.length === 2 && !semicolons ? 'Change , to ;' : undefined
        return say(token.from, inside.at(-1)?.to ?? next.to, 'This for loop needs two ; inside', 'It has three parts: where to start, when to keep going, and what changes each round.', { label, edits: commas.map(({ from, to }) => ({ from, to, insert: ';' })), unfinished: true })
      }
    }
    if (token.text === 'else' && next?.text === '(' && last.text === '{') {
      return say(token.from, last.to, 'else doesn’t take a condition', 'To test something else, write else if.', { label: 'Change to else if', edits: [{ from: token.to, to: token.to, insert: ' if' }] })
    }
    if (isFirst && TYPE_WORDS.has(token.text) && next?.kind === 'word') {
      return say(token.from, token.to, 'JavaScript makes every box with let', `It works out the type by itself, so there’s no ${token.text} here.`, change(token, 'let'))
    }
    if (['let', 'const', 'var'].includes(token.text) && next?.line === token.line) {
      const [, name, after, third] = line
      if (name!.kind === 'number') return say(name!.from, name!.to, 'A name can’t start with a number', 'Put a letter first.')
      if (name!.kind === 'word' && RESERVED.has(name!.text)) return say(name!.from, name!.to, `${name!.text} is a word JavaScript already uses`, 'Pick another name for this box.')
      if (name!.kind === 'word' && after?.kind === 'word' && third?.text === '=') {
        const joined = name!.text + after.text[0]!.toUpperCase() + after.text.slice(1)
        return say(name!.from, after.to, 'A name can’t have a space in it', 'Join the words, with a capital letter where each new one starts.', { label: `Change to ${joined}`, edits: [{ from: name!.from, to: after.to, insert: joined }] })
      }
      if (name!.kind === 'word' && after && (after.kind === 'number' || after.kind === 'text' || (after.kind === 'word' && !['of', 'in'].includes(after.text)))) {
        return say(name!.from, after.to, 'The = is missing', 'It goes between the box’s name and what goes in it.', { label: 'Add =', edits: [{ from: name!.to, to: name!.to, insert: ' =' }], unfinished: true })
      }
      if (token.text === 'const' && name!.kind === 'word' && (!after || after.text === ';')) {
        return say(token.from, name!.to, 'const needs its value straight away', 'It always keeps the value it’s made with. For a box to fill later, use let.', { ...change(token, 'let'), unfinished: true })
      }
    }
    const sign = { and: '&&', or: '||', not: '!' }[token.text]
    if (sign && next && !['=', '.', '(', ')', ',', ';'].includes(token.text === 'not' ? '' : next.text) && (token.text === 'not' || (before && before.line === token.line))) {
      return say(token.from, token.to, `JavaScript writes “${token.text}” as ${sign}`, 'The word only works in some other languages.', { label: `Change to ${sign}`, edits: [{ from: token.from, to: token.text === 'not' ? next.from : token.to, insert: sign }] })
    }
    const isShow = token.text === 'print' || (token.text === 'log' && before?.text === '.') || token.text === 'console'
    const shown = token.text === 'console' ? tokens[index + 3] : next
    if (isShow && shown && shown.line === token.line && (shown.kind === 'text' || shown.kind === 'number') && shown.from <= error.pos) {
      const end = last.text === ';' ? last.from : last.to
      return say(token.from, last.to, 'console.log needs round brackets', 'What to show goes between ( and ).', { label: 'Add ( )', edits: [{ from: token.from, to: shown.from, insert: 'console.log(' }, { from: end, to: end, insert: ')' }] })
    }
    if (isFirst && (token.text === 'import' || token.text === 'export') && next?.text !== '(') {
      return say(token.from, last.to, 'PrograCode can’t bring in other files', `Everything has to be in one program here, so ${token.text} doesn’t work.`)
    }
    if (token.text === 'else' && !(before?.text === '}' || before?.text === ';' || (before && before.line < token.line)) && token.from >= error.pos) break
  }

  const again = /^Identifier '(.+?)' has already been declared/.exec(error.message)
  if (again) {
    const at = tokens.findIndex((token) => token.from === error.pos)
    const word = tokens[at - 1]
    const isPlain = word && ['let', 'const', 'var'].includes(word.text) && tokens[at + 1]?.text === '='
    return say(error.pos, error.pos + again[1]!.length, `There’s already a box called ${again[1]}`, 'Use let only once, when the box is made. After that, just use its name.', isPlain ? { label: `Remove ${word.text}`, edits: [{ from: word.from, to: error.pos, insert: '' }] } : {})
  }
  const found = tokens.find((token) => token.to > error.pos)
  if (/'return' outside of function/.test(error.message)) return say(error.pos, error.pos + 6, 'return only works inside a function', 'It hands an answer back to whoever called the function, and nothing did here.')
  if (/Unsyntactic (break|continue)/.test(error.message)) return say(error.pos, found?.to ?? error.pos, `${found?.text} only works inside a loop`, 'There’s no loop around this line for it to act on.')
  if (/Assigning to rvalue/.test(error.message)) return say(error.pos, found?.to ?? error.pos, 'This can’t be on the left of =', 'Only the name of a box can. To compare two things, use ===.')
  if (!found) return say(Math.max(0, source.trimEnd().length - 1), source.trimEnd().length, 'This isn’t finished yet', 'JavaScript reached the end of the program and still expected more.', { unfinished: true })
  if (found.text === 'else') return say(found.from, found.to, 'This else has no if before it', 'else comes straight after the } that closes an if.')
  const previous = tokens[tokens.indexOf(found) - 1]
  // Two values side by side, as in `[1 2]` or `add(a b)`.
  const isValue = (token?: Token) => token && token.kind !== 'sign' && !RESERVED.has(token.text)
  if (isValue(previous) && isValue(found) && previous!.line === found.line) {
    return say(previous!.from, found.to, 'Something is missing between these', `JavaScript can’t tell how ${previous!.text} and ${found.text} go together. Maybe a comma or a sign like + is missing.`, { unfinished: true })
  }
  return say(found.from, found.to, 'JavaScript can’t read this part', `It didn’t expect ${found.kind === 'text' ? 'this text' : found.text} here. Look for a missing or extra symbol just before it.`, { unfinished: true })
}

// When it can be read, but may not do what was meant

type Kind = 'text' | 'number' | 'bool' | 'list' | 'object' | 'table' | 'set' | 'function' | null

interface Box {
  kind: 'let' | 'const' | 'var' | 'function' | 'class' | 'param'
  /** Where it's made. */
  at: number
  end: number
  /** The function it belongs to. */
  home: AnyNode
  node?: FunctionNode
}

class Names {
  readonly boxes = new Map<string, Box>()
  readonly parent: Names | null

  constructor(parent: Names | null) {
    this.parent = parent
  }

  find(name: string): Box | undefined {
    return this.boxes.get(name) ?? this.parent?.find(name)
  }

  all(): string[] {
    return [...this.boxes.keys(), ...(this.parent?.all() ?? [])]
  }
}

const BUILT_IN = new Set(
  'console Math Number String Boolean Array Object JSON Date Map Set WeakMap WeakSet Promise Symbol BigInt RegExp Error TypeError RangeError SyntaxError ReferenceError EvalError URIError parseInt parseFloat isNaN isFinite NaN Infinity undefined prompt alert confirm setTimeout setInterval clearTimeout clearInterval globalThis structuredClone Intl Reflect Proxy process require encodeURIComponent decodeURIComponent encodeURI decodeURI queueMicrotask eval Function arguments performance URL Uint8Array Int32Array Float64Array ArrayBuffer atob btoa crypto TextEncoder TextDecoder'.split(' '),
)
const PAGE_ONLY = new Set(['document', 'window', 'localStorage', 'sessionStorage', 'fetch', 'location', 'navigator', 'history'])
const OTHER_WORDS: Record<string, string> = { True: 'true', False: 'false', TRUE: 'true', FALSE: 'false', None: 'null', NULL: 'null', nil: 'null', Null: 'null', self: 'this' }
const SHOW_WORDS = new Set(['print', 'println', 'printf', 'puts', 'echo', 'log', 'write', 'writeln'])

const PROTOTYPES: Record<Exclude<Kind, null | 'object' | 'function' | 'number' | 'bool'>, object> = { text: String.prototype, list: Array.prototype, table: Map.prototype, set: Set.prototype }
const TOOLS: Record<string, object> = { console, Math, JSON, Number, Object, Array, String, Date, Promise }
const describeKind: Record<Exclude<Kind, null>, string> = { text: 'text', number: 'a number', bool: 'true or false', list: 'a list', object: 'a thing with parts', table: 'a lookup table', set: 'a set', function: 'a function' }

const TEXT_BACK = new Set(['toUpperCase', 'toLowerCase', 'trim', 'replace', 'replaceAll', 'join', 'toString', 'toFixed', 'charAt', 'repeat', 'padStart', 'padEnd', 'substring', 'substr'])
const LIST_BACK = new Set(['split', 'map', 'filter', 'sort', 'reverse', 'flat'])
const NUMBER_BACK = new Set(['indexOf', 'lastIndexOf', 'push', 'charCodeAt', 'getFullYear', 'getTime'])
const BOOL_BACK = new Set(['includes', 'startsWith', 'endsWith', 'some', 'every', 'has', 'test'])

class Checker {
  readonly problems: Problem[] = []
  private source: string
  /** Everything each name is ever given, to work out what kind of thing it holds. */
  private given = new Map<string, (Expression | null)[]>()
  private home: AnyNode

  constructor(source: string, program: Program) {
    this.source = source
    this.home = program
    this.gather(program)
    const names = new Names(null)
    this.hoist(program, names)
    this.children(program, names)
  }

  private text(node: { start: number; end: number }) {
    return this.source.slice(node.start, node.end)
  }

  private report(node: { start: number; end: number }, title: string, detail: string, options?: Options) {
    this.problems.push(problemAt(this.source, node.start, node.end, title, detail, options))
  }

  // Which names exist where

  private gather(node: AnyNode) {
    const add = (name: string, value: Expression | null) => this.given.set(name, [...(this.given.get(name) ?? []), value])
    if (node.type === 'VariableDeclarator') {
      if (node.id.type === 'Identifier') {
        if (node.init) add(node.id.name, node.init)
      } else for (const name of namesIn(node.id)) add(name, null)
    }
    if (isFunction(node)) for (const name of node.params.flatMap(namesIn)) add(name, null)
    if (node.type === 'CatchClause') for (const name of namesIn(node.param)) add(name, null)
    if (node.type === 'ForOfStatement' || node.type === 'ForInStatement') for (const name of node.left.type === 'VariableDeclaration' ? node.left.declarations.flatMap(({ id }) => namesIn(id)) : []) add(name, null)
    if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier') {
      if (node.operator === '=') add(node.left.name, node.right)
      else if (node.operator === '+=' && this.kindOf(node.right) !== 'number') add(node.left.name, this.kindOf(node.right) === 'text' ? node.right : null)
    }
    for (const child of childrenOf(node)) this.gather(child.node)
  }

  /** Names made anywhere in a function with `var`, or by name with `function`, exist from its first line. */
  private hoist(node: AnyNode, names: Names) {
    for (const { node: child } of childrenOf(node)) {
      if (child.type === 'FunctionDeclaration' && child.id) names.boxes.set(child.id.name, { kind: 'function', at: node.start, end: node.start, home: this.home, node: child })
      if (isFunction(child)) continue
      if (child.type === 'VariableDeclaration' && child.kind === 'var') for (const name of child.declarations.flatMap(({ id }) => namesIn(id))) names.boxes.set(name, { kind: 'var', at: child.start, end: child.end, home: this.home })
      this.hoist(child, names)
    }
  }

  private declare(body: AnyNode[], names: Names) {
    for (const node of body) {
      if (node.type === 'VariableDeclaration' && node.kind !== 'var') {
        for (const { id, init, end } of node.declarations) {
          const made = init && isFunction(init) ? init : undefined
          for (const name of namesIn(id)) names.boxes.set(name, { kind: node.kind as 'let' | 'const', at: node.start, end, home: this.home, node: made })
        }
      }
      if (node.type === 'ClassDeclaration' && node.id) names.boxes.set(node.id.name, { kind: 'class', at: node.start, end: node.end, home: this.home })
    }
  }

  private children(node: AnyNode, names: Names) {
    let inner = names
    if (node.type === 'Program' || node.type === 'BlockStatement' || node.type === 'StaticBlock') {
      if (node.type !== 'Program') inner = new Names(names)
      this.declare(node.body, inner)
    } else if (node.type === 'SwitchStatement') {
      inner = new Names(names)
      this.declare(node.cases.flatMap((part) => part.consequent), inner)
    } else if (node.type === 'ForStatement' || node.type === 'ForOfStatement' || node.type === 'ForInStatement') {
      inner = new Names(names)
      const head = node.type === 'ForStatement' ? node.init : node.left
      if (head) this.declare([head], inner)
    } else if (node.type === 'CatchClause') {
      inner = new Names(names)
      for (const name of namesIn(node.param)) inner.boxes.set(name, { kind: 'let', at: node.start, end: node.start, home: this.home })
    }
    for (const { key, node: child } of childrenOf(node)) {
      if (this.isLabel(node, key)) continue
      this.visit(child, inner, node, key)
    }
  }

  /** Words that name a part of something, rather than a box. */
  private isLabel(node: AnyNode, key: string) {
    if (key === 'property') return node.type === 'MemberExpression' && !node.computed
    if (key === 'key') return 'computed' in node && !node.computed
    return key === 'label' || key === 'meta' || (key === 'property' && node.type === 'MetaProperty')
  }

  private visit(node: AnyNode, names: Names, parent: AnyNode, key: string) {
    if (isFunction(node)) return this.enter(node, names)
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      if (node.superClass) this.visit(node.superClass, names, node, 'superClass')
      const inner = new Names(names)
      if (node.id) inner.boxes.set(node.id.name, { kind: 'class', at: node.start, end: node.start, home: this.home })
      return this.children(node.body, inner)
    }
    if (node.type === 'VariableDeclarator') {
      this.pattern(node.id, names)
      if (node.init) {
        this.visit(node.init, names, node, 'init')
        this.uncalled(node.init)
      }
      return
    }
    if (node.type === 'Identifier') {
      if (!(parent.type === 'UnaryExpression' && parent.operator === 'typeof')) this.name(node, names, parent, key)
      return
    }
    if (node.type === 'AssignmentExpression') {
      this.assignment(node, names, parent)
      return
    }
    this.children(node, names)
    this.look(node, names, parent)
  }

  /** The values a pattern falls back on, as in `{ size = big }`. */
  private pattern(node: AnyNode | null | undefined, names: Names) {
    if (!node) return
    if (node.type === 'AssignmentPattern') {
      this.visit(node.right, names, node, 'right')
      this.pattern(node.left, names)
    } else if (node.type !== 'Identifier') for (const { key, node: child } of childrenOf(node)) if (key !== 'key') this.pattern(child.type === 'Property' ? child.value : child, names)
  }

  private enter(node: FunctionNode, names: Names) {
    const outer = this.home
    this.home = node
    const inner = new Names(names)
    if (node.type === 'FunctionExpression' && node.id) inner.boxes.set(node.id.name, { kind: 'function', at: node.start, end: node.start, home: node, node })
    for (const param of node.params) {
      for (const name of namesIn(param)) inner.boxes.set(name, { kind: 'param', at: node.start, end: node.start, home: node })
      this.pattern(param, inner)
    }
    if (node.body.type === 'BlockStatement') {
      this.hoist(node.body, inner)
      this.children(node.body, inner)
      this.checkAnswer(node)
    } else this.visit(node.body, inner, node, 'body')
    this.home = outer
  }

  // What kind of thing a value is

  private kindOf(node: AnyNode, depth = 0): Kind {
    if (depth > 6) return null
    switch (node.type) {
      case 'Literal':
        return typeof node.value === 'string' ? 'text' : typeof node.value === 'number' ? 'number' : typeof node.value === 'boolean' ? 'bool' : null
      case 'TemplateLiteral':
        return 'text'
      case 'ArrayExpression':
        return 'list'
      case 'ObjectExpression':
        return 'object'
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        return 'function'
      case 'Identifier': {
        const kinds = new Set((this.given.get(node.name) ?? [null]).map((value) => value && this.kindOf(value, depth + 1)))
        return kinds.size === 1 ? [...kinds][0]! : null
      }
      case 'UnaryExpression':
        return node.operator === '!' ? 'bool' : node.operator === '-' || node.operator === '+' ? 'number' : node.operator === 'typeof' ? 'text' : null
      case 'UpdateExpression':
        return 'number'
      case 'BinaryExpression': {
        if (/^([=!]==?|[<>]=?|in|instanceof)$/.test(node.operator)) return 'bool'
        if (node.operator !== '+') return 'number'
        const [left, right] = [this.kindOf(node.left, depth + 1), this.kindOf(node.right, depth + 1)]
        return left === 'text' || right === 'text' ? 'text' : left === 'number' && right === 'number' ? 'number' : null
      }
      case 'NewExpression':
        return ({ Map: 'table', Set: 'set', Array: 'list' } as Record<string, Kind>)[this.text(node.callee)] ?? null
      case 'MemberExpression':
        return !node.computed && this.text(node.property) === 'length' ? 'number' : null
      case 'CallExpression': {
        const name = this.text(node.callee)
        if (['prompt', 'String'].includes(name)) return 'text'
        if (['Number', 'parseInt', 'parseFloat'].includes(name) || /^Math\.\w+$/.test(name)) return 'number'
        if (node.callee.type !== 'MemberExpression' || node.callee.computed) return null
        const method = this.text(node.callee.property)
        return TEXT_BACK.has(method) ? 'text' : LIST_BACK.has(method) ? 'list' : NUMBER_BACK.has(method) ? 'number' : BOOL_BACK.has(method) ? 'bool' : null
      }
      default:
        return null
    }
  }

  /** Whether this is an answer somebody typed, and still text. */
  private isTyped(node: AnyNode): boolean {
    if (node.type === 'CallExpression') return this.text(node.callee) === 'prompt'
    if (node.type !== 'Identifier') return false
    const values = this.given.get(node.name) ?? []
    return values.length > 0 && values.every((value) => value?.type === 'CallExpression' && this.text(value.callee) === 'prompt')
  }

  // The checks

  private name(node: AnyNode & { type: 'Identifier' }, names: Names, parent: AnyNode, key: string) {
    const { name } = node
    const box = names.find(name)
    if (box) {
      if (box.home === this.home && ['let', 'const', 'class'].includes(box.kind) && node.start < box.end) {
        this.report(node, node.start > box.at ? `${name} is used while it’s being made` : `${name} isn’t made until further down`, 'JavaScript runs from top to bottom, so make the box on a line above this one.')
      }
      return
    }
    if (BUILT_IN.has(name)) return
    const change = (to: string): Options => ({ label: `Change to ${to}`, edits: [{ from: node.start, to: node.end, insert: to }] })
    if (PAGE_ONLY.has(name)) return this.report(node, 'There’s no web page here', `${name} belongs to a web page, and PrograCode runs JavaScript on its own. Use console.log to show things.`)
    if (Object.hasOwn(OTHER_WORDS, name)) return this.report(node, `JavaScript spells this ${OTHER_WORDS[name]}`, 'Capital letters and exact spelling matter here.', change(OTHER_WORDS[name]!))

    if (parent.type === 'CallExpression' && key === 'callee') {
      const [first] = parent.arguments
      if (SHOW_WORDS.has(name)) return this.report(node, 'JavaScript shows things with console.log', `${name} on its own isn’t a command here.`, change('console.log'))
      if (name === 'input') return this.report(node, 'JavaScript asks with prompt', 'input is from Python.', change('prompt'))
      if (name === 'len' && first) return this.report(parent, 'JavaScript asks for the length another way', 'len( ) is from Python. Here, .length goes after the text or list.', { label: 'Use .length', edits: [{ from: parent.start, to: parent.end, insert: `${this.text(first)}.length` }] })
      const turn = { int: 'Number', float: 'Number', str: 'String' }[name]
      if (turn) return this.report(node, `JavaScript does this with ${turn}`, `${name}( ) is from Python.`, change(turn))
      if (name === 'range') return this.report(node, 'JavaScript has no range', 'To repeat a number of times, use for (let i = 0; i < 5; i++).')
    }
    if (/^(System|Console|cout|std)$/.test(name)) {
      const call = /^(System\.out\.print(ln)?|Console\.(Write|WriteLine|log))(?=\()/.exec(this.source.slice(node.start))?.[0]
      return this.report(node, 'JavaScript shows things with console.log', `${name} is from another language.`, call ? { label: 'Use console.log', edits: [{ from: node.start, to: node.start + call.length, insert: 'console.log' }] } : {})
    }
    const close = nearest(name, names.all()) ?? nearest(name, [...BUILT_IN])
    if (close) return this.report(node, `Did you mean ${close}?`, `Nothing is called ${name}, but ${close} is very close.`, change(close))
    if (this.given.has(name)) return
    this.report(node, `JavaScript doesn’t know ${name}`, 'Make it on a line above this one, check the spelling, or put quotes around it if it’s text.', { unfinished: true })
  }

  private assignment(node: AnyNode & { type: 'AssignmentExpression' }, names: Names, parent: AnyNode) {
    this.visit(node.right, names, node, 'right')
    this.uncalled(node.right)
    const { left } = node
    if (left.type !== 'Identifier') {
      if (left.type === 'MemberExpression') this.visit(left, names, node, 'left')
      return
    }
    const box = names.find(left.name)
    if (!box) {
      const close = nearest(left.name, names.all())
      if (close || node.operator !== '=') return this.name(left, names, node, 'left')
      const isLine = parent.type === 'ExpressionStatement'
      const isFirst = this.given.get(left.name)?.[0] === node.right
      if (isFirst) this.report(left, `Make ${left.name} with let first`, 'Without it, the box belongs to the whole program, and a spelling mistake quietly makes a new one.', { severity: 'warning', ...(isLine ? { label: 'Add let', edits: [{ from: left.start, to: left.start, insert: 'let ' }] } : {}) })
      return
    }
    // `if (x = 5)` gets its own message, because it was meant to compare.
    const isTest = 'test' in parent && parent.test === node && node.operator === '='
    if (box.kind !== 'const') this.name(left, names, node, 'left')
    else if (!isTest) this.changesConst(left, left.name, box)
    if (node.operator === '+=' && this.kindOf(left) === 'number' && this.isTyped(node.right)) this.joinsText(node.right, node.right)
  }

  private changesConst(node: AnyNode, name: string, box: Box) {
    this.report(node, `${name} can’t be changed`, 'It was made with const, which means it always keeps its first value. Use let for a box that changes.', { label: 'Make it with let', edits: [{ from: box.at, to: box.at + 5, insert: 'let' }] })
  }

  private joinsText(node: AnyNode, wrapped: AnyNode) {
    this.report(node, 'This joins text, it doesn’t add', `${wrapped.type === 'CallExpression' ? 'What prompt gives back' : this.text(wrapped)} is text, even when somebody types a number. So 5 + 1 would give 51.`, {
      severity: 'warning',
      label: 'Turn it into a number',
      edits: [{ from: wrapped.start, to: wrapped.start, insert: 'Number(' }, { from: wrapped.end, to: wrapped.end, insert: ')' }],
    })
  }

  /** Checks that only need the piece of code itself, and what its names hold. */
  private look(node: AnyNode, names: Names, parent: AnyNode) {
    switch (node.type) {
      case 'IfStatement':
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'ForStatement': {
        const { test } = node
        if (test?.type === 'AssignmentExpression' && test.operator === '=') {
          const at = this.source.indexOf('=', test.left.end)
          this.report(test, 'Use === to compare', 'One = puts a value in a box. Three ask whether two things are the same.', { label: 'Change to ===', edits: [{ from: at, to: at + 1, insert: '===' }] })
        }
        const body = node.type === 'IfStatement' ? node.consequent : node.body
        if (body.type === 'EmptyStatement' && (node.type === 'IfStatement' || /^\s*\{/.test(this.source.slice(node.end)))) {
          const word = node.type === 'IfStatement' ? 'if' : node.type === 'ForStatement' ? 'for' : 'while'
          this.report(body, `This ; ends the ${word} too early`, 'So the block after it always runs once, whatever the test says.', { severity: 'warning', label: 'Remove ;', edits: [{ from: body.start, to: body.end, insert: '' }] })
        }
        if (node.type === 'ForStatement') this.checkPastTheEnd(node)
        break
      }
      case 'ExpressionStatement': {
        const { expression } = node
        if (expression.type === 'BinaryExpression' && /^===?$/.test(expression.operator) && expression.left.type !== 'Literal') {
          const at = this.source.indexOf(expression.operator, expression.left.end)
          this.report(expression, 'This compares, but doesn’t store anything', `${expression.operator} asks a question. One = puts a value in the box.`, { label: 'Change to =', edits: [{ from: at, to: at + expression.operator.length, insert: '=' }] })
        }
        this.uncalled(expression)
        break
      }
      case 'UpdateExpression': {
        const box = node.argument.type === 'Identifier' ? names.find(node.argument.name) : undefined
        if (box?.kind === 'const') this.changesConst(node.argument, this.text(node.argument), box)
        break
      }
      case 'BinaryExpression':
        this.checkPair(node)
        break
      case 'CallExpression':
        this.checkCall(node, names)
        break
      case 'MemberExpression':
        this.checkMember(node, names, parent)
        break
      default:
    }
  }

  private checkPair(node: AnyNode & { type: 'BinaryExpression' }) {
    const { left, right, operator } = node
    if (left.type === 'PrivateIdentifier') return
    if (/^[<>]=?$/.test(operator) && left.type === 'BinaryExpression' && /^[<>]=?$/.test(left.operator)) {
      this.report(node, 'Compare one pair at a time', 'JavaScript works out the first part, then compares true or false with the rest.', { severity: 'warning', label: 'Split with &&', edits: [{ from: left.end, to: left.end, insert: ` && ${this.text(left.right)}` }] })
    }
    const [a, b] = [this.kindOf(left), this.kindOf(right)]
    if (operator === '+' && ((this.isTyped(left) && b === 'number') || (this.isTyped(right) && a === 'number'))) this.joinsText(node, this.isTyped(left) ? left : right)
    if (!/^[=!]==$/.test(operator) || !a || !b || a === b || (a !== 'text' && b !== 'text') || (a !== 'number' && b !== 'number')) return
    const [words, number] = a === 'text' ? [left, right] : [right, left]
    const isLiteral = words.type === 'Literal' && /^"?'?-?\d+(\.\d+)?'?"?$/.test(this.text(words))
    this.report(node, operator === '===' ? 'These can never be the same' : 'These are always different', `${this.text(words)} is text and ${this.text(number)} is a number, and ${operator} also looks at the kind of thing.`, {
      severity: 'warning',
      label: isLiteral ? 'Remove the quotes' : 'Turn it into a number',
      edits: isLiteral ? [{ from: words.start, to: words.end, insert: String((words as { value: unknown }).value) }] : [{ from: words.start, to: words.start, insert: 'Number(' }, { from: words.end, to: words.end, insert: ')' }],
    })
  }

  private checkCall(node: AnyNode & { type: 'CallExpression' }, names: Names) {
    const { callee } = node
    if (this.text(callee) === 'console.log') for (const arg of node.arguments) if (arg.type !== 'SpreadElement') this.uncalled(arg)
    if (callee.type !== 'Identifier') return
    const box = names.find(callee.name)
    if (box?.kind === 'class') {
      this.report(node, `Making a ${callee.name} needs the word new`, `new ${callee.name}( ) makes a fresh one.`, { label: 'Add new', edits: [{ from: node.start, to: node.start, insert: 'new ' }] })
      return
    }
    const made = box?.node
    // Only when it's certain which function this is.
    if (!made || (this.given.get(callee.name)?.length ?? 0) > 1 || node.arguments.some((arg) => arg.type === 'SpreadElement') || made.params.some((param) => param.type === 'RestElement')) return
    if (this.text(made.body).includes('arguments')) return
    const needed = made.params.filter((param) => param.type !== 'AssignmentPattern')
    const given = node.arguments.length
    if (given >= needed.length && given <= made.params.length) return
    const isShort = given < needed.length
    const count = isShort ? needed.length : made.params.length
    const values = count === 0 ? 'nothing between its ( )' : `${count} ${count === 1 ? 'value' : 'values'}`
    this.report(node, isShort ? `${callee.name} needs ${values}` : count ? `${callee.name} only takes ${values}` : `${callee.name} doesn’t take anything between its ( )`, isShort ? `It’s waiting for ${needed.map((param) => this.text(param)).join(', ')}. Anything missing will be undefined.` : `This line gives it ${given}. The extra ones are ignored.`, { severity: 'warning', unfinished: isShort })
  }

  private checkMember(node: AnyNode & { type: 'MemberExpression' }, names: Names, parent: AnyNode) {
    if (node.computed || node.property.type !== 'Identifier') return
    const { property, object } = node
    const { name } = property
    const change = (to: string): Options => ({ label: `Change to ${to}`, edits: [{ from: property.start, to: property.end, insert: to }] })
    const isCall = parent.type === 'CallExpression' && parent.callee === node

    if (object.type === 'Identifier' && Object.hasOwn(TOOLS, object.name) && !names.find(object.name)) {
      const tool = TOOLS[object.name]!
      if (name in tool) return
      const close = object.name === 'console' && SHOW_WORDS.has(name.toLowerCase()) ? 'log' : nearest(name, Object.getOwnPropertyNames(tool))
      this.report(property, close ? `Did you mean ${close}?` : `${object.name} has no ${name}`, close ? `${object.name} has no ${name}, but it does have ${close}.` : 'Check the spelling after the dot.', close ? change(close) : {})
      return
    }
    const kind = this.kindOf(object)
    if (!kind || !(kind in PROTOTYPES)) return
    const facts = PROTOTYPES[kind as keyof typeof PROTOTYPES]
    const size = kind === 'table' || kind === 'set' ? 'size' : 'length'
    if (name === size || (/^(length|size|count|len)$/i.test(name) && !(name in facts))) {
      const end = isCall ? parent.end : property.end
      if (name === size && !isCall) return
      this.report(property, name === size ? `${size} doesn’t take ( )` : `Here the length is .${size}`, name === size ? 'It’s a value that’s kept, not something to do.' : `${describeKind[kind][0]!.toUpperCase()}${describeKind[kind].slice(1)} uses this word for it.`, { label: name === size ? 'Remove ( )' : `Change to ${size}`, edits: [{ from: property.start, to: end, insert: size }] })
      return
    }
    if (name in facts || (parent.type === 'AssignmentExpression' && parent.left === node)) return
    const usual = kind === 'list' && ['add', 'append', 'push_back'].includes(name) ? 'push' : kind === 'text' && /^(upper|to_?upper)$/i.test(name) ? 'toUpperCase' : kind === 'text' && /^(lower|to_?lower)$/i.test(name) ? 'toLowerCase' : null
    const close = usual ?? nearest(name, Object.getOwnPropertyNames(facts))
    this.report(property, close ? `Did you mean ${close}?` : `${describeKind[kind][0]!.toUpperCase()}${describeKind[kind].slice(1)} has no ${name}`, close ? `There’s no ${name} here, but there is ${close}.` : 'Check the spelling after the dot, and what kind of thing comes before it.', close ? change(close) : {})
  }

  /** `name.toUpperCase` without its ( ) is the command itself, not its answer. */
  private uncalled(node: AnyNode) {
    if (node.type !== 'MemberExpression' || node.computed || node.property.type !== 'Identifier') return
    const kind = this.kindOf(node.object)
    if (!kind || !(kind in PROTOTYPES) || node.property.name === 'length' || node.property.name === 'size') return
    const facts = PROTOTYPES[kind as keyof typeof PROTOTYPES] as Record<string, unknown>
    if (typeof facts[node.property.name] !== 'function') return
    this.report(node.property, `${node.property.name} needs ( ) after it`, 'It’s something to do, not a value that’s kept.', { label: 'Add ( )', edits: [{ from: node.end, to: node.end, insert: '()' }] })
  }

  /** A function that works something out on its last line, but never returns it. */
  private checkAnswer(node: FunctionNode) {
    if (node.body.type !== 'BlockStatement') return
    const last = node.body.body.at(-1)
    if (last?.type !== 'ExpressionStatement' || last.expression.type !== 'BinaryExpression' || /^[=!]==?$/.test(last.expression.operator)) return
    this.report(last, 'This answer never leaves the function', 'It’s worked out, then forgotten. return hands it back to whoever called the function.', { severity: 'warning', label: 'Add return', edits: [{ from: last.start, to: last.start, insert: 'return ' }] })
  }

  /** `i <= list.length` goes one step too far. */
  private checkPastTheEnd(node: AnyNode & { type: 'ForStatement' }) {
    const { test } = node
    if (test?.type !== 'BinaryExpression' || test.operator !== '<=' || test.left.type !== 'Identifier') return
    const size = /^([\w$]+)\.length$/.exec(this.text(test.right))?.[1]
    if (!size || !new RegExp(`\\b${size.replace(/\$/g, '\\$')}\\[${test.left.name}\\]`).test(this.text(node.body))) return
    const at = this.source.indexOf('<=', test.left.end)
    this.report(test, 'This loop goes one step too far', 'Counting starts at 0, so the last position is the length minus 1.', { severity: 'warning', label: 'Change to <', edits: [{ from: at, to: at + 2, insert: '<' }] })
  }
}
