/**
 * The parts of a program, in the same layout that JavaScript parsers use (ESTree), with types added.
 * JavaScript, Java, C, C++ and C# are all read into this, so one explainer understands them all.
 */
interface Base {
  start: number
  end: number
  loc: { start: { line: number }; end: { line: number } }
}

export interface TypeRef {
  name: string
  args: TypeRef[]
  /** How many [] follow it. */
  dims: number
  pointer: number
  ref: boolean
}

export interface Identifier extends Base {
  type: 'Identifier'
  name: string
}
export interface Literal extends Base {
  type: 'Literal'
  value: string | number | bigint | boolean | null
  raw: string
  /** Which kind of number or text it is: `5L`, `2.5f`, `'a'`. */
  kind?: 'int' | 'long' | 'float' | 'double' | 'char' | 'string' | 'bool' | 'null'
}
export interface TemplateLiteral extends Base {
  type: 'TemplateLiteral'
  quasis: { value: { cooked?: string | null } }[]
  expressions: Expression[]
  /** C# only: `{price:F2}` and `{name,10}`. */
  formats?: { align: number; format: string }[]
}
export interface ArrayExpression extends Base {
  type: 'ArrayExpression'
  elements: (Expression | null)[]
}
export interface Property extends Base {
  type: 'Property'
  key: Expression
  value: Expression
  computed: boolean
  shorthand?: boolean
}
export interface ObjectExpression extends Base {
  type: 'ObjectExpression'
  properties: (Property | SpreadElement)[]
}
export interface SpreadElement extends Base {
  type: 'SpreadElement'
  argument: Expression
}
export interface UnaryExpression extends Base {
  type: 'UnaryExpression'
  operator: string
  argument: Expression
}
export interface UpdateExpression extends Base {
  type: 'UpdateExpression'
  operator: '++' | '--'
  prefix: boolean
  argument: Expression
}
export interface BinaryExpression extends Base {
  type: 'BinaryExpression' | 'LogicalExpression'
  operator: string
  left: Expression
  right: Expression
}
export interface AssignmentExpression extends Base {
  type: 'AssignmentExpression'
  operator: string
  left: Expression
  right: Expression
}
export interface ConditionalExpression extends Base {
  type: 'ConditionalExpression'
  test: Expression
  consequent: Expression
  alternate: Expression
}
export interface CallExpression extends Base {
  type: 'CallExpression'
  callee: Expression
  arguments: Expression[]
}
export interface NewExpression extends Base {
  type: 'NewExpression'
  callee: Expression
  arguments: Expression[]
  typeRef?: TypeRef
  /** `new int[5]` */
  sizes?: Expression[]
  /** `new int[] {1, 2}` */
  items?: Expression
}
export interface MemberExpression extends Base {
  type: 'MemberExpression'
  object: Expression
  property: Expression
  computed: boolean
}
export interface CastExpression extends Base {
  type: 'CastExpression'
  typeRef: TypeRef
  expression: Expression
}
export interface SizeofExpression extends Base {
  type: 'SizeofExpression'
  typeRef: TypeRef | null
  argument: Expression | null
}
export interface ThisExpression extends Base {
  type: 'ThisExpression'
}
export interface FunctionExpression extends Base {
  type: 'FunctionExpression' | 'ArrowFunctionExpression'
  id?: Identifier | null
  params: Pattern[]
  body: BlockStatement | Expression
}
/** Destructuring and other JavaScript patterns that are only passed through. */
export interface OtherPattern extends Base {
  type: 'ObjectPattern' | 'ArrayPattern' | 'AssignmentPattern' | 'RestElement'
}
export type Pattern = (Identifier & { typeRef?: TypeRef }) | OtherPattern

export type Expression =
  | Identifier
  | Literal
  | TemplateLiteral
  | ArrayExpression
  | ObjectExpression
  | SpreadElement
  | UnaryExpression
  | UpdateExpression
  | BinaryExpression
  | AssignmentExpression
  | ConditionalExpression
  | CallExpression
  | NewExpression
  | MemberExpression
  | CastExpression
  | SizeofExpression
  | ThisExpression
  | FunctionExpression

