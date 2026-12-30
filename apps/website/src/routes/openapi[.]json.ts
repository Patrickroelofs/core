import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/openapi.json')({
  server: { handlers: { GET: () => agentFileResponse('/openapi.json') } },
})
