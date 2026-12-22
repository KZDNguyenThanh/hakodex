import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { xorShuffleDecode } from '../src/core/decoder'
import { checkAll, download, downloadAll } from '../src/core/downloader'
import { exportEpub } from '../src/core/epub'
import { Library } from '../src/core/library'
import { Network } from '../src/core/network'
import { novelPath, parseChapter } from '../src/core/parser'

const KEY = 'abc123'
function encode(chunks: string[]) {
  const parts = chunks.map((chunk, i) => {
    const bytes = Buffer.from(chunk, 'utf8').map((b, j) => b ^ KEY.charCodeAt(j % KEY.length))
    return String(i).padStart(4, '0') + Buffer.from(bytes).toString('base64')
  })
  return JSON.stringify(parts.reverse())
}
const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
const chapterPage = (body: string[]) =>
  `<div id="chapter-c-protected" data-s="xor_shuffle" data-k="${KEY}" data-c="${attr(encode(body))}"></div>`

describe('decoder', () => {
  it('ghép đúng thứ tự và giữ tiếng Việt', () => {
    expect(xorShuffleDecode(encode(['<p>Chào ', 'bạn</p>']), KEY)).toBe('<p>Chào bạn</p>')
  })
  it('báo lỗi khi sai khóa', () => {
    expect(() => xorShuffleDecode(encode(['<p>Tiếng Việt có dấu</p>']), '\u00ff\u00fe')).toThrow()
  })
})

describe('parser', () => {
  it('lọc script, thuộc tính và thay chú thích', () => {
    const page = chapterPage(['<p onclick="x()">A[note1]</p><script>bad()</script><img src="https://i.example.com/a.png" onerror="x()">']) +
      '<div id="note1"><span class="note-content_real">giải thích</span></div>'
    const result = parseChapter(page)
    expect(result.html).toBe('<p>A (Chú thích: giải thích)</p><img src="https://i.example.com/a.png">')
    expect(result.images).toEqual(['https://i.example.com/a.png'])
  })
  it('chỉ nhận link truyện Hako', () => {
    expect(novelPath('docln.sbs/truyen/1-abc/')).toBe('/truyen/1-abc')
    expect(() => novelPath('https://evil.com/truyen/1')).toThrow()
    expect(() => novelPath('https://docln.sbs/truyen/1-abc/c2-x')).toThrow()
  })
})

describe('download', () => {
  it('đổi domain khi lỗi, chỉ tải chương còn thiếu', async () => {
    const novel = `<span class="series-name">Truyện</span><section class="volume-list">
      <span class="sect-title">Tập 1</span><ul class="list-chapters">
      <li><a href="/truyen/1-a/c1-x">C1</a></li><li><a href="/truyen/1-a/c2-y">C2</a></li></ul></section>`
    const calls: string[] = []
    let broken = true
    const network = new Network(async (url) => {
      calls.push(url)
      if (url.includes('docln.sbs')) return new Response('', { status: 404 })
      if (url.endsWith('/c2-y') && broken) return new Response('', { status: 404 })
      return new Response(url.includes('/c') ? chapterPage(['<p>ok</p>']) : novel)
    }, { delay: 0, backoff: 0 })
    const library = new Library(':memory:')

    const first = await download('/truyen/1-a', network, library, () => {})
    expect(first).toMatchObject({ done: 1, failed: 1, total: 2 })

    broken = false
    calls.length = 0
    const second = await download('/truyen/1-a', network, library, () => {})
    expect(second).toMatchObject({ done: 1, failed: 0, total: 1 })
    expect(calls.some((url) => url.endsWith('/c1-x'))).toBe(false)
    expect(library.list()[0]).toMatchObject({ done: 2, total: 2 })
  })
})

const novelPage = (chapters: string[]) => `<span class="series-name">Truyện</span><section class="volume-list">
  <span class="sect-title">Tập 1</span><ul class="list-chapters">${
    chapters.map((c) => `<li><a href="/truyen/1-a/${c}">${c}</a></li>`).join('')}</ul></section>`

