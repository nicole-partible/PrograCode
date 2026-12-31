import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput, indentUnit, syntaxTree } from '@codemirror/language'
import { setDiagnostics } from '@codemirror/lint'
import { Compartment, EditorState } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'
import type { Language } from '../languages/types'
import type { HelpLevel } from '../lib/memory'
import type { Edit, Problem } from '../lib/problems'
import type { Place } from '../panels/watching'
import { guide, helpFor } from './guide'
import { languageOf } from './language'
import { highlighter, type RanLine, setRanLine, setReadLine } from './highlighter'

export interface EditorHandle {
  replaceAll: (code: string) => void
  applyEdits: (edits: Edit[]) => void
  /** Puts text on the current line, with part of it selected or the cursor inside it. */
  startLine: (text: string, selectFrom: number, selectTo: number) => void
  goToLine: (line: number) => void
}

interface Props {
  ref: Ref<EditorHandle>
  /** Fixed for the life of the editor. */
  language: Language
  initialCode: string
  problems: Problem[]
  ranLine: RanLine | null
  /** The line that’s being read out. A new object marks it again, even if it’s the same line. */
  readLine: { line: number } | null
  help: (shapeId: string) => HelpLevel
  onChange: (code: string) => void
  onCursorLine: (line: number) => void
  /** The learner has put the cursor somewhere or highlighted something. `null` once they change the code. */
  onPlace: (place: Place | null) => void
  onShapeTyped: (shapeId: string) => void
  onRun: () => void
}

/** Offers names already in the program, which prevents most spelling mistakes. */
function namesInProgram(context: CompletionContext) {
  const word = context.matchBefore(/[\w$]+/)
  if (!word || word.text.length < 2 || /^\d/.test(word.text)) return null
  const { state } = context
  const tree = syntaxTree(state)
  const isText = (position: number) => /string|comment/i.test(tree.resolveInner(position, 1).name)
  if (isText(word.from)) return null
  const names = new Set<string>()
  for (const match of state.doc.toString().matchAll(/[A-Za-z_$][\w$]*/g)) {
    const [name] = match
    if (match.index !== word.from && name !== word.text && name.startsWith(word.text) && !state.facet(languageOf).keywords.has(name) && !isText(match.index)) names.add(name)
  }
  return names.size ? { from: word.from, options: [...names].map((label) => ({ label, type: 'variable' })) } : null
}

/** Which lines are highlighted, or which one the cursor is on. */
function placeOf({ doc, selection }: EditorState): Place {
  const { from, to, empty } = selection.main
  let [first, last] = [doc.lineAt(from), doc.lineAt(to)]
  // Only the break at the end of a line, or at the start of the next one, isn’t enough to be on that line.
  if (first.number < last.number && to === last.from) last = doc.line(last.number - 1)
  if (first.number < last.number && from === first.to) first = doc.line(first.number + 1)
  return { from: first.number - 1, to: last.number - 1, isHighlighted: !empty }
}

/** Scrolls only the editor. On a phone, scrolling the page would pull the learner away from the results. */
function reveal(editor: EditorView, line: number) {
  if (line > editor.state.doc.lines) return
  const block = editor.lineBlockAt(editor.state.doc.line(line).from)
  const { scrollTop, clientHeight } = editor.scrollDOM
  if (block.top < scrollTop || block.bottom > scrollTop + clientHeight) editor.scrollDOM.scrollTop = block.top - clientHeight / 3
}

