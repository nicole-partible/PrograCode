import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { applyEdits } from '../../lib/problems'
import { checkWith } from './checks'
import { type Dialect, dialects } from './dialects'

// Reading so many half-typed programs takes a while on a slow computer.
vi.setConfig({ testTimeout: 30_000 })

type Id = Dialect['id']
const check = (id: Id, source: string) => checkWith(dialects[id])(source)
const titles = (id: Id, source: string) => check(id, source).map((problem) => problem.title)
/** Puts lines inside the smallest complete program. */
const wrap: Record<Id, (lines: string) => string> = {
  java: (lines) => `import java.util.*;\nclass Main {\npublic static void main(String[] args) {\n${lines}\n}\n}`,
  c: (lines) => `#include <stdio.h>\n#include <string.h>\nint main() {\n${lines}\nreturn 0;\n}`,
  cpp: (lines) => `#include <iostream>\n#include <vector>\nusing namespace std;\nint main() {\n${lines}\nreturn 0;\n}`,
  csharp: (lines) => lines,
}

const folder = new URL('./programs/', import.meta.url)
const kinds: Record<string, Id> = { java: 'java', c: 'c', cpp: 'cpp', cs: 'csharp' }

describe('says nothing about correct programs', () => {
  it.each(readdirSync(folder).filter((name) => kinds[name.split('.').pop()!]))('%s', (name) => {
    const problems = check(kinds[name.split('.').pop()!]!, readFileSync(new URL(name, folder), 'utf8').replace(/\r/g, ''))
    expect(problems.filter((problem) => problem.severity === 'error')).toEqual([])
  })
})

