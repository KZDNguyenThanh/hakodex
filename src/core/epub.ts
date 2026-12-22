import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { HTMLElement, Node, NodeType, parse } from 'node-html-parser'
import type { Library } from './library'
import type { EpubMode, TocRow } from './types'
import { writeZip, type ZipEntry } from './zip'

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp'
}

const xml = (s: string) => s
  .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** HTML đã lọc thành XHTML hợp lệ; image trả về đường dẫn ảnh trong EPUB, null nếu không có. */
function toXhtml(html: string, image: (url: string) => string | null): string {
  const walk = (node: Node): string => {
    if (node.nodeType === NodeType.TEXT_NODE) return xml(node.text)
    const el = node as HTMLElement
    const inner = () => el.childNodes.map(walk).join('')
    const tag = el.rawTagName?.toLowerCase()
    if (!tag) return inner()
    if (tag === 'img') {
      const src = image(el.getAttribute('src') ?? '')
      return src ? `<img src="${src}" alt=""/>` : ''
    }
    return tag === 'br' || tag === 'hr' ? `<${tag}/>` : `<${tag}>${inner()}</${tag}>`
  }
  return walk(parse(html))
}

const page = (title: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="vi" lang="vi">
<head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${body}</body>
</html>`

const CSS = `body { line-height: 1.6; margin: 0 5%; }
p { margin: 0 0 0.8em; }
h1 { font-size: 1.4em; line-height: 1.3; margin: 1.5em 0 1em; }
img { display: block; max-width: 100%; margin: 1em auto; }
.cover { text-align: center; }`

/** Bỏ ký tự Windows không cho đặt trong tên file. */
const fileName = (s: string, max: number) =>
  Array.from(s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, max).join('').replace(/[. ]+$/, '')

interface Book { id: string; title: string; summary: string; coverUrl: string | null; chapters: TocRow[] }

function* bookEntries(library: Library, book: Book): Generator<ZipEntry> {
  yield { name: 'mimetype', data: 'application/epub+zip', store: true }
  yield {
    name: 'META-INF/container.xml',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`
  }
  yield { name: 'OEBPS/style.css', data: CSS }

  const manifest: string[] = []
  const spine: string[] = []
  const images = new Map<string, string | null>()
  const pending: ZipEntry[] = []

  const addImage = (url: string, extra = ''): string | null => {
    const known = images.get(url)
    if (known !== undefined) return known
    const image = library.image(url)
    const mime = image?.mime.split(';')[0].trim().toLowerCase() ?? ''
    const ext = EXTENSIONS[mime]
    if (!image || !ext) { images.set(url, null); return null }
    const id = `img${images.size + 1}`
    const href = `images/${id}.${ext}`
    images.set(url, href)
    manifest.push(`<item id="${id}" href="${href}" media-type="${ext === 'jpg' ? 'image/jpeg' : mime}"${extra}/>`)
    pending.push({ name: `OEBPS/${href}`, data: image.data, store: true })
    return href
  }
  const addPage = (id: string, title: string, body: string): ZipEntry => {
    manifest.push(`<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`)
    spine.push(`<itemref idref="${id}"/>`)
    return { name: `OEBPS/${id}.xhtml`, data: page(title, body) }
  }

  const cover = book.coverUrl && addImage(book.coverUrl, ' properties="cover-image"')
  yield addPage('cover', book.title, `<div class="cover">${cover ? `<img src="${cover}" alt="Bìa"/>` : ''}
<h1>${xml(book.title)}</h1></div><div>${toXhtml(book.summary, addImage)}</div>`)
  yield* pending.splice(0)

  const volumes: { title: string; items: { href: string; title: string }[] }[] = []
  for (const [i, row] of book.chapters.entries()) {
    const id = `c${String(i + 1).padStart(4, '0')}`
    const body = toXhtml(library.chapter(row.path)?.html ?? '', addImage)
    yield addPage(id, row.title, `<h1>${xml(row.title)}</h1>${body}`)
    yield* pending.splice(0)
    if (volumes.at(-1)?.title !== row.volume) volumes.push({ title: row.volume, items: [] })
    volumes.at(-1)!.items.push({ href: `${id}.xhtml`, title: row.title })
  }

  yield {
    name: 'OEBPS/nav.xhtml',
    data: page('Mục lục', `<nav epub:type="toc"><h1>Mục lục</h1><ol>${volumes.map((v) =>
      `<li><a href="${v.items[0].href}">${xml(v.title || book.title)}</a><ol>${v.items.map((c) =>
        `<li><a href="${c.href}">${xml(c.title)}</a></li>`).join('')}</ol></li>`).join('')}</ol></nav>`)
  }
  // NCX cho máy đọc sách đời cũ.
  let n = 0
  const point = (title: string, href: string, inner = '') => {
    n++
    return `<navPoint id="n${n}" playOrder="${n}"><navLabel><text>${xml(title)}</text></navLabel><content src="${href}"/>${inner}</navPoint>`
  }
  yield {
    name: 'OEBPS/toc.ncx',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${xml(book.id)}"/></head>
<docTitle><text>${xml(book.title)}</text></docTitle><navMap>${volumes.flatMap((v) => v.items)
      .map((c) => point(c.title, c.href)).join('')}</navMap></ncx>`
  }
  yield {
    name: 'OEBPS/content.opf',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">${xml(book.id)}</dc:identifier><dc:title>${xml(book.title)}</dc:title><dc:language>vi</dc:language>
<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta>
${cover ? `<meta name="cover" content="img1"/>` : ''}</metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>
${manifest.join('\n')}</manifest>
<spine toc="ncx">${spine.join('')}</spine></package>`
  }
}

/** Xuất các chương đã tải ra EPUB. Trả về danh sách file đã ghi. */
export async function exportEpub(library: Library, path: string, mode: EpubMode, dir: string): Promise<string[]> {
  const novel = library.novel(path)
  if (!novel) throw new Error('Không tìm thấy truyện trong thư viện')
  const toc = library.toc(path)
  const ready = toc.filter((c) => c.ready)
  if (!ready.length) throw new Error('Truyện chưa có chương nào được tải')

  const name = fileName(novel.title, 80) || 'truyen'
  const base = { summary: novel.summary, coverUrl: novel.coverUrl }
  const books: { file: string; book: Book }[] = []
  if (mode === 'whole') {
    books.push({ file: `${name}.epub`, book: { ...base, id: `hakodex:${path}`, title: novel.title, chapters: ready } })
  } else {
    // Đánh số theo mục lục đầy đủ để tên file không đổi khi tải thêm tập.
    for (const [i, volume] of [...new Set(toc.map((c) => c.volume))].entries()) {
      const chapters = ready.filter((c) => c.volume === volume)
      if (!chapters.length) continue
      const number = String(i + 1).padStart(2, '0')
      books.push({
        file: `${name} - ${number} ${fileName(volume, 60)}`.trim() + '.epub',
        book: { ...base, id: `hakodex:${path}:${number}`, title: volume ? `${novel.title} - ${volume}` : novel.title, chapters }
      })
    }
  }

  await mkdir(dir, { recursive: true })
  const files: string[] = []
  for (const { file, book } of books) {
    const target = join(dir, file)
    const temp = `${target}.tmp`
    try {
      await writeZip(temp, bookEntries(library, book))
      await rename(temp, target)
    } catch (error) {
      await rm(temp, { force: true })
      if (['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) {
        throw new Error(`Không ghi được "${file}". File có thể đang mở ở app khác.`)
      }
      throw error
    }
    files.push(target)
  }
  return files
}
