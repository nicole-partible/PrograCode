import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Editor, type EditorHandle } from './editor/Editor'
import type { RanLine } from './editor/highlighter'
import type { Language } from './languages/types'
import { meaningFinder } from './lib/meaning'
import { type HelpMode, levelOf, loadMemory, peekedAt, saveMemory, typedShape } from './lib/memory'
import { applyEdits, canWait, type Problem } from './lib/problems'
import { matchShape } from './lib/shapes'
import { load, save } from './lib/storage'
import { AnimationPanel } from './panels/AnimationPanel'
import { GuideDock } from './panels/GuideDock'
import { Icon } from './panels/Icon'
import { MeaningPanel } from './panels/MeaningPanel'
import { Problems } from './panels/Problems'
import { RunPanel, type Speed } from './panels/RunPanel'
import { SyntaxPanel } from './panels/SyntaxPanel'
import { TablesPanel } from './panels/TablesPanel'
import { type Tab, tabsFor } from './panels/tabs'
import { UserGuide } from './panels/UserGuide'
import { useTrial } from './panels/useTrial'
import type { Place } from './panels/watching'
import { Runner, type RunnerStatus } from './runner/runner'
import type { RunResult, Step } from './runner/types'

/** The tab the learner last chose, so another language or a run doesn’t lose their place. */
const chosenTab = (language: Language): Tab => tabsFor(language).find(({ id }) => id === load('tab'))?.id ?? 'meaning'

const pace: Record<Speed, number> = { slow: 2200, normal: 1200, fast: 450 }

/** Python came first, so its code is saved under the plain name. */
const codeKey = (language: Language) => (language.id === 'python' ? 'code' : `code.${language.id}`)

interface Session {
  source: string
  answers: string[]
  seed: number
  result: RunResult
}

