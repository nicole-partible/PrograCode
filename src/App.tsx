import { useEffect, useState } from 'react'
import { languageById, languages } from './languages'
import { useLook } from './lib/look'
import { load, save } from './lib/storage'
import { Workspace } from './Workspace'

export function App() {
  const [language, setLanguage] = useState(() => languageById(load('language')))
  useEffect(() => save('language', language.id), [language])
  const [look, setLook] = useLook()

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
      <button className="look" aria-pressed={look === 'night'} title="Night mode" onClick={() => setLook(look === 'night' ? 'day' : 'night')}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M20 14.6A8.6 8.6 0 0 1 9.4 4 8.6 8.6 0 1 0 20 14.6Z" />
        </svg>
        <span>Night mode</span>
      </button>
      {/* Each language gets a workspace of its own, so nothing carries over by accident. */}
      <Workspace key={language.id} language={language} />
    </div>
  )
}
