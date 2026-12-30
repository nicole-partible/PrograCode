import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { sceneFor } from '../drawings'
import type { Found } from '../drawings/found'
import { piecesAt, readLine } from '../drawings/line'
import { exampleProgram, readProgram } from '../drawings/program'
import { HEIGHT, WIDTH } from '../drawings/things'
import type { Language } from '../languages/types'
import { type Concept, conceptNames } from '../lib/concepts'
import type { Meaning, Seg } from '../lib/meaning'
import { back, onward, type Reading, start } from '../lib/reading'
import type { Shape } from '../lib/shapes'
import { ShapeStrip } from './ShapeStrip'
import { caughtUp, type Mode, opened, type Place, settled, type Watching } from './watching'
import { Words } from './Words'

const order: Concept[] = ['store', 'show', 'ask', 'decide', 'repeat', 'function']

interface Props {
  language: Language
  lines: string[]
  meanings: Meaning[]
  /** What was in each box when the program was tried out. */
  found: Found | null
  /** Where the learner last put the cursor, or what they highlighted. */
  place: Place | null
  /** Says which line of the code is being read, counted from 1. */
  onReading: (line: number | null) => void
  /** The learner wants the whole program, whatever is highlighted. */
  onWhole: () => void
}

/** Long enough to read the sentence and still look at the drawing. */
const timeFor = (text: Seg[]) => Math.max(2400, 1100 + wordsIn(text) * 270)
const wordsIn = (text: Seg[]) => text.map((seg) => (typeof seg === 'string' ? seg : seg.code)).join('').split(/\s+/).length

/** A moment to look at the empty paper, before things start to happen. */
const FIRST = 450
/** How much longer it stays with a line that was just typed, in case there’s more to come. */
const LINGER = 2000

/** The whole program, drawn and moving, line by line. It follows what the learner types and highlights. */
export function AnimationPanel({ language, lines, meanings, found, place, onReading, onWhole }: Props) {
  const isCalm = usePrefersCalm()
  const top = useRef<HTMLDivElement>(null)
  const playButton = useRef<HTMLButtonElement>(null)

  const program = useMemo(() => readProgram(language, lines, meanings, found), [language, lines, meanings, found])
  const first = useMemo(() => exampleProgram(language, language.shapes[0]!), [language])
  const own = { program, lines, place }
  const [watching, setWatching] = useState(() => opened(own, first, isCalm))
  const now = caughtUp(watching, own, first, isCalm)
  if (now !== watching) setWatching(now)

  const { example, reading, mode } = now
  const { scope, step } = reading
  const track = example ?? program
  const { shape, parts, line, scene } = track.draw(reading.line, scope === 'typed')
  const current = scene.beats[Math.max(step, 0)]!

  const show = (next: Reading, nextMode: Mode) => setWatching({ ...now, reading: settled(next, isCalm), mode: nextMode })
  const next = useMemo(() => onward(track, reading), [track, reading])
  // The moment before the first step looks like the first step already, so the buttons skip it.
  const after = useMemo(() => onward(track, settled(reading, true)), [track, reading])
  const before = useMemo(() => back(track, reading), [track, reading])
  const isPlaying = mode === 'play' && next !== null
  const isWaiting = scope === 'typed' && step === scene.beats.length - 1
  const wait = step < 0 ? FIRST : timeFor(current.say) + (isWaiting ? LINGER : 0)
  useEffect(() => {
    if (!next || (mode !== 'play' && step >= 0)) return
    const timer = setTimeout(() => setWatching((latest) => ({ ...latest, reading: settled(next, isCalm) })), wait)
    return () => clearTimeout(timer)
  }, [next, mode, step, wait, isCalm])

  // The line that’s being read is marked in the code. An edit can move it, so it’s told again after each one.
  const marked = example ? null : reading.line + 1
  useEffect(() => onReading(marked), [onReading, marked, program])
  useEffect(() => () => onReading(null), [onReading])

  const pick = useCallback(
    (picked: Shape) => {
      const program = exampleProgram(language, picked)
      setWatching((latest) => ({ ...latest, example: program, reading: settled(start(program, 'all', latest.reading.take + 1), isCalm), mode: isCalm ? latest.mode : 'play' }))
      top.current?.scrollIntoView({ block: 'start' })
    },
    [language, isCalm],
  )
  const readAll = () => {
    setWatching({ ...now, example: null, reading: settled(start(program, 'all', reading.take + 1), isCalm), mode: isCalm ? mode : 'play' })
    onWhole()
    // The button that was pressed is about to go.
    playButton.current?.focus()
  }

  return (
    <div className="animation" ref={top}>
      <section className="stage">
        <About watching={now} onAll={readAll} />
        <div className="controls">
          <button onClick={() => before && show(before, 'step')} disabled={!before}>
            Back
          </button>
          <button
            ref={playButton}
            onClick={() => {
              if (next) show(reading, isPlaying ? 'pause' : 'play')
              else show(start(track, typeof scope === 'object' ? scope : 'all', reading.take + 1), 'play')
            }}
          >
            {isPlaying ? 'Pause' : next ? 'Play' : 'Play again'}
          </button>
          <button onClick={() => after && show(after, 'step')} disabled={!after}>
            Next
          </button>
          <span className="step-count">
            Step {Math.max(step, 0) + 1} of {scene.beats.length}
          </span>
        </div>
        <div className="stage-head">
          <h3>{shape.title}</h3>
          <p>{example ? 'Example' : `Line ${reading.line + 1}`}</p>
        </div>
        <ShapeStrip shape={shape} parts={parts} lit={piecesAt(line, current.on)} />
        {/* A new drawing starts afresh, instead of turning into the next one. */}
        <svg key={`${reading.take} ${shape.id}`} className={`drawing of-${shape.concept}`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`A drawing of “${shape.title}”`}>
          {scene.draw(step)}
        </svg>
        {/* Every sentence takes up its room, so nothing below jumps when they change. */}
        <div className="caption" aria-live={isPlaying ? 'off' : 'polite'}>
          {scene.beats.map(({ say }, index) => (
            <p key={index} data-on={index === Math.max(step, 0) || undefined}>
              <Words text={say} />
            </p>
          ))}
        </div>
      </section>
      <Gallery language={language} current={shape.id} onPick={pick} />
    </div>
  )
}

