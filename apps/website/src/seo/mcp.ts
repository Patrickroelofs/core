// Loaded from vite.config.ts only: a small read-only MCP server over the markdown copies of the public pages,
// and the two documents agents find it with, the MCP Server Card (SEP-2127) and the AI Catalog.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { createMcpHandler, fromJsonSchema, McpServer } from '@modelcontextprotocol/server'
import type { Plugin } from 'vite'
import { markdownPath, type Page, type PagePath, pages, pageUrl, publicPages, siteName, siteUrl } from './pages'

export const mcpPath = '/mcp'
export const serverCardPath = `${mcpPath}/server-card`
export const aiCatalogPath = '/.well-known/ai-catalog.json'

// the running server reports these too: a card must not contradict it
const identity = {
  name: 'com.patrickroelofs/website',
  version: '1.0.0',
  title: siteName,
  // at most 100 characters
  description: `Read and search the public pages of ${siteName}' personal website.`,
  websiteUrl: siteUrl,
}

export const serverCard = {
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  ...identity,
  remotes: [{ type: 'streamable-http', url: `${siteUrl}${mcpPath}` }],
}

const serverCardType = 'application/mcp-server-card+json'

// https://ai-catalog.io
export const aiCatalog = {
  specVersion: '0.9',
  entries: [
    {
      identifier: 'urn:air:patrickroelofs.com:mcp:website',
      type: serverCardType,
      url: `${siteUrl}${serverCardPath}`,
    },
  ],
}

const annotations = { readOnlyHint: true, openWorldHint: false }
const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })

function listing(pagePath: PagePath) {
  const page: Page = pages[pagePath]
  return `- ${pagePath}: ${page.title}${page.description ? `. ${page.description}` : ''} (${pageUrl(pagePath)})`
}

/** Pages that contain every word of the query, each with the first line that mentions one of them. */
function search(documents: Map<PagePath, string>, query: string) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []
  return [...documents].flatMap(([pagePath, markdown]) => {
    const lower = markdown.toLowerCase()
    if (!terms.every((term) => lower.includes(term))) return []
    const body = markdown.replace(/^---\n[\s\S]*?\n---\n/, '')
    const line = body.split('\n').find((l) => terms.some((term) => l.toLowerCase().includes(term)))
    return [`${listing(pagePath)}${line ? `\n  > ${line.trim().slice(0, 300)}` : ''}`]
  })
}

function createServer(documents: Map<PagePath, string>) {
  const server = new McpServer(identity, {
    instructions: `${identity.description} Use list_pages or search_pages to find a page, then read_page. Cite the page URL.`,
  })
  server.registerTool(
    'list_pages',
    { title: 'List pages', description: 'List every public page with its path, title and URL.', annotations },
    () => text([...documents.keys()].map(listing).join('\n')),
  )
  server.registerTool(
    'read_page',
    {
      title: 'Read page',
      description: 'Read one page as markdown.',
      inputSchema: fromJsonSchema<{ path: PagePath }>({
        type: 'object',
        properties: { path: { type: 'string', enum: [...documents.keys()], description: 'Path from list_pages' } },
        required: ['path'],
      }),
      annotations,
    },
    ({ path: pagePath }) => text(documents.get(pagePath) as string),
  )
  server.registerTool(
    'search_pages',
    {
      title: 'Search pages',
      description: 'Find the pages that contain every word of the query.',
      inputSchema: fromJsonSchema<{ query: string }>({
        type: 'object',
        properties: { query: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['query'],
      }),
      annotations,
    },
    ({ query }) => text(search(documents, query).join('\n') || 'No page contains all of those words.'),
  )
  return server
}

function jsonDocument(value: unknown, type: string) {
  const body = Buffer.from(JSON.stringify(value, null, 2))
  return { body, type, etag: `"${createHash('sha256').update(body).digest('hex').slice(0, 16)}"` }
}

/** `vite preview` is the production server: the MCP endpoint and its discovery documents live here. */
export function mcpServer(publicDir: string): Plugin {
  const discovery = new Map([
    [serverCardPath, jsonDocument(serverCard, serverCardType)],
    [aiCatalogPath, jsonDocument(aiCatalog, 'application/ai-catalog+json')],
  ])
  return {
    name: 'mcp-server',
    configurePreviewServer(server) {
      const documents = new Map(
        publicPages.flatMap((pagePath) => {
          const file = path.join(publicDir, markdownPath(pagePath))
          return existsSync(file) ? [[pagePath, readFileSync(file, 'utf8')] as const] : []
        }),
      )
      const handleMcp = toNodeHandler(
        createMcpHandler(() => createServer(documents), { maxRequestBodySize: 64 * 1024 }),
      )

      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?')[0].replace(/(.)\/$/, '$1')
        const document = discovery.get(pathname)
        if (!document && pathname !== mcpPath) return next()

        // Any origin may connect: everything here is public and read-only, and there are no cookies or logins to abuse
        res.setHeader('Access-Control-Allow-Origin', '*')
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Methods', document ? 'GET, HEAD' : 'POST')
          res.setHeader('Access-Control-Allow-Headers', document ? 'Content-Type, If-None-Match' : '*')
          res.setHeader('Access-Control-Max-Age', '86400')
          return res.end()
        }
        if (!document) return handleMcp(req, res)

        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405
          res.setHeader('Allow', 'GET, HEAD, OPTIONS')
          return res.end()
        }
        res.setHeader('Access-Control-Expose-Headers', 'ETag')
        res.setHeader('Cache-Control', 'public, max-age=3600')
        res.setHeader('ETag', document.etag)
        // a proxy that compresses the response turns the tag into a weak one (W/"...")
        if (req.headers['if-none-match']?.includes(document.etag)) {
          res.statusCode = 304
          return res.end()
        }
        res.setHeader('Content-Type', document.type)
        res.setHeader('Content-Length', document.body.byteLength)
        res.end(req.method === 'HEAD' ? undefined : document.body)
      })
    },
  }
}
