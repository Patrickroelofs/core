import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { markdownPath, publicPages, siteUrl } from '../src/seo/pages'

// What a client without JavaScript gets: the prerendered files. `pnpm test` builds them first.
const publicDir = path.resolve(import.meta.dirname, '../.output/public')
const read = (file: string) => readFileSync(path.join(publicDir, file), 'utf8')
const htmlFile = (page: string) => (page === '/' ? 'index.html' : `${page.slice(1)}/index.html`)

/** Visible text of `<main>`, leaving out any `<header>`: the strictest way a crawler might count it. */
function mainText(html: string) {
  const main = html.match(/<main[\s\S]*<\/main>/)?.[0] ?? ''
  return main
    .replace(/<(script|style|svg|header)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

describe.runIf(existsSync(publicDir))('prerendered pages', () => {
  it.each(publicPages)('%s has at least 500 characters of text in its HTML', (page) => {
    expect(mainText(read(htmlFile(page))).length).toBeGreaterThanOrEqual(500)
  })

  it.each(publicPages)('%s has one h1 and no skipped heading levels', (page) => {
    const levels = [...read(htmlFile(page)).matchAll(/<h([1-6])\b/g)].map((match) => Number(match[1]))
    expect(levels.filter((level) => level === 1)).toHaveLength(1)
    expect(levels[0]).toBe(1)
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]).toBeLessThanOrEqual(1)
    })
  })

  it.each(publicPages)('%s has a markdown copy', (page) => {
    expect(read(page === '/' ? 'index.md' : `${page.slice(1)}.md`)).toMatch(/^---\ntitle: /)
  })

  it('writes the search terms from the JSON-LD out on the homepage', () => {
    const html = read('index.html')
    const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? '{}')
    const person = jsonLd['@graph'].find((node: { '@type': string }) => node['@type'] === 'Person')
    const text = mainText(html).toLowerCase()
    expect(person.knowsAbout.length).toBeGreaterThan(0)
    for (const term of person.knowsAbout) expect(text).toContain(term.toLowerCase())
  })

  it('links the trust pages from every page', () => {
    for (const page of publicPages) {
      const html = read(htmlFile(page))
      expect(html).toContain('href="/contact"')
      expect(html).toContain('href="/privacy"')
    }
  })

  it('publishes the agent files', () => {
    expect(read('llms.txt')).toContain('**When to use this site**')
    expect(read('sitemap.xml')).toContain('/privacy</loc>')
    expect(read('robots.txt')).toContain('Sitemap: ')
    expect(read('auth.md')).toMatch(/^# .*auth\.md\n/)
    expect(JSON.parse(read('.well-known/oauth-protected-resource')).resource).toBe('https://patrickroelofs.com')
    expect(read('llms-full.txt')).toContain('url: https://patrickroelofs.com/contact')
    expect(JSON.parse(read('.well-known/ai-catalog.json')).entries).toHaveLength(2)
    expect(read('.well-known/agent-skills/patrick-roelofs/SKILL.md')).toContain('name: patrick-roelofs')
  })

  it('publishes the Personal Agent Protocol manifest, with metadata that offers no sign-in', () => {
    const manifest = JSON.parse(read('.well-known/poppy.json'))
    expect(manifest.protocol_version).toBe('1.0')
    const metadata = JSON.parse(read('.well-known/oauth-protected-resource'))
    expect(metadata.resource).toBe(`https://${manifest.organization.domain}`)
    expect(metadata).not.toHaveProperty('authorization_servers')
  })

  it('publishes the agent skills index with digests that match the published files', () => {
    const index = JSON.parse(read('.well-known/agent-skills/index.json'))
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json')
    expect(index.skills.length).toBeGreaterThan(0)
    for (const skill of index.skills) {
      expect(skill.name).toMatch(/^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(skill.type).toBe('skill-md')
      expect(skill.description.length).toBeGreaterThan(0)
      expect(skill.description.length).toBeLessThanOrEqual(1024)
      const artifact = read(skill.url)
      expect(skill.digest).toBe(`sha256:${createHash('sha256').update(artifact).digest('hex')}`)
      expect(artifact).toContain(`---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n`)
    }
  })

  it('publishes everything the API catalog and the OpenAPI document point to', () => {
    const [api] = JSON.parse(read('.well-known/api-catalog')).linkset
    expect(api.anchor).toBe(`${siteUrl}/`)
    for (const relation of ['service-desc', 'service-doc', 'status']) {
      expect(api[relation]).toHaveLength(1)
      expect(read(api[relation][0].href.slice(siteUrl.length + 1))).not.toBe('')
    }
    const paths = Object.keys(JSON.parse(read('openapi.json')).paths)
    expect(paths).toEqual(expect.arrayContaining(publicPages.map(markdownPath)))
    for (const file of paths) expect(read(file.slice(1))).not.toBe('')
  })
})
