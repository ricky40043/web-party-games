import { describe, expect, it, vi } from 'vitest'
import { catalog } from '@/catalog'
import type { GameContext } from '@/sdk'
import { instructionsFor } from '@/sdk/instructions'
import { loadGame } from './registry'
import { TowerSmashLogic } from './113-tower-smash/logic'

const entry = (number: number) => catalog.find(game => game.number === number)!
const cases: [number, string, (value: number) => string][] = [
  [129, 'buildPresses', n => '連按 ' + n + ' 次'],
  [137, 'reloadMs', n => '等待 ' + n/1000 + ' 秒'],
  [166, 'powerSeconds', n => '巨大化 ' + n + ' 秒'],
  [193, 'cannonCooldownMs', n => '巨砲冷卻 ' + n/1000 + ' 秒'],
  [274, 'finishDistance', n => '先到 ' + n + ' 米'],
  [229, 'stunMs', n => '暈眩 ' + n/1000 + ' 秒'],
  [247, 'ammoCapacity', n => '每人 ' + n + ' 鏢'],
  [249, 'perZone', n => '送回 ' + n*3 + ' 枚'],
  [1, 'finishSteps', n => '先跑完 ' + n + ' 步'],
  [2, 'rounds', n => '共 ' + n + ' 輪'],
  [2, 'windowMs', n => '在 ' + n/1000 + ' 秒內'],
  [6, 'energyPerTurn', n => '每圈發 ' + n + ' kJ'],
  [25, 'sequenceLength', n => '從 ' + n + ' 個開始'],
  [29, 'darts', n => '每人 ' + n + ' 鏢'],
  [30, 'shots', n => '共 ' + n + ' 發'],
  [32, 'fusePercent', n => '引信 ' + 8*n/100 + '～' + 15*n/100 + ' 秒'],
  [44, 'bombPenalty', n => n ? '扣 ' + n + ' 分' : '不扣分'],
  [53, 'questionCount', n => '共 ' + n + ' 題'],
  [194, 'goal', n => '先得 ' + n + ' 分'],
  [197, 'startingHealth', n => '中彈 ' + n + ' 次'],
  [218, 'rounds', n => '共 ' + n + ' 輪'],
  [244, 'rounds', n => '共 ' + n + ' 輪'],
  [18, 'comboAt', n => '第 ' + (n + 1) + ' 拍起多 10%'],
  [206, 'finishDistance', n => '滑到 ' + n + ' 公尺'],
  [208, 'warningMs', n => '果實在 ' + n / 1000 + ' 秒後落下'],
  [212, 'syncMs', n => '在 ' + n / 1000 + ' 秒內'],
  [222, 'goal', n => '先完成 ' + n + ' 對'],
  [226, 'goal', n => '先到 ' + n + ' 步'],
  [231, 'ammoCapacity', n => '最多帶 ' + n + ' 個'],
  [238, 'startingHealth', n => '每人 ' + n + ' 節'],
  [240, 'rounds', n => '共 ' + n + ' 輪'],
  [268, 'penalty', n => n ? '扣 ' + n + ' 枚' : '不扣金幣'],
  [12, 'rounds', n => '共 ' + n + ' 輪'],
  [14, 'dropRecoveryMs', n => '等 ' + n / 1000 + ' 秒'],
  [19, 'comboAt', n => '第 ' + (n + 1) + ' 拍起多 10%'],
  [20, 'rounds', n => '共 ' + n + ' 輪'],
  [28, 'shotCooldownMs', n => '等 ' + n / 1000 + ' 秒'],
  [33, 'comboAt', n => '第 ' + (n + 1) + ' 拍起多 10%'],
  [34, 'comboAt', n => '第 ' + n + ' 拍起多 1 分'],
  [35, 'wrongPenalty', n => n ? '扣 ' + n + ' 分' : '不扣分'],
  [36, 'wrongPenalty', n => n ? '扣 ' + n + ' 分' : '不扣分'],
  [40, 'meteorPoints', n => '流星得 ' + n + ' 分'],
  [64, 'armSpeed', n => n === 65 ? '起步慢' : n === 85 ? '起步適中' : '起步快'],
  [78, 'maxJumps', n => '落地前最多跳 ' + n + ' 次'],
  [80, 'stompPoints', n => '踩頭得 ' + n + ' 分，落地前連踩不同人得 ' + (n + 15) + ' 分'],
  [113, 'hitsPerSegment', n => '敲 ' + n + ' 下打掉一節'],
  [114, 'headPoints', n => '頭部 ' + n + ' 分'],
  [117, 'turnSeconds', n => '摸完第一下，還有 ' + n + ' 秒'],
  [119, 'finish', n => n + ' 公尺'],
  [280, 'rotationPercent', n => '轉速 ' + n + '%'],
  [285, 'startingHealth', n => '每人 ' + n + ' 條命'],
]

