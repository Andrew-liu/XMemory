import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DiagnosticsLog, RecoveryLimiter, showWindow, type WindowLike } from '../src/main/window-ops'

const temporary = path.resolve(process.cwd(), '../../trash/xmemeory-dev/window-ops-tests')
mkdirSync(temporary, { recursive: true })
const dirs: string[] = []
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

describe('showWindow', () => {
  it('最小化窗口先 restore 再 show 和 focus', () => {
    const calls: string[] = []
    const win: WindowLike = {
      isDestroyed: () => false,
      isMinimized: () => true,
      restore: () => calls.push('restore'),
      show: () => calls.push('show'),
      focus: () => calls.push('focus')
    }
    expect(showWindow(win)).toBe(true)
    expect(calls).toEqual(['restore', 'show', 'focus'])
  })

  it('未最小化的隐藏窗口直接 show 和 focus，不调用 restore', () => {
    const calls: string[] = []
    const win: WindowLike = {
      isDestroyed: () => false,
      isMinimized: () => false,
      restore: () => calls.push('restore'),
      show: () => calls.push('show'),
      focus: () => calls.push('focus')
    }
    expect(showWindow(win)).toBe(true)
    expect(calls).toEqual(['show', 'focus'])
  })

  it('已销毁或空窗口安全返回 false', () => {
    expect(showWindow(undefined)).toBe(false)
    const restore = vi.fn()
    const show = vi.fn()
    const focus = vi.fn()
    expect(showWindow({ isDestroyed: () => true, isMinimized: () => true, restore, show, focus })).toBe(false)
    expect(restore).not.toHaveBeenCalled()
    expect(show).not.toHaveBeenCalled()
    expect(focus).not.toHaveBeenCalled()
  })
})

describe('RecoveryLimiter', () => {
  it('60 秒窗口内最多允许 3 次自动重载，窗口滑出后重新放行', () => {
    let clock = 1_000
    const limiter = new RecoveryLimiter(3, 60_000, () => clock)
    expect(limiter.tryConsume()).toBe(true)
    clock += 10_000
    expect(limiter.tryConsume()).toBe(true)
    clock += 10_000
    expect(limiter.tryConsume()).toBe(true)
    expect(limiter.recentCount()).toBe(3)
    expect(limiter.tryConsume()).toBe(false)

    // 第一次尝试距今超过 60 秒后恢复放行
    clock = 61_001
    expect(limiter.recentCount()).toBe(2)
    expect(limiter.tryConsume()).toBe(true)
    expect(limiter.tryConsume()).toBe(false)

    limiter.reset()
    expect(limiter.recentCount()).toBe(0)
    expect(limiter.tryConsume()).toBe(true)
  })
})

describe('DiagnosticsLog', () => {
  it('仅写入白名单技术字段，超过上限自动轮转到 prev 文件', () => {
    const dir = mkdtempSync(path.join(temporary, 'diag-'))
    dirs.push(dir)
    const file = path.join(dir, 'diagnostics.jsonl')
    const log = new DiagnosticsLog(file, '0.8.1', 256, () => new Date('2026-12-20T06:00:00.000Z'))

    expect(log.record({ event: 'child-process-gone', processType: 'GPU', reason: 'crashed', exitCode: -1 })).toBe(true)
    const firstLine = JSON.parse(readFileSync(file, 'utf8').trim())
    expect(firstLine).toEqual({
      at: '2026-12-20T06:00:00.000Z',
      version: '0.8.1',
      event: 'child-process-gone',
      reason: 'crashed',
      processType: 'GPU',
      exitCode: -1
    })

    // 塞满超过 256 字节触发轮转
    for (let i = 0; i < 4; i++) log.record({ event: 'window-unresponsive' })
    expect(existsSync(log.prevFile)).toBe(true)
    const currentLines = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    expect(currentLines.length).toBeGreaterThanOrEqual(1)
    expect(currentLines[0].event).toBe('window-unresponsive')
  })

  it('路径不可写时静默返回 false 不抛异常', () => {
    const dir = mkdtempSync(path.join(temporary, 'diag-err-'))
    dirs.push(dir)
    const blocker = path.join(dir, 'not-a-dir')
    writeFileSync(blocker, 'file')
    const log = new DiagnosticsLog(path.join(blocker, 'diagnostics.jsonl'), '0.8.1')
    expect(log.record({ event: 'manual-reload' })).toBe(false)
  })
})
