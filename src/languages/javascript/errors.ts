import type { ProgramError } from '../../runner/types'
import type { FriendlyError } from '../types'

type Rule = [RegExp, (...parts: string[]) => FriendlyError]

/** Matched against "ErrorType: message", first hit wins. Browsers word these differently, so some have more than one pattern. */
const rules: Rule[] = [
  [/^ReferenceError: (?:Cannot access '(.+?)' before initialization|can't access lexical declaration '(.+?)')/, (a, b) => ({
    title: `${a ?? b} isn’t made until further down`,
    detail: 'JavaScript runs from top to bottom, so make the box on a line above this one.',
  })],
  [/^ReferenceError: (?:(document|window|localStorage|fetch|location|navigator) is not defined|Can't find variable: (document|window|localStorage|fetch|location|navigator)$)/, (a, b) => ({
    title: 'There’s no web page here',
    detail: `${a ?? b} belongs to a web page, and PrograCode runs JavaScript on its own. Use console.log to show things.`,
  })],
  [/^ReferenceError: (?:(\S+) is not defined|Can't find variable: (\S+))/, (a, b) => ({
    title: `JavaScript doesn’t know ${a ?? b} yet`,
    detail: `Make ${a ?? b} with let on a line that runs before this one, or check the spelling.`,
  })],
  [/^TypeError: (?:Assignment to constant variable|invalid assignment to const|Attempted to assign to readonly property)/, () => ({
    title: 'A const box can’t be changed',
    detail: 'const always keeps its first value. Use let for a box that changes.',
  })],
  [/^TypeError: Cannot (?:read|set) properties of (undefined|null) \((?:reading|setting) '(.+?)'\)/, (nothing, part) => ({
    title: `There’s nothing here to get .${part} from`,
    detail: `What comes before the dot is ${nothing}. Check that it was given a value, and that a list has something at that position.`,
  })],
  [/^TypeError: (?:can't access property|undefined is not an object|null is not an object|\S+ is (?:undefined|null)$)/, () => ({
    title: 'There’s nothing here to use',
    detail: 'What comes before the dot or [ ] is empty. Check that it was given a value first.',
  })],
  [/^TypeError: (.+?)\.(\w+) is not a function/, (owner, name) => ({
    title: `.${name} doesn’t work on ${owner}`,
    detail: 'Check the spelling after the dot, and what kind of thing comes before it.',
  })],
  [/^TypeError: (.+?) is not a function/, (name) => ({
    title: `( ) can’t be used on ${name}`,
    detail: `${name} isn’t a function. Check whether a box has the same name as one.`,
  })],
  [/^TypeError: (.+?) is not iterable/, (name) => ({
    title: `A for…of loop can’t go through ${name}`,
    detail: 'It works on lists and text. To repeat a number of times, use for (let i = 0; i < 5; i++).',
  })],
  [/^TypeError: Class constructor (\w+) cannot be invoked without 'new'/, (name) => ({ title: `Making a ${name} needs the word new`, detail: `new ${name}( ) makes a fresh one.` })],
  [/^RangeError: (?:Maximum call stack size exceeded|too much recursion)/, () => ({
    title: 'This function keeps calling itself',
    detail: 'It needs an if that returns without calling itself again.',
  })],
  [/^InternalError: too much recursion/, () => ({ title: 'This function keeps calling itself', detail: 'It needs an if that returns without calling itself again.' })],
  [/^RangeError: Invalid array length/, () => ({ title: 'A list can’t have that many things in it', detail: 'Its length has to be a whole number, 0 or more.' })],
  [/^SyntaxError: (?:Unexpected token|Expected property name|JSON)/, () => ({ title: 'This text isn’t written the way JSON needs', detail: 'JSON needs double quotes around names and text, and no comma after the last thing.' })],
  [/^Error: Cannot find module '(.+?)'/, (name) => ({ title: `There’s no toolkit called ${name} here`, detail: 'PrograCode runs one program on its own, without anything to install.' })],
  [/^SyntaxError: (.*)/, (message) => ({ title: 'JavaScript can’t read this line', detail: `JavaScript says: ${message}.` })],
  [/^Thrown: ([\s\S]*)/, (value) => ({ title: 'The program threw something and nothing caught it', detail: `It threw ${value}. A try and catch around this line would let the program carry on.` })],
]

export function friendlyError({ type, message }: Pick<ProgramError, 'type' | 'message'>): FriendlyError {
  const full = `${type}: ${message}`
  for (const [pattern, describe] of rules) {
    const match = pattern.exec(full)
    if (match) return describe(...match.slice(1))
  }
  return { title: `JavaScript stopped here with ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type}`, detail: message ? `It says: ${message}${/[.!?]$/.test(message) ? '' : '.'}` : 'It gave no other details.' }
}
