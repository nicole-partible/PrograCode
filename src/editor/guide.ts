import { type Extension, Facet, Prec } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view'
import type { HelpLevel } from '../lib/memory'
import { matchShape, nextPiece, type ShapeMatch } from '../lib/shapes'
import { languageOf } from './language'

export const helpFor = Facet.define<(shapeId: string) => HelpLevel, (shapeId: string) => HelpLevel>({
  combine: (values) => values[0] ?? (() => 'none'),
})

type Piece = { text: string; isSlot: boolean }

/** Faint text after the cursor, showing what the rest of the line looks like. */
class GhostWidget extends WidgetType {
  private pieces: Piece[]
  private level: HelpLevel

  constructor(pieces: Piece[], level: HelpLevel) {
    super()
    this.pieces = pieces
    this.level = level
  }

  eq(other: GhostWidget) {
    return other.level === this.level && JSON.stringify(other.pieces) === JSON.stringify(this.pieces)
  }

  toDOM() {
    const ghost = document.createElement('span')
    ghost.className = 'ghost'
    ghost.setAttribute('aria-hidden', 'true')
    for (const { text, isSlot } of this.pieces) {
      const masked = this.level === 'part' && !isSlot
      // Partly faded help keeps the length of each missing word, but not its letters.
      for (const chunk of masked ? text.split(/(\s+)/).filter(Boolean) : [text]) {
        const piece = document.createElement('span')
        piece.textContent = chunk
        if (isSlot) piece.className = 'ghost-slot'
        else if (masked && chunk.trim()) piece.className = 'ghost-blank'
        ghost.append(piece)
      }
    }
    return ghost
  }

  ignoreEvent() {
    return false
  }
}

function matchAtCursor(view: EditorView): { match: ShapeMatch; atEnd: boolean; atBlock: boolean } | null {
  const { state } = view
  const { main } = state.selection
  if (!main.empty) return null
  const line = state.doc.lineAt(main.head)
  const after = state.sliceDoc(main.head, line.to)
  if (after && !/^[)\]}"':;]+$/.test(after)) return null
  const { detectShape, comment } = state.facet(languageOf)
  const shape = detectShape(state.doc.toString().split('\n'), line.number - 1)
  return shape ? { match: matchShape(shape, line.text, comment), atEnd: after === '', atBlock: after === '}' } : null
}

const ghostText = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = this.build(view)
    }

    update(update: ViewUpdate) {
      const helpChanged = update.startState.facet(helpFor) !== update.state.facet(helpFor)
      if (update.docChanged || update.selectionSet || update.focusChanged || helpChanged) this.decorations = this.build(update.view)
    }

    build(view: EditorView): DecorationSet {
      if (!view.hasFocus) return Decoration.none
      const found = matchAtCursor(view)
      if (!found) return Decoration.none
      const level = view.state.facet(helpFor)(found.match.shape.id)
      if (level === 'none') return Decoration.none
      let pieces: Piece[] = found.match.rest
      if (!found.atEnd) {
        // Inside a pair the editor closed itself, as in print(|), only the hole's name is missing.
        const active = found.match.parts.find((state) => state.status === 'active')
        pieces = active && 'slot' in active.part && active.typed === '' ? [{ text: active.part.slot, isSlot: true }] : []
      }
      if (!pieces.length) return Decoration.none
      const widget = Decoration.widget({ widget: new GhostWidget(pieces, level), side: 1 })
      return Decoration.set(widget.range(view.state.selection.main.head))
    }
  },
  { decorations: (plugin) => plugin.decorations },
)

/** Tab adds the next piece, and Enter on a finished line counts as having typed that shape. */
export function guide(onShapeTyped: (shapeId: string) => void): Extension {
  let typedLine = 0
  let helpedLine = 0

  return [
    ghostText,
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return
      const typed = update.transactions.some((transaction) => transaction.isUserEvent('input.type'))
      if (typed) typedLine = update.state.doc.lineAt(update.state.selection.main.head).number
    }),
    Prec.high(
      keymap.of([
        {
          key: 'Tab',
          run(view) {
            const found = matchAtCursor(view)
            if (!found?.atEnd || view.state.facet(helpFor)(found.match.shape.id) !== 'full') return false
            const piece = nextPiece(found.match)
            if (!piece) return false
            const { head } = view.state.selection.main
            helpedLine = view.state.doc.lineAt(head).number
            view.dispatch({ changes: { from: head, insert: piece }, selection: { anchor: head + piece.length }, userEvent: 'input.guide' })
            return true
          },
        },
        {
          key: 'Enter',
          run(view) {
            const { number } = view.state.doc.lineAt(view.state.selection.main.head)
            const found = matchAtCursor(view)
            if ((found?.atEnd || found?.atBlock) && found.match.complete && typedLine === number && helpedLine !== number) onShapeTyped(found.match.shape.id)
            typedLine = 0
            helpedLine = 0
            return false
          },
        },
      ]),
    ),
  ]
}
