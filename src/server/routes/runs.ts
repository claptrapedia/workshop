import { HttpError, type Router } from '../http.ts'
import { RunBusy, cancelRun, currentRun, pauseRun, resumeRun, runsHistory, startRun, type Job, type Scope } from '../runs.ts'
import { invalidate } from '../work.ts'

export function runRoutes(router: Router): void {
  router.post('/api/runs/start', async (ctx) => {
    const body = (await ctx.body()) as { job?: Job; scope?: Scope; refetch?: boolean; redo?: boolean }
    const job: Job = body.job && ['find', 'draft', 'approve', 'queue', 'check'].includes(body.job) ? body.job : 'full'
    try {
      const r = startRun(job, body.scope ?? { kind: 'all' }, body.refetch === true || body.redo === true)
      invalidate('runs')
      return { id: r.id, label: r.label }
    } catch (error) {
      throw new HttpError(error instanceof RunBusy ? 409 : 400, (error as Error).message, undefined, false)
    }
  })
  router.post('/api/runs/pause', () => {
    pauseRun()
    invalidate('runs')
    return { ok: true }
  })
  router.post('/api/runs/resume', () => {
    resumeRun()
    invalidate('runs')
    return { ok: true }
  })
  router.post('/api/runs/cancel', () => {
    cancelRun()
    invalidate('runs')
    return { ok: true }
  })
  router.get('/api/runs', () => ({ current: currentRun() ? runsHistory(1)[0] : null, history: runsHistory(20) }))
}
