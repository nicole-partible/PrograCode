import { type Edit, nearest, type Problem, tidy } from '../../lib/problems'
import type { AnyNode, CallExpression, Expression, FunctionDeclaration, MemberExpression, Statement, TypeRef, VariableDeclaration } from './ast'
import { typeText, walk } from './ast'
import type { Dialect } from './dialects'
import { lex } from './lexer'
import { builtInMembers, builtInNames, isTroubleName, methods, own, properties } from './library'
import { parse } from './parse'

/** Finds mistakes without running anything, the way a compiler would, but says what to do about them. */
export const checkWith = (dialect: Dialect) => (source: string): Problem[] => {
  const { program, problems } = parse(source, dialect)
  const checker = new Checker(source, dialect, problems)
  checker.run(program.body)
  return tidy(problems)
}

const NUMBERS = ['byte', 'short', 'char', 'int', 'uint', 'long', 'ulong', 'size_t', 'float', 'double', 'decimal']
const WRAPPERS: Record<string, string> = { Integer: 'int', Long: 'long', Double: 'double', Float: 'float', Character: 'char', Boolean: 'boolean', Short: 'short', Byte: 'byte' }
const LISTS = ['ArrayList', 'List', 'LinkedList', 'vector', 'IList']
const TABLES = ['HashMap', 'Map', 'LinkedHashMap', 'TreeMap', 'Dictionary', 'map', 'unordered_map']

const type = (name: string, extra: Partial<TypeRef> = {}): TypeRef => ({ name, args: [], dims: 0, pointer: 0, ref: false, ...extra })

/** What some built-in commands hand back, where getting it wrong is a common mistake. */
const GIVES: Record<string, string> = {
  'Integer.parseInt': 'int', 'int.Parse': 'int', 'Convert.ToInt32': 'int', stoi: 'int', atoi: 'int', strlen: 'int', rand: 'int', strcmp: 'int',
  'Double.parseDouble': 'double', 'double.Parse': 'double', 'Convert.ToDouble': 'double', stod: 'double',
  'Math.sqrt': 'double', 'Math.pow': 'double', 'Math.random': 'double', 'Math.floor': 'double', 'Math.ceil': 'double', 'Math.round': 'long', sqrt: 'double', pow: 'double',
  'Math.Sqrt': 'double', 'Math.Pow': 'double', 'decimal.Parse': 'decimal',
  'Console.ReadLine': 'text', 'IO.readln': 'text', 'String.valueOf': 'text', 'String.format': 'text', 'Integer.toString': 'text', to_string: 'text', 'string.Join': 'text',
}
const METHOD_GIVES: Record<string, string> = {
  nextInt: 'int', nextDouble: 'double', nextLine: 'text', next: 'text', Next: 'int', NextDouble: 'double', length: 'int', size: 'int', indexOf: 'int', IndexOf: 'int', charAt: 'char', substring: 'text', Substring: 'text',
  toUpperCase: 'text', toLowerCase: 'text', ToUpper: 'text', ToLower: 'text', trim: 'text', Trim: 'text', replace: 'text', Replace: 'text', toString: 'text', ToString: 'text',
  equals: 'bool', equalsIgnoreCase: 'bool', contains: 'bool', Contains: 'bool', isEmpty: 'bool', startsWith: 'bool', StartsWith: 'bool', endsWith: 'bool', EndsWith: 'bool', containsKey: 'bool', ContainsKey: 'bool', empty: 'bool',
}

const HEADERS: Record<'c' | 'cpp', Record<string, string>> = {
  c: {
    ...Object.fromEntries(['printf', 'scanf', 'puts', 'putchar', 'getchar', 'fgets'].map((name) => [name, 'stdio.h'])),
    ...Object.fromEntries(['strlen', 'strcmp', 'strcpy', 'strcat'].map((name) => [name, 'string.h'])),
    ...Object.fromEntries(['sqrt', 'pow', 'fabs', 'floor', 'ceil', 'round'].map((name) => [name, 'math.h'])),
    ...Object.fromEntries(['toupper', 'tolower', 'isdigit', 'isalpha', 'isupper', 'islower', 'isspace'].map((name) => [name, 'ctype.h'])),
    ...Object.fromEntries(['rand', 'srand', 'atoi', 'exit'].map((name) => [name, 'stdlib.h'])),
    time: 'time.h',
  },
  cpp: { cout: 'iostream', cin: 'iostream', cerr: 'iostream', endl: 'iostream', vector: 'vector', map: 'map', unordered_map: 'unordered_map', sort: 'algorithm', reverse: 'algorithm', setprecision: 'iomanip', setw: 'iomanip' },
}
const JAVA_TOOLS = ['Scanner', 'ArrayList', 'List', 'HashMap', 'Map', 'TreeMap', 'Random', 'Arrays', 'Collections', 'InputMismatchException']
const STD_NAMES = ['cout', 'cin', 'cerr', 'endl', 'string', 'vector', 'map', 'unordered_map', 'getline', 'to_string', 'stoi', 'stod', 'sort', 'reverse', 'fixed', 'setprecision', 'setw']

interface Box {
  type: TypeRef | null
  isConst: boolean
  isEmpty: boolean
}

class Names {
  readonly boxes = new Map<string, Box>()
  readonly parent: Names | null
  /** Where a function begins. The same name may be used again inside a new one. */
  readonly isFunction: boolean

  constructor(parent: Names | null, isFunction = false) {
    this.parent = parent
    this.isFunction = isFunction
  }

  find(name: string): Box | undefined {
    return this.boxes.get(name) ?? this.parent?.find(name)
  }

  all(): string[] {
    return [...this.boxes.keys(), ...(this.parent?.all() ?? [])]
  }
}

interface Kind {
  name: string
  fields: Map<string, TypeRef>
  methods: Map<string, FunctionDeclaration[]>
  constructors: FunctionDeclaration[]
}

interface Doing {
  node: FunctionDeclaration
  kind: Kind | null
}

type Trait = 'text' | 'whole' | 'decimal' | 'letter' | 'bool' | 'list' | null

class Checker {
  private source: string
  private dialect: Dialect
  private problems: Problem[]
  private builtIn: Set<string>
  private functions = new Map<string, FunctionDeclaration[]>()
  private kinds = new Map<string, Kind>()
  /** Names in lines that couldn't be read. They may well be real, so nothing is said about them. */
  private unsure = new Set<string>()
  private doing: Doing | null = null

  constructor(source: string, dialect: Dialect, problems: Problem[]) {
    this.source = source
    this.dialect = dialect
    this.problems = problems
    this.builtIn = builtInNames(dialect.id)
  }

  private get isPointy() {
    return this.dialect.id === 'c' || this.dialect.id === 'cpp'
  }

  private text(node: { start: number; end: number }) {
    return this.source.slice(node.start, node.end)
  }

  private report(at: { start: number; end: number; loc: { start: { line: number } } }, title: string, detail: string, options: { label?: string; edits?: Edit[]; severity?: Problem['severity']; unfinished?: boolean } = {}) {
    const { label, edits, severity = 'error', unfinished = false } = options
    this.problems.push({ from: at.start, to: Math.max(at.end, at.start + 1), line: at.loc.start.line, severity, title, detail, fix: label && edits ? { label, edits } : undefined, unfinished })
  }

  run(body: Statement[]) {
    const home = new Names(null)
    walk(body, (node) => {
      if (node.type === 'Broken') for (const [name] of this.text(node).matchAll(/[A-Za-z_]\w*/g)) this.unsure.add(name)
      if (node.type === 'FunctionDeclaration') this.functions.set(node.id.name, [...(this.functions.get(node.id.name) ?? []), node])
      if (node.type === 'ClassDeclaration') this.addKind(node)
    })
    // Methods belong to their class, not to everyone.
    for (const kind of this.kinds.values()) {
      for (const [name, found] of kind.methods) {
        const rest = this.functions.get(name)?.filter((node) => !found.includes(node)) ?? []
        if (rest.length) this.functions.set(name, rest)
        else this.functions.delete(name)
      }
    }
    if (this.wrapInMain(body)) return
    this.checkImports(body)
    this.checkStarts(body)
    this.statements(body, home)
  }

