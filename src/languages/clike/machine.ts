import { cut, MAX_DEPTH, MAX_ITEMS, type Moment, type Recorder, Stop } from '../../runner/recorder'
import type { Frame as Shown, Value } from '../../runner/types'
import type {
  AnyNode,
  ArrayExpression,
  CallExpression,
  Expression,
  FunctionDeclaration,
  MemberExpression,
  NewExpression,
  Pattern,
  Program,
  Statement,
  TypeRef,
  VariableDeclaration,
  VariableDeclarator,
} from './ast'
import type { Dialect } from './dialects'
import { fill } from './fill'
import { formatWith, type Formatter } from './format'
import { constants, functions, isTroubleName, makers, methods, own, properties, rawFunctions, statics, troubleMatches } from './library'
import {
  arithmetic,
  char,
  type ClassInfo,
  codeText,
  compare,
  convert,
  decimal,
  DividedByZero,
  Entry,
  fixedPlaces,
  int,
  isZero,
  List,
  negate,
  NOTHING,
  Num,
  general,
  numberText,
  type NumType,
  type Place,
  Pointer,
  quoted,
  Slot,
  Str,
  Table,
  Thing,
  Tool,
  Trouble,
  UNSET,
  type Val,
} from './values'

/** A problem while the program runs. Java, C# and C++ programs can catch some of them. */
export class Fault extends Error {
  readonly trouble: Trouble
  readonly friendly?: { title: string; detail: string }
  readonly canCatch: boolean

  constructor(trouble: Trouble, friendly?: { title: string; detail: string }, canCatch = true) {
    super(trouble.message)
    this.trouble = trouble
    this.friendly = friendly
    this.canCatch = canCatch
  }
}

/** The program asked to end, with exit(). */
export class Exit extends Error {}

class Scope {
  readonly boxes = new Map<string, Place>()
  readonly parent: Scope | null

  constructor(parent: Scope | null) {
    this.parent = parent
  }

  find(name: string): Place | undefined {
    return this.boxes.get(name) ?? this.parent?.find(name)
  }
}

interface Frame {
  id: number
  name: string | null
  scope: Scope
  self: Thing | null
  info: ClassInfo | null
  returns: TypeRef | null
}

type Signal = 'go' | 'break' | 'continue' | 'return'

const NUMBERS: Record<string, NumType> = {
  byte: 'byte', short: 'short', char: 'char', int: 'int', uint: 'uint', long: 'long', ulong: 'ulong', size_t: 'ulong', float: 'float', double: 'double', decimal: 'decimal',
  Integer: 'int', Long: 'long', Double: 'double', Float: 'float', Character: 'char', Short: 'short', Byte: 'byte',
}
const WRAPPERS = new Set(['Integer', 'Long', 'Double', 'Float', 'Character', 'Boolean', 'Short', 'Byte'])
const LISTS = new Set(['ArrayList', 'List', 'LinkedList', 'vector', 'IList'])
const TABLES: Record<string, Table['order']> = { HashMap: 'hashed', Map: 'hashed', LinkedHashMap: 'added', TreeMap: 'sorted', Dictionary: 'added', map: 'sorted', unordered_map: 'added' }
const MAX_CALLS = 2500

export const typeRef = (name: string, extra: Partial<TypeRef> = {}): TypeRef => ({ name, args: [], dims: 0, pointer: 0, ref: false, ...extra })
const isAuto = (type: TypeRef) => type.name === 'var' || type.name === 'auto'

export class Machine implements Formatter {
  readonly dialect: Dialect
  readonly recorder: Recorder
  readonly random: () => number
  readonly seed: number
  /** How cout shows numbers with decimals, and how wide the next thing is. */
  readonly stream = { fixed: false, precision: 6, width: 0 }
  private source: string
  private program: Program
  private functions = new Map<string, FunctionDeclaration[]>()
  private classes = new Map<string, ClassInfo>()
  private globals = new Scope(null)
  private stack: Frame[] = []
  private nextFrame = 1
  private result: Val = NOTHING
  /** What has been typed but not read yet. */
  private typed = ''

  constructor(source: string, program: Program, dialect: Dialect, recorder: Recorder, seed: number) {
    this.source = source
    this.program = program
    this.dialect = dialect
    this.recorder = recorder
    this.seed = seed
    let state = seed >>> 0
    this.random = () => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
    recorder.frames = () => this.snapshot()
  }

  get isPointy() {
    return this.dialect.id === 'c' || this.dialect.id === 'cpp'
  }

  private get frame() {
    return this.stack.at(-1)!
  }

  // Running

  run() {
    const { body } = this.program
    this.stack.push({ id: 0, name: null, scope: new Scope(this.globals), self: null, info: null, returns: null })
    this.gather(body)
    const loose = body.filter((node) => !['FunctionDeclaration', 'ClassDeclaration', 'ImportDeclaration', 'EmptyStatement'].includes(node.type))

    let main = this.functions.get(this.dialect.id === 'csharp' ? 'Main' : 'main')?.find((node) => node.body.start >= 0)
    for (const info of this.classes.values()) {
      const found = info.methods.get(this.dialect.id === 'csharp' ? 'Main' : 'main')?.[0]
      if (!found || main) continue
      main = found
      this.frame.info = info
    }
    if (this.dialect.id === 'csharp' && loose.length) {
      this.block(loose, true)
      return
    }
    // Boxes outside any function belong to the whole program.
    const { scope } = this.frame
    this.frame.scope = this.globals
    for (const node of loose) if (node.type === 'VariableDeclaration') this.declare(node, true)
    this.frame.scope = scope
    if (!main) {
      const written = this.dialect.id === 'csharp' ? 'static void Main()' : this.dialect.id === 'java' ? 'public static void main(String[] args)' : 'int main()'
      this.stopWith('There’s no main to start from', `${this.dialect.name} starts running at ${written}. Add one, and put your lines between its { }.`)
    }
    for (const param of main!.params) if (param.type === 'Identifier') scope.boxes.set(param.name, new Slot(new Tool('args'), null))
    this.block(main!.body.body, true)
  }

  private gather(body: Statement[]) {
    for (const node of body) {
      if (node.type === 'FunctionDeclaration') this.addTo(this.functions, node)
      if (node.type === 'ClassDeclaration') {
        const info: ClassInfo = { name: node.id.name, node, fields: [], methods: new Map(), constructors: [], statics: new Map() }
        this.classes.set(info.name, info)
        this.gather(node.body.body.filter((member) => member.type === 'ClassDeclaration') as Statement[])
      }
    }
    for (const info of this.classes.values()) {
      if (info.fields.length || info.methods.size || !body.includes(info.node)) continue
      for (const member of info.node.body.body) {
        if (member.type === 'FunctionDeclaration') {
          if (member.isConstructor) info.constructors.push(member)
          else this.addTo(info.methods, member)
        }
        if (member.type !== 'VariableDeclaration') continue
        for (const declarator of member.declarations) {
          const name = (declarator.id as { name: string }).name
          const type = declarator.typeRef!
          if (member.isStatic) {
            this.frame.info = info
            info.statics.set(name, new Slot(declarator.init ? this.begin(declarator.init, type) : this.blank(type, true, declarator.sizes), type))
            this.frame.info = null
          } else info.fields.push({ name, type, init: { ...member, declarations: [declarator] } })
        }
      }
    }
  }

  private addTo(map: Map<string, FunctionDeclaration[]>, node: FunctionDeclaration) {
    map.set(node.id.name, [...(map.get(node.id.name) ?? []), node])
  }

  // Problems

  fault(name: string, message: string, title: string, detail: string): never {
    throw new Fault(new Trouble(name, message), { title, detail }, !this.isPointy)
  }

  /** Throws something a C++ program can catch too. */
  throwing(name: string, message: string, title: string, detail: string): never {
    throw new Fault(new Trouble(name, message), { title, detail })
  }

  exit(): never {
    throw new Exit()
  }

  /** For problems no program could catch. */
  stopWith(title: string, detail: string): never {
    throw new Fault(new Trouble('Stopped', title), { title, detail }, false)
  }

  private unknown(what: string): never {
    return this.stopWith(`PrograCode doesn’t know ${what} yet`, `It may be correct ${this.dialect.name}, but only the beginner parts of ${this.dialect.name} work here.`)
  }

  badIndex(index: number, length: number, where: 'array' | 'list' | 'text'): never {
    const last = length ? `The last one is ${length - 1}, because counting starts at 0.` : 'It’s empty.'
    const title = `There’s nothing at position ${index}`
    if (this.dialect.id === 'java') {
      const name = { array: 'ArrayIndexOutOfBoundsException', list: 'IndexOutOfBoundsException', text: 'StringIndexOutOfBoundsException' }[where]
      return this.fault(name, `Index ${index} out of bounds for length ${length}`, title, last)
    }
    if (this.dialect.id === 'csharp') {
      return where === 'list'
        ? this.fault('ArgumentOutOfRangeException', "Index was out of range. Must be non-negative and less than the size of the collection. (Parameter 'index')", title, last)
        : this.fault('IndexOutOfRangeException', 'Index was outside the bounds of the array.', title, last)
    }
    return this.stopWith(title, `${last} ${this.dialect.name} doesn’t check this for you. It would read or change whatever is next in memory.`)
  }

