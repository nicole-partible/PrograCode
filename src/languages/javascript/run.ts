import type { AnyNode } from 'acorn'
import { cut, type Limits, MAX_DEPTH, MAX_ITEMS, type Moment, Recorder, Stop } from '../../runner/recorder'
import type { Frame, ProgramError, RunResult, Value } from '../../runner/types'
import type { AnyNode as SharedNode } from '../clike/ast'
import { fill } from '../clike/fill'
import { quoted } from '../clike/values'
import { check } from './checks'
import { classOf, inspect, logLine } from './inspect'
import { type Place, weave } from './weave'

type Look = (code: string) => unknown

interface Running {
  id: number
  name: string | null
  parent: Running | null
  look: Look
  place: Place | null
  returned?: { value: unknown }
  /** For a short function: what it worked out. */
  work?: Pick<Moment, 'expr' | 'filled'>
  hasFailed: boolean
}

interface Loop {
  round: number
}

const ids = new WeakMap<object, number>()
let nextId = 1
const idOf = (value: object) => {
  if (!ids.has(value)) ids.set(value, nextId++)
  return ids.get(value)!
}

/** A value, ready to be drawn as a box. */
function encode(value: unknown, depth = 0): Value {
  const atom = (type: string, text: string): Value => ({ kind: 'atom', type, text: cut(text) })
  if (typeof value === 'string') return atom('text', quoted(value))
  if (typeof value === 'number') return atom('number', Object.is(value, -0) ? '-0' : String(value))
  if (typeof value === 'bigint') return atom('number', `${value}n`)
  if (typeof value === 'boolean') return atom('bool', String(value))
  if (value === null || value === undefined) return atom('nothing', String(value))
  if (typeof value === 'symbol') return atom('symbol', String(value))
  if (typeof value === 'function') return atom('function', inspect(value))
  if (value instanceof Date || value instanceof RegExp) return atom('value', inspect(value))
  if (value instanceof Error) return atom('exception', String(value))
  if (value instanceof Promise) return atom('promise', 'a promise')
  if (depth >= MAX_DEPTH) return atom('more', '…')
  const id = idOf(value)
  if (Array.isArray(value) || value instanceof Set) {
    const all = [...value] as unknown[]
    const items = all.slice(0, MAX_ITEMS).map((item) => encode(item, depth + 1))
    return { kind: 'list', type: Array.isArray(value) ? 'list' : 'set', items, more: all.length - items.length, id }
  }
  if (value instanceof Map) {
    const entries = [...value].slice(0, MAX_ITEMS).map(([key, item]): [string, Value] => [keyText(encode(key, MAX_DEPTH)), encode(item, depth + 1)])
    return { kind: 'dict', type: 'table', entries, more: value.size - entries.length, id }
  }
  const all = Object.entries(Object.getOwnPropertyDescriptors(value)).filter(([, { enumerable, value: item }]) => enumerable && typeof item !== 'function')
  const entries = all.slice(0, MAX_ITEMS).map(([key, { value: item, get }]): [string, Value] => [key, get ? { kind: 'atom', type: 'more', text: '…' } : encode(item, depth + 1)])
  const type = classOf(value)
  return { kind: 'object', type: type === null || type === 'Object' ? 'object' : type, entries, more: all.length - entries.length, id }
}

const keyText = (value: Value) => (value.kind === 'atom' ? value.text : value.type)

/** A value as one short piece of code, or `null` if it doesn't have one. */
function shortText(value: unknown): string | null {
  const shown = encode(value)
  if (shown.kind === 'atom') return ['text', 'number', 'bool', 'nothing'].includes(shown.type) ? shown.text : null
  if (shown.kind !== 'list' || shown.type === 'set' || shown.items.length > 8 || shown.items.some((item) => item.kind !== 'atom')) return null
  return `[${shown.items.map((item) => (item as { text: string }).text).join(', ')}]`
}

const isSimple = (node: AnyNode): boolean =>
  node.type === 'MemberExpression' ? isSimple(node.object) && (!node.computed || isSimple(node.property)) : node.type === 'BinaryExpression' ? isSimple(node.left) && isSimple(node.right) : ['Identifier', 'Literal', 'ThisExpression'].includes(node.type)

