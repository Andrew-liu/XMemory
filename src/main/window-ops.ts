import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import path from 'node:path'

export interface WindowLike {
  isDestroyed(): boolean
  isMinimized(): boolean
  restore(): void
  show(): void
  focus(): void
}

/** Restore from minimized state when needed, then show and focus the window. */
export function showWindow(win?: WindowLike): boolean {
  if (!win || win.isDestroyed()) return false
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  return true
}

/** Sliding-window limiter that prevents infinite auto-reload loops on repeated crashes. */
export class RecoveryLimiter {
  private timestamps: number[] = []
  constructor(
    private readonly maxAttempts = 3,
    private readonly windowMs = 60_000,
    private readonly now: () => number = () => Date.now()
  ) {}

  private prune(current: number) {
    this.timestamps = this.timestamps.filter(ts => current - ts < this.windowMs)
  }

  tryConsume(): boolean {
    const current = this.now()
    this.prune(current)
    if (this.timestamps.length >= this.maxAttempts) return false
    this.timestamps.push(current)
    return true
  }

  recentCount(): number {
    this.prune(this.now())
    return this.timestamps.length
  }

  reset() {
    this.timestamps = []
  }
}

export type DiagnosticEvent =
  | 'render-process-gone'
  | 'child-process-gone'
  | 'window-unresponsive'
  | 'window-responsive'
  | 'auto-reload'
  | 'auto-reload-exhausted'
  | 'manual-reload'

export interface DiagnosticInput {
  event: DiagnosticEvent
  reason?: string
  processType?: string
  exitCode?: number
}

export interface DiagnosticEntry extends DiagnosticInput {
  at: string
  version: string
}

/** Append-only local technical diagnostic log with rotation and strict field allowlist (no note content, paths, or secrets). */
export class DiagnosticsLog {
  readonly prevFile: string
  constructor(
    readonly file: string,
    private readonly version: string,
    private readonly maxBytes = 512 * 1024,
    private readonly now: () => Date = () => new Date()
  ) {
    const ext = path.extname(file)
    const base = ext ? file.slice(0, -ext.length) : file
    this.prevFile = `${base}.prev${ext || '.jsonl'}`
  }

  record(input: DiagnosticInput): boolean {
    try {
      mkdirSync(path.dirname(this.file), { recursive: true })
      if (existsSync(this.file) && statSync(this.file).size >= this.maxBytes) {
        renameSync(this.file, this.prevFile)
      }
      const entry: DiagnosticEntry = {
        at: this.now().toISOString(),
        version: this.version,
        event: input.event,
        ...(typeof input.reason === 'string' && input.reason ? { reason: input.reason.slice(0, 120) } : {}),
        ...(typeof input.processType === 'string' && input.processType ? { processType: input.processType.slice(0, 60) } : {}),
        ...(typeof input.exitCode === 'number' && Number.isFinite(input.exitCode) ? { exitCode: input.exitCode } : {})
      }
      appendFileSync(this.file, `${JSON.stringify(entry)}\n`, 'utf8')
      return true
    } catch {
      return false
    }
  }
}
