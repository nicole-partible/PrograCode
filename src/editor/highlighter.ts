import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { type Extension, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { flatten } from '../lib/meaning'
import { languageOf } from './language'

/** Paints the words that give a line its meaning, in that idea's colour. */
const conceptMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = this.build(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.startState.facet(languageOf) !== update.state.facet(languageOf)) this.decorations = this.build(update.view)
    }

    build(view: EditorView) {
      const builder = new RangeSetBuilder<Decoration>()
      const marks = flatten(view.state.facet(languageOf).explain(view.state.doc.toString()))
        .filter((meaning) => meaning.concept !== 'other')
        .flatMap((meaning) => meaning.marks.map((mark) => ({ ...mark, concept: meaning.concept })))
        .sort((a, b) => a.from - b.from || a.to - b.to)
      let end = 0
      for (const { from, to, concept } of marks) {
        if (from < end || to <= from) continue
        builder.add(from, to, Decoration.mark({ class: `ink ink-${concept}` }))
        end = to
      }
      return builder.finish()
    }
  },
  { decorations: (plugin) => plugin.decorations },
)

const inkStyle = HighlightStyle.define([
  { tag: [tags.string, tags.special(tags.string)], class: 'tok-text' },
  { tag: tags.comment, class: 'tok-note' },
])

export interface RanLine {
  line: number
  /** Shown at the end of the line: what it just produced. */
  result: string | null
  tone: 'plain' | 'yes' | 'no' | 'problem'
}

export const setRanLine = StateEffect.define<RanLine | null>()

class ResultWidget extends WidgetType {
  private ran: RanLine

  constructor(ran: RanLine) {
    super()
    this.ran = ran
  }

  eq(other: ResultWidget) {
    return other.ran.result === this.ran.result && other.ran.tone === this.ran.tone
  }

  toDOM() {
    const span = document.createElement('span')
    span.className = `ran-result ran-${this.ran.tone}`
    span.textContent = this.ran.result
    span.setAttribute('aria-hidden', 'true')
    return span
  }
}

/** Marks the line the runner is on. Any edit clears it, since the run no longer matches the code. */
const ranLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    if (transaction.docChanged) value = Decoration.none
    for (const effect of transaction.effects) {
      if (!effect.is(setRanLine)) continue
      const ran = effect.value
      if (!ran || ran.line > transaction.state.doc.lines) return Decoration.none
      const line = transaction.state.doc.line(ran.line)
      const ranges = [Decoration.line({ class: `ran-line ran-line-${ran.tone}` }).range(line.from)]
      if (ran.result !== null) ranges.push(Decoration.widget({ widget: new ResultWidget(ran), side: 2 }).range(line.to))
      return Decoration.set(ranges)
    }
    return value
  },
  provide: (field) => EditorView.decorations.from(field),
})

export const setReadLine = StateEffect.define<number | null>()

/** Marks the line that’s being read out. It moves along when the code around it changes. */
const readLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    value = value.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(setReadLine)) continue
      const { doc } = transaction.state
      value = effect.value === null || effect.value > doc.lines ? Decoration.none : Decoration.set(Decoration.line({ class: 'ran-line' }).range(doc.line(effect.value).from))
    }
    return value
  },
  provide: (field) => EditorView.decorations.from(field),
})

export const highlighter: Extension = [conceptMarks, syntaxHighlighting(inkStyle), ranLine, readLine]
