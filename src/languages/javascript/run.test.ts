import { describe, expect, it } from 'vitest'
import { flatten, meaningFinder } from '../../lib/meaning'
import { narrate, textOf } from '../../lib/narrate'
import { explain } from './explain'
import { logLine } from './inspect'
import { runProgram } from './run'

const run = (source: string, answers: string[] = [], limits = {}) => runProgram(source, answers, 1, limits)

/** What the program does with nothing woven into it. */
function plain(source: string): string {
  let output = ''
  const log = (...values: unknown[]) => void (output += `${logLine(values)}\n`)
  new Function('console', source)({ log })
  return output
}

/** Each step as a short line: what kind, where, what it says, and what's in the boxes. */
async function story(source: string, answers: string[] = []) {
  const { steps } = await run(source, answers)
  const meaningOf = meaningFinder(explain(source))
  return steps.map((step) => {
    const { text, stages } = narrate(step, meaningOf(step), { yes: 'true', no: 'false' })
    const boxes = step.frames.map((frame) => `${frame.name ?? 'main'}(${frame.vars.map(([name, value]) => `${name}=${textOf(value)}`).join(' ')})`).join(' ')
    return `${step.line} ${text.map((part) => (typeof part === 'string' ? part : part.code)).join('')} | ${stages.join(' → ')} | ${boxes}`
  })
}

