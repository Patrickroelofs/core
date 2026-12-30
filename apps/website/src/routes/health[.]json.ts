import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/health.json')({
  server: { handlers: { GET: () => agentFileResponse('/health.json') } },
})
