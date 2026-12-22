import { DatabaseSync } from 'node:sqlite'
import type { ChapterContent, NovelInfo, NovelRow, Position, TocRow } from './types'

export class Library {
  private db: DatabaseSync

  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS novels (path TEXT PRIMARY KEY, title TEXT, summary TEXT, cover_url TEXT);
      CREATE TABLE IF NOT EXISTS chapters (
        path TEXT PRIMARY KEY, novel TEXT, volume TEXT, ord INTEGER, title TEXT, html TEXT);
      CREATE INDEX IF NOT EXISTS chapters_novel ON chapters (novel, ord);
      CREATE TABLE IF NOT EXISTS images (url TEXT PRIMARY KEY, mime TEXT, data BLOB);
      CREATE TABLE IF NOT EXISTS positions (novel TEXT PRIMARY KEY, chapter TEXT, ratio REAL);
    `)
  }

  /** Chép database cũ sang chỗ mới, gồm cả phần còn nằm trong WAL. File cũ giữ nguyên. */
  static copy(from: string, to: string) {
    const old = new DatabaseSync(from, { readOnly: true })
    try {
      old.prepare('VACUUM INTO ?').run(to)
    } finally {
      old.close()
    }
  }

  /** Lưu thông tin truyện và mục lục, giữ nguyên chương đã tải. */
  saveNovel(n: NovelInfo) {
    this.db.exec('BEGIN')
    try {
      this.db.prepare('INSERT OR REPLACE INTO novels VALUES (?, ?, ?, ?)')
        .run(n.path, n.title, n.summary, n.coverUrl)
      const upsert = this.db.prepare(`
        INSERT INTO chapters (path, novel, volume, ord, title) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET volume = excluded.volume, ord = excluded.ord, title = excluded.title`)
      for (const c of n.chapters) upsert.run(c.path, n.path, c.volume, c.ord, c.title)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  novel(path: string) {
    return this.db.prepare('SELECT path, title, summary, cover_url AS coverUrl FROM novels WHERE path = ?')
      .get(path) as unknown as Omit<NovelInfo, 'chapters'> | undefined
  }

  missingChapters(novel: string) {
    return this.db.prepare('SELECT path, title FROM chapters WHERE novel = ? AND html IS NULL ORDER BY ord')
      .all(novel) as unknown as { path: string; title: string }[]
  }

  toc(novel: string) {
    return this.db.prepare(`
      SELECT path, title, volume, html IS NOT NULL AS ready FROM chapters WHERE novel = ? ORDER BY ord`)
      .all(novel) as unknown as TocRow[]
  }

  chapter(path: string) {
    return this.db.prepare('SELECT path, title, volume, html FROM chapters WHERE path = ? AND html IS NOT NULL')
      .get(path) as unknown as ChapterContent | undefined
  }

  saveChapter(path: string, html: string) {
    this.db.prepare('UPDATE chapters SET html = ? WHERE path = ?').run(html, path)
  }

  position(novel: string) {
    return this.db.prepare('SELECT chapter, ratio FROM positions WHERE novel = ?')
      .get(novel) as unknown as Position | undefined
  }

  savePosition(novel: string, p: Position) {
    this.db.prepare('INSERT OR REPLACE INTO positions VALUES (?, ?, ?)').run(novel, p.chapter, p.ratio)
  }

  hasImage(url: string) {
    return !!this.db.prepare('SELECT 1 FROM images WHERE url = ?').get(url)
  }

  image(url: string) {
    return this.db.prepare('SELECT mime, data FROM images WHERE url = ?')
      .get(url) as unknown as { mime: string; data: Uint8Array<ArrayBuffer> } | undefined
  }

  saveImage(url: string, mime: string, data: Uint8Array) {
    this.db.prepare('INSERT OR REPLACE INTO images VALUES (?, ?, ?)').run(url, mime, data)
  }

  list() {
    return this.db.prepare(`
      SELECT n.path, n.title, n.cover_url AS coverUrl, COUNT(c.path) AS total, COUNT(c.html) AS done,
        (SELECT p.chapter FROM positions p WHERE p.novel = n.path) AS reading
      FROM novels n LEFT JOIN chapters c ON c.novel = n.path
      GROUP BY n.path ORDER BY n.title`).all() as unknown as NovelRow[]
  }

  close() {
    this.db.close()
  }
}
