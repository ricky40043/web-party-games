import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const css = readFileSync(join(__dirname, 'round-settlement.css'), 'utf8').replace(/\/\*[^]*?\*\//g, '')
const results = readFileSync(join(__dirname, 'RoundResults.vue'), 'utf8')
const rule = (selector: string, prop: string) => {
  let value: string | undefined
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (sel.trim() === selector) value = new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`).exec(body)?.[1] ?? value
  return value
}
const PANEL = '[data-testid="instructions-panel"]:has(> [data-testid="practice-result-inline"])'

it('試玩結果的列距只由 grid 決定，左右兩欄等高', () => {
  // Tailwind 的 space-y 權重比這份樣式高，留著會讓第二列起多 6px，1024 寬時把第 3 行說明擠掉
  expect(results).not.toMatch(/<ol[^>]*space-y/)
})

it.each([[1920, 1080], [1366, 768], [1280, 720], [1024, 576], [960, 540]])('%ix%i 試玩後三行說明與難度都看得到', (w, h) => {
  const vw = w / 100, unit = Math.min(vw, 18), u = Math.min(vw, 16)
  const eval_ = (v: string) => Number(new Function('unit', 'u', `return ${v
    .replace(/calc/g, '').replace(/max\(/g, 'Math.max(').replace(/var\(--unit\)/g, 'unit').replace(/var\(--u\)/g, 'u').replace(/px/g, '')}`)(unit, u))
  // 面板：外距 2.5%、最高 94%、內距 1.8%
  const inner = 0.94 * (h - 0.05 * w) - 2 * 0.018 * 0.95 * w - 4
  const wide = 0.96 * 0.95 * w - 2 * 0.018 * 0.95 * w
  const buttonPad = rule(`${PANEL} [data-testid="instructions-actions"] button`, 'padding-block')
  const buttonFont = rule(`${PANEL} [data-testid="instructions-actions"] button.text-xl`, 'font-size')
  const button = (buttonFont ? eval_(buttonFont) : 20) * 1.4 + 2 * (buttonPad ? eval_(buttonPad) : 12)
  const actions = 2 * 0.014 * wide + 2 + button
  // 8 人：標題 28＋間隔 8、4 列（頭像 2.8、內距 0.3×2、邊框 4）
  const extra = /<ol[^>]*space-y/.test(results) ? 6 : 0
  const practice = 1.5 * unit + 36 + 4 * (3.4 * unit + 4 + extra) + 3 * 0.35 * unit
  const badgePad = rule(`${PANEL} [data-testid="beta-round-badge"]`, 'padding-block')
  const badge = badgePad ? eval_(badgePad) * 2 + u * 1.25 * 1.2 : 28
  const line = 1.25 * 1.2 * u + 0.3 * u
  const steps = 3 * Math.max(line, 2 * u)
  const text = badge + (1.8 * 1.2 * u + 0.3 * u) + line + steps + line
  expect(text).toBeLessThanOrEqual(inner - actions - practice)
})
