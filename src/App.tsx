import { useEffect, useState } from 'react'
import { languageById, languages } from './languages'
import { useLook } from './lib/look'
import { load, save } from './lib/storage'
import { Icon } from './panels/Icon'
import { Workspace } from './Workspace'

export function App() {
  const [language, setLanguage] = useState(() => languageById(load('language')))
  useEffect(() => save('language', language.id), [language])
  const [look, setLook] = useLook()

  return (
    <div className="app">
      <header className="brand">
        <h1>
          <img src="./icon.svg" alt="" width="24" height="24" />
          PrograCode
        </h1>
        <label>
          <span>Language</span>
          <select value={language.id} onChange={(event) => setLanguage(languageById(event.target.value))}>
            {languages.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </header>
      <button className="look with-icon" aria-pressed={look === 'night'} aria-label="Night mode" title="Night mode" onClick={() => setLook(look === 'night' ? 'day' : 'night')}>
        <Icon name="night" />
      </button>
      {/* Each language gets a workspace of its own, so nothing carries over by accident. */}
      <Workspace key={language.id} language={language} />
    </div>
  )
}
