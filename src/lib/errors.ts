import type { ProgramError } from '../runner/types'

export interface FriendlyError {
  title: string
  detail: string
}

const typeNames: Record<string, string> = {
  int: 'a number',
  float: 'a number',
  str: 'text',
  list: 'a list',
  dict: 'a lookup table',
  tuple: 'a group of values',
  set: 'a set',
  bool: 'True or False',
  NoneType: 'nothing (None)',
  function: 'a function',
  builtin_function_or_method: 'a function',
}
const say = (type: string) => typeNames[type] ?? type

type Rule = [RegExp, (...parts: string[]) => FriendlyError]

/** Matched against "ErrorType: message", first hit wins. */
const rules: Rule[] = [
  [/^NameError: name '(.+?)' is not defined/, (name) => ({
    title: `Python doesn’t know ${name} yet`,
    detail: `Give ${name} a value on a line that runs before this one, or check the spelling.`,
  })],
  [/^UnboundLocalError: .*variable '(.+?)'/, (name) => ({
    title: `${name} has no value inside this function yet`,
    detail: `A function has its own boxes. Give ${name} a value inside it, or pass it in between the ( ).`,
  })],
  [/^TypeError: can only concatenate str \(not "(.+?)"\) to str/, (type) => ({
    title: `Text and ${say(type)} can’t be joined with +`,
    detail: 'Turn it into text first with str(), or give print both values with a comma between them.',
  })],
  [/^TypeError: unsupported operand type\(s\) for (.+?): '(.+?)' and '(.+?)'/, (op, left, right) => ({
    title: `${op} doesn’t work between ${say(left!)} and ${say(right!)}`,
    detail: 'Both sides need to be the same kind of thing. Use int() to make a number, or str() to make text.',
  })],
  [/^TypeError: '(.+?)' not supported between instances of '(.+?)' and '(.+?)'/, (op, left, right) => ({
    title: `${op} can’t compare ${say(left!)} with ${say(right!)}`,
    detail: 'If the value came from input(), it’s text. Turn it into a number with int().',
  })],
  [/^TypeError: (\w+)\(\) missing (\d+) required positional arguments?: (.+)/, (name, _count, missing) => ({
    title: `${name} needs more between its ( )`,
    detail: `It’s still waiting for ${missing}.`,
  })],
  [/^TypeError: (\w+)\(\) takes (.+?) positional arguments? but (\d+) (?:was|were) given/, (name, takes, given) => ({
    title: `${name} was given too much`,
    detail: `It takes ${takes}, but this line gives it ${given}.`,
  })],
  [/^TypeError: '(.+?)' object is not callable/, (type) => ({
    title: `( ) can’t be used on ${say(type)}`,
    detail: 'Only functions can be called with ( ). Check whether a box has the same name as a function.',
  })],
  [/^TypeError: '(.+?)' object is not subscriptable/, (type) => ({
    title: `[ ] can’t be used on ${say(type)}`,
    detail: 'Only lists, text and lookup tables have items to pick with [ ].',
  })],
  [/^TypeError: '(.+?)' object is not iterable/, (type) => ({
    title: `A loop can’t go through ${say(type)}`,
    detail: 'To repeat a number of times, use range(), like: for i in range(5):',
  })],
  [/^ValueError: invalid literal for int\(\) with base 10: (.*)/, (text) => ({
    title: `int() can’t turn ${text} into a whole number`,
    detail: 'int() only understands digits, like "42".',
  })],
  [/^ValueError: could not convert string to float: (.*)/, (text) => ({
    title: `float() can’t turn ${text} into a number`,
    detail: 'float() only understands numbers, like "4.2".',
  })],
  [/^IndexError: (list|string|tuple)/, (type) => ({
    title: `There’s no item at that position in the ${type === 'string' ? 'text' : type}`,
    detail: 'Counting starts at 0, so the last item is at the length minus 1.',
  })],
  [/^KeyError: (.*)/, (key) => ({
    title: `${key} isn’t in the lookup table`,
    detail: 'Check the spelling, or test for it first with “in”.',
  })],
  [/^ZeroDivisionError/, () => ({
    title: 'A number can’t be divided by 0',
    detail: 'Use an if to check that the bottom number isn’t 0 first.',
  })],
  [/^AttributeError: '(.+?)' object has no attribute '(.+?)'/, (type, name) => ({
    title: `.${name} doesn’t work on ${say(type!)}`,
    detail: 'Check the spelling after the dot, and what kind of thing comes before it.',
  })],
  [/^ModuleNotFoundError: No module named '(.+?)'/, (name) => ({
    title: `There’s no toolkit called ${name} here`,
    detail: 'Check the spelling. Toolkits that come with Python, like random and math, work here.',
  })],
  [/^RecursionError/, () => ({
    title: 'This function keeps calling itself',
    detail: 'It needs an if that returns without calling itself again.',
  })],
  [/^(?:IndentationError|TabError): (.*)/, (message) => ({
    title: 'The spaces at the start of this line don’t fit',
    detail: `Lines in the same block line up, 4 spaces in from the line that opens it. Python says: ${message}.`,
  })],
  [/^SyntaxError: (.*)/, (message) => ({
    title: 'Python can’t read this line',
    detail: `Python says: ${message}. The mistake can also be at the end of the line above.`,
  })],
]

export function friendlyError({ type, message }: Pick<ProgramError, 'type' | 'message'>): FriendlyError {
  const full = `${type}: ${message}`
  for (const [pattern, describe] of rules) {
    const match = pattern.exec(full)
    if (match) return describe(...match.slice(1))
  }
  return { title: `Python stopped here with a ${type}`, detail: message || 'It gave no other details.' }
}
