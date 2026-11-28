import type { MigrationView } from '../shared/types.ts'

export function exportLabel(view: MigrationView | null, busy: string): string {
  if (busy || !view) return 'Export'
  if (view.changed === false) return 'Already applied'
  if (view.exportedPath) return `Already written to ${view.filename}`
  if (!view.tested) return 'Test before export'
  return 'Export'
}
