import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { conceptNames } from '../lib/concepts'
import { tabs } from './tabs'
import { topics, UserGuide } from './UserGuide'

const pages = topics.map(({ title, page }) => ({ title, html: renderToStaticMarkup(page) }))
const pageOf = (title: string) => pages.find((page) => page.title === title)!.html

it('opens on the first topic, and lists the others', () => {
  const html = renderToStaticMarkup(createElement(UserGuide))
  expect(html).toContain(`<h3>${topics[0]!.title}</h3>`)
  expect([...html.matchAll(/<button aria-current="true">(.*?)<\/button>/g)].map(([, title]) => title)).toEqual([topics[0]!.title])
  for (const { title } of topics) expect(html).toContain(`>${title}</button>`)
  // It waits for its button.
  expect(html).not.toMatch(/<dialog[^>]* open/)
})

it('has something to say about every topic', () => {
  expect(new Set(topics.map(({ title }) => title)).size).toBe(topics.length)
  for (const { html } of pages) expect(html.replace(/<[^>]+>/g, '').length).toBeGreaterThan(120)
})

it('explains every tab and every colour', () => {
  for (const { label } of tabs) expect(pageOf('The four tabs')).toContain(`<dt>${label}</dt>`)
  const { other, ...ideas } = conceptNames
  for (const [concept, name] of Object.entries(ideas)) expect(pageOf('What the colours mean')).toContain(`<dt class="key of-${concept}">${name}</dt>`)
  expect(pageOf('What the colours mean')).not.toContain(`>${other}<`)
})
