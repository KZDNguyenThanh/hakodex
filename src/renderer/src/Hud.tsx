import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { NovelRow, Progress } from '../../core/types'
import { Icon, type IconName } from './icons'
import { imageUrl } from './util'

// Khung thiết kế cố định, phóng theo cửa sổ.
const WIDTH = 1280
const HEIGHT = 760
const CX = 640
const CY = 372
const R = 285

export interface HudButton {
  id: string; label: string[]; icon: IconName; onClick: () => void
  active?: boolean; disabled?: boolean
}

const at = (r: number, degrees: number) => {
  const a = degrees * Math.PI / 180
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const
}

/** Mảnh vành khăn từ góc a tới b (độ, chiều kim đồng hồ, 0 là bên phải). */
function sector(r1: number, r2: number, a: number, b: number) {
  const p = [at(r2, a), at(r2, b), at(r1, b), at(r1, a)].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
  return `M${p[0]}A${r2} ${r2} 0 0 1 ${p[1]}L${p[2]}A${r1} ${r1} 0 0 0 ${p[3]}Z`
}

function arc(r: number, a: number, b: number) {
  const [x1, y1] = at(r, a)
  const [x2, y2] = at(r, b)
  return `M${x1} ${y1}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x2} ${y2}`
}

function Plate({ button, r1, r2, from, to, size, delay, className = '', turn = 0 }: {
  button: HudButton; r1: number; r2: number; from: number; to: number
  size: number; delay: number; className?: string; turn?: number
}) {
  const [x, y] = at((r1 + r2) / 2, (from + to) / 2)
  const row = turn !== 0
  const press = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!button.disabled) button.onClick()
  }
  const line = size * 0.62
  const top = y - (size + button.label.length * line) / 2
  return (
    <g
      className={`plate ${className} ${button.active ? 'active' : ''}`}
      style={{ animationDelay: `${delay}ms` }}
      role="button" tabIndex={button.disabled ? -1 : 0}
      aria-label={button.label.join(' ')} aria-disabled={button.disabled} aria-pressed={button.active}
      onClick={() => { if (!button.disabled) button.onClick() }}
      onKeyDown={press}
    >
      <path className="plate-shadow" d={sector(r1 + 4, r2 + 5, from + 0.4, to + 0.6)} />
      <path className="plate-face" d={sector(r1, r2, from, to)} />
      <path className="plate-line" d={sector(r1 + 5, r2 - 5, from + 0.8, to - 0.8)} />
      <g className="plate-text" transform={row ? `rotate(${turn} ${x} ${y})` : undefined}>
        <Icon name={button.icon} size={size} x={row ? x - 78 : x - size / 2} y={row ? y - size / 2 : top} />
        {button.label.map((text, i) => (
          <text
            key={text} x={row ? x - 44 : x} textAnchor={row ? 'start' : 'middle'}
            y={row ? y + 5 + (i - (button.label.length - 1) / 2) * 16 : top + size + (i + 0.85) * line}
            fontSize={row ? 14 : line * 0.86}
          >{text}</text>
        ))}
      </g>
    </g>
  )
}

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="clock">
      <div>{now.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' })}</div>
      <b>{now.toLocaleTimeString('vi-VN', { hour12: false })}</b>
    </div>
  )
}

const TICKS = Array.from({ length: 72 }, (_, i) => i * 5)
const CROSSES = [[250, 60], [905, 70], [1165, 300], [95, 330], [470, 726], [905, 640], [1130, 690]]

