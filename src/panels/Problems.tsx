import type { Problem } from '../lib/problems'

interface Props {
  problems: Problem[]
  onFix: (problem: Problem) => void
  onGoTo: (line: number) => void
}

export function Problems({ problems, onFix, onGoTo }: Props) {
  if (!problems.length) return null
  return (
    <section className="problems" aria-label="Things to fix">
      <ul>
        {problems.map((problem) => (
          <li key={`${problem.from}:${problem.title}`}>
            <button className="line-link" onClick={() => onGoTo(problem.line)}>
              Line {problem.line}
            </button>
            <p>
              <strong>{/[?!.]$/.test(problem.title) ? problem.title : `${problem.title}.`}</strong> {problem.detail}
            </p>
            {problem.fix && (
              <button className="fix" onClick={() => onFix(problem)}>
                {problem.fix.label}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
