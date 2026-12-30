# Agents

Package-specific rules live in that package's `AGENTS.md`.

## UI components

Components live in `apps/website/src/components/ui/<name>/`. Style with Tailwind v4 classes inline in the component's `className` (`cva` from `class-variance-authority`, in the same file, only where there are variants) and the semantic tokens in `packages/theme/theme.css` (`bg-bg-canvas`, `text-fg-default`, `gap-fluid-m`, ...); never accept `className`. Write class names as complete literal strings, Tailwind can't see ones built with template literals. Build on Base UI primitives.

## Checks

- `pnpm check` (Biome) and `pnpm typecheck` must pass.
- `pnpm test` builds the website and runs Vitest (`apps/website/tests`): the SEO modules, the preview-server middleware and the prerendered output. Every public page needs at least 500 characters of text inside `<main>`.
- PRs that change `packages/theme` or `apps/website` get a demo recorded with the `record-pr-demo` skill.

## SEO

Page titles, descriptions and Open Graph images come from `apps/website/src/seo/pages.ts`. Add new pages there and set the route's `head: () => seo('/path')`; the OG image (`/og/<path>.png`) is rendered with satori and prerendered at build. Tags use absolute URLs on `VITE_SITE_URL` (build-time, defaults to `https://patrickroelofs.com`); set it per deploy, e.g. `VITE_SITE_URL=https://v2.patrickroelofs.com`.

## WebMCP

Every page registers WebMCP tools for agents in the browser: they are defined in `apps/website/src/seo/webmcp.ts` and registered by `<WebMcp />` in the root route (`window.toolManager` from the spec, otherwise Chrome's `document.modelContext`). They only cover `publicPages`. When you add or rename a tool, update the list in `whenToUse`. A new form gets `toolname`, `tooldescription` and `toolparamdescription` attributes.

## Agents (GEO)

`seo()` also emits the canonical URL, JSON-LD (`person` in `pages.ts` holds the facts) and a markdown alternate. `robots.txt`, `sitemap.xml`, `llms.txt` and `/.well-known/poppy.json` ([Personal Agent Protocol](https://personalagentprotocol.org/docs/1.0/spec#discovery)) are generated from `pages.ts` in `apps/website/src/seo/agents.ts`; the AI crawler policy (`Content-Signal`) is set there. The build writes a markdown copy of every public page (`/about.md`, `/index.md`) and `llms-full.txt` from the prerendered `<main>` (`src/seo/markdown.ts`), so keep page content inside `<main>` and mark decoration `aria-hidden`. `/.well-known/api-catalog` (RFC 9727) lists the site's one API, the read-only markdown pages: `/openapi.json` (from `pages.ts`), `llms.txt` as its docs and `/health.json`, all in `agents.ts`. The preview server sets the content type of the extensionless files (the catalog, the OAuth metadata), serves the markdown for `Accept: text/markdown` and adds the `Link` headers. Unknown URLs get a 404 there too: markdown (`notFoundMarkdown` in `agents.ts`) for `Accept: text/markdown`, the prerendered `404.html` for browsers. `llms.txt` carries the when-to-use guidance for agents (`whenToUse` in `agents.ts`); keep it above the `##` file lists, which may only hold links. The same guidance is published as an agent skill (`/.well-known/agent-skills/patrick-roelofs/SKILL.md`), listed with its sha256 digest in `/.well-known/agent-skills/index.json`; both are generated in `agents.ts`. `/auth.md` and `/.well-known/oauth-protected-resource` (also in `agents.ts`) tell agents that no registration or credentials are needed; only publish `/.well-known/oauth-authorization-server` with an `agent_auth` block once its endpoints exist. `poppy.json` declares only what the site implements: the website and that same API, no agent or sign-in. That holds as long as `/.well-known/oauth-protected-resource` lists no `authorization_servers`. `/privacy` describes what the site really does: update it when adding analytics, cookies, forms or third-party embeds.
