import { closerOf, type Edit, openerOf, type Problem } from '../../lib/problems'
import type {
  ArrayExpression,
  BlockStatement,
  Broken,
  ClassDeclaration,
  Expression,
  FunctionDeclaration,
  Identifier,
  IfStatement,
  Literal,
  Pattern,
  Program,
  Statement,
  SwitchCase,
  TypeRef,
  VariableDeclaration,
  VariableDeclarator,
} from './ast'
import type { Dialect } from './dialects'
import { lex, type Token } from './lexer'

const MODIFIERS = new Set(['public', 'private', 'protected', 'static', 'final', 'abstract', 'virtual', 'override', 'readonly', 'internal', 'const', 'sealed', 'partial', 'synchronized', 'inline', 'constexpr'])
const SIZE_WORDS = new Set(['unsigned', 'signed', 'long', 'short', 'int', 'char', 'double'])
const ASSIGNMENTS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '??='])
const BINARY: Record<string, number> = {
  '??': 1, '||': 2, '&&': 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, instanceof: 8, is: 8, '<<': 9, '>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11,
}

/** Thrown when a statement can't be read. Caught by the statement around it, which then skips ahead. */
class CannotRead extends Error {
  problem: Problem

  constructor(problem: Problem) {
    super(problem.title)
    this.problem = problem
  }
}

export interface Parsed {
  program: Program
  problems: Problem[]
}

export function parse(source: string, dialect: Dialect): Parsed {
  const problems: Problem[] = []
  const parser = new Parser(source, dialect, lex(source, dialect, problems), problems)
  return { program: parser.program(), problems }
}

const indentAt = (source: string, position: number) => /^[ \t]*/.exec(source.slice(source.lastIndexOf('\n', position - 1) + 1))![0]

/** Uses the indentation to work out which { was never closed, when there are more { than }. */
function findUnclosed(source: string, tokens: Token[]): Map<number, number> {
  const found = new Map<number, number>()
  const isBrace = (token: Token, text: string) => token.kind === 'op' && token.text === text
  let extra = tokens.filter((token) => isBrace(token, '{')).length - tokens.filter((token) => isBrace(token, '}')).length
  if (extra <= 0) return found
  const depthOf = (index: number) => indentAt(source, tokens[index]!.from).length
  const startsLine = (index: number) => index === 0 || tokens[index]!.line > tokens[index - 1]!.line
  const open: number[] = []
  const missing: number[] = []
  tokens.forEach((token, index) => {
    if (isBrace(token, '{')) open.push(index)
    if (!isBrace(token, '}')) return
    while (extra > 0 && open.length > 1 && startsLine(index) && depthOf(index) < depthOf(open.at(-1)!)) {
      missing.push(open.pop()!)
      extra--
    }
    open.pop()
  })
  for (const index of [...missing, ...open]) {
    let end = index + 1
    while (tokens[end]!.kind !== 'end' && !(startsLine(end) && depthOf(end) <= depthOf(index))) end++
    found.set(index, end)
  }
  return found
}

class Parser {
  private index = 0
  private source: string
  private dialect: Dialect
  private tokens: Token[]
  private problems: Problem[]
  private className: string | null = null
  /** Blocks that are missing their }, and the token where each one most likely ended. */
  private unclosed: Map<number, number>

  constructor(source: string, dialect: Dialect, tokens: Token[], problems: Problem[]) {
    this.source = source
    this.dialect = dialect
    this.tokens = tokens
    this.problems = problems
    this.unclosed = findUnclosed(source, tokens)
  }

  // Moving through the tokens

