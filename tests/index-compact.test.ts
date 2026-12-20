import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Library } from '../src/main/library'

const temporary = path.resolve(process.cwd(), '../../trash/xmemeory-dev/index-compact-tests')
mkdirSync(temporary, { recursive: true })
const libraries: Library[] = []
const dirs: string[] = []
afterEach(async () => {
  await Promise.all(libraries.splice(0).map(l => l.close()))
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const make = () => {
  const dir = mkdtempSync(path.join(temporary, 'lib-'))
  dirs.push(dir)
  const lib = new Library(dir)
  libraries.push(lib)
  return lib
}

const sizeOf = (file: string) => (existsSync(file) ? statSync(file).size : 0)

describe('SQLite 本地索引差量同步与体积治理', () => {
  it('无变更 refresh 不重写 search 表，增删改按条目精确差量同步', () => {
    const l = make()
    const a = l.save({ kind: 'inspiration', title: '条目A', body: '正文内容Alpha' })
    const b = l.save({ kind: 'memory', title: '条目B', body: '正文内容Beta' })

    const beforeDataVersion = (l.db.prepare('PRAGMA data_version').get() as { data_version: number }).data_version
    const beforeTotalChanges = (l.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n
    l.refresh()
    const afterTotalChanges = (l.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n
    expect(afterTotalChanges).toBe(beforeTotalChanges)
    expect((l.db.prepare('PRAGMA data_version').get() as { data_version: number }).data_version).toBe(beforeDataVersion)

    // 修改其中一条后，只更新变更条目
    l.save({ ...a, body: '正文内容Alpha修改后' }, a.hash)
    const rows = l.db.prepare('SELECT id, text FROM search').all() as Array<{ id: string; text: string }>
    expect(rows).toHaveLength(2)
    expect(rows.find(r => r.id === a.id)?.text).toContain('正文内容Alpha修改后')
    expect(rows.find(r => r.id === b.id)?.text).toContain('正文内容Beta')
    const metaCount = (l.db.prepare('SELECT count(*) AS count FROM indexed_notes').get() as { count: number }).count
    expect(metaCount).toBe(2)

    // 外部删除一条后 refresh 精确清理索引
    rmSync(path.join(l.root, b.path))
    l.refresh()
    const afterDelete = l.db.prepare('SELECT id FROM search').all() as Array<{ id: string }>
    expect(afterDelete.map(r => r.id)).toEqual([a.id])
    const metaAfter = l.db.prepare('SELECT id FROM indexed_notes').all() as Array<{ id: string }>
    expect(metaAfter.map(r => r.id)).toEqual([a.id])
  })

  it('旧版无 indexed_notes 且反复重建膨胀的索引在打开时自动瘦身并截断 WAL', async () => {
    const dir = mkdtempSync(path.join(temporary, 'legacy-bloated-'))
    dirs.push(dir)
    const initial = new Library(dir)
    const payload = Array.from({ length: 40 }, (_, i) => `段落${i}-用于生成足够多trigram倒排词条-${String(i).padStart(4, '0')}-abcdefg`).join('\n')
    for (let i = 0; i < 20; i++) {
      initial.save({ kind: 'memory', title: `记忆${i}`, body: `${payload}\n编号=${i}` })
    }
    await initial.close()

    // 模拟旧版 0.8.0：没有 indexed_notes 表，且反复全量 DELETE + INSERT 导致索引和 WAL 严重膨胀
    const dbFile = path.join(dir, '.xmemeory', 'local', 'index.sqlite')
    const walFile = `${dbFile}-wal`
    const legacy = new DatabaseSync(dbFile)
    try {
      legacy.exec('PRAGMA journal_mode=WAL; DROP TABLE IF EXISTS indexed_notes;')
      const rows = legacy.prepare('SELECT id, text FROM search').all() as Array<{ id: string; text: string }>
      for (let round = 0; round < 6; round++) {
        legacy.exec('BEGIN IMMEDIATE')
        legacy.exec('DELETE FROM search;')
        const stmt = legacy.prepare('INSERT INTO search(id, text) VALUES (?, ?)')
        for (const r of rows) stmt.run(r.id, `${r.text}\nround-${round}`)
        legacy.exec('COMMIT')
      }
      // 插入并删除额外大文本制造明显膨胀页
      legacy.exec('BEGIN IMMEDIATE')
      const extra = legacy.prepare('INSERT INTO search(id, text) VALUES (?, ?)')
      for (let i = 0; i < 80; i++) extra.run(`ghost-${i}`, `废弃记录${i}-${payload}`)
      legacy.exec('COMMIT')
      legacy.exec("BEGIN IMMEDIATE; DELETE FROM search WHERE id LIKE 'ghost-%'; COMMIT;")
    } finally {
      legacy.close()
    }

    const bloatedTotal = sizeOf(dbFile) + sizeOf(walFile)
    expect(bloatedTotal).toBeGreaterThan(200 * 1024)

    // 用新版 Library 打开：触发旧索引一次性重建 + optimize + VACUUM + wal_checkpoint(TRUNCATE)
    const upgraded = new Library(dir)
    libraries.push(upgraded)
    const compactedTotal = sizeOf(dbFile) + sizeOf(walFile)
    expect(compactedTotal).toBeLessThan(bloatedTotal * 0.7)
    expect(sizeOf(walFile)).toBe(0)
    expect((upgraded.db.prepare('SELECT count(*) AS count FROM search').get() as { count: number }).count).toBe(20)
    expect((upgraded.db.prepare('SELECT count(*) AS count FROM indexed_notes').get() as { count: number }).count).toBe(20)

    // 正常关闭后 WAL 保持 0 字节
    await upgraded.close()
    libraries.pop()
    expect(sizeOf(walFile)).toBe(0)
  })
})