describe('本局說明', () => {
  it.each(cases)('%i 逐一核對 %s，換局不能污染快取', async (number, key, expected) => {
    const meta = entry(number)
    const game = await loadGame(meta.gameId)
    const option = meta.options!.find(o => o.key === key)!
    const original = [...game.instructions]
    for (const value of option.values) {
      const options = Object.freeze({ [key]: value })
      const lines = instructionsFor(game, options)
      expect(lines).toHaveLength(original.length)
      expect(lines.join('')).toContain(expected(value))
      expect(lines.join('')).not.toMatch(/undefined|NaN/)
    }
    expect(instructionsFor(game, {}).join('')).toContain(expected(option.default))
    expect(instructionsFor(game)).toEqual(original)
    expect((await loadGame(meta.gameId)).instructions).toEqual(original)
  })

  // 只保留和本局設定無關的數字，例如 117 首摸前的 3 秒與 113 的 8 節。
  const fixedNumbers: Record<number, string[]> = {
    222: ['90','0.35'], 231: ['30'],
    129: ['60'], 137: ['60'], 166: ['60'],
    247: ['0.4'], 1: ['3'], 2: ['0','5','3','1'], 6: ['3','25','3'], 25: ['3','4','1'],
    29: ['3','3','50','25','20','15','10','5','0'], 30: ['100','0.5','0'],
    44: ['3','3','1'], 53: ['3','1','2','1','2','90','10','100','80','65'], 244: ['3'],
    18: ['300','200','100'], 208: ['30'], 212: ['30'],
    12: ['0', '3', '2', '1'], 14: ['1', '0.5'], 19: ['300', '200', '100'],
    20: ['3', '2', '1', '1'], 28: ['3', '2', '5'], 33: ['300', '200', '100'],
    36: ['4', '500'], 40: ['0.6', '1'], 64: ['0.85', '25', '10'],
    78: ['15', '35', '60'], 80: ['1', '1.6'], 113: ['8'], 114: ['1'],
    117: ['3', '1'], 280: ['10'],
  }

  it.each(cases)('%i 手機靜態說明不預填可變數字（%s）', async (number, key) => {
    const game = await loadGame(entry(number).gameId)
    const allowed = fixedNumbers[number] ?? []
    expect(game.instructions.join(' ').match(/\d+(?:\.\d+)?/g) ?? []).toEqual(allowed)
    expect(instructionsFor(game, undefined)).toEqual(game.instructions)
    expect(instructionsFor(game, null)).toEqual(game.instructions)
    expect(game.instructionsForOptions?.({})).toEqual(game.instructions)
    expect(game.meta.options?.some(o => o.key === key)).toBe(true)
  })

  it('019 連玩只改曲目時，連擊門檻回到目錄預設', async () => {
    const game = await loadGame(entry(19).gameId)
    expect(instructionsFor(game, { comboAt: 5 }).join('')).toContain('第 6 拍起多 10%')
    expect(instructionsFor(game, { musicTrack: 20 }).join('')).toContain('第 11 拍起多 10%')
  })

  it('未載入時不顯示，原有固定說明不受影響', async () => {
    expect(instructionsFor(null)).toEqual([])
    const sprint = await loadGame(entry(1).gameId)
    expect(instructionsFor(sprint, {rounds: 2})).toEqual(instructionsFor(sprint, {}))
    const game = await loadGame(entry(3).gameId)
    expect(instructionsFor(game, {rounds: 2})).toEqual(game.instructions)
  })

  it.each([
    [14, '總分最高'], [35, '斷連擊'], [36, '斷連擊'], [36, '散掉'],
    [64, '多 10 分'], [117, '3 秒'], [280, '每 10 秒'], [280, '並列'],
    [285, '剩下的命最多'],
  ] as const)('%i 選項尚未送到也會說明%s', async (number, text) => {
    expect(instructionsFor(await loadGame(entry(number).gameId)).join('')).toContain(text)
  })

  it.each([78, 80, 113])('%i 手機開局提示用本局數字', async number => {
    const game = await loadGame(entry(number).gameId)
    const sendToPlayers = vi.fn()
    const stage = game.create({
      players: [{id:'a'}], audio: {go: vi.fn(), startBgm: vi.fn()}, sendToPlayers,
    } as unknown as GameContext)
    Object.assign(stage, {
      logic: number === 113 ? new TowerSmashLogic(['a'], 25, 3) : {maxJumps: 1, stompPoints: 15},
      engine: {camera: {position: {copy: vi.fn()}, lookAt: vi.fn()}}, arena: {},
    })
    stage.start()
    const message = sendToPlayers.mock.calls[0][0]
    if (number === 78) expect(message.prompt).toContain('最多跳 1 次')
    if (number === 80) expect(message.prompt).toContain('+30')
    if (number === 113) expect(message.score).toBe('0 / 24 擊')
  })
})

