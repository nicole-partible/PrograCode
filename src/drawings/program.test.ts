import { describe, expect, it, vi } from 'vitest'
import { languageById, languages } from '../languages'
import type { LanguageId } from '../languages/types'
import { draw, stuck, words } from './checks'
import { sentencesOf } from './line'
import { readProgram } from './program'

// Drawing everything takes a while on a slow computer.
vi.setConfig({ testTimeout: 30_000 })

const open = (id: string, code: string) => {
  const language = languageById(id)
  return readProgram(language, code.split('\n'), language.explain(code))
}
/** What’s said about one line of a program. The first line is 1, as in the editor. */
const says = (id: string, code: string, line = 1) => words(open(id, code).draw(line - 1, false).line)

/** Each line of a program, with the title of its drawing. `''` for lines that go with the one above, or that show nothing. */
const programs: Record<LanguageId, [line: string, title: string][]> = {
  sql: [
    ['-- My fruit', 'Leave a note'],
    ['-- and more', ''],
    ['CREATE TABLE fruits (', 'Make a table'],
    ['    id INTEGER PRIMARY KEY,', 'Number every row'],
    ['    name VARCHAR(20) NOT NULL,', 'Add a column'],
    ['    price INTEGER,', 'Add a column'],
    ['    CHECK (price > 0)', 'A rule for the table'],
    [');', ''],
    ['INSERT INTO fruits (name, price)', 'Add rows to a table'],
    ["VALUES ('Apple', 3),", 'The values of a row'],
    ["    ('Mango', 5);", 'One more row'],
    ['CREATE VIEW cheap AS', 'Save a question'],
    ['SELECT name FROM fruits', 'Ask for some rows'],
    ['WHERE price < 5;', 'Keep only some rows'],
    ['SELECT name,', 'Choose the columns'],
    ['    price * 2 AS twice', 'Show one more column'],
    ['FROM fruits', 'Pick the table'],
    ['WHERE price IN (', 'Any of these'],
    ['    3, 5', ''],
    [') ORDER BY 2;', 'Put the rows in order'],
    ['SELECT name FROM pets', 'Ask for some rows'],
    ['UNION', 'Put two answers together'],
    ['SELECT name FROM owners;', 'Ask for some rows'],
    ['ALTER TABLE fruits RENAME TO food;', 'Store something'],
    ['BEGIN;', 'Changes that go together'],
    ['DROP TABLE food;', 'Throw a table away'],
  ],
  python: [
    ['# Ana’s pets', 'Leave a note'],
    ['from math import sqrt', 'Bring in a toolkit'],
    ['import random as r', 'Bring in a toolkit'],
    ['', ''],
    ['class Animal:', 'Make your own kind of thing'],
    ['    """Any animal."""', 'Leave a note'],
    ['    def __init__(self, name):', 'Teach a new command'],
    ['        self.name = name', 'Store a value'],
    ['', ''],
    ['class Dog(Animal):', 'Make your own kind of thing'],
    ['    def __init__(self, name):', 'Teach a new command'],
    ['        super().__init__(name)', 'Set up the class above'],
    ['    @staticmethod', 'Add to the command below'],
    ['    def bark():', 'Teach a new command'],
    ['        pass', 'Do nothing'],
    ['', ''],
    ['rex = Dog("Rex")', 'Make one of your own things'],
    ['rex.bark()', 'Run a command'],
    ['pets = ["cat", "dog", "fish"]', 'Make a list'],
    ['del pets[0]', 'Take something away'],
    ['pets[0] = "bird"', 'Change one thing in a list'],
    ['a, b = 1, 2', 'Fill several boxes at once'],
    ['a, b = b, a', 'Fill several boxes at once'],
    ['total = (', 'Store a value'],
    ['    a +', ''],
    ['    b', ''],
    [')', ''],
    ['total -= 1', 'Change a value'],
    ['for pet in pets:', 'Repeat for each thing'],
    ['    if pet == "dog": continue', 'Do it only if'],
    ['    if pet == "fish":', 'Do it only if'],
    ['        break', 'Jump out of the loop'],
    ['else:', 'After the loop'],
    ['    print()', 'Show an empty line'],
    ['age = int(input("Your age? "))', 'Ask for a number'],
    ['try:', 'Try something'],
    ['    with open("notes.txt") as file:', 'Open it, then close it'],
    ['        print(file)', 'Show something'],
    ['except ValueError as error:', 'If it goes wrong'],
    ['    raise', 'Stop with a problem'],
    ['finally:', 'Always do this last'],
    ['    assert age > 0', 'Make sure of something'],
    ['match age:', 'Pick by value'],
    ['    case 1:', 'One of the choices'],
    ['        print("one")', 'Show something'],
    ['    case _:', 'When nothing matches'],
    ['        print("many")', 'Show something'],
    ['def count():', 'Teach a new command'],
    ['    global total', 'Use the box outside'],
    ['    yield total', 'Hand out one at a time'],
    ['    return', 'Leave the function'],
  ],
  javascript: [
    ['// Ana’s pets', 'Leave a note'],
    ['import fs from "fs";', 'Bring in a toolkit'],
    ['class Dog extends Animal {', 'Make your own kind of thing'],
    ['  constructor(name) {', 'Make your own command'],
    ['    super(name);', 'Run a command'],
    ['    this.name = name;', 'Put a new value in'],
    ['  }', ''],
    ['  get size() {', 'Make your own command'],
    ['    return 5;', 'Hand back an answer'],
    ['  }', ''],
    ['}', ''],
    ['const rex = new Dog("Rex");', 'Make one of your own things'],
    ['const { name, size } = rex;', 'Make several boxes at once'],
    ['let [a, b] = [1, 2];', 'Make several boxes at once'],
    ['[a, b] = [b, a];', 'Fill several boxes at once'],
    ['let empty;', 'Make an empty box'],
    ['const pets = [', 'Make a list'],
    ['  "cat",', ''],
    ['  "dog",', ''],
    ['];', ''],
    ['pets.forEach((pet) => {', 'Repeat for each thing'],
    ['  console.log(pet);', 'Show something'],
    ['});', ''],
    ['for (const place in pets) {', 'Repeat for each name'],
    ['  if (place > 1) break;', 'Do it only if'],
    ['  continue;', 'Skip to the next round'],
    ['}', ''],
    ['do {', 'Do it, then ask'],
    ['  a++;', 'Add 1'],
    ['} while (a < 5);', 'Go round again'],
    ['switch (a) {', 'Pick by value'],
    ['  case 1:', 'One of the choices'],
    ['    break;', 'Leave the switch'],
    ['  default:', 'When nothing matches'],
    ['    console.log();', 'Show an empty line'],
    ['}', ''],
    ['try {', 'Try something'],
    ['  throw new Error("no");', 'Stop with a problem'],
    ['} catch (error) {', 'If it goes wrong'],
    ['  delete rex.name;', 'Take something away'],
    ['} finally {', 'Always do this last'],
    ['  a = b = 0;', 'Fill several boxes at once'],
    ['}', ''],
    ['const double = (n) => n * 2;', 'Make your own command'],
    ['setTimeout(() => {', 'Run a command'],
    ['  a = 1;', 'Put a new value in'],
    ['}, 1000);', ''],
    ['const big = pets', 'Make a box for a value'],
    ['  .filter((pet) => pet.length > 3)', ''],
    ['  .map((pet) => pet + "!");', ''],
    ['async function load() {', 'Make your own command'],
    ['  await rex;', 'Wait for something'],
    ['}', ''],
    ['export default load;', 'Share with other files'],
  ],
  java: [
    ['import java.util.ArrayList;', 'Bring in a toolkit'],
    ['', ''],
    ['public class Main {', 'Wrap your program'],
    ['  enum Size { SMALL, LARGE }', 'Make a short list of choices'],
    ['  interface Animal {', 'Promise a command'],
    ['    void eat();', 'Promise a command'],
    ['  }', ''],
    ['  static class Dog implements Animal {', 'Make your own kind of thing'],
    ['    private String name;', 'Make an empty box'],
    ['    Dog(String name) {', 'Make your own command'],
    ['      this.name = name;', 'Put a new value in'],
    ['    }', ''],
    ['    @Override', 'Replace a command'],
    ['    public void eat() {', 'Make your own command'],
    ['      System.out.println();', 'Show an empty line'],
    ['    }', ''],
    ['  }', ''],
    ['  public static void main(String[] args) {', 'Where the program starts'],
    ['    Dog rex = new Dog("Rex");', 'Make one of your own things'],
    ['    rex.eat();', 'Run a command'],
    ['    int a = 1, b = 2;', 'Make several boxes at once'],
    ['    int[] nums = {4, 7, 1};', 'Make a list'],
    ['    for (int num : nums) {', 'Repeat for each thing'],
    ['      if (num > 5) continue;', 'Do it only if'],
    ['    }', ''],
    ['    if (a > 1 &&', 'Do it only if'],
    ['        b > 1) {', ''],
    ['      a = 2;', 'Put a new value in'],
    ['    } else a = 3;', 'Otherwise'],
    ['    try {', 'Try something'],
    ['      throw new Exception("no");', 'Stop with a problem'],
    ['    } catch (Exception error) {', 'If it goes wrong'],
    ['    }', ''],
    ['  }', ''],
    ['}', ''],
  ],
  c: [
    ['#include <stdio.h>', 'Bring in a toolkit'],
    ['#define MOST 10', 'Give a value a name'],
    ['typedef struct {', 'Make your own kind of thing'],
    ['  int x;', 'Make an empty box'],
    ['} Spot;', 'Name your kind of thing'],
    ['int main(void) {', 'Where the program starts'],
    ['  Spot spot;', 'Make an empty box'],
    ['  int *room = malloc(4);', 'Store something'],
    ['  free(room);', 'Give the room back'],
    ['  int i;', 'Make an empty box'],
    ['  for (i = 0; i < 3; i++)', 'Repeat a number of times'],
    ['    printf("\\n");', 'Show an empty line'],
    ['  goto end;', 'Jump somewhere else'],
    ['  return 0;', 'Hand back an answer'],
    ['}', ''],
  ],
  cpp: [
    ['#include <iostream>', 'Bring in a toolkit'],
    ['namespace pets {', 'Keep a group of code together'],
    ['}', ''],
    ['class Dog {', 'Make your own kind of thing'],
    ['public:', ''],
    ['  std::string name;', 'Make an empty box'],
    ['  Dog(std::string given) : name(given) {}', 'Make your own command'],
    ['};', ''],
    ['int main() {', 'Where the program starts'],
    ['  Dog rex("Rex");', 'Make one of your own things'],
    ['  Dog* spot = new Dog("Spot");', 'Make one of your own things'],
    ['  delete spot;', 'Give the room back'],
    ['  int score{5};', 'Make a box for a value'],
    ['  int& other = score;', 'Give a box another name'],
    ['  std::cout << "Hi "', 'Show something'],
    ['            << score << std::endl;', ''],
    ['  std::cout << std::endl;', 'Show an empty line'],
    ['  std::vector<int> nums;', 'Make a list that can grow'],
    ['  for (auto& num : nums) {', 'Repeat for each thing'],
    ['  }', ''],
    ['}', ''],
  ],
  csharp: [
    ['using System;', 'Bring in a toolkit'],
    ['namespace Pets;', 'Keep a group of code together'],
    ['class Program', 'Wrap your program'],
    ['{', ''],
    ['  static int Double(int n) => n * 2;', 'Make your own command'],
    ['  static void Main()', 'Where the program starts'],
    ['  {', ''],
    ['    var rex = new Dog("Rex");', 'Make one of your own things'],
    ['    int? age = null;', 'Make a box for a value'],
    ['    var ages = new Dictionary<string, int>();', 'Make a lookup table'],
    ['    ages.Add("Ana", 9);', 'Add to a lookup table'],
    ['    int n = Convert.ToInt32(Console.ReadLine());', 'Read a number'],
    ['    foreach (var each in ages)', 'Repeat for each thing'],
    ['      Console.WriteLine(each);', 'Show something'],
    ['    Console.WriteLine();', 'Show an empty line'],
    ['  }', ''],
    ['}', ''],
    ['class Dog', 'Make your own kind of thing'],
    ['{', ''],
    ['  public string Name { get; set; }', 'Make an empty box'],
    ['  public Dog(string name) { Name = name; }', 'Make your own command'],
    ['}', ''],
  ],
}

