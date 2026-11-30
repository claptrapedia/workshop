import type { Router } from '../http.ts'
import { coreRoutes } from './core.ts'
import { agentRoutes } from './agents.ts'
import { sourceRoutes } from './sources.ts'
import { researchRoutes } from './research.ts'
import { migrateRoutes } from './migrate.ts'
import { runRoutes } from './runs.ts'
import { previewRoutes } from './preview.ts'

export function registerRoutes(router: Router): void {
  coreRoutes(router)
  agentRoutes(router)
  sourceRoutes(router)
  researchRoutes(router)
  migrateRoutes(router)
  runRoutes(router)
  previewRoutes(router)
}
