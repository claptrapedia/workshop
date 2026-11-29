import { spawn } from 'node:child_process'
import net from 'node:net'
import { env } from '../config.ts'

/**
 * The disposable test database: a second container from the database repo's image,
 * claptrapedia-postgres:17.2, on 127.0.0.1:5433 with its own anonymous volume. Started
 * for a test and removed when the test is finished. The catalogue container
 * (claptrapedia, port 5432, volume pgdata) is never touched.
 */

export const IMAGE = 'claptrapedia-postgres:17.2'
export const CONTAINER = 'claptrapedia-workshop-test'

export type Exec = { code: number | null; stdout: string; stderr: string }

export function sh(command: string, args: string[], opts: { cwd?: string; input?: string; timeoutMs?: number; env?: Record<string, string> } = {}): Promise<Exec> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    const child = spawn(command, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    const timer = opts.timeoutMs ? setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs) : null
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')))
    child.on('error', (error) => {
      if (timer) clearTimeout(timer)
      resolve({ code: null, stdout, stderr: `${stderr}${error.message}` })
    })
    child.on('close', (code) => {
      if (timer) clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
    child.stdin.end(opts.input ?? '')
  })
}

function testUrl(): URL {
  return new URL(env().testDatabaseUrl)
}

function portOpen(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

export class DockerProblem extends Error {
  detail: string
  constructor(message: string, detail = '') {
    super(message)
    this.detail = detail
  }
}

export async function ensureImage(databaseDir: string): Promise<void> {
  const inspect = await sh('docker', ['image', 'inspect', IMAGE])
  if (inspect.code === 0) return
  const build = await sh('docker', ['build', '-t', IMAGE, databaseDir], { timeoutMs: 600_000 })
  if (build.code !== 0) throw new DockerProblem(`Could not build ${IMAGE} from ${databaseDir}/Dockerfile.`, `${build.stdout}\n${build.stderr}`)
}

export async function stopTestDb(): Promise<void> {
  await sh('docker', ['rm', '-f', '-v', CONTAINER])
}

export async function startTestDb(databaseDir: string): Promise<string> {
  const url = testUrl()
  const port = Number(url.port || 5433)
  if (port === 5432) throw new DockerProblem('CLAPTRAPEDIA_TEST_DATABASE_URL points at port 5432, the catalogue database. The test database is 127.0.0.1:5433.')
  const info = await sh('docker', ['info', '--format', '{{.ServerVersion}}'])
  if (info.code !== 0) throw new DockerProblem('Docker is not running. Start Docker Desktop and try again.', info.stderr)
  await ensureImage(databaseDir)
  await stopTestDb()
  if (await portOpen(port)) throw new DockerProblem(`Something else is listening on 127.0.0.1:${port}. The test database needs that port.`)
  const user = decodeURIComponent(url.username || 'claptrapedia')
  const password = decodeURIComponent(url.password || 'claptrapedia')
  const db = url.pathname.replace(/^\//, '') || 'claptrapedia'
  const run = await sh('docker', ['run', '-d', '--name', CONTAINER, '-p', `127.0.0.1:${port}:5432`, '-e', `POSTGRES_USER=${user}`, '-e', `POSTGRES_PASSWORD=${password}`, '-e', `POSTGRES_DB=${db}`, IMAGE])
  if (run.code !== 0) throw new DockerProblem(`Could not start the test database container from ${IMAGE}.`, `${run.stdout}\n${run.stderr}`)
  const started = Date.now()
  while (Date.now() - started < 60_000) {
    const ready = await sh('docker', ['exec', CONTAINER, 'pg_isready', '-U', user, '-d', db, '-h', '127.0.0.1'])
    if (ready.code === 0 && (await portOpen(port))) {
      // The entrypoint restarts the server once after init; wait for the second start.
      await new Promise((r) => setTimeout(r, 800))
      const again = await sh('docker', ['exec', CONTAINER, 'pg_isready', '-U', user, '-d', db, '-h', '127.0.0.1'])
      if (again.code === 0) return `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${port}/${db}?sslmode=disable`
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  const logs = await sh('docker', ['logs', CONTAINER])
  await stopTestDb()
  throw new DockerProblem('The test database did not become ready within 60 seconds.', logs.stdout + logs.stderr)
}

export async function testPsql(sql: string): Promise<Exec> {
  const url = testUrl()
  return sh('docker', ['exec', '-i', CONTAINER, 'psql', '-U', decodeURIComponent(url.username || 'claptrapedia'), '-d', url.pathname.replace(/^\//, '') || 'claptrapedia', '-v', 'ON_ERROR_STOP=1', '-At', '-F', '\t'], { input: sql })
}