  private needsThing(name: string): never {
    const detail = `${name} holds nothing yet, so there’s nothing to use. Put something in it first.`
    if (this.dialect.id === 'java') return this.fault('NullPointerException', `Cannot use "${name}" because it is null`, `${name} is null`, detail)
    if (this.dialect.id === 'csharp') return this.fault('NullReferenceException', 'Object reference not set to an instance of an object.', `${name} is null`, detail)
    return this.stopWith(`${name} doesn’t point to anything`, detail)
  }

  // What's in memory, for the boxes

  private snapshot(): Shown[] {
    return this.stack.map((frame, index) => {
      const vars = new Map<string, Value>()
      if (index === 0) this.shown(this.globals, vars)
      if (index === 0) for (const info of this.classes.values()) for (const [name, slot] of info.statics) this.show(name, slot, vars)
      if (frame.self) for (const [name, slot] of frame.self.fields) this.show(`${this.isPointy ? 'this->' : 'this.'}${name}`, slot, vars)
      const scopes: Scope[] = []
      // A C# function can see the program around it, but those boxes are already shown there.
      for (let scope: Scope | null = frame.scope; scope && scope !== this.globals && (index === 0 || scope !== this.stack[0]!.scope); scope = scope.parent) scopes.unshift(scope)
      for (const scope of scopes) this.shown(scope, vars)
      return { id: frame.id, name: frame.name, vars: [...vars] }
    })
  }

  private shown(scope: Scope, vars: Map<string, Value>) {
    for (const [name, place] of scope.boxes) this.show(name, place, vars)
  }

  private show(name: string, place: Place, vars: Map<string, Value>) {
    let value: Val
    try {
      value = place.get()
    } catch {
      return
    }
    if (value instanceof Tool) return
    vars.set(name, this.encode(value, place.type))
  }

  encode(value: Val, type: TypeRef | null = null, depth = 0): Value {
    const atom = (kind: string, text: string): Value => ({ kind: 'atom', type: kind, text: cut(text) })
    if (value instanceof Num) return atom(value.type, codeText(value, this.dialect))
    if (value instanceof Str) return atom('text', codeText(value, this.dialect))
    if (typeof value === 'boolean') return atom('bool', String(value))
    if (value === null) return atom('nothing', codeText(value, this.dialect))
    if (value === UNSET) return atom('unset', '?')
    if (value instanceof Pointer) {
      if (type?.name === 'char') {
        const text = this.charsAt(value)
        if (text !== null) return atom('text', quoted(text))
      }
      const target = this.quietly(() => value.place.get())
      if (target === undefined) return atom('pointer', '→ ?')
      if (depth < MAX_DEPTH && target instanceof Thing) return this.encode(target, null, depth)
      const inner = this.encode(target, value.place.type, MAX_DEPTH)
      return atom('pointer', `→ ${inner.kind === 'atom' ? inner.text : '…'}`)
    }
    if (value instanceof Trouble) return atom('exception', value.name)
    if (depth >= MAX_DEPTH) return atom('more', '…')
    if (value instanceof List) {
      const isText = this.isPointy && value.element?.name === 'char' && !value.element.dims && !value.element.pointer
      const text = isText ? this.charsAt(new Pointer(new ItemPlace(this, value, 0))) : null
      if (text !== null && !value.items.includes(UNSET)) return atom('text', quoted(text))
      // A text ends at '\0', so the places after it aren't worth drawing one by one.
      const used = text === null ? value.items : value.items.slice(0, text.length + 1)
      const items = used.slice(0, MAX_ITEMS).map((item) => this.encode(item, value.element, depth + 1))
      return { kind: 'list', type: value.kind, items, more: used.length - items.length, ...(text === null ? {} : { unused: value.items.length - used.length }), id: value.id }
    }
    if (value instanceof Table) {
      const all = value.list()
      const entries = all.slice(0, MAX_ITEMS).map(([key, item]): [string, Value] => [codeText(key, this.dialect), this.encode(item, null, depth + 1)])
      return { kind: 'dict', type: 'table', entries, more: all.length - entries.length, id: value.id }
    }
    if (value instanceof Thing) {
      const all = [...value.fields]
      const entries = all.slice(0, MAX_ITEMS).map(([name, slot]): [string, Value] => [name, this.encode(slot.value, slot.type, depth + 1)])
      return { kind: 'object', type: value.info.name, entries, more: all.length - entries.length, id: value.id }
    }
    if (value instanceof Entry) {
      return { kind: 'object', type: 'entry', entries: [['key', this.encode(value.key)], ['value', this.encode(value.value, null, depth + 1)]], more: 0, id: value.table.id }
    }
    return atom('nothing', '')
  }

  private quietly<T>(look: () => T): T | undefined {
    try {
      return look()
    } catch (error) {
      if (error instanceof Stop) throw error
      return undefined
    }
  }

  // Recording

  private note(node: AnyNode, extra?: () => Partial<Moment>): Moment | null {
    return this.recorder.record('line', node.loc.start.line, this.frame.id, this.frame.name, () => ({ at: node.start, ...extra?.() }))
  }

  private filled(...parts: (AnyNode | string)[]) {
    return fill(this.source, parts, (node) => this.peek(node))
  }

  /** The value of a simple name such as `score`, `nums[i]` or `name.length()`, without changing anything. */
  private peek(node: AnyNode): string | null {
    let isSimple = true
    const check = (part: Expression) => {
      if (part.type === 'MemberExpression') {
        check(part.object)
        if (part.computed) check(part.property)
      } else if (part.type === 'BinaryExpression') {
        check(part.left)
        check(part.right)
      } else if (part.type !== 'Identifier' && part.type !== 'Literal' && part.type !== 'ThisExpression') isSimple = false
    }
    check(node as Expression)
    if (!isSimple) return null
    const root = rootOf(node as Expression)
    if (root && !this.lookup(root)) return null
    const value = this.quietly(() => this.eval(node as Expression))
    if (value === undefined || value === UNSET || value === NOTHING) return null
    const shown = this.encode(value)
    if (value instanceof Pointer) return null
    if (shown.kind === 'atom') return ['more', 'nothing', 'exception'].includes(shown.type) && value !== null ? null : shown.text
    if (shown.kind !== 'list' || shown.items.length > 8 || shown.more || shown.items.some((item) => item.kind !== 'atom')) return null
    return `[${shown.items.map((item) => (item as { text: string }).text).join(', ')}]`
  }

  // Statements

  private block(body: Statement[], keepsBoxes = false): Signal {
    const { frame } = this
    const outer = frame.scope
    frame.scope = new Scope(outer)
    for (const node of body) if (node.type === 'FunctionDeclaration' && !this.functions.has(node.id.name)) this.addTo(this.functions, node)
    try {
      for (const node of body) {
        const signal = this.exec(node)
        if (signal !== 'go') return signal
      }
      return 'go'
    } finally {
      // After a problem nobody catches, the boxes stay as they were for the last step.
      if (!this.failed && !keepsBoxes) frame.scope = outer
    }
  }

  /** Set while an exception is on its way out, so nothing is tidied away too early. */
  private failed = false

  private exec(node: Statement): Signal {
    try {
      return this.execute(node)
    } catch (error) {
      this.failed = true
      throw error
    }
  }

  private execute(node: Statement): Signal {
    switch (node.type) {
      case 'VariableDeclaration':
        this.note(node, () => {
          const [first] = node.declarations
          const isOne = node.declarations.length === 1 && first!.init
          return { ...(isOne ? this.filled(first!.init!) : {}), stores: isOne ? (first!.id as { name: string }).name : undefined }
        })
        this.declare(node)
        return 'go'
      case 'ExpressionStatement':
        this.note(node, () => this.describe(node.expression))
        this.eval(node.expression)
        return 'go'
      case 'BlockStatement':
        return this.block(node.body)
      case 'IfStatement': {
        const moment = this.note(node, () => this.filled(node.test))
        const outcome = this.truth(node.test)
        if (moment) moment.outcome = outcome
        if (outcome) return this.block([node.consequent])
        return node.alternate ? this.block([node.alternate]) : 'go'
      }
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'ForStatement':
        return this.loop(node)
      case 'ForOfStatement':
      case 'ForInStatement':
        return this.each(node)
      case 'SwitchStatement':
        return this.choose(node)
      case 'ReturnStatement': {
        const { argument } = node
        this.note(node, () => (argument ? this.filled(argument) : {}))
        this.result = argument ? this.begin(argument, this.frame.returns) : NOTHING
        return 'return'
      }
      case 'BreakStatement':
        this.note(node)
        return 'break'
      case 'ContinueStatement':
        this.note(node)
        return 'continue'
      case 'ThrowStatement': {
        this.note(node)
        const thrown = node.argument ? this.eval(node.argument) : null
        const trouble = thrown instanceof Trouble ? thrown : new Trouble('value', this.text(thrown), thrown)
        throw new Fault(trouble)
      }
      case 'TryStatement':
        return this.attempt(node)
      case 'Broken':
        return this.stopWith('PrograCode can’t read this line', 'Check the note under the code for what to fix.')
      default:
        return 'go'
    }
  }

