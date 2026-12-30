// WebMCP: the site's key actions as tools for AI agents in the visitor's browser.
// https://webmachinelearning.github.io/webmcp/
import { markdownPath, type Page, type PagePath, pages, pageUrl, person, publicPages } from './pages'

type Schema = Record<string, unknown>
type Execute = (input: Record<string, unknown>, options?: { signal?: AbortSignal }) => Promise<unknown>

export type Tool = {
  name: string
  title: string
  description: string
  inputSchema: Schema
  outputSchema: Schema
  /** `none` only reads, `modifies` changes something that is easily undone */
  effect: 'none' | 'modifies'
  execute: Execute
}

/** The parts of the API that are used here: `window.toolManager` in the spec, `document.modelContext` in Chrome. */
export type WebMcpHost = {
  toolManager?: {
    registerTool(tool: {
      name: string
      naturalLanguageProperties: {
        title: string
        description: string
        inputSchema: Schema
        outputSchema: Schema
        annotations: { effectHint: Tool['effect']; outputTrustHint: 'trusted' }
      }
      execute: Execute
      signal: AbortSignal
    }): Promise<void>
  }
  modelContext?: {
    registerTool(
      tool: Pick<Tool, 'name' | 'title' | 'description' | 'inputSchema' | 'execute'> & {
        annotations: { readOnlyHint: boolean }
      },
      options: { signal: AbortSignal },
    ): Promise<void>
  }
}

const string = { type: 'string' }
const object = (properties: Schema) => ({ type: 'object', properties, required: Object.keys(properties) })
const noInput = { type: 'object', properties: {} }
const pathInput = object({
  path: { type: 'string', enum: publicPages, description: 'Path of the page, as returned by list_pages.' },
})

// agents may skip the input schema, so the path is checked here too
function publicPage(path: unknown): PagePath {
  const page = publicPages.find((p) => p === path)
  if (!page) throw new RangeError(`Unknown page. Use one of: ${publicPages.join(', ')}`)
  return page
}

export function siteTools(openPage: (path: PagePath) => Promise<unknown>): Tool[] {
  return [
    {
      name: 'list_pages',
      title: 'List pages',
      description: `Lists every page on the website of ${person.name}, with its path, title, URL and description.`,
      inputSchema: noInput,
      outputSchema: object({
        pages: {
          type: 'array',
          items: {
            type: 'object',
            properties: { path: string, title: string, url: string, description: string },
            required: ['path', 'title', 'url'],
          },
        },
      }),
      effect: 'none',
      execute: async () => ({
        pages: publicPages.map((path) => {
          const { title, description }: Page = pages[path]
          return { path, title, url: pageUrl(path), ...(description ? { description } : {}) }
        }),
      }),
    },
    {
      name: 'read_page',
      title: 'Read a page',
      description:
        'Returns the full content of one page as markdown, without leaving the current page. Photo series list every photograph with a description.',
      inputSchema: pathInput,
      outputSchema: object({ url: string, markdown: string }),
      effect: 'none',
      execute: async ({ path }, options) => {
        const page = publicPage(path)
        const response = await fetch(markdownPath(page), { signal: options?.signal })
        if (!response.ok) throw new Error(`Could not read ${page}: the server answered ${response.status}`)
        return { url: pageUrl(page), markdown: await response.text() }
      },
    },
    {
      name: 'open_page',
      title: 'Open a page',
      description: 'Opens one page in the current tab, so the user sees it. To only read a page, use read_page.',
      inputSchema: pathInput,
      outputSchema: object({ url: string }),
      effect: 'modifies',
      execute: async ({ path }) => {
        const page = publicPage(path)
        await openPage(page)
        return { url: pageUrl(page) }
      },
    },
    {
      name: 'get_contact_details',
      title: 'Get contact details',
      description: `Returns who ${person.name} is and how to reach him: job, employer, email address and profiles. The site itself cannot send messages.`,
      inputSchema: noInput,
      outputSchema: object({
        name: string,
        jobTitle: string,
        employer: string,
        email: string,
        profiles: { type: 'array', items: string },
      }),
      effect: 'none',
      execute: async () => {
        const { name, jobTitle, employer, email, profiles } = person
        return { name, jobTitle, employer, email, profiles }
      },
    },
  ]
}

/** Registers the tools until `signal` aborts. Does nothing in browsers without WebMCP. */
export async function registerTools({ toolManager, modelContext }: WebMcpHost, tools: Tool[], signal: AbortSignal) {
  const register = async ({ name, execute, effect, outputSchema, ...tool }: Tool) => {
    if (toolManager) {
      const annotations = { effectHint: effect, outputTrustHint: 'trusted' } as const
      await toolManager.registerTool({
        name,
        naturalLanguageProperties: { ...tool, outputSchema, annotations },
        execute,
        signal,
      })
    } else if (modelContext) {
      // current Chrome: a flat tool, and the signal in a second argument
      const annotations = { readOnlyHint: effect === 'none' }
      await modelContext.registerTool({ name, ...tool, annotations, execute }, { signal })
    }
  }
  const results = await Promise.allSettled(tools.map(register))
  if (signal.aborted) return
  for (const result of results) {
    if (result.status === 'rejected') console.warn('WebMCP tool not registered:', result.reason)
  }
}