export function Workspace({ language }: { language: Language }) {
  const { examples, explain, check, detectShape, comment, practice } = language
  const tabs = useMemo(() => tabsFor(language), [language])
  const editor = useRef<EditorHandle>(null)
  const results = useRef<HTMLDivElement>(null)
  const [initialCode] = useState(() => load(codeKey(language)) ?? examples[0]!.code)
  const [code, setCode] = useState(initialCode)
  const [cursorLine, setCursorLine] = useState(1)
  const [place, setPlace] = useState<Place | null>(null)
  const [readLine, setReadLine] = useState<{ line: number } | null>(null)
  const [tab, setTab] = useState<Tab>(() => chosenTab(language))
  const [replaced, setReplaced] = useState<string | null>(null)

  const [memory, setMemory] = useState(loadMemory)
  const [mode, setMode] = useState<HelpMode>(() => (load('guide') as HelpMode | null) ?? 'fade')
  const [peek, setPeek] = useState<{ shapeId: string; line: number } | null>(null)

  const runner = useRef<Runner | null>(null)
  const [status, setStatus] = useState<RunnerStatus>('loading')
  const [running, setRunning] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>('normal')
  const latestCode = useRef(code)

  useEffect(() => {
    const current = new Runner(language.startWorker, setStatus)
    runner.current = current
    current.start().catch((error: Error) => setFailure(error.message))
    return () => current.stop()
  }, [language])

  useEffect(() => save(codeKey(language), code), [code, language])
  useEffect(() => save('guide', mode), [mode])
  useEffect(() => {
    if (tab !== 'run') save('tab', tab)
  }, [tab])
  useEffect(() => saveMemory(memory), [memory])

  // What the code means, right now
  const meanings = useMemo(() => explain(code), [code, explain])
  const meaningOf = useMemo(() => meaningFinder(meanings), [meanings])

  // The shape of the line being typed
  const lines = useMemo(() => code.split('\n'), [code])
  const found = useTrial(runner, language, lines, meanings, tab === 'animation' && failure === null)
  const lineText = lines[cursorLine - 1] ?? ''
  const match = useMemo(() => {
    const shape = detectShape(lines, cursorLine - 1)
    return shape && matchShape(shape, lineText, comment)
  }, [lines, lineText, cursorLine, detectShape, comment])

  const help = useCallback(
    (shapeId: string) => (peek?.shapeId === shapeId && peek.line === cursorLine ? 'full' : levelOf(memory, shapeId, mode)),
    [memory, mode, peek, cursorLine],
  )

  // Mistakes wait until typing pauses, and never interrupt a line that just isn't finished
  const settled = useSettled(code, 500)
  const allProblems = useMemo(() => check(settled), [settled, check])
  const problems = useMemo(
    () => allProblems.filter((problem) => !canWait(problem, cursorLine, !lineText.trim())),
    [allProblems, cursorLine, lineText],
  )

  const changeCode = useCallback((next: string) => {
    latestCode.current = next
    setCode(next)
    // The recorded run no longer matches, so go back to explaining.
    setSession(null)
    setPlaying(false)
    setTab((current) => (current === 'run' ? chosenTab(language) : current))
  }, [language])

  const markRead = useCallback((line: number | null) => setReadLine(line === null ? null : { line }), [])

  const run = useCallback(async (from: 'start' | 'end', previous?: Session, answer?: string) => {
    const source = previous?.source ?? latestCode.current
    const answers = previous && answer !== undefined ? [...previous.answers, answer] : []
    const seed = previous?.seed ?? Math.floor(Math.random() * 1e9)
    setTab('run')
    setPlaying(false)
    setRunning(true)
    // On a phone the results are further down the page.
    if (matchMedia('(max-width: 860px)').matches) results.current?.scrollIntoView()
    if (!previous) setSession(null)
    try {
      const result = await runner.current!.run({ language: language.id, source, inputs: answers, seed })
      if (latestCode.current !== source) return
      setSession({ source, answers, seed, result })
      setIndex(from === 'start' ? 0 : Math.max(0, result.steps.length - 1))
      setPlaying(from === 'start' && result.steps.length > 1)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setRunning(false)
    }
  }, [language])

  const steps = session?.result.steps
  const lastIndex = steps ? steps.length - 1 : 0
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (index < lastIndex) setIndex(index + 1)
      if (index + 1 >= lastIndex) setPlaying(false)
    }, pace[speed])
    return () => clearTimeout(timer)
  }, [playing, index, lastIndex, speed])

  const step = tab === 'run' ? steps?.[index] : undefined
  const isLast = index === lastIndex
  const errorLine = tab === 'run' && session && (isLast || !steps?.length) ? (session.result.error?.line ?? null) : null
  const ranLine = useMemo<RanLine | null>(() => {
    if (errorLine !== null) return { line: errorLine, result: null, tone: 'problem' }
    return step ? { line: step.line, ...resultOf(step, language) } : null
  }, [step, errorLine, language])

  const openExample = (id: string) => {
    const example = examples.find((candidate) => candidate.id === id)
    if (!example) return
    const isOwnWork = code.trim() !== '' && !examples.some((candidate) => candidate.code === code)
    setReplaced(isOwnWork ? code : null)
    editor.current?.replaceAll(example.code)
  }

  const fix = (problem: Problem) => {
    if (settled === code && problem.fix) editor.current?.applyEdits(problem.fix.edits)
  }

  const addTable = (table: string) => {
    if (!practice) return
    const edits = practice.askAll(code, table)
    editor.current?.applyEdits(edits)
    // Its line is the last one with something on it.
    editor.current?.goToLine(applyEdits(code, edits).trimEnd().split('\n').length)
  }

  const goTo = (line: number) => editor.current?.goToLine(line)
  const currentExample = examples.find((example) => example.code === code)?.id ?? ''

  return (
    <>
      <div className="tools">
        <label>
          <span>Example</span>
          <select value={currentExample} onChange={(event) => openExample(event.target.value)}>
            <option value="" disabled>
              Pick one to try
            </option>
            {examples.map((example) => (
              <option key={example.id} value={example.id}>
                {example.title}
              </option>
            ))}
          </select>
        </label>
        <div className="actions">
          <button className="with-icon" onClick={() => run('start')} disabled={running || failure !== null}>
            <Icon name="step" />
            Step through
          </button>
          <button className="primary with-icon" onClick={() => run('end')} disabled={running || failure !== null} title="Ctrl + Enter">
            <Icon name="run" />
            {running ? 'Running…' : 'Run'}
          </button>
          <UserGuide />
        </div>
      </div>

      {replaced !== null && (
        <p className="notice" role="status">
          The example replaced your code.
          <button
            className="quiet"
            onClick={() => {
              editor.current?.replaceAll(replaced)
              setReplaced(null)
            }}
          >
            Bring my code back
          </button>
          <button className="quiet" onClick={() => setReplaced(null)}>
            Dismiss
          </button>
        </p>
      )}

      <main className="work">
        <div className="write">
          <Editor
            ref={editor}
            language={language}
            initialCode={initialCode}
            problems={problems}
            ranLine={ranLine}
            readLine={readLine}
            help={help}
            onChange={changeCode}
            onCursorLine={setCursorLine}
            onPlace={setPlace}
            onShapeTyped={(shapeId) => setMemory((current) => typedShape(current, shapeId))}
            onRun={() => run('end')}
          />
          <Problems problems={problems} onFix={fix} onGoTo={goTo} />
          <GuideDock
            starters={language.starters}
            match={match}
            level={match ? help(match.shape.id) : 'none'}
            mode={mode}
            count={match ? (memory[match.shape.id] ?? 0) : 0}
            lineIsEmpty={lineText.trim() === ''}
            closesBlock={/^\s*\}\s*;?\s*$/.test(lineText)}
            meaning={meaningOf({ line: cursorLine })}
            onPeek={() => {
              if (!match) return
              setPeek({ shapeId: match.shape.id, line: cursorLine })
              if (mode === 'fade') setMemory((current) => peekedAt(current, match.shape.id))
            }}
            onMode={setMode}
            onStart={({ text, select }) => editor.current?.startLine(text, ...select)}
          />
        </div>

        <div className="see" ref={results}>
          <div className="tabs" role="tablist" aria-label="Ways to see your code">
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                id={`tab-${id}`}
                role="tab"
                aria-selected={tab === id}
                aria-controls="panel"
                tabIndex={tab === id ? 0 : -1}
                data-label={label}
                onClick={() => setTab(id)}
                onKeyDown={(event) => {
                  const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
                  if (!move) return
                  const next = tabs[(tabs.findIndex((other) => other.id === tab) + move + tabs.length) % tabs.length]!
                  setTab(next.id)
                  document.getElementById(`tab-${next.id}`)?.focus()
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="panel" id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {tab === 'meaning' && <MeaningPanel meanings={meanings} currentLine={cursorLine} onGoTo={goTo} />}
            {tab === 'animation' && <AnimationPanel language={language} lines={lines} meanings={meanings} found={found} place={place} onReading={markRead} onWhole={() => setPlace(null)} />}
            {tab === 'run' && (
              <RunPanel
                language={language}
                status={status}
                running={running}
                result={session?.result ?? null}
                failure={failure}
                index={index}
                playing={playing}
                speed={speed}
                meaningOf={meaningOf}
                onIndex={(next) => {
                  setPlaying(false)
                  setIndex(Math.min(Math.max(next, 0), lastIndex))
                }}
                onPlaying={(next) => {
                  if (next && index >= lastIndex) setIndex(0)
                  setPlaying(next)
                }}
                onSpeed={setSpeed}
                onAnswer={(answer) => session && run('end', session, answer)}
                onGoTo={goTo}
              />
            )}
            {tab === 'syntax' && <SyntaxPanel shapes={language.shapes} memory={memory} onUse={(shape) => editor.current?.startLine(shape.example, shape.example.length, shape.example.length)} />}
            {tab === 'tables' && practice && <TablesPanel topics={practice.topics} onUse={addTable} />}
          </div>
        </div>
      </main>

      <footer className="status">
        <span className="status-runner" data-state={status}>
          {{ loading: `Starting ${language.name}`, ready: `${language.name} is ready`, failed: `${language.name} couldn’t start` }[status]}
        </span>
        <span>
          Line {cursorLine} of {lines.length}
        </span>
        {problems.length > 0 && <span>{problems.length === 1 ? '1 thing to fix' : `${problems.length} things to fix`}</span>}
      </footer>
    </>
  )
}

function resultOf(step: Step, { truth }: Language): Pick<RanLine, 'result' | 'tone'> {
  if (step.event === 'return') return { result: step.value === 'None' || step.value === 'undefined' ? null : step.value, tone: 'plain' }
  if (step.event === 'call') return { result: null, tone: 'plain' }
  if (typeof step.outcome === 'boolean' && step.round === undefined) return { result: step.outcome ? truth.yes : truth.no, tone: step.outcome ? 'yes' : 'no' }
  if (step.outcome === false) return { result: 'loop ends', tone: 'no' }
  return { result: step.value, tone: 'plain' }
}

/** The value once it has stopped changing for a moment. */
function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}
