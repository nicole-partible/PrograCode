import { useState } from 'react'
import type { PracticeTable, Topic } from '../languages/sql/practice'
import { Sheet } from './Sheet'

interface Props {
  topics: Topic[]
  /** Adds a line that shows this table to the program. */
  onUse: (table: string) => void
}

/** Every table that’s ready to practise with. */
export function TablesPanel({ topics, onUse }: Props) {
  const [wanted, setWanted] = useState('')
  const words = wanted.toLowerCase().split(/\s+/).filter(Boolean)
  const isFound = (topic: Topic) => ({ name, columns }: PracticeTable) => words.every((word) => [topic.name, name, ...columns.map((column) => column.name)].some((each) => each.toLowerCase().includes(word)))
  const groups = topics.map((topic) => ({ topic, own: topic.tables.filter(isFound(topic)) })).filter(({ own }) => own.length > 0)
  const count = topics.reduce((sum, { tables }) => sum + tables.length, 0)
  return (
    <div className="practice">
      <p className="syntax-intro">{count} tables with sample data, ready to use by name. You can change them as much as you like, because each run starts with fresh ones.</p>
      <input className="practice-find" type="search" value={wanted} placeholder="Find a table or a column" aria-label="Find a table or a column" onChange={(event) => setWanted(event.target.value)} />
      {groups.map(({ topic, own }, index) => (
        // While searching, everything that’s found is open.
        <details key={`${topic.name}:${words.length > 0}`} className="fold" open={index === 0 || words.length > 0}>
          <summary>
            {topic.name} <span className="fold-count">{own.length}</span>
          </summary>
          <ul>
            {own.map((table) => (
              <li key={table.name} className="practice-row">
                <details>
                  <summary>
                    <code className="practice-name">{table.name}</code>
                    <span className="practice-columns">{table.columns.map(({ name }) => name).join(', ')}</span>
                  </summary>
                  <Sheet grid={{ columns: table.columns.map(({ name }) => name), rows: table.rows.map((row) => row.map((cell) => cell ?? 'NULL')), total: table.rows.length }} types={table.columns.map(({ type }) => type)} />
                </details>
                <button className="quiet" aria-label={`Add a line that shows ${table.name}`} onClick={() => onUse(table.name)}>
                  Add to code
                </button>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {!groups.length && <p className="empty">No table has that in it. Try a shorter word.</p>}
    </div>
  )
}