export interface VariableDeclarator extends Base {
  type: 'VariableDeclarator'
  id: Pattern
  init: Expression | null
  typeRef?: TypeRef
  /** C-style `int a[5]`; null for `int a[]`. */
  sizes?: (Expression | null)[]
}
export interface VariableDeclaration extends Base {
  type: 'VariableDeclaration'
  kind: string
  declarations: VariableDeclarator[]
  isStatic?: boolean
  isConst?: boolean
}
export interface ExpressionStatement extends Base {
  type: 'ExpressionStatement'
  expression: Expression
}
export interface BlockStatement extends Base {
  type: 'BlockStatement'
  body: Statement[]
}
export interface IfStatement extends Base {
  type: 'IfStatement'
  test: Expression
  consequent: Statement
  alternate: Statement | null
}
export interface ForStatement extends Base {
  type: 'ForStatement'
  init: VariableDeclaration | Expression | null
  test: Expression | null
  update: Expression | null
  body: Statement
}
export interface ForOfStatement extends Base {
  type: 'ForOfStatement' | 'ForInStatement'
  left: VariableDeclaration | Pattern
  right: Expression
  body: Statement
}
export interface WhileStatement extends Base {
  type: 'WhileStatement' | 'DoWhileStatement'
  test: Expression
  body: Statement
}
export interface SwitchCase extends Base {
  type: 'SwitchCase'
  test: Expression | null
  consequent: Statement[]
}
export interface SwitchStatement extends Base {
  type: 'SwitchStatement'
  discriminant: Expression
  cases: SwitchCase[]
}
export interface ReturnStatement extends Base {
  type: 'ReturnStatement' | 'ThrowStatement'
  argument: Expression | null
}
export interface JumpStatement extends Base {
  type: 'BreakStatement' | 'ContinueStatement' | 'EmptyStatement'
}
export interface TryStatement extends Base {
  type: 'TryStatement'
  block: BlockStatement
  handler: (Base & { param: Pattern | null; body: BlockStatement }) | null
  finalizer: BlockStatement | null
}
export interface FunctionDeclaration extends Base {
  type: 'FunctionDeclaration'
  id: Identifier
  params: Pattern[]
  body: BlockStatement
  returns?: TypeRef | null
  isStatic?: boolean
  isConstructor?: boolean
}
export interface ClassMember extends Base {
  type: 'MethodDefinition' | 'PropertyDefinition'
  key: Expression
  value: Expression | null
  static: boolean
  kind?: string
}
export interface ClassDeclaration extends Base {
  type: 'ClassDeclaration'
  id: Identifier
  superClass?: Expression | null
  body: Base & { body: (ClassMember | FunctionDeclaration | VariableDeclaration | Broken | ClassDeclaration)[] }
  isStruct?: boolean
}
/** `import`, `#include`, `using` and `package` lines. */
export interface ImportDeclaration extends Base {
  type: 'ImportDeclaration'
  source: { value: string }
}
/** A statement that couldn't be read. What it was going to be is kept, so it can keep its colour. */
export interface Broken extends Base {
  type: 'Broken'
  keyword: string
  body: Statement[]
}

export type Statement =
  | VariableDeclaration
  | ExpressionStatement
  | BlockStatement
  | IfStatement
  | ForStatement
  | ForOfStatement
  | WhileStatement
  | SwitchStatement
  | ReturnStatement
  | JumpStatement
  | TryStatement
  | FunctionDeclaration
  | ClassDeclaration
  | ImportDeclaration
  | Broken

export type AnyNode = Statement | Expression | VariableDeclarator | SwitchCase | ClassMember | Property | Pattern

export interface Program {
  body: Statement[]
}

/** Calls `visit` on a node and everything inside it. Return false to skip what's inside. */
export function walk(node: unknown, visit: (node: AnyNode, parent: AnyNode | null) => boolean | void, parent: AnyNode | null = null) {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit, parent)
    return
  }
  if (!node || typeof node !== 'object') return
  const isNode = typeof (node as { type?: unknown }).type === 'string'
  if (isNode && visit(node as AnyNode, parent) === false) return
  for (const [key, value] of Object.entries(node)) {
    if (key !== 'loc' && value && typeof value === 'object') walk(value, visit, isNode ? (node as AnyNode) : parent)
  }
}

export function typeText({ name, args, dims, pointer, ref }: TypeRef): string {
  return `${name}${args.length ? `<${args.map(typeText).join(', ')}>` : ''}${'[]'.repeat(dims)}${'*'.repeat(pointer)}${ref ? '&' : ''}`
}
