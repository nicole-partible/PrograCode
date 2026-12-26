import { describe, expect, it } from 'vitest'
import { applyEdits } from '../../lib/problems'
import { check } from './checks'
import { examples } from './examples'
import { explain } from './explain'

const titles = (source: string) => check(source).map((problem) => problem.title)

describe('mistakes with a fix', () => {
  it.each([
    // Code that can't be read
    ['let name = "Ana', 'This text never ends', 'let name = "Ana"'],
    ['console.log("hi);', 'This text never ends', 'console.log("hi");'],
    ['console.log("hi"', 'This ( is never closed', 'console.log("hi")'],
    ['let x = 2;\nif (x > 1 {\n  x++;\n}', 'This ( is never closed', 'let x = 2;\nif (x > 1) {\n  x++;\n}'],
    ['let x = 2;\nif (x > 1) {\n  x++;\nconsole.log(x);', 'This { is never closed', 'let x = 2;\nif (x > 1) {\n  x++;\n}\nconsole.log(x);'],
    ['console.log("hi"));', 'This ) has no partner', 'console.log("hi");'],
    ['let a = [1, 2);', 'This ) has no partner', 'let a = [1, 2];'],
    ['console.log(“hi”);', 'These are the wrong kind of quotes', 'console.log("hi");'],
    ['let x = 5;\nif (x > 9) {\n} elif (x > 3) {\n}', 'JavaScript writes this as else if', 'let x = 5;\nif (x > 9) {\n} else if (x > 3) {\n}'],
    ['let x = 5;\nif x > 3 {\n  x++;\n}', 'if needs round brackets', 'let x = 5;\nif (x > 3) {\n  x++;\n}'],
    ['let x = 5;\nif (x > 9) {\n} else (x > 3) {\n}', 'else doesn’t take a condition', 'let x = 5;\nif (x > 9) {\n} else if (x > 3) {\n}'],
    ['def add(a, b) {\n  return a + b;\n}', 'JavaScript makes commands with function', 'function add(a, b) {\n  return a + b;\n}'],
    ['function hi {\n  console.log("hi");\n}', 'hi needs ( ) after its name', 'function hi() {\n  console.log("hi");\n}'],
    ['for (let i = 0, i < 3, i++) {\n  console.log(i);\n}', 'This for loop needs two ; inside', 'for (let i = 0; i < 3; i++) {\n  console.log(i);\n}'],
    ['for (const n : [1]) {\n  console.log(n);\n}', 'JavaScript uses “of” here', 'for (const n of [1]) {\n  console.log(n);\n}'],
    ['int age = 5;', 'JavaScript makes every box with let', 'let age = 5;'],
    ['String name = "Ana";', 'JavaScript makes every box with let', 'let name = "Ana";'],
    ['let age 5;', 'The = is missing', 'let age = 5;'],
    ['let my name = "Ana";', 'A name can’t have a space in it', 'let myName = "Ana";'],
    ['const total;', 'const needs its value straight away', 'let total;'],
    ['let a = true, b = false;\nif (a and b) {\n  a = b;\n}', 'JavaScript writes “and” as &&', 'let a = true, b = false;\nif (a && b) {\n  a = b;\n}'],
    ['let a = true;\nif (not a) {\n  a = false;\n}', 'JavaScript writes “not” as !', 'let a = true;\nif (!a) {\n  a = false;\n}'],
    ['print "hi";', 'console.log needs round brackets', 'console.log("hi");'],
    ['console.log "hi"', 'console.log needs round brackets', 'console.log("hi")'],
    ['let x = 1;\nlet x = 2;', 'There’s already a box called x', 'let x = 1;\nx = 2;'],
    // Code that can be read, but goes wrong
    ['let score = 5;\nconsole.log(scroe);', 'Did you mean score?', 'let score = 5;\nconsole.log(score);'],
    ['consol.log(1);', 'Did you mean console?', 'console.log(1);'],
    ['console.lgo(1);', 'Did you mean log?', 'console.log(1);'],
    ['Console.log(1);', 'JavaScript shows things with console.log', 'console.log(1);'],
    ['System.out.println("hi");', 'JavaScript shows things with console.log', 'console.log("hi");'],
    ['print("hi");', 'JavaScript shows things with console.log', 'console.log("hi");'],
    ['let a = input("Age?");\nconsole.log(a);', 'JavaScript asks with prompt', 'let a = prompt("Age?");\nconsole.log(a);'],
    ['let xs = [1];\nconsole.log(len(xs));', 'JavaScript asks for the length another way', 'let xs = [1];\nconsole.log(xs.length);'],
    ['let ok = True;\nconsole.log(ok);', 'JavaScript spells this true', 'let ok = true;\nconsole.log(ok);'],
    ['total = 5;\nconsole.log(total);', 'Make total with let first', 'let total = 5;\nconsole.log(total);'],
    ['const x = 1;\nx = 2;\nconsole.log(x);', 'x can’t be changed', 'let x = 1;\nx = 2;\nconsole.log(x);'],
    ['const n = 1;\nn++;', 'n can’t be changed', 'let n = 1;\nn++;'],
    ['let x = 1;\nif (x = 2) {\n  x++;\n}', 'Use === to compare', 'let x = 1;\nif (x === 2) {\n  x++;\n}'],
    ['let x = 1;\nx == 2;', 'This compares, but doesn’t store anything', 'let x = 1;\nx = 2;'],
    ['let x = 1;\nif (x > 2); {\n  x++;\n}', 'This ; ends the if too early', 'let x = 1;\nif (x > 2) {\n  x++;\n}'],
    ['const age = prompt("Age?");\nconsole.log(age + 1);', 'This joins text, it doesn’t add', 'const age = prompt("Age?");\nconsole.log(Number(age) + 1);'],
    ['const age = prompt("Age?");\nif (age === 5) {\n  console.log("five");\n}', 'These can never be the same', 'const age = prompt("Age?");\nif (Number(age) === 5) {\n  console.log("five");\n}'],
    ['let x = 5;\nconsole.log(1 < x < 9);', 'Compare one pair at a time', 'let x = 5;\nconsole.log(1 < x && x < 9);'],
    ['const s = "hi";\nconsole.log(s.length());', 'length doesn’t take ( )', 'const s = "hi";\nconsole.log(s.length);'],
    ['const xs = [1];\nconsole.log(xs.size());', 'Here the length is .length', 'const xs = [1];\nconsole.log(xs.length);'],
    ['const xs = [1];\nxs.append(2);', 'Did you mean push?', 'const xs = [1];\nxs.push(2);'],
    ['const s = "hi";\nconsole.log(s.toUppercase());', 'Did you mean toUpperCase?', 'const s = "hi";\nconsole.log(s.toUpperCase());'],
    ['const s = "hi";\nconst t = s.toUpperCase;\nconsole.log(t);', 'toUpperCase needs ( ) after it', 'const s = "hi";\nconst t = s.toUpperCase();\nconsole.log(t);'],
    ['class Dog {}\nconst d = Dog();\nconsole.log(d);', 'Making a Dog needs the word new', 'class Dog {}\nconst d = new Dog();\nconsole.log(d);'],
    ['function add(a, b) {\n  a + b;\n}\nadd(1, 2);', 'This answer never leaves the function', 'function add(a, b) {\n  return a + b;\n}\nadd(1, 2);'],
    ['const xs = [1];\nfor (let i = 0; i <= xs.length; i++) {\n  console.log(xs[i]);\n}', 'This loop goes one step too far', 'const xs = [1];\nfor (let i = 0; i < xs.length; i++) {\n  console.log(xs[i]);\n}'],
  ])('%j', (broken, title, fixed) => {
    expect(titles(broken)).toContain(title)
    let source = broken
    for (let round = 0; round < 6; round++) {
      const fix = check(source).find((problem) => problem.fix)?.fix
      if (!fix) break
      source = applyEdits(source, fix.edits)
    }
    expect(source).toBe(fixed)
    expect(check(source)).toEqual([])
  })
})

