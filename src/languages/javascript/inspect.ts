// Shows values the way Node's console.log does, so what a learner sees here is what they'd see elsewhere.

const WIDTH = 80
const MAX_DEPTH = 2
const MAX_ITEMS = 100

const ESCAPED: Record<string, string> = { '\n': '\\n', '\t': '\\t', '\r': '\\r', '\b': '\\b', '\f': '\\f', '\v': '\\v', '\\': '\\\\' }

function quote(text: string): string {
  const mark = !text.includes("'") ? "'" : !text.includes('"') ? '"' : !text.includes('`') && !text.includes('${') ? '`' : "'"
  // eslint-disable-next-line no-control-regex
  const safe = text.replace(/[\u0000-\u001f\u007f\\]/g, (char) => ESCAPED[char] ?? `\\x${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)
  return mark + (mark === "'" ? safe.replaceAll("'", "\\'") : safe) + mark
}

const simple = (value: unknown): string => (Object.is(value, -0) ? '-0' : typeof value === 'bigint' ? `${value}n` : String(value))

/** The name of the class something was made from, or `null` if it has none. */
export function classOf(value: object): string | null {
  for (let current: object | null = value; current; current = Object.getPrototypeOf(current) as object | null) {
    const made = Object.getOwnPropertyDescriptor(current, 'constructor')?.value as unknown
    if (typeof made === 'function' && made.name !== '') return made.name
  }
  return null
}

const describeFunction = (value: object) => {
  const { name } = value as { name: string }
  const source = Function.prototype.toString.call(value)
  if (/^class\b/.test(source)) {
    const parent = (Object.getPrototypeOf(value) as { name?: string }).name
    return `[class ${name || '(anonymous)'}${parent ? ` extends ${parent}` : ''}]`
  }
  const kind = Object.getPrototypeOf(value)?.constructor?.name ?? 'Function'
  return name ? `[${kind}: ${name}]` : `[${kind} (anonymous)]`
}

class Inspector {
  private open: object[] = []
  private circular = new Map<object, number>()
  private indent = 0
  private deepest = 0

  show(value: unknown, level: number, isKey = false): string {
    if (typeof value === 'string') return this.text(value, isKey)
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return simple(value)
    if (this.open.includes(value)) {
      if (!this.circular.has(value)) this.circular.set(value, this.circular.size + 1)
      return `[Circular *${this.circular.get(value)}]`
    }
    return this.thing(value, level)
  }

  /** Long text with several lines is split where it breaks. */
  private text(value: string, isKey: boolean) {
    if (!isKey && value.length > 16 && value.length > WIDTH - this.indent - 4) {
      return value
        .split(/(?<=\n)/)
        .map(quote)
        .join(` +\n${' '.repeat(this.indent + 2)}`)
    }
    return quote(value)
  }

  private thing(value: object, level: number): string {
    const name = classOf(value)
    const isArray = Array.isArray(value)
    const keys = Object.keys(value).filter((key) => !isArray || !/^(0|[1-9]\d*)$/.test(key))
    let prefix = name === null ? '[Object: null prototype] ' : name === 'Object' ? '' : `${name} `
    let base = ''
    let braces: [string, string] = ['{', '}']
    let list: (() => string[]) | null = null

    if (isArray) {
      prefix = name === 'Array' ? '' : `${name}(${value.length}) `
      braces = ['[', ']']
      list = () => this.items(value as unknown[], level)
    } else if (value instanceof Set) {
      prefix = `${name}(${value.size}) `
      list = () => this.indented(() => [...value].map((item) => this.show(item, level + 1)))
    } else if (value instanceof Map) {
      prefix = `${name}(${value.size}) `
      list = () => this.indented(() => [...value].map(([key, item]) => `${this.show(key, level + 1)} => ${this.show(item, level + 1)}`))
    } else if (typeof value === 'function') {
      base = describeFunction(value)
    } else if (value instanceof RegExp) base = String(value)
    else if (value instanceof Date) base = Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString()
    else if (value instanceof Error) base = level ? `[${value}]` : String(value)
    else if (value instanceof Promise) list = () => ['<pending>']
    else if (value instanceof Number || value instanceof String || value instanceof Boolean) base = `[${name}: ${this.show(value.valueOf(), level)}]`

    if (base && !keys.length) return base
    if (base) prefix = ''
    if (!list && !keys.length) return `${prefix}{}`
    if (level > MAX_DEPTH) return `[${isArray ? 'Array' : (name ?? 'Object: null prototype')}]`

    this.open.push(value)
    this.deepest = level
    const output = list?.() ?? []
    for (const key of keys) output.push(this.property(value, key, level))
    this.open.pop()

    if (!output.length) return `${prefix}${base}${braces.join('')}`
    const mark = this.circular.get(value)
    if (mark !== undefined) prefix = `<ref *${mark}> ${prefix}`
    if (base) base = `${base} `
    return this.join(output, `${prefix}${base}`, braces, level, isArray ? (value as unknown[]) : null)
  }

  private indented<T>(work: () => T, by = 2): T {
    this.indent += by
    const result = work()
    this.indent -= by
    return result
  }

  private items(list: unknown[], level: number): string[] {
    const output: string[] = []
    let index = 0
    while (index < list.length && output.length < MAX_ITEMS) {
      if (!(index in list)) {
        const start = index
        while (index < list.length && !(index in list)) index++
        output.push(`<${index - start} empty item${index - start === 1 ? '' : 's'}>`)
        continue
      }
      output.push(this.indented(() => this.show(list[index], level + 1)))
      index++
    }
    const more = list.length - index
    if (more > 0) output.push(`... ${more} more item${more === 1 ? '' : 's'}`)
    return output
  }

  private property(owner: object, key: string, level: number): string {
    const { get, set, value } = Object.getOwnPropertyDescriptor(owner, key)!
    const shown = get ? (set ? '[Getter/Setter]' : '[Getter]') : set ? '[Setter]' : this.indented(() => this.show(value, level + 1))
    return `${/^[A-Za-z_]\w*$/.test(key) ? key : quote(key)}: ${shown}`
  }

  /** On one line if it fits, otherwise one thing per line. Long lists line up in columns. */
  private join(output: string[], prefix: string, braces: [string, string], level: number, list: unknown[] | null): string {
    const grouped = list && output.length > 6 ? this.group(output, list) : output
    if (this.deepest - level < 3 && grouped === output) {
      const start = output.length + this.indent + braces[0].length + prefix.length + 10
      const total = output.reduce((sum, item) => sum + item.length, output.length + start)
      const joined = output.join(', ')
      if (total <= WIDTH && !joined.includes('\n')) return `${prefix}${braces[0]} ${joined} ${braces[1]}`
    }
    const line = `\n${' '.repeat(this.indent)}`
    return `${prefix}${braces[0]}${line}  ${grouped.join(`,${line}  `)}${line}${braces[1]}`
  }

  private group(output: string[], list: unknown[]): string[] {
    const length = list.length > MAX_ITEMS ? output.length - 1 : output.length
    const sizes = output.slice(0, length).map((item) => item.length)
    const longest = Math.max(...sizes)
    const total = sizes.reduce((sum, size) => sum + size + 2, 0)
    const room = longest + 2
    if (!(room * 3 + this.indent < WIDTH && (total / room > 5 || longest <= 6))) return output
    const typical = Math.max(room - 3 - Math.sqrt(room - total / output.length), 1)
    const columns = Math.min(Math.round(Math.sqrt(2.5 * typical * length) / typical), Math.floor((WIDTH - this.indent) / room), 12, 15)
    if (columns <= 1) return output
    const widths = Array.from({ length: columns }, (_, column) => Math.max(0, ...sizes.filter((_, index) => index % columns === column)) + 2)
    const isNumbers = list.every((item) => typeof item === 'number' || typeof item === 'bigint')
    const rows: string[] = []
    for (let start = 0; start < length; start += columns) {
      const end = Math.min(start + columns, length)
      let row = ''
      for (let index = start; index < end - 1; index++) row += isNumbers ? `${output[index]}, `.padStart(widths[index - start]!) : `${output[index]}, `.padEnd(widths[index - start]!)
      row += isNumbers ? output[end - 1]!.padStart(widths[end - 1 - start]! - 2) : output[end - 1]!
      rows.push(row)
    }
    return list.length > MAX_ITEMS ? [...rows, output[length]!] : rows
  }
}

export const inspect = (value: unknown) => new Inspector().show(value, 0)

/** One line of console.log, from everything it was given. */
export function logLine(values: unknown[]): string {
  const [first, ...rest] = values
  if (typeof first !== 'string') return values.map((value) => (typeof value === 'string' ? value : inspect(value))).join(' ')
  let text = first
  if (rest.length && /%[sdifjoOc%]/.test(first)) {
    text = first.replace(/%([sdifjoOc%])/g, (whole, kind: string) => {
      if (kind === '%') return '%'
      if (!rest.length) return whole
      const value = rest.shift()
      if (kind === 's') return typeof value === 'object' && value !== null ? inspect(value) : simple(value)
      if (kind === 'd') return typeof value === 'object' ? 'NaN' : simple(typeof value === 'bigint' ? value : Number(value))
      if (kind === 'i') return typeof value === 'object' ? 'NaN' : simple(parseInt(String(value)))
      if (kind === 'f') return simple(parseFloat(String(value)))
      if (kind === 'j') return JSON.stringify(value)
      return kind === 'c' ? '' : inspect(value)
    })
  }
  return [text, ...rest.map((value) => (typeof value === 'string' ? value : inspect(value)))].join(' ')
}