  /** What a line works out, so it can be shown with its values filled in. */
  private describe(node: Expression): Partial<Moment> {
    if (node.type === 'AssignmentExpression') {
      const stores = node.left.type === 'Identifier' ? node.left.name : undefined
      if (node.operator === '=') return { ...this.filled(node.right), stores }
      return { ...this.filled(node.left, ` ${node.operator.slice(0, -1)} `, node.right), stores }
    }
    if (node.type === 'UpdateExpression') {
      return { ...this.filled(node.argument, node.operator === '++' ? ' + 1' : ' - 1'), stores: node.argument.type === 'Identifier' ? node.argument.name : undefined }
    }
    if (node.type === 'CallExpression') {
      const name = this.source.slice(node.callee.start, node.callee.end)
      const isShow = /^(System\.out\.print(ln)?|IO\.print(ln)?|Console\.Write(Line)?|puts)$/.test(name)
      if (/scanf|getline|fgets/.test(name)) return {}
      return isShow && node.arguments.length === 1 ? this.filled(node.arguments[0]!) : this.filled(node)
    }
    if (node.type === 'BinaryExpression' && node.operator === '>>') return {}
    return this.filled(node)
  }

  private declare(node: VariableDeclaration, isGlobal = false) {
    for (const declarator of node.declarations) {
      if (declarator.id.type !== 'Identifier') continue
      const { name } = declarator.id
      const type = declarator.typeRef!
      const { scope } = this.frame
      if (type.ref && declarator.init) {
        scope.boxes.set(name, this.placeOf(declarator.init))
        continue
      }
      const value = declarator.init ? this.begin(declarator.init, type, declarator.sizes) : this.blank(type, isGlobal, declarator.sizes)
      scope.boxes.set(name, new Slot(value, isAuto(type) ? this.typeOf(value) : type))
    }
  }

  private loop(node: Statement & { type: 'WhileStatement' | 'DoWhileStatement' | 'ForStatement' }): Signal {
    const { frame } = this
    const outer = frame.scope
    frame.scope = new Scope(outer)
    let round = 0
    let counter: string | undefined
    if (node.type === 'ForStatement' && node.init) {
      this.recorder.line = node.loc.start.line
      if (node.init.type === 'VariableDeclaration') {
        this.declare(node.init)
        const [first] = node.init.declarations
        if (node.init.declarations.length === 1 && first!.id.type === 'Identifier') counter = first!.id.name
      } else {
        this.eval(node.init)
        if (node.init.type === 'AssignmentExpression' && node.init.left.type === 'Identifier') counter = node.init.left.name
      }
    }
    const { test } = node
    const goesOn = () => {
      const at = node.type === 'DoWhileStatement' ? { ...node, start: this.source.indexOf('while', node.body.end), loc: { start: { line: test!.loc.start.line }, end: node.loc.end } } : node
      const moment = this.note(at, () => (test ? this.filled(test) : {}))
      const outcome = test ? this.truth(test) : true
      if (moment) {
        if (outcome) round++
        moment.outcome = outcome
        moment.round = round
        if (counter) {
          const box = frame.scope.find(counter)
          moment.name = counter
          if (box) moment.value = codeText(box.get(), this.dialect)
        }
      }
      return outcome
    }
    let signal: Signal = 'go'
    if (node.type !== 'DoWhileStatement' && !goesOn()) signal = 'break'
    while (signal !== 'break') {
      signal = this.block([node.body])
      if (signal === 'break' || signal === 'return') break
      if (node.type === 'ForStatement' && node.update) {
        this.recorder.line = node.loc.start.line
        this.eval(node.update)
      }
      if (!goesOn()) break
    }
    frame.scope = outer
    return signal === 'return' ? 'return' : 'go'
  }

  private each(node: Statement & { type: 'ForOfStatement' | 'ForInStatement' }): Signal {
    const { frame } = this
    const outer = frame.scope
    const declarator = (node.left as VariableDeclaration).declarations[0] as VariableDeclarator
    const { name } = declarator.id as { name: string }
    const type = declarator.typeRef!
    let round = 0
    const note = (outcome: boolean, value: Val | null) =>
      this.note(node, () => ({ expr: this.source.slice(node.right.start, node.right.end), outcome, round, value: value instanceof Num || value instanceof Str || typeof value === 'boolean' ? codeText(value, this.dialect) : null }))

    const source = node.right.type === 'ArrayExpression' ? this.build(node.right, typeRef(type.name, { dims: 1 })) : this.eval(node.right)
    if (source === null) this.needsThing(this.source.slice(node.right.start, node.right.end))
    const changes = source instanceof List || source instanceof Table ? source.changes : 0
    const entries = source instanceof Table ? source.list().map(([key]) => new Entry(key, source)) : null
    const size = () => (source instanceof List ? source.items.length : entries ? entries.length : source instanceof Str && this.dialect.id !== 'java' ? source.text.length : this.unknown(`how to go through ${describeKind(source)}`))

    let signal: Signal = 'go'
    for (let index = 0; this.dialect.id === 'java' ? index !== size() : index < size(); index++) {
      if ((source instanceof List || source instanceof Table) && source.changes !== changes) this.changedWhileLooping()
      frame.scope = new Scope(outer)
      const place: Place | null = source instanceof List ? new ItemPlace(this, source, index) : null
      const value: Val = place ? place.get() : entries ? entries[index]! : char((source as Str).text[index]!)
      round++
      note(true, value)
      const own = place && type.ref ? place : new Slot(isAuto(type) ? this.copied(value) : this.store(value, type, node.right), isAuto(type) ? this.typeOf(value) : type)
      frame.scope.boxes.set(name, own)
      signal = this.block([node.body])
      if (signal === 'break' || signal === 'return') break
      signal = 'go'
    }
    frame.scope = outer
    if (signal === 'go') {
      if (this.dialect.id === 'csharp' && (source instanceof List || source instanceof Table) && source.changes !== changes) this.changedWhileLooping()
      note(false, null)
    }
    return signal === 'return' ? 'return' : 'go'
  }

  private changedWhileLooping(): never {
    const title = 'The list changed while the loop was going through it'
    const detail = 'Don’t add or remove things inside this kind of loop. Collect the changes, and make them after it.'
    if (this.dialect.id === 'java') return this.fault('ConcurrentModificationException', '', title, detail)
    if (this.dialect.id === 'csharp') return this.fault('InvalidOperationException', 'Collection was modified; enumeration operation may not execute.', title, detail)
    return this.stopWith(title, detail)
  }

  private choose(node: Statement & { type: 'SwitchStatement' }): Signal {
    const moment = this.note(node, () => this.filled(node.discriminant))
    const value = this.eval(node.discriminant)
    if (moment && !(value instanceof List)) moment.value = codeText(value, this.dialect)
    let start = node.cases.findIndex((part) => part.test && this.equals(value, this.eval(part.test)))
    if (start < 0) start = node.cases.findIndex((part) => !part.test)
    if (start < 0) return 'go'
    const { frame } = this
    const outer = frame.scope
    frame.scope = new Scope(outer)
    for (const part of node.cases.slice(start)) {
      if (part.consequent.length) this.note(part)
      for (const statement of part.consequent) {
        const signal = this.exec(statement)
        if (signal === 'go') continue
        frame.scope = outer
        return signal === 'break' ? 'go' : signal
      }
    }
    frame.scope = outer
    return 'go'
  }

  private attempt(node: Statement & { type: 'TryStatement' }): Signal {
    const { frame } = this
    const outer = frame.scope
    const depth = this.stack.length
    const recover = () => {
      this.failed = false
      this.stack.length = depth
      frame.scope = outer
    }
    let signal: Signal = 'go'
    let pending: unknown = null
    try {
      signal = this.block(node.block.body)
    } catch (error) {
      const { handler } = node
      const isCaught = error instanceof Fault && error.canCatch && handler && this.catches(handler.param, error.trouble)
      if (!isCaught) {
        if (!(error instanceof Fault) || !node.finalizer) throw error
        pending = error
      } else {
        recover()
        frame.scope = new Scope(outer)
        this.recorder.record('line', handler!.loc.start.line, frame.id, frame.name, () => ({ at: handler!.start }))
        if (handler!.param?.type === 'Identifier') frame.scope.boxes.set(handler!.param.name, new Slot(error.trouble.value ?? error.trouble, null))
        try {
          signal = this.block(handler!.body.body)
        } catch (second) {
          if (!(second instanceof Fault) || !node.finalizer) throw second
          pending = second
        }
      }
    }
    if (pending) recover()
    frame.scope = outer
    if (node.finalizer) {
      const kept = this.result
      const last = this.block(node.finalizer.body)
      if (last !== 'go') return last
      this.result = kept
    }
    if (pending) {
      this.failed = true
      throw pending
    }
    return signal
  }

  private catches(param: Pattern | null, trouble: Trouble): boolean {
    if (!param || param.type !== 'Identifier' || !param.typeRef) return true
    const { name } = param.typeRef
    if (trouble.value === undefined) return troubleMatches(trouble.name, name)
    if (trouble.value instanceof Num) return NUMBERS[name] === trouble.value.type
    return trouble.value instanceof Str && (name === 'string' || (name === 'char' && param.typeRef.pointer > 0))
  }

  private truth(node: Expression): boolean {
    const value = this.eval(node)
    if (typeof value === 'boolean') return value
    if (this.isPointy) {
      if (value instanceof Num) return !isZero(value)
      if (value instanceof Pointer || value instanceof List) return true
      if (value === null) return false
    }
    return this.fault('TypeError', 'not a condition', 'This has to be true or false', `${this.source.slice(node.start, node.end)} is ${describeKind(value)}. Compare it with something, like == or >.`)
  }