/** What the learner's program talks to while it runs. Its names are short because they're written into every line. */
class Watcher {
  readonly main: Running = { id: 0, name: null, parent: null, look: () => undefined, place: null, hasFailed: false }
  private current = this.main
  private count = 0
  private stopped: Stop | null = null
  private snapshot: { error: unknown; frames: Frame[] } | null = null
  private source: string
  private places: Place[]
  private recorder: Recorder

  constructor(source: string, places: Place[], recorder: Recorder) {
    this.source = source
    this.places = places
    this.recorder = recorder
    recorder.frames = () => this.frames()
  }

  /** Does something that may stop the program, and remembers it, so the program can't catch it and carry on. */
  guard<T>(work: () => T): T {
    if (this.stopped) throw this.stopped
    try {
      return work()
    } catch (error) {
      if (error instanceof Stop) this.stopped = error
      throw error
    }
  }

  private frames(): Frame[] {
    const chain: Running[] = []
    for (let frame: Running | null = this.current; frame; frame = frame.parent) chain.unshift(frame)
    // Only the ends of a long chain are ever shown.
    return chain.map((frame, index) => ({ id: frame.id, name: frame.name, vars: index === 0 || index >= chain.length - 8 ? this.boxes(frame) : [] }))
  }

  private boxes({ place, look }: Running): [string, Value][] {
    return (place?.names ?? []).flatMap(({ name, madeAt }): [string, Value][] => {
      try {
        const value = look(name)
        if (typeof value === 'function' || (value === undefined && (madeAt ?? 0) > place!.at)) return []
        if (name === 'this') return value === undefined || value === globalThis ? [] : this.parts(value as object)
        return [[name, encode(value)]]
      } catch {
        // It hasn't been made yet.
        return []
      }
    })
  }

  /** Inside a method, what the thing it belongs to holds. */
  private parts(owner: object): [string, Value][] {
    const shown = encode(owner)
    return shown.kind === 'object' ? shown.entries.map(([key, value]) => [`this.${key}`, value]) : [['this', shown]]
  }

  /** A statement is about to run. */
  s(id: number, frame: Running, look: Look): Moment | null {
    const place = this.places[id]!
    this.current = frame
    frame.look = look
    frame.place = place
    return this.guard(() =>
      this.recorder.record('line', place.line, frame.id, frame.name, () => {
        return { at: place.at, stores: place.stores, ...this.filled(place, look) }
      }),
    )
  }

  /** What a statement works out, as written and with its values filled in. */
  private filled({ parts }: Place, look: Look): Pick<Moment, 'expr' | 'filled'> {
    if (!parts.length) return { expr: null, filled: null }
    return fill(this.source, parts as unknown as (SharedNode | string)[], (node) => {
      if (!isSimple(node as unknown as AnyNode)) return null
      try {
        return shortText(look(this.source.slice(node.start, node.end)))
      } catch {
        return null
      }
    })
  }

  /** An if has worked out its test. */
  o<T>(moment: Moment | null, value: T): T {
    if (moment) moment.outcome = !!value
    return value
  }

  loop(): Loop {
    return { round: 0 }
  }

  /** A loop has worked out whether to go round again. */
  t(loop: Loop, moment: Moment | null, value: unknown, counter?: () => unknown): boolean {
    if (moment) {
      if (value) loop.round++
      moment.outcome = !!value
      moment.round = loop.round
      moment.name = moment.stores
      if (counter) moment.value = shortText(counter())
      moment.stores = undefined
    }
    return !!value
  }

  /** Goes through a list for a loop, writing down each round. */
  *each(loop: Loop, note: () => Moment | null, list: unknown, written: string): Generator<unknown> {
    const say = (outcome: boolean, value?: unknown) => {
      const moment = note()
      if (moment) Object.assign(moment, { expr: cut(written), outcome, round: loop.round, value: outcome && typeof value !== 'object' ? shortText(value) : null })
    }
    if (list === null || list === undefined || typeof (list as Iterable<unknown>)[Symbol.iterator] !== 'function') {
      note()
      throw new TypeError(`${written} is not iterable`)
    }
    for (const value of list as Iterable<unknown>) {
      loop.round++
      say(true, value)
      yield value
    }
    say(false)
  }

