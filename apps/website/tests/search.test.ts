import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { markdownPath, publicPages } from '../src/seo/pages'
import { buildSearchIndex, search, searchMarkdown } from '../src/seo/search'

// ranked over the real pages: `pnpm test` builds them first
const publicDir = path.resolve(import.meta.dirname, '../.output/public')
const run = existsSync(publicDir)
const index = run
  ? buildSearchIndex(publicPages.map((p) => [p, readFileSync(path.join(publicDir, markdownPath(p)), 'utf8')] as const))
  : []

describe.runIf(run)('site search', () => {
  it.each([
    ['who is Patrick Roelofs', '/'],
    ['frontend experience', '/about'],
    ['education', '/about'],
    ['cascadelist tech stack', '/projects/cascade'],
    ['how can I contact him by email', '/contact'],
    ['cookies and tracking', '/privacy'],
    ['Grossglockner', '/photography/austria'],
    ['hire patrick', '/'],
    ['Texel photos', '/photography/texel'],
  ])('finds the page for "%s"', (query, page) => {
    expect(search(index, query)[0]?.path).toBe(page)
  })

  it('answers where Patrick works', () => {
    expect(searchMarkdown(search(index, 'Where does Patrick work?'))).toContain('Iquality')
  })

  it('finds a photograph by what is in it', () => {
    expect(searchMarkdown(search(index, 'cow'))).toContain('![A brown and white cow among blueberry bushes')
  })

  it('matches without regard to case, plurals or accents', () => {
    expect(search(index, 'GLACIERS')[0]).toBe(search(index, 'glacier')[0])
    expect(search(index, 'gláciér')[0]).toBe(search(index, 'glacier')[0])
  })

  it('returns short sections with their source, not whole pages or front matter', () => {
    const body = searchMarkdown(search(index, 'patrick'))
    expect(body).toMatch(/^# Search results\n\n## /)
    expect(body.length).toBeLessThan(10_000)
    expect(body).not.toContain('agent:')
  })

  it.each(['zzqqxxyy', 'who is he', '???'])('lists the pages when nothing matches "%s"', (query) => {
    expect(search(index, query)).toEqual([])
    const body = searchMarkdown([])
    expect(body).toMatch(/^# Search results\n\nNo results found/)
    expect(body).toContain('/about.md)')
  })
})