describe('mistakes to explain', () => {
  it.each([
    ['const x = 1;\nif (x = 2) {\n}', 'Use === to compare'],
    ['console.log(total);', 'JavaScript doesn’t know total'],
    ['console.log(x);\nlet x = 1;', 'x isn’t made until further down'],
    ['document.write("hi");', 'There’s no web page here'],
    ['return 5;', 'return only works inside a function'],
    ['break;', 'break only works inside a loop'],
    ['import fs from "fs";', 'PrograCode can’t bring in other files'],
    ['let 2fast = 1;', 'A name can’t start with a number'],
    ['let class = 1;', 'class is a word JavaScript already uses'],
    ['const xs = [1 2];', 'Something is missing between these'],
    ['const xs = [1, 2;', 'This [ is never closed'],
    ['let x = 5 +;', 'JavaScript can’t read this part'],
    ['let x = 1;\nelse {\n}', 'This else has no if before it'],
    ['5 = 3;', 'This can’t be on the left of ='],
    ['function add(a, b) {\n  return a + b;\n}\nadd(1);', 'add needs 2 values'],
    ['const hi = () => 1;\nhi(3);', 'hi doesn’t take anything between its ( )'],
  ])('%j', (source, title) => {
    expect(titles(source)).toEqual([title])
  })
})

