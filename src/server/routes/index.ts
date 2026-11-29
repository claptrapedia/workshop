import type { Router } from '../http.ts'
import { coreRoutes } from './core.ts'

export function registerRoutes(router: Router): void {
  coreRoutes(router)
}