  // Making and keeping values

  /** The first value of a box, from what's written after the = sign. */
  private begin(node: Expression, type: TypeRef | null, sizes?: (Expression | null)[]): Val {
    if (type && node.type === 'ArrayExpression') return this.build(node, type, sizes)
    const value = this.eval(node)
    if (type && sizes?.length && type.name === 'char' && this.isPointy) return this.letters(value, sizes[0] ? this.wholeNumber(sizes[0]) : undefined)
    return type && !isAuto(type) ? this.store(value, type, node) : this.copied(value)
  }

  /** `char name[20] = "Ana"`: the letters, then zeros to fill the room. */
  private letters(value: Val, room?: number): List {
    const text = value instanceof Str ? value.text : (this.charsAt(value) ?? '')
    const size = room ?? text.length + 1
    if (text.length > size) this.stopWith('This text doesn’t fit', `There’s room for ${size} letters, but the text has ${text.length}.`)
    const items = Array.from({ length: size }, (_, index): Val => char(text[index] ?? '\0'))
    return new List('array', items, typeRef('char'))
  }

  /** `{1, 2, 3}`, as whatever kind of thing is being filled. */
  private build(node: ArrayExpression, type: TypeRef, sizes?: (Expression | null)[]): Val {
    const elements = node.elements.filter((element) => element !== null)
    if (type.dims > 0 && !(isAuto(type) && !type.dims)) {
      const element = { ...type, dims: type.dims - 1 }
      const rest = sizes?.slice(1)
      const items = elements.map((item) => (rest?.length ? this.begin(item, element, rest) : this.begin(item, element)))
      const size = sizes?.[0] ? this.wholeNumber(sizes[0]) : items.length
      if (items.length > size) this.stopWith('Too many things for this list', `It has room for ${size}, but there are ${items.length} between the { }.`)
      while (items.length < size) items.push(this.blank(element, true, rest))
      return new List('array', items, element)
    }
    if (LISTS.has(type.name)) return new List('list', elements.map((item) => this.begin(item, type.args[0] ?? null)), type.args[0] ?? null)
    if (type.name in TABLES) {
      const table = new Table(TABLES[type.name]!, type.args)
      for (const pair of elements) {
        if (pair.type !== 'ArrayExpression' || pair.elements.length !== 2) this.unknown('this way of filling a lookup table')
        const [key, value] = (pair as ArrayExpression).elements as [Expression, Expression]
        table.set(this.begin(key, type.args[0] ?? null), this.begin(value, type.args[1] ?? null))
      }
      return table
    }
    const info = this.classes.get(type.name)
    if (info) {
      if (info.constructors.length) return this.make(info, elements)
      const thing = this.make(info, [])
      if (elements.length > info.fields.length) this.stopWith(`${info.name} only has ${info.fields.length} parts`, `There are ${elements.length} values between the { }.`)
      elements.forEach((item, index) => {
        const { name, type: kind } = info.fields[index]!
        const slot = thing.fields.get(name)!
        slot.value = kind.dims && kind.name === 'char' && item.type !== 'ArrayExpression' ? this.letters(this.eval(item), (slot.value as List).items.length) : this.begin(item, kind)
      })
      return thing
    }
    if (isAuto(type) || type.name === 'object') {
      const items = elements.map((item) => this.eval(item))
      return new List('array', items, items[0] === undefined ? null : this.typeOf(items[0]))
    }
    return elements[0] ? this.begin(elements[0], type) : this.blank(type, true)
  }

  /** What a box holds before anything is put in it. */
  blank(type: TypeRef, isZeroed: boolean, sizes?: (Expression | null)[]): Val {
    if (type.dims > 0) {
      const [size, ...rest] = sizes ?? []
      if (!size) return this.isPointy ? UNSET : isZeroed ? null : UNSET
      const length = this.wholeNumber(size)
      if (length < 0) this.fault('NegativeArraySizeException', String(length), 'A list can’t have less than nothing in it', `The size here is ${length}.`)
      if (length > 1_000_000) this.stopWith('That’s more room than PrograCode has', 'Try a smaller number.')
      const element = { ...type, dims: type.dims - 1 }
      return new List('array', Array.from({ length }, () => this.blank(element, isZeroed, rest)), element)
    }
    if (type.pointer) return isZeroed ? null : UNSET
    if (this.dialect.id === 'cpp') {
      if (type.name === 'string') return new Str('')
      if (LISTS.has(type.name)) return new List('list', [], type.args[0] ?? null)
      if (type.name in TABLES) return new Table(TABLES[type.name]!, type.args)
    }
    const info = this.classes.get(type.name)
    if (info && (this.isPointy || (info.node.isStruct && this.dialect.id === 'csharp'))) return this.make(info, [], isZeroed)
    if (!isZeroed) return UNSET
    if (WRAPPERS.has(type.name)) return null
    const number = NUMBERS[type.name]
    if (number) return convert(int(0), number, this.dialect)
    if (type.name === this.dialect.boolType) return false
    return null
  }

  make(info: ClassInfo, args: Expression[] | Val[], isZeroed = !this.isPointy): Thing {
    const thing = new Thing(info)
    for (const { name, type } of info.fields) thing.fields.set(name, new Slot(UNSET, type))
    const frame = { ...this.frame, self: thing, info, scope: this.globals }
    // Starting values can use the fields above them.
    this.stack.push(frame)
    for (const { name, type, init } of info.fields) {
      const declarator = (init as VariableDeclaration).declarations[0]!
      thing.fields.get(name)!.value = declarator.init ? this.begin(declarator.init, type, declarator.sizes) : this.blank(type, isZeroed, declarator.sizes)
    }
    this.stack.pop()
    if (info.constructors.length) {
      const maker = this.pick(info.constructors, args.length, info.name)
      this.call(maker, args, thing, info)
    } else if (args.length) this.stopWith(`${info.name} isn’t given anything when it’s made`, `Add a constructor, ${info.name}(…), that takes these values, or leave the ( ) empty.`)
    return thing
  }

  /** Checks a value fits a box of this type, turning it into that type if the language allows it. */
  store(value: Val, type: TypeRef | null, node?: AnyNode): Val {
    if (value === UNSET) return this.isUnset(node)
    if (!type || isAuto(type)) return this.copied(value)
    if (value === NOTHING) return this.stopWith('This command doesn’t hand anything back', 'So there’s nothing to keep. Check that it has a return line.')
    if (type.pointer > 0) {
      if (value instanceof List) return new Pointer(new ItemPlace(this, value, 0))
      if (value instanceof Num && isZero(value)) return null
      return value
    }
    if (type.dims > 0) {
      if (value instanceof List || value === null || value instanceof Pointer) return value
      return this.misfit(value, 'a list')
    }
    const number = NUMBERS[type.name]
    if (number) {
      if (value instanceof Num) return convert(value, number, this.dialect)
      if (typeof value === 'boolean' && this.isPointy) return convert(int(Number(value)), number, this.dialect)
      if (value === null && WRAPPERS.has(type.name)) return null
      if (value === null && this.dialect.id === 'java') return this.needsThing(node ? this.source.slice(node.start, node.end) : 'This')
      return this.misfit(value, number === 'char' ? 'one letter' : 'a number')
    }
    if (type.name === this.dialect.boolType || type.name === 'Boolean') {
      if (typeof value === 'boolean') return value
      if (this.isPointy && value instanceof Num) return !isZero(value)
      return this.misfit(value, 'true or false')
    }
    if (type.name === this.dialect.textType) {
      if (value instanceof Str || (value === null && this.dialect.id !== 'cpp')) return value
      const chars = this.dialect.id === 'cpp' ? this.charsAt(value) : null
      return chars !== null ? new Str(chars) : this.misfit(value, 'text')
    }
    if (value instanceof Num || value instanceof Str || typeof value === 'boolean') {
      if (type.name === 'object' || type.name === 'Object' || !(this.classes.has(type.name) || LISTS.has(type.name) || type.name in TABLES)) return value
      return this.misfit(value, `a ${type.name}`)
    }
    return this.copied(value)
  }

  private misfit(value: Val, needs: string): never {
    return this.fault('TypeError', `expected ${needs}`, 'This value doesn’t fit', `It needs ${needs}, but this is ${describeKind(value)}.`)
  }

  private isUnset(node?: AnyNode): never {
    const name = node ? this.source.slice(node.start, node.end) : 'This box'
    const why = this.isPointy ? ` ${this.dialect.name} would use whatever was left in memory.` : ''
    return this.stopWith(`${name} has no value yet`, `Put something in it before this line.${why}`)
  }

  /** C, C++ and C# structs hand over a copy, not the thing itself. */
  copied(value: Val): Val {
    const copiesThing = value instanceof Thing && (this.isPointy || value.info.node.isStruct)
    if (copiesThing) {
      const copy = new Thing(value.info)
      for (const [name, slot] of value.fields) copy.fields.set(name, new Slot(slot.value instanceof List ? this.duplicate(slot.value) : this.copied(slot.value), slot.type))
      return copy
    }
    if (this.dialect.id === 'cpp' && value instanceof List && value.kind === 'list') return this.duplicate(value)
    if (this.dialect.id === 'cpp' && value instanceof Table) {
      const copy = new Table(value.order, value.types)
      for (const [key, item] of value.entries.values()) copy.set(key, this.copied(item))
      return copy
    }
    return value
  }