export function Editor({ ref, language, initialCode, problems, ranLine, readLine, help, onChange, onCursorLine, onPlace, onShapeTyped, onRun }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const helpSlot = useRef(new Compartment())
  const firstCode = useRef(initialCode)
  const firstLanguage = useRef(language)
  const callbacks = useRef({ onChange, onCursorLine, onPlace, onShapeTyped, onRun })

  useEffect(() => {
    callbacks.current = { onChange, onCursorLine, onPlace, onShapeTyped, onRun }
  })

  useEffect(() => {
    let placing: ReturnType<typeof setTimeout>
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: firstCode.current,
        extensions: [
          // A line’s number highlights the whole line.
          lineNumbers({
            domEventHandlers: {
              mousedown(editor, { from, to }) {
                editor.dispatch({ selection: { anchor: from, head: to }, userEvent: 'select.pointer' })
                // On a phone this would bring up the keyboard.
                if (matchMedia('(pointer: fine)').matches) editor.focus()
                return true
              },
            },
          }),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentUnit.of('    '),
          EditorState.tabSize.of(4),
          languageOf.of(firstLanguage.current),
          firstLanguage.current.editor,
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          autocompletion({ override: [namesInProgram], icons: false }),
          highlighter,
          helpSlot.current.of([]),
          keymap.of([{ key: 'Mod-Enter', preventDefault: true, run: () => (callbacks.current.onRun(), true) }]),
          guide((shapeId) => callbacks.current.onShapeTyped(shapeId)),
          keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.contentAttributes.of({ 'aria-label': `Your ${firstLanguage.current.name} code`, autocapitalize: 'off', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange(update.state.doc.toString())
            if (update.docChanged || update.selectionSet) {
              callbacks.current.onCursorLine(update.state.doc.lineAt(update.state.selection.main.head).number)
            }
            if (update.docChanged) {
              clearTimeout(placing)
              callbacks.current.onPlace(null)
            } else if (update.selectionSet && update.transactions.some((transaction) => transaction.isUserEvent('select'))) {
              // While the mouse is still moving, there’s more to come.
              clearTimeout(placing)
              placing = setTimeout(() => callbacks.current.onPlace(placeOf(update.view.state)), 200)
            }
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      clearTimeout(placing)
      firstCode.current = editor.state.doc.toString()
      editor.destroy()
      view.current = null
    }
  }, [])

  useEffect(() => {
    view.current?.dispatch({ effects: helpSlot.current.reconfigure(helpFor.of(help)) })
  }, [help])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const size = editor.state.doc.length
    const inRange = problems.filter((problem) => problem.to <= size)
    editor.dispatch(
      setDiagnostics(
        editor.state,
        inRange.map(({ from, to, severity, title, detail }) => ({ from, to, severity, message: `${title}${title.endsWith('?') ? '' : '.'} ${detail}` })),
      ),
    )
  }, [problems])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    editor.dispatch({ effects: setRanLine.of(ranLine) })
    if (ranLine) reveal(editor, ranLine.line)
  }, [ranLine])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    editor.dispatch({ effects: setReadLine.of(readLine?.line ?? null) })
    // While they’re writing, their own line stays in sight.
    if (readLine && !editor.hasFocus) reveal(editor, readLine.line)
  }, [readLine])

  useImperativeHandle(ref, () => ({
    replaceAll(code) {
      const editor = view.current!
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code }, selection: { anchor: 0 }, scrollIntoView: true })
    },
    applyEdits(edits) {
      const editor = view.current!
      editor.dispatch({ changes: edits.map(({ from, to, insert }) => ({ from, to, insert })), userEvent: 'input.fix' })
      editor.focus()
    },
    startLine(text, selectFrom, selectTo) {
      const editor = view.current!
      const line = editor.state.doc.lineAt(editor.state.selection.main.head)
      // Use the current line when it's empty, otherwise open a new one below it.
      const indent = /^\s*/.exec(line.text)![0]
      const isEmpty = line.text.trim() === ''
      const from = isEmpty ? line.from : line.to
      const lead = isEmpty ? indent : `\n${indent}${/[:{(]\s*$/.test(line.text) ? '    ' : ''}`
      const start = from + lead.length
      editor.dispatch({
        changes: { from, to: line.to, insert: lead + text },
        selection: { anchor: start + selectFrom, head: start + selectTo },
        scrollIntoView: true,
        userEvent: 'input.guide',
      })
      editor.focus()
    },
    goToLine(number) {
      const editor = view.current!
      const line = editor.state.doc.line(Math.min(number, editor.state.doc.lines))
      editor.dispatch({ selection: { anchor: line.to }, scrollIntoView: true, userEvent: 'select' })
      editor.focus()
    },
  }))

  return <div className="editor" ref={host} />
}