for (const { id, name, examples } of languages) {
  describe(`a ${name} program`, () => {
    const lines = programs[id].map(([line]) => line)
    const code = lines.join('\n')

    it('is read line by line', () => {
      const program = open(id, code)
      expect(lines.map((line, index) => [line, program.lines.includes(index) ? program.draw(index, false).shape.title : ''])).toEqual(programs[id])
      // A line that goes with the one above belongs to it.
      for (const [index, line] of lines.entries()) {
        const owner = program.ownerOf(index)
        if (program.lines.includes(index)) expect(owner).toBe(index)
        else if (!/^[\s{}()[\];,]*$|^public:$/.test(line)) expect(program.lines).toContain(owner)
      }
    })

    it('has a good drawing for every line', () => {
      for (const { code: each } of [{ code }, ...examples]) {
        const program = open(id, each)
        for (const line of program.lines) {
          for (const isTyped of [false, true]) {
            const pictures = draw(program.draw(line, isTyped).line)
            expect(pictures.length).toBe(program.stepsOf(line, isTyped) + 1)
            expect({ line: each.split('\n')[line], stuck: stuck(pictures) }).toEqual({ line: each.split('\n')[line], stuck: [] })
          }
        }
      }
    })

    it('understands every line of the examples', () => {
      const inWords = examples.flatMap(({ code: each }) => {
        const program = open(id, each)
        return program.lines.filter((line) => program.draw(line, false).line.kind === 'line').map((line) => each.split('\n')[line])
      })
      expect(inWords).toEqual([])
    })

    it('can be drawn at every key', () => {
      const seen = new Set<string>()
      for (const [index, whole] of lines.entries()) {
        for (let end = whole.search(/\S/) + 1; end <= whole.length; end++) {
          const typed = [...lines.slice(0, index), whole.slice(0, end)]
          const program = open(id, typed.join('\n'))
          const line = program.ownerOf(index)
          if (line === null) continue
          const drawn = program.draw(line, true)
          const key = JSON.stringify([drawn.line.kind, drawn.line.pieces, drawn.line.says])
          if (!seen.has(key)) draw(drawn.line)
          seen.add(key)
        }
      }
    })
  })
}