  private duplicate(list: List): List {
    return this.isPointy ? new List(list.kind, list.items.map((item) => (item instanceof List ? this.duplicate(item) : this.copied(item))), list.element) : list
  }

  typeOf(value: Val): TypeRef | null {
    if (value instanceof Num) return typeRef(value.type)
    if (typeof value === 'boolean') return typeRef(this.dialect.boolType)
    if (value instanceof Str) return this.dialect.textType ? typeRef(this.dialect.textType) : null
    if (value instanceof Thing) return typeRef(value.info.name)
    return null
  }

  private wholeNumber(node: Expression): number {
    const value = this.eval(node)
    if (value instanceof Num) return Number(value.value)
    return this.misfit(value, 'a whole number')
  }

  // Places

  lookup(name: string): Place | undefined {
    const { frame } = this
    return frame.scope.find(name) ?? frame.self?.fields.get(name) ?? frame.info?.statics.get(name) ?? this.globals.boxes.get(name)
  }

  placeOf(node: Expression | Pattern): Place {
    if (node.type === 'Identifier') {
      const place = this.lookup(node.name)
      return place ?? this.unknown(node.name)
    }
    if (node.type === 'UnaryExpression' && node.operator === '*') return this.pointedAt(this.eval(node.argument), node.argument)
    if (node.type === 'UpdateExpression' || node.type === 'AssignmentExpression') {
      this.eval(node)
      return this.placeOf(node.type === 'UpdateExpression' ? node.argument : node.left)
    }
    if (node.type !== 'MemberExpression') {
      // A value with no box of its own, as when a C++ command takes `const string&`.
      const value = this.eval(node as Expression)
      return new Slot(value, this.typeOf(value))
    }
    if (node.computed) return this.itemPlace(node)
    const info = node.object.type === 'Identifier' && !this.lookup(node.object.name) ? this.classes.get(node.object.name) : undefined
    const name = (node.property as { name: string }).name
    if (info) return info.statics.get(name) ?? this.unknown(`${info.name}.${name}`)
    let owner = this.eval(node.object)
    if (owner instanceof Pointer) owner = owner.place.get()
    if (owner === null) this.needsThing(this.source.slice(node.object.start, node.object.end))
    if (owner === UNSET) this.isUnset(node.object)
    if (owner instanceof Thing) {
      const field = owner.fields.get(name) ?? owner.info.statics.get(name)
      return field ?? this.stopWith(`${owner.info.name} has no ${name}`, `It has: ${[...owner.fields.keys()].join(', ') || 'nothing'}.`)
    }
    if (owner instanceof Entry && (name === 'second' || name === 'Value')) {
      const { table, key } = owner
      return { type: table.types[1] ?? null, get: () => table.get(key) ?? null, set: (value) => table.set(key, value) }
    }
    return new Slot(this.property(owner, name, node), null)
  }

  private pointedAt(value: Val, node: AnyNode): Place {
    if (value instanceof Pointer) return value.place
    if (value instanceof List) return new ItemPlace(this, value, 0)
    if (value === null) return this.needsThing(this.source.slice(node.start, node.end))
    return this.unknown(`what * does to ${describeKind(value)}`)
  }

  private itemPlace(node: MemberExpression): Place {
    let owner = this.eval(node.object)
    if (owner instanceof Pointer && owner.place instanceof ItemPlace) return owner.place.moved(this.wholeNumber(node.property))
    if (owner instanceof Pointer) owner = owner.place.get()
    if (owner instanceof List) return new ItemPlace(this, owner, this.wholeNumber(node.property))
    if (owner instanceof Table) {
      const table = owner
      const key = this.store(this.eval(node.property), table.types[0] ?? null, node.property)
      const type = table.types[1] ?? null
      return {
        type,
        get: () => {
          const found = table.get(key)
          if (found !== undefined) return found
          if (this.dialect.id !== 'cpp') return this.missingKey(key)
          // Just looking something up in a C++ map adds it.
          const blank = type ? this.blank(type, true) : null
          table.set(key, blank)
          return blank
        },
        set: (value) => table.set(key, value),
      }
    }
    if (owner instanceof Str && this.dialect.id !== 'java') {
      const index = this.wholeNumber(node.property)
      const { text } = owner
      if (index < 0 || index >= text.length) this.badIndex(index, text.length, 'text')
      return {
        type: typeRef('char'),
        get: () => char(text[index]!),
        set: (value) => {
          if (this.dialect.id === 'csharp') this.stopWith('Text can’t be changed one letter at a time', 'In C#, make new text instead, for example with Replace or Substring.')
          this.placeOf(node.object).set(new Str(text.slice(0, index) + this.text(value) + text.slice(index + 1)))
        },
      }
    }
    if (owner === null) this.needsThing(this.source.slice(node.object.start, node.object.end))
    if (owner === UNSET) this.isUnset(node.object)
    return this.stopWith(`[ ] can’t be used on ${describeKind(owner)}`, 'Only lists, text and lookup tables have items to pick with [ ].')
  }

  missingKey(key: Val): never {
    const shown = this.text(key)
    return this.fault('KeyNotFoundException', `The given key '${shown}' was not present in the dictionary.`, `${codeText(key, this.dialect)} isn’t in the lookup table`, 'Check the spelling, or test for it first with ContainsKey.')
  }

  // Expressions

  eval(node: Expression): Val {
    switch (node.type) {
      case 'Literal':
        return this.literal(node)
      case 'Identifier': {
        const place = this.lookup(node.name)
        if (place) {
          const value = place.get()
          return value === UNSET ? this.isUnset(node) : value
        }
        const constant = own(constants[this.dialect.id], node.name)
        return constant !== undefined ? constant : this.unknown(node.name)
      }
      case 'BinaryExpression':
        return this.binary(node)
      case 'LogicalExpression': {
        if (node.operator === '??') return this.eval(node.left) ?? this.eval(node.right)
        const left = this.truth(node.left)
        return node.operator === '&&' ? left && this.truth(node.right) : left || this.truth(node.right)
      }
      case 'AssignmentExpression': {
        const place = this.placeOf(node.left)
        if (node.operator === '=') {
          const value = node.right.type === 'ArrayExpression' && place.type ? this.build(node.right, place.type) : this.store(this.eval(node.right), place.type, node.right)
          place.set(value)
          return value
        }
        const old = place.get()
        if (old === UNSET) this.isUnset(node.left as Expression)
        if (node.operator === '??=') {
          if (old === null) place.set(this.store(this.eval(node.right), place.type, node.right))
          return place.get()
        }
        const value = this.operate(node.operator.slice(0, -1), old, this.eval(node.right), node)
        // `x += 1.5` quietly fits the answer back into the box, even in Java.
        const kept = value instanceof Num && place.type && NUMBERS[place.type.name] ? convert(value, NUMBERS[place.type.name]!, this.dialect) : this.store(value, place.type, node)
        place.set(kept)
        return kept
      }
      case 'UpdateExpression': {
        const place = this.placeOf(node.argument)
        const old = place.get()
        if (old === UNSET) this.isUnset(node.argument)
        const by = int(node.operator === '++' ? 1 : -1)
        let value: Val
        if (old instanceof Pointer && old.place instanceof ItemPlace) value = new Pointer(old.place.moved(Number(by.value)))
        else if (old instanceof Num) value = convert(arithmetic('+', old, by, this.dialect), old.type, this.dialect)
        else value = this.misfit(old, 'a number')
        place.set(value)
        return node.prefix ? value : old
      }
      case 'UnaryExpression':
        return this.unary(node)
      case 'ConditionalExpression': {
        // Both answers end up as the same type, so `x ? 1 : 2.5` gives 1.0.
        const value = this.truth(node.test) ? this.eval(node.consequent) : this.eval(node.alternate)
        const other = node.consequent.type === 'Literal' && node.alternate.type === 'Literal' ? [node.consequent, node.alternate].find((part) => (part as { kind?: string }).kind === 'double') : null
        return other && value instanceof Num ? convert(value, 'double', this.dialect) : value
      }
      case 'MemberExpression':
        return this.member(node)
      case 'CallExpression':
        return this.callExpression(node)
      case 'NewExpression':
        return this.newValue(node)
      case 'ThisExpression':
        return this.frame.self ? (this.isPointy ? new Pointer(new Slot(this.frame.self, null)) : this.frame.self) : this.unknown('this here')
      case 'CastExpression':
        return this.cast(this.eval(node.expression), node.typeRef, node)
      case 'TemplateLiteral': {
        let text = node.quasis[0]!.value.cooked ?? ''
        node.expressions.forEach((part, index) => {
          const { align = 0, format = '' } = node.formats?.[index] ?? {}
          const shown = formatWith(this, this.known(this.eval(part), part), format)
          text += (align < 0 ? shown.padEnd(-align) : shown.padStart(align)) + (node.quasis[index + 1]!.value.cooked ?? '')
        })
        return new Str(text)
      }
      case 'SizeofExpression':
        return new Num('ulong', BigInt(this.sizeOf(node.typeRef, node.argument)))
      case 'ArrayExpression': {
        const items = node.elements.map((item) => this.eval(item!))
        return new List('array', items, items[0] === undefined ? null : this.typeOf(items[0]))
      }
      default:
        return this.unknown('this')
    }
  }

