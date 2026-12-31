import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'
import initSqlJs from 'sql.js'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { languageById, languages } from '../languages'
import { dialects } from '../languages/clike/dialects'
import { runProgram as runCLike } from '../languages/clike/run'
import { runProgram as runJavaScript } from '../languages/javascript/run'
import { runProgram as runSql } from '../languages/sql/run'
import type { LanguageId } from '../languages/types'
import type { Limits } from '../runner/recorder'
import type { RunResult } from '../runner/types'
import { draw, words } from './checks'
import { readProgram } from './program'
import { tryOut } from './trial'

// Drawing everything takes a while on a slow computer.
vi.setConfig({ testTimeout: 30_000 })

const SQL = await initSqlJs()
let python: (source: string, inputs: string, seed: number, limits: string) => string

beforeAll(async () => {
  const pyodide = await loadPyodide()
  pyodide.runPython(readFileSync(fileURLToPath(new URL('../languages/python/tracer.py', import.meta.url)), 'utf8'))
  python = pyodide.globals.get('run')
}, 60_000)

/** What the background worker does. */
async function run(id: LanguageId, source: string, limits: Limits): Promise<RunResult> {
  if (id === 'python') return JSON.parse(python(source, '[]', 1, JSON.stringify(limits)))
  if (id === 'sql') return runSql(SQL, source, limits)
  return id === 'javascript' ? runJavaScript(source, [], 1, limits) : runCLike(source, dialects[id], [], 1, limits)
}

/** A program that has been tried out. Lines are counted from 1 here, as in the editor. */
async function open(id: LanguageId, code: string, now = code) {
  const language = languageById(id)
  const found = await tryOut(language, code.split('\n'), language.explain(code), (source, limits) => run(id, source, limits))
  const program = readProgram(language, now.split('\n'), language.explain(now), found)
  const line = (number: number) => program.draw(number - 1, false).line
  return { found, program, line, says: (number: number) => words(line(number)).join(' '), last: (number: number) => draw(line(number)).at(-1)! }
}

const main = (id: 'java' | 'c' | 'cpp', body: string) =>
  ({
    java: `import java.util.Scanner;\npublic class Main {\n  public static void main(String[] args) {\n${body}\n  }\n}`,
    c: `#include <stdio.h>\nint main() {\n${body}\n  return 0;\n}`,
    cpp: `#include <iostream>\nusing namespace std;\nint main() {\n${body}\n}`,
  })[id]