  private addKind(node: Statement & { type: 'ClassDeclaration' }) {
    const kind: Kind = { name: node.id.name, fields: new Map(), methods: new Map(), constructors: [] }
    for (const member of node.body.body) {
      if (member.type === 'FunctionDeclaration') {
        if (member.isConstructor) kind.constructors.push(member)
        else kind.methods.set(member.id.name, [...(kind.methods.get(member.id.name) ?? []), member])
      }
      if (member.type === 'VariableDeclaration') for (const { id, typeRef } of member.declarations) if (id.type === 'Identifier') kind.fields.set(id.name, typeRef!)
    }
    this.kinds.set(kind.name, kind)
  }

  // The parts every program needs

  private isLoose(node: { type: string }) {
    return !['FunctionDeclaration', 'ClassDeclaration', 'ImportDeclaration', 'EmptyStatement', 'VariableDeclaration', 'MethodDefinition', 'PropertyDefinition', 'Broken'].includes(node.type)
  }

  /** Lines on their own, with no main around them. Offers to add it. */
  private wrapInMain(body: Statement[]): boolean {
    const { id, name } = this.dialect
    if (id === 'csharp') return false
    const rest = body.filter((node) => node.type !== 'ImportDeclaration' && node.type !== 'EmptyStatement')
    const loose = rest.find((node) => this.isLoose(node))
    if (!loose || rest.some((node) => node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration')) return false
    const [start, end] = [rest[0]!.start, rest.at(-1)!.end]
    const depth = id === 'java' ? 2 : 1
    const [top, bottom] = id === 'java' ? ['public class Main {\n    public static void main(String[] args) {\n', '\n    }\n}'] : ['int main() {\n', '\n    return 0;\n}']
    const from = this.source.lastIndexOf('\n', start - 1) + 1
    const moved = this.source.slice(from, end).split('\n').map((line) => (line.trim() ? '    '.repeat(depth) + line : line)).join('\n')
    this.report(loose, `${name} needs these lines inside main`, `Every ${name} program starts from main. Lines that do something go between its { }.`, {
      label: 'Put them in main',
      edits: [{ from, to: end, insert: top + moved + bottom }],
    })
    return true
  }

  private checkStarts(body: Statement[]) {
    const say = (node: AnyNode) => this.report(node, 'This line needs to be inside a function', `In ${this.dialect.name}, lines that do something go between the { } of a function, like main.`)
    for (const node of body) {
      if (this.isLoose(node) && this.dialect.id !== 'csharp') say(node)
      if (node.type === 'ClassDeclaration') for (const member of node.body.body) if (this.isLoose(member)) say(member as AnyNode)
    }
  }

  private checkImports(body: Statement[]) {
    const { id } = this.dialect
    if (id === 'csharp') return
    const has = new Set(body.flatMap((node) => (node.type === 'ImportDeclaration' ? [node.source.value] : [])))
    const tokens = lex(this.source, this.dialect, [])
    const usesStd = [...has].some((name) => name === 'std')
    const mine = new Set([...this.functions.keys(), ...this.kinds.keys()])
    const told = new Set<string>()
    tokens.forEach((token, index) => {
      if (token.kind !== 'name' || mine.has(token.text)) return
      const before = tokens[index - 1]?.text
      const at = { start: token.from, end: token.to, loc: { start: { line: token.line } } }
      if (id === 'java') {
        const isImported = has.has(`java.util.${token.text}`) || has.has('java.util.*')
        const isWhole = body.some((node) => node.type === 'ClassDeclaration')
        if (!JAVA_TOOLS.includes(token.text) || isImported || before === '.' || told.has(token.text) || !isWhole) return
        told.add(token.text)
        this.report(at, `${token.text} needs to be brought in first`, `It comes with Java, but only programs that ask for it can use it.`, {
          label: `Import ${token.text}`,
          edits: [{ from: 0, to: 0, insert: `import java.util.${token.text};\n${has.size ? '' : '\n'}` }],
        })
        return
      }
      if (before === '.' || before === '->') return
      const header = own(HEADERS[id], token.text)
      if (header && !has.has(header) && !told.has(header)) {
        told.add(header)
        this.report(at, `${token.text} needs #include <${header}>`, `That line brings in the toolkit ${token.text} comes from. It goes at the very top.`, {
          label: 'Add it',
          edits: [{ from: 0, to: 0, insert: `#include <${header}>\n${has.size ? '' : '\n'}` }],
        })
      }
      if (id === 'cpp' && !usesStd && before !== '::' && STD_NAMES.includes(token.text) && !told.has('std')) {
        told.add('std')
        const last = body.filter((node) => node.type === 'ImportDeclaration').at(-1)
        const end = last ? last.end : 0
        this.report(at, `${token.text} needs std:: in front`, `Or add “using namespace std;” once, near the top, so short names work everywhere.`, {
          label: 'Add using namespace std;',
          edits: [{ from: end, to: end, insert: last ? '\nusing namespace std;' : 'using namespace std;\n\n' }],
        })
      }
    })
  }

  // Statements

  private statements(list: Statement[], names: Names) {
    for (const node of list) this.statement(node, names)
  }

  private inside(node: Statement | null | undefined, names: Names) {
    if (!node) return
    const inner = new Names(names)
    if (node.type === 'BlockStatement') this.statements(node.body, inner)
    else this.statement(node, inner)
  }

  private statement(node: Statement, names: Names) {
    switch (node.type) {
      case 'VariableDeclaration':
        this.declare(node, names)
        break
      case 'ExpressionStatement':
        this.expression(node.expression, names)
        this.checkUseless(node.expression, names)
        break
      case 'BlockStatement':
        this.inside(node, names)
        break
      case 'IfStatement':
        this.condition(node.test, names)
        this.inside(node.consequent, names)
        this.inside(node.alternate, names)
        break
      case 'WhileStatement':
        this.condition(node.test, names)
        this.inside(node.body, names)
        break
      case 'DoWhileStatement':
        this.inside(node.body, names)
        this.condition(node.test, names)
        break
      case 'ForStatement': {
        const inner = new Names(names)
        if (node.init?.type === 'VariableDeclaration') this.declare(node.init, inner)
        else if (node.init) this.expression(node.init, inner)
        if (node.test) this.condition(node.test, inner)
        this.inside(node.body, inner)
        if (node.update) this.expression(node.update, inner)
        this.checkPastTheEnd(node, inner)
        break
      }
      case 'ForOfStatement':
      case 'ForInStatement': {
        this.expression(node.right, names)
        const inner = new Names(names)
        const declarator = (node.left as VariableDeclaration).declarations[0]!
        this.checkTypeName(declarator.typeRef!, node.left.start)
        const isAuto = ['var', 'auto'].includes(declarator.typeRef!.name)
        inner.boxes.set((declarator.id as { name: string }).name, { type: isAuto ? this.itemType(this.typeOf(node.right, names)) : declarator.typeRef!, isConst: false, isEmpty: false })
        this.inside(node.body, inner)
        break
      }
      case 'SwitchStatement': {
        this.expression(node.discriminant, names)
        const inner = new Names(names)
        for (const part of node.cases) {
          if (part.test) this.expression(part.test, inner)
          this.statements(part.consequent, inner)
        }
        break
      }
      case 'ReturnStatement':
        if (node.argument) this.expression(node.argument, names)
        this.checkReturn(node, names)
        break
      case 'ThrowStatement':
        if (node.argument) this.expression(node.argument, names)
        break
      case 'TryStatement': {
        this.inside(node.block, names)
        if (node.handler) {
          const inner = new Names(names)
          if (node.handler.param?.type === 'Identifier') inner.boxes.set(node.handler.param.name, { type: node.handler.param.typeRef ?? null, isConst: false, isEmpty: false })
          this.inside(node.handler.body, inner)
        }
        this.inside(node.finalizer, names)
        break
      }
      case 'FunctionDeclaration':
        this.functionBody(node, names, null)
        break
      case 'ClassDeclaration': {
        const kind = this.kinds.get(node.id.name)!
        const inner = new Names(names)
        for (const [name, kindOfField] of kind.fields) inner.boxes.set(name, { type: kindOfField, isConst: false, isEmpty: false })
        for (const member of node.body.body) {
          if (member.type === 'FunctionDeclaration') this.functionBody(member, inner, kind)
          else if (member.type === 'VariableDeclaration') {
            for (const declarator of member.declarations) if (declarator.init) this.fits(declarator.typeRef!, declarator.init, names, member)
          } else this.statement(member as Statement, new Names(inner))
        }
        break
      }
      case 'Broken':
        this.inside({ ...node, type: 'BlockStatement' }, names)
        break
      default:
    }
  }

  private functionBody(node: FunctionDeclaration, names: Names, kind: Kind | null) {
    if (node.body.start < 0) return
    const inner = new Names(names, true)
    for (const param of node.params) {
      if (param.type !== 'Identifier') continue
      this.checkTypeName(param.typeRef!, node.id.end)
      inner.boxes.set(param.name, { type: param.typeRef!, isConst: false, isEmpty: false })
    }
    if (node.returns) this.checkTypeName(node.returns, node.start)
    const outer = this.doing
    this.doing = { node, kind }
    this.statements(node.body.body, inner)
    this.doing = outer

    const promises = node.returns && node.returns.name !== 'void'
    if (promises && !['main', 'Main'].includes(node.id.name) && !node.body.body.some((statement) => alwaysLeaves(statement))) {
      const hasReturn = this.text(node.body).includes('return')
      this.report(node.id, hasReturn ? `${node.id.name} doesn’t always hand something back` : `${node.id.name} never hands anything back`, `It promises ${this.article(node.returns!)}, so every way through it needs to end with a return line. If it only does something, change ${typeText(node.returns!)} to void.`, {
        severity: this.isPointy ? 'warning' : 'error',
        unfinished: true,
      })
    }
  }

  private article(of: TypeRef) {
    const name = typeText(of)
    return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`
  }

  private checkReturn(node: Statement & { type: 'ReturnStatement' | 'ThrowStatement' }, names: Names) {
    const made = this.doing?.node
    if (!made || !made.returns || !node.argument) return
    if (made.returns.name === 'void' && !made.returns.pointer) {
      const given = this.typeOf(node.argument, names)
      const at = this.source.indexOf('void', made.start)
      this.report(node, `${made.id.name} says it hands back nothing`, `void means nothing comes back, but this line hands back ${this.text(node.argument)}.`, given && at >= 0 && at < made.id.start ? { label: `Change void to ${typeText(given)}`, edits: [{ from: at, to: at + 4, insert: typeText(given) }] } : {})
      return
    }
    this.fits(made.returns, node.argument, names, null)
  }

  private declare(node: VariableDeclaration, names: Names) {
    this.checkTypeName(node.declarations[0]!.typeRef!, node.start, node)
    for (const declarator of node.declarations) {
      const { id, init, typeRef, sizes } = declarator
      if (id.type !== 'Identifier') continue
      sizes?.forEach((size) => size && this.expression(size, names))
      if (init) this.expression(init, names)
      this.checkAgain(node, id.name, names)
      const isAuto = ['var', 'auto', 'let'].includes(typeRef!.name)
      const own = isAuto ? (init ? this.typeOf(init, names) : null) : typeRef!
      if (init && !isAuto) this.fits(typeRef!, init, names, node)
      const isSimple = !this.isPointy || (!this.kinds.has(typeRef!.name) && !typeRef!.dims && (this.dialect.id === 'c' || NUMBERS.includes(typeRef!.name) || typeRef!.name === 'bool'))
      names.boxes.set(id.name, { type: own, isConst: !!node.isConst && !typeRef!.pointer, isEmpty: !init && isSimple && !!this.doing })
    }
  }

  private checkAgain(node: VariableDeclaration, name: string, names: Names) {
    let scope: Names | null = names
    while (scope) {
      if (scope.boxes.has(name)) {
        const id = node.declarations[0]!.id
        const isOne = node.declarations.length === 1 && node.declarations[0]!.init
        this.report(id, `There’s already a box called ${name}`, 'Say the type only once, when the box is made. After that, just use its name.', isOne ? { label: `Remove ${this.source.slice(node.start, id.start).trim()}`, edits: [{ from: node.start, to: id.start, insert: '' }] } : {})
        return
      }
      // C and C++ let an inner block reuse a name.
      if (scope.isFunction || this.isPointy) return
      scope = scope.parent
    }
  }

  /** Types that belong to another language, or aren't spelled quite right. */
  private checkTypeName(of: TypeRef, start: number, declared?: VariableDeclaration) {
    const { id, name: language } = this.dialect
    const { name } = of
    const at = this.source.indexOf(name, start)
    if (at < 0) return
    const spot = { start: at, end: at + name.length, loc: { start: { line: this.source.slice(0, at).split('\n').length } } }
    const change = (to: string) => ({ label: `Change to ${to}`, edits: [{ from: at, to: at + name.length, insert: to }] })
    const isKnown =
      this.dialect.types.has(name) || name === this.dialect.textType || this.kinds.has(name) || this.unsure.has(name) || isTroubleName(name) ||
      (id === 'java' && (name in WRAPPERS || JAVA_TOOLS.includes(name) || ['Object', 'LinkedList', 'LinkedHashMap'].includes(name))) ||
      (id === 'csharp' && ['List', 'Dictionary', 'Random', 'Exception', 'IList', 'KeyValuePair', 'String'].includes(name)) || (id === 'c' && name === 'FILE')
    if (isKnown) {
      of.args.forEach((arg) => this.checkTypeName(arg, at))
      if (id === 'java') for (const arg of of.args) if (this.dialect.types.has(arg.name) && !arg.dims) this.needsWrapper(arg.name, at)
      return
    }
    if (name === 'let' && declared?.declarations[0]?.init) {
      const found = this.typeOf(declared.declarations[0].init, new Names(null))
      this.report(spot, `${language} needs to know what goes in the box`, '“let” is JavaScript. Here, say the type: int for whole numbers, double for decimals, and so on.', found ? change(typeText(found)) : {})
      return
    }
    const swaps: Record<Dialect['id'], Record<string, string>> = {
      java: { string: 'String', bool: 'boolean', str: 'String' },
      csharp: { boolean: 'bool', Integer: 'int', str: 'string', Double: 'double' },
      cpp: { String: 'string', boolean: 'bool', str: 'string' },
      c: { boolean: 'bool' },
    }
    const swap = own(swaps[id], name)
    if (swap) return this.report(spot, `${language} spells this ${swap}`, 'Capital letters and exact spelling matter here.', change(swap))
    if (id === 'c' && /^string$/i.test(name)) {
      const box = declared?.declarations[0]
      const edits = box?.id.type === 'Identifier' && box.init ? [{ from: at, to: box.id.end, insert: `char ${box.id.name}[]` }] : undefined
      return this.report(spot, 'C has no string type', 'Text is kept as a row of letters, like char name[] = "Ana";', edits ? { label: 'Change to char [ ]', edits } : {})
    }
    const close = nearest(name, [...this.dialect.types, ...(this.dialect.textType ? [this.dialect.textType] : []), ...this.kinds.keys(), ...(id === 'java' ? JAVA_TOOLS : []), ...(id === 'csharp' ? ['List', 'Dictionary', 'Random'] : [])])
    if (close) return this.report(spot, `Did you mean ${close}?`, `Nothing is called ${name}, but ${close} is very close.`, change(close))
    this.notSupported(spot, name)
  }

  private needsWrapper(name: string, start: number) {
    const wrapper = Object.entries(WRAPPERS).find(([, plain]) => plain === name)?.[0]
    const at = start + (new RegExp(`[<,]\\s*${name}\\b`).exec(this.source.slice(start))?.index ?? -1)
    if (!wrapper || at < start) return
    const from = this.source.indexOf(name, at)
    this.report({ start: from, end: from + name.length, loc: { start: { line: this.source.slice(0, from).split('\n').length } } }, `Use ${wrapper} between < and >`, `Java’s lists can’t hold a plain ${name}. ${wrapper} is the same thing in a form they can.`, {
      label: `Change to ${wrapper}`,
      edits: [{ from, to: from + name.length, insert: wrapper }],
    })
  }

  private notSupported(at: { start: number; end: number; loc: { start: { line: number } } }, what: string) {
    this.report(at, `PrograCode doesn’t know ${what} yet`, `Check the spelling. It may be correct ${this.dialect.name}, but only the beginner parts of ${this.dialect.name} work here.`)
  }

  private condition(node: Expression, names: Names) {
    this.expression(node, names)
    if (this.isPointy || node.type === 'AssignmentExpression') return
    const trait = this.traitOf(this.typeOf(node, names))
    if (trait && trait !== 'bool') this.report(node, 'This has to be true or false', `${this.dialect.name} won’t guess what ${this.text(node)} means here. Compare it with something, like ${trait === 'text' ? '.equals( )' : '!= 0'}.`)
  }

  private checkUseless(node: Expression, names: Names) {
    if (node.type === 'BinaryExpression' && node.operator === '==' && node.left.type === 'Identifier' && names.find(node.left.name)) {
      const at = this.source.indexOf('==', node.left.end)
      this.report(node, 'This compares, but doesn’t store anything', 'Two == ask a question. One = puts a value in the box.', { label: 'Change to =', edits: [{ from: at, to: at + 2, insert: '=' }] })
    }
  }

  /** `i <= nums.length` goes one step too far. */
  private checkPastTheEnd(node: Statement & { type: 'ForStatement' }, names: Names) {
    const { test } = node
    if (test?.type !== 'BinaryExpression' || test.operator !== '<=' || test.left.type !== 'Identifier') return
    const size = /^(\w+)(\.length(\(\))?|\.size\(\)|\.Length|\.Count)$/.exec(this.text(test.right))
    if (!size || !names.find(size[1]!)) return
    const counter = test.left.name
    let isUsed = false
    walk(node.body, (inner) => {
      if (inner.type === 'MemberExpression' && inner.computed && this.text(inner.object) === size[1] && this.text(inner.property) === counter) isUsed = true
      if (inner.type === 'CallExpression' && new RegExp(`^${size[1]}\\.(get|charAt|at)\\(${counter}\\)$`).test(this.text(inner))) isUsed = true
    })
    if (!isUsed) return
    const at = this.source.indexOf('<=', test.left.end)
    this.report(test, 'This loop goes one step too far', `Counting starts at 0, so the last position is the length minus 1.`, { label: 'Change to <', edits: [{ from: at, to: at + 2, insert: '<' }], severity: 'warning' })
  }

  // Expressions

  private expression(node: Expression, names: Names) {
    switch (node.type) {
      case 'Identifier':
        this.name(node, names)
        break
      case 'BinaryExpression':
      case 'LogicalExpression':
        if (node.operator === '>>' && this.rootIs(node, 'cin')) {
          this.expression(node.left, names)
          this.fill(node.right, names)
          return
        }
        this.expression(node.left, names)
        this.expression(node.right, names)
        this.checkCompare(node, names)
        this.checkJoin(node, names)
        break
      case 'AssignmentExpression':
        this.assignment(node, names)
        break
      case 'UpdateExpression':
        this.expression(node.argument, names)
        this.checkConst(node.argument, names)
        break
      case 'UnaryExpression':
        if (node.operator === '&') this.fill(node.argument, names)
        else this.expression(node.argument, names)
        break
      case 'ConditionalExpression':
        this.condition(node.test, names)
        this.expression(node.consequent, names)
        this.expression(node.alternate, names)
        break
      case 'CallExpression':
        this.call(node, names)
        break
      case 'NewExpression': {
        node.sizes?.forEach((size) => this.expression(size, names))
        const kind = this.kinds.get(node.typeRef?.name ?? '')
        node.arguments.forEach((arg) => this.expression(arg, names))
        if (kind) this.checkGiven(kind.name, kind.constructors.length ? kind.constructors : null, node.arguments, node, names)
        else if (node.typeRef && this.source.startsWith('new', node.start)) this.checkTypeName({ ...node.typeRef, args: [] }, node.start + 3)
        if (node.items?.type === 'ArrayExpression') {
          for (const item of node.items.elements) {
            if (item?.type === 'AssignmentExpression') this.expression(item.right, names)
            else if (item) this.expression(item, names)
          }
        }
        break
      }
      case 'ArrayExpression':
        for (const item of node.elements) if (item) this.expression(item, names)
        break
      case 'MemberExpression':
        this.member(node, names, false)
        break
      case 'CastExpression':
        this.expression(node.expression, names)
        if (NUMBERS.includes(node.typeRef.name) && !node.typeRef.pointer && this.traitOf(this.typeOf(node.expression, names)) === 'text') this.textToNumber(node.expression, node.typeRef, node)
        break
      case 'TemplateLiteral':
        node.expressions.forEach((part) => this.expression(part, names))
        break
      case 'SizeofExpression':
        if (node.argument) this.expression(node.argument, names)
        break
      default:
    }
  }

  private rootIs(node: Expression, name: string): boolean {
    let current = node
    while (current.type === 'BinaryExpression') current = current.left
    return current.type === 'Identifier' && current.name === name
  }

  /** A box something is about to be put in, so it doesn't matter that it's empty. */
  private fill(node: Expression, names: Names) {
    if (node.type !== 'Identifier') return this.expression(node, names)
    const box = names.find(node.name)
    if (box) box.isEmpty = false
    else this.name(node, names)
  }

  private name(node: Expression & { type: 'Identifier' }, names: Names) {
    const { name } = node
    const box = names.find(name)
    if (box) {
      if (!box.isEmpty) return
      box.isEmpty = false
      const why = this.isPointy ? `${this.dialect.name} would use whatever was left in memory.` : `${this.dialect.name} won’t run until it has one.`
      this.report(node, `${name} has no value yet`, `Put something in it before this line. ${why}`, { severity: this.isPointy ? 'warning' : 'error' })
      return
    }
    if (this.functions.has(name) || this.kinds.has(name) || this.builtIn.has(name) || this.unsure.has(name) || this.dialect.types.has(name) || name === this.dialect.textType) return
    if (this.doing?.kind?.methods.has(name)) return
    this.unknownName(node, names)
  }

  private unknownName(node: Expression & { type: 'Identifier' }, names: Names) {
    const { name } = node
    const { name: language, id } = this.dialect
    const change = (to: string) => ({ label: `Change to ${to}`, edits: [{ from: node.start, to: node.end, insert: to }] })
    const wrong: Record<string, string> = { True: 'true', False: 'false', TRUE: 'true', FALSE: 'false', None: this.isPointy ? 'NULL' : 'null', nil: 'null', undefined: 'null', Null: 'null' }
    if (own(wrong, name)) return this.report(node, `${language} spells this ${wrong[name]}`, 'Capital letters and exact spelling matter here.', change(wrong[name]!))
    if (id === 'c' && name === 'null') return this.report(node, 'C spells this NULL', 'Capital letters matter in C.', change('NULL'))
    const made = [...names.all(), ...this.functions.keys(), ...this.kinds.keys(), ...(this.doing?.kind?.methods.keys() ?? [])]
    const close = nearest(name, made) ?? nearest(name, [...this.builtIn])
    if (close) return this.report(node, `Did you mean ${close}?`, `Nothing is called ${name}, but ${close} is very close.`, change(close))
    if (/^[A-Z]/.test(name) && !this.isPointy) return this.notSupported(node, name)
    this.report(node, `${language} doesn’t know ${name}`, `Make it on a line above this one, check the spelling, or put quotes around it if it’s text.`, { unfinished: true })
  }

  private assignment(node: Expression & { type: 'AssignmentExpression' }, names: Names) {
    this.expression(node.right, names)
    const { left, operator } = node
    if (left.type === 'Identifier' && operator === '=') {
      const box = names.find(left.name)
      if (!box && !this.unsure.has(left.name) && !this.functions.has(left.name)) {
        const close = nearest(left.name, names.all())
        const found = this.typeOf(node.right, names)
        if (close) this.unknownName(left, names)
        else {
          const isInside = this.source.slice(this.source.lastIndexOf('\n', left.start - 1) + 1, left.start).trim() === ''
          this.report(left, `There’s no box called ${left.name} yet`, `The first time, say what kind of value it holds, like ${found ? typeText(found) : 'int'} ${left.name} = …`, found && isInside ? { label: `Add ${typeText(found)}`, edits: [{ from: left.start, to: left.start, insert: `${typeText(found)} ` }] } : {})
          names.boxes.set(left.name, { type: found, isConst: false, isEmpty: false })
        }
        return
      }
      if (box) box.isEmpty = false
    } else this.expression(left, names)
    this.checkConst(left, names)
    const box = left.type === 'Identifier' ? names.find(left.name) : null
    if (operator === '=' && box?.type?.dims && this.dialect.id === 'c' && box.type.name === 'char') {
      this.report(node, 'Text can’t be put in with = here', 'After char name[ ] is made, new text has to be copied in, letter by letter. strcpy does that.', { label: 'Use strcpy', edits: [{ from: node.start, to: node.end, insert: `strcpy(${this.text(left)}, ${this.text(node.right)})` }] })
      return
    }
    const target = this.typeOf(left, names)
    if (operator === '=' && target) this.fits(target, node.right, names, null)
  }

  private checkConst(node: Expression, names: Names) {
    if (node.type !== 'Identifier' || !names.find(node.name)?.isConst) return
    const word = this.dialect.id === 'java' ? 'final' : 'const'
    this.report(node, `${node.name} can’t be changed`, `It was made with ${word}, which means it always keeps its first value. Take ${word} away if it needs to change.`)
  }

  private checkCompare(node: Expression & { type: 'BinaryExpression' | 'LogicalExpression' }, names: Names) {
    if (node.operator !== '==' && node.operator !== '!=') return
    const [left, right] = [this.typeOf(node.left, names), this.typeOf(node.right, names)]
    if (this.traitOf(left) !== 'text' || this.traitOf(right) !== 'text') return
    const [a, b] = [this.text(node.left), this.text(node.right)]
    const not = node.operator === '!='
    if (this.dialect.id === 'java') {
      this.report(node, `Java’s ${node.operator} doesn’t compare what text says`, 'It asks whether both are the very same piece of text in memory, which is often false even when they match. .equals( ) compares the letters.', {
        severity: 'warning',
        label: 'Use .equals( )',
        edits: [{ from: node.start, to: node.end, insert: `${not ? '!' : ''}${a}.equals(${b})` }],
      })
    }
    if (this.dialect.id === 'c') {
      this.report(node, `C’s ${node.operator} doesn’t compare what text says`, 'It asks whether both are at the same place in memory. strcmp compares the letters, and gives 0 when they match.', {
        severity: 'warning',
        label: 'Use strcmp',
        edits: [{ from: node.start, to: node.end, insert: `strcmp(${a}, ${b}) ${node.operator} 0` }],
      })
    }
  }

  /** `"Total: " + 5` works in Java and C#, but not in C or C++. */
  private checkJoin(node: Expression & { type: 'BinaryExpression' | 'LogicalExpression' }, names: Names) {
    if (node.operator !== '+' || !this.isPointy) return
    const [left, right] = [this.traitOf(this.typeOf(node.left, names)), this.traitOf(this.typeOf(node.right, names))]
    if (left !== 'text' && right !== 'text') return
    if (this.dialect.id === 'c') {
      if (left === 'text' && right === 'text') this.report(node, 'C can’t join text with +', 'Show the pieces one after the other with printf, or join them with strcat.')
      return
    }
    const isLiteral = (part: Expression) => part.type === 'Literal' && part.kind === 'string'
    if (isLiteral(node.left) && isLiteral(node.right)) {
      this.report(node, 'Two pieces of quoted text can’t be joined with +', 'Leave out the +. C++ joins them on its own when they’re next to each other.', { label: 'Remove +', edits: [{ from: node.left.end, to: node.right.start, insert: ' ' }] })
      return
    }
    const other = left === 'text' ? node.right : node.left
    const trait = left === 'text' ? right : left
    if (trait !== 'whole' && trait !== 'decimal') return
    this.report(node, 'Text and a number can’t be joined with +', 'Turn the number into text first with to_string( ), or show them one after the other with <<.', {
      label: 'Use to_string( )',
      edits: [{ from: other.start, to: other.start, insert: 'to_string(' }, { from: other.end, to: other.end, insert: ')' }],
    })
  }

  // Calls and dots

  private call(node: CallExpression, names: Names) {
    const { callee } = node
    const args = node.arguments
    if (callee.type === 'MemberExpression') this.member(callee, names, true, args)
    else if (callee.type === 'Identifier') {
      const { name } = callee
      const own = this.doing?.kind?.methods.get(name) ?? this.functions.get(name)
      if (own) {
        args.forEach((arg) => this.expression(arg, names))
        this.checkGiven(name, own, args, node, names)
        this.checkOrder(name, own, node)
        return
      }
      if (this.kinds.has(name)) {
        args.forEach((arg) => this.expression(arg, names))
        if (this.dialect.id !== 'cpp') {
          this.report(node, `Making a ${name} needs the word new`, `new ${name}( ) makes a fresh one.`, { label: 'Add new', edits: [{ from: node.start, to: node.start, insert: 'new ' }] })
        } else this.checkGiven(name, this.kinds.get(name)!.constructors, args, node, names)
        return
      }
      if (this.otherWaysToShow(node, name, names)) return
      this.name(callee, names)
      if (name === 'scanf') return this.checkScanf(node, names)
      if (name === 'getline' && args[1]) return this.fill(args[1], names)
      if (name === 'fgets' && args[0]) return
      if (name === 'printf') this.checkPrintf(node, names)
    } else this.expression(callee, names)
    args.forEach((arg) => this.expression(arg, names))
  }

  /** print, input and len from other languages. */
  private otherWaysToShow(node: CallExpression, name: string, names: Names): boolean {
    if (names.find(name) || this.builtIn.has(name)) return false
    const { id, name: language } = this.dialect
    const [first] = node.arguments
    if (['print', 'println', 'Print', 'cout', 'echo', 'printf', 'WriteLine', 'Write', 'puts'].includes(name)) {
      node.arguments.forEach((arg) => this.expression(arg, names))
      const inside = this.source.slice(node.callee.end, node.end)
      const isText = first?.type === 'Literal' && first.kind === 'string'
      const written = { java: `System.out.println${inside}`, csharp: `Console.WriteLine${inside}`, cpp: `cout << ${first ? node.arguments.map((arg) => this.text(arg)).join(' << ') : ''}${first ? ' << ' : ''}endl`, c: isText && node.arguments.length === 1 ? `printf${inside}` : null }[id]
      const short = { java: 'System.out.println', csharp: 'Console.WriteLine', cpp: 'cout', c: 'printf' }[id]
      this.report(node.callee, `${language} shows things with ${short}`, `${name} on its own isn’t a command in ${language}.`, written ? { label: `Use ${short}`, edits: [{ from: node.start, to: node.end, insert: written }] } : {})
      return true
    }
    if (name === 'input') {
      const how = { java: 'a Scanner, like scanner.nextLine()', csharp: 'Console.ReadLine()', cpp: 'cin >> name', c: 'scanf' }[id]
      this.report(node.callee, `${language} reads answers with ${how.split(',')[0]}`, `input( ) is Python. Here, use ${how}.`)
      return true
    }
    if (name === 'len' && first) {
      const trait = this.traitOf(this.typeOf(first, names))
      const after = { java: trait === 'list' ? '.length' : '.length()', csharp: '.Length', cpp: '.size()', c: null }[id]
      this.report(node.callee, `${language} asks for the length another way`, 'len( ) is Python.', after ? { label: `Use ${after}`, edits: [{ from: node.start, to: node.end, insert: `${this.text(first)}${after}` }] } : {})
      return true
    }
    return false
  }

  private checkGiven(name: string, found: FunctionDeclaration[] | null, args: Expression[], node: AnyNode, names: Names) {
    if (!found || !found.length) return
    const match = found.find((made) => made.params.length === args.length)
    if (!match) {
      if (found.length > 1) return
      const needs = found[0]!.params
      const list = needs.map((param) => (param as { name: string }).name).join(', ')
      this.report(node, `${name} needs ${needs.length === 0 ? 'nothing between its ( )' : `${needs.length} ${needs.length === 1 ? 'value' : 'values'}`}`, `${needs.length ? `It’s waiting for ${list}. ` : ''}This line gives it ${args.length || 'none'}.`, { unfinished: args.length < needs.length })
      return
    }
    if (found.length === 1) args.forEach((arg, index) => this.fits((match.params[index] as { typeRef: TypeRef }).typeRef, arg, names, null))
  }

  /** C and C++ read from top to bottom. */
  private checkOrder(name: string, found: FunctionDeclaration[], node: AnyNode) {
    if (!this.isPointy || !this.doing || this.doing.kind) return
    if (found.some((made) => made.start < node.start)) return
    const made = found[0]!
    const promise = `${this.source.slice(made.start, made.body.start).trim()};\n\n`
    const at = this.doing.node.start
    this.report(node, `${this.dialect.name} hasn’t met ${name} yet`, `It reads from top to bottom, and ${name} is further down. Promise it first with a line above, or move it up.`, { label: 'Promise it first', edits: [{ from: at, to: at, insert: promise }] })
  }

  private checkScanf(node: CallExpression, names: Names) {
    const [format, ...targets] = node.arguments
    if (format) this.expression(format, names)
    const letters = format?.type === 'Literal' ? [...this.text(format).matchAll(/%\d*(l?)([a-z])/g)] : []
    targets.forEach((target, index) => {
      const box = target.type === 'Identifier' ? names.find(target.name) : null
      const letter = letters[index]
      if (box?.type && !box.type.dims && !box.type.pointer && letter?.[2] !== 's') {
        box.isEmpty = false
        this.report(target, `scanf needs to know where ${this.text(target)} is`, 'Put & in front, so it can fill the box.', { label: 'Add &', edits: [{ from: target.start, to: target.start, insert: '&' }] })
        return
      }
      const inner = target.type === 'UnaryExpression' && target.operator === '&' ? this.typeOf(target.argument, names) : null
      this.expression(target, names)
      if (!inner || !letter || !format) return
      const wants = { int: '%d', float: '%f', double: '%lf', char: '%c', long: '%ld' }[inner.name]
      const at = format.start + letter.index
      if (wants && inner.dims === 0 && letter[0].replace(/\d/g, '') !== wants && !(wants === '%d' && letter[0] === '%i')) {
        this.report(target, `Use ${wants} for ${this.article(inner)}`, `${letter[0]} reads something else, so ${this.text(target)} would end up wrong.`, { label: `Change to ${wants}`, edits: [{ from: at, to: at + letter[0].length, insert: wants }] })
      }
    })
  }

  private checkPrintf(node: CallExpression, names: Names) {
    const [format, ...args] = node.arguments
    if (format?.type !== 'Literal' || this.dialect.id === 'java' || this.dialect.id === 'csharp') {
      if (format && this.dialect.id === 'c' && this.traitOf(this.typeOf(format, names)) !== 'text' && this.typeOf(format, names)) {
        const wants = { whole: '%d', decimal: '%f', letter: '%c' }[this.traitOf(this.typeOf(format, names)) as string]
        this.report(format, 'printf starts with text', 'Put the value after a piece of text that says how to show it.', wants ? { label: `Add "${wants}"`, edits: [{ from: format.start, to: format.start, insert: `"${wants}\\n", ` }] } : {})
      }
      return
    }
    const specs = [...this.text(format).matchAll(/%[-+ 0#]*\d*(\.\d+)?(?:hh|h|ll|l|z)?([a-zA-Z%])/g)].filter((spec) => spec[2] !== '%')
    if (specs.length > args.length) {
      this.report(format, `Nothing was given for ${specs[args.length]![0]}`, 'Each % in the text needs its own value after a comma, in the same order.', { unfinished: true })
      return
    }
    specs.forEach((spec, index) => {
      const trait = this.traitOf(this.typeOf(args[index]!, names))
      const letter = spec[2]!
      const suits = { d: ['whole', 'letter', 'bool'], i: ['whole', 'letter', 'bool'], u: ['whole', 'letter'], f: ['decimal'], g: ['decimal'], e: ['decimal'], s: ['text'], c: ['letter', 'whole'], x: ['whole', 'letter'] }[letter]
      if (!trait || !suits || suits.includes(trait)) return
      const wants = { whole: 'd', decimal: spec[1] ? 'f' : '.2f', text: 's', letter: 'c', bool: 'd', list: null }[trait]
      const at = format.start + spec.index
      this.report(args[index]!, `${spec[0]} doesn’t match this value`, `${this.text(args[index]!)} is ${{ whole: 'a whole number', decimal: 'a number with decimals', text: 'text', letter: 'one letter', bool: 'true or false', list: 'a list' }[trait]}.`, wants ? { label: `Change to %${wants}`, edits: [{ from: at, to: at + spec[0].length, insert: `%${wants}` }] } : {})
    })
  }

  private member(node: MemberExpression, names: Names, isCall: boolean, args: Expression[] = []) {
    const { id, name: language } = this.dialect
    if (node.computed) {
      this.expression(node.object, names)
      this.expression(node.property, names)
      return
    }
    const property = node.property as { name: string } & AnyNode
    const { name } = property
    const dotted = this.text(node.object).replace(/\s|std::/g, '')
    const root = /^[A-Za-z_]\w*/.exec(dotted)?.[0]
    const change = (to: string) => ({ label: `Change to ${to}`, edits: [{ from: property.start, to: property.end, insert: to }] })

    if (root && !names.find(root) && !this.kinds.has(root) && !this.functions.has(root) && !this.doing?.kind?.methods.has(root)) {
      const members = builtInMembers(id, dotted)
      if (members.length) {
        if (members.includes(name) || members.some((member) => member.startsWith(`${name}.`))) return
        const close = nearest(name, members.filter((member) => !member.includes('.')))
        if (close) this.report(property, `Did you mean ${close}?`, `${dotted} has no ${name}, but it does have ${close}.`, change(close))
        else this.notSupported(property, `${dotted}.${name}`)
        return
      }
    }
    this.expression(node.object, names)
    const owner = this.typeOf(node.object, names)
    if (!owner) return

    const kind = this.kinds.get(owner.name)
    if (kind && !owner.dims) {
      if (kind.methods.has(name)) {
        if (isCall) this.checkGiven(name, kind.methods.get(name)!, args, node, names)
        return
      }
      if (kind.fields.has(name) || ['equals', 'toString', 'Equals', 'ToString', 'getClass'].includes(name)) return
      const all = [...kind.fields.keys(), ...kind.methods.keys()]
      const close = nearest(name, all)
      this.report(property, close ? `Did you mean ${close}?` : `${kind.name} has no ${name}`, close ? `${kind.name} has no ${name}, but it does have ${close}.` : `It has: ${all.join(', ') || 'nothing yet'}.`, close ? change(close) : {})
      return
    }
    const group = this.groupOf(owner)
    if (!group) return
    const [actions, facts] = [methods[id][group] ?? {}, properties[id][group] ?? {}]
    const [hasAction, hasFact] = [Object.hasOwn(actions, name), Object.hasOwn(facts, name)]
    if (isCall ? hasAction : hasFact) return
    if (!isCall && hasAction) return this.report(property, `${name} needs ( ) after it`, 'It’s something to do, not a value that’s kept.', { label: 'Add ( )', edits: [{ from: property.end, to: property.end, insert: '()' }] })
    if (isCall && hasFact && !args.length) return this.report(property, `${name} doesn’t take ( ) here`, 'It’s a value that’s kept, not something to do.', { label: 'Remove ( )', edits: [{ from: property.end, to: this.source.indexOf(')', property.end) + 1, insert: '' }] })

    // The length goes by a different name on every kind of thing.
    if (/^(length|size|count|len)$/i.test(name) && !args.length) {
      const right = Object.keys(facts).find((fact) => /^(length|count)$/i.test(fact)) ?? Object.keys(actions).find((action) => /^(length|size)$/i.test(action))
      if (right) {
        const written = Object.hasOwn(facts, right) ? right : `${right}()`
        const end = isCall ? this.source.indexOf(')', property.end) + 1 : property.end
        return this.report(property, `Here the length is .${written}`, `${language} uses a different word for each kind of thing.`, { label: `Change to ${written}`, edits: [{ from: property.start, to: end, insert: written }] })
      }
    }
    const close = nearest(name, [...Object.keys(actions), ...Object.keys(facts)])
    if (close) this.report(property, `Did you mean ${close}?`, `There’s no ${name} here, but there is ${close}.`, change(close))
    else this.notSupported(property, `.${name}`)
  }

  // Types

  /** Which part of the library belongs to a type. */
  private groupOf(of: TypeRef): string | null {
    if (of.pointer) return null
    if (of.dims) return 'array'
    if (LISTS.includes(of.name)) return 'list'
    if (TABLES.includes(of.name)) return 'table'
    if (of.name === this.dialect.textType) return 'text'
    if (of.name === 'Scanner') return 'scanner'
    return of.name === 'Random' ? 'random' : null
  }

  private traitOf(of: TypeRef | null): Trait {
    if (!of || of.args.length) return null
    if (of.name === 'char' && (of.pointer === 1 || of.dims === 1) && this.isPointy) return 'text'
    if (of.pointer) return null
    if (of.dims) return 'list'
    const name = own(WRAPPERS, of.name) ?? of.name
    if (name === this.dialect.textType) return 'text'
    if (name === this.dialect.boolType) return 'bool'
    if (name === 'char') return 'letter'
    if (['float', 'double', 'decimal'].includes(name)) return 'decimal'
    return NUMBERS.includes(name) ? 'whole' : null
  }

  private itemType(of: TypeRef | null): TypeRef | null {
    if (!of) return null
    if (of.dims) return { ...of, dims: of.dims - 1 }
    return LISTS.includes(of.name) ? (of.args[0] ?? null) : null
  }

  private textType() {
    return this.dialect.textType ? type(this.dialect.textType) : type('char', { pointer: 1 })
  }

  private named(name: string | undefined): TypeRef | null {
    if (!name) return null
    return name === 'text' ? this.textType() : type(name === 'bool' ? this.dialect.boolType : name)
  }

  private typeOf(node: Expression, names: Names): TypeRef | null {
    switch (node.type) {
      case 'Literal':
        if (node.kind === 'null') return null
        if (node.kind === 'double' && /m$/i.test(node.raw) && this.dialect.id === 'csharp') return type('decimal')
        return node.kind === 'string' ? this.textType() : this.named(node.kind)
      case 'TemplateLiteral':
        return this.textType()
      case 'Identifier':
        return names.find(node.name)?.type ?? null
      case 'ThisExpression':
        return this.doing?.kind ? type(this.doing.kind.name) : null
      case 'CastExpression':
        return node.typeRef
      case 'NewExpression':
        return node.typeRef && !['var', 'auto'].includes(node.typeRef.name) ? node.typeRef : null
      case 'AssignmentExpression':
        return this.typeOf(node.left, names)
      case 'UpdateExpression':
        return this.typeOf(node.argument, names)
      case 'LogicalExpression':
        return node.operator === '??' ? this.typeOf(node.left, names) : type(this.dialect.boolType)
      case 'UnaryExpression': {
        if (node.operator === '!') return type(this.dialect.boolType)
        const inner = this.typeOf(node.argument, names)
        if (node.operator === '*') return inner?.pointer ? { ...inner, pointer: inner.pointer - 1 } : null
        if (node.operator === '&') return inner && !inner.dims ? { ...inner, pointer: inner.pointer + 1 } : null
        return inner
      }
      case 'ConditionalExpression': {
        const [yes, no] = [this.typeOf(node.consequent, names), this.typeOf(node.alternate, names)]
        return yes && no && this.traitOf(yes) === this.traitOf(no) ? yes : null
      }
      case 'BinaryExpression': {
        if (['==', '!=', '<', '>', '<=', '>='].includes(node.operator)) return type(this.dialect.boolType)
        const [left, right] = [this.typeOf(node.left, names), this.typeOf(node.right, names)]
        const [a, b] = [this.traitOf(left), this.traitOf(right)]
        if (node.operator === '+' && (a === 'text' || b === 'text') && this.dialect.id !== 'c') return this.textType()
        const isNumber = (trait: Trait) => trait === 'whole' || trait === 'decimal' || trait === 'letter'
        if (!isNumber(a) || !isNumber(b)) return null
        const plain = (of: TypeRef) => own(WRAPPERS, of.name) ?? of.name
        const rank = Math.max(NUMBERS.indexOf(plain(left!)), NUMBERS.indexOf(plain(right!)), NUMBERS.indexOf('int'))
        return type(NUMBERS[rank]!)
      }
      case 'MemberExpression': {
        const owner = this.typeOf(node.object, names)
        if (node.computed) {
          if (owner && this.groupOf(owner) === 'text') return type('char')
          if (owner?.pointer) return { ...owner, pointer: owner.pointer - 1 }
          return owner && TABLES.includes(owner.name) ? (owner.args[1] ?? null) : this.itemType(owner)
        }
        const { name } = node.property as { name: string }
        const kind = this.kinds.get(owner?.name ?? '')
        if (kind) return kind.fields.get(name) ?? null
        return owner && ['length', 'Length', 'Count'].includes(name) ? type('int') : null
      }
      case 'CallExpression': {
        const { callee } = node
        if (callee.type === 'Identifier') {
          const made = this.doing?.kind?.methods.get(callee.name) ?? this.functions.get(callee.name)
          if (made) return made[0]!.returns ?? null
          if (this.kinds.has(callee.name)) return type(callee.name)
          return this.named(own(GIVES, callee.name))
        }
        if (callee.type !== 'MemberExpression' || callee.computed) return null
        const given = own(GIVES, this.text(callee).replace(/\s|std::/g, ''))
        if (given) return this.named(given)
        const { name } = callee.property as { name: string }
        const owner = this.typeOf(callee.object, names)
        const kind = this.kinds.get(owner?.name ?? this.text(callee.object))
        if (kind) return kind.methods.get(name)?.[0]?.returns ?? null
        if (!owner) return null
        const group = this.groupOf(owner)
        if (group === 'list' && name === 'get') return owner.args[0] ?? null
        if (group === 'table' && name === 'get') return owner.args[1] ?? null
        return group ? this.named(own(METHOD_GIVES, name)) : null
      }
      default:
        return null
    }
  }

  /** Whether a value can go in a box of this type. */
  private fits(target: TypeRef, node: Expression, names: Names, declared: VariableDeclaration | null) {
    if (node.type === 'ArrayExpression') {
      const item = this.itemType(target)
      if (item) for (const element of node.elements) if (element) this.fits(item, element, names, null)
      return
    }
    const { id, name: language } = this.dialect
    const given = this.typeOf(node, names)
    const [wants, has] = [this.traitOf(target), this.traitOf(given)]
    if (!wants || !has || wants === 'list' || has === 'list') return
    const written = this.text(node)
    const changeType = (to: string) => {
      const at = declared ? this.source.indexOf(target.name, declared.start) : -1
      return at >= 0 ? { label: `Change ${target.name} to ${to}`, edits: [{ from: at, to: at + target.name.length, insert: to }] } : null
    }

    if (wants === 'decimal' && has === 'whole') {
      const isDivision = node.type === 'BinaryExpression' && node.operator === '/'
      if (!isDivision) return
      const top = node.left
      const isNumber = top.type === 'Literal'
      this.report(node, 'This division drops the decimals', 'Both sides are whole numbers, so 5 / 2 gives 2, not 2.5. Make one side a decimal first.', {
        severity: 'warning',
        label: isNumber ? `Change to ${this.text(top)}.0` : 'Add (double)',
        edits: [isNumber ? { from: top.end, to: top.end, insert: '.0' } : { from: top.start, to: top.start, insert: '(double) ' }],
      })
      return
    }
    if (wants === has || (wants === 'whole' && has === 'letter') || (wants === 'decimal' && has === 'letter')) {
      this.checkRoom(target, given!, node)
      return
    }
    if (wants === 'whole' && has === 'decimal') {
      const isLiteral = node.type === 'Literal'
      if (this.isPointy && !isLiteral) return
      const fix = changeType(given!.name) ?? { label: `Add (${target.name})`, edits: [{ from: node.start, to: node.start, insert: node.type === 'BinaryExpression' ? `(${target.name}) (` : `(${target.name}) ` }, ...(node.type === 'BinaryExpression' ? [{ from: node.end, to: node.end, insert: ')' }] : [])] }
      this.report(node, `${target.name} can’t hold decimals`, this.isPointy ? 'Everything after the point would be dropped. Use double to keep it.' : 'It only holds whole numbers. Use double to keep the decimals, or (int) to drop them.', { ...fix, severity: this.isPointy ? 'warning' : 'error' })
      return
    }
    if (wants === 'letter') {
      if (has === 'text') {
        const isOne = node.type === 'Literal' && typeof node.value === 'string' && node.value.length === 1
        const text = id === 'c' ? null : changeType(this.dialect.textType!)
        this.report(node, isOne ? 'One letter needs single quotes' : 'char holds exactly one letter', isOne ? 'Double quotes are for text, even when it’s one letter long.' : `Use ${id === 'c' ? 'char name[ ]' : this.dialect.textType} for text.`, isOne ? { label: "Use ' '", edits: [{ from: node.start, to: node.end, insert: `'${written.slice(1, -1).replace("'", "\\'")}'` }] } : id === 'c' && declared ? { label: 'Add [ ]', edits: [{ from: declared.declarations[0]!.id.end, to: declared.declarations[0]!.id.end, insert: '[]' }] } : (text ?? {}))
      } else if (has === 'bool' || (has === 'decimal' && !this.isPointy)) this.wrongKind(node, target, 'one letter')
      return
    }
    if (has === 'text') {
      if (wants === 'bool') return this.wrongKind(node, target, 'true or false')
      this.textToNumber(node, target, node)
      return
    }
    if (wants === 'text') {
      const isNumber = has === 'whole' || has === 'decimal'
      const wrap = { java: ['String.valueOf(', ')'], csharp: ['', '.ToString()'], cpp: ['to_string(', ')'], c: null }[id]
      const edits = node.type === 'Literal' && has !== 'letter' ? [{ from: node.start, to: node.end, insert: `"${written}"` }] : wrap ? [{ from: node.start, to: node.start, insert: wrap[0]! }, { from: node.end, to: node.end, insert: wrap[1]! }] : null
      this.report(node, 'This box holds text, but this isn’t text', `${written} is ${isNumber ? 'a number' : has === 'letter' ? 'one letter' : 'true or false'}. ${language} won’t turn it into text on its own.`, edits && (id !== 'cpp' || isNumber) ? { label: node.type === 'Literal' && has !== 'letter' ? 'Add quotes' : 'Turn it into text', edits } : {})
      return
    }
    if (this.isPointy) return
    if (wants === 'bool') this.wrongKind(node, target, 'true or false')
    else if (has === 'bool') this.wrongKind(node, target, 'a number')
  }

  private wrongKind(node: Expression, target: TypeRef, needs: string) {
    this.report(node, 'This value doesn’t fit the box', `${typeText(target)} holds ${needs}, and ${this.text(node)} isn’t that.`)
  }

  private textToNumber(node: Expression, target: TypeRef, at: AnyNode) {
    const isDecimal = this.traitOf(target) === 'decimal'
    const written = this.text(node)
    const isDigits = node.type === 'Literal' && typeof node.value === 'string' && /^-?\d+(\.\d+)?$/.test(node.value)
    const how = {
      java: isDecimal ? 'Double.parseDouble' : 'Integer.parseInt',
      csharp: target.name === 'decimal' ? 'decimal.Parse' : isDecimal ? 'double.Parse' : 'int.Parse',
      cpp: isDecimal ? 'stod' : 'stoi',
      c: 'atoi',
    }[this.dialect.id]
    this.report(at, 'This is text, not a number', isDigits ? 'Quotes make it text. Without them, it’s a number.' : `Turn it into a number first, with ${how}( ).`, isDigits ? { label: 'Remove the quotes', edits: [{ from: at.start, to: at.end, insert: String((node as { value: unknown }).value) }] } : { label: `Use ${how}`, edits: [{ from: at.start, to: at.end, insert: `${how}(${written})` }] })
  }

  /** `float f = 2.5` and `int n = someLong` need a word more in Java and C#. */
  private checkRoom(target: TypeRef, given: TypeRef, node: Expression) {
    if (this.isPointy) return
    const [to, from] = [own(WRAPPERS, target.name) ?? target.name, own(WRAPPERS, given.name) ?? given.name]
    const isLiteral = node.type === 'Literal'
    if (from === 'double' && (to === 'float' || to === 'decimal')) {
      const letter = to === 'float' ? 'f' : 'm'
      this.report(node, `A ${to} needs ${letter} after the number`, `Without it, ${this.dialect.name} makes a double.`, isLiteral ? { label: `Add ${letter}`, edits: [{ from: node.end, to: node.end, insert: letter }] } : { label: `Add (${to})`, edits: [{ from: node.start, to: node.start, insert: `(${to}) ` }] })
      return
    }
    const sizes = ['byte', 'short', 'int', 'long']
    if (!isLiteral && sizes.includes(to) && sizes.indexOf(from) > sizes.indexOf(to) && from === 'long') {
      const isSum = node.type === 'BinaryExpression'
      this.report(node, `This may not fit in ${to === 'int' ? 'an' : 'a'} ${to}`, `A long can hold much bigger numbers. Add (${to}) if you’re sure it’s small enough.`, { label: `Add (${to})`, edits: isSum ? [{ from: node.start, to: node.start, insert: `(${to}) (` }, { from: node.end, to: node.end, insert: ')' }] : [{ from: node.start, to: node.start, insert: `(${to}) ` }] })
    }
  }
}

/** Whether a statement always returns or throws, whatever happens in it. */
function alwaysLeaves(node: Statement): boolean {
  switch (node.type) {
    case 'ReturnStatement':
    case 'ThrowStatement':
    case 'Broken':
      return true
    case 'BlockStatement':
      return node.body.some(alwaysLeaves)
    case 'IfStatement':
      return !!node.alternate && alwaysLeaves(node.consequent) && alwaysLeaves(node.alternate)
    case 'SwitchStatement':
      return node.cases.some((part) => !part.test) && !!node.cases.at(-1)?.consequent.some(alwaysLeaves) && node.cases.every((part) => !part.consequent.some((inner) => inner.type === 'BreakStatement'))
    case 'TryStatement':
      return (alwaysLeaves(node.block) && (!node.handler || alwaysLeaves(node.handler.body))) || (!!node.finalizer && alwaysLeaves(node.finalizer))
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'ForStatement': {
      const isForever = !node.test || (node.test.type === 'Literal' && !!node.test.value)
      let hasBreak = false
      walk(node.body, (inner) => {
        if (inner.type === 'BreakStatement') hasBreak = true
      })
      return isForever && !hasBreak
    }
    default:
      return false
  }
}
