import type { Router } from '../http.ts'
import { coreRoutes } from './core.ts'
import { agentRoutes } from './agents.ts'
import { sourceRoutes } from './sources.ts'

export function registerRoutes(router: Router): void {
  coreRoutes(router)
  agentRoutes(router)
  sourceRoutes(router)
}
