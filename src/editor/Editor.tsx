import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { localCompletionSource, pythonLanguage } from '@codemirror/lang-python'
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language'
import { setDiagnostics } from '@codemirror/lint'
import { Compartment, EditorState } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'
import type { Edit, Problem } from '../lib/checks'
import type { HelpLevel } from '../lib/memory'
import { guide, helpFor } from './guide'
import { highlighter, type RanLine, setRanLine } from './highlighter'

export interface EditorHandle {
  replaceAll: (code: string) => void
  applyEdits: (edits: Edit[]) => void
  /** Puts text on the current line, with part of it selected or the cursor inside it. */
  startLine: (text: string, selectFrom: number, selectTo: number) => void
  goToLine: (line: number) => void
}

interface Props {
  ref: Ref<EditorHandle>
  initialCode: string
  problems: Problem[]
  ranLine: RanLine | null
  help: (shapeId: string) => HelpLevel
  onChange: (code: string) => void
  onCursorLine: (line: number) => void
  onShapeTyped: (shapeId: string) => void
  onRun: () => void
}

/** Offers names already in the program, which prevents most spelling mistakes. */
function namesInProgram(context: CompletionContext) {
  const word = context.matchBefore(/\w+/)
  if (!word || word.text.length < 2) return null
  const found = localCompletionSource(context)
  if (!found || found instanceof Promise) return null
  const options = found.options.filter((option) => option.label !== word.text && option.label.startsWith(word.text))
  return options.length ? { from: word.from, options, validFor: undefined } : null
}

export function Editor({ ref, initialCode, problems, ranLine, help, onChange, onCursorLine, onShapeTyped, onRun }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const helpSlot = useRef(new Compartment())
  const firstCode = useRef(initialCode)
  const callbacks = useRef({ onChange, onCursorLine, onShapeTyped, onRun })

  useEffect(() => {
    callbacks.current = { onChange, onCursorLine, onShapeTyped, onRun }
  })

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: firstCode.current,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentUnit.of('    '),
          EditorState.tabSize.of(4),
          pythonLanguage,
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          autocompletion({ override: [namesInProgram], icons: false }),
          highlighter,
          helpSlot.current.of([]),
          keymap.of([{ key: 'Mod-Enter', preventDefault: true, run: () => (callbacks.current.onRun(), true) }]),
          guide((shapeId) => callbacks.current.onShapeTyped(shapeId)),
          keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.contentAttributes.of({ 'aria-label': 'Your Python code', autocapitalize: 'off', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange(update.state.doc.toString())
            if (update.docChanged || update.selectionSet) {
              callbacks.current.onCursorLine(update.state.doc.lineAt(update.state.selection.main.head).number)
            }
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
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
    if (ranLine && ranLine.line <= editor.state.doc.lines) {
      // Scroll only the editor. On a phone, scrolling the page would pull the learner away from the results.
      const block = editor.lineBlockAt(editor.state.doc.line(ranLine.line).from)
      const { scrollTop, clientHeight } = editor.scrollDOM
      if (block.top < scrollTop || block.bottom > scrollTop + clientHeight) editor.scrollDOM.scrollTop = block.top - clientHeight / 3
    }
  }, [ranLine])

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
      const lead = isEmpty ? indent : `\n${indent}${/:\s*$/.test(line.text) ? '    ' : ''}`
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
      editor.dispatch({ selection: { anchor: line.to }, scrollIntoView: true })
      editor.focus()
    },
  }))

  return <div className="editor" ref={host} />
}
