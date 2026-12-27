import { describe, expect, it } from 'vitest'
import { flatten } from '../lib/meaning'
import { matchShape } from '../lib/shapes'
import { c } from './c'
import { cpp } from './cpp'
import { csharp } from './csharp'
import { java } from './java'
import { javascript } from './javascript'
import { runProgram as runJavaScript } from './javascript/run'
import { python } from './python'
import type { Language } from './types'
import { type Dialect, dialects } from './clike/dialects'
import { runProgram } from './clike/run'

const all = [javascript, java, c, cpp, csharp]
const program: Record<string, (line: string) => string[]> = {
  javascript: (line) => ['let score = 1;', line],
  java: (line) => ['import java.util.*;', 'public class Main {', '    static int score = 1;', '    public static void main(String[] args) {', '        Scanner scanner = new Scanner(System.in);', `        ${line}`, '    }', '}'],
  c: (line) => ['#include <stdio.h>', 'int main() {', '    int score = 1;', `    ${line}`, '}'],
  cpp: (line) => ['#include <iostream>', 'int main() {', '    int score = 1;', `    ${line}`, '}'],
  csharp: (line) => ['int score = 1;', line, 'class Dog { }'],
}
/** These are the outside of a program, so they're typed into an empty file. */
const outer = /:(main|class|import|using)$/

for (const language of all) {
  const detect = (line: string, isOuter = false) => {
    if (isOuter) return language.detectShape(language.id === 'java' && /static|main/.test(line) ? ['class Main {', line] : [line], language.id === 'java' && /static|main/.test(line) ? 1 : 0)
    const lines = program[language.id]!(line)
    return language.detectShape(lines, lines.findIndex((other) => other.trim() === line.trim()))
  }

  describe(`${language.name} guides`, () => {
    it.each(language.shapes.map((shape) => [shape.id, shape] as const))('%s fits its own example', (_, shape) => {
      const isOuter = outer.test(shape.id)
      expect(detect(shape.example, isOuter)?.id).toBe(shape.id)
      expect(matchShape(detect(shape.example, isOuter)!, shape.example, '//').complete).toBe(true)
      expect(matchShape(shape, shape.example, '//').parts.map((part) => part.status)).not.toContain('wrong')
      for (let end = 1; end <= shape.example.length; end++) {
        const typed = shape.example.slice(0, end)
        const found = detect(typed, isOuter)
        if (found) expect([typed, found.id, matchShape(found, typed, '//').parts.map((part) => part.status)]).not.toEqual([typed, found.id, expect.arrayContaining(['wrong'])])
      }
    })
  })

  describe(`${language.name} examples`, () => {
    it.each(language.examples.map((example) => [example.title, example] as const))('%s', async (_, { code, answers = [] }) => {
      expect(language.check(code)).toEqual([])
      const result = language === javascript ? await runJavaScript(code, answers, 1) : runProgram(code, dialects[language.id as Dialect['id']], answers, 1)
      expect(result.error).toBeNull()
      expect(result.status).toBe('done')
      expect(result.output).toMatchSnapshot()
      // Every line of code is one the guide knows, so the examples teach what the guides do.
      const lines = code.split('\n')
      const unknown = lines.filter((line, index) => /\w/.test(line) && !/^\s*\w+\(.*\);$/.test(line) && !language.detectShape(lines, index))
      expect(unknown).toEqual([])
    })
  })
}

