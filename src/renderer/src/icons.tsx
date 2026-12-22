// Icon tự vẽ, lưới 24x24.
const PATHS = {
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM16.2 4.8l3.4-.9 3.2 15.3-3.5.9z',
  download: 'M10 3h4v8h4l-6 6-6-6h4zM4 18h16v3H4z',
  update: 'M12 4a8 8 0 0 1 7.4 5H22l-4 5-4-5h2.2A5 5 0 0 0 7.6 9.7L5 8.2A8 8 0 0 1 12 4zM6 10l4 5H7.8a5 5 0 0 0 8.6-.7l2.6 1.5A8 8 0 0 1 4.6 15H2z',
  settings: 'M3 5h9v3H3zM18 5h3v3h-3zM13 3h4v7h-4zM3 16h3v3H3zM12 16h9v3h-9zM7 14h4v7H7z',
  read: 'M2 5c4-1 7-.5 9 1.5v13C9 18 6 17.5 2 18.5zM22 5c-4-1-7-.5-9 1.5v13c2-1.5 5-2 9-1z',
  toc: 'M3 5h3v3H3zM8 5h13v3H8zM3 10.5h3v3H3zM8 10.5h13v3H8zM3 16h3v3H3zM8 16h13v3H8z',
  start: 'M4 4h3v16H4zM9 12L20 4v16z',
  epub: 'M5 2h10l4 4v7H5zM12 14v3h4l-5.5 5L5 17h4v-3zM8 6v2h6V6z',
  folder: 'M2 5h8l2 3h10v12H2zM5 11v6h14v-6z',
  stop: 'M5 5h14v14H5z',
  back: 'M14 4l3 2.5L11.5 12l5.5 5.5-3 2.5-8-8z'
}
export type IconName = keyof typeof PATHS

/** Dùng được cả trong SVG lẫn HTML vì <svg> lồng nhau hợp lệ. */
export function Icon({ name, size = 24, x, y }: { name: IconName; size?: number; x?: number; y?: number }) {
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  )
}
