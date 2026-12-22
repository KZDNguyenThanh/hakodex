import type { Library } from './library'
import type { Network } from './network'
import { parseChapter, parseNovel } from './parser'
import type { CheckResult, Progress } from './types'

/** Tải (hoặc cập nhật) một truyện. Chỉ tải những chương chưa có. */
export async function download(
  path: string,
  network: Network,
  library: Library,
  onProgress: (p: Progress) => void,
  signal?: AbortSignal
) {
  const novel = parseNovel(await network.page(path, signal), path)
  library.saveNovel(novel)

  const saveImage = async (url: string) => {
    if (library.hasImage(url)) return
    try {
      const image = await network.image(url, signal)
      library.saveImage(url, image.mime, image.data)
    } catch (error) {
      // Bấm dừng thì bỏ cả chương để lần sau tải lại đủ ảnh.
      signal?.throwIfAborted()
      // Ảnh hỏng không làm mất cả chương.
      console.warn((error as Error).message)
    }
  }

  const missing = library.missingChapters(path)
  const progress: Progress = { done: 0, total: missing.length, failed: 0, title: novel.title }
  onProgress({ ...progress })

  try {
    if (novel.coverUrl) await saveImage(novel.coverUrl)
    for (const chapter of missing) {
      signal?.throwIfAborted()
      try {
        const { html, images } = parseChapter(await network.page(chapter.path, signal))
        for (const url of images) await saveImage(url)
        library.saveChapter(chapter.path, html)
        progress.done++
      } catch (error) {
        signal?.throwIfAborted()
        console.warn(chapter.path, (error as Error).message)
        progress.failed++
      }
      onProgress({ ...progress })
    }
  } catch (error) {
    if (!signal?.aborted) throw error
  }
  return progress
}

/** Cập nhật mục lục mọi truyện trong thư viện, chưa tải nội dung. */
export async function checkAll(
  network: Network,
  library: Library,
  onProgress: (p: Progress) => void,
  signal?: AbortSignal
): Promise<CheckResult> {
  const novels = library.list()
  const result: CheckResult = { checked: 0, failed: 0, added: 0 }
  for (const novel of novels) {
    if (signal?.aborted) break
    onProgress({ title: novel.title, done: result.checked, failed: result.failed, total: novels.length })
    try {
      library.saveNovel(parseNovel(await network.page(novel.path, signal), novel.path))
      result.added += library.toc(novel.path).length - novel.total
      result.checked++
    } catch (error) {
      if (signal?.aborted) break
      console.warn(novel.path, (error as Error).message)
      result.failed++
    }
  }
  return result
}

/** Tải chương còn thiếu của mọi truyện. Truyện lỗi không chặn truyện sau. */
export async function downloadAll(
  network: Network,
  library: Library,
  onProgress: (p: Progress) => void,
  signal?: AbortSignal
): Promise<Progress> {
  const sum: Progress = { title: 'Thư viện', done: 0, total: 0, failed: 0 }
  for (const novel of library.list().filter((n) => n.done < n.total)) {
    if (signal?.aborted) break
    try {
      const r = await download(novel.path, network, library, onProgress, signal)
      sum.done += r.done
      sum.failed += r.failed
      sum.total += r.total
    } catch (error) {
      if (signal?.aborted) break
      console.warn(novel.path, (error as Error).message)
      sum.failed += novel.total - novel.done
      sum.total += novel.total - novel.done
    }
  }
  return sum
}
