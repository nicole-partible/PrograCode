# PrograCode

A place to write code for people who learn by seeing. It shows what each line means, what shape it should have, and what it does when it runs.

Pick Python, JavaScript, Java, C, C++, C# or SQL.

![A program with its running step, boxes and output](docs/screenshot.jpg)

## What it does

- **Explains as you type.** Every line is retold in plain words. Loops and ifs wrap around the lines they control.
- **Draws every line.** The Animation tab reads your whole program from top to bottom, as moving diagrams with your own names and values in them: a value drops into a box, a loop goes round, a function works like a machine. It quietly tries your program out, with likely answers to its questions, so you can see what each name holds. It follows along with every key you type. Highlight a line, or click its number, to watch only that one. Every syntax is drawn below, ready to play.
- **Shows the shape of each line.** Solid pieces never change, and holes are yours to fill. After you've typed a shape a few times, the pieces start to hide, so you recall them yourself. Peek brings them back.
- **Uses one colour per idea.** Blue stores, plum shows, orange asks, olive decides, green repeats, violet is for functions. The colours match in the code, the hints, the explanations and the diagrams.
- **Runs one step at a time.** Watch each box change, see `total + n` become `3 + 4` become `7`, and drag the timeline back to look again.
- **Catches common mistakes.** Missing colons and semicolons, `=` instead of `==`, spelling slips, text used as a number, words from another language. Most have a one-click fix.
- **Has data to practise SQL with.** 50 tables, from students and orders to movies and planets, are ready to use by name. The Tables tab shows what's in each one, and every run starts with fresh copies. When a question runs, you see its rows get picked, matched, grouped and sorted, one part at a time.

Each language keeps its own code, examples and hints. The User guide button at the top explains every part of the page, and night mode is right beside it.

## How each language runs

Everything runs inside the browser. There is no server, and code never leaves the learner's computer.

| Language | What runs it |
| --- | --- |
| Python | Real Python, using [Pyodide](https://pyodide.org) |
| JavaScript | The browser's own JavaScript, without a web page around it |
| Java, C, C++, C# | A small engine written for PrograCode. It covers what beginners use, not the whole language. |
| SQL | Real SQLite, using [sql.js](https://sql.js.org) |

The tests compare the engine's output with output saved from `javac`, `gcc`, `g++` and `dotnet`.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app and reloads as you edit |
| `npm test` | Runs the tests, including real Python, JavaScript and SQL programs |
| `npm run lint` | Checks code style |
| `npm run typecheck` | Checks types |
| `npm run build` | Builds the finished site into `dist` |

## Where things are

```
src/
  App.tsx       the header and the language picker
  Workspace.tsx puts the editor and panels together for one language
  editor/       the code editor, its highlighter and the text after the cursor
  panels/       what you see beside and below the editor
  drawings/     the moving diagrams, and which one goes with each line of a program
  languages/    one folder per language: explanations, shapes, mistakes, examples, how it runs
  lib/          what every language shares, such as matching shapes and remembering progress
  runner/       runs programs in the background and records each step
```

Good places to start:

- Change an explanation: `explain.ts` in the language's folder
- Add a syntax shape: `shapes.ts`, and its drawing in `src/drawings`
- Catch another mistake: `checks.ts`
- Add an example: `examples.ts`
- Change the practice tables: `src/languages/sql/practice.txt`

Java, C, C++ and C# share the first three, in `src/languages/clike`. To add a language, see [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-language).

## Keyboard

- `Ctrl` + `Enter` runs the program.
- `Tab` adds the next solid piece, or moves the line in.
- To leave the editor by keyboard, press `Esc`, then `Tab`.

## Known limits

- Java, C, C++ and C# cover the beginner parts: values, text, lists, lookup tables, ifs, loops, functions and simple classes. Inheritance, lambdas, templates, `#define` and `malloc` don't work yet.
- JavaScript has no web page, so `document` and buttons aren't there.
- The first 1,000 steps of a program can be replayed. Longer programs still finish.
- Programs stop after 5 seconds, so endless loops can't freeze the page.
- SQL is SQLite's kind. Other databases differ in small ways, such as `TOP` instead of `LIMIT`, or stricter column types.
- In Python, toolkits that come with it work, like `random` and `math`. Ones you'd install, like `numpy`, don't.

## Working on it

See [CONTRIBUTING.md](CONTRIBUTING.md) for branches and pull requests.

## License

[MIT](LICENSE)