describe('cả thư viện', () => {
  it('kiểm tra chương mới rồi mới tải', async () => {
    let chapters = ['c1']
    const network = new Network(async (url) =>
      new Response(url.includes('/c') ? chapterPage(['<p>ok</p>']) : novelPage(chapters)), { delay: 0, backoff: 0 })
    const library = new Library(':memory:')
    await download('/truyen/1-a', network, library, () => {})

    chapters = ['c1', 'c2', 'c3']
    expect(await checkAll(network, library, () => {})).toEqual({ checked: 1, failed: 0, added: 2 })
    expect(library.list()[0]).toMatchObject({ done: 1, total: 3 })
    expect(await downloadAll(network, library, () => {})).toMatchObject({ done: 2, failed: 0 })
    expect(library.list()[0]).toMatchObject({ done: 3, total: 3 })
  })

  it('bấm dừng thì ngắt ngay, không tính là lỗi', async () => {
    const stop = new AbortController()
    const network = new Network(async (url) =>
      new Response(url.includes('/c') ? chapterPage(['<p>ok</p>']) : novelPage(['c1', 'c2'])), { delay: 300 })
    const library = new Library(':memory:')
    const began = Date.now()
    const result = await download('/truyen/1-a', network, library, (p) => { if (p.done === 1) stop.abort() }, stop.signal)
    expect(result).toMatchObject({ done: 1, failed: 0, total: 2 })
    expect(Date.now() - began).toBeLessThan(550)
  })
})

describe('lưu trữ', () => {
  let dir = ''
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hakodex-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function unzip(file: string) {
    const b = readFileSync(file)
    const files: Record<string, Buffer> = {}
    let at = b.readUInt32LE(b.length - 6)
    for (let i = b.readUInt16LE(b.length - 12); i > 0; i--) {
      const size = b.readUInt32LE(at + 20), length = b.readUInt16LE(at + 28), local = b.readUInt32LE(at + 42)
      const start = local + 30 + b.readUInt16LE(local + 26)
      const data = b.subarray(start, start + size)
      files[b.toString('utf8', at + 46, at + 46 + length)] = b.readUInt16LE(at + 10) ? inflateRawSync(data) : data
      at += 46 + length
    }
    return files
  }

  it('xuất EPUB cả bộ và từng tập', async () => {
    const library = new Library(':memory:')
    const url = 'https://i.example.com/a.png?x=1&y=2'
    library.saveNovel({
      path: '/truyen/1-a', title: 'Truyện: A/B?', summary: '<p>Tóm tắt</p>', coverUrl: url,
      chapters: [
        { path: '/1', title: 'C1 & mở đầu', volume: 'Tập 1', ord: 0 },
        { path: '/2', title: 'C2', volume: 'Tập 2', ord: 1 },
        { path: '/3', title: 'chưa tải', volume: 'Tập 2', ord: 2 }
      ]
    })
    library.saveChapter('/1', '<p>A&nbsp;B &amp; C<br>D</p><img src="https://i.example.com/a.png?x=1&amp;y=2"><img src="https://i.example.com/mat.png">')
    library.saveChapter('/2', '<p>hai</p>')
    library.saveImage(url, 'image/png', new Uint8Array([1, 2, 3]))

    const [whole] = await exportEpub(library, '/truyen/1-a', 'whole', dir)
    expect(basename(whole)).toBe('Truyện A B.epub')
    const files = unzip(whole)
    expect(Object.keys(files)[0]).toBe('mimetype')
    expect(files['OEBPS/c0001.xhtml'].toString()).toContain('<p>A\u00a0B &amp; C<br/>D</p><img src="images/img1.png" alt=""/></body>')
    expect([...files['OEBPS/images/img1.png']]).toEqual([1, 2, 3])
    expect(files['OEBPS/content.opf'].toString()).not.toContain('c0003')

    const volumes = await exportEpub(library, '/truyen/1-a', 'volumes', dir)
    expect(volumes.map((f) => basename(f))).toEqual(['Truyện A B - 01 Tập 1.epub', 'Truyện A B - 02 Tập 2.epub'])
  })

  it('chép database cũ kèm dữ liệu trong WAL', () => {
    const old = new Library(join(dir, 'cu.db'))
    old.savePosition('/truyen/1-a', { chapter: '/1', ratio: 0.5 })
    old.savePosition('/truyen/1-a', { chapter: '/2', ratio: 0.25 })
    Library.copy(join(dir, 'cu.db'), join(dir, 'moi.db'))
    const copy = new Library(join(dir, 'moi.db'))
    expect(copy.position('/truyen/1-a')).toEqual({ chapter: '/2', ratio: 0.25 })
    old.close()
    copy.close()
  })
})