export function Hud({ title, children, left, right, bottom, novel, progress, running, notice, onDismiss, tilt }: {
  title: string; children: ReactNode
  left: HudButton[]; right: HudButton[]; bottom: HudButton[]
  novel: NovelRow | null
  progress: Progress | null
  running: string | null
  notice: { text: string; error: boolean } | null
  onDismiss: () => void
  tilt: boolean
}) {
  const fit = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const resize = () => {
      const scale = Math.min(innerWidth / WIDTH, (innerHeight - 32) / HEIGHT)
      fit.current!.style.transform = `translate(-50%, -50%) scale(${scale})`
    }
    resize()
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [])

  useEffect(() => {
    const el = stage.current!
    if (!tilt || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.style.transform = ''
      return
    }
    let x = 0, y = 0, tx = 0, ty = 0, frame = 0
    const step = () => {
      x += (tx - x) * 0.1
      y += (ty - y) * 0.1
      el.style.transform = `rotateX(${-y * 5}deg) rotateY(${x * 7}deg)`
      // Dừng vẽ khi đã đứng yên.
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(step) : 0
    }
    const move = (e: MouseEvent) => {
      tx = e.clientX / innerWidth * 2 - 1
      ty = e.clientY / innerHeight * 2 - 1
      if (!frame) frame = requestAnimationFrame(step)
    }
    addEventListener('mousemove', move)
    return () => { removeEventListener('mousemove', move); cancelAnimationFrame(frame) }
  }, [tilt])

  const span = 60 / left.length
  const processed = progress ? progress.done + progress.failed : 0
  const ratio = progress?.total ? processed / progress.total : 0
  const sideLength = 2 * Math.PI * (R + 6)

  return (
    <div className="hud">
      <div className="fit" ref={fit}>
        <div className="stage" ref={stage}>
          <svg className="layer far" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden>
            <circle className="disc" cx={CX} cy={CY} r={R + 45} />
            <circle className="thin" cx={CX} cy={CY} r={520} />
            <path className="thin" d={arc(575, 148, 206)} />
            <path className="thin" d={arc(575, -30, 24)} />
            <path className="thick" d={arc(575, 170, 184)} />
            <path className="thick" d={arc(575, -10, 2)} />
            <path className="thin" d="M152 676L62 560L62 210L128 236M1152 136L1218 200L1218 540L1150 510" />
            {[205, 232, 128, 312, 340, 52].map((a) => {
              const [x, y] = at(520, a)
              return <circle className="node" key={a} cx={x} cy={y} r={3.5} />
            })}
            {CROSSES.map(([x, y]) => <path className="cross" key={x} d={`M${x - 6} ${y}h12M${x} ${y - 6}v12`} />)}
          </svg>

          <svg className="layer ring" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden>
            <circle className="core" cx={CX} cy={CY} r={R} />
            <g className="ticks">
              {TICKS.map((a) => {
                const [x1, y1] = at(R - 5, a)
                const [x2, y2] = at(R - (a % 45 ? 9 : 16), a)
                return <path key={a} d={`M${x1} ${y1}L${x2} ${y2}`} />
              })}
            </g>
            <circle className="rim" cx={CX} cy={CY} r={R + 6} />
            <path className="rim-white" d={arc(R + 6, 150, 174)} />
            <path className="rim-white" d={arc(R + 6, 178, 212)} />
            <path className="rim-white" d={arc(R + 6, -32, 30)} />
            <circle
              className="rim-progress" cx={CX} cy={CY} r={R + 6} transform={`rotate(-90 ${CX} ${CY})`}
              strokeDasharray={sideLength} strokeDashoffset={sideLength * (1 - ratio)}
            />
            <path className="triangle" d={`M${CX - 150} 84l26 -6l-7 24z`} />
            <path className="triangle" d={`M${CX + 150} 84l-26 -6l7 24z`} />
            {left.map((b, i) => {
              const a = 152 + span * (i + 0.5)
              return [-1.5, 0, 1.5].map((d) => {
                const [x1, y1] = at(R + 8, a + d)
                const [x2, y2] = at(345, a + d)
                return <path className="wire" key={b.id + d} d={`M${x1} ${y1}L${x2} ${y2}`} />
              })
            })}
          </svg>

          <svg className="layer near" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            {left.map((b, i) => {
              // Góc tăng theo chiều kim đồng hồ, bên trái thì đi từ dưới lên.
              const from = 212 - span * (i + 1)
              return <Plate key={b.id} button={b} r1={345} r2={492} from={from + 0.6} to={from + span - 0.6} size={30} delay={150 + i * 60} />
            })}
            {right.map((b, i) => {
              const from = -28 + Math.floor(i / 2) * 18
              const r = i % 2 ? 437 : 345
              return <Plate key={b.id} button={b} r1={r} r2={r + 88} from={from + 0.6} to={from + 17.4} size={26} delay={200 + i * 50} />
            })}
            {bottom.map((b, i) => {
              const from = i ? 55.5 : 90.5
              return <Plate key={b.id} button={b} r1={297} r2={362} from={from} to={from + 34} size={26} delay={400 + i * 70} className="gold" turn={from + 17 - 90} />
            })}
          </svg>

          <div className="layer near html">
            <header className="brand"><b>HAKODEX</b><span>KHO TRUYỆN OFFLINE</span></header>
            <Clock />
            {notice && (
              <div className={`notice ${notice.error ? 'error' : ''}`} role="status">
                <i /><span>{notice.text}</span><button onClick={onDismiss} aria-label="Đóng thông báo">×</button>
              </div>
            )}
            <div className="card">
              {novel?.coverUrl ? <img src={imageUrl(novel.coverUrl)} alt="" /> : <div className="no-cover"><Icon name="library" /></div>}
              <div>
                <b>{novel?.title ?? 'Chưa chọn truyện'}</b>
                <progress max={novel?.total || 1} value={novel?.done ?? 0} />
                <span>{novel ? `${novel.done} / ${novel.total} CHƯƠNG` : 'CHỌN TRONG THƯ VIỆN'}</span>
              </div>
            </div>
            {running && (
              <div className="status" role="status">
                <span>{running}</span>
                <b>{progress?.total ? `${processed} / ${progress.total}` : '...'}</b>
                <em>{progress?.title}{progress?.failed ? ` (lỗi ${progress.failed})` : ''}</em>
              </div>
            )}
          </div>

          <section className="layer panel" aria-label={title}>
            <header><small>// HAKODEX / {title}</small><h1>{title}</h1></header>
            <div className="panel-body">{children}</div>
          </section>
        </div>
      </div>
    </div>
  )
}
