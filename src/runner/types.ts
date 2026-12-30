export type Value =
  | { kind: 'atom'; type: string; text: string }
  /** `unused` counts the places after the end of a text in C, which hold nothing yet. */
  | { kind: 'list'; type: string; items: Value[]; more: number; unused?: number; id: number }
  | { kind: 'dict' | 'object'; type: string; entries: [string, Value][]; more: number; id: number }

export interface Frame {
  id: number
  /** `null` for the main program, otherwise the function's name. */
  name: string | null
  vars: [string, Value][]
}

export interface Step {
  event: 'line' | 'call' | 'return'
  line: number
  func: string | null
  /** Every variable, just after this step. */
  frames: Frame[]
  hidden: number
  /** How much of the output had been shown by the end of this step. */
  out: number
  expr: string | null
  filled: string | null
  value: string | null
  /** The variable that `value` went into, when that isn't clear from the line itself. */
  name?: string
  outcome?: boolean | null
  round?: number
  /** Where in the code this statement starts, when a line can hold more than one. */
  at?: number
  /** What the line itself put on the screen, without what the commands it ran put there. */
  wrote?: string | null
}

export interface ProgramError {
  type: string
  message: string
  line: number | null
  /** Set when whatever ran the program could already explain the problem. */
  friendly?: { title: string; detail: string }
}

export interface RunResult {
  /** `input` means the program is waiting for one more answer. */
  status: 'done' | 'error' | 'input' | 'stopped'
  reason?: 'time' | 'output' | null
  steps: Step[]
  output: string
  /** Which parts of the output the person typed. */
  typed: [number, number][]
  question: string
  /** The line that’s waiting for that answer. */
  asks?: number | null
  truncated: boolean
  error: ProgramError | null
}
