export type Value =
  | { kind: 'atom'; type: string; text: string }
  | { kind: 'list'; type: string; items: Value[]; more: number; id: number }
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
  outcome?: boolean | null
  round?: number
}

export interface ProgramError {
  type: string
  message: string
  line: number | null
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
  truncated: boolean
  error: ProgramError | null
}
