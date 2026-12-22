import { DOMAINS } from './parser'

export type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>

export interface NetworkOptions {
  /** Khoảng cách tối thiểu giữa hai request (ms). */
  delay?: number
  backoff?: number
  timeout?: number
}

/** Chờ, nhưng báo lỗi ngay nếu người dùng bấm dừng. */
function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const stop = () => { clearTimeout(timer); reject(signal!.reason) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve() }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })
}

export class Network {
  private next = 0
  constructor(private fetch: Fetch, private options: NetworkOptions = {}) {}

  private async throttle(signal?: AbortSignal) {
    const now = Date.now()
    const at = Math.max(now, this.next)
    this.next = at + (this.options.delay ?? 2000)
    if (at > now) await sleep(at - now, signal)
  }

  private async request(url: string, attempts: number, signal?: AbortSignal): Promise<Response> {
    const backoff = this.options.backoff ?? 5000
    let failure: Error = new Error('Không tải được')
    for (let i = 0; i < attempts; i++) {
      await this.throttle(signal)
      signal?.throwIfAborted()
      const timeout = AbortSignal.timeout(this.options.timeout ?? 30000)
      try {
        const res = await this.fetch(url, {
          headers: { Referer: `https://${DOMAINS[0]}/` },
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout
        })
        if (res.ok) return res
        failure = new Error(`HTTP ${res.status}: ${url}`)
        if (res.status === 404) break
      } catch (error) {
        signal?.throwIfAborted()
        failure = error as Error
      }
      if (i < attempts - 1) await sleep(backoff * 2 ** i, signal)
    }
    throw failure
  }

  /** Tải trang Hako, lần lượt thử các domain. */
  async page(path: string, signal?: AbortSignal): Promise<string> {
    let failure: unknown
    for (const domain of DOMAINS) {
      try {
        return await (await this.request(`https://${domain}${path}`, 3, signal)).text()
      } catch (error) {
        signal?.throwIfAborted()
        failure = error
      }
    }
    throw failure
  }

  async image(url: string, signal?: AbortSignal): Promise<{ mime: string; data: Uint8Array }> {
    const host = new URL(url).hostname
    // Link ảnh do người đăng truyện chèn vào: không cho trỏ vào mạng nội bộ.
    if (host === 'localhost' || /^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) {
      throw new Error(`Bỏ qua ảnh từ địa chỉ không hợp lệ: ${host}`)
    }
    const res = await this.request(url, 2, signal)
    const mime = res.headers.get('content-type') ?? ''
    if (!mime.startsWith('image/')) throw new Error(`Không phải ảnh: ${url}`)
    return { mime, data: new Uint8Array(await res.arrayBuffer()) }
  }
}
