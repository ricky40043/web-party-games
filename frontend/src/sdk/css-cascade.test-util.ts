/** 測試用：算出某個舞台大小下，同一個選擇器最後生效的值（只比先後與 !important，不比不同選擇器的權重）。 */
export function cssAt(css: string, width: number, height: number) {
  const found: Array<{ selector: string; body: string }> = []
  const matches = (query: string) =>
    [...query.matchAll(/\((min|max)-(width|height):\s*([\d.]+)px\)/g)].every(([, bound, axis, px]) => {
      const size = axis === 'width' ? width : height
      return bound === 'min' ? size >= Number(px) : size <= Number(px)
    })
  const walk = (text: string) => {
    for (let i = 0; i < text.length; ) {
      const open = text.indexOf('{', i)
      if (open < 0) return
      let depth = 1, end = open + 1
      while (end < text.length && depth) { if (text[end] === '{') depth++; else if (text[end] === '}') depth--; end++ }
      const head = text.slice(i, open).trim(), body = text.slice(open + 1, end - 1)
      if (head.startsWith('@container')) { if (matches(head)) walk(body) }
      else if (!head.startsWith('@')) for (const selector of head.split(',')) found.push({ selector: selector.trim().replace(/\s+/g, ' '), body })
      i = end
    }
  }
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''))
  /** 依序傳入會套到同一個元素、權重相同的選擇器。 */
  return (selectors: string | string[], property: string): string | undefined => {
    let value: string | undefined, important = false
    for (const rule of found) if ([selectors].flat().includes(rule.selector)) for (const line of rule.body.split(';')) {
      const at = line.indexOf(':')
      if (at < 0 || line.slice(0, at).trim() !== property) continue
      const strong = /!important/.test(line)
      if (important && !strong) continue
      value = line.slice(at + 1).replace('!important', '').trim()
      important = strong
    }
    return value
  }
}