describe('programs do what they do for real', () => {
  it.each([
    ['let and const', 'let a = 1; const b = 2\na += b\nconsole.log(a, b, a / b, a % b, a ** 3, 0.1 + 0.2)'],
    ['no semicolons', 'let a = 1\nlet b = a\n++b\nconsole.log(a, b)\nif (a) b = 5\nelse b = 6\nconsole.log(b)'],
    ['one-line blocks', 'for (let i = 0; i < 3; i++) if (i === 1) continue; else console.log(i)\nlet n = 3\nwhile (n) n--\ndo n++; while (n < 5)\nconsole.log(n)'],
    ['loops', 'const out = []\nfor (const x of [1, 2, 3]) out.push(x)\nfor (const k in { a: 1, b: 2 }) out.push(k)\nfor (const [i, c] of [..."hi"].entries()) out.push(i + c)\nfor (let i = 0, j = 9; i < j; i += 2, j -= 2) out.push(i + ":" + j)\nvar i = 5\nfor (;;) { if (i-- < 2) break }\nout.push(i)\nconsole.log(out)'],
    ['labels', 'outer: for (let i = 0; i < 3; i++) {\n  for (let j = 0; j < 3; j++) {\n    if (j === 1) continue outer\n    if (i === 2) break outer\n    console.log(i, j)\n  }\n}\nblock: { console.log("in"); break block }'],
    ['closures in loops', 'const all = []\nfor (let i = 0; i < 3; i++) all.push(() => i)\nfor (var v = 0; v < 3; v++) all.push(() => v)\nconsole.log(all.map((f) => f()))'],
    ['functions', 'console.log(add(1, 2), twice(4), fact(5))\nfunction add(a, b = 10) { return a + b }\nfunction twice(n) {\n  return add(n, n)\n}\nfunction fact(n) { if (n <= 1) return 1; return n * fact(n - 1) }\nconsole.log(add(1), add.name, add.length, typeof add, (function () { return arguments.length })(1, 2))'],
    ['arrows', 'const double = (n) => n * 2\nconst make = (n) => ({ n })\nconst big = (n) => { if (n > 1) return true; return false }\nconsole.log(double(4), make(3), big(2), [1, 2, 3].map((n) => n * 2).filter((n) => n > 2), [3, 1, 2].sort((a, b) => a - b))'],
    ['callbacks', 'let total = 0;\n[1, 2, 3].forEach(function (n) { total += n })\n;[4].forEach((n) => { total += n })\nconsole.log(total, [1, 2].reduce((sum, n) => sum + n, 10))'],
    ['objects', 'const cat = { name: "Tom", say() { return this.name + "!" }, get loud() { return this.name.toUpperCase() }, ["a" + 1]: 2 }\ncat.age = 3\nconst { name, age: years, ...rest } = cat\nconsole.log(cat.say(), cat.loud, name, years, Object.keys(rest), cat?.dog?.name)'],
    ['classes', 'class Animal {\n  static count = 0\n  #secret = 1\n  constructor(name) { this.name = name; Animal.count++ }\n  speak() { return `${this.name} makes a sound ${this.#secret}` }\n}\nclass Dog extends Animal {\n  constructor(name) { super(name); this.kind = "dog" }\n  speak() { return super.speak() + " woof" }\n}\nconst rex = new Dog("Rex")\nconsole.log(rex.speak(), rex, Animal.count, rex instanceof Animal)'],
    ['errors', 'try { null.x } catch (e) { console.log(e.name) } finally { console.log("always") }\ntry { throw new Error("mine") } catch ({ message }) { console.log(message) }\ntry { undefined() } catch { console.log("caught") }\nfunction f() { try { return 1 } finally { console.log("bye") } }\nconsole.log(f())\ntry { const x = 1; x = 2 } catch (e) { console.log(e.message) }'],
    ['switch', 'function name(d) { switch (d) { case 1: return "one"; case 2: case 3: { const s = "few"; return s } default: return "many" } }\nconsole.log(name(1), name(2), name(3), name(9))\nswitch ("a") { case "a": console.log("a"); case "b": console.log("b"); break; case "c": console.log("c") }'],
    ['generators', 'function* count() { let n = 0; while (n < 3) yield n++ }\nconsole.log([...count()])\nfor (const n of count()) { if (n > 1) break; console.log(n) }'],
    ['text', 'const who = "Ana"\nconsole.log(`Hi ${who}, ${[1, 2].map((n) => `<${n}>`).join("")}`, "a-b".split("-"), "abc".at(-1), "x".padStart(3, "."), "5" * 2, "5" + 2)'],
    ['strict', '"use strict"\nlet ok = "no"\ntry { undeclared = 1 } catch (e) { ok = e.name }\nconsole.log(ok, (function () { return this })())'],
    ['stray names', 'count = 1\ncount++\nconsole.log(count)'],
    ['lists changed while looping', 'const xs = [1, 2]\nfor (const x of xs) { if (xs.length < 5) xs.push(x * 2) }\nconsole.log(xs)'],
    ['maps and sets', 'const m = new Map([["a", 1]])\nm.set("b", 2)\nfor (const [k, v] of m) console.log(k, v)\nconsole.log(new Set([1, 1, 2]).size, m)'],
    ['hoisting', 'console.log(typeof later, typeof fn)\nvar later = 1\nfunction fn() {}\n{ function inner() { return 7 } console.log(inner()) }'],
    ['comma and voids', 'let a = (1, 2), b\nconsole.log(a, b, void 0, a ? "y" : "n", !a, a && 3, b ?? 4)'],
  ])('%s', async (_, source) => {
    const result = await run(source)
    expect(result.error).toBeNull()
    expect(result.output).toBe(plain(source))
    expect(result.status).toBe('done')
  })

  it('waits its turn, without the waiting', async () => {
    const source = 'console.log("a")\nsetTimeout(() => console.log("late"), 5000)\nsetTimeout(function () { console.log("soon") }, 10)\nPromise.resolve().then(() => console.log("promise"))\nlet n = 0\nconst id = setInterval(() => { n++; console.log(n); if (n === 2) clearInterval(id) }, 1000)\nconsole.log("b")'
    expect((await run(source)).output).toBe('a\nb\npromise\nsoon\n1\n2\nlate\n')
  })

  it('understands async functions', async () => {
    const source = 'const wait = (ms) => new Promise((done) => setTimeout(done, ms))\nasync function main() {\n  console.log("start")\n  await wait(1000)\n  const x = await Promise.resolve(5)\n  console.log(x)\n  return "end"\n}\nmain().then(console.log)\nconsole.log("after")\nawait wait(5)\nconsole.log("last")'
    expect((await run(source)).output).toBe('start\nafter\nlast\n5\nend\n')
  })
})