describe('a line that prints a name', () => {
  const asked: [LanguageId, code: string, line: number][] = [
    ['python', 'name = input("Your name? ")\nprint("Hi", name)', 2],
    ['javascript', 'const name = prompt("Your name?");\nconsole.log("Hi", name);', 2],
    ['java', main('java', '    Scanner in = new Scanner(System.in);\n    String name = in.nextLine();\n    System.out.println("Hi " + name);'), 6],
    ['c', main('c', '  char name[20];\n  scanf("%s", name);\n  printf("Hi %s\\n", name);'), 5],
    ['cpp', main('cpp', '  string name;\n  cin >> name;\n  cout << "Hi " << name << endl;'), 6],
    ['csharp', 'string name = Console.ReadLine();\nConsole.WriteLine($"Hi {name}");', 2],
  ]

  it.each(asked)('shows what it holds, even if someone has to type it first: %s', async (id, code, number) => {
    const { line, says, last } = await open(id, code)
    expect(line(number).inside('name')).toBe('"Ana"')
    expect(line(number).shown).toBe('Hi Ana\n')
    expect(says(number)).toContain('There’s a box called name. It holds "Ana".')
    expect(last(number)).toContain('Hi Ana')
    expect(last(number)).not.toContain('…')
  })

  const inCommand: [LanguageId, code: string, line: number, shows: string][] = [
    ['python', 'def greet(name):\n    print("Hi", name)', 2, 'Hi Ana\n'],
    ['javascript', 'function greet(name) {\n  console.log(`Hi ${name}`);\n}', 2, 'Hi Ana\n'],
    ['java', 'class Dog {\n  String name;\n  Dog(String name) { this.name = name; }\n  void bark() {\n    System.out.println(name + " says woof");\n  }\n}\nclass Main {\n  public static void main(String[] args) {\n  }\n}', 5, 'Ana says woof\n'],
    ['c', `#include <stdio.h>\nvoid greet(char name[]) {\n  printf("Hi %s\\n", name);\n}\n${main('c', '')}`, 3, 'Hi Ana\n'],
    ['cpp', '#include <iostream>\nusing namespace std;\nvoid greet(string name) {\n  cout << "Hi " << name << endl;\n}\nint main() {\n}', 4, 'Hi Ana\n'],
    ['csharp', 'class Dog {\n  public string Name;\n  public Dog(string name) { Name = name; }\n  public void Bark() {\n    Console.WriteLine($"{Name} says woof");\n  }\n}', 5, 'Ana says woof\n'],
  ]

  it.each(inCommand)('shows an example in a command that nothing runs yet: %s', async (id, code, number, shows) => {
    const { line, says } = await open(id, code)
    expect(line(number).shown).toBe(shows)
    expect(says(number)).toMatch(/\bSay (?:name|Name) holds "Ana"\./)
  })

  it.each([
    ['c', '#include <stdio.h>\nvoid older(int age) {\n  int next = age + 1;\n  printf("%d\\n", next);\n}'],
    ['cpp', '#include <iostream>\nvoid older(int age) {\n  int next = age + 1;\n  std::cout << next << std::endl;\n}'],
    ['java', 'public class Main {\n  static void older(int age) {\n    int next = age + 1;\n    System.out.println(next);\n  }\n}'],
  ] as [LanguageId, string][])('works before there’s a main: %s', async (id, code) => {
    const { found, line } = await open(id, code)
    expect(found!.skipped.size).toBe(0)
    expect(line(4).shown).toBe('13\n')
  })

  it('shows the first time round in a loop', async () => {
    const { says, last } = await open('python', 'pets = ["cat", "dog"]\nfor pet in pets:\n    print("A", pet)')
    expect(says(3)).toContain('The first time round, pet holds "cat".')
    expect(last(3)).toContain('A cat')
  })

  it('says so when there’s no box with that name', async () => {
    expect((await open('python', 'print("Hi", nobody)')).says(1)).toContain('There’s no box called nobody yet, so there’s nothing to show. Put nobody = "hello" on a line above this one.')
    expect((await open('javascript', 'console.log("Hi", nobody);')).says(1)).toContain('Put let nobody = "hello"; on a line above this one.')
    // These aren’t boxes, so none is missing.
    for (const code of ['print("nobody")', 'print(len("hi"))', 'print("a", sep="")', 'print([n for n in range(3)])']) expect((await open('python', code)).says(1)).not.toContain('no box')
  })

  it('still knows it while the learner types the next line', async () => {
    const code = 'name = input("Your name? ")\nprint("Hi", name)'
    expect((await open('python', code, `${code}\nprint("Bye", name)`)).says(3)).toContain('It holds "Ana".')
    expect((await open('python', code, `# mine\n${code}`)).line(3).shown).toBe('Hi Ana\n')
  })
})

it.each(languages.map(({ id }) => id))('knows what every example prints: %s', async (id) => {
  for (const { code } of languageById(id).examples) {
    const { found, program } = await open(id, code)
    expect(found!.skipped.size).toBe(0)
    for (const number of program.lines) {
      const { line } = program.draw(number, false)
      if (line.kind !== 'print' || line.shown === null) continue
      const shows = line.shown.trimEnd()
      const picture = draw(line).at(-1)!
      // Only something that’s too long for the screen is cut short.
      if (shows.length <= 14 && !shows.includes('\n')) expect(picture.replace(/<[^>]+>/g, '')).toContain(shows.split(' ')[0])
      expect(words(line).join(' ')).not.toContain('holds …')
    }
  }
})

