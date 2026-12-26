import { type FormEvent, useEffect, useRef, useState } from 'react'
import type { Language } from '../languages/types'
import type { Meaning } from '../lib/meaning'
import { changedNames, narrate } from '../lib/narrate'
import type { RunnerStatus } from '../runner/runner'
import type { Frame, RunResult, Step, Value } from '../runner/types'
import { Cells } from './MeaningPanel'
import { Words } from './Words'

export type Speed = 'slow' | 'normal' | 'fast'

interface Props {
  language: Language
  status: RunnerStatus
  running: boolean
  result: RunResult | null
  failure: string | null
  index: number
  playing: boolean
  speed: Speed
  meaningOf: (step: Step) => Meaning | undefined
  onIndex: (index: number) => void
  onPlaying: (playing: boolean) => void
  onSpeed: (speed: Speed) => void
  onAnswer: (answer: string) => void
  onGoTo: (line: number) => void
}

export function RunPanel(props: Props) {
  const { language, status, running, result, failure } = props
  if (failure) return <p className="empty">{language.name} couldn’t start. Reload the page to try again. ({failure})</p>
  if (!result) {
    if (!running) {
      return (
        <div className="empty">
          <p>Press Run to see what your program shows, or Step through to watch it one line at a time.</p>
          {language.note && <p>{language.note}</p>}
        </div>
      )
    }
    return <p className="empty">{status === 'ready' ? 'Running…' : `Getting ${language.name} ready. This can take a few seconds the first time.`}</p>
  }
  return <Finished {...props} result={result} />
}

function Finished({ language, running, result, index, playing, speed, meaningOf, onIndex, onPlaying, onSpeed, onAnswer, onGoTo }: Props & { result: RunResult }) {
  const { steps } = result
  const step = steps[index]
  const atEnd = index >= steps.length - 1
  return (
    <div className="run">
      {step && (
        <>
          <Timeline steps={steps} index={index} meaningOf={meaningOf} onIndex={onIndex} />
          <div className="controls">
            <button onClick={() => onIndex(index - 1)} disabled={index === 0}>
              Back
            </button>
            <button onClick={() => onPlaying(!playing)}>{playing ? 'Pause' : atEnd ? 'Play again' : 'Play'}</button>
            <button onClick={() => onIndex(index + 1)} disabled={atEnd}>
              Next
            </button>
            <span className="step-count">
              Step {index + 1} of {steps.length}
            </span>
            <label className="speed">
              Speed
              <select value={speed} onChange={(event) => onSpeed(event.target.value as Speed)}>
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
                <option value="fast">Fast</option>
              </select>
            </label>
          </div>
          <Now step={step} meaning={meaningOf(step)} truth={language.truth} />
          <Boxes step={step} before={steps[index - 1]} />
        </>
      )}
      {(atEnd || !step) && <Ending language={language} result={result} onGoTo={onGoTo} />}
      <Output result={result} shown={step && !atEnd ? step.out : result.output.length} asking={result.status === 'input' && atEnd} running={running} onAnswer={onAnswer} />
    </div>
  )
}

/** Every step as a coloured slice, so loops show up as repeating patterns. */
function Timeline({ steps, index, meaningOf, onIndex }: { steps: Step[]; index: number; meaningOf: Props['meaningOf']; onIndex: (index: number) => void }) {
  const stops = steps.map((step, position) => {
    const concept = step.event === 'line' ? (meaningOf(step)?.concept ?? 'other') : 'function'
    return `var(--${concept}) ${(position / steps.length) * 100}% ${((position + 1) / steps.length) * 100}%`
  })
  return (
    <div className="timeline" style={{ '--slices': `linear-gradient(to right, ${stops.join(', ')})` } as React.CSSProperties}>
      <span className="timeline-mark" style={{ left: `${(index / steps.length) * 100}%`, width: `${100 / steps.length}%` }} />
      <input
        type="range"
        min={0}
        max={steps.length - 1}
        value={index}
        aria-label="Step"
        aria-valuetext={`Step ${index + 1} of ${steps.length}, line ${steps[index]!.line}`}
        onChange={(event) => onIndex(Number(event.target.value))}
      />
    </div>
  )
}

