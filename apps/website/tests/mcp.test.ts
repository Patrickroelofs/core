import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { PreviewServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { markdownNegotiation } from '../src/seo/markdown'
import { aiCatalog, aiCatalogPath, mcpServer, serverCard, serverCardPath } from '../src/seo/mcp'
import { siteUrl } from '../src/seo/pages'

const publicDir = mkdtempSync(path.join(tmpdir(), 'website-mcp-'))
writeFileSync(path.join(publicDir, 'about.md'), '---\ntitle: "About"\n---\n\n# About\n\nPatrick studied UX.\n')
writeFileSync(path.join(publicDir, 'contact.md'), '---\ntitle: "Contact"\n---\n\n# Contact\n\nSend an email.\n')

let server: Server
let origin = ''

beforeAll(async () => {
  type Handler = (req: unknown, res: unknown, next: () => void) => void
  const handlers: Handler[] = []
  const preview = { middlewares: { use: (fn: Handler) => handlers.push(fn) } } as unknown as PreviewServer
  // the order of vite.config.ts
  for (const plugin of [mcpServer(publicDir), markdownNegotiation(publicDir)]) {
    ;(plugin.configurePreviewServer as (server: PreviewServer) => void)(preview)
  }
  server = createServer((req, res) => {
    const run = (i: number) => (handlers[i] ? handlers[i](req, res, () => run(i + 1)) : res.end('next'))
    run(0)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => server.close())

describe('discovery', () => {
  it('has a valid server card', () => {
    expect(serverCard.$schema).toBe('https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json')
    expect(serverCard.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/)
    expect(serverCard.description.length).toBeLessThanOrEqual(100)
    expect(serverCard.remotes).toEqual([{ type: 'streamable-http', url: `${siteUrl}/mcp` }])
  })

  it('lists the card in the AI catalog', () => {
    expect(aiCatalog.entries).toEqual([
      {
        identifier: 'urn:air:patrickroelofs.com:mcp:website',
        type: 'application/mcp-server-card+json',
        url: `${siteUrl}${serverCardPath}`,
      },
    ])
  })

  it.each([
    [serverCardPath, 'application/mcp-server-card+json', serverCard],
    [aiCatalogPath, 'application/ai-catalog+json', aiCatalog],
  ])('serves %s with CORS and caching', async (pathname, type, body) => {
    // the markdown middleware would answer this Accept header with a 404
    const res = await fetch(origin + pathname, { headers: { Accept: 'text/markdown' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe(type)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(await res.json()).toEqual(body)

    const etag = res.headers.get('etag') as string
    expect((await fetch(origin + pathname, { headers: { 'If-None-Match': etag } })).status).toBe(304)
    expect((await fetch(origin + pathname, { method: 'POST' })).status).toBe(405)
    const head = await fetch(origin + pathname, { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
  })
})

describe.each(['legacy', 'auto'] as const)('MCP server, %s protocol negotiation', (mode) => {
  let client: Client
  beforeAll(async () => {
    client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode } })
    await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/mcp`)))
  })
  afterAll(() => client.close())

  const call = async (name: string, args = {}) => {
    const result = await client.callTool({ name, arguments: args })
    return { isError: result.isError, text: (result.content as { text: string }[])[0].text }
  }

  it('identifies itself as the card does', () => {
    expect(client.getServerVersion()).toMatchObject({ name: serverCard.name, version: serverCard.version })
  })

  it('lists, reads and searches pages', async () => {
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual([
      'list_pages',
      'read_page',
      'search_pages',
    ])
    expect((await call('list_pages')).text).toContain('- /about: About')
    expect((await call('read_page', { path: '/about' })).text).toContain('# About')
    const found = (await call('search_pages', { query: 'PATRICK ux' })).text
    expect(found).toContain('/about')
    expect(found).toContain('> Patrick studied UX.')
    expect(found).not.toContain('/contact')
    expect((await call('search_pages', { query: 'unicorn' })).text).toBe('No page contains all of those words.')
  })

  it('only reads public pages', async () => {
    const outcome = await call('read_page', { path: '/../../package.json' }).catch(() => ({ isError: true }))
    expect(outcome.isError).toBe(true)
  })
})

describe('MCP endpoint over HTTP', () => {
  it('answers a CORS preflight and refuses GET', async () => {
    const preflight = await fetch(`${origin}/mcp`, { method: 'OPTIONS' })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-methods')).toBe('POST')
    expect((await fetch(`${origin}/mcp`)).status).toBe(405)
  })

  it('refuses large bodies', async () => {
    const res = await fetch(`${origin}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(100_000) } }),
    })
    expect(res.status).toBe(413)
  })
})