describe('says nothing about code that’s right', () => {
  it.each([
    ...examples.map(({ code }) => code),
    'const f = (a, b = 1, ...rest) => a + b + rest.length;\nconsole.log(f(1), f(1, 2, 3));',
    'function a() {\n  return b();\n}\nconst b = () => 1;\nconsole.log(a());',
    'const { name, age = 3, ...others } = { name: "x" };\nconsole.log(name, age, others);\nconst [p, , q] = [1, 2, 3];\nconsole.log(p, q);',
    'class A {\n  #n = 1;\n  static made = 0;\n  get n() {\n    return this.#n;\n  }\n}\nclass B extends A {\n  constructor() {\n    super();\n    A.made++;\n  }\n}\nconsole.log(new B().n);',
    'try {\n  throw new Error("x");\n} catch ({ message }) {\n  console.log(message);\n}',
    'outer: for (const a of [1]) {\n  for (const b of [2]) {\n    if (a < b) continue outer;\n  }\n}',
    'const s = `a ${[1].map((n) => `${n}`)} b`;\nconsole.log(s, /a[/]b/.test(s), 4 / 2 / 1);',
    'const first = prompt("First?");\nconst last = prompt("Last?");\nconsole.log(first + " " + last, first + last);',
    'let n = 0;\nconst id = setInterval(() => {\n  n++;\n  if (n > 2) clearInterval(id);\n}, 10);',
    'const xs = [1, 2]\n  .map((n) => n * 2)\n  .filter((n) => n > 2)\nconsole.log(\n  xs,\n  xs.length,\n)',
    'const thing = {\n  a: 1,\n  go() {\n    return this.a;\n  },\n};\nfor (const key in thing) console.log(key, thing[key]);\nthing.b = 2;\nconsole.log(thing.b, typeof nothing);',
    'const isEven = function even(n) {\n  return n === 0 || !even(n - 1);\n};\nconsole.log(isEven(4));',
    'let x;\nx = 5;\nx = "now text";\nconsole.log(x.length, x === 5);',
    'const m = new Map();\nm.set("a", 1);\nconsole.log(m.size, m.get("a"));',
    'async function go() {\n  await null;\n}\ngo().then(() => console.log("done"));',
    'var i = 1;\nvar i = 2;\nconsole.log(i);',
    'const f = function () {\n  return arguments.length;\n};\nconsole.log(f(1, 2));',
  ])('%j', (source) => {
    expect(check(source)).toEqual([])
  })
})

// Every third cut is checked. Four tests share them, so none takes too long.
it.each([0, 1, 2, 3])('never fails on half-typed code, part %i', (part) => {
  const source = `${examples.map(({ code }) => code).join('\n')}\nclass A { b() { return \`x\${1}\` } }\nswitch (1) { case 1: break }\nconst f = ({ a }) => a?.b ?? /x/g`
  for (let end = part * 3; end <= source.length; end += 12) {
    expect(() => check(source.slice(0, end))).not.toThrow()
    expect(() => explain(source.slice(0, end))).not.toThrow()
  }
})
