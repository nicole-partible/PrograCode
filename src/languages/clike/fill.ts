import { cut } from '../../runner/recorder'
import type { AnyNode } from './ast'

/** Parts of the tree with names of their own, or that don't read well with values dropped in. */
const LEFT_ALONE = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'TemplateLiteral', 'TaggedTemplateExpression', 'ClassExpression', 'AssignmentExpression', 'UpdateExpression', 'NewExpression'])

/**
 * An expression as written, and with its values filled in, so `score > 5` can be shown as `7 > 5`.
 * `parts` can mix code with plain text. `peek` gives the value of a simple name, or null.
 */
export function fill(source: string, parts: (AnyNode | string)[], peek: (node: AnyNode) => string | null): { expr: string; filled: string | null } {
  const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')
  const expr = parts.map((part) => (typeof part === 'string' ? part : source.slice(part.start, part.end))).join('')
  let changed = false

  const swap = (node: AnyNode): string => {
    if (LEFT_ALONE.has(node.type)) return source.slice(node.start, node.end)
    if (node.type === 'Identifier' || node.type === 'MemberExpression') {
      const value = peek(node)
      if (value !== null) {
        changed = true
        return value.startsWith('-') ? `(${value})` : value
      }
    }
    if (node.type === 'UnaryExpression' && (node.operator === '&' || node.operator === 'typeof')) return source.slice(node.start, node.end)
    let text = ''
    let at = node.start
    for (const child of childrenOf(node)) {
      text += source.slice(at, child.start) + swap(child)
      at = child.end
    }
    return text + source.slice(at, node.end)
  }

  const filled = parts.map((part) => (typeof part === 'string' ? part : swap(part))).join('')
  return { expr: cut(flat(expr)), filled: changed && filled !== expr ? cut(flat(filled)) : null }
}

function childrenOf(node: AnyNode): AnyNode[] {
  const children: AnyNode[] = []
  for (const [key, value] of Object.entries(node)) {
    // Names of functions, methods and keys aren't values.
    if (key === 'loc' || key === 'typeRef') continue
    if (node.type === 'CallExpression' && key === 'callee') {
      const callee = node.callee
      if (callee.type === 'MemberExpression' && callee.object.type !== 'Identifier' && callee.object.type !== 'MemberExpression') children.push(callee.object)
      continue
    }
    if (node.type === 'MemberExpression' && key === 'property' && !node.computed) continue
    if (node.type === 'Property' && (key === 'key' || node.shorthand)) continue
    for (const item of Array.isArray(value) ? value : [value]) if (item && typeof item === 'object' && typeof item.type === 'string' && typeof item.start === 'number') children.push(item)
  }
  return children.sort((a, b) => a.start - b.start)
}