describe('mistakes with a fix', () => {
  it.each([
    ['java', 'string name = "Ana";', 'Java spells this String', 'String name = "Ana";'],
    ['java', 'bool ok = true;', 'Java spells this boolean', 'boolean ok = true;'],
    ['java', 'let x = 5;', 'Java needs to know what goes in the box', 'int x = 5;'],
    ['java', 'x = 5;', 'There’s no box called x yet', 'int x = 5;'],
    ['java', 'int x = 1;\nint x = 2;', 'There’s already a box called x', 'int x = 1;\nx = 2;'],
    ['java', 'int x = 2.5;', 'int can’t hold decimals', 'double x = 2.5;'],
    ['java', 'int x = 1;\nx = 2.5;', 'int can’t hold decimals', 'int x = 1;\nx = (int) 2.5;'],
    ['java', 'int x = "5";', 'This is text, not a number', 'int x = 5;'],
    ['java', 'String s = 5;', 'This box holds text, but this isn’t text', 'String s = "5";'],
    ['java', 'int n = 5;\nString s = n;', 'This box holds text, but this isn’t text', 'int n = 5;\nString s = String.valueOf(n);'],
    ['java', 'float f = 2.5;', 'A float needs f after the number', 'float f = 2.5f;'],
    ['java', 'int n = 5;\ndouble half = n / 2;', 'This division drops the decimals', 'int n = 5;\ndouble half = (double) n / 2;'],
    ['java', 'String a = "x";\nif (a == "x") { }', 'Java’s == doesn’t compare what text says', 'String a = "x";\nif (a.equals("x")) { }'],
    ['java', 'String a = "x";\nif (a != "x") { }', 'Java’s != doesn’t compare what text says', 'String a = "x";\nif (!a.equals("x")) { }'],
    ['java', 'print("hi");', 'Java shows things with System.out.println', 'System.out.println("hi");'],
    ['java', 'System.out.printn("hi");', 'Did you mean println?', 'System.out.println("hi");'],
    ['java', 'Sytem.out.println("hi");', 'Did you mean System?', 'System.out.println("hi");'],
    ['java', 'String s = "x";\nSystem.out.println(s.length);', 'length needs ( ) after it', 'String s = "x";\nSystem.out.println(s.length());'],
    ['java', 'int[] n = {1};\nSystem.out.println(n.length());', 'length doesn’t take ( ) here', 'int[] n = {1};\nSystem.out.println(n.length);'],
    ['java', 'ArrayList<Integer> n = new ArrayList<>();\nSystem.out.println(n.length);', 'Here the length is .size()', 'ArrayList<Integer> n = new ArrayList<>();\nSystem.out.println(n.size());'],
    ['java', 'ArrayList<int> n = new ArrayList<>();', 'Use Integer between < and >', 'ArrayList<Integer> n = new ArrayList<>();'],
    ['java', 'boolean ok = True;', 'Java spells this true', 'boolean ok = true;'],
    ['java', 'int score = 5;\nSystem.out.println(scroe);', 'Did you mean score?', 'int score = 5;\nSystem.out.println(score);'],
    ['java', 'int x = 1;\nx == 2;', 'This compares, but doesn’t store anything', 'int x = 1;\nx = 2;'],
    ['java', 'int[] n = {1};\nfor (int i = 0; i <= n.length; i++) {\nSystem.out.println(n[i]);\n}', 'This loop goes one step too far', 'int[] n = {1};\nfor (int i = 0; i < n.length; i++) {\nSystem.out.println(n[i]);\n}'],
    ['java', 'char c = "a";', 'One letter needs single quotes', "char c = 'a';"],
    ['c', 'int age;\nscanf("%d", age);', 'scanf needs to know where age is', 'int age;\nscanf("%d", &age);'],
    ['c', 'double h;\nscanf("%f", &h);', 'Use %lf for a double', 'double h;\nscanf("%lf", &h);'],
    ['c', 'double h = 2.5;\nprintf("%d\\n", h);', '%d doesn’t match this value', 'double h = 2.5;\nprintf("%.2f\\n", h);'],
    ['c', 'int n = 2;\nprintf(n);', 'printf starts with text', 'int n = 2;\nprintf("%d\\n", n);'],
    ['c', 'string name = "Ana";', 'C has no string type', 'char name[] = "Ana";'],
    ['c', 'char name[10];\nname = "Ana";', 'Text can’t be put in with = here', 'char name[10];\nstrcpy(name, "Ana");'],
    ['c', 'char a[] = "x";\nif (a == "x") { }', 'C’s == doesn’t compare what text says', 'char a[] = "x";\nif (strcmp(a, "x") == 0) { }'],
    ['c', 'char name = "Ana";', 'char holds exactly one letter', 'char name[] = "Ana";'],
    ['c', 'print("hi");', 'C shows things with printf', 'printf("hi");'],
    ['cpp', 'print("hi");', 'C++ shows things with cout', 'cout << "hi" << endl;'],
    ['cpp', 'int n = 5;\nstring s = "n: " + n;', 'Text and a number can’t be joined with +', 'int n = 5;\nstring s = "n: " + to_string(n);'],
    ['cpp', 'vector<int> v;\ncout << v.length();', 'Here the length is .size()', 'vector<int> v;\ncout << v.size();'],
    ['cpp', 'vector<int> v;\nv.push_bak(1);', 'Did you mean push_back?', 'vector<int> v;\nv.push_back(1);'],
    ['csharp', 'Console.Writeline("hi");', 'Did you mean WriteLine?', 'Console.WriteLine("hi");'],
    ['csharp', 'print("hi");', 'C# shows things with Console.WriteLine', 'Console.WriteLine("hi");'],
    ['csharp', 'int age = Console.ReadLine();', 'This is text, not a number', 'int age = int.Parse(Console.ReadLine());'],
    ['csharp', 'decimal price = 2.5;', 'A decimal needs m after the number', 'decimal price = 2.5m;'],
    ['csharp', 'var n = new List<int>();\nConsole.WriteLine(n.Length);', 'Here the length is .Count', 'var n = new List<int>();\nConsole.WriteLine(n.Count);'],
    ['csharp', 'boolean ok = true;', 'C# spells this bool', 'bool ok = true;'],
  ] as [Id, string, string, string][])('%s %j', (id, broken, title, fixed) => {
    expect(titles(id, wrap[id](broken))).toContain(title)
    let source = wrap[id](broken)
    for (let round = 0; round < 6; round++) {
      const fix = check(id, source).find((problem) => problem.fix)?.fix
      if (!fix) break
      source = applyEdits(source, fix.edits)
    }
    expect(source).toBe(wrap[id](fixed))
    expect(check(id, source)).toEqual([])
  })

  it.each([
    ['java', 'System.out.println("hi");', 'Java needs these lines inside main', 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("hi");\n    }\n}'],
    ['c', '#include <stdio.h>\n\nprintf("hi");', 'C needs these lines inside main', '#include <stdio.h>\n\nint main() {\n    printf("hi");\n    return 0;\n}'],
    ['c', 'int main() {\n    printf("hi");\n}', 'printf needs #include <stdio.h>', '#include <stdio.h>\n\nint main() {\n    printf("hi");\n}'],
    ['cpp', '#include <iostream>\n\nint main() {\n    cout << 1;\n}', 'cout needs std:: in front', '#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << 1;\n}'],
    ['java', 'class Main {\n    public static void main(String[] args) {\n        Scanner s = new Scanner(System.in);\n    }\n}', 'Scanner needs to be brought in first', 'import java.util.Scanner;\n\nclass Main {\n    public static void main(String[] args) {\n        Scanner s = new Scanner(System.in);\n    }\n}'],
    ['c', '#include <stdio.h>\n\nint main() {\n    printf("%d", two());\n}\n\nint two() {\n    return 2;\n}', 'C hasn’t met two yet', '#include <stdio.h>\n\nint two();\n\nint main() {\n    printf("%d", two());\n}\n\nint two() {\n    return 2;\n}'],
    ['java', 'class Main {\n    static void two() {\n        return 2;\n    }\n}', 'two says it hands back nothing', 'class Main {\n    static int two() {\n        return 2;\n    }\n}'],
  ] as [Id, string, string, string][])('%s whole program %j', (id, broken, title, fixed) => {
    expect(titles(id, broken)).toContain(title)
    let source = broken
    for (let round = 0; round < 6; round++) {
      const fix = check(id, source).find((problem) => problem.fix)?.fix
      if (!fix) break
      source = applyEdits(source, fix.edits)
    }
    expect(source).toBe(fixed)
  })
})

