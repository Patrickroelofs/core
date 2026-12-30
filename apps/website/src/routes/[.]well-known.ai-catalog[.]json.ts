import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/.well-known/ai-catalog.json')({
  server: { handlers: { GET: () => agentFileResponse('/.well-known/ai-catalog.json') } },
})