  keys(loop: Loop, note: () => Moment | null, thing: unknown, written: string) {
    const keys: string[] = []
    for (const key in thing as object) keys.push(key)
    return this.each(loop, note, keys, written)
  }

  /** A switch has worked out what it's looking at. */
  v<T>(moment: Moment | null, value: T): T {
    if (moment) moment.value = shortText(value)
    return value
  }

  enter(id: number, look: Look): Running {
    const place = this.places[id]!
    const frame: Running = { id: ++this.count, name: place.title, parent: this.current, look, place, hasFailed: false }
    this.current = frame
    this.guard(() => this.recorder.record('call', place.line, frame.id, frame.name))
    return frame
  }

  r<T>(frame: Running, _moment: Moment | null, value: T): T {
    frame.returned = { value }
    return value
  }

  /** Something went wrong inside a function. Keeps its boxes as they were, in case nothing catches it. */
  fail(error: unknown): unknown {
    this.current.hasFailed = true
    if (this.snapshot?.error !== error) {
      try {
        this.snapshot = { error, frames: this.frames() }
      } catch {
        // There may be no room left to look around, after a function has called itself too often.
      }
    }
    return error
  }

  leave(frame: Running) {
    this.current = frame
    if (!frame.hasFailed) {
      const { returned } = frame
      this.guard(() =>
        this.recorder.record('return', this.recorder.line, frame.id, frame.name, () => {
          if (!returned || returned.value === undefined) return {}
          const value = encode(returned.value)
          return { ...frame.work, value: shortText(returned.value) ?? (value.kind === 'atom' ? value.text : value.kind === 'list' ? 'a list' : `a ${value.type}`) }
        }),
      )
    }
    this.current = frame.parent ?? this.main
  }

  /** A short function, such as `n => n * 2`, that was given a name. */
  call<T>(id: number, look: Look, body: () => T): T {
    const frame = this.enter(id, look)
    try {
      if (!this.recorder.isFull) frame.work = this.filled(this.places[id]!, look)
      return this.r(frame, null, body())
    } catch (error) {
      throw this.fail(error)
    } finally {
      this.leave(frame)
    }
  }

  /** A catch block is about to run. */
  c(error: unknown) {
    if (this.stopped) throw this.stopped
    if (error instanceof Stop) throw error
  }

  /** After the end: if something stopped the program, show the boxes from where it happened. */
  settle(error: unknown) {
    const { snapshot } = this
    if (snapshot && snapshot.error === error) this.recorder.frames = () => snapshot.frames
  }

  backToMain() {
    this.current = this.main
  }
}

/** Runs a program for real, and writes down every step. */
export async function runProgram(source: string, answers: string[], seed: number, limits?: Limits): Promise<RunResult> {
  const recorder = new Recorder(answers, limits)
  let woven: ReturnType<typeof weave>
  try {
    woven = weave(source)
  } catch (error) {
    // JavaScript reads the whole program before it starts, so one mistake stops everything.
    const problem = check(source).find(({ severity }) => severity === 'error')
    const { message, loc } = error as { message: string; loc?: { line: number } }
    return recorder.finish({ type: 'SyntaxError', message, line: problem?.line ?? loc?.line ?? null, friendly: problem && { title: problem.title, detail: problem.detail } })
  }

  const watcher = new Watcher(source, woven.places, recorder)
  const timers = new Timers()
  const world = makeWorld(watcher, recorder, timers)
  const before = new Set(Reflect.ownKeys(globalThis))
  const random = Math.random
  Math.random = seeded(seed)
  // Names the browser already uses, such as `name`, can't be filled the way a learner would expect.
  const taken = woven.strays.filter((name) => name in globalThis && !(name in world))
  let lost: { reason: unknown } | null = null
  const onLost = (event: Event) => {
    event.preventDefault()
    lost ??= { reason: (event as unknown as { reason: unknown }).reason }
  }
  globalThis.addEventListener?.('unhandledrejection', onLost)
  const settle = () => new Promise((resolve) => setTimeout(resolve))

  let failure: { error: unknown } | null = null
  try {
    const start = new Function('__pc', ...Object.keys(world), `${taken.length ? `let ${taken.join(',')};` : ''}return (async()=>{${woven.code}\n})()`) as (...given: unknown[]) => Promise<void>
    const main = start(watcher, ...Object.values(world)).catch((error: unknown) => {
      failure ??= { error }
    })
    // A program that never waits for anything is finished here.
    await Promise.race([main, settle()])
    for (;;) {
      await settle()
      if (lost) failure ??= { error: (lost as { reason: unknown }).reason }
      const next = failure ? undefined : timers.next()
      if (!next) break
      watcher.backToMain()
      next()
    }
  } catch (error) {
    failure ??= { error }
  } finally {
    Math.random = random
    globalThis.removeEventListener?.('unhandledrejection', onLost)
    for (const key of Reflect.ownKeys(globalThis)) if (!before.has(key)) Reflect.deleteProperty(globalThis, key)
  }

  if (!failure) return recorder.finish(null)
  const { error } = failure as { error: unknown }
  watcher.settle(error)
  if (error instanceof Stop) return recorder.finish(null, error.reason)
  return recorder.finish(describe(error, recorder.line))
}

