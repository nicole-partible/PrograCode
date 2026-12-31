import type { Step, Value } from '../runner/types'
import type { Meaning, Seg } from './meaning'

export interface Narration {
  text: Seg[]
  /** The same expression three ways: as written, with values filled in, and its result. */
  stages: string[]
  /** What a loop is going through, and which one it's on. */
  items?: { values: string[]; current: number }
}

export function narrate(step: Step, meaning: Meaning | undefined, truth = { yes: 'True', no: 'False' }): Narration {
  const name = { code: step.func ?? '' }
  if (step.event === 'call') {
    const given = step.frames.at(-1)!.vars.map(([key, value]) => `${key} = ${textOf(value)}`)
    return { text: given.length ? [name, ' starts, with ', { code: given.join(', ') }, '.'] : [name, ' starts.'], stages: [] }
  }
  if (step.event === 'return') {
    if (step.value === null || step.value === 'None') return { text: [name, ' is finished.'], stages: [] }
    // A one-line function shows its working here, because it has no return line of its own.
    const work = step.expr === null ? [] : [step.expr, step.filled, step.value].filter((stage) => stage !== null)
    return { text: [name, ' hands back ', { code: step.value }, '.'], stages: work }
  }

  const stages = [step.expr, step.filled].filter((stage) => stage !== null)
  const isLoop = step.round !== undefined

  if (isLoop && meaning?.loop === 'each') {
    const items = loopItems(step, meaning)
    if (step.outcome === false) {
      return { text: step.round ? ['Nothing left to go through, so the loop ends.'] : ['There’s nothing to go through, so skip the loop.'], stages: [], items }
    }
    const current: Seg[] = step.value !== null ? [' It’s now ', { code: step.value }, '.'] : []
    return { text: [`Round ${step.round}.`, ...current], stages: [], items }
  }

  if (typeof step.outcome === 'boolean') {
    const result = step.outcome ? truth.yes : truth.no
    if (stages.at(-1) !== result) stages.push(result)
    if (isLoop) {
      if (meaning?.loop === 'count' && step.outcome) {
        const counter: Seg[] = step.value !== null && step.name ? [' ', { code: step.name }, ' is now ', { code: step.value }, '.'] : []
        return { text: [`Round ${step.round}.`, ...counter], stages }
      }
      const text = step.outcome ? `That’s true, so go in for round ${step.round}.` : step.round ? 'That’s no longer true, so the loop ends.' : 'That isn’t true, so skip the loop.'
      return { text: [text], stages }
    }
    return { text: [step.outcome ? 'That’s true, so go inside.' : 'That isn’t true, so skip this block.'], stages }
  }

  if (step.value !== null && stages.length && stages.at(-1) !== step.value) stages.push(step.value)
  return { text: [...(meaning?.text ?? ['Run this line.']), ...(step.told ? [` ${step.told}`] : [])], stages: stages.length > 1 ? stages : [] }
}

function loopItems(step: Step, meaning: Meaning): Narration['items'] {
  const current = step.outcome === false ? -1 : (step.round ?? 0) - 1
  const preview = meaning.preview
  if (preview && !preview.includes('…')) return { values: preview, current }
  const variable = step.frames.at(-1)!.vars.find(([name]) => name === step.expr)?.[1]
  if (variable?.kind === 'list' && !variable.more && variable.items.length <= 12) return { values: variable.items.map(textOf), current }
  return undefined
}

export function textOf(value: Value): string {
  if (value.kind === 'atom') return value.text
  if (value.kind === 'list') return `[${value.items.map(textOf).join(', ')}${value.more ? ', …' : ''}]`
  if (value.kind === 'grid') return `${value.total} rows`
  if (value.kind === 'dict') return `{${value.entries.map(([key, item]) => `${key}: ${textOf(item)}`).join(', ')}}`
  return value.type
}

/** Names whose value is new or different since the step before, in the frame being looked at. */
export function changedNames(step: Step, before: Step | undefined): Set<string> {
  const changed = new Set<string>()
  for (const frame of step.frames) {
    const old = new Map(before?.frames.find((other) => other.id === frame.id)?.vars)
    for (const [name, value] of frame.vars) {
      const previous = old.get(name)
      if (!previous || JSON.stringify(previous) !== JSON.stringify(value)) changed.add(`${frame.id}:${name}`)
    }
  }
  return changed
}