describe('what is left to type', () => {
  const rest = (language: (typeof all)[number], line: string) => {
    const lines = program[language.id]!(line)
    const shape = language.detectShape(lines, lines.findIndex((other) => other.trim() === line.trim()))
    return shape && matchShape(shape, line, '//').rest.map((piece) => (piece.isSlot ? `<${piece.text}>` : piece.text)).join('')
  }
  it.each([
    [javascript, 'fo', 'r (let <i> = <0>; <i < times>; <i++>) {'],
    [javascript, 'for (con', 'st <item> of <list>) {'],
    [javascript, 'for (let n', ' = <0>; <n < times>; <n++>) {'],
    [javascript, 'for (let n o', 'f <list>) {'],
    [javascript, 'conso', 'le.log(<value>);'],
    [javascript, 'const x', ' = <value>;'],
    [javascript, 'let a = pro', 'mpt(<question>);'],
    [javascript, 'let a = Number(', 'prompt(<question>));'],
    [javascript, 'let a = 5', ';'],
    [javascript, 'func', 'tion <name>(<inputs>) {'],
    [java, 'fo', 'r (int <i> = <0>; <i < times>; <i++>) {'],
    [java, 'for(int n', ' = <0>; <n < times>; <n++>) {'],
    [java, 'for (int i = 0;', ' <i < times>; <i++>) {'],
    [java, 'for (String ', '<item> : <list>) {'],
    [java, 'for (int i = 0; i < 3; i++', ') {'],
    [java, 'for (int i = 0; i < 3; i++)', ' {'],
    [java, 'dou', 'ble <name> = <value>;'],
    [java, 'double price', ' = <value>;'],
    [java, 'String name = sca', 'nner.nextLine();'],
    [java, 'int age = scanner.', 'nextInt();'],
    [java, 'Sys', 'tem.out.println(<value>);'],
    [java, 'System.out.print("x"', ');'],
    [java, '} el', 'se {'],
    [java, '} else i', 'f (<condition>) {'],
    [java, 'score', ' = <value>;'],
    [java, 'score +', '= <amount>;'],
    [java, 'score = score + 1', ';'],
    [c, 'pri', 'ntf(<"text\\n">);'],
    [c, 'printf("%d"', ', <value>);'],
    [c, 'scanf("%d", ', '&<name>);'],
    [c, 'scanf("%s", ', '<name>);'],
    [c, 'char name', '[] = <"text">;'],
    [c, 'char name[2', '];'],
    [cpp, 'cout << "a"', ' << endl;'],
    [cpp, 'cout << "a" <', '< endl;'],
    [cpp, 'cout << "a" << 1;', ''],
    [cpp, 'vector<', '<Type>> <name>;'],
    [csharp, 'Con', 'sole.WriteLine(<value>);'],
    [csharp, 'List<int> xs', ' = new List<int>();'],
    [csharp, 'int n = int.P', 'arse(Console.ReadLine());'],
    [csharp, 'fore', 'ach (var <item> in <list>) {'],
  ] as [(typeof all)[number], string, string][])('%#: %s', (language, line, expected) => {
    expect(rest(language, line)).toBe(expected)
  })

  it.each([
    [javascript, 'const f = (n) => n * 2'],
    [javascript, 'if (score) score = 2;'],
    [java, '}'],
    [java, '// note'],
    [java, 'if (score > 1) return;'],
    [java, 'int a, b;'],
    [java, 'break;'],
    [c, 'do {'],
    [cpp, 'cin >> a >> b;'],
    [csharp, 'Something.Else();'],
  ] as [(typeof all)[number], string][])('stays quiet for %#: %s', (language, line) => {
    expect(rest(language, line)).toBeNull()
  })
})

describe.each([python, ...all].map((language) => [language.name, language] as const))('typing in %s', (_, language: Language) => {
  /** Everything the page works out from the code after a key is pressed. */
  const press = (code: string, line: number) => {
    const marks = flatten(language.explain(code)).flatMap((meaning) => meaning.marks)
    if (marks.some(({ to }) => to > code.length)) throw new Error('This marks text that isn’t there')
    const lines = code.split('\n')
    const shape = language.detectShape(lines, line)
    if (shape) matchShape(shape, lines[line]!, language.comment)
  }

  it('can start with any key, on an empty page or inside a program', () => {
    const lines = language.examples[0]!.code.split('\n')
    const middle = Math.floor(lines.length / 2)
    const keys = [...Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)), '\t', 'é', '“', '😀']
    for (const key of keys) {
      const program = [...lines.slice(0, middle), key, ...lines.slice(middle)].join('\n')
      expect(() => press(key, 0), key).not.toThrow()
      expect(() => press(program, middle), key).not.toThrow()
      expect(() => language.check(key), key).not.toThrow()
    }
  })

  it.each(language.examples.map(({ title, code }) => [title, code] as const))('can write “%s” letter by letter', (_, code) => {
    for (let end = 1; end <= code.length; end++) {
      const typed = code.slice(0, end)
      expect(() => press(typed, typed.split('\n').length - 1), typed).not.toThrow()
    }
  })
})
