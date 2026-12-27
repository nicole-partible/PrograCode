import { describe, expect, it } from 'vitest'
import { conceptsByLine, flatten, type Meaning } from '../../lib/meaning'
import { explain as explainScript } from '../javascript/explain'
import { type Dialect, dialects } from './dialects'
import { explainWith } from './explain'

type Id = Dialect['id'] | 'javascript'
const explain = (id: Id, source: string) => (id === 'javascript' ? explainScript(source) : explainWith(dialects[id])(source))
const say = (meaning: Meaning) => meaning.text.map((seg) => (typeof seg === 'string' ? seg : `\`${seg.code}\``)).join('')
const sayAll = (id: Id, source: string) => flatten(explain(id, source)).map(say)

describe('explaining single lines', () => {
  it.each([
    ['java', 'int total = 0;', 'Make a box for whole numbers called `total`, and put `0` in it.'],
    ['java', 'String name = "Ana";', 'Make a box for text called `name`, and put `"Ana"` in it.'],
    ['javascript', 'let total = 0;', 'Make a box called `total` and put `0` in it.'],
    ['javascript', 'const pi = 3.14;', 'Make a box called `pi` that always keeps the same value, and put `3.14` in it.'],
    ['c', 'int x;', 'Make a box for whole numbers called `x`. Nothing is in it yet.'],
    ['c', 'int x;\nx = 5;', 'Put `5` in `x`.'],
    ['c', 'int nums[5];', 'Make a row of `5` empty boxes called `nums`.'],
    ['c', 'char name[20];', 'Make a box for text called `name`, with room for `20` letters.'],
    ['c', 'int *p = &x;', 'Make `p` point to `x`.'],
    ['c', '*p = 7;', 'Put `7` in the box that `p` points to.'],
    ['java', 'int a = 2, b;', 'Make 2 boxes: `a` holds `2` and `b` is empty.'],
    ['java', 'x = 1;\nx = 2;', 'Replace what’s in `x` with `2`.'],
    ['java', 'total = total + 5;', 'Work out `total + 5`, then put the answer back in `total`.'],
    ['java', 'i++;', 'Add `1` to `i`.'],
    ['csharp', 'lives--;', 'Take `1` away from `lives`.'],
    ['java', 'int[] nums = {1, 2, 3};', 'Make a box called `nums` and put a list of 3 things in it.'],
    ['java', 'int[] nums = new int[5];', 'Make a box called `nums` and put a row of `5` boxes in it.'],
    ['java', 'ArrayList<Integer> nums = new ArrayList<>();', 'Make a box called `nums` and put an empty list in it.'],
    ['cpp', 'vector<int> nums;', 'Make an empty list called `nums`.'],
    ['csharp', 'var ages = new Dictionary<string, int> { ["Ana"] = 9 };', 'Make a box called `ages` and put a lookup table with 1 entry in it.'],
    ['java', 'Dog rex = new Dog("Rex");', 'Make a box called `rex` and put a new `Dog`, made with `"Rex"` in it.'],
    ['java', 'nums.add(4);', 'Add `4` to the end of `nums`.'],
    ['java', 'ages.put("Ana", 9);', 'Store `9` under `"Ana"` in `ages`.'],
    ['cpp', 'nums.push_back(4);', 'Add `4` to the end of `nums`.'],
    ['javascript', 'nums.push(4);', 'Add `4` to the end of `nums`.'],
    ['javascript', 'ages["Ben"] = 7;', 'Set `ages["Ben"]` to `7`.'],
    ['java', 'System.out.println("Total: " + total);', 'Show `"Total: "` joined to `total`.'],
    ['java', 'String s = ("a" + b);', 'Make a box for text called `s`, and put `"a"` joined to `b` in it.'],
    ['csharp', 'Console.WriteLine("a" + ("b" + c));', 'Show `"a"` joined to `"b"` joined to `c`.'],
    ['javascript', 'console.log((a + b) + " points");', 'Show `a + b` joined to `" points"`.'],
    ['c', '#include <stdio.h>', 'Bring in the `stdio.h` toolkit so you can use it.'],
    ['c', '#define MAX 5', 'An instruction for the compiler: `#define MAX 5`.'],
    ['java', 'System.out.print(x);', 'Show `x`, and stay on the same line.'],
    ['java', 'System.out.println();', 'Show an empty line.'],
    ['c', 'printf("%d and %d\\n", a, b);', 'Show `"%d and %d\\n"`, with `a` and `b` filled in.'],
    ['cpp', 'cout << "Hi " << name << endl;', 'Show `"Hi "`, then `name`.'],
    ['cpp', 'std::cout << nums.size() << "\\n";', 'Show the length of `nums`, then `"\\n"`.'],
    ['csharp', 'Console.WriteLine($"Hi {name}");', 'Show `$"Hi {name}"`.'],
    ['javascript', 'console.log("Hi", name);', 'Show `"Hi"`, then `name`.'],
    ['javascript', 'const name = prompt("Your name?");', 'Ask `"Your name?"` and keep the answer in `name`.'],
    ['javascript', 'const age = Number(prompt("Age?"));', 'Ask `"Age?"` and keep the answer in `age`, as a number.'],
    ['java', 'Scanner scanner = new Scanner(System.in);', 'Get ready to read what the person types, using `scanner`.'],
    ['java', 'int age = scanner.nextInt();', 'Wait for the person to type, and keep the answer in `age`, as a whole number.'],
    ['java', 'Random random = new Random();\nint n = random.nextInt();', 'Make a box for whole numbers called `n`, and put the answer from `random.nextInt()` in it.'],
    ['csharp', 'int age = int.Parse(Console.ReadLine());', 'Wait for the person to type, and keep the answer in `age`, as a whole number.'],
    ['c', 'scanf("%d", &age);', 'Wait for the person to type a whole number, and keep it in `age`.'],
    ['cpp', 'cin >> age;', 'Wait for the person to type, and keep the answer in `age`.'],
    ['cpp', 'getline(cin, name);', 'Wait for the person to type a whole line, and keep it in `name`.'],
    ['c', '#include <stdio.h>', 'Bring in the `stdio.h` toolkit so you can use it.'],
    ['java', 'import java.util.Scanner;', 'Bring in `Scanner` from `java.util`.'],
    ['cpp', 'using namespace std;', 'Let you write short names, like `cout` instead of `std::cout`.'],
  ] as [Id, string, string][])('%s %s', (id, source, expected) => {
    expect(sayAll(id, source).at(-1)).toBe(expected)
  })
})