function describe(error: unknown, line: number): ProgramError {
  if (error instanceof Error) return { type: error.name, message: error.message, line }
  return { type: 'Thrown', message: inspect(error), line }
}

/** setTimeout without the waiting: the clock jumps straight to whatever comes next. */
class Timers {
  private now = 0
  private count = 0
  private waiting: { id: number; at: number; every: number | null; work: () => void }[] = []

  add(work: () => void, wait: unknown, repeats: boolean): number {
    const id = ++this.count
    const time = Math.max(Number(wait) || 0, repeats ? 1 : 0)
    this.waiting.push({ id, at: this.now + time, every: repeats ? time : null, work })
    return id
  }

  remove(id: unknown) {
    this.waiting = this.waiting.filter((timer) => timer.id !== id)
  }

  next(): (() => void) | undefined {
    const timer = [...this.waiting].sort((a, b) => a.at - b.at || a.id - b.id)[0]
    if (!timer) return undefined
    this.now = timer.at
    if (timer.every === null) this.remove(timer.id)
    else timer.at += timer.every
    return timer.work
  }
}

/** The commands a program can use, connected to the output shown on the page. */
function makeWorld(watcher: Watcher, recorder: Recorder, timers: Timers): Record<string, unknown> {
  const write = (text: string) => watcher.guard(() => recorder.write(text))
  const log = (...values: unknown[]) => write(`${logLine(values)}\n`)
  const ask = (question: unknown) => {
    const text = question === undefined ? '' : String(question)
    write(text && !/\s$/.test(text) ? `${text} ` : text)
    return watcher.guard(() => recorder.answer())
  }
  const prompt = (question?: unknown) => ask(question)
  const later = (repeats: boolean) => (work: unknown, wait?: unknown, ...given: unknown[]) => {
    if (typeof work !== 'function') throw new TypeError('The "callback" argument must be of type function.')
    return timers.add(() => void (work as (...values: unknown[]) => unknown)(...given), wait, repeats)
  }
  const quiet = () => {}
  return {
    console: { log, info: log, debug: log, warn: log, error: log, table: log, dir: log, clear: quiet, time: quiet, timeEnd: quiet, group: log, groupEnd: quiet, trace: log },
    prompt,
    alert: (text?: unknown) => write(`${text === undefined ? '' : String(text)}\n`),
    confirm: (question?: unknown) => /^\s*(y|ok|true)/i.test(ask(`${question === undefined ? '' : String(question)} (yes or no)`)),
    setTimeout: later(false),
    setInterval: later(true),
    clearTimeout: (id: unknown) => timers.remove(id),
    clearInterval: (id: unknown) => timers.remove(id),
    process: { stdout: { write: (text: unknown) => (write(String(text)), true) }, argv: [], env: {} },
    require: (name: unknown) => {
      if (name === 'prompt-sync') return () => prompt
      throw new Error(`Cannot find module '${String(name)}'`)
    },
    // The page's own worker, which the program has no business with.
    ...Object.fromEntries(['self', 'postMessage', 'onmessage', 'close', 'importScripts', 'fetch', 'XMLHttpRequest', 'WebSocket', 'indexedDB'].map((name) => [name, undefined])),
  }
}

/** The same numbers every time for one seed, because a program is run again after each answer. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}
