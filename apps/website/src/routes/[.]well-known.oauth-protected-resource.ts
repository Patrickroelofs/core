import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/.well-known/oauth-protected-resource')({
  server: { handlers: { GET: () => agentFileResponse('/.well-known/oauth-protected-resource') } },
})
