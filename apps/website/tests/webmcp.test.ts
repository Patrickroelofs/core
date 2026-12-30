import { afterEach, describe, expect, it, vi } from 'vitest'
import { person, publicPages } from '../src/seo/pages'
import { registerTools, siteTools, type Tool } from '../src/seo/webmcp'

const openPage = vi.fn(async () => {})
const tools = siteTools(openPage)
const tool = (name: string) => tools.find((t) => t.name === name) as Tool

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  openPage.mockClear()
})

describe('registration', () => {
  it('uses window.toolManager when it exists, with the nested shape from the spec', async () => {
    const toolManager = { registerTool: vi.fn(async () => {}) }
    const modelContext = { registerTool: vi.fn(async () => {}) }
    const { signal } = new AbortController()
    await registerTools({ toolManager, modelContext }, tools, signal)
    expect(modelContext.registerTool).not.toHaveBeenCalled()
    expect(toolManager.registerTool).toHaveBeenCalledTimes(tools.length)
    const { name, title, description, inputSchema, outputSchema, execute } = tool('open_page')
    expect(toolManager.registerTool).toHaveBeenCalledWith({
      name,
      naturalLanguageProperties: {
        title,
        description,
        inputSchema,
        outputSchema,
        annotations: { effectHint: 'modifies', outputTrustHint: 'trusted' },
      },
      execute,
      signal,
    })
  })

  it('falls back to document.modelContext, with the flat shape Chrome expects', async () => {
    const modelContext = { registerTool: vi.fn(async () => {}) }
    const { signal } = new AbortController()
    await registerTools({ modelContext }, tools, signal)
    expect(modelContext.registerTool).toHaveBeenCalledTimes(tools.length)
    const { name, title, description, inputSchema, execute } = tool('read_page')
    expect(modelContext.registerTool).toHaveBeenCalledWith(
      { name, title, description, inputSchema, annotations: { readOnlyHint: true }, execute },
      { signal },
    )
  })

  it('does nothing without WebMCP, and one refused tool does not stop the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await registerTools({}, tools, new AbortController().signal)
    expect(warn).not.toHaveBeenCalled()
    const modelContext = { registerTool: vi.fn(async () => {}).mockRejectedValueOnce(new Error('refused')) }
    await registerTools({ modelContext }, tools, new AbortController().signal)
    expect(modelContext.registerTool).toHaveBeenCalledTimes(tools.length)
    expect(warn).toHaveBeenCalledOnce()
  })
})

describe('tools', () => {
  it('lists the public pages only', async () => {
    const { pages } = (await tool('list_pages').execute({})) as { pages: { path: string }[] }
    expect(pages.map(({ path }) => path)).toEqual(publicPages)
  })

  it('reads the markdown copy of a page', async () => {
    const fetch = vi.fn(async () => new Response('# About'))
    vi.stubGlobal('fetch', fetch)
    const { signal } = new AbortController()
    const result = await tool('read_page').execute({ path: '/about' }, { signal })
    expect(fetch).toHaveBeenCalledWith('/about.md', { signal })
    expect(result).toEqual({ url: 'https://patrickroelofs.com/about', markdown: '# About' })
  })

  it('reports a page that could not be read', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    await expect(tool('read_page').execute({ path: '/about' })).rejects.toThrow('404')
  })

  it('opens public pages and refuses anything else', async () => {
    await tool('open_page').execute({ path: '/photography' })
    expect(openPage).toHaveBeenCalledExactlyOnceWith('/photography')
    for (const path of ['/writing', 'https://example.com', undefined]) {
      await expect(tool('open_page').execute({ path })).rejects.toThrow(RangeError)
    }
    expect(openPage).toHaveBeenCalledOnce()
  })

  it('gives the published contact details', async () => {
    expect(await tool('get_contact_details').execute({})).toMatchObject({ email: person.email })
  })
})
