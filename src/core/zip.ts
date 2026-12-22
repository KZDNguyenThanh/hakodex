import { open } from 'node:fs/promises'
import { promisify } from 'node:util'
import { crc32, deflateRaw } from 'node:zlib'

const deflate = promisify(deflateRaw)
const LIMIT = 0xffffffff

export interface ZipEntry { name: string; data: Uint8Array | string; store?: boolean }

/** Ghi file ZIP lần lượt từng mục để không giữ hết ảnh trong bộ nhớ. */
export async function writeZip(file: string, entries: Iterable<ZipEntry>) {
  const out = await open(file, 'w')
  try {
    const central: Buffer[] = []
    let offset = 0
    const write = async (b: Uint8Array) => { await out.writeFile(b); offset += b.length }

    for (const entry of entries) {
      const name = Buffer.from(entry.name, 'utf8')
      const raw = typeof entry.data === 'string' ? Buffer.from(entry.data, 'utf8') : entry.data
      const body = entry.store ? raw : await deflate(raw)
      // Phần chung của local header và central directory.
      const meta = Buffer.alloc(26)
      meta.writeUInt16LE(20, 0)
      meta.writeUInt16LE(0x0800, 2) // tên file UTF-8
      meta.writeUInt16LE(entry.store ? 0 : 8, 4)
      meta.writeUInt16LE(0x0021, 8) // ngày 1/1/1980
      meta.writeUInt32LE(crc32(raw), 10)
      meta.writeUInt32LE(body.length, 14)
      meta.writeUInt32LE(raw.length, 18)
      meta.writeUInt16LE(name.length, 22)

      const head = Buffer.alloc(46)
      head.writeUInt32LE(0x02014b50, 0)
      head.writeUInt16LE(20, 4)
      meta.copy(head, 6)
      head.writeUInt32LE(offset, 42)
      central.push(head, name)

      await write(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), meta, name]))
      await write(body)
      if (offset > LIMIT) throw new Error('File quá lớn (trên 4 GB), hãy xuất từng tập')
    }

    const start = offset
    const directory = Buffer.concat(central)
    await write(directory)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(central.length / 2, 8)
    end.writeUInt16LE(central.length / 2, 10)
    end.writeUInt32LE(directory.length, 12)
    end.writeUInt32LE(start, 16)
    await write(end)
  } finally {
    await out.close()
  }
}