describe('what’s said about a line', () => {
  it('knows the rest of the program', () => {
    const code = 'def greet(name):\n    print(name)\n\ngreet("Ana")'
    expect(says('python', code).at(-1)).toBe('It only runs when you call it: greet("Ana").')
    expect(says('python', code, 4)).toContain('"Ana" goes in. Inside, it’s called name.')
  })

  it('talks about what’s on the same line as an if', () => {
    expect(says('javascript', 'if (score > 5) score = 0;')[1]).toBe('If it is, the program does what comes next: score = 0.')
  })

  it('doesn’t call this.name a box that was there already', () => {
    expect(says('javascript', 'class Dog {\n  constructor(name) {\n    this.name = name;\n  }\n}', 3)[0]).toBe('this.name is a box that this Dog keeps for itself.')
  })

  it('looks for the else of a loop', () => {
    expect(says('python', 'for i in range(3):\n    print(i)\nelse:\n    print("done")', 3)[0]).toBe('This else goes with the loop above it.')
  })

  it('counts the last place in a list from the end', () => {
    expect(says('python', 'nums = [4, 7, 1]\ndel nums[-1]', 2)).toEqual(['Place -1 in nums holds 1.', 'This takes 1 out.', 'Now nums is one shorter.'])
  })

  it('uses the meaning for a line that no drawing knows', () => {
    expect(says('javascript', 'document.title = "Hi";\nx **= 2;', 2)).toEqual(['Update x using 2.', 'Then the program carries on below.'])
  })

  it('doesn’t say where a half-written line goes next', () => {
    const { shape, line } = open('python', 'print("Hi').draw(0, false)
    expect([shape.title, line.isUnfinished]).toEqual(['Not finished yet', true])
    expect(words(line)).toEqual(['The " isn’t closed yet, so the text doesn’t end.'])
  })

  it('says which bracket is missing', () => {
    expect(says('python', 'print(\nscore = 3')).toEqual(['The ( isn’t closed yet. It needs a ).'])
    expect(says('javascript', 'go([1, 2;')).toEqual(['The [ isn’t closed yet. It needs a ].'])
  })

  it('knows a line without its semicolon', () => {
    expect(open('javascript', 'let score = 5\nconsole.log(score)').lines.map((line) => open('javascript', 'let score = 5\nconsole.log(score)').draw(line, false).shape.title)).toEqual(['Make a box for a value', 'Show something'])
  })
})