describe('mistakes to explain', () => {
  it.each([
    ['java', 'int x = 5;\nif (x) { }', 'This has to be true or false'],
    ['java', 'int x;\nSystem.out.println(x);', 'x has no value yet'],
    ['java', 'final int X = 1;\nX = 2;', 'X can’t be changed'],
    ['java', 'System.out.println(total);', 'Java doesn’t know total'],
    ['java', 'boolean b = 5;', 'This value doesn’t fit the box'],
    ['java', 'LocalDate d = null;', 'PrograCode doesn’t know LocalDate yet'],
    ['c', 'printf("%d %d", 1);', 'Nothing was given for %d'],
    ['csharp', 'const int X = 1;\nX++;', 'X can’t be changed'],
  ] as [Id, string, string][])('%s %j', (id, source, title) => {
    expect(titles(id, wrap[id](source))).toEqual([title])
  })

  it('checks what commands are given and hand back', () => {
    const program = (body: string, call: string) => `class Main {\n    static int add(int a, int b) {\n${body}\n    }\n    public static void main(String[] args) {\n        ${call}\n    }\n}`
    expect(titles('java', program('return a + b;', 'add(1);'))).toEqual(['add needs 2 values'])
    expect(titles('java', program('return a + b;', 'add(1, "2");'))).toEqual(['This is text, not a number'])
    expect(titles('java', program('int c = a + b;', 'add(1, 2);'))).toEqual(['add never hands anything back'])
    expect(titles('java', program('if (a > b) return a;', 'add(1, 2);'))).toEqual(['add doesn’t always hand something back'])
    expect(titles('java', program('if (a > b) return a; else return b;', 'add(1, 2);'))).toEqual([])
    expect(titles('java', program('while (true) { if (a > b) return a; a++; }', 'add(1, 2);'))).toEqual([])
  })

  it('knows the parts of the learner’s own classes', () => {
    const dog = 'class Dog\n{\n    public string Name;\n    public void Bark() { }\n}'
    expect(titles('csharp', `var d = new Dog();\nd.Nme = "Rex";\n${dog}`)).toEqual(['Did you mean Name?'])
    expect(titles('csharp', `var d = new Dog();\nd.Sit();\n${dog}`)).toEqual(['Dog has no Sit'])
    expect(titles('csharp', `var d = new Dog();\nd.Bark(1);\n${dog}`)).toEqual(['Bark needs nothing between its ( )'])
  })
})

it('stays quiet about names in lines it can’t read', () => {
  expect(titles('java', wrap.java('Runnable r = () -> 5;\nr.run();'))).toEqual(['PrograCode can’t read this part'])
})

// Every seventh cut is checked. Four tests share them, so none takes too long.
describe.each(['java', 'c', 'cpp', 'csharp'] as Id[])('never fails on half-typed code in %s', (id) => {
  const name = { java: 'text.java', c: 'basics.c', cpp: 'basics.cpp', csharp: 'basics.cs' }[id]
  const source = readFileSync(new URL(name, folder), 'utf8').replace(/\r/g, '')
  it.each([0, 1, 2, 3])('part %i', (part) => {
    for (let end = part * 7; end <= source.length; end += 28) expect(() => check(id, source.slice(0, end))).not.toThrow()
  })
})
