import { useState } from 'react'

/** Ảnh trong database, xem hako-img ở main. */
export const imageUrl = (url: string) => `hako-img://image/?u=${encodeURIComponent(url)}`

/** State nhớ qua lần mở sau. */
export function useSetting<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '') as T
    } catch {
      return initial
    }
  })
  const save = (next: T) => {
    localStorage.setItem(key, JSON.stringify(next))
    setValue(next)
  }
  return [value, save] as const
}
