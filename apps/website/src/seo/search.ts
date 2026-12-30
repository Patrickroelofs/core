// Search for Agents: `GET /.well-known/search?q=...`, answered by the preview server (markdown.ts)
// from the markdown copies of the pages. The site is small enough to rank in memory.
import { markdownPath, type Page, type PagePath, pages, pageUrl, publicPages, siteName, siteUrl } from './pages'

const maxResults = 8
const maxQueryLength = 200
const chunkLength = 1200
// words in an average section
const typicalLength = 80

function tokens(text: string) {
  const words = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
  return (words ?? []).map((word) => (word.length > 3 ? word.replace(/(?<!s)s$/, '') : word))
}

const stopWords = new Set(
  tokens(
    'a about an and are as at be by can could did do does for from had has have he her him his how i in is it its me my of on or she so tell that the their them they this to us was we were what when where which who why will with would you your',
  ),
)
// the whole site is about one person, so next to other words the name says very little
const nameWords = new Set(tokens(siteName))
const termWeight = (term: string) => (nameWords.has(term) ? 0.1 : 1)

type Entry = { path: PagePath; heading: string; body: string; words: Map<string, number>; teaser: boolean }

/** Splits text on blank lines into pieces of about `chunkLength` characters. */
function chunks(text: string) {
  const result: string[] = []
  for (const paragraph of text.split(/\n{2,}/)) {
    const last = result.at(-1)
    if (last !== undefined && last.length + paragraph.length < chunkLength)
      result[result.length - 1] += `\n\n${paragraph}`
    else result.push(paragraph)
  }
  return result.map((chunk) => chunk.trim())
}

/** One entry per section of every page, with the words it can be found by and their weight. */
export function buildSearchIndex(documents: Iterable<readonly [PagePath, string]>) {
  const entries: Entry[] = []
  for (const [path, markdown] of documents) {
    const page: Page = pages[path]
    const sections = markdown.replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n(?=#{1,3} )/)
    let first = true
    for (const section of sections) {
      const [, heading = '', rest] = section.trim().match(/^(?:#{1,3} (.*)(?:\n|$))?([\s\S]*)$/) as RegExpMatchArray
      for (const body of chunks(rest)) {
        if (!heading && !body) continue
        const words = new Map<string, number>()
        const add = (text: string, weight: number) => {
          for (const word of tokens(text)) words.set(word, (words.get(word) ?? 0) + weight)
        }
        const text = body.replace(/\]\([^)]*\)/g, '] ')
        // a word in a short text counts for more than one in a long text
        add(text, 1 / (0.25 + (0.75 * tokens(text).length) / typicalLength))
        add(heading, 3)
        // the top of a page stands for the whole page, so it outranks a teaser elsewhere that links to it
        add(page.title, first ? 5 : 2)
        if (first) add(page.description ?? '', 2)
        // a section that introduces another page and links to it: that page is the better answer
        const teaser = publicPages.some(
          (p) => p !== path && pages[p].title === heading.trim() && body.includes(`](${pageUrl(p)})`),
        )
        entries.push({ path, heading: first ? '' : heading.trim(), body, words, teaser })
        first = false
      }
    }
  }
  return entries
}

/** How strongly an entry matches a term; "photo" also finds "photography", at half the weight. */
function frequency(entry: Entry, term: string) {
  let count = entry.words.get(term) ?? 0
  if (term.length < 4) return count
  for (const [word, weight] of entry.words) if (word !== term && word.startsWith(term)) count += weight / 2
  return count
}

export function search(index: Entry[], query: string) {
  const terms = [...new Set(tokens(query.slice(0, maxQueryLength)))].filter((term) => !stopWords.has(term))
  const totalWeight = terms.reduce((sum, term) => sum + termWeight(term), 0)
  const scores = index.map(() => ({ score: 0, matched: 0 }))
  for (const term of terms) {
    const counts = index.map((entry) => frequency(entry, term))
    const found = counts.filter((count) => count > 0).length
    // rare words say more than common ones, and repeating a word helps less each time
    const rarity = Math.log(1 + index.length / (found || 1))
    counts.forEach((count, i) => {
      if (count === 0) return
      scores[i].score += (termWeight(term) * rarity * count) / (count + 1.5)
      scores[i].matched += termWeight(term)
    })
  }
  return index
    .map((entry, i) => ({
      entry,
      score: scores[i].score * (scores[i].matched / totalWeight) * (entry.teaser ? 0.5 : 1),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map(({ entry }) => entry)
}

/** Body of a search response. The first heading is how agents tell it from an ordinary page. */
export function searchMarkdown(results: Entry[]) {
  if (results.length === 0) {
    return [
      '# Search results',
      '',
      'No results found. These are all the pages on this site:',
      '',
      ...publicPages.map((path) => `- [${(pages[path] as Page).title}](${siteUrl}${markdownPath(path)})`),
      '',
    ].join('\n')
  }
  const blocks = results.map(({ path, heading, body }) => {
    const title = (pages[path] as Page).title
    return [
      `## ${heading && heading.replace(/\.$/, '') !== title ? `${title}: ${heading}` : title}`,
      `Source: ${pageUrl(path)}`,
      ...(body ? [body] : []),
    ].join('\n\n')
  })
  return `${['# Search results', ...blocks].join('\n\n')}\n`
}

export const searchUsageMarkdown = `# Search needs a query\n\nAdd one with \`q\`: ${siteUrl}/.well-known/search?q=photography\n`
