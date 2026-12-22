import { contextBridge, ipcRenderer } from 'electron'
import type { ChapterContent, CheckResult, EpubMode, NovelRow, Position, Progress, TocRow } from '../core/types'

/** Gọi main, bỏ tiền tố kỹ thuật Electron thêm vào thông báo lỗi. */
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return await ipcRenderer.invoke(channel, ...args)
  } catch (error) {
    throw new Error((error as Error).message.replace(/^Error invoking remote method '\w+': (\w*Error: )?/, ''))
  }
}

const api = {
  info: () => call<{ version: string; output: string }>('info'),
  list: () => call<NovelRow[]>('list'),
  toc: (novel: string) => call<TocRow[]>('toc', novel),
  chapter: (path: string) => call<ChapterContent | undefined>('chapter', path),
  position: (novel: string) => call<Position | undefined>('position', novel),
  savePosition: (novel: string, p: Position) => call<void>('savePosition', novel, p),
  download: (url: string) => call<Progress>('download', url),
  checkAll: () => call<CheckResult>('checkAll'),
  downloadAll: () => call<Progress>('downloadAll'),
  exportEpub: (novel: string, mode: EpubMode) => call<string[]>('exportEpub', novel, mode),
  openOutput: () => call<string>('openOutput'),
  cancel: () => call<void>('cancel'),
  onProgress(listener: (p: Progress) => void) {
    const handler = (_: unknown, p: Progress) => listener(p)
    ipcRenderer.on('progress', handler)
    return () => { ipcRenderer.removeListener('progress', handler) }
  }
}
export type Api = typeof api
contextBridge.exposeInMainWorld('hakodex', api)