  private get token() {
    return this.tokens[this.index]!
  }
  private get atEnd() {
    return this.token.kind === 'end'
  }
  private get previous() {
    return this.tokens[Math.max(0, this.index - 1)]!
  }
  private peek(offset = 1) {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)]!
  }
  private is(...texts: string[]) {
    const { kind, text } = this.token
    return (kind === 'op' || kind === 'name') && texts.includes(text)
  }
  private next() {
    const token = this.token
    if (token.kind !== 'end') this.index++
    return token
  }
  private accept(...texts: string[]) {
    return this.is(...texts) ? this.next() : null
  }

  private base(from: Token | { start: number; loc: { start: { line: number } } }) {
    const start = 'from' in from ? from.from : from.start
    const line = 'from' in from ? from.line : from.loc.start.line
    return { start, end: Math.max(start, this.previous.to), loc: { start: { line }, end: { line: this.previous.line } } }
  }

  // Problems

  private report(at: { from: number; to: number; line: number }, title: string, detail: string, options: { label?: string; edits?: Edit[]; unfinished?: boolean; severity?: Problem['severity'] } = {}): Problem {
    const { label, edits, unfinished = false, severity = 'error' } = options
    return { from: at.from, to: Math.max(at.to, at.from + 1), line: at.line, severity, title, detail, fix: label && edits ? { label, edits } : undefined, unfinished }
  }

  private missing(what: string, title: string, detail: string) {
    const { to, line } = this.previous
    this.problems.push(this.report({ from: Math.max(0, to - 1), to, line }, title, detail, { label: `Add ${what}`, edits: [{ from: to, to, insert: what }], unfinished: true }))
  }

  private cannotRead(): never {
    const at = this.atEnd ? this.previous : this.token
    const { name } = this.dialect
    throw new CannotRead(
      this.report(
        at,
        'PrograCode can’t read this part',
        `Check for a missing or extra symbol. If it’s more advanced ${name}, it may be right, but only the beginner parts of ${name} work here.`,
        { unfinished: true },
      ),
    )
  }

  private unsupported(at: Token, what: string): never {
    throw new CannotRead(
      this.report(at, `PrograCode doesn’t know ${what} yet`, `This may be correct ${this.dialect.name}, but only the beginner parts of ${this.dialect.name} work here.`),
    )
  }

  private expect(text: string) {
    if (this.is(text)) return this.next()
    // A line that stops short is most likely just missing this one symbol.
    const stops = this.atEnd || this.token.line > this.previous.line || this.is(';', '{', '}')
    if ((text === ')' || text === ']') && stops) {
      this.missing(text, `This line is missing a ${text}`, `Every ${openerOf(text)} needs a matching ${text}.`)
      return this.previous
    }
    return this.cannotRead()
  }

  private endStatement() {
    if (this.accept(';')) return
    const stops = this.atEnd || this.token.line > this.previous.line || this.is('}')
    if (!stops) this.cannotRead()
    this.missing(';', 'This line needs a ;', `${this.dialect.name} uses ; to show where each instruction ends.`)
  }

  // Statements

  program(): Program {
    const body: Statement[] = []
    while (!this.atEnd) {
      const stray = this.accept('}')
      if (stray) {
        this.problems.push(
          this.report(stray, 'This } has no partner', 'Every } needs a matching { before it.', { label: 'Remove }', edits: [{ from: stray.from, to: stray.to, insert: '' }] }),
        )
        continue
      }
      body.push(this.statement(true))
    }
    return { body }
  }

  private statement(topLevel = false): Statement {
    const start = this.token
    const before = this.index
    try {
      return this.readStatement(topLevel)
    } catch (error) {
      if (!(error instanceof CannotRead)) throw error
      this.problems.push(error.problem)
      return this.skipBroken(start, before)
    }
  }

  /** Moves past a line that couldn't be read, still reading any block it opened. */
  private skipBroken(start: Token, before: number): Broken {
    // An error on a later line belongs there, so start skipping from wherever reading stopped.
    const { line } = this.atEnd ? this.previous : this.token
    let body: Statement[] = []
    while (!this.atEnd && this.token.line === line) {
      if (this.is('{')) {
        body = this.block().body
        break
      }
      if (this.is('}')) break
      this.next()
    }
    if (this.index === before) this.next()
    return { type: 'Broken', keyword: start.text, body, ...this.base(start) }
  }

  private block(): BlockStatement {
    const opened = this.index
    const open = this.next()
    const body: Statement[] = []
    while (!this.blockEnds(opened)) body.push(this.statement())
    this.closeBlock(open, opened)
    return { type: 'BlockStatement', body, ...this.base(open) }
  }

  private blockEnds(opened: number) {
    return this.atEnd || this.is('}') || this.unclosed.get(opened) === this.index
  }

  private closeBlock(open: Token, opened: number) {
    if (!this.unclosed.has(opened) && this.accept('}')) return
    const indent = indentAt(this.source, open.from)
    const lineStart = this.source.lastIndexOf('\n', this.token.from - 1) + 1
    const edit = this.atEnd
      ? { from: this.source.trimEnd().length, insert: `\n${indent}}` }
      : { from: lineStart, insert: `${indent}}\n` }
    this.problems.push(
      this.report(open, 'This { is never closed', 'Every { needs a matching } where the block ends.', { label: 'Add }', edits: [{ from: edit.from, to: edit.from, insert: edit.insert }], unfinished: true }),
    )
  }

  /** The body of an if or a loop: a block, or a single statement. */
  private body(): Statement {
    if (this.is('{')) return this.block()
    if (this.atEnd || this.is('}')) {
      const { to, line } = this.previous
      this.problems.push(
        this.report({ from: to - 1, to, line }, 'Nothing is inside this block yet', 'What it controls goes between { and }.', { label: 'Add { }', edits: [{ from: to, to, insert: ' {\n}' }], unfinished: true }),
      )
      return { type: 'BlockStatement', body: [], start: to, end: to, loc: { start: { line }, end: { line } } }
    }
    return this.statement()
  }

  private readStatement(topLevel: boolean): Statement {
    const start = this.token
    const { id } = this.dialect
    if (start.kind === 'directive') {
      this.next()
      return { type: 'ImportDeclaration', source: { value: start.text.replace(/^#\s*\w*\s*/, '').replace(/[<>"]/g, '') }, ...this.base(start) }
    }
    if (this.accept(';')) return { type: 'EmptyStatement', ...this.base(start) }
    if (this.is('{')) return this.block()
    if (this.is('@')) {
      this.next()
      this.next()
      return this.readStatement(topLevel)
    }

    switch (start.kind === 'name' ? start.text : '') {
      case 'if':
        return this.ifStatement()
      case 'elif':
        this.problems.push(
          this.report(start, `${this.dialect.name} writes this as else if`, '“elif” is Python. Here it’s two words.', { label: 'Change to else if', edits: [{ from: start.from, to: start.to, insert: 'else if' }] }),
        )
        return this.ifStatement()
      case 'else': {
        this.next()
        this.problems.push(this.report(start, 'This else has no if', 'else has to come straight after the } of an if.'))
        return this.body()
      }
      case 'while': {
        this.next()
        const test = this.condition()
        return { type: 'WhileStatement', test, body: this.body(), ...this.base(start) }
      }
      case 'do': {
        this.next()
        const body = this.body()
        if (!this.accept('while')) this.cannotRead()
        const test = this.condition()
        this.endStatement()
        return { type: 'DoWhileStatement', body, test, ...this.base(start) }
      }
      case 'for':
      case 'foreach':
        return this.forStatement()
      case 'switch':
        return this.switchStatement()
      case 'return':
      case 'throw': {
        this.next()
        const stops = this.is(';', '}') || this.atEnd || this.token.line > start.line
        const argument = stops ? null : this.expression()
        this.endStatement()
        return { type: start.text === 'return' ? 'ReturnStatement' : 'ThrowStatement', argument, ...this.base(start) }
      }
      case 'break':
      case 'continue':
        this.next()
        this.endStatement()
        return { type: start.text === 'break' ? 'BreakStatement' : 'ContinueStatement', ...this.base(start) }
      case 'try':
        return this.tryStatement()
      case 'new':
        // `new Dog("Rex").bark();` makes a thing without a box to keep it in.
        return this.expressionStatement()
      case 'import':
      case 'package':
      case 'using':
      case 'namespace': {
        if (id === 'c') break
        const words: string[] = []
        while (!this.atEnd && this.token.line === start.line && !this.is(';', '{')) words.push(this.next().text)
        if (words.length < 2) this.cannotRead()
        if (start.text === 'namespace' && this.is('{')) return this.block()
        this.endStatement()
        return { type: 'ImportDeclaration', source: { value: words.slice(1).filter((word) => word !== 'namespace').join('') }, ...this.base(start) }
      }
      case 'typedef':
      case 'enum':
      case 'interface':
      case 'record':
      case 'template':
        return this.unsupported(start, start.text)
      default:
    }
    return this.declaration(topLevel) ?? this.expressionStatement()
  }

  private expressionStatement(): Statement {
    const start = this.token
    const expression = this.expression()
    this.endStatement()
    return { type: 'ExpressionStatement', expression, ...this.base(start) }
  }

  /** `( … )` after if or while, forgiving a missing pair of brackets. */
  private condition(): Expression {
    const word = this.previous
    if (!this.is('(')) {
      if (this.atEnd || this.token.line > word.line) this.cannotRead()
      const test = this.expression()
      this.problems.push(
        this.report(
          { from: test.start, to: test.end, line: word.line },
          `${word.text} needs round brackets`,
          'What it tests goes between ( and ).',
          { label: 'Add ( )', edits: [{ from: test.start, to: test.start, insert: '(' }, { from: test.end, to: test.end, insert: ')' }], unfinished: true },
        ),
      )
      return this.afterCondition(test)
    }
    this.next()
    const test = this.expression()
    this.expect(')')
    return this.afterCondition(test)
  }

  private afterCondition(test: Expression): Expression {
    if (test.type === 'AssignmentExpression' && test.operator === '=') {
      const at = this.source.indexOf('=', test.left.end)
      this.problems.push(
        this.report(
          { from: at, to: at + 1, line: test.loc.start.line },
          'Use == to compare',
          'One = stores a value. Two == asks whether two things are equal.',
          { label: 'Change to ==', edits: [{ from: at, to: at + 1, insert: '==' }], severity: this.dialect.id === 'c' || this.dialect.id === 'cpp' ? 'warning' : 'error' },
        ),
      )
    }
    const colon = this.is(':') ? this.next() : null
    if (colon) {
      const hasBlock = this.is('{')
      this.problems.push(
        this.report(colon, `${this.dialect.name} doesn’t use : here`, 'Python ends this line with a colon. Here, the block goes between { and }.', {
          label: hasBlock ? 'Remove :' : 'Change to {',
          edits: [{ from: colon.from, to: colon.to, insert: hasBlock ? '' : ' {' }],
        }),
      )
    }
    const semicolon = this.is(';') && this.token.line === this.previous.line ? this.token : null
    if (semicolon && this.previous.text === ')' && this.tokens[this.index + 1]?.text === '{') {
      this.next()
      this.problems.push(
        this.report(semicolon, 'This ; ends the line too early', 'With a ; here, the block below isn’t controlled by this line.', { label: 'Remove ;', edits: [{ from: semicolon.from, to: semicolon.to, insert: '' }] }),
      )
    }
    return test
  }

  private ifStatement(): IfStatement {
    const start = this.next()
    const test = this.condition()
    const consequent = this.body()
    let alternate: Statement | null = null
    if (this.is('elif')) alternate = this.statement()
    else if (this.accept('else')) alternate = this.is('if') ? this.statement() : this.body()
    return { type: 'IfStatement', test, consequent, alternate, ...this.base(start) }
  }

  private forStatement(): Statement {
    const start = this.next()
    if (!this.is('(')) this.cannotRead()
    this.next()

    // for (int n : numbers) and foreach (int n in numbers)
    const each = this.index
    const type = this.type()
    if (type && this.token.kind === 'name' && ['in', ':'].includes(this.peek().text)) {
      const name = this.identifier()
      this.next()
      const right = this.is('{') ? this.arrayLiteral() : this.expression()
      this.expect(')')
      const id = { ...name, typeRef: type }
      const left: VariableDeclaration = { type: 'VariableDeclaration', kind: type.name, declarations: [{ ...name, type: 'VariableDeclarator', id, init: null, typeRef: type }], start: name.start, end: name.end, loc: name.loc }
      return { type: 'ForOfStatement', left, right, body: this.body(), ...this.base(start) }
    }
    this.index = each
    if (start.text === 'foreach') this.cannotRead()

    let init: VariableDeclaration | Expression | null = null
    if (!this.is(';')) {
      const declared = this.type() && this.token.kind === 'name'
      this.index = each
      init = declared ? this.variables(this.type()!, start) : this.expression()
    }
    if (!this.accept(';')) this.cannotRead()
    const test = this.is(';') ? null : this.expression()
    if (!this.accept(';')) this.cannotRead()
    let update: Expression | null = this.is(')') ? null : this.expression()
    while (update && this.accept(',')) update = { type: 'BinaryExpression', operator: ',', left: update, right: this.expression(), ...this.base(update) }
    this.expect(')')
    if (test) this.afterCondition(test)
    return { type: 'ForStatement', init, test, update, body: this.body(), ...this.base(start) }
  }

  private switchStatement(): Statement {
    const start = this.next()
    this.expect('(')
    const discriminant = this.expression()
    this.expect(')')
    if (!this.is('{')) this.cannotRead()
    const opened = this.index
    const open = this.next()
    const cases: SwitchCase[] = []
    while (!this.blockEnds(opened)) {
      const from = this.token
      if (!this.is('case', 'default')) this.cannotRead()
      const test = this.next().text === 'case' ? this.expression() : null
      if (this.is('->', '=>')) this.unsupported(this.token, `a switch with ${this.token.text}`)
      if (!this.accept(':')) this.missing(':', `This ${from.text} line needs a colon`, 'The “:” says “what comes next belongs to this case”.')
      const consequent: Statement[] = []
      while (!this.blockEnds(opened) && !this.is('case', 'default')) consequent.push(this.statement())
      cases.push({ type: 'SwitchCase', test, consequent, ...this.base(from) })
    }
    this.closeBlock(open, opened)
    return { type: 'SwitchStatement', discriminant, cases, ...this.base(start) }
  }

  private tryStatement(): Statement {
    const start = this.next()
    if (!this.is('{')) this.unsupported(this.token, 'this kind of try')
    const block = this.block()
    let handler: (Statement & { type: 'TryStatement' })['handler'] = null
    let finalizer: BlockStatement | null = null
    if (this.is('catch')) {
      const from = this.next()
      let param: Pattern | null = null
      if (this.accept('(')) {
        if (!this.accept('...')) {
          const typeRef = this.type()
          if (!typeRef) this.cannotRead()
          param = this.token.kind === 'name' ? { ...this.identifier(), typeRef: typeRef! } : null
        }
        this.expect(')')
      }
      if (!this.is('{')) this.cannotRead()
      const body = this.block()
      handler = { param, body, ...this.base(from) }
    }
    if (this.accept('finally')) {
      if (!this.is('{')) this.cannotRead()
      finalizer = this.block()
    }
    return { type: 'TryStatement', block, handler, finalizer, ...this.base(start) }
  }

  // Declarations

  /** A class, function or variable. Returns null, having moved nowhere, if this isn't one. */
  private declaration(topLevel: boolean): Statement | null {
    const start = this.token
    const before = this.index
    let isStatic = false
    let isConst = false
    while (this.token.kind === 'name' && MODIFIERS.has(this.token.text)) {
      isStatic ||= this.token.text === 'static'
      isConst ||= this.is('const', 'final', 'readonly', 'constexpr')
      // C#’s const belongs to the class itself. Java’s final and C#’s readonly are only about not changing.
      isStatic ||= this.dialect.id === 'csharp' && this.is('const')
      this.next()
      // C++ writes `public:` on a line of its own.
      if (this.accept(':')) return { type: 'EmptyStatement', ...this.base(start) }
    }
    if (this.is('class') || (this.is('struct') && this.peek(2).text === '{')) return this.classDeclaration(start)
    const hadModifiers = this.index > before

    // A constructor is named after its class and has no type in front.
    if (this.className && this.token.text === this.className && this.peek().text === '(' && this.isFunctionAhead(this.index + 1, true)) {
      return this.functionRest(start, null, this.identifier(), true, false)
    }

    const type = this.type()
    const isKeywordType = !!type && this.dialect.types.has(type.name)
    if (type && this.token.kind === 'name' && !this.is(...(this.dialect.id === 'csharp' ? ['is', 'in'] : ['instanceof']))) {
      const after = this.peek()
      const looksRight = after.kind === 'end' || after.line > this.token.line || ['=', ';', ',', '(', '[', '{', ':', ')'].includes(after.text)
      if (looksRight || isKeywordType || hadModifiers) {
        if (after.text === '(' && this.isFunctionAhead(this.index + 1, topLevel || !!this.className)) return this.functionRest(start, type, this.identifier(), false, isStatic)
        const variables = this.variables(type, start)
        // C# properties, `public int Age { get; set; }`, behave like plain variables here.
        if (this.is('{') && this.dialect.id === 'csharp') {
          while (!this.atEnd && !this.accept('}')) this.next()
          if (this.accept('=')) variables.declarations[0]!.init = this.expression()
          else return { ...variables, isStatic, isConst, ...this.base(start) }
        }
        this.endStatement()
        return { ...variables, isStatic, isConst, ...this.base(start) }
      }
    }
    if (type && (isKeywordType || hadModifiers) && !this.is('.', '(', '::')) this.cannotRead()
    this.index = before
    return null
  }

  /** Whether the brackets starting here belong to a function's definition. */
  private isFunctionAhead(open: number, allowPrototype: boolean) {
    let depth = 0
    for (let i = open; i < this.tokens.length; i++) {
      const { text, kind } = this.tokens[i]!
      if (kind === 'op' && text === '(') depth++
      if (kind === 'op' && text === ')' && --depth === 0) {
        const after = this.tokens[i + 1]!
        if (['{', '=>', 'throws', 'const', 'override'].includes(after.text) || (after.text === ':' && this.dialect.id === 'cpp')) return true
        if (!allowPrototype) return false
        // `int add(int a, int b);` only promises the function. `Dog rex("Rex");` makes a variable.
        const first = this.tokens[open + 1]!
        return first.text === ')' || this.dialect.types.has(first.text) || first.text === 'const' || after.kind === 'end' || after.line > this.tokens[i]!.line
      }
      if (depth > 0 && (text === ';' || text === '{')) return false
    }
    return false
  }

  private functionRest(start: Token, returns: TypeRef | null, id: Identifier, isConstructor: boolean, isStatic: boolean): FunctionDeclaration {
    this.expect('(')
    const params: Pattern[] = []
    while (!this.atEnd && !this.is(')')) {
      while (this.is('final', 'const', 'ref', 'out')) {
        if (this.is('ref', 'out')) this.unsupported(this.token, `${this.token.text} inputs`)
        this.next()
      }
      const typeRef = this.type()
      if (!typeRef) this.cannotRead()
      if (this.is(')') && typeRef!.name === 'void') break
      if (this.token.kind !== 'name') {
        // A prototype may leave the names out.
        if (this.is(',', ')')) {
          this.accept(',')
          continue
        }
        this.cannotRead()
      }
      const name = this.identifier()
      const type = { ...typeRef! }
      while (this.accept('[')) {
        if (!this.is(']')) this.expression()
        this.expect(']')
        type.dims++
      }
      if (this.is('=')) this.unsupported(this.token, 'inputs with a starting value')
      params.push({ ...name, typeRef: type })
      if (!this.accept(',')) break
    }
    this.expect(')')
    if (this.accept('throws')) while (this.token.kind === 'name' || this.is(',')) this.next()
    this.accept('const')
    this.accept('override')
    if (this.is(':')) this.unsupported(this.token, 'this kind of constructor')
    if (this.is('=>')) this.unsupported(this.token, 'functions written with =>')
    if (this.accept(';')) {
      const at = this.base(start)
      return { type: 'FunctionDeclaration', id, params, returns, isStatic, isConstructor, body: { type: 'BlockStatement', body: [], ...at, start: -1 }, ...at }
    }
    if (!this.is('{')) this.cannotRead()
    const outer = this.className
    this.className = null
    const body = this.block()
    this.className = outer
    return { type: 'FunctionDeclaration', id, params, returns, isStatic, isConstructor, body, ...this.base(start) }
  }

  private classDeclaration(start: Token): ClassDeclaration {
    const isStruct = this.next().text === 'struct'
    if (this.token.kind !== 'name') this.cannotRead()
    const id = this.identifier()
    if (this.is('extends', 'implements', ':', '<')) this.unsupported(this.token, 'classes built from other classes')
    if (!this.is('{')) this.cannotRead()
    const opened = this.index
    const open = this.next()
    const outer = this.className
    this.className = id.name
    const members: Statement[] = []
    while (!this.blockEnds(opened)) members.push(this.statement())
    this.className = outer
    this.closeBlock(open, opened)
    const body = { body: members.filter((member) => member.type !== 'EmptyStatement') as ClassDeclaration['body']['body'], ...this.base(open) }
    if (this.dialect.id === 'c' || this.dialect.id === 'cpp') this.endStatement()
    return { type: 'ClassDeclaration', id, body, isStruct, ...this.base(start) }
  }

  private variables(type: TypeRef, start: Token): VariableDeclaration {
    const declarations: VariableDeclarator[] = []
    do {
      const from = this.token
      let pointer = type.pointer
      while (declarations.length && this.accept('*')) pointer++
      if (this.token.kind !== 'name') this.cannotRead()
      const id = this.identifier()
      const typeRef: TypeRef = { ...type, pointer }
      const sizes: (Expression | null)[] = []
      while (this.accept('[')) {
        sizes.push(this.is(']') ? null : this.expression())
        this.expect(']')
        typeRef.dims++
      }
      let init: Expression | null = null
      if (this.accept('=')) init = this.initializer()
      else if (this.is('{') && this.dialect.id === 'cpp') init = this.arrayLiteral()
      else if (this.is('(') && this.dialect.id === 'cpp') {
        const args = this.args()
        init = { type: 'NewExpression', callee: id, arguments: args, typeRef, ...this.base(from) }
      }
      declarations.push({ type: 'VariableDeclarator', id: { ...id, typeRef }, init, typeRef, sizes: sizes.length ? sizes : undefined, ...this.base(from) })
    } while (this.accept(','))
    return { type: 'VariableDeclaration', kind: type.name, declarations, ...this.base(start) }
  }

  private initializer(): Expression {
    return this.is('{') ? this.arrayLiteral() : this.expression()
  }

  /** Reads a type, or returns null and stays put. */
  private type(): TypeRef | null {
    const before = this.index
    while (this.is('const', 'final', 'struct', 'volatile')) this.next()
    if (this.token.kind !== 'name') {
      this.index = before
      return null
    }
    if (this.is('std') && this.peek().text === '::') this.index += 2
    const nameAt = this.index
    let name = this.next().text
    if (this.dialect.id === 'c' || this.dialect.id === 'cpp') {
      const words = [name]
      while (SIZE_WORDS.has(words.at(-1)!) && this.token.kind === 'name' && SIZE_WORDS.has(this.token.text)) words.push(this.next().text)
      if (words.length > 1 || name === 'unsigned' || name === 'signed') {
        name = words.includes('double') ? 'double' : words.includes('char') ? 'char' : words.includes('long') ? 'long' : words.includes('short') ? 'short' : 'int'
        if (words[0] === 'unsigned' && (name === 'int' || name === 'long')) name = `u${name}`
      }
    }
    const known = this.dialect.types.has(name) || name === this.dialect.textType || /^[A-Z]/.test(name)
    const args: TypeRef[] = []
    if (this.is('<')) {
      const open = this.index
      this.next()
      while (!this.is('>')) {
        const arg = this.type()
        if (!arg) break
        args.push(arg)
        if (!this.accept(',')) break
      }
      if (!this.accept('>')) {
        // It was a comparison, as in `a < b`.
        this.index = open
        args.length = 0
      }
    }
    if (this.dialect.id === 'csharp' && this.is('?') && this.peek().kind === 'name' && ['=', ';'].includes(this.peek(2).text)) this.next()
    let dims = 0
    while (this.is('[') && this.peek().text === ']') {
      this.index += 2
      dims++
    }
    let pointer = 0
    let ref = false
    if (this.dialect.id === 'c' || this.dialect.id === 'cpp') {
      const mark = this.index
      while (this.accept('*')) pointer++
      ref = !!this.accept('&')
      // `a * b;` multiplies. Only a known type can be followed by a star.
      const looksLikeType = this.token.kind === 'name' && ['=', ',', ')', ':'].includes(this.peek().text) && mark === nameAt + 1
      if (!known && (pointer || ref) && !looksLikeType) {
        this.index = before
        return null
      }
    }
    return { name, args, dims, pointer, ref }
  }

  // Expressions

  private identifier(): Identifier {
    const token = this.next()
    return { type: 'Identifier', name: token.text, ...this.base(token) }
  }

  private expression(): Expression {
    const left = this.ternary()
    if (this.token.kind === 'op' && ASSIGNMENTS.has(this.token.text)) {
      const operator = this.next().text
      const right = operator === '=' ? this.initializer() : this.expression()
      return { type: 'AssignmentExpression', operator, left, right, ...this.base(left) }
    }
    if (this.is('=>') || (this.is('->') && this.dialect.id === 'java')) this.unsupported(this.token, `functions written with ${this.token.text}`)
    return left
  }

  private ternary(): Expression {
    const test = this.binary(0)
    if (!this.accept('?')) return test
    const consequent = this.expression()
    if (!this.accept(':')) this.cannotRead()
    const alternate = this.expression()
    return { type: 'ConditionalExpression', test, consequent, alternate, ...this.base(test) }
  }

  private operator(): string | null {
    const { kind, text, to } = this.token
    if (kind === 'name') {
      if (text === 'instanceof' || (text === 'is' && this.dialect.id === 'csharp')) return text
      if (text === 'and' || text === 'or') {
        const symbol = text === 'and' ? '&&' : '||'
        if (this.dialect.id !== 'cpp') {
          this.problems.push(
            this.report(this.token, `${this.dialect.name} writes this as ${symbol}`, `“${text}” is Python.`, { label: `Change to ${symbol}`, edits: [{ from: this.token.from, to, insert: symbol }] }),
          )
        }
        return symbol
      }
      return null
    }
    if (kind !== 'op') return null
    // `>` is always read singly, so put `>>` back together here.
    if (text === '>' && this.peek().text === '>' && this.peek().from === to) return '>>'
    return text in BINARY ? text : null
  }

  private binary(minimum: number): Expression {
    let left = this.unary()
    for (;;) {
      const operator = this.operator()
      if (!operator || BINARY[operator]! <= minimum) return left
      if (operator === 'instanceof' || operator === 'is') this.unsupported(this.token, operator)
      this.next()
      if (operator === '>>') this.next()
      const right = this.binary(BINARY[operator]!)
      const type = operator === '&&' || operator === '||' || operator === '??' ? 'LogicalExpression' : 'BinaryExpression'
      left = { type, operator, left, right, ...this.base(left) }
    }
  }

  private unary(): Expression {
    const start = this.token
    if (this.is('not')) {
      if (this.dialect.id !== 'cpp') {
        this.problems.push(this.report(start, `${this.dialect.name} writes this as !`, '“not” is Python.', { label: 'Change to !', edits: [{ from: start.from, to: start.to + (this.source[start.to] === ' ' ? 1 : 0), insert: '!' }] }))
      }
      this.next()
      return { type: 'UnaryExpression', operator: '!', argument: this.unary(), ...this.base(start) }
    }
    if (this.is('++', '--')) {
      const operator = this.next().text as '++' | '--'
      return { type: 'UpdateExpression', operator, prefix: true, argument: this.unary(), ...this.base(start) }
    }
    if (this.is('!', '-', '+', '~') || (this.is('&', '*') && (this.dialect.id === 'c' || this.dialect.id === 'cpp'))) {
      const operator = this.next().text
      return { type: 'UnaryExpression', operator, argument: this.unary(), ...this.base(start) }
    }
    if (this.is('sizeof')) {
      this.next()
      const before = this.index
      if (this.accept('(')) {
        const typeRef = this.type()
        if (typeRef && this.dialect.types.has(typeRef.name) && this.accept(')')) return { type: 'SizeofExpression', typeRef, argument: null, ...this.base(start) }
        this.index = before
      }
      return { type: 'SizeofExpression', typeRef: null, argument: this.unary(), ...this.base(start) }
    }
    if (this.is('(')) {
      const before = this.index
      this.next()
      const typeRef = this.type()
      if (typeRef && this.accept(')')) {
        const isKeywordType = this.dialect.types.has(typeRef.name)
        const { kind } = this.token
        const startsValue = kind === 'name' || kind === 'number' || kind === 'string' || kind === 'char' || kind === 'template'
        if ((isKeywordType && (startsValue || this.is('(', '-', '!'))) || (startsValue && /^[A-Z]/.test(typeRef.name) && !this.operator())) {
          return { type: 'CastExpression', typeRef, expression: this.unary(), ...this.base(start) }
        }
      }
      this.index = before
    }
    return this.postfix(this.primary())
  }

  private postfix(value: Expression): Expression {
    for (;;) {
      if (this.is('.', '->', '?.', '::') && !(this.is('->') && this.dialect.id === 'java')) {
        this.next()
        if (this.token.kind !== 'name' || this.token.line > this.previous.line + 1) this.cannotRead()
        value = { type: 'MemberExpression', object: value, property: this.identifier(), computed: false, ...this.base(value) }
      } else if (this.is('[')) {
        this.next()
        const property = this.expression()
        this.expect(']')
        value = { type: 'MemberExpression', object: value, property, computed: true, ...this.base(value) }
      } else if (this.is('(')) {
        value = { type: 'CallExpression', callee: value, arguments: this.args(), ...this.base(value) }
      } else if (this.is('++', '--') && this.token.line === this.previous.line) {
        value = { type: 'UpdateExpression', operator: this.next().text as '++' | '--', prefix: false, argument: value, ...this.base(value) }
      } else if (this.dialect.id === 'csharp' && this.is('!') && [')', ';', ',', '.', '['].includes(this.peek().text)) this.next()
      else return value
    }
  }

  private args(): Expression[] {
    this.next()
    const args: Expression[] = []
    while (!this.atEnd && !this.is(')')) {
      if (args.length && this.token.line > this.previous.line && this.previous.text !== ',') break
      args.push(this.initializer())
      if (!this.accept(',')) break
      if (this.is(')')) this.cannotRead()
    }
    this.expect(')')
    return args
  }

  private arrayLiteral(closer = '}'): ArrayExpression {
    const start = this.next()
    const elements: Expression[] = []
    while (!this.atEnd && !this.is(closer)) {
      // C# dictionaries can be filled with ["Ana"] = 9.
      elements.push(this.is('[') && this.dialect.id === 'csharp' ? this.keyedItem() : this.initializer())
      if (!this.accept(',')) break
    }
    if (!this.accept(closer)) {
      const stops = this.atEnd || this.token.line > this.previous.line || this.is(';')
      if (!stops) this.cannotRead()
      this.missing(closer, `This line is missing a ${closer}`, `Every ${openerOf(closer)} needs a matching ${closer}.`)
    }
    return { type: 'ArrayExpression', elements, ...this.base(start) }
  }

  private keyedItem(): Expression {
    const list = this.arrayLiteral(closerOf('['))
    if (!this.accept('=')) return list
    const value = this.initializer()
    return { type: 'ArrayExpression', elements: [list.elements[0]!, value], ...this.base(list) }
  }

  private primary(): Expression {
    const start = this.token
    switch (start.kind) {
      case 'number': {
        this.next()
        return this.number(start)
      }
      case 'string': {
        let value = this.next().value!
        while (this.token.kind === 'string' && (this.dialect.id === 'c' || this.dialect.id === 'cpp')) value += this.next().value!
        return { type: 'Literal', value, raw: this.source.slice(start.from, this.previous.to), kind: 'string', ...this.base(start) }
      }
      case 'char':
        this.next()
        return { type: 'Literal', value: start.value!, raw: start.text, kind: 'char', ...this.base(start) }
      case 'template':
        return this.template()
      case 'name':
        return this.namedValue()
      default:
    }
    if (this.is('(')) {
      this.next()
      const inner = this.expression()
      this.expect(')')
      return { ...inner, ...this.base(start) }
    }
    if (this.is('[') && this.dialect.id === 'csharp') return this.arrayLiteral(']')
    if (this.is('[') && this.dialect.id === 'cpp') this.unsupported(start, 'functions written with [ ]')
    return this.cannotRead()
  }

  private namedValue(): Expression {
    const start = this.token
    const literal = (value: Literal['value'], kind: Literal['kind']): Literal => {
      this.next()
      return { type: 'Literal', value, raw: start.text, kind, ...this.base(start) }
    }
    switch (start.text) {
      case 'true':
        return literal(true, 'bool')
      case 'false':
        return literal(false, 'bool')
      case 'null':
        if (this.dialect.id === 'java' || this.dialect.id === 'csharp') return literal(null, 'null')
        break
      case 'NULL':
      case 'nullptr':
        return literal(null, 'null')
      case 'this':
        this.next()
        return { type: 'ThisExpression', ...this.base(start) }
      case 'new':
        return this.newExpression()
      case 'std':
        if (this.peek().text === '::') {
          this.index += 2
          return this.identifier()
        }
        break
      default:
    }
    if (this.dialect.id === 'cpp' && this.dialect.types.has(start.text) && this.peek().text === '<') {
      const typeRef = this.type()!
      const callee: Identifier = { type: 'Identifier', name: typeRef.name, ...this.base(start) }
      if (this.is('(')) return { type: 'NewExpression', callee, arguments: this.args(), typeRef, ...this.base(start) }
      if (this.is('{')) return { type: 'NewExpression', callee, arguments: [], typeRef, items: this.arrayLiteral(), ...this.base(start) }
      this.cannotRead()
    }
    if (['if', 'else', 'for', 'while', 'return', 'class', 'case', 'break', 'do', 'switch'].includes(start.text)) this.cannotRead()
    return this.identifier()
  }

  private newExpression(): Expression {
    const start = this.next()
    const from = this.token
    if (this.accept('[')) {
      // C#: new[] { 1, 2, 3 }
      this.expect(']')
      if (!this.is('{')) this.cannotRead()
      const items = this.arrayLiteral()
      return { ...items, ...this.base(start) }
    }
    const typeRef = this.type()
    if (!typeRef) this.cannotRead()
    const callee: Identifier = { type: 'Identifier', name: typeRef!.name, ...this.base(from) }
    if (this.is('[')) {
      const sizes: Expression[] = []
      while (this.accept('[')) {
        if (!this.is(']')) sizes.push(this.expression())
        this.expect(']')
        typeRef!.dims++
      }
      return { type: 'NewExpression', callee, arguments: [], typeRef: typeRef!, sizes, items: this.is('{') ? this.arrayLiteral() : undefined, ...this.base(start) }
    }
    if (typeRef!.dims && this.is('{')) {
      return { type: 'NewExpression', callee, arguments: [], typeRef: typeRef!, items: this.arrayLiteral(), ...this.base(start) }
    }
    const args = this.is('(') ? this.args() : []
    if (!args.length && !this.is('{') && this.previous.text !== ')') this.cannotRead()
    if (this.is('{') && this.dialect.id === 'java') this.unsupported(this.token, 'classes without a name')
    return { type: 'NewExpression', callee, arguments: args, typeRef: typeRef!, items: this.is('{') ? this.arrayLiteral() : undefined, ...this.base(start) }
  }

  private number(token: Token): Literal {
    const base = this.base(token)
    const text = token.text.replace(/_/g, '')
    const isHex = /^0[xX]/.test(text)
    const suffix = isHex ? '' : (/[a-zA-Z]+$/.exec(text.replace(/[eE][+-]?\d+/, ''))?.[0] ?? '').toLowerCase()
    const digits = isHex ? text : text.slice(0, text.length - suffix.length)
    const isDecimal = !isHex && (/[.eE]/.test(digits) || ['f', 'd', 'm'].includes(suffix))
    if (suffix && !/^(l|ll|ul|ull|u|lu|llu|f|d|m)$/.test(suffix)) {
      throw new CannotRead(this.report(token, 'A name can’t start with a digit', 'Start it with a letter instead, like player1.'))
    }
    if (isDecimal) return { type: 'Literal', value: Number(digits), raw: token.text, kind: suffix === 'f' ? 'float' : 'double', ...base }
    if (suffix.includes('l')) return { type: 'Literal', value: BigInt(digits), raw: token.text, kind: 'long', ...base }
    const value = Number(digits)
    if (value > 2147483648) {
      if (this.dialect.id !== 'java') return { type: 'Literal', value: BigInt(digits), raw: token.text, kind: 'long', ...base }
      this.problems.push(this.report(token, 'This number is too big for int', 'An int stops at 2147483647. Add L to make it a long.', { label: 'Add L', edits: [{ from: token.to, to: token.to, insert: 'L' }] }))
    }
    return { type: 'Literal', value, raw: token.text, kind: 'int', ...base }
  }

  /** C#'s $"Hello {name}". The holes are read as code of their own. */
  private template(): Expression {
    const start = this.next()
    const quasis: { value: { cooked: string } }[] = []
    const expressions: Expression[] = []
    const formats: { align: number; format: string }[] = []
    for (const part of start.parts!) {
      if ('text' in part) {
        quasis.push({ value: { cooked: part.text } })
        continue
      }
      const inner = new Parser(this.source, this.dialect, lex(this.source, this.dialect, this.problems, part.from, part.to), this.problems)
      if (inner.token.kind === 'end') {
        throw new CannotRead(this.report({ from: part.from - 1, to: part.to + 1, line: start.line }, 'There’s nothing between these { }', 'Put a name or a sum inside, and its value goes into the text.', { unfinished: true }))
      }
      expressions.push(inner.expression())
      formats.push({ align: part.align, format: part.format })
    }
    return { type: 'TemplateLiteral', quasis, expressions, formats, ...this.base(start) }
  }
}
