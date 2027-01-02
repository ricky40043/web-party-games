import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitNameLine, measureApprox } from '@/sdk/draw'

const GAMES = join(__dirname)

describe('名字和分數同一行時只截名字', () => {
  it('長名字截短後，分數仍完整且不超寬', () => {
    const name = '剛睡醒的星野愛超級無敵長名字選手（Aelynn）'
    for (const width of [120, 207, 320, 410]) {
      const fit = fitNameLine(measureApprox, name, (n) => `${n} +1250`, width, 24)
      expect(fit.text).toMatch(/^剛睡醒.* \+1250$/)
      expect(measureApprox(fit.text, fit.size)).toBeLessThanOrEqual(width)
    }
    expect(fitNameLine(measureApprox, '小明', (n) => `${n} +50`, 300, 24)).toEqual({ text: '小明 +50', size: 24 })
  })

  it('沒有遊戲把「名字＋數字」整串交給 draw.text 截尾', () => {
    const bad: string[] = []
    for (const dir of readdirSync(GAMES).filter((d) => /^\d{3}-/.test(d)))
      for (const file of readdirSync(join(GAMES, dir)).filter((f) => /^(index|scene3d)\.ts$/.test(f)))
        readFileSync(join(GAMES, dir, file), 'utf8').split('\n').forEach((line, i) => {
          // 樣板字串裡名字後面還接著另一個值，而且最後一個參數是寬度上限（align, weight, maxWidth）
          if (/draw\.text\(g,\s*`[^`]*\$\{[^}`]*\bname\b[^}`]*\}[^`]*\$\{[^`]*`.*['"\w]\s*,\s*[789]00\s*,/.test(line)) bad.push(`${dir}/${file}:${i + 1} ${line.trim().slice(0, 150)}`)
        })
    expect(bad).toEqual([])
  })
})
