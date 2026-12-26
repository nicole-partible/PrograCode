import { format, inspect as real } from 'node:util'
import { describe, expect, it } from 'vitest'
import { inspect, logLine } from './inspect'

class Dog {
  name = 'Rex'
  age = 3
}
class Empty {}
class Puppy extends Dog {
  toy = null
}
const loop: Record<string, unknown> = { a: 1 }
loop.self = loop
const loops: unknown[] = [1]
loops.push(loops)
const numbers = (count: number, by = 1) => Array.from({ length: count }, (_, index) => index * by)

describe('shows values the way Node does', () => {
  it.each([
    [1], [-0], [1.5], [NaN], ['a'], ["it's"], ['say "it\'s"'], ['a\nb'], [true], [null], [undefined], [10n], [Symbol('x')],
    [[]], [{}], [[1, 2, 3]], [['a', 'b']], [{ a: 1, 'b c': 'x', 3: null }], [[[1, [2, [3, [4]]]]]], [{ a: { b: { c: { d: 1 } } } }],
    [numbers(6)], [numbers(7)], [numbers(30)], [numbers(30, 37)], [numbers(101)], [numbers(250)], [numbers(9, 1234567)],
    [['apple', 'banana', 'cherry', 'date', 'elderberry', 'fig', 'grape', 'honeydew']],
    [['a', 'bb', 'ccc', 'dddd', 'eeeee', 'ffffff', 'ggggggg']],
    [[1, 'a', true, null, undefined, 2, 3, 4]],
    [Array(3)], [[1, , 3]], // eslint-disable-line no-sparse-arrays
    [new Dog()], [new Empty()], [new Puppy()], [[new Dog(), new Dog()]], [Dog], [Puppy], [() => 1], [function add() {}], [[Math.max]], [async () => 1],
    [new Map([['a', 1], ['b', 2]])], [new Map()], [new Set([1, 'x'])], [new Map([[{ a: 1 }, [1, 2]]])],
    [new Date(0)], [/a+/g], [loop], [loops], [Object.create(null)],
    [{ people: [{ name: 'Ana', age: 9 }, { name: 'Ben', age: 12 }], count: 2 }],
    [{ people: [{ name: 'Ana', age: 9, city: 'Manila' }, { name: 'Ben', age: 12, city: 'Cebu' }], total: 1234567 }],
    [{ firstName: 'Maria', lastName: 'Santos', city: 'Quezon City', favouriteFood: 'mango', pets: 2 }],
    [{ f() {}, get g() { return 1 }, n: [undefined, -0] }],
    [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], [Array.from({ length: 8 }, () => [1, 2])], [[['a', 1], ['b', 2]]],
    [{ text: 'a long piece of text that goes on and on, right past the edge of the line, for a while' }],
  ] as unknown[][])('%#', (value) => {
    expect(inspect(value)).toBe(real(value))
  })

  it.each([
    [['Total:', 25]], [['a', 'b', [1, 'x'], { a: 'y' }]], [[1, 'a']], [[]], [['%s is %d', 'Ana', 9, 'extra']], [['100%', 5]], [['%i %f %j %%', '4.7', '2.5', { a: 1 }]], [['%s']], [['%s', { a: 1 }]],
  ] as unknown[][][])('logs %j', (values) => {
    expect(logLine(values)).toBe(format(...values))
  })
})