describe('lines that go together', () => {
  it('stops at a bracket that never closes', () => {
    expect(open('python', 'print(\nscore = 3\nprint(score)').lines).toEqual([0, 1, 2])
  })

  it('doesn’t read text as a note', () => {
    expect(open('python', 'poem = """\n# not a note\n"""\nprint(poem)').lines).toEqual([0, 3])
  })

  it('reads notes that follow each other as one', () => {
    const program = open('javascript', '// one\n// two\nlet a = 1; // three\n/* four\n   five */')
    expect(program.lines).toEqual([0, 2, 3])
    expect(program.draw(0, false).line.code).toBe('// one…')
  })

  it('has nothing to read in an empty program', () => {
    expect(open('python', '').lines).toEqual([])
    expect(open('java', '\n{\n}\n').lines).toEqual([])
  })
})

it('takes a meaning apart into sentences', () => {
  expect(sentencesOf(['Make a box called ', { code: 'x.y' }, ', and put ', { code: '5' }, ' in it. Then go on:'])).toEqual([
    ['Make a box called ', { code: 'x.y' }, ', and put ', { code: '5' }, ' in it.'],
    ['Then go on.'],
  ])
  expect(sentencesOf(['Run ', { code: 'go()' }])).toEqual([['Run ', { code: 'go()' }, '.']])
})
