import { _electron as electron, expect } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import path from 'node:path'

const temporary = path.resolve(process.cwd(), '../../trash/xmemeory-dev/desktop-window-recovery')
mkdirSync(temporary, { recursive: true })
const userData = mkdtempSync(path.join(temporary, 'profile-'))
const env: Record<string, string> = {
  ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
  XMEMEORY_TEST_DATA: userData
}
delete env.ELECTRON_RUN_AS_NODE
const args = process.env.XMEMEORY_TEST_EXE ? [] : ['.']
const app = await electron.launch({ ...(process.env.XMEMEORY_TEST_EXE ? { executablePath: process.env.XMEMEORY_TEST_EXE } : {}), args, env })

try {
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: '这一周的灵感' })).toBeVisible()

  // 1. 窗口最小化后，通过应用菜单「显示窗口」（统一走 showWindow）应能还原并显示
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized()), { timeout: 5000 }).toBe(true)
  await app.evaluate(({ Menu }) => {
    const appMenu = Menu.getApplicationMenu()
    const main = appMenu?.items.find(item => item.label === 'XMemeory')
    const showItem = main?.submenu?.items.find(item => item.label === '显示窗口')
    if (!showItem) throw new Error('缺少显示窗口菜单项')
    showItem.click()
  })
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    return !w.isMinimized() && w.isVisible()
  }), { timeout: 5000 }).toBe(true)

  // 2. 新建一条灵感并保存，再通过菜单「重新加载界面」安全重载并记录诊断日志
  await page.getByRole('button', { name: '新灵感', exact: true }).click()
  await page.getByRole('button', { name: '切换 Markdown 源码' }).click()
  await page.getByRole('textbox', { name: 'Markdown 源码' }).fill('重载前已保存正文')
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible()

  await app.evaluate(({ Menu }) => {
    const appMenu = Menu.getApplicationMenu()
    const main = appMenu?.items.find(item => item.label === 'XMemeory')
    const reloadItem = main?.submenu?.items.find(item => item.label === '重新加载界面')
    if (!reloadItem) throw new Error('缺少重新加载界面菜单项')
    reloadItem.click()
  })

  await expect(page.getByRole('heading', { name: '这一周的灵感' })).toBeVisible({ timeout: 10000 })
  const snapshotAfterReload = await page.evaluate(() => window.xm.snapshot())
  expect(snapshotAfterReload.notes.some(n => n.body.includes('重载前已保存正文'))).toBe(true)

  const diagFile = path.join(userData, 'diagnostics.jsonl')
  await expect.poll(() => existsSync(diagFile), { timeout: 5000 }).toBe(true)
  const diagEntries = readFileSync(diagFile, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  expect(diagEntries.some(e => e.event === 'manual-reload')).toBe(true)

  // 3. 验证未保存正文触发「重新加载界面」时会先刷盘保存再重载，不丢数据
  await page.getByRole('button', { name: '新灵感', exact: true }).click()
  await page.getByRole('button', { name: '切换 Markdown 源码' }).click()
  await page.getByRole('textbox', { name: 'Markdown 源码' }).fill('重载时自动刷盘的未保存正文')
  await app.evaluate(({ Menu }) => {
    const appMenu = Menu.getApplicationMenu()
    const main = appMenu?.items.find(item => item.label === 'XMemeory')
    const reloadItem = main?.submenu?.items.find(item => item.label === '重新加载界面')
    reloadItem?.click()
  })
  await expect(page.getByRole('heading', { name: '这一周的灵感' })).toBeVisible({ timeout: 10000 })
  const snapshotAfterDirtyReload = await page.evaluate(() => window.xm.snapshot())
  expect(snapshotAfterDirtyReload.notes.some(n => n.body.includes('重载时自动刷盘的未保存正文'))).toBe(true)

  // 4. 验证模拟 render-process-gone 事件触发自动重载并写入诊断日志
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.webContents.emit('render-process-gone', {} as Electron.Event, { reason: 'crashed', exitCode: 1 })
  })
  await expect(page.getByRole('heading', { name: '这一周的灵感' })).toBeVisible({ timeout: 10000 })
  await expect.poll(() => {
    const entries = readFileSync(diagFile, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    return entries.some(e => e.event === 'render-process-gone') && entries.some(e => e.event === 'auto-reload')
  }, { timeout: 5000 }).toBe(true)

  console.log('PASS: 最小化经菜单显示窗口还原成功；重新加载界面保护未保存正文并写入诊断日志；render-process-gone 自动恢复成功')
} finally {
  await app.close()
}
