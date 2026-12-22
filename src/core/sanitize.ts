import { HTMLElement, Node, NodeType, parse } from 'node-html-parser'

const ALLOWED = new Set(['p', 'br', 'em', 'i', 'strong', 'b', 'u', 's', 'sup', 'sub', 'hr', 'h3', 'h4', 'blockquote'])
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'noscript', 'template'])

const escape = (s: string) =>
  s.replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Chỉ giữ thẻ định dạng cơ bản, bỏ mọi thuộc tính. Ảnh giữ lại src http(s). */
export function sanitize(html: string): { html: string; images: string[] } {
  const images: string[] = []
  const walk = (node: Node): string => {
    if (node.nodeType === NodeType.TEXT_NODE) return escape(node.rawText)
    if (node.nodeType !== NodeType.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.rawTagName?.toLowerCase() ?? ''
    if (DROPPED.has(tag) || el.getAttribute('target') === '__blank') return ''
    if (tag === 'img') {
      let src = el.getAttribute('src') ?? ''
      if (src.startsWith('//')) src = 'https:' + src
      if (!/^https?:\/\//i.test(src)) return ''
      images.push(src)
      return `<img src="${escape(src)}">`
    }
    const inner = el.childNodes.map(walk).join('')
    if (!ALLOWED.has(tag)) return inner
    return tag === 'br' || tag === 'hr' ? `<${tag}>` : `<${tag}>${inner}</${tag}>`
  }
  return { html: walk(parse(html)), images }
}
