import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkAll, download, downloadAll } from '../core/downloader'
import { exportEpub } from '../core/epub'
import { Library } from '../core/library'
import { Network } from '../core/network'
import { novelPath } from '../core/parser'
import type { EpubMode, Position, Progress } from '../core/types'

// Mọi dữ liệu nằm trong output cạnh app: cạnh file exe, hoặc thư mục dự án khi chạy dev.
const output = join(app.isPackaged ? dirname(app.getPath('exe')) : app.getAppPath(), 'output')
const databaseFile = join(output, 'library.db')

protocol.registerSchemesAsPrivileged([{ scheme: 'hako-img', privileges: { standard: true, secure: true } }])

let window: BrowserWindow | null = null
let running: AbortController | null = null

/** Bản 0.1.0 lưu trong %APPDATA%: chép sang output ở lần chạy đầu, không xóa file cũ. */
function openLibrary() {
  const old = join(app.getPath('appData'), 'hakodex', 'library.db')
  if (!existsSync(databaseFile) && existsSync(old)) {
    const temp = `${databaseFile}.tmp`
    rmSync(temp, { force: true })
    Library.copy(old, temp)
    renameSync(temp, databaseFile)
  }
  return new Library(databaseFile)
}

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#141414',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#141414', symbolColor: '#f5f5f5', height: 32 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true }
  })
  window.on('closed', () => { window = null })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else window.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Chỉ chạy một việc dùng mạng tại một thời điểm. */
async function task<T>(run: (report: (p: Progress) => void, signal: AbortSignal) => Promise<T>) {
  if (running) throw new Error('Đang có việc khác chạy')
  const controller = running = new AbortController()
  try {
    return await run((p) => window?.webContents.send('progress', p), controller.signal)
  } catch (error) {
    throw controller.signal.aborted ? new Error('Đã dừng') : error
  } finally {
    running = null
  }
}

function start() {
  const library = openLibrary()
  // net.fetch dùng network stack của Chromium.
  const network = new Network((url, init) => net.fetch(url, init))

  // Ảnh lấy từ database, không bao giờ tải từ mạng khi đọc.
  protocol.handle('hako-img', (request) => {
    const image = library.image(new URL(request.url).searchParams.get('u') ?? '')
    if (!image) return new Response(null, { status: 404 })
    return new Response(image.data, { headers: { 'content-type': image.mime } })
  })

  ipcMain.handle('info', () => ({ version: app.getVersion(), output }))
  ipcMain.handle('list', () => library.list())
  ipcMain.handle('toc', (_, novel: string) => library.toc(novel))
  ipcMain.handle('chapter', (_, path: string) => library.chapter(path))
  ipcMain.handle('position', (_, novel: string) => library.position(novel))
  ipcMain.handle('savePosition', (_, novel: string, p: Position) => library.savePosition(novel, p))
  ipcMain.handle('cancel', () => running?.abort())
  ipcMain.handle('download', (_, input: string) => {
    const path = novelPath(input)
    return task((report, signal) => download(path, network, library, report, signal))
  })
  ipcMain.handle('checkAll', () => task((report, signal) => checkAll(network, library, report, signal)))
  ipcMain.handle('downloadAll', () => task((report, signal) => downloadAll(network, library, report, signal)))
  ipcMain.handle('exportEpub', (_, novel: string, mode: EpubMode) =>
    exportEpub(library, novel, mode, join(output, 'epub')))
  ipcMain.handle('openOutput', () => shell.openPath(output))

  app.on('will-quit', () => {
    running?.abort()
    library.close()
  })
  createWindow()
}

try {
  mkdirSync(join(output, 'app-data'), { recursive: true })
  app.setPath('userData', join(output, 'app-data'))
} catch (error) {
  dialog.showErrorBox('Hakodex', `Không ghi được vào ${output}.\nHãy chuyển app sang thư mục khác.\n\n${(error as Error).message}`)
  app.exit(1)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(start).catch((error: Error) => {
    dialog.showErrorBox('Hakodex', `Không mở được thư viện.\n\n${error.message}`)
    app.exit(1)
  })
}
