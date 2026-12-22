import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChapterContent, NovelRow, TocRow } from '../../core/types'
import { Icon } from './icons'
import { imageUrl, useSetting } from './util'

/** Đổi link ảnh sang ảnh trong database, trước khi trình duyệt kịp tải link gốc. */
function localImages(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const img of doc.querySelectorAll('img')) {
    img.src = imageUrl(img.getAttribute('src') ?? '')
    img.alt = 'Ảnh chưa tải được'
  }
  return doc.body.innerHTML
}

export function Reader({ novel, start, onClose }: { novel: NovelRow; start: string; onClose: () => void }) {
  const [path, setPath] = useState(start)
  const [toc, setToc] = useState<TocRow[]>([])
  const [chapter, setChapter] = useState<ChapterContent | null>(null)
  const [error, setError] = useState('')
  const [showToc, setShowToc] = useSetting('reader.toc', false)
  const [size, setSize] = useSetting('reader.size', 19)
  const [light, setLight] = useSetting('reader.light', false)
  const scroller = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  /** Chương đã đặt xong vị trí; trước đó không lưu để khỏi ghi đè vị trí cũ. */
  const settled = useRef<string | null>(null)
  const ratio = useRef(0)
  const timer = useRef(0)

  const html = useMemo(() => (chapter ? localImages(chapter.html) : ''), [chapter])
  const ready = useMemo(() => toc.filter((c) => c.ready), [toc])
  const index = ready.findIndex((c) => c.path === path)

  const flush = () => {
    clearTimeout(timer.current)
    if (settled.current) window.hakodex.savePosition(novel.path, { chapter: settled.current, ratio: ratio.current })
  }
  const go = (next?: TocRow) => {
    if (!next || next.path === path) return
    flush()
    settled.current = null
    setPath(next.path)
  }
  const close = () => { flush(); onClose() }
  const resize = (step: number) => setSize(Math.min(32, Math.max(14, size + step)))

  useEffect(() => { window.hakodex.toc(novel.path).then(setToc) }, [novel.path])

  useEffect(() => {
    let current = true
    setError('')
    window.hakodex.chapter(path).then((c) => {
      if (!current) return
      setChapter(c ?? null)
      if (!c) setError('Chương này chưa được tải.')
    }, (e: Error) => { if (current) setError(e.message) })
    return () => { current = false }
  }, [path])

  // Chờ ảnh có kích thước rồi mới cuộn tới chỗ đọc dở.
  useEffect(() => {
    if (!chapter) return
    let current = true
    const el = scroller.current!
    el.scrollTop = 0
    Promise.all([
      window.hakodex.position(novel.path),
      ...[...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))
    ]).then(([saved]) => {
      if (!current) return
      ratio.current = saved?.chapter === chapter.path ? saved.ratio : 0
      el.scrollTop = ratio.current * (el.scrollHeight - el.clientHeight)
      bar.current!.style.transform = `scaleX(${ratio.current})`
      settled.current = chapter.path
      flush()
      el.focus()
    })
    return () => { current = false }
  }, [chapter])

  // Đổi cỡ chữ hay mở mục lục làm chữ dàn lại: giữ nguyên chỗ đang đọc.
  useEffect(() => {
    const el = scroller.current!
    const watcher = new ResizeObserver(() => {
      if (settled.current) el.scrollTop = ratio.current * (el.scrollHeight - el.clientHeight)
    })
    watcher.observe(el.firstElementChild!)
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [])

  const scrolled = () => {
    const el = scroller.current!
    if (!settled.current) return
    const range = el.scrollHeight - el.clientHeight
    ratio.current = range > 0 ? Math.min(1, el.scrollTop / range) : 0
    bar.current!.style.transform = `scaleX(${ratio.current})`
    clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 400)
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'ArrowLeft') go(ready[index - 1])
      else if (e.key === 'ArrowRight') go(ready[index + 1])
      else if (e.key === 'Escape') close()
      else if (e.key === '+' || e.key === '=') resize(1)
      else if (e.key === '-') resize(-1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  const pager = (
    <nav className="pager">
      <button disabled={index <= 0} onClick={() => go(ready[index - 1])}>Chương trước</button>
      <span>{index + 1} / {ready.length}</span>
      <button disabled={index < 0 || index >= ready.length - 1} onClick={() => go(ready[index + 1])}>Chương sau</button>
    </nav>
  )

  return (
    <div className={`reader ${light ? 'light' : ''}`}>
      <header>
        <button onClick={close} title="Về thư viện (Esc)" aria-label="Về thư viện"><Icon name="back" size={16} /></button>
        <button className={showToc ? 'on' : ''} aria-pressed={showToc} onClick={() => setShowToc(!showToc)}>
          <Icon name="toc" size={14} />Mục lục
        </button>
        <p><b>{novel.title}</b><span>{chapter?.volume}</span></p>
        <button onClick={() => resize(-1)} aria-label="Giảm cỡ chữ">A-</button>
        <output>{size}</output>
        <button onClick={() => resize(1)} aria-label="Tăng cỡ chữ">A+</button>
        <button onClick={() => setLight(!light)}>{light ? 'Nền tối' : 'Nền sáng'}</button>
      </header>
      <div className="reading-bar"><div ref={bar} /></div>
      <div className="reader-main">
        {showToc && <aside><Toc rows={toc} current={path} onPick={go} /></aside>}
        <div className="scroller" ref={scroller} onScroll={scrolled} tabIndex={-1}>
          <article style={{ fontSize: size }}>
            {error && <p>{error}</p>}
            {chapter && !error && (
              <>
                <h1>{chapter.title}</h1>
                {/* HTML đã qua sanitize lúc tải: không còn script hay thuộc tính. */}
                <div dangerouslySetInnerHTML={{ __html: html }} />
              </>
            )}
            {pager}
          </article>
        </div>
      </div>
    </div>
  )
}

export function Toc({ rows, current, onPick }: { rows: TocRow[]; current: string | null; onPick: (c: TocRow) => void }) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => { active.current?.scrollIntoView({ block: 'center' }) }, [rows, current])
  return (
    <div className="toc">
      {rows.map((c, i) => (
        <div key={c.path}>
          {rows[i - 1]?.volume !== c.volume && <h2>{c.volume}</h2>}
          <button
            ref={c.path === current ? active : undefined} className={c.path === current ? 'on' : ''}
            disabled={!c.ready} onClick={() => onPick(c)}
          >{c.title}{!c.ready && <small>chưa tải</small>}</button>
        </div>
      ))}
    </div>
  )
}
