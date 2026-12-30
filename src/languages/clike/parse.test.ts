import { describe, expect, it } from 'vitest'
import { applyEdits } from '../../lib/problems'
import { walk } from './ast'
import { type Dialect, dialects } from './dialects'
import { parse } from './parse'

const read = (id: Dialect['id'], source: string) => parse(source, dialects[id])
const kinds = (id: Dialect['id'], source: string) => read(id, source).program.body.map((statement) => statement.type)

const programs: [Dialect['id'], string][] = [
  ['java', 'import java.util.Scanner;\nimport java.util.*;\n\npublic class Main {\n    static int count = 0;\n\n    static int add(int a, int b) {\n        return a + b;\n    }\n\n    public static void main(String[] args) {\n        int[] nums = {1, 2, 3};\n        int[][] grid = new int[2][3];\n        String name = "Ana";\n        final double PI = 3.14;\n        ArrayList<Integer> list = new ArrayList<>();\n        HashMap<String, List<Integer>> map = new HashMap<>();\n        for (int n : nums) {\n            list.add(n);\n        }\n        for (int i = 0, j = 5; i < nums.length; i++, j--) {\n            if (i % 2 == 0 && !name.isEmpty() || i > 3) System.out.println("i: " + i);\n            else if (i == 1) continue;\n            else { break; }\n        }\n        do { count++; } while (count < 3);\n        switch (count) {\n            case 1:\n                System.out.println("one");\n                break;\n            default:\n                System.out.println("many");\n        }\n        double avg = (double) add(1, 2) / nums.length;\n        char c = name.charAt(0);\n        String s = avg > 1 ? "big" : "small";\n        try {\n            int x = Integer.parseInt("5");\n        } catch (NumberFormatException e) {\n            System.out.println(e.getMessage());\n        } finally {\n            count = 0;\n        }\n    }\n}\n'],
  ['java', 'class Dog {\n    String name;\n    private int age = 1;\n\n    Dog(String name) {\n        this.name = name;\n    }\n\n    void bark() {\n        System.out.println(name + " says woof");\n    }\n}\n\nclass Main {\n    public static void main(String[] args) {\n        Dog rex = new Dog("Rex");\n        rex.bark();\n    }\n}'],
  ['java', 'void main() {\n    IO.println("Hi");\n}'],
  ['c', '#include <stdio.h>\n#include <string.h>\n\nint add(int a, int b);\n\nstruct Point {\n    int x;\n    int y;\n};\n\nint main(void) {\n    int nums[5] = {1, 2, 3};\n    char name[20] = "Ana";\n    unsigned long long big = 5;\n    int *p = &nums[0];\n    *p = 7;\n    int a = 2, b = 3;\n    struct Point here = {1, 2};\n    int size = sizeof(nums) / sizeof(nums[0]);\n    printf("%d %s\\n", add(a, b), name);\n    scanf("%d", &a);\n    for (int i = 0; i < size; i++)\n        printf("%d ", nums[i]);\n    a = a * b;\n    here.x += 1;\n    return 0;\n}\n\nint add(int a, int b) {\n    return a + b;\n}'],
  ['cpp', '#include <iostream>\n#include <vector>\nusing namespace std;\n\nclass Dog {\npublic:\n    string name;\n    Dog(string n) { name = n; }\n    void bark() const { cout << name << endl; }\n};\n\nvoid twice(int& x) { x *= 2; }\n\nint main() {\n    vector<int> nums = {1, 2, 3};\n    vector<vector<int>> grid(3, vector<int>(2, 0));\n    map<string, int> ages;\n    Dog rex("Rex");\n    for (int n : nums) cout << n << " ";\n    for (const auto& pair : ages) { cout << pair.first; }\n    std::string word = "hi";\n    std::cout << word.length() << std::endl;\n    cin >> word;\n    ages["Ana"]++;\n    if (nums.size() > 2 and not nums.empty()) twice(nums[0]);\n    return 0;\n}'],
  ['csharp', 'using System;\nusing System.Collections.Generic;\n\nint[] nums = { 1, 2, 3 };\nint[] more = [4, 5];\nvar list = new List<int> { 1, 2 };\nvar ages = new Dictionary<string, int> { ["Ana"] = 9, ["Ben"] = 7 };\nstring name = "Ana";\nforeach (int n in nums)\n{\n    Console.WriteLine($"{n,3}: {n * 1.5:F2} {{ok}}");\n}\nConsole.Write("Age? ");\nint age = int.Parse(Console.ReadLine());\nint Add(int a, int b)\n{\n    return a + b;\n}\nConsole.WriteLine(Add(1, 2));\nstring s = name ?? "none";\n\nclass Dog\n{\n    public string Name { get; set; } = "Rex";\n    public int Age;\n    public Dog(int age) { Age = age; }\n}'],
]

