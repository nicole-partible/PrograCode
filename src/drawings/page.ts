import { widthOf } from './things'
import { fit } from './words'

/* Fitting words on a card or a screen, in as many rows as they need */

/** Some words, or a place in them where a value goes. */
export interface Bit {
  text: string
  /** What comes instead of the text, once it’s there. */
  value?: string
  /** Which box that’s from. */
  box?: number
}

/** Letters of one size, how wide a row can be with them, and how many rows there’s room for. */
export interface Room {
  size: number
  width: number
  rows: number
}

export interface Placed extends Bit {
  /** Where it starts in its row. */
  x: number
  width: number
}

export interface Page {
  size: number
  rows: Placed[][]
  /** How wide the widest row is. */
  width: number
}

/** Marks where a long word can be cut in two. */
const CUT = '\0'

/** The dashed line around a value takes up some room as well. */
const widthOfBit = ({ text, value }: Bit, size: number) => (value === undefined ? widthOf(text, size) : Math.max(widthOf(text, size), widthOf(value, size)) + 12)

/** Fills one row after another. `null` if there’s no room for all of it. */
function lay(bits: Bit[], { size, width, rows }: Room): Page | null {
  // A row only ends at a space, so whatever is stuck to a value stays with it.
  const words: { before: string; bits: Bit[] }[] = [{ before: '', bits: [] }]
  for (const bit of bits) {
    if (bit.value !== undefined) words.at(-1)!.bits.push(bit)
    else {
      bit.text.split(/([ \n\0])/).forEach((part, index) => {
        if (index % 2) words.push({ before: part, bits: [] })
        else if (part) words.at(-1)!.bits.push({ text: part })
      })
    }
  }
  const page: Placed[][] = []
  let x = 0
  let widest = 0
  for (const { before, bits } of words) {
    const gap = before === ' ' ? widthOf(' ', size) : 0
    const room = bits.reduce((sum, bit) => sum + widthOfBit(bit, size), 0)
    if (!page.length || before === '\n' || x + gap + room > width) {
      page.push([])
      x = 0
    } else x += gap
    for (const bit of bits) {
      const row = page.at(-1)!
      const wide = widthOfBit(bit, size)
      const last = row.at(-1)
      // Words that follow each other are one piece of text.
      if (last && last.value === undefined && bit.value === undefined) {
        last.text += ' '.repeat(Math.round((x - last.x - last.width) / widthOf(' ', size))) + bit.text
        last.width = x + wide - last.x
      } else row.push({ ...bit, x, width: wide })
      x += wide
    }
    widest = Math.max(widest, x)
  }
  return widest > width || page.length > rows ? null : { size, rows: page, width: widest }
}

/** Lays words out in the biggest letters that they fit in. */
export function pageOf(text: string, rooms: Room[]): Page {
  const last = rooms.at(-1)!
  const cut = (words: string, { size, width }: Room) => {
    const most = Math.floor(width / widthOf(' ', size))
    return words.replace(new RegExp(`[^ \\n]{${most}}(?=[^ \\n])`, 'gu'), `$&${CUT}`)
  }
  for (const room of rooms) {
    const page = lay([{ text }], room)
    if (page) return page
  }
  for (const room of rooms) {
    const page = lay([{ text: cut(text, room) }], room)
    if (page) return page
  }
  for (let most = Math.floor(last.width / widthOf(' ', last.size)) * last.rows; most > 1; most--) {
    const page = lay([{ text: cut(fit(text, most), last) }], last)
    if (page) return page
  }
  return lay([{ text: '…' }], last)!
}

/** Leaves something out of the middle, so the quote at the end can still be seen. */
function shorter(text: string, most: number): string {
  if ([...text].length <= most) return text
  const end = /[^\w\s]*\s*$/.exec(text)![0].slice(-4)
  return `${[...text].slice(0, Math.max(1, most - end.length - 1)).join('')}…${end}`
}

/** Keeps short text like `": "` in one piece. */
const together = (text: string) => text.replace(/(["'`])(?:(?!\1).){1,8}\1/g, (all) => all.replaceAll(' ', '\u00a0'))

/** The same for code with values in it. The words around them make way first. */
export function codePage(code: Bit[], rooms: Room[]): Page {
  const bits = code.map((bit) => (bit.value === undefined ? { text: together(bit.text) } : bit))
  for (const room of rooms) {
    const page = lay(bits, room)
    if (page) return page
  }
  const last = rooms.at(-1)!
  for (let most = 30; most > 3; most--) {
    const page = lay(bits.map((bit) => (bit.value === undefined ? { text: shorter(bit.text, most) } : bit)), last)
    if (page) return page
  }
  for (let count = bits.length - 1; count > 0; count--) {
    const page = lay([...bits.slice(0, count).map((bit) => (bit.value === undefined ? { text: shorter(bit.text, 4) } : bit)), { text: '…' }], last)
    if (page) return page
  }
  return lay([{ text: '…' }], last)!
}
