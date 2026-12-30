import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/.well-known/api-catalog')({
  server: { handlers: { GET: () => agentFileResponse('/.well-known/api-catalog') } },
})
