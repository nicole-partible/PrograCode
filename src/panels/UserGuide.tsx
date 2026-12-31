import { type ReactNode, useRef, useState } from 'react'
import { type Concept, conceptNames } from '../lib/concepts'
import { Icon } from './Icon'
import { tabs } from './tabs'

const colours: [Concept, string][] = [
  ['store', 'Puts a value in a named box, or changes it.'],
  ['show', 'Puts something on the screen.'],
  ['ask', 'Waits for whoever is using the program to type an answer.'],
  ['decide', 'Runs some lines only when something is true.'],
  ['repeat', 'Runs the same lines again and again.'],
  ['function', 'Gives some lines a name, or uses lines that already have one.'],
]

interface Topic {
  title: string
  page: ReactNode
}

export const topics: Topic[] = [
  {
    title: 'Getting started',
    page: (
      <>
        <p>Write code, and see what it means and what it does as you go.</p>
        <ol className="guide-steps">
          <li>Pick a language at the top of the page. Each one keeps its own code.</li>
          <li>Type your code, or pick an example to start from.</li>
          <li>Read what each line means in the panel next to your code. It changes as you type.</li>
          <li>Press Run to see what the program shows, or Step through to watch it line by line.</li>
        </ol>
        <p>Your code stays in this browser, so it’s still here when you come back.</p>
      </>
    ),
  },
  {
    title: 'The tabs',
    page: (
      <>
        <p>Each tab shows the same program in a different way.</p>
        <dl className="guide-list">
          {tabs.map(({ id, label, about }) => (
            <div key={id}>
              <dt>{label}</dt>
              <dd>{about}</dd>
            </div>
          ))}
        </dl>
      </>
    ),
  },
  {
    title: 'Syntax hints',
    page: (
      <>
        <p>The space under your code shows how to write the line you’re on.</p>
        <dl className="guide-list">
          <div>
            <dt>An empty line</dt>
            <dd>Pick what the line should do, and it’s started for you.</dd>
          </div>
          <div>
            <dt>Solid pieces</dt>
            <dd>
              These never change. Press <kbd>Tab</kbd> to add the next one.
            </dd>
          </div>
          <div>
            <dt>Holes</dt>
            <dd>These are yours to fill, with your own names and values.</dd>
          </div>
          <div>
            <dt>Peek</dt>
            <dd>After you’ve typed a pattern a few times, its pieces start to hide, so you recall them yourself. Peek brings them back.</dd>
          </div>
        </dl>
        <p>The menu beside the hints keeps them always on, or turns them off.</p>
      </>
    ),
  },
  {
    title: 'Animation',
    page: (
      <>
        <p>The Animation tab reads your program from top to bottom, and follows along while you type.</p>
        <dl className="guide-list">
          <div>
            <dt>Watch one line</dt>
            <dd>Click its line number, or highlight it. Highlight more lines to watch just those.</dd>
          </div>
          <div>
            <dt>Go at your own pace</dt>
            <dd>Press Pause, then use Back and Next.</dd>
          </div>
          <div>
            <dt>See any syntax</dt>
            <dd>Open the list below the diagram, and pick one to watch.</dd>
          </div>
        </dl>
      </>
    ),
  },
  {
    title: 'Running a program',
    page: (
      <>
        <p>Run goes straight to the end. Step through starts at the first line and plays from there.</p>
        <dl className="guide-list">
          <div>
            <dt>The slider</dt>
            <dd>Drag it to go back or ahead to any step.</dd>
          </div>
          <div>
            <dt>The boxes</dt>
            <dd>Each one is a name and what it holds at that step. The one that just changed stands out.</dd>
          </div>
          <div>
            <dt>The tables, in SQL</dt>
            <dd>You see which rows a line keeps, takes out, adds or changes. SQL starts a question at FROM, so the steps do too, and SELECT comes near the end.</dd>
          </div>
          <div>
            <dt>Questions</dt>
            <dd>When your program asks for something, type the answer below what it shows.</dd>
          </div>
          <div>
            <dt>Endless loops</dt>
            <dd>A program is stopped after 5 seconds, so it can’t get stuck.</dd>
          </div>
        </dl>
      </>
    ),
  },
  {
    title: 'Fixing mistakes',
    page: (
      <>
        <p>A mistake is underlined in red, and explained below your code.</p>
        <ul className="guide-steps">
          <li>Click the line number in the explanation to go there.</li>
          <li>If there’s a button beside it, that button makes the change for you.</li>
          <li>
            To undo a change, press <kbd>Ctrl</kbd> + <kbd>Z</kbd>.
          </li>
        </ul>
        <p>A line you’re still typing isn’t marked until you move on.</p>
      </>
    ),
  },
  {
    title: 'What the colours mean',
    page: (
      <>
        <p>Each colour is one idea. It’s the same in your code, the explanations and the diagrams.</p>
        <dl className="guide-list">
          {colours.map(([concept, about]) => (
            <div key={concept}>
              <dt className={`key of-${concept}`}>{conceptNames[concept]}</dt>
              <dd>{about}</dd>
            </div>
          ))}
        </dl>
      </>
    ),
  },
  {
    title: 'Keyboard',
    page: (
      <>
        <p>On a Mac, use Command where it says Ctrl.</p>
        <dl className="guide-list">
          <div>
            <dt>
              <kbd>Ctrl</kbd> + <kbd>Enter</kbd>
            </dt>
            <dd>Run the program</dd>
          </div>
          <div>
            <dt>
              <kbd>Tab</kbd>
            </dt>
            <dd>Add the next solid piece, or move the line in</dd>
          </div>
          <div>
            <dt>
              <kbd>Shift</kbd> + <kbd>Tab</kbd>
            </dt>
            <dd>Move the line back out</dd>
          </div>
          <div>
            <dt>
              <kbd>Ctrl</kbd> + <kbd>Z</kbd>
            </dt>
            <dd>Undo</dd>
          </div>
          <div>
            <dt>
              <kbd>Esc</kbd>, then <kbd>Tab</kbd>
            </dt>
            <dd>Leave the code and go to the next button</dd>
          </div>
        </dl>
      </>
    ),
  },
]

/** The button in the header, and the window it opens. */
export function UserGuide() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [current, setCurrent] = useState(topics[0]!)
  const close = () => dialog.current?.close()
  return (
    <>
      <button className="with-icon" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <Icon name="guide" />
        User guide
      </button>
      {/* A click on the dialog itself is a click outside the frame. */}
      <dialog ref={dialog} className="guide" aria-labelledby="guide-title" onClick={(event) => event.target === event.currentTarget && close()}>
        <div className="guide-frame">
          <header className="guide-head">
            <h2 id="guide-title">User guide</h2>
            <button className="guide-close" aria-label="Close the user guide" onClick={close}>
              <Icon name="close" />
            </button>
          </header>
          <nav className="guide-topics" aria-label="Topics">
            {topics.map((topic) => (
              <button key={topic.title} aria-current={topic === current || undefined} onClick={() => setCurrent(topic)}>
                {topic.title}
              </button>
            ))}
          </nav>
          {/* A new key goes back to the top of the page. */}
          <article key={current.title} className="guide-page">
            <h3>{current.title}</h3>
            {current.page}
          </article>
        </div>
      </dialog>
    </>
  )
}
