import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/auth.md')({
  server: { handlers: { GET: () => agentFileResponse('/auth.md') } },
})
