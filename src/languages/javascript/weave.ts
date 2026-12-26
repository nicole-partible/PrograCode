import type { AnyNode, BlockStatement, Expression, Pattern, Program, Statement, VariableDeclaration } from 'acorn'
import { parse } from 'acorn'

/** A box the learner made. */
export interface Name {
  name: string
  /** For `var`: where it's given its first value. Before that it exists, but showing it would only confuse. */
  madeAt?: number
}

/** One statement that is written down when it runs. */
export interface Place {
  line: number
  at: number
  /** What the statement works out, as code mixed with plain text. */
  parts: (AnyNode | string)[]
  /** The box it fills. */
  stores?: string
  /** For functions: what they're called. */
  title: string
  /** Every box that can be seen from here, outermost first. */
  names: Name[]
}

interface Scope {
  names: Name[]
  parent: Scope | null
}

type Child = { key: string; node: AnyNode }
export type FunctionNode = Extract<AnyNode, { type: 'FunctionDeclaration' | 'FunctionExpression' | 'ArrowFunctionExpression' }>

/** Reads the program strictly. Throws a SyntaxError with `pos` if something is wrong. */
export const parseStrictly = (source: string): Program => parse(source, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowAwaitOutsideFunction: true })

export function childrenOf(node: AnyNode): Child[] {
  const children: Child[] = []
  for (const [key, value] of Object.entries(node)) {
    // In `{ a }` the name and the value are the same piece of code.
    if (key === 'loc' || (key === 'key' && node.type === 'Property' && node.shorthand)) continue
    for (const item of Array.isArray(value) ? (value as unknown[]) : [value as unknown]) {
      if (item && typeof item === 'object' && 'type' in item && 'start' in item) children.push({ key, node: item as AnyNode })
    }
  }
  return children.sort((a, b) => a.node.start - b.node.start)
}

export const isFunction = (node: AnyNode): node is FunctionNode => node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'

/** Every name a pattern like `{ a, b: [c] }` makes. */
export function namesIn(pattern: Pattern | null | undefined): string[] {
  switch (pattern?.type) {
    case 'Identifier':
      return [pattern.name]
    case 'ObjectPattern':
      return pattern.properties.flatMap((property) => namesIn(property.type === 'Property' ? property.value : property.argument))
    case 'ArrayPattern':
      return pattern.elements.flatMap(namesIn)
    case 'AssignmentPattern':
      return namesIn(pattern.left)
    case 'RestElement':
      return namesIn(pattern.argument)
    default:
      return []
  }
}

/** `var` belongs to the whole function, however deep inside it was written. */
function varsIn(node: AnyNode): Name[] {
  const found: Name[] = []
  for (const child of childrenOf(node)) {
    if (isFunction(child.node) || child.node.type === 'ClassBody') continue
    if (child.node.type === 'VariableDeclaration' && child.node.kind === 'var') found.push(...child.node.declarations.flatMap(({ id }) => namesIn(id).map((name) => ({ name, madeAt: child.node.end }))))
    found.push(...varsIn(child.node))
  }
  return found
}

/** Names that are given a value but never made with let, const or var. JavaScript quietly makes them for the whole program. */
function strayNames(program: Program): string[] {
  const made = new Set<string>()
  const filled = new Set<string>()
  const visit = (node: AnyNode) => {
    if (node.type === 'VariableDeclarator') for (const name of namesIn(node.id)) made.add(name)
    if (isFunction(node)) for (const name of [...node.params.flatMap(namesIn), ...('id' in node && node.id ? [node.id.name] : [])]) made.add(name)
    if (node.type === 'ClassDeclaration') made.add(node.id?.name ?? '')
    if (node.type === 'CatchClause') for (const name of namesIn(node.param)) made.add(name)
    if (node.type === 'AssignmentExpression' && node.left.type !== 'MemberExpression') for (const name of namesIn(node.left)) filled.add(name)
    if ((node.type === 'ForOfStatement' || node.type === 'ForInStatement') && node.left.type === 'Identifier') filled.add(node.left.name)
    for (const child of childrenOf(node)) visit(child.node)
  }
  visit(program)
  return [...filled].filter((name) => !made.has(name))
}

