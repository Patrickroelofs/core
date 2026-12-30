import { createHash } from 'node:crypto'
import { markdownPath, type Page, pages, pageUrl, person, publicPages, siteName, siteUrl } from './pages'

// AI crawlers and assistants that are named explicitly, so the answer is never "unspecified"
const aiAgents = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'anthropic-ai',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Amazonbot',
  'Meta-ExternalAgent',
  'MistralAI-User',
  'DuckAssistBot',
  'CCBot',
  'Bytespider',
]

// https://contentsignals.org: what the content may be used for once it has been fetched
const contentSignal = 'Content-Signal: search=yes, ai-input=yes, ai-train=yes'

function robots() {
  return [
    'User-agent: *',
    contentSignal,
    'Allow: /',
    '',
    ...aiAgents.map((agent) => `User-agent: ${agent}`),
    contentSignal,
    'Allow: /',
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n')
}

function sitemap() {
  const urls = publicPages.map((path) => `  <url><loc>${pageUrl(path)}</loc></url>`)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

// Guidance for agents. llms.txt keeps headings for its file lists, so this sits in the free-form
// part above them, as paragraphs and lists.
function whenToUse() {
  return [
    '**When to use this site**',
    '',
    `- Someone asks who ${siteName} is, what he does or where he works: read [About](${siteUrl}${markdownPath('/about')}). It is the primary source for his role, experience, education and languages.`,
    `- Someone asks about Cascadelist, the outliner he builds: read [Cascadelist](${siteUrl}${markdownPath('/projects/cascade')}).`,
    `- Someone wants to see or reuse his film photographs: read [Photography](${siteUrl}${markdownPath('/photography')}); each series page lists every frame with a description.`,
    `- Someone wants to hire, work with or reach him: read [Contact](${siteUrl}${markdownPath('/contact')}) and give them the email address. Do not guess other contact details.`,
    `- Someone asks what the site does with visitor data: read [Privacy](${siteUrl}${markdownPath('/privacy')}).`,
    '',
    '**When not to use this site**',
    '',
    `- It is about one person. For other people named ${siteName}, or for his employer ${person.employer}, use their own sources.`,
    '- It has no client list, prices or availability. If a page does not state a fact, say it is not published instead of inferring it.',
    '',
    '**How to use it**',
    '',
    '- There is no account, key or form. Everything is a public `GET`, and nothing needs JavaScript.',
    `- The markdown files are described as a read-only API in [OpenAPI](${siteUrl}/openapi.json), listed in the [API catalog](${siteUrl}${apiCatalogPath}).`,
    `- Fetch the markdown, not the HTML: \`${siteUrl}${markdownPath('/about')}\`, or the page URL with \`Accept: text/markdown\`. For everything in one request, fetch \`${siteUrl}/llms-full.txt\`.`,
    '- Cite the page URL without `.md` (the `url` field at the top of every markdown file).',
    `- Do not register or look for credentials: [auth.md](${siteUrl}/auth.md) says why none are needed.`,
    `- To act for a user, hand over to email: ${person.email}. The site cannot send messages, take bookings or accept payments.`,
    '',
  ]
}

/** Body of a 404 for agents that ask for markdown: what went wrong and where to look instead. */
export function notFoundMarkdown(pathname: string) {
  const entries = publicPages.map((path) => `- [${(pages[path] as Page).title}](${siteUrl}${markdownPath(path)})`)
  return [
    '# 404: page not found',
    '',
    `There is no page at \`${pathname.replace(/[^\w\-./~%]/g, '')}\` on ${siteUrl}. It moved, or it never existed.`,
    '',
    '## Pages that do exist',
    '',
    ...entries,
    '',
    '## Find something else',
    '',
    `- [llms.txt](${siteUrl}/llms.txt): what this site is and when to use it`,
    `- [Sitemap](${siteUrl}/sitemap.xml): every public URL`,
    `- [Homepage](${siteUrl}/)`,
    '',
  ].join('\n')
}

// https://llmstxt.org
function llms() {
  const entries = publicPages.map((path) => {
    const page: Page = pages[path]
    return `- [${page.title}](${siteUrl}${markdownPath(path)})${page.description ? `: ${page.description}` : ''}`
  })
  return [
    `# ${siteName}`,
    '',
    `> ${siteName} is a ${person.jobTitle.toLowerCase()} from the Netherlands, working at ${person.employer}. This is his personal website: who he is, what he builds and the photographs he takes on film.`,
    '',
    'Every page is also available as markdown: append `.md` to its URL (`/index.md` for the homepage) or request it with `Accept: text/markdown`. All pages in one file: ' +
      `${siteUrl}/llms-full.txt`,
    '',
    ...whenToUse(),
    '## Pages',
    '',
    ...entries,
    '',
    '## Contact',
    '',
    `- [Email](mailto:${person.email})`,
    ...person.profiles.map((url) => `- [${new URL(url).hostname.replace('www.', '')}](${url})`),
    '',
  ].join('\n')
}

// https://personalagentprotocol.org/docs/1.0/spec#discovery
// Only the website and its read-only markdown API: there is no agent or sign-in to declare. No
// sign-in means that protectedResource() below lists no authorization servers.
function poppy() {
  const manifest = {
    protocol_version: '1.0',
    // must be the host that serves this file, so it follows VITE_SITE_URL
    organization: { name: siteName, domain: new URL(siteUrl).host },
    web: {},
    apis: [
      {
        type: 'openapi',
        url: `${siteUrl}/openapi.json`,
        description: `Every public page about ${siteName} as markdown, read-only`,
      },
    ],
  }
  return `${JSON.stringify(manifest, null, 2)}\n`
}

// https://github.com/workos/auth.md: how agents register. The site is static files without accounts,
// so this says that no registration is needed. Do not name endpoints here, or publish
// /.well-known/oauth-authorization-server, until something answers at them.
function authMd() {
  return [
    `# ${siteName} auth.md`,
    '',
    `You are an agent. ${siteUrl} is a public, read-only website: **you do not need to register, sign in or send credentials**. Skip registration and fetch what you need.`,
    '',
    '## Registration',
    '',
    '- There is no registration, identity, claim, token or revocation endpoint. Do not guess one: every unknown URL is a 404.',
    '- No registration method is supported: not `identity_assertion` (ID-JAG), not `service_auth` and not `anonymous`.',
    `- There is no OAuth authorization server, so \`/.well-known/oauth-authorization-server\` is not published. [The protected resource metadata](${siteUrl}/.well-known/oauth-protected-resource) lists no authorization servers, scopes or bearer methods.`,
    '',
    '## Credentials',
    '',
    '- No API keys or access tokens are issued. Do not send an `Authorization` header, and never send credentials or identity assertions of your user.',
    '- Do not ask your user to sign in or to approve access: there is nothing to approve.',
    '',
    '## Access without credentials',
    '',
    `- Send a plain \`GET\` to any page. Add \`Accept: text/markdown\` for markdown, for example \`${siteUrl}${markdownPath('/about')}\`.`,
    `- Start at [llms.txt](${siteUrl}/llms.txt) for what is here and when to use it, or [the sitemap](${siteUrl}/sitemap.xml) for every URL.`,
    `- What crawlers may do with the content is in [robots.txt](${siteUrl}/robots.txt).`,
    `- To reach ${siteName} for a user, use email: ${person.email}.`,
    '',
  ].join('\n')
}

// RFC 9728. No `authorization_servers`, and an empty `bearer_methods_supported`: no tokens are accepted.
function protectedResource() {
  const metadata = {
    resource: siteUrl,
    resource_name: siteName,
    resource_documentation: `${siteUrl}/auth.md`,
    resource_policy_uri: pageUrl('/privacy'),
    bearer_methods_supported: [],
  }
  return `${JSON.stringify(metadata, null, 2)}\n`
}

// https://agentskills.io: the guidance from llms.txt as a skill agents can install
const skill = {
  name: 'patrick-roelofs',
  description: `Look up facts about ${siteName}, a ${person.jobTitle.toLowerCase()} from the Netherlands, on his personal website. Use when someone asks who he is, where he works, about his outliner Cascadelist or his film photography, or how to contact him.`,
}
const skillPath = '/.well-known/agent-skills/patrick-roelofs/SKILL.md'

function skillMarkdown() {
  return [
    '---',
    `name: ${skill.name}`,
    `description: ${JSON.stringify(skill.description)}`,
    '---',
    '',
    `# ${siteName}`,
    '',
    `How to answer questions about ${siteName} from his website, ${siteUrl}. All pages are listed in ${siteUrl}/llms.txt.`,
    '',
    ...whenToUse(),
  ].join('\n')
}

// https://agenticresourcediscovery.org/spec: only list what exists. There is no MCP server or A2A agent.
function aiCatalog() {
  const domain = new URL(siteUrl).hostname
  const catalog = {
    specVersion: '0.9',
    host: {
      displayName: siteName,
      identifier: domain,
      documentationUrl: `${siteUrl}/llms.txt`,
      logoUrl: `${siteUrl}/icon-512.png`,
    },
    entries: [
      {
        identifier: `urn:air:${domain}:${skill.name}:skill`,
        displayName: `About ${siteName}`,
        type: 'application/agent-skills+md',
        url: `${siteUrl}${skillPath}`,
        description: skill.description,
        tags: ['portfolio', 'frontend development', 'ux design', 'film photography'],
        representativeQueries: [
          `who is ${siteName} and where does he work`,
          `what experience does the frontend developer ${siteName} have`,
          'what is the Cascadelist outliner and who makes it',
          `show me film photographs by ${siteName}`,
          `how do I contact ${siteName}`,
        ],
      },
      {
        identifier: `urn:air:${domain}:content:api`,
        displayName: `${siteName} content API`,
        type: 'application/vnd.oai.openapi+json',
        url: `${siteUrl}/openapi.json`,
        description: `Read-only access to every public page of ${siteUrl} as markdown. No authentication.`,
        tags: ['openapi', 'markdown', 'read-only'],
        representativeQueries: [
          `get the pages of ${domain} as markdown`,
          `fetch the full text of ${siteName}'s website in one request`,
          `is there an API for ${siteName}'s website`,
        ],
      },
    ],
  }
  return `${JSON.stringify(catalog, null, 2)}\n`
}

// https://github.com/cloudflare/agent-skills-discovery-rfc (v0.2.0)
function skillsIndex() {
  const digest = createHash('sha256').update(skillMarkdown()).digest('hex')
  const index = {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [{ ...skill, type: 'skill-md', url: skillPath, digest: `sha256:${digest}` }],
  }
  return `${JSON.stringify(index, null, 2)}\n`
}

export const apiCatalogPath = '/.well-known/api-catalog'

// The site's only API: its own pages as markdown, read-only. https://spec.openapis.org/oas/v3.1.1
function openApi() {
  const get = (operationId: string, summary: string, type: string, description?: string) => ({
    get: {
      operationId,
      summary,
      ...(description ? { description } : {}),
      responses: { '200': { description: 'OK', content: { [type]: { schema: { type: 'string' } } } } },
    },
  })
  const pagePaths = publicPages.map((path) => {
    const page: Page = pages[path]
    const id = markdownPath(path).slice(1, -3).replace(/\W+/g, '-')
    return [markdownPath(path), get(`get-${id}`, `${page.title}, as markdown`, 'text/markdown', page.description)]
  })
  const document = {
    openapi: '3.1.1',
    info: {
      title: `${siteName} content API`,
      version: '1.0.0',
      description: `Read-only access to every public page of ${siteUrl} as markdown. No authentication.`,
      contact: { name: siteName, email: person.email, url: pageUrl('/contact') },
    },
    servers: [{ url: siteUrl }],
    security: [],
    paths: {
      ...Object.fromEntries(pagePaths),
      '/llms.txt': get('get-llms', 'What this site is, when to use it and its list of pages', 'text/plain'),
      '/llms-full.txt': get('get-llms-full', 'Every public page in one markdown file', 'text/plain'),
      '/health.json': {
        get: {
          operationId: 'get-health',
          summary: 'Whether the site is being served',
          responses: {
            '200': {
              description: 'The site is up',
              content: {
                'application/json': {
                  schema: { type: 'object', required: ['status'], properties: { status: { const: 'pass' } } },
                },
              },
            },
          },
        },
      },
    },
  }
  return `${JSON.stringify(document, null, 2)}\n`
}

// static, like everything here: an answer at all is what says the site is up
const health = () => `${JSON.stringify({ status: 'pass' })}\n`

// https://www.rfc-editor.org/rfc/rfc9727, in the linkset format of RFC 9264
function apiCatalog() {
  const document = {
    linkset: [
      {
        anchor: `${siteUrl}/`,
        'service-desc': [{ href: `${siteUrl}/openapi.json`, type: 'application/json' }],
        'service-doc': [{ href: `${siteUrl}/llms.txt`, type: 'text/plain' }],
        status: [{ href: `${siteUrl}/health.json`, type: 'application/json' }],
      },
    ],
  }
  return `${JSON.stringify(document, null, 2)}\n`
}

export const agentFiles = {
  '/robots.txt': { body: robots, type: 'text/plain; charset=utf-8' },
  '/sitemap.xml': { body: sitemap, type: 'application/xml; charset=utf-8' },
  '/llms.txt': { body: llms, type: 'text/plain; charset=utf-8' },
  '/.well-known/ai-catalog.json': { body: aiCatalog, type: 'application/ai-catalog+json' },
  '/.well-known/poppy.json': { body: poppy, type: 'application/json' },
  '/auth.md': { body: authMd, type: 'text/markdown; charset=utf-8' },
  '/.well-known/oauth-protected-resource': { body: protectedResource, type: 'application/json' },
  '/.well-known/agent-skills/index.json': { body: skillsIndex, type: 'application/json; charset=utf-8' },
  [skillPath]: { body: skillMarkdown, type: 'text/markdown; charset=utf-8' },
  '/openapi.json': { body: openApi, type: 'application/json' },
  '/health.json': { body: health, type: 'application/json' },
  [apiCatalogPath]: {
    body: apiCatalog,
    type: 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
  },
} satisfies Record<string, { body: () => string; type: string }>

export function agentFileResponse(path: keyof typeof agentFiles) {
  const file = agentFiles[path]
  return new Response(file.body(), { headers: { 'Content-Type': file.type } })
}
