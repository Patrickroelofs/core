import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { registerTools, siteTools, type WebMcpHost } from '@/seo/webmcp'

/** Offers the site's tools to AI agents in the browser, on every page. Renders nothing. */
export function WebMcp() {
  const router = useRouter()

  useEffect(() => {
    const { toolManager } = window as WebMcpHost
    const { modelContext } = document as WebMcpHost
    const controller = new AbortController()
    const tools = siteTools((path) => router.navigate({ href: path }))
    registerTools({ toolManager, modelContext }, tools, controller.signal)
    return () => controller.abort()
  }, [router])

  return null
}
