import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { cueFrame, GpuPacer, liveFrame } from './gpu-pacer'

/** 模擬顯示卡：每張要畫 cost 毫秒，一張接一張排隊；關閉畫面要等整排畫完 */
function setup(cost: number, tick = 16) {
  let now = 0, freeAt = 0
  const syncs = new Map<object, number>()
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3,
    isContextLost: () => false, flush() {},
    fenceSync() { freeAt = Math.max(now, freeAt) + cost; const s = {}; syncs.set(s, freeAt); return s },
    getSyncParameter: (s: object) => (syncs.get(s)! <= now ? 3 : 0),
    deleteSync: (s: object) => syncs.delete(s),
  } as unknown as WebGL2RenderingContext
  const pacer = new GpuPacer(gl, () => now)
  let drawn = 0, maxBacklog = 0
  const run = (ms: number, loop = liveFrame) => {
    for (const end = now + ms; now < end; now += tick) {
      loop(() => { if (!pacer.shouldSkip()) { drawn++; pacer.submitted() } })
      maxBacklog = Math.max(maxBacklog, freeAt - now)
    }
  }
  return { run, pacer, syncs, get drawn() { return drawn }, get backlog() { return Math.max(0, freeAt - now) }, get maxBacklog() { return maxBacklog } }
}

describe('顯示卡落後時不再累積畫面', () => {
  it('畫一張要 1 秒：排隊的工作不會越積越多，結束時只需等一張左右', () => {
    const g = setup(1000)
    g.run(20_000)
    expect(g.maxBacklog).toBeLessThanOrEqual(5000)
    expect(g.backlog).toBeLessThanOrEqual(1100)
    expect(g.drawn).toBeGreaterThanOrEqual(18) // 有多少能力就畫多少，不會停住
  })

  it.each([[4, 16], [12, 16], [15, 16], [6, 8], [30, 33]])('跟得上的電腦（每張 %i 毫秒、每格 %i 毫秒）一張都不跳過', (cost, tick) => {
    const g = setup(cost, tick)
    g.run(5000)
    expect(g.drawn).toBe(Math.ceil(5000 / tick))
  })

  it('一次短暫卡頓後會恢復每格都畫', () => {
    const g = setup(5)
    g.run(500)
    ;(g.pacer as unknown as { slow: boolean }).slow = true
    g.run(64)
    const before = g.drawn
    g.run(1600)
    expect(g.drawn - before).toBe(100)
  })

  it('不是遊戲迴圈（測試、封面擷取連續推進）時每格都畫', () => {
    const g = setup(1000)
    g.run(1600, run => run())
    expect(g.drawn).toBe(100)
  })

  it('新提示出現的那一格不跳過，就算每格都有新提示也不會累積', () => {
    const g = setup(1000)
    g.run(3200)
    const before = g.drawn
    cueFrame()
    g.run(16)
    expect(g.drawn).toBe(before + 1)
    g.run(10_000, run => { cueFrame(); liveFrame(run) })
    expect(g.maxBacklog).toBeLessThanOrEqual(5000)
    expect(g.backlog).toBeLessThanOrEqual(2000)
  })

  it('同一格問兩次答案相同；關閉後清掉追蹤', () => {
    const g = setup(1000)
    g.run(160)
    liveFrame(() => expect(g.pacer.shouldSkip()).toBe(g.pacer.shouldSkip()))
    expect(g.syncs.size).toBeGreaterThan(0)
    g.pacer.dispose()
    expect(g.syncs.size).toBe(0)
  })

  it('使用共用引擎的遊戲不直接呼叫 renderer.render，落後時才跳得過', () => {
    const dir = path.resolve(__dirname, '../games')
    const direct = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(f => /\.ts$/.test(f) && !/\.test\./.test(f)
      && /engine\.renderer[?!]?\.render\(/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(direct).toEqual([])
  })
})
