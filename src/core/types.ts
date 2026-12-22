export interface ChapterRef { path: string; title: string; volume: string; ord: number }
export interface NovelInfo {
  path: string; title: string; summary: string
  coverUrl: string | null; chapters: ChapterRef[]
}
export interface Progress { done: number; total: number; failed: number; title: string }
export interface CheckResult { checked: number; failed: number; added: number }

export interface NovelRow {
  path: string; title: string; coverUrl: string | null
  total: number; done: number
  /** Chương đang đọc dở, null nếu chưa đọc. */
  reading: string | null
}
export interface TocRow { path: string; title: string; volume: string; ready: number }
export interface ChapterContent { path: string; title: string; volume: string; html: string }
export interface Position { chapter: string; ratio: number }
export type EpubMode = 'whole' | 'volumes'