describe('explaining blocks', () => {
  it.each(['java', 'javascript', 'c', 'cpp', 'csharp'] as Id[])('reads an if chain in %s', (id) => {
    const chain = explain(id, 'if (score >= 90 && !late) {\n    f(1);\n} else if (score % 2 == 0) {\n    f(2);\n} else {\n    f(3);\n}')
    const late = id === 'javascript' ? 'is true or has something in it' : 'is true'
    expect(chain.map(say)).toEqual([
      `If \`score\` is at least \`90\` and it’s not true that \`late\` ${late}, do this:`,
      'Otherwise, if what’s left over from `score ÷ 2` is equal to `0`, do this:',
      'If nothing above was true, do this:',
    ])
    expect(chain.map((part) => [part.line, part.endLine])).toEqual([[1, 2], [3, 4], [5, 7]])
    expect(chain.map((part) => part.children.length)).toEqual([1, 1, 1])
  })

  it.each([
    ['int i = 0; i < 5; i++', 'Repeat 5 times. Each round, `i` is the next number.', ['0', '1', '2', '3', '4']],
    ['int i = 1; i <= 3; i++', 'Repeat 3 times. Each round, `i` is the next number.', ['1', '2', '3']],
    ['int i = 10; i > 0; i -= 5', 'Repeat 2 times. Each round, `i` is the next number.', ['10', '5']],
    ['int i = 0; i > 5; i++', 'Keep repeating while `i` is more than `5`. After each round, run `i++`.', undefined],
    ['int i = 0; i < n; i++', 'Count from `0` up to, but not including, `n`. `i` holds the count.', undefined],
    ['int i = 0; i < nums.length; i += 2', 'Count from `0` up to, but not including, the length of `nums`, 2 at a time. `i` holds the count.', undefined],
    ['int i = n; i >= 1; i--', 'Count from `n` down to `1`. `i` holds the count.', undefined],
    [';;', 'Repeat forever, until a `break` stops it:', undefined],
  ])('for (%s)', (header, expected, preview) => {
    const [loop] = explain('java', `for (${header}) {\n    f();\n}`)
    expect(say(loop!)).toBe(expected)
    expect(loop!.preview).toEqual(preview)
  })

  it('explains loops over lists in every language', () => {
    const expected = 'Go through `nums` one at a time. Each round, `n` holds the next one.'
    expect(sayAll('java', 'for (int n : nums) {\n}')).toEqual([expected])
    expect(sayAll('cpp', 'for (int n : nums) {\n}')).toEqual([expected])
    expect(sayAll('csharp', 'foreach (int n in nums)\n{\n}')).toEqual([expected])
    expect(sayAll('javascript', 'for (const n of nums) {\n}')).toEqual([expected])
    expect(sayAll('javascript', 'nums.forEach((n) => {\n    console.log(n);\n});')).toEqual([expected, 'Show `n`.'])
  })

  it('explains while, do and switch', () => {
    expect(sayAll('c', 'while (lives > 0) {\n}')).toEqual(['Keep repeating while `lives` is more than `0`:'])
    expect(sayAll('c', 'while (1) {\n    break;\n}')).toEqual(['Repeat forever, until a `break` stops it:', 'Stop the loop now.'])
    expect(sayAll('c', 'do {\n    x--;\n} while (x > 0);')).toEqual(['Do this once, then check whether to do it again:', 'Take `1` away from `x`.', 'Go round again while `x` is more than `0`.'])
    expect(sayAll('java', 'switch (day) {\n    case 1:\n        break;\n    default:\n        f();\n}')).toEqual([
      'Look at `day` and jump to the case that matches:',
      'If it’s `1`, do this:',
      'Done with this case, so leave the switch.',
      'If nothing matched, do this:',
      'Run `f()`.',
    ])
  })

  it('explains what every program needs around it', () => {
    expect(sayAll('java', 'public class Main {\n    static int add(int a, int b) {\n        return a + b;\n    }\n    public static void main(String[] args) {\n    }\n}')).toEqual([
      'Java keeps programs inside a class. This one is called `Main`.',
      'Teach Java a new command called `add`, which is given `a` and `b`. It waits until it’s called.',
      'Hand back `a + b` and leave the function.',
      'The program starts here:',
    ])
    expect(sayAll('c', 'int main(void) {\n    return 0;\n}')).toEqual(['The program starts here:', 'Finish the program. `0` means everything went well.'])
  })

  it('explains classes', () => {
    const dog = ['Describe a new kind of thing, called `Dog`:', 'Every `Dog` has its own `name`.', 'How to make a new `Dog`, which is given `n`:', 'Set `this.name` to `n`.', 'Something every `Dog` can do, called `bark`.', 'Run `f()`.']
    expect(sayAll('java', 'class Dog {\n    String name;\n    Dog(String n) {\n        this.name = n;\n    }\n    void bark() {\n        f();\n    }\n}')).toEqual(dog)
    expect(sayAll('javascript', 'class Dog {\n    name;\n    constructor(n) {\n        this.name = n;\n    }\n    bark() {\n        f();\n    }\n}')).toEqual(dog)
  })

  it('explains functions in JavaScript', () => {
    expect(sayAll('javascript', 'function add(a, b) {\n    return a + b;\n}')[0]).toBe('Teach JavaScript a new command called `add`, which is given `a` and `b`. It waits until it’s called.')
    expect(sayAll('javascript', 'const double = (n) => n * 2;')).toEqual(['Teach JavaScript a new command called `double`, which is given `n`. It waits until it’s called. It hands back `n * 2`.'])
  })
})