function Now({ step, meaning, truth }: { step: Step; meaning: Meaning | undefined; truth: Language['truth'] }) {
  const { text, stages, items } = narrate(step, meaning, truth)
  return (
    <section className={`now now-${step.event === 'line' ? (meaning?.concept ?? 'other') : 'function'}`} aria-live="polite">
      <p className="now-text">
        <span className="now-line">Line {step.line}</span> <Words text={text} />
      </p>
      {items && <Cells values={items.values} current={items.current} />}
      {stages.length > 0 && (
        <ol className="stages">
          {stages.map((stage, position) => (
            <li key={position}>
              <code>{stage}</code>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Boxes({ step, before }: { step: Step; before: Step | undefined }) {
  const changed = changedNames(step, before)
  const owners = sharedOwners(step.frames)
  const many = step.frames.length > 1
  if (step.frames.every((frame) => !frame.vars.length)) return <p className="no-boxes">No boxes yet. They appear when a line stores something.</p>
  return (
    <div className="frames">
      {step.frames.map((frame, position) => (
        <section key={frame.id} className="frame" data-active={position === step.frames.length - 1 || undefined}>
          {many && <h3>{frame.name === null ? 'Main program' : `Inside ${frame.name}`}</h3>}
          {position === 0 && step.hidden > 0 && <p className="frame-note">{step.hidden} more calls are open.</p>}
          <div className="boxes">
            {frame.vars.map(([name, value]) => {
              const isChanged = changed.has(`${frame.id}:${name}`)
              const owner = 'id' in value ? owners.get(value.id) : undefined
              const isShared = owner !== undefined && owner !== `${frame.id}:${name}`
              return (
                // A new key restarts the highlight each time the value changes.
                <div key={isChanged ? `${name}:${JSON.stringify(value)}` : name} className="box" data-changed={isChanged || undefined}>
                  <span className="box-name">{name}</span>
                  <Contents value={value} />
                  {isShared && <span className="box-note">Same {value.kind === 'list' ? 'list' : 'thing'} as {owner.split(':')[1]}. Changing one changes both.</span>}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

/** The first name to hold each list or table, so others holding the same one can say so. */
function sharedOwners(frames: Frame[]) {
  const owners = new Map<number, string>()
  for (const frame of frames) {
    for (const [name, value] of frame.vars) {
      if ('id' in value && value.type !== 'tuple' && !owners.has(value.id)) owners.set(value.id, `${frame.id}:${name}`)
    }
  }
  return owners
}

const kinds: Record<string, string> = {
  int: 'whole number',
  long: 'whole number',
  float: 'number',
  double: 'number',
  decimal: 'number',
  str: 'text',
  char: 'one letter',
  bool: 'true or false',
  NoneType: 'nothing',
  unset: 'nothing has been put in it yet',
  pointer: 'points to another box',
}

function Contents({ value }: { value: Value }) {
  if (value.kind === 'atom') {
    return (
      <span className="atom" data-type={value.type} title={kinds[value.type] ?? value.type}>
        {value.text}
      </span>
    )
  }
  if (value.kind === 'list') {
    if (!value.items.length) return <span className="hollow">empty {value.type}</span>
    return (
      <span className="row">
        {value.items.map((item, index) => (
          <span className="slot" key={index}>
            <Contents value={item} />
            {value.type !== 'set' && value.type !== 'frozenset' && <span className="slot-index">{index}</span>}
          </span>
        ))}
        {value.more > 0 && <span className="hollow">{value.more} more</span>}
        {value.unused ? <span className="hollow">{value.unused} unused</span> : null}
      </span>
    )
  }
  if (!value.entries.length) return <span className="hollow">empty {value.kind === 'dict' ? 'lookup table' : value.type}</span>
  return (
    <span className="table">
      {value.entries.map(([key, item]) => (
        <span className="table-row" key={key}>
          <span className="table-key">{key}</span>
          <Contents value={item} />
        </span>
      ))}
      {value.more > 0 && <span className="hollow">{value.more} more</span>}
    </span>
  )
}

function Ending({ language, result, onGoTo }: { language: Language; result: RunResult; onGoTo: (line: number) => void }) {
  if (result.error) {
    const { title, detail } = (result.error.friendly ?? language.explainError(result.error))
    const { line } = result.error
    return (
      <section className="ending ending-problem" role="alert">
        <p>
          <strong>{title}.</strong> {detail}
        </p>
        {line !== null && (
          <button className="fix" onClick={() => onGoTo(line)}>
            Go to line {line}
          </button>
        )}
      </section>
    )
  }
  if (result.status === 'stopped') {
    return (
      <section className="ending ending-problem" role="alert">
        <p>
          <strong>{result.reason === 'output' ? 'Stopped, because it kept showing more and more.' : 'Stopped after 5 seconds.'}</strong> A loop here may never end. Check that something inside it
          changes what the loop is testing.
        </p>
      </section>
    )
  }
  if (result.truncated) {
    return (
      <section className="ending">
        <p>Your program finished. It was long, so only the first {result.steps.length.toLocaleString()} steps can be replayed.</p>
      </section>
    )
  }
  return null
}

function Output({ result, shown, asking, running, onAnswer }: { result: RunResult; shown: number; asking: boolean; running: boolean; onAnswer: (answer: string) => void }) {
  const pieces: { text: string; typed: boolean }[] = []
  let position = 0
  for (const [from, to] of result.typed) {
    if (from >= shown) break
    pieces.push({ text: result.output.slice(position, from), typed: false }, { text: result.output.slice(from, Math.min(to, shown)), typed: true })
    position = to
  }
  pieces.push({ text: result.output.slice(position, shown), typed: false })
  const isEmpty = shown === 0 && !asking
  return (
    <section className="output" aria-label="What your program shows">
      <h3>What your program shows</h3>
      {isEmpty ? (
        <p className="output-empty">Nothing yet.</p>
      ) : (
        <pre>
          {pieces.map(({ text, typed }, index) => (typed ? <mark key={index}>{text}</mark> : text))}
        </pre>
      )}
      {asking && <Answer key={result.typed.length} running={running} question={result.question} onAnswer={onAnswer} />}
    </section>
  )
}

function Answer({ question, running, onAnswer }: { question: string; running: boolean; onAnswer: (answer: string) => void }) {
  const [answer, setAnswer] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onAnswer(answer)
  }
  return (
    <form className="answer" onSubmit={submit}>
      <input ref={input} value={answer} onChange={(event) => setAnswer(event.target.value)} aria-label={question || 'Your answer'} autoComplete="off" disabled={running} />
      <button disabled={running}>Answer</button>
    </form>
  )
}
