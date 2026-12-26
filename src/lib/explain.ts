import type { SyntaxNode } from '@lezer/common'
import { parser } from '@lezer/python'
import { complete } from './checks'
import type { Concept } from './concepts'

/** A piece of a sentence: plain words, or a bit of the learner's own code. */
export type Seg = string | { code: string }

export interface Meaning {
  concept: Concept
  /** 1-based lines this statement covers, including everything inside it. */
  line: number
  endLine: number
  text: Seg[]
  /** Values a loop will go through, when they can be known without running. */
  preview?: string[]
  /** Character ranges that show what kind of statement this is. */
  marks: { from: number; to: number }[]
  children: Meaning[]
  incomplete?: boolean
}

const MAX_PREVIEW = 12

const compareWords: Record<string, string> = {
  '==': 'is equal to',
  '!=': 'is not equal to',
  '>': 'is more than',
  '<': 'is less than',
  '>=': 'is at least',
  '<=': 'is at most',
}

/** Statements that fit on one line, and the idea each belongs to. */
const simpleStatements: Record<string, Concept> = {
  AssignStatement: 'store',
  UpdateStatement: 'store',
  ExpressionStatement: 'other',
  ReturnStatement: 'function',
  ImportStatement: 'function',
}

export function explain(source: string): Meaning[] {
  const { source: whole, positions } = complete(source)
  const restore = (meaning: Meaning): Meaning => ({
    ...meaning,
    marks: meaning.marks.map(({ from, to }) => ({ from: positions[from]!, to: positions[to]! })).filter(({ from, to }) => to > from),
    children: meaning.children.map(restore),
  })
  return new Explainer(whole).run().map(restore)
}

/** Every statement on every line, flattened, so a line number can be looked up. */
export function flatten(meanings: Meaning[]): Meaning[] {
  return meanings.flatMap((meaning) => [meaning, ...flatten(meaning.children)])
}

export function conceptsByLine(meanings: Meaning[]): Map<number, Concept> {
  const map = new Map<number, Concept>()
  for (const meaning of flatten(meanings)) if (!map.has(meaning.line)) map.set(meaning.line, meaning.concept)
  return map
}

class Explainer {
  private lineStarts: number[] = [0]
  private known = new Set<string>()
  private source: string

  constructor(source: string) {
    this.source = source
    for (let i = 0; i < source.length; i++) if (source[i] === '\n') this.lineStarts.push(i + 1)
  }

  run(): Meaning[] {
    return this.statements(parser.parse(this.source).topNode)
  }

  private text(node: SyntaxNode) {
    return this.source.slice(node.from, node.to)
  }

  private code(node: SyntaxNode): Seg {
    return { code: this.text(node).replace(/\s*\n\s*/g, ' ') }
  }