describe('asking', () => {
  const source = 'const name = prompt("Name?")\nconst age = Number(prompt("Age? "))\nconsole.log(name, age + 1)'

  it('pauses for each answer, then finishes', async () => {
    expect(await run(source)).toMatchObject({ status: 'input', question: 'Name? ', output: 'Name? ' })
    expect(await run(source, ['Ana'])).toMatchObject({ status: 'input', question: 'Age? ' })
    const result = await run(source, ['Ana', '9'])
    expect(result).toMatchObject({ status: 'done', output: 'Name? Ana\nAge? 9\nAna 10\n' })
    expect(result.typed.map(([from, to]) => result.output.slice(from, to))).toEqual(['Ana', '9'])
  })

  it('can’t be caught by the program', async () => {
    expect(await run('try { prompt("Q") } catch { console.log("no") } finally { console.log("no") }')).toMatchObject({ status: 'input', output: 'Q ' })
  })

  it('gives the same random numbers each time it replays', async () => {
    const dice = 'console.log(Math.random(), Math.floor(Math.random() * 6))\nprompt()'
    expect((await run(dice)).output).toBe((await run(dice, ['a'])).output.replace('a\n', ''))
  })

  it('works with the usual ways to show and ask elsewhere', async () => {
    expect((await run('const prompt = require("prompt-sync")()\nconst a = prompt("A: ")\nalert(a)\nprocess.stdout.write("x")\nif (confirm("Sure?")) console.log("ok")', ['1', 'yes'])).output).toBe('A: 1\n1\nxSure? (yes or no) yes\nok\n')
  })
})

describe('what each step shows', () => {
  it('fills in values, rounds and boxes', async () => {
    const source = 'let total = 0\nfor (const n of [4, 7]) {\n  if (n > 5) {\n    total += n\n  }\n}\nfor (let i = 0; i < 2; i++) total++\nconsole.log(total)'
    expect(await story(source)).toMatchInlineSnapshot(`
      [
        "1 Make a box called total and put 0 in it. |  | main(total=0)",
        "2 Round 1. It’s now 4. |  | main(total=0 n=4)",
        "3 That isn’t true, so skip this block. | n > 5 → 4 > 5 → false | main(total=0)",
        "2 Round 2. It’s now 7. |  | main(total=0 n=7)",
        "3 That’s true, so go inside. | n > 5 → 7 > 5 → true | main(total=0 n=7)",
        "4 Add n to total. | total + n → 0 + 7 → 7 | main(total=7)",
        "2 Nothing left to go through, so the loop ends. |  | main(total=7 i=0)",
        "7 Round 1. i is now 0. | i < 2 → 0 < 2 → true | main(total=7 i=0)",
        "7 Add 1 to total. | total + 1 → 7 + 1 → 8 | main(total=8 i=1)",
        "7 Round 2. i is now 1. | i < 2 → 1 < 2 → true | main(total=8 i=1)",
        "7 Add 1 to total. | total + 1 → 8 + 1 → 9 | main(total=9 i=2)",
        "7 That’s no longer true, so the loop ends. | i < 2 → 2 < 2 → false | main(total=9)",
        "8 Show total. | total → 9 | main(total=9)",
      ]
    `)
  })

  it('goes into functions and back', async () => {
    const source = 'function area(width, height) {\n  const result = width * height\n  return result\n}\nconst double = (n) => n * 2\nconst room = area(4, double(3))\nconsole.log(room)'
    expect(await story(source)).toMatchInlineSnapshot(`
      [
        "5 Teach JavaScript a new command called double, which is given n. It waits until it’s called. It hands back n * 2. |  | main()",
        "6 Make a box called room that always keeps the same value, and put the answer from area(4, double(3)) in it. |  | main() double(n=3)",
        "5 double starts, with n = 3. |  | main() double(n=3)",
        "5 double hands back 6. | n * 2 → 3 * 2 → 6 | main() area(width=4 height=6)",
        "1 area starts, with width = 4, height = 6. |  | main() area(width=4 height=6)",
        "2 Make a box called result that always keeps the same value, and put width * height in it. | width * height → 4 * 6 → 24 | main() area(width=4 height=6 result=24)",
        "3 Hand back result and leave the function. | result → 24 | main() area(width=4 height=6 result=24)",
        "3 area hands back 24. |  | main(room=24)",
        "7 Show room. | room → 24 | main(room=24)",
      ]
    `)
  })

  it('shows the parts of a thing inside its own commands', async () => {
    const source = 'class Dog {\n  constructor(name) {\n    this.name = name\n  }\n  bark() {\n    return this.name + "!"\n  }\n}\nconst rex = new Dog("Rex")\nconst noise = rex.bark()'
    expect(await story(source)).toMatchInlineSnapshot(`
      [
        "9 Make a box called rex and put a new Dog, made with "Rex" in it. You can change what’s inside, but not swap it. |  | main() Dog(name="Rex")",
        "2 Dog starts, with name = "Rex". |  | main() Dog(name="Rex")",
        "3 Set this.name to name. | name → "Rex" | main() Dog(this.name="Rex" name="Rex")",
        "3 Dog is finished. |  | main(rex=Dog)",
        "10 Make a box called noise that always keeps the same value, and put the answer from rex.bark() in it. |  | main(rex=Dog) bark(this.name="Rex")",
        "5 bark starts, with this.name = "Rex". |  | main(rex=Dog) bark(this.name="Rex")",
        "6 Hand back this.name joined to "!" and leave the function. | this.name + "!" → "Rex" + "!" | main(rex=Dog) bark(this.name="Rex")",
        "6 bark hands back "Rex!". |  | main(rex=Dog noise="Rex!")",
      ]
    `)
  })
})