describe('trying a program out', () => {
  it('leaves out a line that isn’t finished, and still knows the rest', async () => {
    const { found, line } = await open('python', 'age = 5\nif age >\nprint(age)')
    expect([...found!.skipped]).toEqual([1])
    expect(line(3).shown).toBe('5\n')
    for (const [id, code, number] of [
      ['javascript', 'let age = 5;\nif (age > ) {\n  age = 6;\n}\nconsole.log(age);', 5],
      ['csharp', 'int age = 5;\nint other = ;\nConsole.WriteLine(age);', 3],
    ] as const) expect((await open(id, code)).line(number).inside('age')).not.toBe('')
  })

  it.each([
    ['java', 'public class Main {\n  public static void main(String[] args) {\n    int age = 5 + 1; // }\n    if (age > 2) {\n      System.out.println(age);', 5],
    ['c', '#include <stdio.h>\nint main() {\n  int age = 5 + 1;\n  printf("} %d", age);', 4],
    ['cpp', '#include <iostream>\nclass Dog {\npublic:\n  int age = 5 + 1;\n  void show() {\n    std::cout << age;', 6],
    ['csharp', 'int age = 5 + 1;\nif (age > 2) {\n  Console.WriteLine(age);', 3],
    ['javascript', 'const pets = ["cat"];\npets.forEach((pet) => {\n  const age = 5 + 1;\n  console.log(age);', 4],
  ] as [LanguageId, string, number][])('closes what’s still open while someone types from the top: %s', async (id, code, number) => {
    const { found, line } = await open(id, code)
    expect(found!.skipped.size).toBe(0)
    expect(line(number).inside('age')).toBe('6')
    expect(line(number).shown).toContain('6')
  })

  it('doesn’t show what only a line that was left out can explain', async () => {
    const { found, line, last } = await open('javascript', 'function area(width) {\n  const res*ult = width * 2;\n  return result;\n}\nconst room = area(4);\nconsole.log(room + 1);')
    expect(found!.skipped.size).toBeGreaterThan(0)
    expect(line(6).shown).toBeNull()
    expect(last(6)).not.toContain('NaN')
    // When the whole program runs, that is what it shows.
    expect((await open('javascript', 'let a;\nconsole.log(a);')).line(2).shown).toBe('undefined\n')
  })

  it('types what the program is waiting for', async () => {
    const { line } = await open('python', 'pick = input("1 or 2? ")\nif pick == "2":\n    print("Two")\nsecret = 7\nguess = 0\nwhile guess != secret:\n    guess = int(input("Guess: "))\nprint("Yes!", guess)')
    expect(line(1).typed).toBe('2')
    expect(line(3).shown).toBe('Two\n')
    expect(line(8).shown).toBe('Yes! 7\n')
  })

  it('ends, whatever the program does', async () => {
    for (const [id, code] of [
      ['python', 'n = 1\nwhile True:\n    n += 1'],
      ['python', 'while True:\n    input()'],
      ['python', 'def again(n):\n    return again(n)\nagain(1)'],
      ['javascript', 'let n = 1;\nwhile (true) n++;'],
      ['c', main('c', '  while (1) { }')],
      ['python', Array.from({ length: 40 }, () => 'oops(').join('\n')],
    ] as const) await expect(open(id, code)).resolves.toBeDefined()
  })

  it('stops at once when the code has changed', async () => {
    const language = languageById('python')
    const old = vi.fn(async () => null)
    expect(await tryOut(language, ['x = 1'], language.explain('x = 1'), old)).toBeNull()
    expect(old).toHaveBeenCalledOnce()
    expect(await tryOut(language, ['', ' '], [], old)).toBeNull()
    expect(old).toHaveBeenCalledOnce()
  })
})
