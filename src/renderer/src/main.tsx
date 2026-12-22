import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { EpubMode, NovelRow, Progress, TocRow } from '../../core/types'
import type { Api } from '../../preload'
import { Hud, type HudButton } from './Hud'
import { Icon } from './icons'
import { Reader, Toc } from './Reader'
import { imageUrl, useSetting } from './util'
import './style.css'

declare global { interface Window { hakodex: Api } }

type View = 'library' | 'download' | 'update' | 'settings' | 'toc' | 'epub'
const TITLES: Record<View, string> = {
  library: 'THƯ VIỆN', download: 'TẢI TRUYỆN', update: 'CẬP NHẬT', settings: 'CÀI ĐẶT', toc: 'MỤC LỤC', epub: 'XUẤT EPUB'
}
const summary = (r: Progress) =>
  `${r.title}: tải ${r.done}/${r.total} chương${r.failed ? `, lỗi ${r.failed}` : ''}`

function App() {
  const api = window.hakodex
  const [view, setView] = useState<View>('library')
  const [novels, setNovels] = useState<NovelRow[]>([])
  const [selected, setSelected] = useSetting<string | null>('selected', null)
  const [toc, setToc] = useState<TocRow[]>([])
  const [reading, setReading] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [running, setRunning] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [info, setInfo] = useState({ version: '', output: '' })
  const [tilt, setTilt] = useSetting('tilt', true)

  const refresh = () => api.list().then(setNovels)
  const fail = (e: unknown) => setNotice({ text: (e as Error).message, error: true })
  const novel = novels.find((n) => n.path === selected) ?? novels[0] ?? null
  const missing = novels.reduce((sum, n) => sum + n.total - n.done, 0)

  useEffect(() => {
    refresh().catch(fail)
    api.info().then(setInfo)
    return api.onProgress((p) => { setProgress(p); refresh() })
  }, [])

  useEffect(() => {
    if (novel) api.toc(novel.path).then(setToc)
    else setToc([])
  }, [novel?.path, novel?.done, novel?.total])

  async function run(label: string, job: () => Promise<string>) {
    setRunning(label)
    setNotice(null)
    setProgress(null)
    try {
      setNotice({ text: await job(), error: false })
    } catch (error) {
      fail(error)
    } finally {
      setRunning(null)
      setProgress(null)
      refresh()
    }
  }

  const fetchNovel = (link: string) => run('ĐANG TẢI', async () => summary(await api.download(link)))
  const check = () => run('ĐANG KIỂM TRA', async () => {
    const r = await api.checkAll()
    return `Đã kiểm tra ${r.checked} truyện: ${r.added} chương mới${r.failed ? `, lỗi ${r.failed} truyện` : ''}`
  })
  const fetchAll = () => run('ĐANG TẢI', async () => summary(await api.downloadAll()))

  async function read(fromStart = false) {
    if (!novel) return
    const rows = (await api.toc(novel.path)).filter((c) => c.ready)
    const saved = fromStart ? undefined : rows.find((c) => c.path === novel.reading)
    const target = saved ?? rows[0]
    if (target) setReading(target.path)
  }

  async function exportEpub(mode: EpubMode) {
    if (!novel) return
    setExporting(true)
    setNotice(null)
    try {
      const files = await api.exportEpub(novel.path, mode)
      setNotice({ text: `Đã xuất ${files.length} file vào output\\epub`, error: false })
    } catch (error) {
      fail(error)
    } finally {
      setExporting(false)
    }
  }

  if (reading && novel) {
    return <Reader novel={novel} start={reading} onClose={() => { setReading(null); refresh() }} />
  }

  const tab = (id: View, label: string, icon: HudButton['icon']): HudButton =>
    ({ id, label: [label], icon, active: view === id, onClick: () => setView(id) })
  const left = [
    tab('library', 'Thư viện', 'library'), tab('download', 'Tải truyện', 'download'),
    tab('update', 'Cập nhật', 'update'), tab('settings', 'Cài đặt', 'settings')
  ]
  const empty = !novel?.done
  const right: HudButton[] = [
    { id: 'read', label: novel?.reading ? ['Đọc tiếp'] : ['Đọc'], icon: 'read', disabled: empty, onClick: () => read() },
    { id: 'start', label: ['Đọc', 'từ đầu'], icon: 'start', disabled: empty, onClick: () => read(true) },
    { id: 'toc', label: ['Mục lục'], icon: 'toc', active: view === 'toc', disabled: !novel, onClick: () => setView('toc') },
    { id: 'fetch', label: ['Cập nhật', 'truyện này'], icon: 'update', disabled: !novel || !!running, onClick: () => fetchNovel(`https://docln.sbs${novel!.path}`) },
    { id: 'epub', label: ['Xuất', 'EPUB'], icon: 'epub', active: view === 'epub', disabled: empty, onClick: () => setView('epub') },
    { id: 'folder', label: ['Mở', 'output'], icon: 'folder', onClick: () => { api.openOutput() } }
  ]
  const bottom: HudButton[] = [
    { id: 'check', label: ['Kiểm tra', 'chương mới'], icon: 'update', disabled: !novels.length || !!running, onClick: check },
    running
      ? { id: 'stop', label: ['Dừng'], icon: 'stop', onClick: () => { api.cancel() } }
      : { id: 'all', label: ['Tải chương', `thiếu (${missing})`], icon: 'download', disabled: !missing, onClick: fetchAll }
  ]

  return (
    <Hud
      title={TITLES[view]} left={left} right={right} bottom={bottom} novel={novel} tilt={tilt}
      progress={progress} running={running} notice={notice} onDismiss={() => setNotice(null)}
    >
      {view === 'library' && (novels.length ? (
        <ul className="slabs">
          {novels.map((n) => (
            <li key={n.path}>
              <button
                className={n.path === novel?.path ? 'on' : ''} aria-pressed={n.path === novel?.path}
                onClick={() => setSelected(n.path)} onDoubleClick={() => { if (n.done) read() }}
                title={`${n.title}\nBấm đúp để đọc`}
              >
                {n.coverUrl ? <img src={imageUrl(n.coverUrl)} alt="" /> : <Icon name="library" />}
                <b>{n.title}</b>
                <span>{n.done}/{n.total}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="message">
          <p>Thư viện đang trống.</p>
          <button className="primary" onClick={() => setView('download')}>Tải truyện đầu tiên</button>
        </div>
      ))}

      {view === 'download' && (
        <form className="message" onSubmit={(e) => { e.preventDefault(); fetchNovel(url) }}>
          <label htmlFor="url">Link trang truyện trên Hako</label>
          <input id="url" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docln.sbs/truyen/..." />
          <button className="primary" disabled={!!running || !url.trim()}>{running ? 'Đang bận' : 'Bắt đầu tải'}</button>
          <p>Mỗi request cách nhau 2 giây nên truyện dài sẽ lâu. Dừng lúc nào cũng được, lần sau app tải tiếp phần còn thiếu.</p>
        </form>
      )}

      {view === 'update' && (missing ? (
        <ul className="slabs">
          {novels.filter((n) => n.done < n.total).map((n) => (
            <li key={n.path}>
              <button disabled={!!running} onClick={() => { setSelected(n.path); fetchNovel(`https://docln.sbs${n.path}`) }}>
                <Icon name="download" /><b>{n.title}</b><span>thiếu {n.total - n.done}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="message">
          <p>Đã có đủ mọi chương đã biết. Kiểm tra để lấy mục lục mới từ Hako.</p>
          <button className="primary" disabled={!!running || !novels.length} onClick={check}>Kiểm tra chương mới</button>
        </div>
      ))}

      {view === 'settings' && (
        <ul className="slabs settings">
          <li><button role="switch" aria-checked={tilt} onClick={() => setTilt(!tilt)}><b>Nghiêng theo chuột</b><span className="switch">{tilt ? 'BẬT' : 'TẮT'}</span></button></li>
          <li><button onClick={() => { api.openOutput() }} title={info.output}><b>Nơi lưu dữ liệu<small>{info.output}</small></b><span>MỞ</span></button></li>
          <li><div><b>Phiên bản</b><span>{info.version}</span></div></li>
        </ul>
      )}

      {view === 'toc' && <Toc rows={toc} current={novel?.reading ?? null} onPick={(c) => setReading(c.path)} />}

      {view === 'epub' && (
        <div className="message">
          <p>{novel?.title}</p>
          <button className="primary" disabled={exporting || empty} onClick={() => exportEpub('whole')}>Gộp cả bộ thành một file</button>
          <button className="primary" disabled={exporting || empty} onClick={() => exportEpub('volumes')}>Mỗi tập một file</button>
          <p>{exporting ? 'Đang xuất...' : `Gồm ${novel?.done ?? 0} chương đã tải, có bìa, ảnh và mục lục.`}</p>
        </div>
      )}
    </Hud>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
