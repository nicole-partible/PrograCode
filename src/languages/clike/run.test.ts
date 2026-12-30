import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type Dialect, dialects } from './dialects'
import { runProgram } from './run'

const folder = new URL('./programs/', import.meta.url)
const read = (name: string) => readFileSync(new URL(name, folder), 'utf8').replace(/\r/g, '')
const kinds: Record<string, Dialect['id']> = { java: 'java', c: 'c', cpp: 'cpp', cs: 'csharp' }
const files = readdirSync(folder)

/** Each .out file is what the real compiler's program printed. Typed answers are left out, as they are there. */
describe('programs do what they do for real', () => {
  it.each(files.filter((name) => kinds[name.split('.').pop()!]))('%s', (name) => {
    const answers = files.includes(`${name}.in`) ? read(`${name}.in`).trimEnd().split('\n') : []
    const result = runProgram(read(name), dialects[kinds[name.split('.').pop()!]!], answers, 1)
    expect(result.error).toBeNull()
    let shown = ''
    let at = 0
    for (const [start, end] of result.typed) {
      shown += result.output.slice(at, start)
      at = end + 1
    }
    expect((shown + result.output.slice(at)).split('\n')).toEqual(read(`${name}.out`).split('\n'))
  })
})

it.each(['java', 'csharp'] as const)('makes a thing and uses it on one line: %s', (id) => {
  const shows = id === 'java' ? 'System.out.println(name);' : 'Console.WriteLine(name);'
  const dog = `class Dog {\n  public string name;\n  public Dog(string name) { this.name = name; }\n  public void bark() { ${shows} }\n}`
  const code = id === 'java' ? `${dog.replaceAll('string', 'String')}\nclass Main {\n  public static void main(String[] args) {\n    new Dog("Ana").bark();\n  }\n}` : `new Dog("Ana").bark();\n${dog}`
  expect(runProgram(code, dialects[id], [], 1)).toMatchObject({ error: null, output: 'Ana\n' })
})

describe('whose boxes are whose', () => {
  const output = (id: Dialect['id'], source: string) => {
    const { error, output } = runProgram(source, dialects[id], [], 1)
    expect(error).toBeNull()
    return output
  }

  it('gives every object its own final field', () => {
    const source = `class Dog {
  private final String name;
  Dog(String name) { this.name = name; }
  String getName() { return name; }
}
public class Main {
  static final int MAX = 3;
  public static void main(String[] args) {
    Dog a = new Dog("Rex");
    Dog b = new Dog("Ace");
    System.out.println(a.getName() + b.getName() + MAX);
  }
}`
    expect(output('java', source)).toBe('RexAce3\n')
  })

  it('lets C# functions use the boxes of the program around them', () => {
    expect(output('csharp', 'int total = 0;\nvoid Add(int n)\n{\n    total += n;\n}\nAdd(2);\nAdd(3);\nConsole.WriteLine(total);\nclass Box\n{\n    public const int Size = 4;\n}')).toBe('5\n')
  })

  it('keeps recursion’s boxes apart', () => {
    expect(output('c', '#include <stdio.h>\nint fact(int n) {\n    if (n <= 1) return 1;\n    int rest = fact(n - 1);\n    return n * rest;\n}\nint main() {\n    printf("%d\\n", fact(5));\n    return 0;\n}')).toBe('120\n')
  })
})

it('folds away the unused end of a text in C', () => {
  const source = '#include <stdio.h>\n\nint main() {\n    char name[20];\n    scanf("%19s", name);\n    printf("%s\\n", name);\n    return 0;\n}\n'
  const { steps } = runProgram(source, dialects.c, ['Ana'], 1)
  const name = steps.at(-1)!.frames[0]!.vars.find(([key]) => key === 'name')![1]
  expect(name).toMatchObject({ kind: 'list', items: [{ text: "'A'" }, { text: "'n'" }, { text: "'a'" }, { text: "'\\0'" }], more: 0, unused: 16 })
})
