# PrograCode

A place to write Python for people who learn by seeing. It shows what each line means, what shape it should have, and what it does when it runs.

![A Python program with its running step, boxes and output](docs/screenshot.jpg)

## What it does

- **Explains as you type.** Every line is retold in plain words. Loops and ifs wrap around the lines they control.
- **Shows the shape of each line.** Solid pieces never change, and holes are yours to fill. After you've typed a shape a few times, the pieces start to hide, so you recall them yourself. Peek brings them back.
- **Uses one colour per idea.** Blue stores, pink shows, teal asks, yellow decides, green repeats, violet is for functions. The colours match in the code, the guide, the explanations and the timeline.
- **Runs one step at a time.** Watch each box change, see `total + n` become `3 + 4` become `7`, and drag the timeline back to look again.
- **Catches common mistakes.** Missing colons, `=` instead of `==`, spelling slips, using `input()` as a number. Most have a one-click fix.

Python runs inside the browser, using [Pyodide](https://pyodide.org). There is no server, and code never leaves the learner's computer.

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
| `npm test` | Runs the tests, including real Python programs |
| `npm run lint` | Checks code style |
| `npm run typecheck` | Checks types |
| `npm run build` | Builds the finished site into `dist` |

## Where things are

```
src/
  App.tsx       puts the pieces together
  editor/       the code editor, its highlighter and the text after the cursor
  panels/       what you see beside and below the editor
  lib/          the thinking: explanations, shapes, mistakes, memory
  runner/       runs Python in the background and records each step
```

Good places to start:

- Change an explanation: `src/lib/explain.ts`
- Add a syntax shape: `src/lib/shapes.ts`
- Catch another mistake: `src/lib/checks.ts`
- Add an example: `src/lib/examples.ts`

## Keyboard

- `Ctrl` + `Enter` runs the program.
- `Tab` adds the next solid piece, or moves the line in.
- To leave the editor by keyboard, press `Esc`, then `Tab`.

## Known limits

- Python only, for now.
- The first 1,000 steps of a program can be replayed. Longer programs still finish.
- Programs stop after 5 seconds, so endless loops can't freeze the page.
- Toolkits that come with Python work, like `random` and `math`. Ones you'd install, like `numpy`, don't.

## Working on it

See [CONTRIBUTING.md](CONTRIBUTING.md) for branches and pull requests.

## License

[MIT](LICENSE)