describe('half-typed code', () => {
  it('marks what it can’t read, but keeps its colour', () => {
    for (const id of ['java', 'c', 'cpp', 'csharp', 'javascript'] as Id[]) {
      expect(explain(id, 'for (')[0]).toMatchObject({ concept: 'repeat', incomplete: true })
      expect(explain(id, 'if (')[0]).toMatchObject({ concept: 'decide', incomplete: true })
    }
  })

  it.each(['#', '# ', '#inc', '#include', '#include <'])('waits for the toolkit after %s', (line) => {
    for (const id of ['c', 'cpp'] as Id[]) expect(explain(id, line)).toMatchObject([{ concept: 'function', incomplete: true, marks: [{ from: 0, to: /[a-z]/.test(line) ? line.replace(/ <$/, '').length : 1 }] }])
  })

  it('doesn’t take the start of “case” for a default', () => {
    expect(sayAll('javascript', 'switch (day) {\n    c')).toEqual(['Look at `day` and jump to the case that matches:', 'This line isn’t finished yet.'])
    expect(sayAll('javascript', 'switch (day) {\n    case')).toEqual(['Look at `day` and jump to the case that matches:', 'This line isn’t finished yet.'])
  })

  it('still reads a line that only needs its ending', () => {
    expect(sayAll('java', 'System.out.println("hi"')).toEqual(['Show `"hi"`.'])
    expect(sayAll('c', 'int x = 5')).toEqual(['Make a box for whole numbers called `x`, and put `5` in it.'])
    expect(sayAll('javascript', 'console.log("hi"')).toEqual(['Show `"hi"`.'])
  })

  const program = {
    java: 'import java.util.*;\nclass Main {\n    static int f(int a) {\n        return a > 1 ? a * f(a - 1) : 1;\n    }\n    public static void main(String[] args) {\n        for (int i = 0; i < 3; i++) {\n            if (i % 2 == 0) System.out.println("x" + f(i));\n            else { continue; }\n        }\n        try { f(2); } catch (Exception e) { } finally { }\n    }\n}',
    javascript: 'class A { constructor(x) { this.x = x; } go() { return this.x; } }\nconst f = (a, { b }, ...c) => { switch (a) { case 1: return b; default: throw new Error("no"); } };\nfor (const [k, v] of Object.entries({ a: 1 })) console.log(`${k}: ${v}`);\ndo { x--; } while (x > 0);\nlabel: for (const k in x) { continue label; }\n',
  }
  it.each(['java', 'c', 'cpp', 'csharp', 'javascript'] as Id[])('never fails on any part of a program in %s', (id) => {
    const source = id === 'javascript' ? program.javascript : program.java
    for (let end = 0; end <= source.length; end++) {
      for (const meaning of flatten(explain(id, source.slice(0, end)))) {
        expect(meaning.endLine).toBeGreaterThanOrEqual(meaning.line)
        for (const { from, to } of meaning.marks) expect(to).toBeGreaterThanOrEqual(from)
      }
    }
  })
})

it('knows which idea each line is about', () => {
  const concepts = conceptsByLine(explain('java', 'int n = 3;\nwhile (n > 0) {\n    System.out.println(n);\n    n--;\n}\nString name = scanner.nextLine();'))
  expect([...concepts]).toEqual([[1, 'store'], [2, 'repeat'], [3, 'show'], [4, 'store'], [6, 'ask']])
})

it.each([
  ['java', 'for (int n'],
  ['java', 'for (int n = 0; n'],
  ['csharp', 'for ('],
] as const)('doesn’t call a half-typed loop endless: %s %s', (id, line) => {
  expect(JSON.stringify(explain(id, line))).not.toContain('forever')
})
