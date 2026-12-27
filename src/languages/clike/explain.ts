import type { Concept } from '../../lib/concepts'
import { compareWords, joinSegs, MAX_PREVIEW, type Meaning, type Seg } from '../../lib/meaning'
import type {
  AnyNode,
  CallExpression,
  ClassDeclaration,
  Expression,
  ForOfStatement,
  ForStatement,
  FunctionDeclaration,
  FunctionExpression,
  IfStatement,
  Pattern,
  Statement,
  TypeRef,
  VariableDeclaration,
  VariableDeclarator,
} from './ast'
import { walk } from './ast'
import type { Dialect } from './dialects'
import { parse } from './parse'

/** What the explainer needs to know about the language it is reading. */
export interface Style {
  id: Dialect['id'] | 'javascript'
  name: string
}

export const explainWith = (dialect: Dialect) => (source: string) => explainProgram(parse(source, dialect).program.body, source, dialect)

export function explainProgram(body: Statement[], source: string, style: Style): Meaning[] {
  return new Explainer(source, style).statements(body)
}

/** acorn-loose uses this name to stand in for anything that's missing. */
const MISSING = '✖'

const SHOW = new Set(['System.out.println', 'IO.println', 'console.log', 'console.error', 'console.warn', 'alert', 'Console.WriteLine', 'puts', 'putchar'])
const SHOW_SAME_LINE = new Set(['System.out.print', 'IO.print', 'Console.Write'])
const SHOW_FORMATTED = new Set(['System.out.printf', 'System.out.format', 'printf'])
const AS_WHOLE = new Set(['Integer.parseInt', 'int.Parse', 'Convert.ToInt32', 'parseInt', 'stoi', 'atoi', 'Long.parseLong', 'long.Parse'])
const AS_DECIMAL = new Set(['Double.parseDouble', 'double.Parse', 'Convert.ToDouble', 'parseFloat', 'stod', 'decimal.Parse', 'atof'])
const READERS: Record<string, string> = { nextInt: 'a whole number', nextLong: 'a whole number', nextDouble: 'a number', nextLine: '', next: '', nextBoolean: 'true or false' }

const LOOP_WORDS = ['for', 'foreach', 'while', 'do', 'break', 'continue']
const DECIDE_WORDS = ['if', 'else', 'elif', 'switch', 'case', 'try', 'catch']

/** What a box of each type is for. */
function boxFor(type: TypeRef | undefined): string | null {
  if (!type || type.args.length) return null
  if (type.name === 'char' && (type.dims === 1 || type.pointer === 1)) return 'text'
  if (type.dims || type.pointer) return null
  if (['int', 'long', 'short', 'byte', 'size_t', 'uint', 'unsigned'].includes(type.name)) return 'whole numbers'
  if (['double', 'float', 'decimal'].includes(type.name)) return 'numbers with decimals'
  if (type.name === 'char') return 'one letter'
  if (type.name === 'bool' || type.name === 'boolean') return 'true or false'
  if (type.name === 'string' || type.name === 'String') return 'text'
  return null
}

const things = (count: number, one = 'thing', many = 'things') => `${count} ${count === 1 ? one : many}`

class Explainer {
  private source: string
  private style: Style
  private lineStarts = [0]
  /** Boxes that were made without putting anything in them. */
  private empty = new Set<string>()
  private randoms = new Set<string>()
  /** The nearest thing `break` would leave. */
  private inside: ('loop' | 'switch')[] = []
  private functionName: string | null = null

  constructor(source: string, style: Style) {
    this.source = source
    this.style = style
    for (let i = 0; i < source.length; i++) if (source[i] === '\n') this.lineStarts.push(i + 1)
  }

  // Helpers

