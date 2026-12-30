/** Shortens text that would run off a drawing. */
export const fit = (text: string, most = 11) => ([...text].length > most ? `${[...text].slice(0, most - 1).join('')}…` : text)

/** The little word in front of a name: a `Dog`, but an `Animal`. */
export const anOrA = (name: string) => (/^[aeiou]/i.test(name) ? 'an' : 'a')

/** Splits at commas, or another mark, that aren’t inside brackets or quotes. */
export function split(text: string, mark = ','): string[] {
  const parts: string[] = []
  let [depth, quote, from] = [0, '', 0]
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (quote) {
      if (char === '\\') at++
      else if (char === quote) quote = ''
    } else if ('"\'`'.includes(char)) quote = char
    else if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
    else if (depth === 0 && text.startsWith(mark, at)) {
      parts.push(text.slice(from, at))
      from = at + mark.length
      at = from - 1
    }
  }
  return [...parts, text.slice(from)].map((part) => part.trim()).filter(Boolean)
}

/** Adds the quote and brackets that are still to come, so text already looks like text while it’s being typed. */
export function closed(text: string): string {
  const open: string[] = []
  let quote = ''
  let isEscaped = false
  for (const char of text) {
    if (quote) {
      if (isEscaped) isEscaped = false
      else if (char === '\\') isEscaped = true
      else if (char === quote) quote = ''
    } else if ('"\'`'.includes(char)) quote = char
    else if ('([{'.includes(char)) open.push(')]}'['([{'.indexOf(char)]!)
    else if (char === open.at(-1)) open.pop()
  }
  return (isEscaped ? text.slice(0, -1) : text) + quote + open.reverse().join('')
}

const TEXT = /^[a-zA-Z$@]{0,2}("""|'''|["'`])((?:(?!\1)[^\\]|\\.)*)\1$/

/** One piece of text in quotes, and nothing else. */
export const isText = (value: string) => TEXT.test(value)
/** Text without its quotes. */
export const unquoted = (value: string) => TEXT.exec(value)?.[2] ?? value
export const isNumber = (value: string) => /^-?\d+(\.\d+)?$/.test(value)
export const isName = (value: string) => /^[A-Za-z_$][\w$.]*$/.test(value) && !/^(true|false|none|null|nullptr|undefined)$/i.test(value)