describe('programs that go wrong', () => {
  it('stops an endless loop, even one that catches everything', async () => {
    const result = await run('while (true) { try { let x = 1 } catch {} }', [], { steps: 50, seconds: 0.5 })
    expect(result).toMatchObject({ status: 'stopped', reason: 'time', truncated: true })
    expect(result.steps).toHaveLength(50)
    expect(await run('for (;;);', [], { seconds: 0.3 })).toMatchObject({ status: 'stopped', reason: 'time' })
    expect(await run('while (true) console.log("hihihihihihihihihihihihihihihihihihihihihi")')).toMatchObject({ status: 'stopped', reason: 'output' })
  })

  it('finishes a long program but only keeps the first steps', async () => {
    const result = await run('let t = 0\nfor (let i = 0; i < 5000; i++) t += i\nconsole.log(t)', [], { steps: 100 })
    expect(result).toMatchObject({ status: 'done', truncated: true, output: '12497500\n' })
    expect(result.steps).toHaveLength(100)
  })

  it('survives a function that calls itself forever', async () => {
    const result = await run('function f(n) { return f(n + 1) }\nf(0)')
    expect(result).toMatchObject({ status: 'error', error: { type: 'RangeError' } })
    expect((await run('console.log(1)')).output).toBe('1\n')
  })

  it('keeps the boxes from where it went wrong', async () => {
    const result = await run('function f(a) {\n  const b = a.x.y\n}\nf({})')
    expect(result.error).toMatchObject({ type: 'TypeError', line: 2 })
    expect(result.steps.at(-1)!.frames.map((frame) => [frame.name, frame.vars.map(([name]) => name)])).toEqual([[null, []], ['f', ['a']]])
  })

  it('notices problems in async functions nobody waits for', async () => {
    const problems: unknown[] = []
    const listen = (reason: unknown) => void problems.push(reason)
    process.on('unhandledRejection', listen)
    await run('async function f() { await null; oops() }\nf()')
    process.off('unhandledRejection', listen)
    expect(String(problems[0])).toBe('ReferenceError: oops is not defined')
  })

  it('leaves nothing behind for the next run', async () => {
    await run('leftover = 1; globalThis.other = 2')
    expect((await run('console.log(typeof leftover, typeof other)')).output).toBe('undefined undefined\n')
  })

  it('gives each step a meaning', async () => {
    const source = 'let i = 0\ndo {\n  i++\n} while (i < 2)\nswitch (i) {\n  case 2:\n    console.log("two")\n    break\n}\ntry {\n  throw new Error("x")\n} catch (e) {\n  i = 0\n}'
    const found = meaningFinder(explain(source))
    const lines = flatten(explain(source)).map((meaning) => meaning.line)
    for (const step of (await run(source)).steps) {
      expect(lines).toContain(step.line)
      expect(found(step)!.line).toBe(step.line)
    }
  })
})
