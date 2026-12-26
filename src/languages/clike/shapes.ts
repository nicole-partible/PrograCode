import type { Concept } from '../../lib/concepts'
import { fixed, type Part, type Shape, slot } from '../../lib/shapes'
import type { Language } from '../types'
import type { Dialect } from './dialects'

type Kit = Pick<Language, 'shapes' | 'detectShape'>

const escape = (text: string) => text.replace(/[$()*+.?[\]^{|}\\]/g, '\\$&')
/** Whether some text is a word, or on its way there. */
const isStartOf = (typed: string, whole: string, least = 1) => typed.length >= least && (whole.startsWith(typed) || typed.startsWith(whole))

/** What comes after the closing `)` of `if (…)`, or `null` while it's still open. */
export function afterBrackets(text: string): string | null {
  let depth = 0
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
    } else if (char === '"' || char === "'") quote = char
    else if (char === '(') depth++
    else if (char === ')' && --depth === 0) return text.slice(i + 1).trim()
  }
  return null
}

/** The lines a beginner writes in Java, C, C++ or C#, and how to tell which one is being typed. */
export function shapeKit(dialect: Dialect): Kit {
  const { id } = dialect
  const isPointy = id === 'c' || id === 'cpp'
  const text = dialect.textType ?? 'char'
  const end = fixed(';')
  const brace = fixed(' {')
  const name = slot('name', 'a name you choose')

  const shape = (key: string, concept: Concept, title: string, parts: Part[], example: string): Shape => ({
    id: `${id}:${key}`,
    concept,
    title,
    parts,
    example,
    ...(/[{:]$/.test(example) ? { opensBlock: true } : {}),
  })

  const add = { java: 'add', csharp: 'Add', cpp: 'push_back', c: '' }[id]
  const show = { java: 'System.out.println', csharp: 'Console.WriteLine', c: 'printf', cpp: 'cout' }[id]
  const method = { java: 'static ', csharp: '', c: '', cpp: '' }[id]
  const area = id === 'csharp' ? 'Area' : 'area'

  // Each of these can be built around what the learner has typed, such as `double` in place of `int`.
  const make = {
    store: (type = 'int') => shape('store', 'store', 'Make a box for a value', [fixed(`${type} `), name, fixed(' = '), slot('value', 'what goes in the box'), end], 'int score = 10;'),
    text: (type = text, brackets = '[]') =>
      shape('text', 'store', 'Make a box for text', [fixed(`${type} `), name, ...(id === 'c' ? [fixed(brackets)] : []), fixed(' = '), slot('"text"', 'the words, in double quotes'), end], id === 'c' ? 'char name[] = "Ana";' : `${text} name = "Ana";`),
    space: (type = 'int') =>
      isPointy
        ? shape('space', 'store', type === 'char' ? 'Make room for text' : 'Make room for a list', [fixed(`${type} `), name, fixed('['), slot('size', type === 'char' ? 'the most letters it can hold, plus one' : 'how many things it holds'), fixed(']'), end], 'char word[20];')
        : shape('space', 'store', 'Make room for a list', [fixed(`${type}[] `), name, fixed(' = '), fixed(`new ${type}[`), slot('size', 'how many things it holds'), fixed(']'), end], 'int[] marks = new int[5];'),
    empty: (type = 'int') => shape('empty', 'store', 'Make an empty box', [fixed(`${type} `), name, end], 'int age;'),
    set: () => shape('set', 'store', 'Put a new value in', [slot('name', 'a box you already made'), fixed(' = '), slot('value', 'what goes in it now'), end], 'score = 20;'),
    change: (sign = '+') => shape('change', 'store', sign === '+' ? 'Add to a value' : 'Change a value', [slot('name', 'a box you already made'), fixed(` ${sign}= `), slot('amount', 'how much'), end], 'score += 5;'),
    increment: (sign = '++') => shape('increment', 'store', sign === '++' ? 'Add 1' : 'Take 1 away', [slot('name', 'a number box you already made'), fixed(sign), end], 'score++;'),
    list: (type = 'int') =>
      shape('list', 'store', 'Make a list', [fixed(isPointy ? `${type} ` : `${type}[] `), name, ...(isPointy ? [fixed('[]')] : []), fixed(' = {'), slot('items', 'things, with commas between'), fixed('}'), end], isPointy ? 'int nums[] = {4, 7, 1};' : 'int[] nums = {4, 7, 1};'),
    item: () => shape('item', 'store', 'Change one thing in a list', [slot('list', 'a list you already made'), fixed('['), slot('position', 'which one, counting from 0'), fixed(']'), fixed(' = '), slot('value', 'what goes there'), end], 'nums[0] = 9;'),
    pointer: (type = 'int') => shape('pointer', 'store', 'Point to a box', [fixed(`${type} *`), name, fixed(' = &'), slot('box', 'the box it points to'), end], 'int *p = &age;'),

    // Lists and tables that grow
    growing: (base = { java: 'ArrayList', csharp: 'List', cpp: 'vector', c: '' }[id], inside = '', filled = false) => {
      const [first, last] = { java: [' = new ArrayList<>()', ''], csharp: filled ? [` = new List<${inside}> {`, '}'] : [` = new List<${inside || 'Type'}>()`, ''], cpp: filled ? [' = {', '}'] : ['', ''], c: ['', ''] }[id] as [string, string]
      return shape(
        'growing',
        'store',
        'Make a list that can grow',
        [fixed(`${base}<`), slot('Type', `what it holds, like ${{ java: 'String or Integer', csharp: 'string or int', cpp: 'string or int', c: '' }[id]}`), fixed('> '), name, ...(first ? [fixed(first)] : []), ...(filled ? [slot('items', 'things, with commas between'), fixed(last)] : []), end],
        { java: 'ArrayList<String> names = new ArrayList<>();', csharp: 'List<string> names = new List<string>();', cpp: 'vector<string> names;', c: '' }[id],
      )
    },
    append: () => shape('append', 'store', 'Add to a list', [slot('list', 'a list that can grow'), fixed(`.${add}(`), slot('item', 'the thing to add'), fixed(')'), end], `names.${add}("Ana");`),
    lookup: (base = { java: 'HashMap', csharp: 'Dictionary', cpp: 'map', c: '' }[id], inside = '') =>
      shape(
        'lookup',
        'store',
        'Make a lookup table',
        [fixed(`${base}<`), slot('Key', 'the type you look up'), fixed(', '), slot('Value', 'the type you find'), fixed('> '), name, ...(id === 'java' ? [fixed(' = new HashMap<>()')] : id === 'csharp' ? [fixed(` = new Dictionary<${inside || 'Key, Value'}>()`)] : []), end],
        { java: 'HashMap<String, Integer> ages = new HashMap<>();', csharp: 'Dictionary<string, int> ages = new Dictionary<string, int>();', cpp: 'map<string, int> ages;', c: '' }[id],
      ),
    put: () => shape('put', 'store', 'Add to a lookup table', [slot('table', 'a table you already made'), fixed('.put('), slot('key', 'what you look up'), fixed(', '), slot('value', 'what you find'), fixed(')'), end], 'ages.put("Ana", 9);'),

    // Show
    show: (command = show): Shape =>
      id === 'cpp'
        ? shape('show', 'show', 'Show something', [fixed('cout << '), slot('value', 'what to show'), ...(command === 'endl' ? [fixed(' << endl')] : []), end], 'cout << "Hello" << endl;')
        : id === 'c'
          ? shape('show', 'show', 'Show some words', [fixed('printf('), slot('"text\\n"', 'the words. \\n ends the line'), fixed(')'), end], 'printf("Hello\\n");')
          : shape('show', 'show', 'Show something', [fixed(`${command}(`), slot(/println|WriteLine/.test(command) ? 'value' : '"text"', 'what to show'), fixed(')'), end], `${show}("Hello");`),
    showValue: () => shape('show-value', 'show', 'Show a value', [fixed('printf('), slot('"%d\\n"', '%d whole number, %f decimal, %s text'), fixed(', '), slot('value', 'what goes where the % is'), fixed(')'), end], 'printf("%d\\n", score);'),

    // Ask
    scanner: () => shape('scanner', 'ask', 'Get ready to ask', [fixed('Scanner '), slot('scanner', 'a name you choose'), fixed(' = '), fixed('new Scanner(System.in)'), end], 'Scanner scanner = new Scanner(System.in);'),
    askText: (type = text, scanner = 'scanner'): Shape =>
      id === 'java'
        ? shape('ask-text', 'ask', 'Read some text', [fixed(`${type} `), slot('name', 'where the answer goes'), fixed(' = '), fixed(`${scanner}.nextLine()`), end], 'String name = scanner.nextLine();')
        : shape('ask-text', 'ask', 'Read some text', [fixed(`${type} `), slot('name', 'where the answer goes'), fixed(' = '), fixed('Console.ReadLine()'), end], 'string name = Console.ReadLine();'),
    askNumber: (type = 'int', scanner = 'scanner'): Shape => {
      const command = id === 'java' ? `${scanner}.${type === 'double' ? 'nextDouble' : 'nextInt'}()` : `${type === 'var' ? 'int' : type}.Parse(Console.ReadLine())`
      return shape('ask-number', 'ask', 'Read a number', [fixed(`${type} `), slot('name', 'where the answer goes'), fixed(' = '), fixed(command), end], id === 'java' ? 'int age = scanner.nextInt();' : 'int age = int.Parse(Console.ReadLine());')
    },
    scan: (hasAnd = true) => shape('ask', 'ask', 'Read an answer', [fixed('scanf('), slot('"%d"', '%d whole number, %lf double, %s one word'), fixed(', '), ...(hasAnd ? [fixed('&')] : []), slot('name', 'the box it goes in'), fixed(')'), end], 'scanf("%d", &age);'),
    fgets: () => shape('ask-line', 'ask', 'Read a whole line', [fixed('fgets('), slot('name', 'the text box it goes in'), fixed(', '), slot('size', 'how much room the box has'), fixed(', stdin)'), end], 'fgets(name, 20, stdin);'),
    cin: () => shape('ask', 'ask', 'Read an answer', [fixed('cin >> '), slot('name', 'the box it goes in'), end], 'cin >> age;'),
    getline: () => shape('ask-line', 'ask', 'Read a whole line', [fixed('getline('), fixed('cin'), fixed(', '), slot('name', 'the text box it goes in'), fixed(')'), end], 'getline(cin, name);'),

    // Decide
    if: () => shape('if', 'decide', 'Do it only if', [fixed('if ('), slot('condition', 'something true or false'), fixed(')'), brace], 'if (score > 5) {'),
    elseIf: (lead = '} ') => shape('else-if', 'decide', 'Otherwise, if', [...(lead ? [fixed(lead)] : []), fixed('else if ('), slot('condition', 'another thing to test'), fixed(')'), brace], '} else if (score > 2) {'),
    else: (lead = '} ') => shape('else', 'decide', 'Otherwise', [...(lead ? [fixed(lead)] : []), fixed('else'), brace], '} else {'),
    switch: () => shape('switch', 'decide', 'Pick by value', [fixed('switch ('), slot('value', 'what to look at'), fixed(')'), brace], 'switch (day) {'),
    case: () => shape('case', 'decide', 'One of the choices', [fixed('case '), slot('value', 'do this when it matches'), fixed(':')], 'case 1:'),

    // Repeat
    for: (counter = 'i', type = 'int') =>
      shape('for', 'repeat', 'Repeat a number of times', [fixed('for ('), fixed(`${type} `), slot(counter, 'a name for the counter'), fixed(' = '), slot('0', 'where to start'), fixed('; '), slot(`${counter} < times`, 'keep going while this is true'), fixed('; '), slot(`${counter}++`, 'what changes after each round'), fixed(')'), brace], 'for (int i = 0; i < 3; i++) {'),
    each: (type = { java: 'int', csharp: 'var', cpp: 'auto', c: '' }[id]) =>
      shape('each', 'repeat', 'Repeat for each thing', [fixed(id === 'csharp' ? 'foreach (' : 'for ('), fixed(`${type} `), slot('item', 'a name for the current one'), fixed(id === 'csharp' ? ' in ' : ' : '), slot('list', 'what to go through'), fixed(')'), brace], { java: 'for (int num : nums) {', csharp: 'foreach (var num in nums) {', cpp: 'for (auto num : nums) {', c: '' }[id]),
    while: () => shape('while', 'repeat', 'Repeat while true', [fixed('while ('), slot('condition', 'keep going while this is true'), fixed(')'), brace], 'while (lives > 0) {'),

    // Functions and the parts around them
    function: (type = 'int', lead = method) => shape('function', 'function', 'Make your own command', [fixed(`${lead}${type} `), slot('name', 'what to call it'), fixed('('), slot('inputs', 'the type and name of each thing it’s given'), fixed(')'), brace], `${method}int ${area}(int width, int height) {`),
    return: () => shape('return', 'function', 'Hand back an answer', [fixed('return '), slot('value', 'the answer'), end], 'return width * height;'),
    call: () => shape('return', 'function', 'Leave the function', [fixed('return'), end], 'return;'),
    main: () => (id === 'java' ? shape('main', 'function', 'Where the program starts', [fixed('public static void '), fixed('main('), fixed('String[] args'), fixed(')'), brace], 'public static void main(String[] args) {') : shape('main', 'function', 'Where the program starts', [fixed('int '), fixed('main('), fixed(')'), brace], 'int main() {')),
    class: (lead = id === 'java' ? 'public ' : '', word = id === 'c' ? 'struct' : 'class') => shape('class', 'function', id === 'java' ? 'Wrap your program' : 'Make your own kind of thing', [fixed(`${lead}${word} `), slot('Name', 'starts with a capital letter'), brace], `${{ java: 'public class Main', csharp: 'class Dog', cpp: 'class Dog', c: 'struct Dog' }[id]} {`),
    new: (type = 'Dog') => shape('new', 'function', 'Make one of your own things', [fixed(`${type} `), name, fixed(' = '), fixed(`new ${type}(`), slot('inputs', 'what it’s given, or nothing'), fixed(')'), end], 'Dog rex = new Dog("Rex");'),
    import: () => shape('import', 'function', 'Bring in a toolkit', [fixed('import '), slot('toolkit', 'its full name'), end], 'import java.util.Scanner;'),
    include: () => shape('import', 'function', 'Bring in a toolkit', [fixed('#include '), fixed('<'), slot('toolkit', 'its name'), fixed('>')], id === 'c' ? '#include <stdio.h>' : '#include <iostream>'),
    using: () => shape('using', 'function', 'Use short names', [fixed('using namespace '), fixed('std'), end], 'using namespace std;'),
  }

  const lists: Record<Dialect['id'], (() => Shape)[]> = {
    java: [make.store, make.text, make.set, make.change, make.increment, make.list, make.space, make.item, make.growing, make.append, make.lookup, make.put, make.show, make.scanner, make.askText, make.askNumber, make.if, make.elseIf, make.else, make.switch, make.case, make.for, make.each, make.while, make.class, make.main, make.function, make.return, make.import],
    c: [make.store, make.text, () => make.space('char'), make.empty, make.set, make.change, make.increment, make.list, make.item, make.pointer, make.show, make.showValue, make.scan, make.fgets, make.if, make.elseIf, make.else, make.switch, make.case, make.for, make.while, make.include, make.main, make.function, make.return, make.class],
    cpp: [make.store, make.text, make.empty, make.set, make.change, make.increment, make.list, make.item, make.growing, make.append, make.lookup, () => make.show('endl'), make.cin, make.getline, make.if, make.elseIf, make.else, make.switch, make.case, make.for, make.each, make.while, make.include, make.using, make.main, make.function, make.return, make.class],
    csharp: [make.store, make.text, make.set, make.change, make.increment, make.list, make.space, make.item, make.growing, make.append, make.lookup, make.show, make.askText, make.askNumber, make.if, make.elseIf, make.else, make.switch, make.case, make.for, make.each, make.while, make.function, make.return, make.class, make.new],
  }

  /** Words that begin a line, in the order they’re guessed while still being typed. */
  const starts: [string, () => Shape][] = [
    ['if', make.if],
    ['for', make.for],
    ...(id === 'csharp' ? ([['foreach', make.each]] as [string, () => Shape][]) : []),
    ['while', make.while],
    ['switch', make.switch],
    ['return', make.return],
    ...({
      java: [['System', make.show], ['Scanner', make.scanner], ['ArrayList', make.growing], ['HashMap', make.lookup], ['import', make.import]],
      csharp: [['Console', make.show], ['List', make.growing], ['Dictionary', make.lookup]],
      c: [['printf', make.show], ['scanf', make.scan], ['fgets', make.fgets], ['struct', make.class]],
      cpp: [['cout', () => make.show('endl')], ['cin', make.cin], ['getline', make.getline], ['vector', make.growing], ['map', make.lookup], ['using', make.using]],
    }[id] as [string, () => Shape][]),
    ['class', () => make.class('')],
    ['case', make.case],
  ]
  const types = [...dialect.types].sort((a, b) => b.length - a.length)

  function detectShape(lines: string[], index: number): Shape | null {
    const line = (lines[index] ?? '').trimStart()
    if (!line || /^(\/|\*(\s|\/|$))/.test(line)) return null
    const others = lines.filter((_, position) => position !== index).join('\n')

    if (line.startsWith('#')) return isPointy && isStartOf(line.replace(/\s/g, ''), '#include', 1) && !line.includes('"') ? make.include() : null

    // `} else {` carries on from the block above.
    const closed = /^\}\s*(?=[a-z])/.exec(line)
    const rest = closed ? line.slice(closed[0].length) : line
    if (/^(el|els|else)$/.test(rest) || /^else\b/.test(rest)) {
      const lead = closed ? '} ' : ''
      const after = rest.slice(4).trim()
      if (after === 'i' || /^if\b/.test(after)) return blockOnly(rest, make.elseIf(lead))
      return after === '' || after.startsWith('{') ? make.else(lead) : null
    }
    if (line.startsWith('}')) return null

    // `*p = 5;` fills the box p points to.
    if (isPointy && /^\*\s*\w+\s*=(?!=)/.test(line)) return make.set()
    const word = /^[A-Za-z_]\w*/.exec(line)?.[0]
    if (!word) return null
    const tail = line.slice(word.length)
    const isMine = new RegExp(`\\b${word}\\b`).test(others) && !dialect.keywords.has(word)

    if (tail === '' && !isMine) {
      const found = word.length > 1 ? starts.find(([start]) => start.startsWith(word)) : undefined
      if (found) return found[0] === 'for' ? loop(line) : found[1]()
    }

    switch (word) {
      case 'if':
        return blockOnly(line, make.if())
      case 'while':
        return blockOnly(line, make.while())
      case 'switch':
        return blockOnly(line, make.switch())
      case 'for':
        return blockOnly(line, loop(line))
      case 'case':
        return make.case()
      case 'default':
      case 'break':
      case 'continue':
      case 'do':
      case 'try':
      case 'throw':
        return null
      case 'return':
        return /^\s*;/.test(tail) ? make.call() : make.return()
    }
    if (word === 'foreach' && id === 'csharp') return blockOnly(line, make.each(/^\s*\(\s*(\w+)\s/.exec(tail)?.[1]))
    if (id === 'java' && word === 'import') return make.import()
    if (id === 'cpp' && word === 'using') return make.using()

    const showing = shows(line)
    if (showing) return showing
    const asking = asks(line)
    if (asking) return asking
    return declares(line, others, lines, index) ?? changes(line, word, tail, isMine)
  }

  /** A one-line `if (x) return;` is fine, but isn’t the shape the guide teaches. */
  function blockOnly(line: string, found: Shape): Shape | null {
    const after = afterBrackets(line)
    return after && !after.startsWith('{') ? null : found
  }

  function loop(line: string): Shape {
    const inside = /^for\s*\(\s*(?:const\s+)?((?:[A-Za-z_]\w*)(?:<[^>]*>)?(?:\[\])?)\s*&?\s*(\w*)\s*(.?)/.exec(line)
    if (!inside) return make.for()
    const [, type, counter, sign] = inside as unknown as [string, string, string, string]
    // `for (in` is on its way to `for (int`.
    const isTyping = counter === '' && !/\s$/.test(line)
    const isEach = id !== 'c' && id !== 'csharp' && (sign === ':' || (counter === '' && !isTyping && ['String', 'string', 'auto', 'char', 'var'].includes(type)))
    if (isEach) return make.each(type)
    if (isTyping) return make.for('i', types.find((known) => known.startsWith(type) && known !== 'void') ?? type)
    return make.for(counter || 'i', type)
  }

  function shows(line: string): Shape | null {
    if (id === 'cpp') {
      if (!/^cout\b/.test(line)) return null
      return make.show(/;\s*$/.test(line) && !/<<\s*endl\s*;\s*$/.test(line) ? '' : 'endl')
    }
    if (id === 'c') {
      if (!/^printf\b/.test(line)) return null
      const literal = /^printf\s*\(\s*"((?:[^"\\]|\\.)*)("?)\s*(,?)/.exec(line)
      return literal && (literal[3] || /%[-+ 0#.\d]*l*[a-zA-Z]/.test(literal[1]!)) ? make.showValue() : make.show()
    }
    const other = (id === 'java' ? ['System.out.println', 'System.out.printf', 'System.out.print'] : ['Console.WriteLine', 'Console.Write']).find((command) => line.startsWith(command) && !/^\w/.test(line.slice(command.length)))
    return other || isStartOf(line, show, 3) ? make.show(other) : null
  }

  function asks(line: string): Shape | null {
    if (/^scanf\b/.test(line) && id === 'c') return make.scan(!/^scanf\s*\(\s*"%\d*s"/.test(line))
    if (/^fgets\b/.test(line) && id === 'c') return make.fgets()
    if (/^cin\b/.test(line) && id === 'cpp') return />>.*>>/.test(line) || /^cin\s*\./.test(line) ? null : make.cin()
    return /^getline\b/.test(line) && id === 'cpp' ? make.getline() : null
  }

  /** Lines that start with a type, and what they turn out to be. */
  function declares(line: string, others: string, lines: string[], index: number): Shape | null {
    const lead = /^(?:(?:public|private|protected|static|final|const|readonly)\s+)+/.exec(line)?.[0] ?? ''
    const body = line.slice(lead.length)
    const isTop = !/^\s/.test(lines[index]!)
    const hasMain = /\bmain\s*\(/.test(others)
    if (id === 'java' && /^public\b|^(pu|pub|publ|publi)$/.test(line)) {
      if (/^public\s+class\b/.test(line) || (!/\bclass\b/.test(others) && !/^public\s+s/.test(line))) return make.class('public ')
      if (!hasMain && isStartOf(line.replace(/\s+/g, ' ').replace(/\s*\(.*$/, ''), 'public static void main', 2)) return make.main()
      if (/^pu\w*$/.test(line)) return make.function('int', 'public ')
    }
    if (id === 'java' && /^(st|sta|stat|stati|static)$/.test(line)) return make.function()
    if (lead && /^(c|cl|cla|clas|class)$|^class\s/.test(body)) return make.class(lead.replace(/\s+/g, ' '))
    if (/^(class|struct)\b/.test(line)) return /^struct\s+\w+\s+\w/.test(line) ? null : make.class('', /^\w+/.exec(line)![0])
    if (lead && !body) return id === 'java' && /static|public/.test(lead) ? make.function('int', lead.replace(/\s+/g, ' ')) : make.store(`${lead.trim()} int`)

    const wide = lead.replace(/\s+/g, ' ')
    const generic = /^(ArrayList|List|vector|HashMap|Map|Dictionary|map|unordered_map)\s*</.exec(body)
    if (generic) {
      const inside = /<([^<>]*)>/.exec(body)
      if (/<[^<>]*</.test(body.split('=')[0]!)) return null
      const base = generic[1]!
      if (/^(HashMap|Map|Dictionary|map|unordered_map)$/.test(base)) return /=\s*(new\s+\w+\s*<[^>]*>\s*(\(\s*\)\s*)?)?\{/.test(body) ? null : make.lookup(`${wide}${base}`, inside?.[1])
      return make.growing(`${wide}${base}`, inside?.[1], /=\s*(new\s+\w+\s*<[^>]*>\s*(\(\s*\)\s*)?)?\{|=\s*$/.test(body) && (id === 'cpp' || /\{/.test(body)))
    }
    if (id === 'java' && /^Scanner(\s|$)/.test(body)) return make.scanner()

    const mine = [...others.matchAll(/\b(?:class|struct)\s+([A-Za-z_]\w*)/g)].map((match) => match[1]!)
    const known = [...types, ...(dialect.textType ? [dialect.textType] : []), ...mine.map((kind) => `(?:struct )?${kind}`)]
    const found = new RegExp(`^((?:(?:unsigned|long|short|signed)\\s+)*(?:${known.join('|')}))(?![\\w.])(\\s*\\[\\s*\\])?(.*)$`).exec(body)
    if (!found) {
      // `in`, `dou` and `Str` are on their way to a type.
      const half = /^[A-Za-z_]\w+$/.test(body) ? [dialect.textType, 'int', 'double', dialect.boolType, ...types].find((type) => type?.startsWith(body)) : undefined
      if (!half) return null
      return isPointy && isTop && !hasMain && half === 'int' ? make.main() : half === 'void' ? make.function('void', wide || method) : half === dialect.textType || (id === 'c' && half === 'char') ? make.text(`${wide}${half}`) : make.store(`${wide}${half}`)
    }
    const type = `${wide}${found[1]!.replace(/\s+/g, ' ')}`
    const plain = found[1]!
    const isList = !!found[2]
    const rest = found[3]!
    if (/^\s*\*/.test(rest)) return isPointy && !/^\s*\*\s*\*/.test(rest) && !/\(/.test(rest) && !/=\s*[^&\s]/.test(rest) && !/;/.test(rest.split('=')[0]!) ? make.pointer(type) : null
    const [, called, after] = /^\s*&?\s*(\w*)\s*(.*)$/.exec(rest)!
    const isMain = isStartOf(called!, 'main', 2)

    if (after!.startsWith('(') || plain === 'void') {
      if (id === 'java' ? /static\s+void$/.test(type) && isMain && !hasMain && lead.includes('public') : isPointy && isMain && !hasMain) return /^\(\s*[^\s)]/.test(after!) && isPointy ? null : make.main()
      if (id === 'cpp' && mine.includes(plain) && !/\{\s*$/.test(after!)) return null
      const closes = afterBrackets(after!)
      return closes && !closes.startsWith('{') ? null : make.function(plain, wide || (isTop || id !== 'java' ? '' : lead))
    }
    if (isPointy && isTop && !hasMain && plain === 'int' && (called === '' || (isMain && after === ''))) return make.main()
    if (id === 'java' && lead.includes('static') && after === '') return make.function(plain, wide)

    if (isPointy && after!.startsWith('[')) {
      if (/^\[[^\]]*\]\s*\[/.test(after!)) return null
      const isText = plain === 'char'
      if (/^\[\s*\]/.test(after!)) return isText && !/=\s*\{/.test(after!) ? make.text(type) : make.list(type)
      if (/^\[[^\]]+\]\s*=/.test(after!)) return isText && !/=\s*\{/.test(after!) ? make.text(type, /^\[[^\]]+\]/.exec(after!)![0]) : null
      return make.space(type)
    }
    if (after!.startsWith(';')) return make.empty(type)
    if (after!.startsWith(',')) return null
    const value = /^=\s*(.*)$/.exec(after!)?.[1] ?? ''
    if (isList) return isStartOf(value, 'new ', 1) ? (/^new\s+\w+\s*\[\s*\]/.test(value) ? null : make.space(type)) : make.list(type)
    if (mine.includes(plain)) return isPointy ? null : value && !isStartOf(value, 'new ', 1) ? make.store(type) : make.new(type)
    const asked = reads(type, plain, value, others)
    if (asked) return asked
    if (id === 'c' && plain === 'char' && !/^'/.test(value)) return make.text(type)
    return plain === dialect.textType && !/^[^"]/.test(value) ? make.text(type) : make.store(type)
  }

  /** `String name = scanner.nextLine();` and `int age = int.Parse(Console.ReadLine());` */
  function reads(type: string, plain: string, value: string, others: string): Shape | null {
    if (id === 'java') {
      const scanner = /\bScanner\s+(\w+)/.exec(others)?.[1]
      if (!scanner || value.length < 3 || !isStartOf(value, `${scanner}.`)) return null
      const found = plain === 'String' ? make.askText(type, scanner) : make.askNumber(type, scanner)
      const command = found.parts.at(-2) as { fixed: string }
      return isStartOf(value, command.fixed) ? found : null
    }
    if (id !== 'csharp' || value.length < 3) return null
    if (isStartOf(value, 'Console.ReadLine()') && plain !== 'int' && plain !== 'double') return make.askText(type)
    const parse = `${plain === 'var' ? 'int' : plain}.Parse(Console.ReadLine())`
    return ['int', 'double', 'decimal', 'var'].includes(plain) && isStartOf(value, parse, 4) ? make.askNumber(type) : null
  }

  /** Lines that start with a name the learner made. */
  function changes(line: string, word: string, tail: string, isMine: boolean): Shape | null {
    if (add && new RegExp(`^\\.(${[...add].map((_, at) => escape(add.slice(0, at + 1))).join('|')})?$|^\\.${add}\\s*\\(`).test(tail)) return make.append()
    if (id === 'java' && /^\.(p|pu)$|^\.put\s*(\(|$)/.test(tail)) return make.put()
    const target = /^[A-Za-z_][\w.]*(\[[^\]]*\](?=\s*[-+*/%]))?/.exec(line)![0]
    const rest = line.slice(target.length)
    if (/^\s*\[/.test(rest)) return /^\s*\[[^\]]*\]\s*(\[|[-+*/]=?|=[^\s]*=)/.test(rest) ? null : make.item()
    const sign = /^\s*(\+\+|--)/.exec(rest)?.[1]
    if (sign) return make.increment(sign)
    const change = /^\s*([-+*/%])(=|\s*$)/.exec(rest)?.[1]
    if (change) return make.change(change)
    if (/^\s*=(?!=)/.test(rest)) return make.set()
    return isMine && target === word && /^\s*$/.test(rest) ? make.set() : null
  }

  return { shapes: lists[id].map((build) => build()), detectShape }
}