/** Says what’s being read, and how to change that. */
function About({ watching: { own, example, reading, mode }, onAll }: { watching: Watching; onAll: () => void }) {
  const { scope } = reading
  if (example) {
    if (!own.program.lines.length) return <p className="stage-about">This is an example. Write some code, and it draws your lines instead.</p>
    return (
      <p className="stage-about">
        An example, not your code.
        <button className="quiet" onClick={onAll}>
          Back to your program
        </button>
      </p>
    )
  }
  if (scope === 'all') return <p className="stage-about">Reading every line. To watch just one, highlight it or click its number.</p>
  if (scope === 'typed') return <p className="stage-about">Following what you type.{mode === 'pause' ? '' : ' When you stop, it reads every line.'}</p>
  const inside = own.program.lines.filter((line) => line >= scope.from && line <= scope.to)
  const [from, to] = [inside[0]! + 1, inside.at(-1)! + 1]
  return (
    <p className="stage-about">
      Reading only {from === to ? `line ${from}` : `lines ${from} ${from + 1 === to ? 'and' : 'to'} ${to}`}.
      <button className="quiet" onClick={onAll}>
        Read every line
      </button>
    </p>
  )
}

/** A drawing for every syntax that the guide teaches. */
const Gallery = memo(function Gallery({ language, current, onPick }: { language: Language; current: string; onPick: (shape: Shape) => void }) {
  return (
    <section className="gallery">
      <details className="fold">
        <summary>
          Every {language.name} syntax, drawn <span className="fold-count">{language.shapes.length}</span>
        </summary>
        {order.map((concept) => (
          <section key={concept}>
            <h4 className={`key of-${concept}`}>{conceptNames[concept]}</h4>
            <ul>
              {language.shapes
                .filter((shape) => shape.concept === concept)
                .map((shape) => (
                  <li key={shape.id}>
                    <button aria-current={shape.id === current || undefined} onClick={() => onPick(shape)}>
                      <Still language={language} shape={shape} />
                      <span>{shape.title}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </details>
    </section>
  )
})

/** One picture that tells the most, for the list. */
const Still = memo(function Still({ language, shape }: { language: Language; shape: Shape }) {
  const scene = sceneFor(readLine(language, shape))
  return (
    <svg className={`drawing of-${shape.concept} is-still`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      {scene?.draw(scene.still ?? scene.beats.length - 1)}
    </svg>
  )
})

const CALM = '(prefers-reduced-motion: reduce)'

function watchCalm(changed: () => void) {
  const query = matchMedia(CALM)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Whether the learner has asked their computer for less movement. */
const usePrefersCalm = () => useSyncExternalStore(watchCalm, () => matchMedia(CALM).matches, () => true)