  private known(value: Val, node: AnyNode): Val {
    if (value === UNSET) return this.isUnset(node)
    if (value === NOTHING) return this.stopWith('This command doesn’t hand anything back', 'So there’s nothing to show. Check that it has a return line.')
    return value
  }

  private literals = new Map<AnyNode, List>()

  private literal(node: Expression & { type: 'Literal' }): Val {
    const { value, kind } = node
    if (value === null || typeof value === 'boolean') return value
    if (kind === 'char') return char(value as string)
    if (typeof value === 'string') {
      if (this.dialect.id !== 'c') return new Str(value, true)
      let list = this.literals.get(node)
      if (!list) this.literals.set(node, (list = this.letters(new Str(value))))
      return list
    }
    if (kind === 'long') return new Num('long', BigInt.asIntN(64, BigInt(value)))
    if (/m$/i.test(node.raw) && this.dialect.id === 'csharp' && !/^0x/i.test(node.raw)) return new Num('decimal', decimal(node.raw.replace(/_/g, '')))
    if (kind === 'float') return new Num('float', Math.fround(value as number))
    return kind === 'double' ? new Num('double', value as number) : int(value as number)
  }

  private unary(node: Expression & { type: 'UnaryExpression' }): Val {
    if (node.operator === '&') return new Pointer(this.placeOf(node.argument))
    if (node.operator === '*') {
      const value = this.pointedAt(this.eval(node.argument), node.argument).get()
      return value === UNSET ? this.isUnset(node) : value
    }
    if (node.operator === '!') return !this.truth(node.argument)
    const value = this.eval(node.argument)
    const number = typeof value === 'boolean' && this.isPointy ? int(Number(value)) : value
    if (!(number instanceof Num)) return this.misfit(value, 'a number')
    if (node.operator === '-') return negate(number, this.dialect)
    if (node.operator === '~') return typeof number.value === 'bigint' ? new Num(number.type, ~number.value) : int(~Number(number.value))
    return ['char', 'short', 'byte'].includes(number.type) ? convert(number, 'int', this.dialect) : number
  }

  private binary(node: Expression & { type: 'BinaryExpression' | 'LogicalExpression' }): Val {
    if (node.operator === ',') {
      this.eval(node.left)
      return this.eval(node.right)
    }
    const left = this.eval(node.left)
    if (left instanceof Tool && (left.name === 'cout' || left.name === 'cerr') && node.operator === '<<') {
      this.toStream(this.known(this.eval(node.right), node.right))
      return left
    }
    if (left instanceof Tool && left.name === 'cin' && node.operator === '>>') {
      const place = this.placeOf(node.right)
      if (!place.type) this.unknown('how to read this')
      place.set(this.readTyped(place.type!))
      return left
    }
    return this.operate(node.operator, this.known(left, node.left), this.known(this.eval(node.right), node.right), node)
  }

  private toStream(value: Val) {
    const { stream } = this
    if (value instanceof Tool) {
      if (value.name === 'endl') this.recorder.write('\n')
      else if (value.name === 'fixed') stream.fixed = true
      else if (value.name === 'setprecision') stream.precision = value.amount
      else if (value.name === 'setw') stream.width = value.amount
      return
    }
    let text: string
    if (value instanceof Num && (value.type === 'double' || value.type === 'float')) {
      const amount = value.value as number
      text = stream.fixed ? fixedPlaces(value, stream.precision, this.dialect) : general(amount, stream.precision)
    } else text = this.text(value)
    this.recorder.write(text.padStart(stream.width))
    stream.width = 0
  }

  operate(operator: string, left: Val, right: Val, node: AnyNode): Val {
    if (operator === '==' || operator === '!=') {
      const isSame = this.same(left, right)
      return operator === '==' ? isSame : !isSame
    }
    if (this.isPointy) {
      if (left instanceof List) left = new Pointer(new ItemPlace(this, left, 0))
      if (right instanceof List) right = new Pointer(new ItemPlace(this, right, 0))
      if (left instanceof Pointer && right instanceof Num && left.place instanceof ItemPlace && (operator === '+' || operator === '-')) {
        return new Pointer(left.place.moved(Number(right.value) * (operator === '+' ? 1 : -1)))
      }
      if (left instanceof Pointer && right instanceof Pointer && left.place instanceof ItemPlace && right.place instanceof ItemPlace) {
        const [a, b] = [left.place.index, right.place.index]
        return operator === '-' ? new Num('long', BigInt(a - b)) : compareWith(operator, Math.sign(a - b))
      }
      if (typeof left === 'boolean') left = int(Number(left))
      if (typeof right === 'boolean') right = int(Number(right))
    }
    if (operator === '+' && (left instanceof Str || right instanceof Str)) {
      if (this.dialect.id === 'cpp') {
        const other = left instanceof Str ? right : left
        const isLetter = other instanceof Num && other.type === 'char'
        if (!(other instanceof Str) && !isLetter && this.charsAt(other) === null) this.stopWith('Text and numbers can’t be joined with +', 'Turn the number into text first with to_string( ), or show them one after the other with <<.')
      }
      return new Str(this.text(left) + this.text(right))
    }
    if (['<', '>', '<=', '>='].includes(operator)) {
      const canCompare = (left instanceof Num && right instanceof Num) || (this.dialect.id === 'cpp' && left instanceof Str && right instanceof Str)
      if (!canCompare) {
        const isText = left instanceof Str && right instanceof Str
        this.stopWith(`${operator} can’t compare these`, isText ? `Text is put in order with ${this.dialect.id === 'java' ? 'compareTo' : 'CompareTo'} in ${this.dialect.name}.` : `One is ${describeKind(left)} and the other is ${describeKind(right)}.`)
      }
      // Comparing a whole number below 0 with a size turns it into a huge one, in C and C++.
      if (this.isPointy && left instanceof Num && right instanceof Num && (left.type === 'ulong' || right.type === 'ulong') && !isFloating(left) && !isFloating(right)) {
        left = convert(left, 'ulong', this.dialect)
        right = convert(right, 'ulong', this.dialect)
      }
      return compareWith(operator, compare(left, right))
    }
    if (typeof left === 'boolean' && typeof right === 'boolean' && ['&', '|', '^'].includes(operator)) return operator === '&' ? left && right : operator === '|' ? left || right : left !== right
    if (left === null || right === null) this.needsThing('A value here')
    if (!(left instanceof Num) || !(right instanceof Num)) {
      return this.stopWith(`${operator} doesn’t work here`, `One side is ${describeKind(left)} and the other is ${describeKind(right)}.`)
    }
    try {
      return arithmetic(operator, left, right, this.dialect)
    } catch (error) {
      if (!(error instanceof DividedByZero)) throw error
      this.recorder.line = node.loc.start.line
      const title = 'A number can’t be divided by 0'
      const detail = 'Use an if to check that the bottom number isn’t 0 first.'
      if (this.dialect.id === 'java') return this.fault('ArithmeticException', '/ by zero', title, detail)
      if (this.dialect.id === 'csharp') return this.fault('DivideByZeroException', 'Attempted to divide by zero.', title, detail)
      return this.stopWith(title, detail)
    }
  }

  /** Whether this is an Integer rather than an int, which Java's list.remove treats differently. */
  isBoxed(node: Expression | undefined): boolean {
    if (!node) return false
    if (node.type === 'Identifier') return WRAPPERS.has(this.lookup(node.name)?.type?.name ?? '')
    return /^(Integer\.valueOf|\(Integer\))/.test(this.source.slice(node.start, node.end))
  }

  same(left: Val, right: Val): boolean {
    if (left instanceof Str && right instanceof Str) {
      // Java's == asks whether two texts are the very same one.
      if (this.dialect.id === 'java') return left === right || (left.isLiteral && right.isLiteral && left.text === right.text)
      return left.text === right.text
    }
    if (left instanceof Pointer || right instanceof Pointer) {
      const [a, b] = [left, right].map((side) => (side instanceof List ? new Pointer(new ItemPlace(this, side, 0)) : side))
      if (!(a instanceof Pointer) || !(b instanceof Pointer)) return false
      if (a.place instanceof ItemPlace && b.place instanceof ItemPlace) return a.place.list === b.place.list && a.place.index === b.place.index
      return a.place === b.place
    }
    if ((left instanceof Num || typeof left === 'boolean') && (right instanceof Num || typeof right === 'boolean')) return compare(left, right) === 0
    return left === right
  }

  /** Whether two values say the same thing, as .equals() and Contains() ask. */
  equals(left: Val, right: Val): boolean {
    if (left instanceof Str && right instanceof Str) return left.text === right.text
    if (left instanceof Num && right instanceof Num && left.type !== right.type && this.dialect.id === 'java') return false
    return this.same(left, right)
  }

  cast(value: Val, type: TypeRef, node: AnyNode): Val {
    const number = NUMBERS[type.name]
    if (number && !type.dims && !type.pointer) {
      if (value instanceof Num) return convert(value, number, this.dialect)
      if (typeof value === 'boolean' && this.isPointy) return convert(int(Number(value)), number, this.dialect)
      const how = { java: 'Integer.parseInt( )', csharp: 'int.Parse( )', c: 'atoi( )', cpp: 'stoi( )' }[this.dialect.id]
      return this.stopWith(`${describeKind(value)[0]!.toUpperCase()}${describeKind(value).slice(1)} can’t become a number this way`, `Use ${how} to turn text into a number.`)
    }
    return this.store(value, type, node)
  }

