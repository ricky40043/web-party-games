import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// 部署用的 Docker 前端階段也會跑測試，但只有 frontend 加上 Dockerfile 明列複製的檔案。
// PR 的 CI 有完整原始碼，少複製一個檔要到部署才會失敗，所以在這裡先擋下來。
const OUTSIDE = /['"`](?:\.\.\/)+((?:backend|docs|scripts|deploy|\.github|Dockerfile|docker-compose)[^'"`?\n]*)/g

it('測試讀到的 frontend 以外檔案，Dockerfile 都有複製', () => {
  const copied = [...readFileSync('../Dockerfile', 'utf8').split(/^FROM /m)[1]!.matchAll(/^COPY (.+) \S+$/gm)].flatMap((m) => m[1]!.split(/\s+/))
  const used = new Map<string, string>()
  for (const rel of readdirSync('src', { recursive: true }) as string[]) {
    if (!rel.endsWith('.test.ts')) continue
    for (const m of readFileSync(join('src', rel), 'utf8').matchAll(OUTSIDE)) used.set(m[1]!, rel)
  }
  expect(used.size).toBeGreaterThanOrEqual(3)
  expect([...used].filter(([file]) => !copied.some((c) => c === file || (c.endsWith('/') && file.startsWith(c)))).map(([file, test]) => `${test} 讀 ${file}，Dockerfile 沒有複製`)).toEqual([])
})
