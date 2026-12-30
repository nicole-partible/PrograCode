import type { Line } from './line'
import type { Bit } from './page'
import { answerTo } from './sums'
import { fit, isName, isNumber, unquoted } from './words'

/* Which names a bit of code uses, and what’s in their boxes */

export interface Box {
  name: string
  holds: string
}

/** Some code, cut up where it uses a name that holds something. */
export interface Used {
  boxes: Box[]
  bits: Bit[]
  /** The code with a value for every name. */
  filled: string
}

/** Text in quotes, with the letters that can be in front of them. */
const QUOTED = /(?<![\w$])([a-zA-Z$@]{0,2})("""|'''|["'`])((?:(?!\2)[^\\]|\\.)*)\2?/gs
/** A name, with the way to something inside it: `rex.name` or `nums[0]`. Three dots in front only take a list apart. */
const WAY = /(?<![\w$)\]]|(?<!\.\.)\.)[A-Za-z_$][\w$]*(?:(?:\.|->)[A-Za-z_$][\w$]*|\[[^[\]]*\])*/g
/** `{price:.2f}` and `{price:F2}` show two digits after the point. */
const DIGITS = /^(.*?)(?::\.(\d)f|:F(\d))?$/s

interface Gap {
  from: number
  to: number
  /** The code in it, and how many digits it shows after the point. */
  way: string
  digits: number | null
}

/** The code with spaces instead of words, except in the gaps of text like `f"Hi {name}"`. */
function withoutWords(code: string): { bare: string; gaps: Gap[] } {
  const gaps: Gap[] = []
  const bare = code.replace(QUOTED, (all: string, front: string, quote: string, words: string, at: number) => {
    const isOpen = /[f$]/i.test(front) || quote === '`'
    if (!isOpen) return ' '.repeat(all.length)
    const start = at + front.length + quote.length
    let left = ' '.repeat(all.length)
    for (const gap of words.matchAll(quote === '`' ? /\$\{([^{}]+)\}/g : /(?<!\{)\{([^{}]+)\}(?!\})/g)) {
      const [, way = '', python, sharp] = DIGITS.exec(gap[1]!) ?? []
      const digits = python ?? sharp
      const [from, inside] = [start + gap.index, start + gap.index + gap[0].length - 1 - gap[1]!.length]
      gaps.push({ from, to: from + gap[0].length, way: way.trim(), digits: digits ? Number(digits) : null })
      left = left.slice(0, inside - at) + withoutWords(way).bare + left.slice(inside - at + way.length)
    }
    return left
  })
  return { bare, gaps }
}

/** Names that only mean something inside the code itself, as in `[n * 2 for n in nums]`. */
const ownNames = (bare: string) =>
  [...bare.matchAll(/\bfor\s+([\w\s,]+?)\s+in\b|\blambda\b([^:]*):|\(([^()]*)\)\s*(?:=>|->)|([\w$]+)(?:\s*=>|\s+->\s)/g)].flatMap(([, ...parts]) => parts.flatMap((part) => part?.match(/[\w$]+/g) ?? []))

/** What’s in a box, even if it takes a small sum to know. */
const inside = (line: Line, way: string) => line.inside(way) || (isName(way) ? answerTo(line, way) : '')

/** Words that look like a name, but aren’t one that a box could have. */
const NO_BOX = /^(?:and|or|not|in|is|if|else|for|lambda|new|await|typeof|instanceof|sizeof|this|self|super|base|std|endl|ends|flush|fixed|scientific|hex|dec|oct|boolalpha|left|right|__\w+__)$/

/** The first name in some code that no line has made a box for. Empty if they’re all there. */
export function missingIn(line: Line, code: string): string {
  const { bare } = withoutWords(code)
  const own = new Set(ownNames(bare))
  for (const { 0: way, index } of bare.matchAll(WAY)) {
    const name = /^[\w$]+/.exec(way)![0]
    // `len(name)` runs a command, `math.pi` is from a tool, and `sep=` is neither.
    if (/^(?:\.|->)/.test(way.slice(name.length)) || /^\s*(?:\(|=(?!=))/.test(bare.slice(index + way.length))) continue
    if (/^[a-z_]/.test(name) && isName(name) && !NO_BOX.test(name) && !own.has(name) && !line.inside(name) && !line.isMade(name)) return name
  }
  return ''
}

/** What `*p`, `*nums` and `...nums` do with what’s in the box. An address, `&age`, isn’t what’s in it. */
function opened(line: Line, bare: string, from: number, way: string): { mark: string; value: string } | null {
  const [, mark] = /(?:^|[(,<>=?:+\-/%|]\s*)([&*]|\.{3})$/.exec(bare.slice(0, from)) ?? []
  if (!mark) return { mark: '', value: inside(line, way) }
  const items = line.items(way)
  if (items) return { mark, value: items.join(', ') }
  const there = mark === '*' ? /^→ (.+)$/.exec(line.inside(way))?.[1] : undefined
  return there ? { mark, value: there } : null
}

export function namesIn(line: Line, code: string): Used {
  const { bare, gaps } = withoutWords(code)
  const own = new Set(ownNames(bare))
  const boxes: Box[] = []
  const bits: Bit[] = []
  let filled = ''
  let done = 0
  const boxOf = (name: string, holds: string) => {
    const known = boxes.findIndex((box) => box.name === name)
    return known < 0 ? boxes.push({ name, holds }) - 1 : known
  }

  const isEmpty = (way: string) => own.has(/^[\w$]+/.exec(way)![0]) || !inside(line, way)

  WAY.lastIndex = 0
  for (let found = WAY.exec(bare); found; found = WAY.exec(bare)) {
    const from = found.index
    let way = code.slice(from, from + found[0].length)
    // `name.upper()` is a command, so only `name` is a box. The same goes for `sep=`, which isn’t one at all.
    if (/^\s*\(/.test(bare.slice(from + way.length))) way = way.replace(/(?:^|\.|->)[\w$]+$/, '')
    if (/^\s*=(?!=)/.test(bare.slice(from + way.length))) way = ''
    while (way && isEmpty(way)) way = way.replace(/(?:(?:^|\.|->)[\w$]+|\[[^[\]]*\])$/, '')
    WAY.lastIndex = from + (way.length || /^[\w$]+/.exec(found[0])![0].length)
    const open = way && opened(line, bare, from, way)
    if (!open) continue

    const { mark, value: holds } = open
    const name = way.replace(/\[.*$/s, '')
    const box = boxOf(name, inside(line, name))
    // In `nums[i]`, what `i` holds matters just as much.
    for (const [, place] of way.matchAll(/\[\s*([A-Za-z_$][\w$.]*)\s*\]/g)) if (inside(line, place!)) boxOf(place!, inside(line, place!))
    const gap = gaps.find((each) => each.from < from && each.to > from)
    const isWhole = gap?.way === way
    const [start, end] = isWhole ? [gap.from, gap.to] : [from - mark.length, from + way.length]
    const digits = isWhole ? gap.digits : null
    const value = !isWhole ? holds : digits !== null && isNumber(holds) ? Number(holds).toFixed(digits) : unquoted(holds)
    if (start > done) bits.push({ text: code.slice(done, start) })
    bits.push({ text: code.slice(start, end), value: fit(value, 12), box })
    filled += code.slice(done, start) + value
    done = end
  }
  if (done < code.length) bits.push({ text: code.slice(done) })
  return { boxes, bits, filled: filled + code.slice(done) }
}