  private lineAt(position: number) {
    let low = 0
    let high = this.lineStarts.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (this.lineStarts[middle]! <= position) low = middle
      else high = middle - 1
    }
    return low + 1
  }

  private text(node: { start: number; end: number }) {
    return this.source.slice(node.start, node.end).replace(/\s*\n\s*/g, ' ')
  }

  private code(node: { start: number; end: number }): Seg {
    return { code: this.text(node) }
  }

  private make(span: { start: number; end: number }, concept: Concept, text: Seg[], extra: Partial<Meaning> = {}): Meaning {
    const end = span.start + this.source.slice(span.start, span.end).trimEnd().length
    const line = this.lineAt(span.start)
    return { concept, line, endLine: Math.max(line, this.lineAt(Math.max(span.start, end - 1))), text, marks: [], children: [], at: span.start, ...extra }
  }

  private unfinished(span: { start: number; end: number }, concept: Concept, extra: Partial<Meaning> = {}): Meaning {
    return this.make(span, concept, ['This line isn’t finished yet.'], { ...extra, incomplete: true })
  }

  private word(node: { start: number }, length: number) {
    return { from: node.start, to: node.start + length }
  }

  /** The { and } around a block, so it's easy to see where it starts and stops. */
  private braces(body: { type: string; start: number; end: number } | null | undefined) {
    if (body?.type !== 'BlockStatement' && body?.type !== 'ClassBody') return []
    const marks = []
    if (this.source[body.start] === '{') marks.push({ from: body.start, to: body.start + 1 })
    if (body.end - 1 > body.start && this.source[body.end - 1] === '}') marks.push({ from: body.end - 1, to: body.end })
    return marks
  }

  private isMissing(node: unknown) {
    let missing = false
    walk(node, (inner) => {
      if (inner.type === 'BlockStatement') return false
      if (inner.type === 'Identifier' && inner.name === MISSING) missing = true
      return !missing
    })
    return missing
  }

  private names(patterns: Pattern[]): Seg[] {
    return joinSegs(patterns.map((pattern) => [pattern.type === 'Identifier' ? { code: pattern.name } : this.code(pattern)]), ', ', ' and ')
  }

  // Statements

  statements(list: Statement[]): Meaning[] {
    return list.flatMap((node) => this.statement(node))
  }

  private bodyOf(node: Statement | null | undefined, inside?: 'loop' | 'switch'): Meaning[] {
    if (!node) return []
    if (inside) this.inside.push(inside)
    const meanings = node.type === 'BlockStatement' ? this.statements(node.body) : this.statement(node)
    if (inside) this.inside.pop()
    return meanings
  }

  private statement(node: Statement): Meaning[] {
    switch (node.type) {
      case 'VariableDeclaration':
        return [this.variables(node)]
      case 'ExpressionStatement':
        return [this.expression(node, node.expression)]
      case 'IfStatement':
        return this.ifChain(node)
      case 'ForStatement':
        return [this.forLoop(node)]
      case 'ForOfStatement':
      case 'ForInStatement':
        return [this.forEach(node)]
      case 'WhileStatement': {
        const marks = [this.word(node, 5), ...this.braces(node.body)]
        const children = this.bodyOf(node.body, 'loop')
        if (this.isMissing(node.test)) return [this.unfinished(node, 'repeat', { marks, children })]
        const forever = this.isForever(node.test)
        const text: Seg[] = forever ? ['Repeat forever, until a ', { code: 'break' }, ' stops it:'] : ['Keep repeating while ', ...this.condition(node.test), ':']
        return [this.make(node, 'repeat', text, { marks, children, loop: 'while' })]
      }
      case 'DoWhileStatement': {
        const children = this.bodyOf(node.body, 'loop')
        const at = this.source.indexOf('while', node.body.end)
        const tail = { start: at < 0 ? node.end : at, end: node.end }
        const top = this.make({ start: node.start, end: node.body.end }, 'repeat', ['Do this once, then check whether to do it again:'], {
          marks: [this.word(node, 2), ...this.braces(node.body)],
          children,
        })
        if (at < 0 || this.isMissing(node.test)) return [top]
        // `} while (x);` shares its line with the closing brace, so the block stops just before it.
        if (top.endLine === this.lineAt(at) && top.endLine > top.line) top.endLine--
        return [top, this.make(tail, 'repeat', ['Go round again while ', ...this.condition(node.test), '.'], { marks: [this.word(tail, 5)], loop: 'while' })]
      }
      case 'SwitchStatement':
        return [this.switchBlock(node)]
      case 'ReturnStatement':
        return [this.returned(node)]
      case 'ThrowStatement': {
        const { argument } = node
        const made = argument?.type === 'NewExpression' ? argument.arguments[0] : null
        const about: Seg[] = made ? [': ', ...this.say(made)] : argument ? [': ', ...this.say(argument)] : []
        return [this.make(node, 'decide', ['Stop here and report a problem', ...about, '.'], { marks: [this.word(node, 5)] })]
      }
      case 'BreakStatement':
        return [
          this.inside.at(-1) === 'switch'
            ? this.make(node, 'decide', ['Done with this case, so leave the switch.'], { marks: [this.word(node, 5)] })
            : this.make(node, 'repeat', ['Stop the loop now.'], { marks: [this.word(node, 5)] }),
        ]
      case 'ContinueStatement':
        return [this.make(node, 'repeat', ['Skip ahead to the next round of the loop.'], { marks: [this.word(node, 8)] })]
      case 'TryStatement':
        return this.tryChain(node)
      case 'FunctionDeclaration':
        return [this.functionDeclaration(node)]
      case 'ClassDeclaration':
        return [this.classDeclaration(node)]
      case 'ImportDeclaration':
        return [this.importLine(node)]
      case 'BlockStatement':
        return this.statements(node.body)
      case 'EmptyStatement':
        return []
      case 'Broken': {
        const concept = LOOP_WORDS.includes(node.keyword) ? 'repeat' : DECIDE_WORDS.includes(node.keyword) ? 'decide' : 'other'
        return [this.unfinished(node, concept, { marks: concept === 'other' ? [] : [this.word(node, node.keyword.length)], children: this.statements(node.body) })]
      }
      default:
        // JavaScript has a few more statements, such as labels and exports.
        return [this.make(node, 'other', ['Run ', this.code(node), '.'])]
    }
  }

  private isForever(test: Expression) {
    return test.type === 'Literal' && (test.value === true || (typeof test.value === 'number' && test.value !== 0))
  }

  private variables(node: VariableDeclaration): Meaning {
    const first = node.declarations[0]
    if (!first || this.isMissing(first)) return this.unfinished(node, 'store')
    if (node.declarations.length > 1) {
      const parts = node.declarations.map((declarator): Seg[] => {
        const name = this.nameOf(declarator)
        this.note(declarator)
        return declarator.init ? [name, ' holds ', ...this.say(declarator.init)] : [name, ' is empty']
      })
      return this.make(node, 'store', [`Make ${node.declarations.length} boxes: `, ...joinSegs(parts, ', ', ' and '), '.'], { marks: [{ from: node.start, to: first.id.start }] })
    }
    return this.variable(node, first)
  }

  private nameOf(declarator: VariableDeclarator): Seg {
    return declarator.id.type === 'Identifier' ? { code: declarator.id.name } : this.code(declarator.id)
  }

  private note({ id, init, typeRef }: VariableDeclarator) {
    if (id.type !== 'Identifier') return
    if (init) this.empty.delete(id.name)
    else this.empty.add(id.name)
    if (typeRef?.name === 'Random' || (init?.type === 'NewExpression' && this.text(init.callee) === 'Random')) this.randoms.add(id.name)
  }

  private variable(node: VariableDeclaration, declarator: VariableDeclarator): Meaning {
    const { init, typeRef } = declarator
    const name = this.nameOf(declarator)
    this.note(declarator)
    const equals = init ? this.source.lastIndexOf('=', init.start) : -1
    const marks = [{ from: node.start, to: equals > declarator.start ? equals + 1 : declarator.start }]
    const purpose = boxFor(typeRef)
    const box = purpose ? `a box for ${purpose}` : 'a box'

    if (!init) {
      const size = declarator.sizes?.[0]
      if (size && typeRef?.name === 'char') return this.make(node, 'store', ['Make a box for text called ', name, ', with room for ', ...this.say(size), ' letters.'], { marks })
      if (size) return this.make(node, 'store', ['Make a row of ', ...this.say(size), ' empty boxes called ', name, '.'], { marks })
      if (typeRef && this.isCollection(typeRef)) return this.make(node, 'store', [`Make ${this.collection(typeRef)} called `, name, '.'], { marks })
      return this.make(node, 'store', [`Make ${box} called `, name, '. Nothing is in it yet.'], { marks })
    }

    if (init.type === 'FunctionExpression' || init.type === 'ArrowFunctionExpression') return this.teach(node, name, init, marks)
    if (init.type === 'NewExpression' && this.text(init.callee) === 'Scanner') {
      return this.make(node, 'ask', ['Get ready to read what the person types, using ', name, '.'], { marks })
    }
    const asked = this.asked(init)
    if (asked) return this.askInto(node, name, asked, marks)
    if (typeRef?.pointer && init.type === 'UnaryExpression' && init.operator === '&') {
      return this.make(node, 'store', ['Make ', name, ' point to ', this.code(init.argument), '.'], { marks })
    }
    // Things can still be added to a list that a const box holds.
    const holdsParts = ['ArrayExpression', 'ObjectExpression', 'NewExpression'].includes(init.type)
    if (this.style.id === 'javascript' && node.kind === 'const' && holdsParts) {
      return this.make(node, 'store', [`Make ${box} called `, name, ' and put ', ...this.say(init), ' in it. You can change what’s inside, but not swap it.'], { marks })
    }
    const fixedValue = node.kind === 'const' || node.isConst ? ' that always keeps the same value,' : purpose ? ',' : ''
    return this.make(node, 'store', [`Make ${box} called `, name, `${fixedValue} and put `, ...this.say(init), ' in it.'], { marks })
  }

  private teach(node: { start: number; end: number }, name: Seg, made: FunctionExpression, marks: Meaning['marks']): Meaning {
    const takes: Seg[] = made.params.length ? [', which is given ', ...this.names(made.params)] : []
    const outer = this.inside
    this.inside = []
    const children = made.body.type === 'BlockStatement' ? this.statements(made.body.body) : []
    this.inside = outer
    const answer: Seg[] = made.body.type === 'BlockStatement' ? [] : [' It hands back ', ...this.say(made.body), '.']
    return this.make(node, 'function', [`Teach ${this.style.name} a new command called `, name, ...takes, '. It waits until it’s called.', ...answer], {
      marks: [...marks, ...this.braces(made.body)],
      children,
    })
  }

  private expression(node: { start: number; end: number }, expression: Expression): Meaning {
    if (this.isMissing(expression)) return this.unfinished(node, expression.type === 'AssignmentExpression' ? 'store' : 'other')
    switch (expression.type) {
      case 'AssignmentExpression':
        return this.assign(node, expression.operator, expression.left, expression.right)
      case 'UpdateExpression': {
        const box = this.code(expression.argument)
        const marks = [{ from: node.start, to: expression.end }]
        return this.make(node, 'store', expression.operator === '++' ? ['Add ', { code: '1' }, ' to ', box, '.'] : ['Take ', { code: '1' }, ' away from ', box, '.'], { marks })
      }
      case 'CallExpression':
        return this.callLine(node, expression)
      case 'BinaryExpression': {
        const stream = this.stream(node, expression)
        if (stream) return stream
        break
      }
      case 'Identifier':
        return this.unfinished(node, 'other')
      case 'Literal':
        if (typeof expression.value === 'string') return this.make(node, 'other', ['Some text, but nothing is done with it.'])
        break
      case 'NewExpression':
        return this.make(node, 'store', ['Make ', ...this.say(expression), ', but don’t keep it.'])
      default:
    }
    return this.make(node, 'other', ['Work out ', ...this.say(expression), ', but do nothing with the answer.'])
  }

  /** `cout << a << b` and `cin >> x`. */
  private stream(node: { start: number; end: number }, expression: Expression): Meaning | null {
    const parts: Expression[] = []
    let current = expression
    const operator = expression.type === 'BinaryExpression' ? expression.operator : ''
    while (current.type === 'BinaryExpression' && current.operator === operator) {
      parts.unshift(current.right)
      current = current.left
    }
    if (current.type !== 'Identifier') return null
    const marks = [{ from: current.start, to: current.end }]
    if ((current.name === 'cout' || current.name === 'cerr') && operator === '<<') {
      const shown = parts.filter((part) => !(part.type === 'Identifier' && ['endl', 'fixed'].includes(part.name)) && !(part.type === 'CallExpression' && /^set/.test(this.text(part))))
      if (!shown.length) return this.make(node, 'show', parts.some((part) => this.text(part).endsWith('endl')) ? ['Start a new line.'] : ['Choose how the next numbers are shown.'], { marks })
      return this.make(node, 'show', ['Show ', ...joinSegs(shown.map((part) => this.say(part)), ', then '), '.'], { marks })
    }
    if (current.name === 'cin' && operator === '>>') {
      const boxes = parts.map((part): Seg[] => [this.code(part)])
      return this.make(node, 'ask', ['Wait for the person to type, and keep the answer in ', ...joinSegs(boxes, ', then '), '.'], { marks })
    }
    return null
  }

  private assign(node: { start: number; end: number }, operator: string, left: Expression | Pattern, right: Expression): Meaning {
    const marks = [{ from: left.start, to: this.source.indexOf(operator, left.end) + operator.length }]
    const box = this.code(left)
    const name = this.text(left)
    if (operator !== '=') {
      const amount = this.say(right)
      const sentences: Record<string, Seg[]> = {
        '+=': ['Add ', ...amount, ' to ', box, '.'],
        '-=': ['Take ', ...amount, ' away from ', box, '.'],
        '*=': ['Multiply ', box, ' by ', ...amount, '.'],
        '/=': ['Divide ', box, ' by ', ...amount, '.'],
      }
      return this.make(node, 'store', sentences[operator] ?? ['Update ', box, ' using ', ...amount, '.'], { marks })
    }
    const asked = this.asked(right)
    if (asked) return this.askInto(node, box, asked, marks)
    if (right.type === 'FunctionExpression' || right.type === 'ArrowFunctionExpression') return this.teach(node, box, right, marks)
    if (left.type === 'MemberExpression') return this.make(node, 'store', ['Set ', box, ' to ', ...this.say(right), '.'], { marks })
    if (left.type === 'UnaryExpression') return this.make(node, 'store', ['Put ', ...this.say(right), ' in the box that ', this.code(left.argument), ' points to.'], { marks })

    let usesItself = false
    walk(right, (inner) => {
      if (inner.type === 'Identifier' && inner.name === name) usesItself = true
    })
    if (this.empty.delete(name)) return this.make(node, 'store', ['Put ', ...this.say(right), ' in ', box, '.'], { marks })
    if (usesItself) return this.make(node, 'store', ['Work out ', ...this.say(right), ', then put the answer back in ', box, '.'], { marks })
    return this.make(node, 'store', ['Replace what’s in ', box, ' with ', ...this.say(right), '.'], { marks })
  }

  private askInto(node: { start: number; end: number }, box: Seg, asked: { question?: Expression; kind: string }, marks: Meaning['marks']): Meaning {
    const kind = asked.kind ? `, as ${asked.kind}` : ''
    if (asked.question) return this.make(node, 'ask', ['Ask ', this.code(asked.question), ' and keep the answer in ', box, `${kind}.`], { marks })
    return this.make(node, 'ask', ['Wait for the person to type, and keep the answer in ', box, `${kind}.`], { marks })
  }

  /** Whether a value comes from the person at the keyboard. */
  private asked(node: Expression): { question?: Expression; kind: string } | null {
    if (node.type === 'LogicalExpression' && node.operator === '??') return this.asked(node.left)
    if (node.type === 'UnaryExpression' && node.operator === '+') {
      const inner = this.asked(node.argument)
      return inner && { ...inner, kind: 'a number' }
    }
    if (node.type !== 'CallExpression') return null
    const name = this.callee(node)
    const [first] = node.arguments
    if (name === 'prompt' || name === 'IO.readln') return { question: first, kind: '' }
    if (name === 'Console.ReadLine') return { kind: '' }
    if (node.callee.type === 'MemberExpression' && !first) {
      const method = this.text(node.callee.property)
      if (method in READERS && !this.randoms.has(this.text(node.callee.object))) return { kind: READERS[method]! }
    }
    const kind = AS_WHOLE.has(name) ? 'a whole number' : AS_DECIMAL.has(name) || name === 'Number' ? 'a number' : null
    const inner = kind && first ? this.asked(first) : null
    return inner && { ...inner, kind: kind! }
  }

  private callee(call: CallExpression) {
    return this.source.slice(call.callee.start, call.callee.end).replace(/\s|std::/g, '')
  }

  private callLine(node: { start: number; end: number }, call: CallExpression): Meaning {
    const name = this.callee(call)
    const args = call.arguments
    const [first, second] = args
    const marks = [{ from: call.callee.start, to: call.callee.end }]
    const shown = () => joinSegs(args.map((arg) => this.say(arg)), ', then ')

    if (SHOW.has(name)) return this.make(node, 'show', args.length ? ['Show ', ...shown(), '.'] : ['Show an empty line.'], { marks })
    if (SHOW_SAME_LINE.has(name) && args.length) return this.make(node, 'show', ['Show ', ...shown(), ', and stay on the same line.'], { marks })
    if (SHOW_FORMATTED.has(name) && first) {
      const extra: Seg[] = args.length > 1 ? [', with ', ...joinSegs(args.slice(1).map((arg) => this.say(arg)), ', ', ' and '), ' filled in'] : []
      return this.make(node, 'show', ['Show ', this.code(first), ...extra, '.'], { marks })
    }
    if (name === 'scanf' && second) {
      const kinds: Record<string, string> = { d: 'a whole number', i: 'a whole number', f: 'a number', s: 'a word', c: 'a letter' }
      const letters = [...this.text(first!).matchAll(/%\d*l{0,2}([a-z])/g)].map((match) => kinds[match[1]!] ?? 'something')
      const boxes = args.slice(1).map((arg): Seg[] => [arg.type === 'UnaryExpression' ? this.code(arg.argument) : this.code(arg)])
      return this.make(node, 'ask', ['Wait for the person to type ', boxes.length > 1 ? `${boxes.length} answers` : (letters[0] ?? 'something'), ', and keep ', boxes.length > 1 ? 'them in ' : 'it in ', ...joinSegs(boxes, ', ', ' and '), '.'], { marks })
    }
    if ((name === 'getline' || name === 'fgets') && args.length > 1) {
      return this.make(node, 'ask', ['Wait for the person to type a whole line, and keep it in ', this.code(name === 'fgets' ? first! : second!), '.'], { marks })
    }
    if (this.asked(call)) return this.make(node, 'ask', ['Wait for the person to type, but don’t keep the answer.'], { marks })
    if ((name === 'Arrays.sort' || name === 'sort' || name === 'Array.Sort') && first) {
      const box = /^(\w+)\.begin/.exec(this.text(first))?.[1]
      return this.make(node, 'store', ['Put the items in ', box ? { code: box } : this.code(first), ' in order.'], { marks })
    }
    if (name === 'strcpy' && second) return this.make(node, 'store', ['Copy ', ...this.say(second), ' into ', this.code(first!), '.'], { marks })

    if (call.callee.type === 'MemberExpression' && !call.callee.computed) {
      const method = this.text(call.callee.property)
      const methodMark = [{ from: call.callee.property.start, to: call.callee.property.end }]
      const box = this.code(call.callee.object)
      if (method === 'forEach' && (first?.type === 'ArrowFunctionExpression' || first?.type === 'FunctionExpression')) return this.forEachCall(node, box, first, methodMark)
      const sentence = this.changesCollection(method, args, box)
      if (sentence) return this.make(node, 'store', sentence, { marks: methodMark })
    }
    return this.make(node, 'function', ['Run ', this.code(call), '.'], { marks })
  }

  private forEachCall(node: { start: number; end: number }, box: Seg, callback: FunctionExpression, marks: Meaning['marks']): Meaning {
    const item = callback.params[0]
    const children = callback.body.type === 'BlockStatement' ? this.statements(callback.body.body) : [this.expression(callback.body, callback.body)]
    const holds: Seg[] = item ? [' Each round, ', ...this.names([item]), ' holds the next one.'] : []
    return this.make(node, 'repeat', ['Go through ', box, ' one at a time.', ...holds], { marks: [...marks, ...this.braces(callback.body)], children })
  }

  /** Adding to, taking from and rearranging lists and lookup tables, in every language's words for it. */
  private changesCollection(method: string, args: Expression[], box: Seg): Seg[] | null {
    const [first, second] = args.map((arg) => this.say(arg))
    switch (method) {
      case 'push':
      case 'push_back':
      case 'add':
      case 'Add':
      case 'append':
        if (method === 'Add' && second) return ['Store ', ...second, ' under ', ...first!, ' in ', box, '.']
        if (method === 'add' && second) return ['Slip ', ...second, ' into ', box, ' at position ', ...first!, '.']
        return first ? ['Add ', ...first, ' to the end of ', box, '.'] : null
      case 'unshift':
        return first ? ['Add ', ...first, ' to the start of ', box, '.'] : null
      case 'put':
      case 'set':
        if (!second) return null
        return method === 'put' || this.style.id === 'javascript' ? ['Store ', ...second, ' under ', ...first!, ' in ', box, '.'] : ['Set position ', ...first!, ' in ', box, ' to ', ...second, '.']
      case 'pop':
      case 'pop_back':
        return args.length ? null : ['Take the last item out of ', box, '.']
      case 'shift':
        return ['Take the first item out of ', box, '.']
      case 'remove':
      case 'Remove':
        return first ? ['Take ', ...first, ' out of ', box, '.'] : null
      case 'RemoveAt':
        return first ? ['Take the item at position ', ...first, ' out of ', box, '.'] : null
      case 'clear':
      case 'Clear':
        return ['Empty ', box, '.']
      case 'sort':
      case 'Sort':
        return ['Put the items in ', box, ' in order.']
      case 'reverse':
      case 'Reverse':
        return ['Flip the order of ', box, '.']
      default:
        return null
    }
  }

  private ifChain(node: IfStatement): Meaning[] {
    const out: Meaning[] = []
    let current: Statement | null = node
    let start = node.start
    let first = true
    while (current) {
      const clause: IfStatement | null = current.type === 'IfStatement' ? current : null
      const block: Statement = clause ? clause.consequent : current
      const next: Statement | null = clause ? clause.alternate : null
      const children = this.bodyOf(block)
      const wordEnd = clause ? clause.start + 2 : start + 4
      const marks = [{ from: start, to: wordEnd }, ...this.braces(block)]
      const elseAt = next ? this.source.indexOf('else', block.end) : -1
      const nextStart = next ? (elseAt >= 0 && elseAt <= next.start ? elseAt : next.start) : 0
      const span = { start, end: block.end }
      const at = clause?.start ?? start
      let meaning: Meaning
      if (!clause) meaning = this.make(span, 'decide', ['If nothing above was true, do this:'], { marks, children, at })
      else if (this.isMissing(clause.test)) meaning = this.unfinished(span, 'decide', { marks, children, at })
      else meaning = this.make(span, 'decide', [first ? 'If ' : 'Otherwise, if ', ...this.condition(clause.test), ', do this:'], { marks, children, at })
      // In `} else {`, that line belongs to the else.
      if (next && meaning.endLine === this.lineAt(nextStart) && meaning.endLine > meaning.line) meaning.endLine--
      out.push(meaning)
      current = next
      start = nextStart
      first = false
    }
    return out
  }

  private tryChain(node: Statement & { type: 'TryStatement' }): Meaning[] {
    const out = [this.make({ start: node.start, end: node.block.end }, 'decide', ['Try this, in case it goes wrong:'], { marks: [this.word(node, 3), ...this.braces(node.block)], children: this.statements(node.block.body) })]
    if (node.handler) {
      const { handler } = node
      const type = handler.param?.type === 'Identifier' ? handler.param.typeRef?.name : undefined
      out.push(
        this.make(handler, 'decide', type && type !== 'Exception' ? ['If a ', { code: type }, ' happens, do this instead:'] : ['If it goes wrong, do this instead:'], {
          marks: [this.word(handler, 5), ...this.braces(handler.body)],
          children: this.statements(handler.body.body),
        }),
      )
    }
    if (node.finalizer) {
      const start = this.source.lastIndexOf('finally', node.finalizer.start)
      out.push(
        this.make({ start, end: node.finalizer.end }, 'decide', ['Whatever happened, do this last:'], {
          marks: [{ from: start, to: start + 7 }, ...this.braces(node.finalizer)],
          children: this.statements(node.finalizer.body),
        }),
      )
    }
    out.slice(0, -1).forEach((part, index) => {
      if (part.endLine === out[index + 1]!.line && part.endLine > part.line) part.endLine--
    })
    return out
  }

  private switchBlock(node: Statement & { type: 'SwitchStatement' }): Meaning {
    this.inside.push('switch')
    const children = node.cases.flatMap((part) => {
      const inside = this.statements(part.consequent)
      // Something typed before the first case, which may be the start of the word “case” itself.
      if (!part.test && !this.source.startsWith('default', part.start)) return inside
      const marks = [this.word(part, part.test ? 4 : 7)]
      if (this.isMissing(part.test)) return this.unfinished(part, 'decide', { marks, children: inside })
      return this.make(part, 'decide', part.test ? ['If it’s ', ...this.say(part.test), ', do this:'] : ['If nothing matched, do this:'], { marks, children: inside })
    })
    this.inside.pop()
    const marks = [this.word(node, 6)]
    if (this.isMissing(node.discriminant)) return this.unfinished(node, 'decide', { marks, children })
    return this.make(node, 'decide', ['Look at ', ...this.say(node.discriminant), ' and jump to the case that matches:'], { marks, children })
  }

  // Loops

  private forLoop(node: ForStatement): Meaning {
    const marks = [this.word(node, 3), ...this.braces(node.body)]
    if (node.init?.type === 'VariableDeclaration') node.init.declarations.forEach((declarator) => this.note(declarator))
    const children = this.bodyOf(node.body, 'loop')
    if ([node.init, node.test, node.update].some((part) => part && this.isMissing(part))) return this.unfinished(node, 'repeat', { marks, children })
    const extra = { marks, children }
    // `for (;;)` never ends, but `for (let i` just isn’t finished.
    if (!node.test && this.source.slice(node.start, node.body.start).split(';').length < 3) return this.unfinished(node, 'repeat', extra)
    if (!node.test) return this.make(node, 'repeat', ['Repeat forever, until a ', { code: 'break' }, ' stops it:'], { ...extra, loop: 'while' })

    const count = this.counting(node)
    if (count) {
      const { name, from, to, operator, step } = count
      const start = numberIn(from)
      const stop = numberIn(to)
      if (start !== null && stop !== null) {
        const { values, total } = countValues(start, stop, operator, step)
        const times = total === 1 ? 'once' : `${total} times`
        return this.make(node, 'repeat', total ? [`Repeat ${times}. Each round, `, name, ' is the next number.'] : ['Repeat 0 times, so this is skipped.'], {
          ...extra,
          loop: 'count',
          preview: total > values.length ? [...values.map(String), '…'] : values.map(String),
        })
      }
      const by = Math.abs(step) === 1 ? '' : `, ${Math.abs(step)} at a time`
      const including = operator.endsWith('=') && operator !== '!='
      const direction = step > 0 ? (including ? ' up to ' : ' up to, but not including, ') : including ? ' down to ' : ' down to, but not including, '
      return this.make(node, 'repeat', ['Count from ', ...this.say(from), direction, ...this.say(to), `${by}. `, name, ' holds the count.'], { ...extra, loop: 'count' })
    }
    const after: Seg[] = node.update ? [' After each round, run ', this.code(node.update), '.'] : []
    return this.make(node, 'repeat', ['Keep repeating while ', ...this.condition(node.test), '.', ...after], { ...extra, loop: 'while' })
  }

  /** Recognises `for (int i = 0; i < n; i++)` and its relatives. */
  private counting({ init, test, update }: ForStatement): { name: Seg; from: Expression; to: Expression; operator: string; step: number } | null {
    let name: string | null = null
    let from: Expression | null = null
    if (init?.type === 'VariableDeclaration' && init.declarations.length === 1) {
      const [declarator] = init.declarations
      if (declarator!.id.type === 'Identifier') name = declarator!.id.name
      from = declarator!.init
    } else if (init?.type === 'AssignmentExpression' && init.operator === '=' && init.left.type === 'Identifier') {
      name = init.left.name
      from = init.right
    }
    if (!name || !from || test?.type !== 'BinaryExpression' || test.left.type !== 'Identifier' || test.left.name !== name) return null
    let step = 0
    if (update?.type === 'UpdateExpression' && this.text(update.argument) === name) step = update.operator === '++' ? 1 : -1
    else if (update?.type === 'AssignmentExpression' && this.text(update.left) === name && (update.operator === '+=' || update.operator === '-=')) {
      step = (numberIn(update.right) ?? 0) * (update.operator === '+=' ? 1 : -1)
    }
    const { operator } = test
    const matches = step > 0 ? ['<', '<=', '!='].includes(operator) : ['>', '>=', '!='].includes(operator)
    return step && matches ? { name: { code: name }, from, to: test.right, operator, step } : null
  }

  private forEach(node: ForOfStatement): Meaning {
    const left = node.left.type === 'VariableDeclaration' ? node.left.declarations[0]?.id : node.left
    const word = this.source.startsWith('foreach', node.start) ? 7 : 3
    const marks = [this.word(node, word), ...this.braces(node.body)]
    const children = this.bodyOf(node.body, 'loop')
    if (!left || this.isMissing(left) || this.isMissing(node.right)) return this.unfinished(node, 'repeat', { marks, children })
    const item = this.names([left])
    const extra = { marks, children, loop: 'each' as const }
    if (node.type === 'ForInStatement') return this.make(node, 'repeat', ['Go through the names in ', ...this.say(node.right), ' one at a time. Each round, ', ...item, ' holds the next name.'], extra)
    if (node.right.type === 'Literal' && typeof node.right.value === 'string') return this.make(node, 'repeat', ['Go through ', this.code(node.right), ' one letter at a time. ', ...item, ' holds the letter.'], extra)
    const items = node.right.type === 'ArrayExpression' ? node.right.elements.flatMap((element) => (element ? [this.text(element)] : [])) : undefined
    return this.make(node, 'repeat', ['Go through ', ...this.say(node.right), ' one at a time. Each round, ', ...item, ' holds the next one.'], {
      ...extra,
      preview: items && items.length > MAX_PREVIEW ? [...items.slice(0, MAX_PREVIEW), '…'] : items,
    })
  }

  // Functions and classes

  private returned(node: Statement & { type: 'ReturnStatement' | 'ThrowStatement' }): Meaning {
    const marks = [this.word(node, 6)]
    const isMain = this.functionName === 'main' || this.functionName === 'Main'
    if (isMain) {
      const wentWell = node.argument && this.text(node.argument) === '0'
      return this.make(node, 'function', wentWell ? ['Finish the program. ', { code: '0' }, ' means everything went well.'] : ['Finish the program.'], { marks })
    }
    if (!node.argument) return this.make(node, 'function', ['Leave the function.'], { marks })
    if (this.isMissing(node.argument)) return this.unfinished(node, 'function', { marks })
    return this.make(node, 'function', ['Hand back ', ...this.say(node.argument), ' and leave the function.'], { marks })
  }

  private functionDeclaration(node: FunctionDeclaration, owner?: string): Meaning {
    const isPromise = node.body.start < 0
    const outer = { inside: this.inside, functionName: this.functionName, empty: this.empty }
    this.inside = []
    this.functionName = node.id.name
    this.empty = new Set(this.empty)
    const children = isPromise ? [] : this.statements(node.body.body)
    Object.assign(this, outer)

    const marks = [{ from: node.start, to: node.isConstructor ? node.id.end : node.id.start }, ...(isPromise ? [] : this.braces(node.body))]
    if (this.isMissing(node.id) || this.isMissing(node.params)) return this.unfinished(node, 'function', { marks, children })
    const name = { code: node.id.name }
    const takes: Seg[] = node.params.length ? [', which is given ', ...this.names(node.params)] : []
    const isStart = this.style.id === 'csharp' ? node.id.name === 'Main' : node.id.name === 'main'
    if (isPromise) return this.make(node, 'function', ['Promise that a command called ', name, ' is explained further down.'], { marks })
    if (isStart && this.style.id !== 'javascript') return this.make(node, 'function', ['The program starts here:'], { marks, children })
    if (node.isConstructor) return this.make(node, 'function', ['How to make a new ', name, ...takes, ':'], { marks, children })
    if (owner && !node.isStatic) return this.make(node, 'function', ['Something every ', { code: owner }, ' can do, called ', name, ...takes, '.'], { marks, children })
    return this.make(node, 'function', [`Teach ${this.style.name} a new command called `, name, ...takes, '. It waits until it’s called.'], { marks, children })
  }

  private classDeclaration(node: ClassDeclaration): Meaning {
    const name = { code: node.id.name }
    const isHome = node.body.body.some((member) => member.type === 'FunctionDeclaration' && ['main', 'Main'].includes(member.id.name))
    const children = node.body.body.flatMap((member): Meaning[] => {
      if (member.type === 'FunctionDeclaration') return [this.functionDeclaration(member, isHome ? undefined : node.id.name)]
      if (member.type === 'VariableDeclaration') return [isHome || member.isStatic ? this.variables(member) : this.field(member, name)]
      if (member.type === 'MethodDefinition' || member.type === 'PropertyDefinition') return [this.scriptMember(member, name)]
      return this.statement(member as Statement)
    })
    const marks = [{ from: node.start, to: node.id.start }, ...this.braces({ type: 'ClassBody', start: node.body.start, end: node.body.end })]
    if (isHome) return this.make(node, 'function', [`${this.style.name} keeps programs inside a class. This one is called `, name, '.'], { marks, children })
    return this.make(node, 'function', ['Describe a new kind of thing, called ', name, ':'], { marks, children })
  }

  private field(node: VariableDeclaration, owner: Seg): Meaning {
    const names = joinSegs(node.declarations.map((declarator) => [this.nameOf(declarator)]), ', ', ' and ')
    const start = node.declarations.length === 1 && node.declarations[0]!.init
    const begins: Seg[] = start ? [' It starts as ', ...this.say(start), '.'] : []
    return this.make(node, 'store', ['Every ', owner, ' has its own ', ...names, '.', ...begins], { marks: [{ from: node.start, to: node.declarations[0]!.start }] })
  }

  private scriptMember(member: AnyNode & { type: 'MethodDefinition' | 'PropertyDefinition' }, owner: Seg): Meaning {
    const name = this.code(member.key)
    if (member.type === 'PropertyDefinition') {
      const begins: Seg[] = member.value ? [' It starts as ', ...this.say(member.value), '.'] : []
      return this.make(member, 'store', ['Every ', owner, ' has its own ', name, '.', ...begins])
    }
    const made = member.value as FunctionExpression
    const takes: Seg[] = made.params.length ? [', which is given ', ...this.names(made.params)] : []
    const outer = this.functionName
    this.functionName = null
    const children = made.body.type === 'BlockStatement' ? this.statements(made.body.body) : []
    this.functionName = outer
    const extra = { marks: [{ from: member.key.start, to: member.key.end }, ...this.braces(made.body)], children }
    if (member.kind === 'constructor') return this.make(member, 'function', ['How to make a new ', owner, ...takes, ':'], extra)
    return this.make(member, 'function', ['Something every ', owner, ' can do, called ', name, ...takes, '.'], extra)
  }

  private importLine(node: Statement & { type: 'ImportDeclaration' }): Meaning {
    const text = this.text(node)
    const marks = [{ from: node.start, to: node.start + /^#?(\s*\w+)?/.exec(text)![0].length }]
    const what = String(node.source.value)
    const instruction = /^#\s*(\w*)/.exec(text)?.[1] ?? 'include'
    // `#`, `#inc` and `#include` are all on their way to naming a toolkit.
    if ((!what || what === MISSING) && 'include'.startsWith(instruction)) return this.unfinished(node, 'function', { marks })
    if (instruction !== 'include') return this.make(node, 'other', ['An instruction for the compiler: ', this.code(node), '.'], { marks })
    if (text.startsWith('package') || text.startsWith('namespace')) return this.make(node, 'other', ['Say which group this file belongs to: ', { code: what }, '.'], { marks })
    if (text.includes('namespace')) return this.make(node, 'function', ['Let you write short names, like ', { code: 'cout' }, ' instead of ', { code: 'std::cout' }, '.'], { marks })
    const dot = what.lastIndexOf('.')
    if (this.style.id === 'java' && dot > 0) {
      const tool = what.slice(dot + 1)
      return this.make(node, 'function', ['Bring in ', ...(tool === '*' ? ['everything'] : [{ code: tool }]), ' from ', { code: what.slice(0, dot) }, '.'], { marks })
    }
    return this.make(node, 'function', ['Bring in the ', { code: what }, ' toolkit so you can use it.'], { marks })
  }

  // Values

  private isCollection(type: TypeRef) {
    return /^(ArrayList|List|LinkedList|vector|HashMap|Map|TreeMap|Dictionary|map|unordered_map)$/.test(type.name)
  }

  private collection(type: { name: string }) {
    return /map|dictionary/i.test(type.name) ? 'an empty lookup table' : 'an empty list'
  }

  private condition(node: Expression): Seg[] {
    if (node.type === 'Identifier' || node.type === 'MemberExpression') return [...this.say(node), this.style.id === 'javascript' ? ' is true or has something in it' : ' is true']
    return this.say(node)
  }

  private say(node: Expression): Seg[] {
    switch (node.type) {
      case 'ArrayExpression': {
        const count = node.elements.length
        return count ? [`a list of ${things(count)}`] : ['an empty list']
      }
      case 'ObjectExpression': {
        const count = node.properties.length
        return count ? [`a lookup table with ${things(count, 'entry', 'entries')}`] : ['an empty lookup table']
      }
      case 'ConditionalExpression':
        return [...this.say(node.consequent), ' if ', ...this.condition(node.test), ', otherwise ', ...this.say(node.alternate)]
      case 'UnaryExpression':
        if (node.operator === '!') return ['it’s not true that ', ...this.condition(node.argument)]
        if (node.operator === '*') return ['what ', this.code(node.argument), ' points to']
        if (node.operator === '&') return ['where ', this.code(node.argument), ' is kept']
        return [this.code(node)]
      case 'LogicalExpression': {
        if (node.operator === '??') return [...this.say(node.left), ', or ', ...this.say(node.right), ' if there’s nothing there']
        const word = node.operator === '&&' ? ' and ' : ' or '
        return [...this.group(node.left, node.operator), word, ...this.group(node.right, node.operator)]
      }
      case 'BinaryExpression':
        return this.binary(node)
      case 'CastExpression': {
        const kind = boxFor(node.typeRef)
        const words: Record<string, string> = { 'whole numbers': 'a whole number', 'numbers with decimals': 'a number with decimals', 'one letter': 'a letter', text: 'text' }
        return kind && words[kind] ? [...this.say(node.expression), ` as ${words[kind]}`] : [this.code(node)]
      }
      case 'NewExpression':
        return this.made(node)
      case 'MemberExpression':
        if (!node.computed && ['length', 'Length', 'Count'].includes(this.text(node.property))) return ['the length of ', ...this.say(node.object)]
        return [this.code(node)]
      case 'CallExpression':
        return this.call(node)
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        return ['a small function']
      default:
        return [this.code(node)]
    }
  }

  /** Mixing “and” with “or” needs brackets to be read the right way. */
  private group(node: Expression, operator: string): Seg[] {
    const isMixed = node.type === 'LogicalExpression' && node.operator !== operator
    return isMixed ? ['(', ...this.condition(node), ')'] : this.condition(node)
  }

  private binary(node: Expression & { type: 'BinaryExpression' | 'LogicalExpression' }): Seg[] {
    const { left, right } = node
    const operator = node.operator.replace('===', '==').replace('!==', '!=')
    const word = operator === 'in' ? 'is in' : compareWords[operator]
    if (word) return [...this.say(left), ` ${word} `, ...this.say(right)]
    if (operator === '%') return ['what’s left over from ', { code: `${this.text(left)} ÷ ${this.text(right)}` }]
    if (operator === '+' && this.hasText(node)) return [...this.say(left), ' joined to ', ...this.say(right)]
    return [this.code(node)]
  }

  private hasText(node: Expression): boolean {
    if (node.type === 'BinaryExpression' && node.operator === '+') return this.hasText(node.left) || this.hasText(node.right)
    return node.type === 'Literal' && typeof node.value === 'string' && node.kind !== 'char'
  }

  private made(node: Expression & { type: 'NewExpression' }): Seg[] {
    const [size] = node.sizes ?? []
    if (size) return [`a row of `, ...this.say(size), ' boxes']
    if (node.items?.type === 'ArrayExpression' && node.items.elements.length) {
      const count = node.items.elements.length
      return [/map|dictionary/i.test(node.typeRef?.name ?? '') ? `a lookup table with ${things(count, 'entry', 'entries')}` : `a list of ${things(count)}`]
    }
    const name = this.text(node.callee)
    if (node.typeRef && this.isCollection(node.typeRef) && !node.arguments.length) return [this.collection(node.typeRef)]
    if (name === 'Map' || name === 'Set') return ['an empty ', name === 'Map' ? 'lookup table' : 'group with no repeats']
    if (name === 'Random') return ['a maker of random numbers']
    const given: Seg[] = node.arguments.length ? [', made with ', ...joinSegs(node.arguments.map((arg) => this.say(arg)), ', ', ' and ')] : []
    return ['a new ', { code: name }, ...given]
  }

  private call(node: CallExpression): Seg[] {
    const name = this.callee(node)
    const [first, second] = node.arguments
    const said = first ? this.say(first) : []
    if (this.asked(node)) return ['what the person types']
    if (AS_WHOLE.has(name) && first) return [...said, ' as a whole number']
    if ((AS_DECIMAL.has(name) || name === 'Number') && first) return [...said, ' as a number']
    if (['String.valueOf', 'to_string', 'String', 'Convert.ToString'].includes(name) && first) return [...said, ' as text']
    if (name === 'strlen' && first) return ['the length of ', ...said]
    if (/^(Math\.(max|Max)|max)$/.test(name) && second) return ['the biggest of ', ...joinSegs(node.arguments.map((arg) => this.say(arg)), ', ', ' and ')]
    if (/^(Math\.(min|Min)|min)$/.test(name) && second) return ['the smallest of ', ...joinSegs(node.arguments.map((arg) => this.say(arg)), ', ', ' and ')]
    if (/^(Math\.(sqrt|Sqrt)|sqrt)$/.test(name) && first) return ['the square root of ', ...said]
    if (/^(Math\.(round|Round)|round)$/.test(name) && first && !second) return [...said, ' rounded to a whole number']
    if (name === 'Math.random') return ['a random number from 0 to 1']

    if (node.callee.type === 'MemberExpression' && !node.callee.computed) {
      const method = this.text(node.callee.property)
      const owner = this.say(node.callee.object)
      if (['length', 'size'].includes(method) && !first) return ['the length of ', ...owner]
      if (['isEmpty', 'empty'].includes(method) && !first) return [...owner, ' is empty']
      if (['equals', 'Equals'].includes(method) && first) return [...owner, ' is equal to ', ...said]
      if (['contains', 'Contains', 'includes', 'containsKey', 'ContainsKey', 'has'].includes(method) && first) return [...owner, ' has ', ...said, ' in it']
      if (['toUpperCase', 'ToUpper'].includes(method)) return [...owner, ' in capital letters']
      if (['toLowerCase', 'ToLower'].includes(method)) return [...owner, ' in small letters']
      if (method === 'charAt' && first) return ['the letter at position ', ...said, ' in ', ...owner]
      if (method === 'get' && first) return ['what ', ...owner, ' has at ', ...said]
      if (['toString', 'ToString'].includes(method) && !first) return [...owner, ' as text']
    }
    return ['the answer from ', this.code(node)]
  }
}

function numberIn(node: Expression): number | null {
  if (node.type === 'Literal' && typeof node.value === 'number' && Number.isInteger(node.value)) return node.value
  if (node.type === 'UnaryExpression' && node.operator === '-') {
    const inner = numberIn(node.argument)
    return inner === null ? null : -inner
  }
  return null
}

/** The numbers a counting loop goes through, up to a limit, and how many there are in all. */
function countValues(from: number, to: number, operator: string, step: number) {
  let total: number
  if (operator === '!=') total = (to - from) / step
  else {
    const reach = operator.endsWith('=') ? to + Math.sign(step) : to
    total = Math.ceil((reach - from) / step)
  }
  if (!Number.isInteger(total) || total < 0) total = operator === '!=' ? Infinity : 0
  return { values: Array.from({ length: Math.min(total, MAX_PREVIEW) }, (_, index) => from + index * step), total }
}
