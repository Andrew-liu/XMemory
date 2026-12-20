import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, readdirSync, lstatSync, realpathSync, copyFileSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseDocument, stringify } from 'yaml'
import chokidar, { type FSWatcher } from 'chokidar'
import type { Conflict, IncomeCurrency, IncomeStatus, Kind, Note, SearchHit, SearchQuery } from '../shared/types'
import { validDate } from '../shared/calendar'
import { isIncomeCurrency, isIncomeStatus, normalizeAmount } from '../shared/income'
import { normalizeLines, stableValue } from '../shared/conflicts'
import { referencedImages } from './export-images'
import { ATTACHMENTS, PRIVATE, SCHEMA_VERSION, TRASH, collisionSuffixes, incomePath, isTrashed, logicalPath, memoryPath, privatePath, resolveImage, trashPath } from './layout'

export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
export function atomic(file: string, value: string | Buffer) {
  mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${randomUUID()}.tmp`
  writeFileSync(tmp, value, { mode: 0o600 })
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { renameSync(tmp, file); return }
      catch (error) {
        if (!['EPERM', 'EBUSY'].includes((error as NodeJS.ErrnoException).code || '') || attempt === 2) throw error
        // On Windows, a scanner can briefly lock the destination between write and rename.
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1))
      }
    }
  } finally {
    if (existsSync(tmp)) { try { unlinkSync(tmp) } catch { /* Preserve the write error. */ } }
  }
}
export function safePath(root: string, relative: string): string {
  if (path.isAbsolute(relative) || relative.includes('\0')) throw new Error('路径必须在资料库内')
  const target = path.resolve(root, relative)
  const rel = path.relative(path.resolve(root), target)
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('路径越过资料库')
  let parent = target
  while (!existsSync(parent)) parent = path.dirname(parent)
  const actual = path.relative(realpathSync(root), realpathSync(parent))
  if (actual.startsWith('..') || path.isAbsolute(actual)) throw new Error('不允许外部符号链接')
  return target
}
export function walk(root: string, base = ''): string[] {
  if (!existsSync(path.join(root, base))) return []
  return readdirSync(path.join(root, base), { withFileTypes: true }).flatMap(item => {
    if (item.isSymbolicLink() || item.name.startsWith('.') || item.name.endsWith('.tmp')) return []
    const rel = path.posix.join(base.replaceAll('\\', '/'), item.name)
    return item.isDirectory() ? walk(root, rel) : [rel]
  })
}
export function decode(raw: string) {
  const match = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  const doc = parseDocument(match?.[1] || '', { schema: 'core', uniqueKeys: true })
  if (doc.errors.length) throw new Error('Front Matter 格式错误，请在外部修正后重新加载')
  const metadata = doc.toJS({ maxAliasCount: 0 }) || {}
  if (typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Front Matter 必须为字段集合')
  return { metadata, body: match ? raw.slice(match[0].length) : raw }
}
function corruptDatabase(error: unknown) {
  return /malformed|not a database|database disk image is malformed|file is encrypted/i.test(error instanceof Error ? error.message : '')
}
export function equivalentMarkdown(a: string, b: string) {
  const left = decode(a), right = decode(b)
  return normalizeLines(left.body) === normalizeLines(right.body) && stableValue(left.metadata) === stableValue(right.metadata)
}
export function mergeCompletionTimeOnly(a: string, b: string) {
  const left = decode(a), right = decode(b)
  if (normalizeLines(left.body) !== normalizeLines(right.body)) return undefined
  const leftMetadata = { ...left.metadata }, rightMetadata = { ...right.metadata }
  const leftTime = leftMetadata.completedAt, rightTime = rightMetadata.completedAt
  delete leftMetadata.completedAt; delete rightMetadata.completedAt
  if (leftMetadata.completed !== true || rightMetadata.completed !== true || stableValue(leftMetadata) !== stableValue(rightMetadata)) return undefined
  if (typeof leftTime !== 'string' || typeof rightTime !== 'string') return undefined
  const leftMillis = Date.parse(leftTime), rightMillis = Date.parse(rightTime)
  if (Number.isNaN(leftMillis) || Number.isNaN(rightMillis)) return undefined
  return leftMillis <= rightMillis ? a : b
}
function openIndex(root: string) {
  const file = privatePath(root, 'local', 'index.sqlite')
  let db: DatabaseSync | undefined
  try {
    db = new DatabaseSync(file)
    const rows = db.prepare('PRAGMA quick_check').all() as Array<Record<string, unknown>>
    if (rows.some(row => !Object.values(row).includes('ok'))) throw new Error('database disk image is malformed')
    return { db, recovered: false }
  } catch (error) {
    try { db?.close() } catch { /* Continue with corruption recovery. */ }
    if (!corruptDatabase(error) || !existsSync(file)) throw error
    const suffix = `.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`
    for (const candidate of [file, `${file}-wal`, `${file}-shm`]) {
      if (existsSync(candidate)) renameSync(candidate, `${candidate}${suffix}`)
    }
    return { db: new DatabaseSync(file), recovered: true }
  }
}
/** Minimal Obsidian settings so the library opens as a vault and new images go to attachments/. Never overwrites an existing config. */
export function ensureObsidianConfig(root: string) {
  const dir = path.join(root, '.obsidian')
  if (existsSync(dir)) return
  atomic(path.join(dir, 'app.json'), JSON.stringify({ attachmentFolderPath: ATTACHMENTS, newLinkFormat: 'relative', useMarkdownLinks: true }, null, 2))
}
export const folders: Record<Kind, string> = { inspiration: 'inspirations', memory: 'memories', draft: 'drafts', topic: 'topics', income: 'incomes' }
const INDEX_WAL_LIMIT_BYTES = 8 * 1024 * 1024
const INDEX_COMPACT_WAL_BYTES = 16 * 1024 * 1024
const INDEX_COMPACT_DB_BYTES = 16 * 1024 * 1024
const INDEX_SCHEMA_SQL = `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA journal_size_limit=${INDEX_WAL_LIMIT_BYTES}; CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, text TEXT); CREATE TABLE IF NOT EXISTS indexed_notes (id TEXT PRIMARY KEY, digest TEXT NOT NULL); CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(id UNINDEXED, text, tokenize="trigram");`
const indexText = (n: Note) => [n.title, n.body, n.tags.join(' '), n.author, n.source, n.instruction, n.incomeCategory].join('\n')
export class Library {
  notes = new Map<string, Note>()
  conflicts = new Map<string, Conflict>()
  errors: string[] = []
  db: DatabaseSync
  watcher?: FSWatcher
  private timer?: ReturnType<typeof setTimeout>
  private indexTimer?: ReturnType<typeof setTimeout>
  private indexRetries = 0
  private closed = false
  private indexRecovered = false
  private selfWrites = new Map<string, string>()
  private pendingFiles = new Set<string>()
  private fullPending = false
  /** Note-folder paths the library just moved into or out of the trash; their watcher echo is skipped once. */
  private selfMoves = new Set<string>()
  constructor(public root: string, private changed: () => void = () => {}) {
    const manifestFile = path.join(root, 'manifest.json')
    if (existsSync(manifestFile)) {
      const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
      if (manifest.schemaVersion === 1) throw new Error('资料库尚未升级到 Obsidian 兼容结构，请重新启动应用完成升级')
      if (manifest.schemaVersion !== SCHEMA_VERSION) throw new Error('资料库版本不兼容，已停止写入')
    }
    for (const folder of ['inspirations', 'memories', 'drafts', 'topics', ATTACHMENTS]) mkdirSync(path.join(root, folder), { recursive: true })
    for (const folder of ['metadata', 'tombstones', 'conflicts', 'local', 'trash']) mkdirSync(privatePath(root, folder), { recursive: true })
    if (!existsSync(manifestFile)) { atomic(manifestFile, JSON.stringify({ schemaVersion: SCHEMA_VERSION, application: 'XMemeory' })); ensureObsidianConfig(root) }
    const index = openIndex(root)
    this.db = index.db
    this.indexRecovered = index.recovered
    this.db.exec('PRAGMA busy_timeout=100;')
    this.recover()
    this.refresh()
  }
  private recover() {
    const file = privatePath(this.root, 'local', 'pending.json')
    if (!existsSync(file)) return
    const pending = JSON.parse(readFileSync(file, 'utf8'))
    if (pending && typeof pending.path === 'string' && typeof pending.raw === 'string') {
      const target = safePath(this.root, pending.path)
      const current = existsSync(target) ? readFileSync(target, 'utf8') : ''
      if (hash(current) === pending.before || hash(current) === hash(pending.raw)) atomic(target, pending.raw)
      else atomic(privatePath(this.root, 'local', `recovery-${randomUUID()}.md`), pending.raw)
    }
    atomic(file, 'null')
  }
  start() {
    this.watcher = chokidar.watch(Object.values(folders).map(f => path.join(this.root, f)), { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 350, pollInterval: 100 }, ignored: p => p.endsWith('.tmp') })
    this.watcher.on('all', (event, file) => {
      // A new folder holds no notes yet; the files written into it raise their own events.
      if (event === 'addDir') return
      const key = path.resolve(file)
      if ((event === 'unlink' || event === 'add') && this.selfMoves.delete(key)) return
      const own = this.selfWrites.get(key)
      if (own !== undefined) {
        this.selfWrites.delete(key)
        // Our own atomic save already updated memory; skip the echo instead of rescanning the library.
        if (event === 'add' || event === 'change') { try { if (hash(readFileSync(key)) === own) return } catch { /* Treat as an external change. */ } }
      }
      const relative = path.relative(this.root, key).replaceAll('\\', '/')
      if (event === 'change' && relative.endsWith('.md')) this.pendingFiles.add(relative)
      else this.fullPending = true
      clearTimeout(this.timer); this.timer = setTimeout(() => this.applyExternal(), 150)
    })
    this.watcher.on('error', () => { this.errors.push('文件监听失败，请检查资料库访问权限'); this.changed() })
  }
  private applyExternal() {
    if (this.closed) return
    const files = [...this.pendingFiles], full = this.fullPending
    this.pendingFiles.clear(); this.fullPending = false
    try { if (full || files.some(file => !this.reloadOne(file))) this.refresh() }
    catch { this.errors.push('文件刷新失败，请检查资料库访问权限；已有内容仍保留') }
    this.changed()
  }
  async close() { if (this.closed) return; this.closed = true; clearTimeout(this.timer); clearTimeout(this.indexTimer); await this.watcher?.close(); this.checkpointIndex(); this.db.close() }
  checkpointIndex() {
    try { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);') } catch { /* Best-effort WAL truncation on shutdown. */ }
  }
  private loadFile(kind: Kind, file: string, previous: Map<string, Note>): Note | undefined {
    const target = safePath(this.root, file)
    if (lstatSync(target).size > 8 * 1024 * 1024) { this.errors.push(`${file} 超出正文大小限制`); return undefined }
    const raw = readFileSync(target, 'utf8')
    const { metadata: meta, body } = decode(raw)
    const id = typeof meta.xmemeory_id === 'string' ? meta.xmemeory_id : `external-${hash(file).slice(0, 24)}`
    if (!/^[\w-]{1,100}$/.test(id)) throw new Error('条目 ID 无效')
    const stat = lstatSync(target)
    const auxFile = privatePath(this.root, 'metadata', `${id}.json`)
    const aux = existsSync(auxFile) ? JSON.parse(readFileSync(auxFile, 'utf8')) : {}
    const tombstone = privatePath(this.root, 'tombstones', `${id}.json`)
    const deleted = existsSync(tombstone) && JSON.parse(readFileSync(tombstone, 'utf8')).deleted !== false
    const old = previous.get(id)
    const note: Note = { ...aux, id, kind, title: String(meta.title || body.match(/^# (.+)$/m)?.[1] || path.basename(file, '.md')), tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [], body, hash: hash(raw), path: file, createdAt: String(meta.created || meta.createdAt || stat.birthtime.toISOString()), updatedAt: stat.mtime.toISOString(), deleted }
    if (typeof meta.author === 'string') note.author = meta.author
    if (typeof meta.source === 'string') note.source = meta.source
    // v2 writes Obsidian-style `published`/`created`; files from older versions or other tools may still use the camelCase names.
    const published = meta.published ?? meta.publishedAt
    if (typeof published === 'string' && !Number.isNaN(Date.parse(published))) note.publishedAt = new Date(published).toISOString()
    if (Number.isInteger(meta.sortOrder) && meta.sortOrder >= 0) note.sortOrder = meta.sortOrder
    if (meta.partial === true) note.partial = true
    note.scheduledDate = validDate(meta.scheduledDate) ? meta.scheduledDate : undefined
    note.completed = meta.completed === true
    note.completedAt = note.completed && typeof meta.completedAt === 'string' ? meta.completedAt : undefined
    if (kind === 'income') {
      const parsedAmount = meta.amount === undefined ? 0 : normalizeAmount(meta.amount)
      if (parsedAmount === undefined) {
        this.errors.push(`${file} 的金额无效，已按 0 显示`)
        note.amount = 0
      } else note.amount = parsedAmount
      note.currency = isIncomeCurrency(meta.currency) ? meta.currency : 'CNY'
      note.incomeCategory = typeof meta.incomeCategory === 'string' && meta.incomeCategory.trim() ? meta.incomeCategory.trim() : '其他'
      note.incomeStatus = isIncomeStatus(meta.incomeStatus) ? meta.incomeStatus : 'confirmed'
      note.receivedAt = note.incomeStatus === 'received' && typeof meta.receivedAt === 'string' ? meta.receivedAt : undefined
    }
    if (meta.scheduledDate !== undefined && !validDate(meta.scheduledDate)) this.errors.push(`${file} 的日期无效，已按创建日期显示`)
    if (old && old.hash !== note.hash && kind === 'memory' && aux.savedHash !== note.hash) note.userEdited = true
    if (note.userEdited && !aux.userEdited) atomic(auxFile, JSON.stringify({ ...aux, userEdited: true }))
    return note
  }
  /** Reload one Markdown file in place. Returns false when a full refresh is required instead. */
  private reloadOne(file: string): boolean {
    if (this.closed) return true
    const kind = (Object.entries(folders) as [Kind, string][]).find(([, folder]) => logicalPath(file).startsWith(`${folder}/`))?.[0]
    if (!kind || !existsSync(path.join(this.root, file))) return false
    const atPath = [...this.notes.values()].find(n => n.path === file)
    const errors = this.errors.length
    let note: Note | undefined
    try { note = this.loadFile(kind, file, this.notes) } catch { return false }
    if (!note || this.errors.length !== errors) return false
    const sameId = this.notes.get(note.id)
    // Renames, duplicate IDs and pending conflicts keep the full-refresh path and its safeguards.
    if ((atPath && atPath.id !== note.id) || (sameId && sameId.path !== file) || [...this.conflicts.values()].some(c => c.noteId === note!.id)) return false
    this.errors = this.errors.filter(message => !message.startsWith(`${file}`))
    this.notes.set(note.id, note)
    this.indexOne(note)
    return true
  }
  private indexOne(n: Note) {
    let began = false
    try {
      const text = indexText(n)
      const digest = hash(text)
      this.db.exec('BEGIN IMMEDIATE'); began = true
      this.db.prepare('DELETE FROM search WHERE id = ?').run(n.id)
      this.db.prepare('INSERT INTO search(id,text) VALUES (?,?)').run(n.id, text)
      this.db.prepare('INSERT OR REPLACE INTO indexed_notes(id,digest) VALUES (?,?)').run(n.id, digest)
      this.db.exec('COMMIT')
    } catch {
      if (began) { try { this.db.exec('ROLLBACK') } catch { /* Fall back to a full rebuild below. */ } }
      this.indexRetries = 0
      this.updateIndex()
    }
  }
  refresh() {
    if (this.closed) return
    this.errors = this.indexRecovered ? ['本地索引损坏，已保留损坏副本并从 Markdown 自动重建。'] : []
    this.indexRecovered = false
    const previous = this.notes
    const next = new Map<string, Note>()
    for (const [kind, folder] of Object.entries(folders)) {
      for (const file of [...walk(this.root, folder), ...walk(this.root, `${TRASH}/${folder}`)].filter(f => f.endsWith('.md'))) {
        try {
          const note = this.loadFile(kind as Kind, file, previous)
          if (!note) continue
          if (next.has(note.id)) { this.errors.push(`${file} 与其他文件 ID 重复`); continue }
          next.set(note.id, note)
        } catch (e) { this.errors.push(`${file}: ${e instanceof Error ? e.message : '无法读取'}`) }
      }
    }
    // Missing externally deleted files stay recoverable. Do not infer deletion during a rename.
    for (const old of previous.values()) if (!next.has(old.id)) {
      const file = privatePath(this.root, 'local', `missing-${old.id}.json`)
      if (!existsSync(file)) atomic(file, JSON.stringify(old))
      this.errors.push(`文件缺失：${old.title}，可在 ${PRIVATE}/local/missing 记录中恢复`)
    }
    for (const note of next.values()) this.placeByTombstone(note)
    this.notes = next
    this.conflicts.clear()
    const pendingByNote = new Map<string, Conflict[]>()
    for (const file of walk(this.root, `${PRIVATE}/conflicts`).filter(f => f.endsWith('.json'))) {
      try {
        const c: Conflict = JSON.parse(readFileSync(safePath(this.root, file), 'utf8'))
        if (c.id && c.current && c.incoming) {
          const current = next.get(c.noteId)
          const completionMerged = typeof c.currentRaw === 'string' && typeof c.incomingRaw === 'string' ? mergeCompletionTimeOnly(c.currentRaw, c.incomingRaw) : undefined
          const same = c.current.hash === c.incoming.hash || (typeof c.currentRaw === 'string' && typeof c.incomingRaw === 'string' && equivalentMarkdown(c.currentRaw, c.incomingRaw)) || completionMerged !== undefined
          if (same && current?.hash === c.current.hash) {
            this.archiveConflict(c, completionMerged !== undefined ? 'completion-time' : 'equivalent')
            if (completionMerged !== undefined && completionMerged !== c.currentRaw) {
              atomic(safePath(this.root, current.path), completionMerged)
              current.hash = hash(completionMerged)
              current.completedAt = String(decode(completionMerged).metadata.completedAt)
            }
          } else pendingByNote.set(c.noteId, [...pendingByNote.get(c.noteId) || [], c])
        }
      } catch { this.errors.push('有无法读取的冲突记录') }
    }
    for (const conflicts of pendingByNote.values()) {
      conflicts.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      const latest = conflicts[0]
      for (const old of conflicts.slice(1)) this.archiveConflict(old, 'superseded')
      const current = next.get(latest.noteId)
      if (!current || current.hash === latest.current.hash) this.conflicts.set(latest.id, latest)
      else {
        this.archiveConflict(latest, 'superseded')
        const currentRaw = readFileSync(safePath(this.root, current.path), 'utf8')
        const rebased = this.makeConflict(current, latest.incoming, latest.incomingRaw ? { currentRaw, incomingRaw: latest.incomingRaw } : undefined)
        atomic(privatePath(this.root, 'conflicts', `${rebased.id}.json`), JSON.stringify(rebased))
        this.conflicts.set(rebased.id, rebased)
      }
    }
    this.indexRetries = 0
    this.updateIndex()
  }
  private compactIndex(force = false, changed = false) {
    if (this.closed) return
    try {
      const file = privatePath(this.root, 'local', 'index.sqlite')
      const wal = `${file}-wal`
      const dbBytes = existsSync(file) ? lstatSync(file).size : 0
      const walBytes = existsSync(wal) ? lstatSync(wal).size : 0
      const pageCount = Number((this.db.prepare('PRAGMA page_count').get() as { page_count?: number } | undefined)?.page_count || 0)
      const freelist = Number((this.db.prepare('PRAGMA freelist_count').get() as { freelist_count?: number } | undefined)?.freelist_count || 0)
      const fragmented = pageCount > 0 && freelist / pageCount > 0.25 && dbBytes > INDEX_COMPACT_DB_BYTES
      const largeWal = walBytes > INDEX_COMPACT_WAL_BYTES
      if (force || fragmented || largeWal) {
        this.db.exec("INSERT INTO search(search) VALUES('optimize');")
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);')
        if (force || fragmented || dbBytes > INDEX_COMPACT_DB_BYTES * 2) {
          this.db.exec('VACUUM;')
          this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);')
        }
        return
      }
      if (changed || walBytes > INDEX_WAL_LIMIT_BYTES) this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);')
    } catch { /* Compaction is best-effort and never breaks note reads or writes. */ }
  }
  private updateIndex() {
    if (this.closed) return
    clearTimeout(this.indexTimer)
    let began = false
    try {
      this.db.exec(INDEX_SCHEMA_SQL)
      const existingRows = this.db.prepare('SELECT id, digest FROM indexed_notes').all() as Array<{ id: string; digest: string }>
      const existing = new Map(existingRows.map(row => [row.id, row.digest]))
      const searchCount = Number((this.db.prepare('SELECT count(*) AS count FROM search').get() as { count?: number } | undefined)?.count || 0)
      const legacyUpgrade = (existing.size === 0 && searchCount > 0) || searchCount !== existing.size
      let changed = false
      if (legacyUpgrade) {
        this.db.exec('BEGIN IMMEDIATE'); began = true
        this.db.exec('DELETE FROM search; DELETE FROM documents; DELETE FROM indexed_notes;')
        const insertSearch = this.db.prepare('INSERT INTO search(id,text) VALUES (?,?)')
        const insertMeta = this.db.prepare('INSERT OR REPLACE INTO indexed_notes(id,digest) VALUES (?,?)')
        for (const n of this.notes.values()) {
          const text = indexText(n)
          insertSearch.run(n.id, text)
          insertMeta.run(n.id, hash(text))
        }
        this.db.exec('COMMIT'); began = false
        changed = true
      } else {
        const removedIds: string[] = []
        for (const id of existing.keys()) if (!this.notes.has(id)) removedIds.push(id)
        const updatedNotes: Array<{ id: string; text: string; digest: string; existed: boolean }> = []
        for (const n of this.notes.values()) {
          const text = indexText(n)
          const digest = hash(text)
          const prev = existing.get(n.id)
          if (prev !== digest) updatedNotes.push({ id: n.id, text, digest, existed: prev !== undefined })
        }
        if (removedIds.length > 0 || updatedNotes.length > 0) {
          this.db.exec('BEGIN IMMEDIATE'); began = true
          const delSearch = this.db.prepare('DELETE FROM search WHERE id = ?')
          const delMeta = this.db.prepare('DELETE FROM indexed_notes WHERE id = ?')
          const insertSearch = this.db.prepare('INSERT INTO search(id,text) VALUES (?,?)')
          const insertMeta = this.db.prepare('INSERT OR REPLACE INTO indexed_notes(id,digest) VALUES (?,?)')
          for (const id of removedIds) { delSearch.run(id); delMeta.run(id) }
          for (const item of updatedNotes) {
            if (item.existed) delSearch.run(item.id)
            insertSearch.run(item.id, item.text)
            insertMeta.run(item.id, item.digest)
          }
          this.db.exec('COMMIT'); began = false
          changed = true
        }
      }
      this.compactIndex(legacyUpgrade, changed)
      this.errors = this.errors.filter(message => !message.startsWith('本地索引：'))
    } catch (e) {
      if (began) { try { this.db.exec('ROLLBACK') } catch { /* Keep the original failure. */ } }
      const busy = /locked|busy/i.test(e instanceof Error ? e.message : '')
      this.errors = this.errors.filter(message => !message.startsWith('本地索引：'))
      this.errors.push(busy ? '本地索引：被其他进程占用，请退出旧版或重复窗口。Markdown 已保留，当前仍可编辑和搜索。' : '本地索引：更新失败。Markdown 已保留，当前仍可编辑和搜索。')
      if (busy && this.indexRetries < 3) {
        const delay = 500 * 2 ** this.indexRetries++
        this.indexTimer = setTimeout(() => { this.updateIndex(); this.changed() }, delay)
      }
    }
  }
  get(id: string) { const note = this.notes.get(id); if (!note) throw new Error('找不到条目，请刷新'); return note }
  /** Keep a note's file where its tombstone says: deleted notes in the trash folder, restored notes back in place. */
  private placeByTombstone(note: Note) {
    const target = note.deleted ? trashPath(note.path) : logicalPath(note.path)
    if (target === note.path) return
    try {
      const from = safePath(this.root, note.path), to = safePath(this.root, target)
      if (existsSync(to)) { this.errors.push(`${logicalPath(note.path)} 无法${note.deleted ? '移入' : '移出'}回收站：目标位置已有文件`); return }
      mkdirSync(path.dirname(to), { recursive: true })
          if (this.watcher) this.selfMoves.add(path.resolve(isTrashed(note.path) ? to : from))
      renameSync(from, to)
      note.path = target
    } catch { this.errors.push(`${logicalPath(note.path)} 移动失败，请检查资料库访问权限`) }
  }
  /** Readable unused path for a new memory; a clash with another note adds the tweet ID, then the full ID. */
  private newMemoryPath(input: { publishedAt?: string; createdAt?: string; author?: string; title?: string }, id: string) {
    const used = new Set([...this.notes.values()].map(n => logicalPath(n.path).toLocaleLowerCase()))
    const free = (file: string) => !used.has(file.toLocaleLowerCase()) && !existsSync(path.join(this.root, file)) && !existsSync(path.join(this.root, trashPath(file)))
    for (const suffix of ['', ...collisionSuffixes(id)]) { const file = memoryPath(input, suffix); if (free(file)) return file }
    return memoryPath(input, randomUUID().slice(0, 8))
  }
  /** Readable unused path for a new income record (`incomes/YYYY/YYYY-MM-DD 分类 - 标题.md`). */
  private newIncomePath(input: { scheduledDate?: string; createdAt?: string; incomeCategory?: string; title?: string }, id: string) {
    const used = new Set([...this.notes.values()].map(n => logicalPath(n.path).toLocaleLowerCase()))
    const free = (file: string) => !used.has(file.toLocaleLowerCase()) && !existsSync(path.join(this.root, file)) && !existsSync(path.join(this.root, trashPath(file)))
    for (const suffix of ['', id.slice(0, 8), id]) { const file = incomePath(input, suffix); if (free(file)) return file }
    return incomePath(input, randomUUID().slice(0, 8))
  }
  save(input: Partial<Note> & { kind: Kind; title: string; body: string }, expected?: string, options?: { quiet?: boolean }): Note {
    if (input.scheduledDate !== undefined && !validDate(input.scheduledDate)) throw new Error('无效日历日期')
    if (input.amount !== undefined && normalizeAmount(input.amount) === undefined) throw new Error('无效收入金额')
    if (!(input.kind in folders) || input.body.length > 4_000_000 || input.title.length > 400) throw new Error('正文或标题超出限制')
    const id = input.id || randomUUID()
    if (!/^[\w-]{1,100}$/.test(id)) throw new Error('无效 ID')
    const old = this.notes.get(id)
    const now = new Date().toISOString()
    const relative = old?.path || (input.kind === 'memory'
      ? this.newMemoryPath({ publishedAt: input.publishedAt, createdAt: now, author: input.author, title: input.title }, id)
      : input.kind === 'income'
        ? this.newIncomePath({ scheduledDate: input.scheduledDate, createdAt: now, incomeCategory: input.incomeCategory, title: input.title }, id)
        : `${folders[input.kind]}/${id}.md`)
    const target = safePath(this.root, relative)
    const before = existsSync(target) ? readFileSync(target, 'utf8') : ''
    if (old && expected !== hash(before)) {
      this.refresh()
      const current = this.notes.get(id) || old
      this.addConflict(current, { ...old, ...input, id, path: relative, hash: hash(input.body), updatedAt: new Date().toISOString() } as Note)
      throw new Error('检测到外部修改，已保留双方。请在“冲突”中处理。')
    }
    const { createdAt: legacyCreated, publishedAt: legacyPublished, ...meta } = before ? decode(before).metadata : {} as Record<string, unknown>
    const completed = input.completed ?? old?.completed ?? false
    const author = input.author ?? old?.author ?? meta.author
    const source = input.source ?? old?.source ?? meta.source
    const publishedAt = input.publishedAt ?? old?.publishedAt ?? meta.published ?? legacyPublished
    const sortOrder = input.sortOrder ?? old?.sortOrder ?? meta.sortOrder
    const partial = input.partial ?? old?.partial ?? meta.partial
    const isIncome = input.kind === 'income'
    const amount = isIncome ? (normalizeAmount(input.amount ?? old?.amount ?? meta.amount ?? 0) ?? 0) : undefined
    const rawCurrency = input.currency ?? old?.currency ?? meta.currency
    const currency: IncomeCurrency | undefined = isIncome ? (isIncomeCurrency(rawCurrency) ? rawCurrency : 'CNY') : undefined
    const rawCategory = input.incomeCategory ?? old?.incomeCategory ?? (typeof meta.incomeCategory === 'string' ? meta.incomeCategory : undefined)
    const incomeCategory = isIncome ? (rawCategory?.trim() || '其他') : undefined
    const rawStatus = input.incomeStatus ?? old?.incomeStatus ?? meta.incomeStatus
    const incomeStatus: IncomeStatus | undefined = isIncome ? (isIncomeStatus(rawStatus) ? rawStatus : 'confirmed') : undefined
    const receivedAt = isIncome && incomeStatus === 'received'
      ? (input.receivedAt ?? old?.receivedAt ?? (typeof meta.receivedAt === 'string' ? meta.receivedAt : undefined) ?? now)
      : undefined
    const created = old?.createdAt || (typeof meta.created === 'string' ? meta.created : typeof legacyCreated === 'string' ? legacyCreated : now)
    // Obsidian finds notes by alias, which makes UUID-named inspirations and topics reachable by title.
    const aliases = [...new Set([input.title, ...(Array.isArray(meta.aliases) ? meta.aliases.map(String).filter((alias: string) => alias !== old?.title) : [])])].filter(Boolean)
    const raw = `---\n${stringify({ ...meta, xmemeory_id: id, type: input.kind, title: input.title, aliases: aliases.length ? aliases : undefined, tags: input.tags || old?.tags || [], created, scheduledDate: input.scheduledDate ?? old?.scheduledDate, sortOrder, completed, completedAt: completed ? old?.completedAt || now : undefined, author, source, published: publishedAt, partial: partial || undefined, ...(isIncome ? { amount, currency, incomeCategory, incomeStatus, receivedAt } : { receivedAt: undefined }) })}---\n${input.body}`
    const eol = before.includes('\r\n') ? '\r\n' : '\n'
    const persisted = (before.startsWith('\uFEFF') ? '\uFEFF' : '') + raw.replace(/\r?\n/g, eol)
    atomic(privatePath(this.root, 'local', 'pending.json'), JSON.stringify({ path: relative, before: hash(before), raw: persisted }))
    if (before) atomic(privatePath(this.root, 'local', `previous-${id}.md`), before)
    if (this.watcher) {
      if (isIncome) this.watcher.add(path.join(this.root, folders.income))
      if (this.selfWrites.size > 500) this.selfWrites.clear()
      this.selfWrites.set(path.resolve(target), hash(persisted))
    }
    atomic(target, persisted)
    const defined = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
    const { body: _body, hash: _hash, path: _path, ...aux } = { ...old, ...defined, id, author, source, partial, ...(isIncome ? { amount, currency, incomeCategory, incomeStatus, receivedAt } : {}) }
    atomic(privatePath(this.root, 'metadata', `${id}.json`), JSON.stringify({ ...aux, savedHash: hash(persisted) }))
    atomic(privatePath(this.root, 'local', 'pending.json'), 'null')
    // Only this file changed: re-read it alone instead of rescanning every note and rebuilding the index.
    if (!this.reloadOne(relative)) this.refresh()
    if (!options?.quiet) this.changed()
    return this.get(id)
  }
  private makeConflict(current: Note, incoming: Note, originals?: { currentRaw: string; incomingRaw: string }): Conflict {
    const id = hash([current.id, current.hash, incoming.hash].sort().join(':')).slice(0, 32)
    return { id, noteId: current.id, title: current.title, current, incoming, createdAt: new Date().toISOString(), ...originals,
      ...(originals ? { currentMetadata: decode(originals.currentRaw).metadata, incomingMetadata: decode(originals.incomingRaw).metadata } : {}) }
  }
  private archiveConflict(c: Conflict, reason: string) {
    atomic(privatePath(this.root, 'local', `conflict-${c.id}-${randomUUID()}.json`), JSON.stringify(c))
    atomic(privatePath(this.root, 'conflicts', `${c.id}.json`), JSON.stringify({ id: c.id, noteId: c.noteId, resolved: true, reason, createdAt: new Date().toISOString() }))
    this.conflicts.delete(c.id)
  }
  addConflict(current: Note, incoming: Note, originals?: { currentRaw: string; incomingRaw: string }) {
    for (const old of [...this.conflicts.values()]) if (old.noteId === current.id) this.archiveConflict(old, 'superseded')
    const conflict = this.makeConflict(current, incoming, originals)
    atomic(privatePath(this.root, 'conflicts', `${conflict.id}.json`), JSON.stringify(conflict))
    this.conflicts.set(conflict.id, conflict); this.changed()
  }
  resolve(id: string, action: 'current' | 'incoming' | 'both' | 'merge', body?: string) {
    const before = this.conflicts.get(id)
    if (!before) throw new Error('冲突已改变，请刷新')
    this.refresh()
    const c = this.conflicts.get(id)
    if (!c) { this.changed(); throw new Error('原文已有变化，比较内容已刷新，请重新确认') }
    const current = this.get(c.noteId)
    if (c.incomingRaw && (action === 'incoming' || action === 'both')) {
      const parsed = decode(c.incomingRaw)
      const id = action === 'both' ? randomUUID() : current.id
      const title = String(parsed.metadata.title || c.incoming.title) + (action === 'both' ? ' · 保留副本' : '')
      const target = action !== 'both' ? current.path : current.kind === 'memory' ? this.newMemoryPath({ ...c.incoming, title }, id) : `${folders[current.kind]}/${id}.md`
      atomic(privatePath(this.root, 'local', `previous-${current.id}.md`), readFileSync(safePath(this.root, current.path)))
      const raw = `---\n${stringify({ ...parsed.metadata, xmemeory_id: id, type: current.kind, title })}---\n${parsed.body}`
      atomic(safePath(this.root, target), raw)
      const auxiliary = Object.fromEntries(Object.entries(c.incoming).filter(([key]) => !['body', 'hash', 'path', 'author', 'source', 'publishedAt', 'sortOrder', 'partial'].includes(key)))
      atomic(privatePath(this.root, 'metadata', `${id}.json`), JSON.stringify({ ...auxiliary, id, kind: current.kind, title, savedHash: hash(raw) }))
    }
    else if (action === 'both') this.save({ ...c.incoming, id: undefined, title: `${c.incoming.title} · 保留副本` })
    else if (action === 'incoming' || action === 'merge') this.save({ ...current,
      ...(current.kind === 'topic' && action === 'incoming' ? { title: c.incoming.title, completed: c.incoming.completed } : {}),
      body: action === 'merge' ? body ?? current.body : c.incoming.body }, current.hash)
    for (const active of [...this.conflicts.values()]) if (active.noteId === c.noteId) this.archiveConflict(active, 'resolved')
    this.refresh(); this.changed()
  }
  remove(id: string, restore = false) {
    const n = this.get(id)
    atomic(privatePath(this.root, 'tombstones', `${id}.json`), JSON.stringify({ id, deleted: !restore, time: new Date().toISOString() }))
    n.deleted = !restore
    // Deleted files leave the note folders so Obsidian no longer shows them; the tombstone remains the sync signal.
    this.placeByTombstone(n)
    this.changed()
  }
  search(q: SearchQuery): SearchHit[] {
    const terms = [...(q.query || '').normalize('NFKC').toLocaleLowerCase().matchAll(/"([^"]+)"|(\S+)/g)].map(m => m[1] || m[2])
    const hits: SearchHit[] = []
    for (const n of this.notes.values()) {
      if (!!n.deleted !== !!q.deleted || (q.kind && n.kind !== q.kind) || (q.tag && !n.tags.includes(q.tag)) || (q.author && !n.author?.includes(q.author)) || (q.from && n.updatedAt.slice(0, 10) < q.from) || (q.to && n.updatedAt.slice(0, 10) > q.to)) continue
      const text = [n.title, n.body, n.tags.join(' '), n.author, n.source, n.instruction, n.incomeCategory].join('\n').normalize('NFKC').toLocaleLowerCase()
      if (!terms.every(t => text.includes(t))) continue
      const score = terms.reduce((s, t) => s + (n.title.toLocaleLowerCase().includes(t) ? 4 : 1), 0)
      const pos = terms.length ? Math.max(0, n.body.toLocaleLowerCase().indexOf(terms[0])) : 0
      hits.push({ ...n, score, snippet: n.body.slice(Math.max(0, pos - 45), pos + 160) })
    }
    return hits.sort((a, b) => (q.sort !== 'date' ? b.score - a.score : 0) || b.updatedAt.localeCompare(a.updatedAt))
  }
  addImage(bytes: Buffer, name: string) {
    if (bytes.length > 20 * 1024 * 1024) throw new Error('图片超过 20 MiB，请缩小后导入')
    const ext = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'png' : bytes[0] === 255 && bytes[1] === 216 ? 'jpg' : bytes.subarray(0, 6).toString().startsWith('GIF8') ? 'gif' : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' ? 'webp' : ''
    if (!ext) throw new Error(`${name}: 仅支持 PNG、JPEG、GIF、WebP 图片`)
    const relative = `${ATTACHMENTS}/${hash(bytes)}.${ext}`
    if (!existsSync(path.join(this.root, relative))) atomic(path.join(this.root, relative), bytes)
    return relative
  }
  export(id: string, destination: string) {
    const note = this.get(id)
    const target = path.join(destination, `XMemeory-${id}-${Date.now()}`)
    const original = safePath(this.root, note.path)
    // Source path -> path inside the export; a trashed note is exported under the path it had before deletion.
    const files = new Map([[note.path, logicalPath(note.path)]])
    for (const reference of referencedImages(decode(readFileSync(original, 'utf8')).body)) {
      try { decodeURIComponent(reference) } catch { throw new Error('图片路径编码无效，未导出') }
      const relative = resolveImage(reference, note.path)
      if (!/\.(png|jpe?g|gif|webp)$/i.test(relative)) continue
      const image = safePath(this.root, relative)
      if (!existsSync(image) || !lstatSync(image).isFile()) throw new Error(`引用图片缺失：${reference}`)
      const file = path.relative(this.root, image).replaceAll('\\', '/')
      files.set(file, file)
    }
    mkdirSync(target, { recursive: true })
    for (const [file, inside] of files) {
      const out = safePath(target, inside)
      mkdirSync(path.dirname(out), { recursive: true })
      copyFileSync(safePath(this.root, file), out)
    }
    return target
  }
}