  private sizeOf(type: TypeRef | null, node: Expression | null): number {
    const bytes: Record<string, number> = { char: 1, bool: 1, short: 2, int: 4, uint: 4, float: 4, long: 8, ulong: 8, double: 8, size_t: 8 }
    if (type) return type.pointer ? 8 : (bytes[type.name] ?? 8)
    const isBox = node!.type === 'Identifier' || node!.type === 'MemberExpression'
    const place = isBox ? this.placeOf(node!) : null
    // An array handed to a function is only a pointer there.
    if (place && this.handedOver.has(place)) return 8
    const value = place ? place.get() : this.eval(node!)
    const measure = (item: Val, kind: TypeRef | null): number => {
      if (item instanceof List) return item.items.reduce((sum: number, inner) => sum + measure(inner, item.element), 0)
      if (item instanceof Num) return bytes[item.type] ?? 8
      if (item === UNSET && kind) return kind.pointer ? 8 : (bytes[kind.name] ?? 8)
      return typeof item === 'boolean' ? 1 : 8
    }
    return measure(value, place?.type ?? null)
  }

  private handedOver = new WeakSet<Place>()

  private member(node: MemberExpression): Val {
    if (!node.computed) {
      const constant = own(statics[this.dialect.id], this.source.slice(node.start, node.end).replace(/\s|std::/g, ''))
      if (constant && typeof constant !== 'function' && !this.lookup(rootOf(node) ?? '')) return constant
      if (node.object.type !== 'Identifier' || this.lookup(node.object.name) || !this.classes.has(node.object.name)) {
        let owner = this.eval(node.object)
        if (owner instanceof Pointer) owner = owner.place.get()
        if (owner === null) this.needsThing(this.source.slice(node.object.start, node.object.end))
        if (!(owner instanceof Thing)) return this.property(owner, (node.property as { name: string }).name, node)
      }
    }
    const value = this.placeOf(node).get()
    return value === UNSET ? this.isUnset(node) : value
  }

  private property(owner: Val, name: string, node: AnyNode): Val {
    const found = own(properties[this.dialect.id][kindOf(owner)], name)
    if (found) return found(this, owner)
    if (own(methods[this.dialect.id][kindOf(owner)], name)) return this.stopWith(`${name} needs ( ) after it`, `It’s something to do, not a value, so write ${this.source.slice(node.start, node.end)}().`)
    return this.unknown(`.${name} on ${describeKind(owner)}`)
  }

  // Calling

  private callExpression(node: CallExpression): Val {
    const { callee } = node
    if (callee.type === 'Identifier') return this.callByName(callee.name, node)
    if (callee.type !== 'MemberExpression' || callee.computed) return this.unknown('this kind of call')
    const name = (callee.property as { name: string }).name
    const root = rootOf(callee)

    if (root && !this.lookup(root)) {
      const dotted = this.source.slice(callee.start, callee.end).replace(/\s|std::/g, '')
      const shared = own(statics[this.dialect.id], dotted)
      if (typeof shared === 'function') return shared(this, this.values(node.arguments), node)
      const info = callee.object.type === 'Identifier' ? this.classes.get(callee.object.name) : undefined
      if (info) {
        const found = info.methods.get(name)
        if (!found) return this.stopWith(`${info.name} has no command called ${name}`, `It has: ${[...info.methods.keys()].join(', ') || 'none'}.`)
        return this.call(this.pick(found, node.arguments.length, name), node.arguments, null, info)
      }
      if (own(constants[this.dialect.id], root) === undefined) return this.unknown(dotted)
    }

    let owner = this.eval(callee.object)
    if (owner instanceof Pointer) owner = owner.place.get()
    if (owner === null) this.needsThing(this.source.slice(callee.object.start, callee.object.end))
    if (owner === UNSET) this.isUnset(callee.object)
    if (owner instanceof Thing) {
      const found = owner.info.methods.get(name)
      if (found) return this.call(this.pick(found, node.arguments.length, name), node.arguments, owner, owner.info)
      if (['equals', 'Equals'].includes(name)) return this.same(owner, this.eval(node.arguments[0]!))
      if (['toString', 'ToString'].includes(name)) return new Str(this.text(owner))
      return this.stopWith(`${owner.info.name} has no command called ${name}`, `It has: ${[...owner.info.methods.keys()].join(', ') || 'none'}.`)
    }
    const method = own(methods[this.dialect.id][kindOf(owner)], name)
    if (!method) return this.unknown(`.${name}( ) on ${describeKind(owner)}`)
    return method(this, owner, this.values(node.arguments), node)
  }

  private callByName(name: string, node: CallExpression): Val {
    const { frame } = this
    const sibling = frame.info?.methods.get(name)
    if (sibling) return this.call(this.pick(sibling, node.arguments.length, name), node.arguments, frame.self, frame.info)
    const mine = this.functions.get(name)?.filter((found) => found.body.start >= 0)
    if (mine?.length) return this.call(this.pick(mine, node.arguments.length, name), node.arguments, null, null)
    if (this.functions.has(name)) this.stopWith(`${name} was promised but never written`, 'Its first line is there, but not the { } with what it does.')
    const info = this.classes.get(name)
    if (info && this.dialect.id === 'cpp') return this.make(info, node.arguments)
    const raw = own(rawFunctions[this.dialect.id], name)
    if (raw) return raw(this, node)
    const shared = own(functions[this.dialect.id], name)
    if (shared) return shared(this, this.values(node.arguments), node)
    if (NUMBERS[name] && node.arguments[0]) return this.cast(this.eval(node.arguments[0]), typeRef(name), node)
    if (isTroubleName(name)) return new Trouble(name, node.arguments[0] ? this.text(this.eval(node.arguments[0])) : name)
    if (name === 'string' || name === 'vector') return this.newValue({ ...node, type: 'NewExpression', callee: node.callee, typeRef: typeRef(name) })
    return this.unknown(`${name}( )`)
  }

  values(nodes: Expression[]): Val[] {
    return nodes.map((node) => this.known(this.eval(node), node))
  }

  private pick(found: FunctionDeclaration[], given: number, name: string): FunctionDeclaration {
    const match = found.find((node) => node.params.length === given)
    if (match) return match
    const needs = found[0]!.params.length
    return this.stopWith(`${name} needs ${needs} ${needs === 1 ? 'value' : 'values'}`, `This line gives it ${given}.`)
  }

  call(node: FunctionDeclaration, args: (Expression | Val)[], self: Thing | null, info: ClassInfo | null): Val {
    // C#’s functions can see the boxes of the program around them. Everywhere else, only what’s shared.
    const isLocal = this.dialect.id === 'csharp' && !info && !node.isStatic
    const scope = new Scope(isLocal ? this.stack[0]!.scope : this.globals)
    node.params.forEach((param, index) => {
      const { name, typeRef: type } = param as { name: string; typeRef: TypeRef }
      const arg = args[index]!
      const isCode = typeof arg === 'object' && arg !== null && 'loc' in arg
      if (type.ref && isCode) {
        scope.boxes.set(name, this.placeOf(arg))
        return
      }
      const slot = new Slot(isCode ? this.begin(arg, type) : this.store(arg as Val, type), type)
      if (type.dims) this.handedOver.add(slot)
      scope.boxes.set(name, slot)
    })
    if (this.stack.length > MAX_CALLS) this.tooDeep()

    const line = this.recorder.line
    const frame: Frame = { id: this.nextFrame++, name: node.id.name, scope, self, info, returns: node.returns ?? null }
    this.stack.push(frame)
    this.recorder.record('call', node.loc.start.line, frame.id, frame.name)
    this.result = NOTHING
    const signal = this.block(node.body.body)
    const result: Val = signal === 'return' ? this.result : NOTHING
    if (signal !== 'return' && node.returns && node.returns.name !== 'void') {
      this.stopWith(`${node.id.name} ended without handing anything back`, `It promises ${this.source.slice(node.start, node.id.start).trim()}, so every way through it needs a return line.`)
    }
    this.recorder.record('return', this.recorder.line, frame.id, frame.name, () => {
      const shown = result === NOTHING ? null : this.encode(result, node.returns ?? null)
      return { value: shown && (shown.kind === 'atom' ? shown.text : shown.kind === 'list' ? `[${shown.items.map((item) => (item.kind === 'atom' ? item.text : '…')).join(', ')}]` : `a ${shown.type}`) }
    })
    this.stack.pop()
    this.recorder.line = line
    return result
  }

  tooDeep(): never {
    return this.fault(this.dialect.id === 'java' ? 'StackOverflowError' : 'StackOverflow', '', 'This command keeps calling itself', 'It needs an if that returns without calling itself again.')
  }

