import { parse } from 'node-html-parser'
import { xorShuffleDecode } from './decoder'
import { sanitize } from './sanitize'
import type { ChapterRef, NovelInfo } from './types'

export const DOMAINS = ['docln.sbs', 'ln.hako.vn', 'docln.net']
const NOVEL_PATH = /^\/(truyen|sang-tac|ai-dich)\/\d+[^/]*$/

export function novelPath(input: string): string {
  const url = new URL(/^https?:\/\//i.test(input) ? input.trim() : `https://${input.trim()}`)
  const path = url.pathname.replace(/\/+$/, '')
  if (!DOMAINS.includes(url.hostname) || !NOVEL_PATH.test(path)) {
    throw new Error('Cần link trang truyện Hako, ví dụ https://docln.sbs/truyen/123-ten-truyen')
  }
  return path
}

const toPath = (href: string) => new URL(href, `https://${DOMAINS[0]}`).pathname

export function parseNovel(html: string, path: string): NovelInfo {
  const root = parse(html)
  const title = root.querySelector('span.series-name')?.text.trim()
  if (!title) throw new Error('Không đọc được trang truyện (site có thể đã đổi giao diện)')

  const chapters: ChapterRef[] = []
  for (const section of root.querySelectorAll('section.volume-list')) {
    const volume = section.querySelector('span.sect-title')?.text.trim() ?? ''
    for (const a of section.querySelectorAll('ul.list-chapters li a')) {
      const href = a.getAttribute('href')
      if (href) chapters.push({ path: toPath(href), title: a.text.trim(), volume, ord: chapters.length })
    }
  }

  const style = root.querySelector('div.series-cover div.img-in-ratio')?.getAttribute('style') ?? ''

  return {
    path,
    title,
    summary: sanitize(root.querySelector('div.summary-content')?.innerHTML ?? '').html,
    coverUrl: /url\(['"]?(https?:[^'")]+)/.exec(style)?.[1] ?? null,
    chapters
  }
}

export function parseChapter(html: string): { html: string; images: string[] } {
  const root = parse(html)
  const locked = root.querySelector('#chapter-c-protected')
  let body: string
  if (locked) {
    const scheme = locked.getAttribute('data-s')
    if (scheme !== 'xor_shuffle') throw new Error(`Kiểu mã hóa chưa hỗ trợ: ${scheme}`)
    body = xorShuffleDecode(locked.getAttribute('data-c') ?? '', locked.getAttribute('data-k') ?? '')
  } else {
    const content = root.querySelector('#chapter-content')
    if (!content) throw new Error('Không tìm thấy nội dung chương')
    body = content.innerHTML
  }

  const clean = sanitize(body)
  for (const note of root.querySelectorAll('div[id]')) {
    if (!/^note\d+$/.test(note.id)) continue
    const text = note.querySelector('span.note-content_real')?.text.trim()
    if (!text) continue
    const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    clean.html = clean.html.split(`[${note.id}]`).join(` (Chú thích: ${safe})`)
  }
  return clean
}
