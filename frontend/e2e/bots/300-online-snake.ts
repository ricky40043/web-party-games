import { roundOver, sleep, tap, type Bot } from '../helpers'

type SnakeSnapshot = {
  grid: number
  foods: [number, number][]
  snakes: { alive: boolean; dir: string; body: [number, number][] }[]
}

const DIRS = [
  { id: 'up', dir: 'UP', dx: 0, dy: -1, opp: 'DOWN' },
  { id: 'down', dir: 'DOWN', dx: 0, dy: 1, opp: 'UP' },
  { id: 'left', dir: 'LEFT', dx: -1, dy: 0, opp: 'RIGHT' },
  { id: 'right', dir: 'RIGHT', dx: 1, dy: 0, opp: 'LEFT' },
] as const

/** 多人貪食蛇：讀取主畫面棋盤快照，避開牆壁與蛇身並主動追食物 */
const bot: Bot = async (page, index, host) => {
  const canvas = host.locator('[data-testid="game-layer"] canvas[data-snake-state]').first()
  while (!(await roundOver(page))) {
    const raw = await canvas.getAttribute('data-snake-state', { timeout: 1000 }).catch(() => null)
    const st = raw ? (JSON.parse(raw) as SnakeSnapshot) : null
    const me = st?.snakes[index]
    if (!st || !me || !me.alive || me.body.length === 0) {
      await sleep(140)
      continue
    }

    const [hx, hy] = me.body[0]!
    const occupied = new Set<string>()
    for (const s of st.snakes) {
      if (!s.alive) continue
      for (let i = 0; i < s.body.length - 1; i++) {
        occupied.add(`${s.body[i]![0]},${s.body[i]![1]}`)
      }
    }

    const candidates = DIRS.filter((d) => d.opp !== me.dir)
      .map((d) => {
        const nx = hx + d.dx
        const ny = hy + d.dy
        const safe = nx >= 0 && nx < st.grid && ny >= 0 && ny < st.grid && !occupied.has(`${nx},${ny}`)
        let score = safe ? 1000 : -1000
        if (safe) {
          // 預看一步是否有出路，避免走進死胡同
          let exits = 0
          for (const d2 of DIRS) {
            const x2 = nx + d2.dx
            const y2 = ny + d2.dy
            if (x2 >= 0 && x2 < st.grid && y2 >= 0 && y2 < st.grid && !occupied.has(`${x2},${y2}`)) exits++
          }
          score += exits * 40
          // 離中心與最近食物距離
          if (st.foods.length > 0) {
            let bestDist = 999
            for (const [fx, fy] of st.foods) {
              const dist = Math.abs(fx - nx) + Math.abs(fy - ny)
              if (dist < bestDist) bestDist = dist
            }
            score -= bestDist * 6
          }
          // 輕微偏好保持目前方向，減少抖動
          if (d.dir === me.dir) score += 8
        }
        return { d, score }
      })
      .sort((a, b) => b.score - a.score)

    const best = candidates[0]?.d
    if (best && best.dir !== me.dir) {
      await tap(page, `btn-${best.id}`).catch(() => {})
    }
    await sleep(95)
  }
}

export default bot