  private newValue(node: NewExpression): Val {
    const type = node.typeRef!
    const isNew = this.source.startsWith('new', node.start)
    if (node.sizes?.length) {
      const list = this.blank({ ...type, dims: type.dims }, true, node.sizes)
      return node.items ? this.build(node.items as ArrayExpression, type) : list
    }
    if (type.dims && node.items) return this.build(node.items as ArrayExpression, type)

    const info = this.classes.get(type.name)
    if (info) {
      const thing = this.make(info, node.arguments)
      // C# can fill fields straight away: new Dog { Name = "Rex" }.
      if (node.items?.type === 'ArrayExpression') {
        for (const item of node.items.elements) {
          if (item?.type !== 'AssignmentExpression' || item.left.type !== 'Identifier') continue
          const field = thing.fields.get(item.left.name) ?? this.stopWith(`${info.name} has no ${item.left.name}`, `It has: ${[...thing.fields.keys()].join(', ')}.`)
          field.set(this.store(this.eval(item.right), field.type, item.right))
        }
      }
      return isNew && this.dialect.id === 'cpp' ? new Pointer(new Slot(thing, null)) : thing
    }
    if (isTroubleName(type.name)) return new Trouble(type.name, node.arguments[0] ? this.text(this.eval(node.arguments[0])) : '')
    if (node.items) return this.build(node.items as ArrayExpression, type)
    if (LISTS.has(type.name)) {
      const element = type.args[0] ?? null
      const [first, second] = this.values(node.arguments)
      if (this.dialect.id === 'cpp' && first instanceof Num) {
        const length = Number(first.value)
        return new List('list', Array.from({ length }, () => (second !== undefined ? this.copied(this.store(second, element)) : this.blank(element ?? typeRef('int'), true))), element)
      }
      return new List('list', first instanceof List ? [...first.items] : [], element)
    }
    if (type.name in TABLES) return new Table(TABLES[type.name]!, type.args)
    const maker = own(makers[this.dialect.id], type.name)
    if (maker) return maker(this, this.values(node.arguments))
    return this.unknown(type.name)
  }

  // Text

  /** The letters a C pointer or array leads to, up to the zero that ends them. */
  charsAt(value: Val): string | null {
    const place = value instanceof Pointer ? value.place : value instanceof List ? new ItemPlace(this, value, 0) : null
    if (!(place instanceof ItemPlace) || place.list.element?.name !== 'char') return null
    let text = ''
    for (const item of place.list.items.slice(place.index)) {
      if (!(item instanceof Num) || !item.value) return item instanceof Num ? text : null
      text += numberText(item, this.dialect)
    }
    return text
  }

  text(value: Val): string {
    if (value instanceof Str) return value.text
    if (value instanceof Num) return numberText(value, this.dialect)
    if (typeof value === 'boolean') return this.dialect.id === 'csharp' ? (value ? 'True' : 'False') : this.isPointy ? String(Number(value)) : String(value)
    if (value === null) return this.dialect.id === 'csharp' ? '' : this.dialect.id === 'java' ? 'null' : '0'
    if (value === UNSET) return this.isUnset()
    if (value === NOTHING) return ''
    const chars = this.isPointy ? this.charsAt(value) : null
    if (chars !== null) return chars
    if (value instanceof Pointer) return '0x7ffd5e8c'
    const isJava = this.dialect.id === 'java'
    const hash = (id: number) => (0x1b28cdfa + id * 0x2a139a5).toString(16).slice(0, 8)
    if (value instanceof Trouble) return isJava ? `${javaName(value.name)}${value.message ? `: ${value.message}` : ''}` : value.message
    if (value instanceof Entry) return isJava ? `${this.text(value.key)}=${this.text(value.value)}` : `[${this.text(value.key)}, ${this.text(value.value)}]`
    if (value instanceof Thing) {
      const own = value.info.methods.get(isJava ? 'toString' : 'ToString')?.find((method) => !method.params.length)
      if (own) return this.text(this.call(own, [], value, value.info))
      return isJava ? `${value.info.name}@${hash(value.id)}` : value.info.name
    }
    if (isJava) {
      if (value instanceof Table) return `{${value.list().map(([key, item]) => `${this.text(key)}=${this.text(item)}`).join(', ')}}`
      if (value instanceof List && value.kind === 'list') return `[${value.items.map((item) => this.text(item)).join(', ')}]`
      if (value instanceof List) {
        const code = { int: 'I', double: 'D', char: 'C', boolean: 'Z', long: 'J', float: 'F', byte: 'B', short: 'S' }[value.element?.name ?? '']
        return `[${value.element?.dims ? '[' : ''}${code ?? `Ljava.lang.${value.element?.name};`}@${hash(value.id)}`
      }
    }
    if (this.dialect.id === 'csharp') {
      const names: Record<string, string> = { int: 'Int32', double: 'Double', string: 'String', bool: 'Boolean', char: 'Char', long: 'Int64', float: 'Single', decimal: 'Decimal' }
      const full = (type: TypeRef | null | undefined) => `System.${names[type?.name ?? ''] ?? type?.name ?? 'Object'}`
      if (value instanceof List) return value.kind === 'array' ? `${full(value.element)}[]` : `System.Collections.Generic.List\`1[${full(value.element)}]`
      if (value instanceof Table) return `System.Collections.Generic.Dictionary\`2[${value.types.map(full).join(',')}]`
    }
    return this.stopWith(`${describeKind(value)[0]!.toUpperCase()}${describeKind(value).slice(1)} can’t be shown all at once`, 'Go through it with a loop, and show one item at a time.')
  }

  // Reading what's typed

  private more() {
    this.typed += `${this.recorder.answer()}\n`
  }

  readLine(): string {
    if (!this.typed) this.more()
    const end = this.typed.indexOf('\n')
    const line = this.typed.slice(0, end)
    this.typed = this.typed.slice(end + 1)
    return line
  }

  skipSpaces() {
    this.typed = this.typed.trimStart()
  }

  skipLine() {
    this.typed = this.typed.slice(this.typed.indexOf('\n') + 1)
  }

  readLetter(): string {
    if (!this.typed) this.more()
    const letter = this.typed[0]!
    this.typed = this.typed.slice(1)
    return letter
  }

  /** The next word, skipping any spaces and new lines before it. */
  readWord(): string {
    for (;;) {
      this.typed = this.typed.trimStart()
      if (this.typed) break
      this.more()
    }
    const word = /^\S+/.exec(this.typed)![0]
    this.typed = this.typed.slice(word.length)
    return word
  }

  readNumber(isWhole: boolean): Num {
    const word = this.readWord()
    const isRight = isWhole ? /^[-+]?\d+$/.test(word) : /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(word)
    if (!isRight) {
      this.fault('InputMismatchException', `For input string: "${word}"`, `“${word}” isn’t ${isWhole ? 'a whole number' : 'a number'}`, 'The program was waiting for a number here. Run it again and type one, using digits.')
    }
    return isWhole ? int(Number(word)) : new Num('double', Number(word))
  }

  readTyped(type: TypeRef): Val {
    if (type.name === 'string') return new Str(this.readWord())
    if (type.name === 'char') {
      const word = this.readWord()
      this.typed = word.slice(1) + this.typed
      return char(word[0]!)
    }
    if (type.name === 'bool') return Number(this.readNumber(true).value) !== 0
    const number = NUMBERS[type.name] ?? this.unknown('how to read this')
    return convert(this.readNumber(!['double', 'float'].includes(number)), number, this.dialect)
  }
}

/** One item in a list, which a pointer can move along from. */
export class ItemPlace implements Place {
  readonly list: List
  readonly index: number
  readonly type: TypeRef | null
  private machine: Machine

  constructor(machine: Machine, list: List, index: number) {
    this.machine = machine
    this.list = list
    this.index = index
    this.type = list.element
  }

  private check() {
    if (this.index < 0 || this.index >= this.list.items.length) this.machine.badIndex(this.index, this.list.items.length, this.list.kind)
  }

  get() {
    this.check()
    return this.list.items[this.index]!
  }

  set(value: Val) {
    this.check()
    this.list.items[this.index] = value
  }

  moved(by: number) {
    return new ItemPlace(this.machine, this.list, this.index + by)
  }
}

const isFloating = (value: Num) => value.type === 'double' || value.type === 'float'

function compareWith(operator: string, order: number): boolean {
  if (operator === '<') return order < 0
  if (operator === '>') return order > 0
  return operator === '<=' ? order <= 0 : order >= 0
}

function rootOf(node: Expression): string | null {
  let current: Expression = node
  while (current.type === 'MemberExpression') current = current.object
  return current.type === 'Identifier' ? current.name : null
}

export function kindOf(value: Val): string {
  if (value instanceof Str) return 'text'
  if (value instanceof List) return value.kind
  if (value instanceof Table) return 'table'
  if (value instanceof Entry) return 'entry'
  if (value instanceof Trouble) return 'trouble'
  if (value instanceof Tool) return value.name
  return 'number'
}

export function describeKind(value: Val): string {
  if (value instanceof Num) return value.type === 'char' ? 'one letter' : isFloating(value) || value.type === 'decimal' ? 'a number with decimals' : 'a whole number'
  if (value instanceof Str) return 'text'
  if (typeof value === 'boolean') return 'true or false'
  if (value instanceof List) return 'a list'
  if (value instanceof Table) return 'a lookup table'
  if (value instanceof Thing) return `a ${value.info.name}`
  if (value instanceof Pointer) return 'a pointer'
  if (value instanceof Trouble) return 'an exception'
  return value === null ? 'nothing' : 'something else'
}

export function javaName(name: string) {
  return `java.${/^(InputMismatch|ConcurrentModification|NoSuchElement|MissingFormat|IllegalFormat|UnknownFormat)/.test(name) ? 'util' : 'lang'}.${name}`
}