const SHOWS = /^(console\.(log|info|warn|error|debug)|alert)$/

/**
 * Rewrites a program so that it tells `__pc` about every statement just before running it.
 * Each call carries a way to look up names from right there, so every box can be shown.
 */
export function weave(source: string): { code: string; places: Place[]; strays: string[] } {
  const program = parseStrictly(source)
  const places: Place[] = []
  const strays = strayNames(program)
  const text = (node: AnyNode) => source.slice(node.start, node.end)
  const LOOK = '__n=>eval(__n)'

  const visible = (scope: Scope): Name[] => {
    const names = new Map<string, Name>()
    const collect = (current: Scope | null) => {
      if (!current) return
      collect(current.parent)
      for (const name of current.names) names.set(name.name, name)
    }
    collect(scope)
    return [...names.values()]
  }

  const place = (node: { start: number; loc?: AnyNode['loc'] }, scope: Scope, extra: Partial<Place> = {}): number => {
    places.push({ line: node.loc!.start.line, at: node.start, parts: [], title: '', names: visible(scope), ...extra })
    return places.length - 1
  }
  const note = (node: { start: number; loc?: AnyNode['loc'] }, scope: Scope, extra?: Partial<Place>) => `__pc.s(${place(node, scope, extra)},__f,${LOOK})`

  /** The code as it was, except for the pieces inside it that have something to add. */
  const render = (node: AnyNode, scope: Scope, name?: string): string => {
    if (isFunction(node)) return makeFunction(node, name)
    let output = ''
    let at = node.start
    for (const { key, node: child } of childrenOf(node)) {
      output += source.slice(at, child.start) + render(child, scope, nameFor(node, key, child))
      at = child.end
    }
    return output + source.slice(at, node.end)
  }

  /** What a function is known as, from where it's written. */
  const nameFor = (owner: AnyNode, key: string, child: AnyNode): string | undefined => {
    if (!isFunction(child)) return undefined
    if ('id' in child && child.id) return child.id.name
    if (owner.type === 'VariableDeclarator' && owner.id.type === 'Identifier') return owner.id.name
    if (owner.type === 'AssignmentExpression' && owner.left.type !== 'ObjectPattern') return text(owner.left)
    if (owner.type === 'Property' || owner.type === 'PropertyDefinition') return text(owner.key)
    if (owner.type === 'MethodDefinition') return owner.kind === 'constructor' ? className : text(owner.key)
    if (owner.type === 'CallExpression' && key === 'arguments') return `${text(owner.callee.type === 'MemberExpression' ? owner.callee.property : owner.callee)}’s function`
    return undefined
  }
  let className = ''

  const makeFunction = (node: FunctionNode, name?: string): string => {
    const title = name ?? ('id' in node && node.id ? node.id.name : 'a function')
    const isMethod = node.type === 'FunctionExpression'
    const params: Name[] = node.params.flatMap(namesIn).map((param) => ({ name: param }))
    const scope: Scope = { names: [...(isMethod ? [{ name: 'this' }] : []), ...params], parent: null }
    let head = ''
    let at = node.start
    for (const param of node.params) {
      head += source.slice(at, param.start) + render(param, scope)
      at = param.end
    }
    head += source.slice(at, node.body.start)

    if (node.body.type !== 'BlockStatement') {
      const isNamed = name !== undefined && !name.endsWith('’s function')
      // An answer that has to wait can't be moved inside another function.
      const tail = source.slice(node.body.end, node.end)
      if (!isNamed || node.async) return head + render(node.body, scope) + tail
      return `${head}__pc.call(${place(node, scope, { title, parts: [node.body] })},${LOOK},()=>(${render(node.body, scope)}))${tail}`
    }
    scope.names.push(...varsIn(node.body))
    const id = place(node, { ...scope, names: scope.names.filter((other) => other.madeAt === undefined) }, { title })
    const isStrict = node.body.body[0]?.type === 'ExpressionStatement' && node.body.body[0].directive === 'use strict' && node.params.every((param) => param.type === 'Identifier')
    return `${head}{${isStrict ? '"use strict";' : ''}const __f=__pc.enter(${id},${LOOK});try${block(node.body, scope)}catch(__e){throw __pc.fail(__e)}finally{__pc.leave(__f)}}`
  }

  /** The names made straight inside some statements. */
  const madeIn = (body: Statement[]): Name[] =>
    body.flatMap((node) => {
      if (node.type === 'VariableDeclaration' && node.kind !== 'var') return node.declarations.flatMap(({ id }) => namesIn(id)).map((name) => ({ name }))
      return []
    })

  const list = (body: Statement[], start: number, end: number, scope: Scope): string => {
    let output = ''
    let at = start
    for (const node of body) {
      output += source.slice(at, node.start) + statement(node, scope)
      at = node.end
    }
    return output + source.slice(at, end)
  }

  const block = (node: BlockStatement, outer: Scope): string => `{${list(node.body, node.start + 1, node.end - 1, { names: madeIn(node.body), parent: outer })}}`

  /** The body of an if or a loop. It gets { } if it had none, so there's room for the notes. */
  const inside = (node: Statement, scope: Scope): string => (node.type === 'BlockStatement' ? block(node, scope) : `{${statement(node, scope)}}`)

  const about = (node: Expression): Pick<Place, 'parts' | 'stores'> => {
    if (node.type === 'AssignmentExpression') {
      const stores = node.left.type === 'Identifier' ? node.left.name : undefined
      return { stores, parts: node.operator === '=' ? [node.right] : [node.left, ` ${node.operator.slice(0, -1)} `, node.right] }
    }
    if (node.type === 'UpdateExpression') return { stores: node.argument.type === 'Identifier' ? node.argument.name : undefined, parts: [node.argument, node.operator === '++' ? ' + 1' : ' - 1'] }
    if (node.type === 'CallExpression' && node.arguments.length === 1 && SHOWS.test(text(node.callee))) return { parts: [node.arguments[0]!] }
    return { parts: [node] }
  }

  let loops = 0
  /** A loop, with somewhere to count its rounds. `label` is the word before it, as in `outer: for (…)`. */
  const loop = (node: Statement, outer: Scope, label = ''): string => {
    const own = `__l${loops++}`
    const start = `{const ${own}=__pc.loop();${label}`
    switch (node.type) {
      case 'WhileStatement':
        return `${start}while(__pc.t(${own},${note(node, outer, { parts: [node.test] })},(${render(node.test, outer)})))${inside(node.body, outer)}}`
      case 'DoWhileStatement': {
        const test = { start: source.indexOf('while', node.body.end), loc: node.test.loc }
        return `${start}do${inside(node.body, outer)}while(__pc.t(${own},${note(test, outer, { parts: [node.test] })},(${render(node.test, outer)})))}`
      }
      case 'ForStatement': {
        const { init, test, update } = node
        const scope: Scope = { names: init?.type === 'VariableDeclaration' ? madeIn([init]) : [], parent: outer }
        let counter: string | undefined
        if (init?.type === 'VariableDeclaration' && init.declarations.length === 1) counter = namesIn(init.declarations[0]!.id)[0]
        if (init?.type === 'AssignmentExpression' && init.left.type === 'Identifier') counter = init.left.name
        const check = `__pc.t(${own},${note(node, scope, { parts: test ? [test] : [], stores: counter })},${test ? `(${render(test, scope)})` : 'true'}${counter ? `,()=>${counter}` : ''})`
        return `${start}for(${init ? render(init, scope) : ''};${check};${update ? render(update, scope) : ''})${inside(node.body, scope)}}`
      }
      case 'ForOfStatement':
      case 'ForInStatement': {
        const scope: Scope = { names: node.left.type === 'VariableDeclaration' ? madeIn([node.left]) : [], parent: outer }
        const going = `__pc.${node.type === 'ForOfStatement' ? 'each' : 'keys'}(${own},()=>${note(node, scope)},(${render(node.right, scope)}),${JSON.stringify(text(node.right))})`
        return `${start}for(${render(node.left, scope)} of ${going})${inside(node.body, scope)}}`
      }
      default:
        return `${label}${statement(node, outer)}`
    }
  }

  const statement = (node: Statement, scope: Scope): string => {
    switch (node.type) {
      case 'EmptyStatement':
        return ';'
      case 'FunctionDeclaration':
        return makeFunction(node)
      case 'ClassDeclaration': {
        className = node.id.name
        return render(node, scope)
      }
      case 'BlockStatement':
        return block(node, scope)
      case 'VariableDeclaration':
        return `;${note(node, scope, declared(node))};${render(node, scope)}`
      case 'ExpressionStatement':
        return `;${note(node, scope, about(node.expression))};${render(node, scope)}`
      case 'IfStatement': {
        const otherwise = node.alternate ? `else ${node.alternate.type === 'IfStatement' ? statement(node.alternate, scope) : inside(node.alternate, scope)}` : ''
        return `if(__pc.o(${note(node, scope, { parts: [node.test] })},(${render(node.test, scope)})))${inside(node.consequent, scope)}${otherwise}`
      }
      case 'ForOfStatement':
        if (node.await) return `;${note(node, scope)};for await(${render(node.left, scope)} of ${render(node.right, scope)})${inside(node.body, { names: node.left.type === 'VariableDeclaration' ? madeIn([node.left]) : [], parent: scope })}`
        return loop(node, scope)
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'ForStatement':
      case 'ForInStatement':
        return loop(node, scope)
      case 'LabeledStatement':
        return loop(node.body, scope, `${node.label.name}:`)
      case 'SwitchStatement': {
        const own: Scope = { names: madeIn(node.cases.flatMap((part) => part.consequent)), parent: scope }
        const cases = node.cases.map((part) => {
          const head = part.test ? `case (${render(part.test, own)}):` : 'default:'
          return head + (part.consequent.length ? `${note(part, own)};${list(part.consequent, part.consequent[0]!.start, part.end, own)}` : '')
        })
        return `switch(__pc.v(${note(node, scope, { parts: [node.discriminant] })},(${render(node.discriminant, scope)}))){${cases.join('\n')}}`
      }
      case 'ReturnStatement':
        return `return __pc.r(__f,${note(node, scope, { parts: node.argument ? [node.argument] : [] })},${node.argument ? `(${render(node.argument, scope)})` : 'void 0'});`
      case 'TryStatement': {
        const { handler, finalizer } = node
        const own: Scope = { names: handler ? namesIn(handler.param).map((name) => ({ name })) : [], parent: scope }
        const caught = handler ? `catch(__e){__pc.c(__e);${handler.param ? `let ${text(handler.param)}=__e;` : ''}${note(handler, own)};${block(handler.body, own)}}` : ''
        return `try${block(node.block, scope)}${caught}${finalizer ? `finally${block(finalizer, scope)}` : ''}`
      }
      default:
        return `;${note(node, scope)};${render(node, scope)}`
    }
  }

  const declared = (node: VariableDeclaration): Partial<Place> => {
    const [first] = node.declarations
    if (node.declarations.length !== 1 || !first!.init) return {}
    return { parts: [first!.init], stores: first!.id.type === 'Identifier' ? first!.id.name : undefined }
  }

  const main: Scope = { names: [...strays.map((name) => ({ name })), ...varsIn(program), ...madeIn(program.body as Statement[])], parent: null }
  const isStrict = program.body[0]?.type === 'ExpressionStatement' && program.body[0].directive === 'use strict'
  return { code: `${isStrict ? '"use strict";' : ''}const __f=__pc.main;${list(program.body as Statement[], 0, source.length, main)}`, places, strays }
}
