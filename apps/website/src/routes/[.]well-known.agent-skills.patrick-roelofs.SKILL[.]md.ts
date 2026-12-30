import { createFileRoute } from '@tanstack/react-router'
import { agentFileResponse } from '../seo/agents'

export const Route = createFileRoute('/.well-known/agent-skills/patrick-roelofs/SKILL.md')({
  server: { handlers: { GET: () => agentFileResponse('/.well-known/agent-skills/patrick-roelofs/SKILL.md') } },
})