describe('reading correct programs', () => {
  it.each(programs)('%s %#', (id, source) => {
    const { program, problems } = read(id, source)
    expect(problems).toEqual([])
    walk(program.body, (node) => {
      expect(node.type).not.toBe('Broken')
      expect(node.end).toBeGreaterThanOrEqual(node.start)
    })
  })

  it('lets a box be called `in` where that’s allowed', () => {
    expect(kinds('java', 'void main() { }\nScanner in = new Scanner(System.in);')).toEqual(['FunctionDeclaration', 'VariableDeclaration'])
    expect(read('csharp', 'foreach (var n in nums) { }').problems).toEqual([])
  })

  it('tells declarations, calls and sums apart', () => {
    expect(kinds('c', 'int a; a * b; foo(a); int f(void) { return 1; }')).toEqual(['VariableDeclaration', 'ExpressionStatement', 'ExpressionStatement', 'FunctionDeclaration'])
    expect(kinds('cpp', 'int main() { } ')).toEqual(['FunctionDeclaration'])
    expect(kinds('java', 'x = a < b; Dog d = null; List<List<Integer>> q; a = (b) + c;')).toEqual(['ExpressionStatement', 'VariableDeclaration', 'VariableDeclaration', 'ExpressionStatement'])
  })
})

describe('mistakes with a fix', () => {
  it.each([
    ['java', 'int x = 5\nx = 6;', 'This line needs a ;', 'int x = 5;\nx = 6;'],
    ['c', 'printf("hi"\nx = 2;', 'This line is missing a )', 'printf("hi");\nx = 2;'],
    ['java', 'String s = "Ana;\nx = 1;', 'This text never ends', 'String s = "Ana";\nx = 1;'],
    ['java', 'System.out.println("Ana);', 'This text never ends', 'System.out.println("Ana");'],
    ['java', "String s = 'Ana';", 'Text needs double quotes', 'String s = "Ana";'],
    ['c', 'if x > 5 {\n    y = 1;\n}', 'if needs round brackets', 'if (x > 5) {\n    y = 1;\n}'],
    ['java', 'if (x = 5) {\n    y = 1;\n}', 'Use == to compare', 'if (x == 5) {\n    y = 1;\n}'],
    ['csharp', 'if (x > 5):\n    y = 1;\n}', 'C# doesn’t use : here', 'if (x > 5) {\n    y = 1;\n}'],
    ['java', 'if (x > 5) {\n    y = 1;\n} elif (x > 2) {\n    y = 2;\n}', 'Java writes this as else if', 'if (x > 5) {\n    y = 1;\n} else if (x > 2) {\n    y = 2;\n}'],
    ['java', 'if (x > 5 and y > 2) {\n}', 'Java writes this as &&', 'if (x > 5 && y > 2) {\n}'],
    ['c', 'while (not done) {\n}', 'C writes this as !', 'while (!done) {\n}'],
    ['c', 'while (x > 5); {\n    x--;\n}', 'This ; ends the line too early', 'while (x > 5) {\n    x--;\n}'],
    ['java', 'if (a) {\n    if (b) {\n        x = 1;\n    y = 2;\n}\nz = 3;', 'This { is never closed', 'if (a) {\n    if (b) {\n        x = 1;\n    }\n    y = 2;\n}\nz = 3;'],
    ['c', 'x = 1;\n}', 'This } has no partner', 'x = 1;\n'],
    ['java', 'int[] a = {1, 2;', 'This line is missing a }', 'int[] a = {1, 2};'],
    ['java', 'long x = 3000000000;', 'This number is too big for int', 'long x = 3000000000L;'],
    ['c', 'switch (x) {\n    case 1\n        y = 1;\n        break;\n}', 'This case line needs a colon', 'switch (x) {\n    case 1:\n        y = 1;\n        break;\n}'],
  ] as [Dialect['id'], string, string, string][])('%s %j', (id, broken, title, fixed) => {
    expect(read(id, broken).problems.map((problem) => problem.title)).toContain(title)
    let source = broken
    for (let round = 0; round < 8; round++) {
      const fix = read(id, source).problems.find((problem) => problem.fix)?.fix
      if (!fix) break
      source = applyEdits(source, fix.edits)
    }
    expect(source).toBe(fixed)
    expect(read(id, source).problems).toEqual([])
  })
})

describe('code it doesn’t know', () => {
  it('says so, without calling it wrong, and still reads the rest', () => {
    const { program, problems } = read('java', 'int a = 1;\nRunnable r = () -> a;\nint b = 2;')
    expect(problems).toHaveLength(1)
    expect(problems[0]!.detail).toMatch(/may be/)
    expect(program.body.map((statement) => statement.type)).toEqual(['VariableDeclaration', 'Broken', 'VariableDeclaration'])
  })

  it('keeps reading the block of a line it can’t read', () => {
    const { program, problems } = read('java', 'for (int i = 0) {\n    x = 1;\n}\ny = 2;')
    expect(problems).toHaveLength(1)
    expect(program.body).toMatchObject([{ type: 'Broken', keyword: 'for', body: [{ type: 'ExpressionStatement' }] }, { type: 'ExpressionStatement' }])
  })
})

it.each(programs)('never fails on half-typed %s %#', (id, source) => {
  for (let end = 0; end <= source.length; end++) expect(() => read(id, source.slice(0, end))).not.toThrow()
})