  private lineAt(pos: number) {
    let low = 0
    let high = this.lineStarts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (this.lineStarts[mid]! <= pos) low = mid
      else high = mid - 1
    }
    return low + 1
  }

  private make(node: { from: number; to: number }, concept: Concept, text: Seg[], extra: Partial<Meaning> = {}): Meaning {
    const end = node.from + this.source.slice(node.from, node.to).trimEnd().length
    return {
      concept,
      line: this.lineAt(node.from),
      endLine: this.lineAt(Math.max(node.from, end - 1)),
      text,
      marks: [],
      children: [],
      ...extra,
    }
  }

  private unfinished(node: { from: number; to: number }, concept: Concept, marks: Meaning['marks'], children: Meaning[] = []) {
    return this.make(node, concept, ['Python can’t read this line yet.'], { marks, children, incomplete: true })
  }

  private statements(parent: SyntaxNode): Meaning[] {
    const out: Meaning[] = []
    let last: SyntaxNode | null = null
    for (const child of childrenOf(parent)) {
      const found = this.statement(child)
      if (!found.length) continue
      const between = last && this.source.slice(last.to, child.from)
      if (last && !/[\n;]/.test(between!) && !this.text(last).endsWith('\n')) {
        // Two statements squashed onto one line, as in `x = 5 5`, means neither was understood.
        out.push(this.unfinished(last, out.pop()!.concept, []))
      } else {
        out.push(...found)
        last = child
      }
    }
    return out
  }

  private statement(node: SyntaxNode): Meaning[] {
    const simple = simpleStatements[node.name]
    if (simple && hasError(node)) return [this.unfinished(node, simple, [])]
    switch (node.name) {
      case 'AssignStatement':
        return [this.assign(node)]
      case 'UpdateStatement':
        return [this.update(node)]
      case 'ExpressionStatement':
        return [this.expression(node)]
      case 'IfStatement':
        return this.ifChain(node)
      case 'ForStatement':
        return [this.forLoop(node)]
      case 'WhileStatement':
        return [this.whileLoop(node)]
      case 'FunctionDefinition':
        return [this.functionDefinition(node)]
      case 'ClassDefinition':
        return [this.classDefinition(node)]
      case 'TryStatement':
        return this.tryChain(node)
      case 'ReturnStatement': {
        const value = childrenOf(node).filter((child) => child.name !== 'return' && !child.type.isError)
        const marks = [range(node.firstChild!)]
        if (!value.length) return [this.make(node, 'function', ['Leave the function.'], { marks })]
        const said = value.length === 1 ? this.say(value[0]!) : [{ code: this.source.slice(value[0]!.from, value.at(-1)!.to) }]
        return [this.make(node, 'function', ['Hand back ', ...said, ' and leave the function.'], { marks })]
      }
      case 'ImportStatement':
        return [this.importStatement(node)]
      case 'PassStatement':
        return [this.make(node, 'other', ['Do nothing. This just holds the place.'])]
      case 'BreakStatement':
        return [this.make(node, 'repeat', ['Stop the loop now.'], { marks: [range(node)] })]
      case 'ContinueStatement':
        return [this.make(node, 'repeat', ['Skip ahead to the next round of the loop.'], { marks: [range(node)] })]
      case 'StatementGroup':
        return this.statements(node)
      case 'Comment':
      case ':':
        return []
      default:
        if (node.type.isError || !/[A-Za-z]/.test(node.name[0] ?? '')) return []
        return [this.make(node, 'other', ['Run ', this.code(node), '.'])]
    }
  }

  private assign(node: SyntaxNode): Meaning {
    const children = childrenOf(node)
    const op = children.findIndex((child) => child.name === 'AssignOp')
    const lastOp = children.findLastIndex((child) => child.name === 'AssignOp')
    const targets = children.slice(0, op).filter((child) => child.name !== ',' && child.name !== 'TypeDef')
    const values = children.slice(lastOp + 1).filter((child) => child.name !== ',' && !child.type.isError)
    const marks = op > 0 ? [{ from: node.from, to: children[op]!.to }] : []
    if (op < 0 || !targets.length || !values.length) return this.unfinished(node, 'store', marks)

    const value = values[0]!
    const names = joinSegs(targets.map((target) => [this.code(target)]))
    const targetNames = targets.map((target) => this.text(target))
    const isNew = targetNames.every((name) => !this.known.has(name))
    const usesItself = mentions(value, (name) => this.text(name) === targetNames[0])
    targetNames.forEach((name) => this.known.add(name))

    const asked = values.length === 1 ? this.inputCall(value) : null
    if (asked) {
      const question = argsOf(asked.call)[0]
      const kind = asked.kind ? `, as ${asked.kind}` : ''
      return this.make(
        node,
        'ask',
        question
          ? ['Ask ', this.code(question), ' and keep the answer in ', ...names, `${kind}.`]
          : ['Wait for the person to type, and keep the answer in ', ...names, `${kind}.`],
        { marks: [...marks, range(asked.call.firstChild!)] },
      )
    }

    if (values.length > 1 || targets.length > 1) {
      const all = { code: this.source.slice(value.from, values.at(-1)!.to) }
      return this.make(node, 'store', ['Put ', all, ' in ', ...names, targets.length > 1 ? ', in that order.' : '.'], { marks })
    }
    if (targets[0]!.name === 'MemberExpression') {
      return this.make(node, 'store', ['Set ', ...names, ' to ', ...this.say(value), '.'], { marks })
    }
    if (usesItself) {
      return this.make(node, 'store', ['Work out ', ...this.say(value), ', then put the answer back in ', ...names, '.'], { marks })
    }
    return this.make(
      node,
      'store',
      isNew
        ? ['Make a box called ', ...names, ' and put ', ...this.say(value), ' in it.']
        : ['Replace what’s in ', ...names, ' with ', ...this.say(value), '.'],
      { marks },
    )
  }

  private update(node: SyntaxNode): Meaning {
    const [target, op, value] = childrenOf(node)
    const marks = target && op ? [{ from: target.from, to: op.to }] : []
    if (!target || !op || !value || value.type.isError) return this.unfinished(node, 'store', marks)
    const box = this.code(target)
    const amount = this.say(value)
    const sentences: Record<string, Seg[]> = {
      '+=': ['Add ', ...amount, ' to ', box, '.'],
      '-=': ['Take ', ...amount, ' away from ', box, '.'],
      '*=': ['Multiply ', box, ' by ', ...amount, '.'],
      '/=': ['Divide ', box, ' by ', ...amount, '.'],
    }
    return this.make(node, 'store', sentences[this.text(op)] ?? ['Update ', box, ' using ', ...amount, '.'], { marks })
  }

  private expression(node: SyntaxNode): Meaning {
    const inner = node.firstChild!
    if (inner.name === 'CallExpression') return this.callStatement(node, inner)
    if (inner.name === 'String') return this.make(node, 'other', ['A note for people reading the code.'])
    if (inner.name === 'VariableName') return this.unfinished(node, 'other', [])
    return this.make(node, 'other', ['Work out ', ...this.say(inner), ', but do nothing with the answer.'])
  }

  private callStatement(node: SyntaxNode, call: SyntaxNode): Meaning {
    const target = call.firstChild!
    const args = argsOf(call)
    const marks = [range(target)]
    const name = this.text(target)

    if (name === 'print') {
      if (!args.length) return this.make(node, 'show', ['Show an empty line.'], { marks })
      return this.make(node, 'show', ['Show ', ...joinSegs(args.map((arg) => this.say(arg)), ', then '), '.'], { marks })
    }
    if (name === 'input') {
      return this.make(node, 'ask', ['Wait for the person to type, but don’t keep the answer.'], { marks })
    }
    if (target.name === 'MemberExpression') {
      const owner = target.firstChild!
      const method = this.text(target.lastChild!)
      const first = args[0] ? this.say(args[0]) : []
      const box = this.code(owner)
      const sentences: Record<string, Seg[]> = {
        append: ['Add ', ...first, ' to the end of ', box, '.'],
        remove: ['Take the first ', ...first, ' out of ', box, '.'],
        pop: args.length ? ['Take item ', ...first, ' out of ', box, '.'] : ['Take the last item out of ', box, '.'],
        sort: ['Put the items in ', box, ' in order.'],
        reverse: ['Flip the order of ', box, '.'],
        clear: ['Empty ', box, '.'],
      }
      const sentence = sentences[method]
      if (sentence && (args.length || !['append', 'remove'].includes(method))) {
        return this.make(node, 'store', sentence, { marks: [range(target.lastChild!)] })
      }
    }
    return this.make(node, 'function', ['Run ', this.code(call), '.'], { marks })
  }

  private ifChain(node: SyntaxNode): Meaning[] {
    return this.clauses(node, ['if', 'elif', 'else']).map(({ keyword, middle, body, span }) => {
      const marks = [range(keyword), ...colonOf(body)]
      const children = body ? this.statements(body) : []
      if (keyword.name === 'else') {
        return this.make(span, 'decide', ['If nothing above was true, do this:'], { marks, children })
      }
      const condition = middle[0]
      if (!condition || !body || middle.length > 1) return this.unfinished(span, 'decide', marks, children)
      const start = keyword.name === 'if' ? 'If ' : 'Otherwise, if '
      return this.make(span, 'decide', [start, ...this.condition(condition), ', do this:'], { marks, children })
    })
  }

  private tryChain(node: SyntaxNode): Meaning[] {
    return this.clauses(node, ['try', 'except', 'else', 'finally']).map(({ keyword, middle, body, span }) => {
      const marks = [range(keyword), ...colonOf(body)]
      const children = body ? this.statements(body) : []
      const sentences: Record<string, Seg[]> = {
        try: ['Try this, in case it goes wrong:'],
        except: middle[0] ? ['If a ', this.code(middle[0]), ' happens, do this instead:'] : ['If it goes wrong, do this instead:'],
        else: ['If nothing went wrong, do this:'],
        finally: ['Whatever happened, do this last:'],
      }
      return this.make(span, 'decide', sentences[keyword.name]!, { marks, children })
    })
  }

  /** Splits `if … elif … else …` and `try … except …` into their parts. */
  private clauses(node: SyntaxNode, keywords: string[]) {
    const parts: { keyword: SyntaxNode; middle: SyntaxNode[]; body: SyntaxNode | null; span: { from: number; to: number } }[] = []
    for (const child of childrenOf(node)) {
      const current = parts.at(-1)
      if (keywords.includes(child.name)) {
        parts.push({ keyword: child, middle: [], body: null, span: { from: child.from, to: child.to } })
      } else if (current) {
        if (child.name === 'Body') current.body = child
        else if (child.name !== 'Comment' && !(child.type.isError && !child.firstChild)) current.middle.push(child)
        current.span.to = child.to
      }
    }
    return parts
  }

  private forLoop(node: SyntaxNode): Meaning {
    const children = childrenOf(node)
    const forWord = children.find((child) => child.name === 'for')!
    const inWord = children.find((child) => child.name === 'in')
    const body = children.find((child) => child.name === 'Body')
    const marks = [range(forWord), ...(inWord ? [range(inWord)] : []), ...colonOf(body)]
    const targets = children.filter(
      (child) => child.from >= forWord.to && (!inWord || child.to <= inWord.from) && child.name !== ',' && !child.type.isError,
    )
    const iterable = inWord && children.find((child) => child.from >= inWord.to && child.name !== 'Body' && !child.type.isError)
    targets.forEach((target) => this.known.add(this.text(target)))
    const inside = body ? this.statements(body) : []
    if (!targets.length || !iterable || !body) return this.unfinished(node, 'repeat', marks, inside)

    const item = joinSegs(targets.map((target) => [this.code(target)]))
    const extra = { marks, children: inside }

    if (iterable.name === 'CallExpression' && this.text(iterable.firstChild!) === 'range') {
      const args = argsOf(iterable)
      const numbers = args.map((arg) => (/^-?\d+$/.test(this.text(arg)) ? Number(this.text(arg)) : null))
      if (args.length && numbers.every((number) => number !== null)) {
        const { values, count } = rangeValues(numbers as number[])
        const times = count === 1 ? 'once' : `${count} times`
        return this.make(node, 'repeat', count ? [`Repeat ${times}. Each round, `, ...item, ' is the next number.'] : ['Repeat 0 times, so this is skipped.'], {
          ...extra,
          preview: count > values.length ? [...values.map(String), '…'] : values.map(String),
        })
      }
      if (args.length === 1) {
        return this.make(node, 'repeat', ['Repeat ', ...this.say(args[0]!), ' times. ', ...item, ' counts up from ', { code: '0' }, '.'], extra)
      }
      if (args.length >= 2) {
        return this.make(node, 'repeat', ['Count from ', ...this.say(args[0]!), ' up to, but not including, ', ...this.say(args[1]!), '. ', ...item, ' holds the count.'], extra)
      }
      return this.unfinished(node, 'repeat', marks, inside)
    }

    const text: Seg[] =
      iterable.name === 'String'
        ? ['Go through ', this.code(iterable), ' one letter at a time. ', ...item, ' holds the letter.']
        : ['Go through ', ...this.say(iterable), ' one at a time. Each round, ', ...item, ' holds the next one.']
    const preview = iterable.name === 'ArrayExpression' ? listItems(iterable).map((child) => this.text(child)) : undefined
    return this.make(node, 'repeat', text, {
      ...extra,
      preview: preview && preview.length > MAX_PREVIEW ? [...preview.slice(0, MAX_PREVIEW), '…'] : preview,
    })
  }

  private whileLoop(node: SyntaxNode): Meaning {
    const children = childrenOf(node)
    const body = children.find((child) => child.name === 'Body')
    const condition = children.find((child) => child.name !== 'while' && child.name !== 'Body' && !child.type.isError)
    const marks = [range(children[0]!), ...colonOf(body)]
    const inside = body ? this.statements(body) : []
    if (!condition || !body) return this.unfinished(node, 'repeat', marks, inside)
    if (this.text(condition) === 'True') {
      return this.make(node, 'repeat', ['Repeat forever, until a ', { code: 'break' }, ' stops it:'], { marks, children: inside })
    }
    return this.make(node, 'repeat', ['Keep repeating while ', ...this.condition(condition), ':'], { marks, children: inside })
  }

  private functionDefinition(node: SyntaxNode): Meaning {
    const children = childrenOf(node)
    const name = children.find((child) => child.name === 'VariableName')
    const params = children.find((child) => child.name === 'ParamList')
    const body = children.find((child) => child.name === 'Body')
    const marks = [range(children[0]!), ...colonOf(body)]
    const outer = this.known
    const names = params ? paramNames(params) : []
    this.known = new Set(names.map((param) => this.text(param)))
    const inside = body ? this.statements(body) : []
    this.known = outer
    if (!name || !params || !body) return this.unfinished(node, 'function', marks, inside)
    const takes: Seg[] = names.length ? [', which is given ', ...joinSegs(names.map((param) => [this.code(param)]), ', ', ' and ')] : []
    return this.make(node, 'function', ['Teach Python a new command called ', this.code(name), ...takes, '. It waits until it’s called.'], {
      marks,
      children: inside,
    })
  }

  private classDefinition(node: SyntaxNode): Meaning {
    const children = childrenOf(node)
    const name = children.find((child) => child.name === 'VariableName')
    const body = children.find((child) => child.name === 'Body')
    const marks = [range(children[0]!), ...colonOf(body)]
    const inside = body ? this.statements(body) : []
    if (!name || !body) return this.unfinished(node, 'function', marks, inside)
    return this.make(node, 'function', ['Describe a new kind of thing, called ', this.code(name), ':'], { marks, children: inside })
  }

  private importStatement(node: SyntaxNode): Meaning {
    const children = childrenOf(node)
    const names = children.filter((child) => child.name === 'VariableName' || child.name === '*')
    const marks = children.filter((child) => child.name === 'import' || child.name === 'from').map(range)
    if (!names.length || !children.some((child) => child.name === 'import')) return this.unfinished(node, 'function', marks)
    if (children[0]!.name === 'from') {
      const tools = joinSegs(names.slice(1).map((name) => [this.code(name)]), ', ', ' and ')
      if (!tools.length) return this.unfinished(node, 'function', marks)
      return this.make(node, 'function', ['Bring in ', ...tools, ' from ', this.code(names[0]!), '.'], { marks })
    }
    return this.make(node, 'function', ['Bring in the ', this.code(names[0]!), ' toolkit so you can use it.'], { marks })
  }

  /** `input(…)`, or `int(input(…))` and friends. */
  private inputCall(node: SyntaxNode): { call: SyntaxNode; kind?: string } | null {
    if (node.name !== 'CallExpression') return null
    const name = this.text(node.firstChild!)
    if (name === 'input') return { call: node }
    const kinds: Record<string, string> = { int: 'a whole number', float: 'a number' }
    const inner = argsOf(node)[0]
    if (kinds[name] && inner?.name === 'CallExpression' && this.text(inner.firstChild!) === 'input') {
      return { call: inner, kind: kinds[name] }
    }
    return null
  }

  private condition(node: SyntaxNode): Seg[] {
    if (node.name === 'VariableName') return [this.code(node), ' is true or has something in it']
    return this.say(node)
  }

  private say(node: SyntaxNode): Seg[] {
    switch (node.name) {
      case 'ParenthesizedExpression': {
        const inner = childrenOf(node).find((child) => child.name !== '(' && child.name !== ')')
        return inner && isLogic(inner) ? ['(', ...this.say(inner), ')'] : [this.code(node)]
      }
      case 'ArrayExpression': {
        const count = listItems(node).length
        return count ? [`a list of ${count} ${count === 1 ? 'thing' : 'things'}`] : ['an empty list']
      }
      case 'DictionaryExpression': {
        const count = childrenOf(node).filter((child) => child.name === ':').length
        return count ? [`a lookup table with ${count} ${count === 1 ? 'entry' : 'entries'}`] : ['an empty lookup table']
      }
      case 'ArrayComprehensionExpression':
        return ['a new list built from ', this.code(node)]
      case 'UnaryExpression':
        return node.firstChild?.name === 'not' && node.lastChild ? ['it’s not true that ', ...this.condition(node.lastChild)] : [this.code(node)]
      case 'ConditionalExpression': {
        const [yes, , test, , no] = childrenOf(node)
        if (!yes || !test || !no) return [this.code(node)]
        return [...this.say(yes), ' if ', ...this.condition(test), ', otherwise ', ...this.say(no)]
      }
      case 'BinaryExpression':
        return this.binary(node)
      case 'CallExpression':
        return this.call(node)
      default:
        return [this.code(node)]
    }
  }

  private binary(node: SyntaxNode): Seg[] {
    const children = childrenOf(node)
    const left = children[0]!
    const right = children.at(-1)!
    if (children.length < 3 || right.type.isError) return [this.code(node)]
    const op = children.slice(1, -1).map((child) => this.text(child)).join(' ')
    if (compareWords[op]) return [...this.say(left), ` ${compareWords[op]} `, ...this.say(right)]
    if (op === 'in') return [...this.say(left), ' is in ', ...this.say(right)]
    if (op === 'not in') return [...this.say(left), ' is not in ', ...this.say(right)]
    if (op === 'is' || op === 'is not') return [...this.say(left), ` ${op} `, ...this.say(right)]
    if (op === 'and' || op === 'or') return [...this.condition(left), ` ${op} `, ...this.condition(right)]
    if (op === '%' && left.name !== 'String') return ['what’s left over from ', { code: `${this.text(left)} ÷ ${this.text(right)}` }]
    return [this.code(node)]
  }

  private call(node: SyntaxNode): Seg[] {
    const name = this.text(node.firstChild!)
    const args = argsOf(node)
    const first = args[0]
    if (name === 'input') return ['what the person types']
    if (!first) return ['the answer from ', this.code(node)]
    const said = this.say(first)
    switch (name) {
      case 'int':
        return [...said, ' as a whole number']
      case 'float':
        return [...said, ' as a number']
      case 'str':
        return [...said, ' as text']
      case 'len':
        return ['the length of ', ...said]
      case 'sum':
        return ['the total of ', ...said]
      case 'max':
        return args.length === 1 ? ['the biggest in ', ...said] : ['the biggest of ', ...joinSegs(args.map((arg) => this.say(arg)))]
      case 'min':
        return args.length === 1 ? ['the smallest in ', ...said] : ['the smallest of ', ...joinSegs(args.map((arg) => this.say(arg)))]
      case 'sorted':
        return [...said, ' in order']
      default:
        return ['the answer from ', this.code(node)]
    }
  }
}

