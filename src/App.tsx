import { useEffect, useState } from 'react'
import { languageById, languages } from './languages'
import { load, save } from './lib/storage'
import { Workspace } from './Workspace'

export function App() {
  const [language, setLanguage] = useState(() => languageById(load('language')))
  useEffect(() => save('language', language.id), [language])

  return (
    <div className="app">
      <header className="brand">
        <h1>
          <img src="./icon.svg" alt="" width="32" height="32" />
          PrograCode
        </h1>
        <label>
          Language
          <select value={language.id} onChange={(event) => setLanguage(languageById(event.target.value))}>
            {languages.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </header>
      {/* Each language gets a workspace of its own, so nothing carries over by accident. */}
      <Workspace key={language.id} language={language} />
    </div>
  )
}