it.each([65,80,101])('274 只在會遇到機械魚的 %i 米賽道提示', async finishDistance => {
  const game = await loadGame(entry(274).gameId)
  expect(instructionsFor(game,{finishDistance}).join('').includes('機械魚')).toBe(finishDistance>88)
})

it.each([0,1])('269、270 隊伍 %i 依對場方向回擊和強射', async side => {
  const ids = ['a','b','c','d']
  const direction = side===0 ? -1 : 1
  const volley = new (await import('./269-three-touch-volley/logic')).Logic(ids,()=>.4,60)
  const player = volley.members[side][0]
  const {x,z} = volley.players[player]
  Object.assign(volley.ball,{x,z,toZ:z,end:2})
  volley.axis(player,0,direction)
  expect(volley.press(player,1.8)).toBe(true)
  expect(Math.sign(volley.ball.toZ)).toBe(direction)
  const hockey = new (await import('./270-goalie-ice-hockey/logic')).Logic(ids,()=>.4,60)
  const shooter = hockey.members[side][0]
  hockey.owner = shooter
  hockey.axis(shooter,0,direction)
  expect(hockey.press(shooter,1)).toBe(true)
  expect(hockey.puck.vz).toBe(direction*hockey.shotPower)
  for (const n of [269,270]) {
    const prompt = instructionsFor(await loadGame(entry(n).gameId)).join('')
    expect(prompt).toContain('朝對方')
    expect(prompt).not.toContain('上推')
  }
})

it('132、134 選項標明實際調整的階段與碰撞類別', () => {
  expect(entry(132).options?.find(o=>o.key==='sinkMs')?.label).toContain('下沉階段')
  expect(entry(134).options?.find(o=>o.key==='collisionMs')?.label).toContain('車輛互撞')
})

it('155 說明只有同一軌道的隊員會暈眩', async () => {
  const text = instructionsFor(await loadGame(entry(155).gameId)).join('')
  expect(text).toContain('同一軌道')
  expect(text).not.toContain('附近隊員')
})