function childrenOf(node: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) out.push(child)
  return out
}

function hasError(node: SyntaxNode): boolean {
  return node.type.isError || childrenOf(node).some(hasError)
}

function range(node: SyntaxNode) {
  return { from: node.from, to: node.to }
}

function colonOf(body: SyntaxNode | null | undefined) {
  const colon = body?.firstChild
  return colon?.name === ':' ? [range(colon)] : []
}

/** Plain (unnamed) arguments of a call. `end=""` and friends are left out. */
function argsOf(call: SyntaxNode): SyntaxNode[] {
  const list = call.getChild('ArgList')
  if (!list) return []
  const children = childrenOf(list)
  return children.filter(
    (child, index) =>
      !['(', ')', ',', 'AssignOp', 'Comment'].includes(child.name) &&
      !child.type.isError &&
      children[index + 1]?.name !== 'AssignOp' &&
      children[index - 1]?.name !== 'AssignOp',
  )
}

function listItems(node: SyntaxNode) {
  return childrenOf(node).filter((child) => !['[', ']', ',', 'Comment'].includes(child.name) && !child.type.isError)
}

function paramNames(params: SyntaxNode) {
  const children = childrenOf(params)
  return children.filter((child, index) => child.name === 'VariableName' && children[index - 1]?.name !== 'AssignOp')
}

function mentions(node: SyntaxNode, test: (name: SyntaxNode) => boolean): boolean {
  if (node.name === 'VariableName') return test(node)
  return childrenOf(node).some((child) => mentions(child, test))
}

function isLogic(node: SyntaxNode) {
  return node.name === 'BinaryExpression' && childrenOf(node).some((child) => ['and', 'or', 'CompareOp', 'in'].includes(child.name))
}

function joinSegs(groups: Seg[][], separator = ', ', last = separator): Seg[] {
  return groups.flatMap((group, index) => (index === 0 ? group : [index === groups.length - 1 ? last : separator, ...group]))
}

function rangeValues(args: number[]) {
  const [start, stop, step] = args.length === 1 ? [0, args[0]!, 1] : [args[0]!, args[1]!, args[2] ?? 1]
  const count = step === 0 ? 0 : Math.max(0, Math.ceil((stop - start) / step))
  return { count, values: Array.from({ length: Math.min(count, MAX_PREVIEW) }, (_, index) => start + index * step) }
}
