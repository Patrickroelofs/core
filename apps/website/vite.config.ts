import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import redact from '@tanstack/redact/vite'
import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'
import { agentFiles } from './src/seo/agents'
import { markdownHooks, markdownNegotiation } from './src/seo/markdown'
import { mcpServer } from './src/seo/mcp'
import { ogImagePath, publicPages } from './src/seo/pages'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const hiddenRoutes = /^(projects|writing)\.(?!cascade\.)/

function staticRoutes(dir: string) {
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !hiddenRoutes.test(file))
    .map((file) =>
      file
        .replace(/\.tsx?$/, '')
        .split(/[/.](?![^[]*\])/)
        .filter((segment) => !['index', 'route'].includes(segment) && !/^[_(]/.test(segment))
        .map((segment) => segment.replace(/\[(.+?)\]/g, '$1')),
    )
    .filter((segments) => !segments.some((segment) => segment.startsWith('$') || segment.startsWith('-')))
    .map((segments) => `/${segments.join('/')}`)
  return [...new Set(files)]
}

export default defineConfig({
  plugins: [
    // before nitro, whose preview middleware answers every request, and MCP before the markdown 404s
    mcpServer(path.join(dirname, '.output/public')),
    markdownNegotiation(path.join(dirname, '.output/public')),
    redact(),
    tanstackStart({ router: { routeFileIgnorePattern: hiddenRoutes.source } }),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
    nitro({
      preset: 'static',
      prerender: {
        crawlLinks: true,
        routes: [
          ...staticRoutes(path.join(dirname, 'src/routes')),
          ...publicPages.map(ogImagePath),
          ...Object.keys(agentFiles),
        ],
      },
      hooks: markdownHooks(),
      compressPublicAssets: { gzip: true, brotli: true },
    }),
    tailwindcss(),
  ],
  environments: { ssr: { resolve: { noExternal: true, external: ['satori', '@resvg/resvg-js'] } } },
  optimizeDeps: { exclude: ['@resvg/resvg-js'] },
  resolve: { alias: { '@/': `${path.resolve(dirname, 'src')}/` } },
  server: { port: 3000 },
  preview: {
    host: true,
    port: Number(process.env.PORT) || 3000,
    strictPort: true,
    allowedHosts: ['.patrickroelofs.com'],
    // Vite's own CORS handler would answer the preflights for /mcp, and refuse them
    cors: false,
  },
})
