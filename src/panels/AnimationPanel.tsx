import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { sceneFor } from '../drawings'
import { factsAt } from '../drawings/facts'
import { exampleOf, type Line, piecesAt, readLine } from '../drawings/line'
import type { Scene } from '../drawings/scene'
import { HEIGHT, WIDTH } from '../drawings/things'
import type { Language } from '../languages/types'
import { type Concept, conceptNames } from '../lib/concepts'
import type { Meaning, Seg } from '../lib/meaning'
import { matchShape, type PartState, type Shape } from '../lib/shapes'
import { ShapeStrip } from './ShapeStrip'
import { Words } from './Words'

const order: Concept[] = ['store', 'show', 'ask', 'decide', 'repeat', 'function']

interface Props {
  language: Language
  lines: string[]
  cursorLine: number
  meaningOf: (step: { line: number }) => Meaning | undefined
}

/** What the current line does, drawn and moving, with a drawing for every other syntax below it. */
export function AnimationPanel({ language, lines, cursorLine, meaningOf }: Props) {
  const top = useRef<HTMLDivElement>(null)
  // A drawing picked from the list stays until the learner moves on in their code.
  const here = `${cursorLine} ${lines[cursorLine - 1] ?? ''}`
  const [pick, setPick] = useState<{ shape: Shape; here: string; take: number } | null>(null)
  const picked = pick?.here === here ? pick : null

  // An empty line, or one that’s only a brace, keeps the drawing of the line above it.
  const own = useMemo(() => {
    for (let index = Math.min(cursorLine, lines.length) - 1; index >= 0; index--) {
      const shape = language.detectShape(lines, index)
      if (shape) return { shape, index, parts: matchShape(shape, lines[index]!, language.comment).parts, facts: factsAt(lines, index) }
    }
    return null
  }, [language, lines, cursorLine])

  const { shape, parts } = picked || !own ? exampleOf(language, picked?.shape ?? language.shapes[0]!) : own
  const line = picked || !own ? readLine(language, shape) : readLine(language, shape, { parts, facts: own.facts, goes: meaningOf({ line: own.index + 1 })?.preview })
  const scene = sceneFor(line)

  return (
    <div className="animation" ref={top}>
      {scene && (
        <Player
          key={`${shape.id} ${picked ? `pick ${picked.take}` : own?.index}`}
          shape={shape}
          parts={parts}
          line={line}
          scene={scene}
          where={picked || !own ? 'Example' : `Line ${own.index + 1}`}
          onLeave={picked && own ? { label: `Back to line ${own.index + 1}`, go: () => setPick(null) } : null}
        />
      )}
      <section className="gallery">
        <h3>Every {language.name} syntax, drawn</h3>
        <p>Pick one to watch it.</p>
        {order.map((concept) => (
          <section key={concept}>
            <h4 className={`ink ink-${concept}`}>{conceptNames[concept]}</h4>
            <ul>
              {language.shapes
                .filter((each) => each.concept === concept)
                .map((each) => (
                  <li key={each.id}>
                    <button
                      aria-current={each.id === shape.id || undefined}
                      onClick={() => {
                        setPick({ shape: each, here, take: (pick?.take ?? 0) + 1 })
                        top.current?.scrollIntoView({ block: 'start' })
                      }}
                    >
                      <Still language={language} shape={each} />
                      <span>{each.title}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </section>
    </div>
  )
}

/** One picture that tells the most, for the list. */
const Still = memo(function Still({ language, shape }: { language: Language; shape: Shape }) {
  const scene = sceneFor(readLine(language, shape))
  return (
    <svg className={`drawing drawing-${shape.concept} is-still`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      {scene?.draw(scene.still ?? scene.beats.length - 1)}
    </svg>
  )
})

/** Long enough to read the sentence and still look at the drawing. */
const timeFor = (text: Seg[]) => Math.max(2400, 1100 + wordsIn(text) * 270)
const wordsIn = (text: Seg[]) => text.map((seg) => (typeof seg === 'string' ? seg : seg.code)).join('').split(/\s+/).length

interface PlayerProps {
  shape: Shape
  parts: PartState[]
  line: Line
  scene: Scene
  where: string
  onLeave: { label: string; go: () => void } | null
}

function Player({ shape, parts, line, scene, where, onLeave }: PlayerProps) {
  const isCalm = usePrefersCalm()
  // -1 is the moment before anything has happened.
  const [beat, setBeat] = useState(isCalm ? 0 : -1)
  const [playing, setPlaying] = useState(!isCalm)
  const [take, setTake] = useState(0)

  const last = scene.beats.length - 1
  const now = Math.min(beat, last)
  const current = scene.beats[Math.max(now, 0)]!
  const wait = now < 0 ? 450 : timeFor(current.say)
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (now < last) setBeat(now + 1)
      else setPlaying(false)
    }, wait)
    return () => clearTimeout(timer)
  }, [playing, now, last, wait])

  const goTo = (next: number) => {
    setPlaying(false)
    setBeat(next)
  }
  const isOver = now === last
  const play = () => {
    if (isOver) {
      // A fresh drawing, so it starts over instead of running backwards.
      setTake(take + 1)
      setBeat(isCalm ? 0 : -1)
    }
    setPlaying(true)
  }

  return (
    <section className="stage">
      <div className="stage-head">
        <h3>{shape.title}</h3>
        <p>{where}</p>
        {onLeave && (
          <button className="quiet" onClick={onLeave.go}>
            {onLeave.label}
          </button>
        )}
      </div>
      <ShapeStrip shape={shape} parts={parts} lit={piecesAt(line, current.on)} />
      <svg key={take} className={`drawing drawing-${shape.concept}`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`A drawing of “${shape.title}”`}>
        {scene.draw(now)}
      </svg>
      {/* Every sentence takes up its room, so nothing below jumps when they change. */}
      <div className="caption" aria-live="polite">
        {scene.beats.map(({ say }, index) => (
          <p key={index} data-on={index === Math.max(now, 0) || undefined}>
            <Words text={say} />
          </p>
        ))}
      </div>
      <div className="controls">
        <button onClick={() => goTo(now - 1)} disabled={now <= 0}>
          Back
        </button>
        <button onClick={() => (playing && !isOver ? setPlaying(false) : play())}>{playing && !isOver ? 'Pause' : isOver ? 'Play again' : 'Play'}</button>
        <button onClick={() => goTo(now + 1)} disabled={isOver}>
          Next
        </button>
        <span className="step-count">
          Step {Math.max(now, 0) + 1} of {scene.beats.length}
        </span>
      </div>
    </section>
  )
}

const CALM = '(prefers-reduced-motion: reduce)'

function watchCalm(changed: () => void) {
  const query = matchMedia(CALM)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Whether the learner has asked their computer for less movement. */
const usePrefersCalm = () => useSyncExternalStore(watchCalm, () => matchMedia(CALM).matches, () => true)
