// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { HIDDEN_CHARACTERS, SELECTABLE_CHARACTERS, characterEmoji } from '@/players'
import { characterPortraitUrl } from '@/sdk/party-avatar'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'
import type { GameContext, RosterPlayer } from '@/sdk/types'
import game303 from '@/games/303-two-types-online'
import game308 from '@/games/308-party-bingo'
import game314 from '@/games/314-time-bomb-topic'
import game315 from '@/games/315-rhythm-word-chain'
import game317 from '@/games/317-word-chain-arena'

const PUBLIC_ROOT = path.resolve(__dirname, '../../public')
const TARGET_GAMES = [
  { id: '303-two-types-online', game: game303 },
  { id: '308-party-bingo', game: game308 },
  { id: '314-time-bomb-topic', game: game314 },
  { id: '315-rhythm-word-chain', game: game315 },
  { id: '317-word-chain-arena', game: game317 },
] as const

function makeRoster(charIds: string[]): RosterPlayer[] {
  const colors = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']
  const hexes = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f', '#9b5de5', '#ff8c1a', '#ff70c6', '#22d3ee']
  return charIds.map((character, i) => ({
    id: `p${i + 1}`,
    name: `P${i + 1}`,
    avatar: characterEmoji(character),
    color: colors[i % colors.length],
    hex: hexes[i % hexes.length],
    character,
    emoji: characterEmoji(character),
  }))
}

function makeMockContext(gameId: string, players: RosterPlayer[], stage: HTMLElement): GameContext {
  const playerMap = new Map(players.map((p) => [p.id, p]))
  return {
    gameId,
    roundId: 'portrait-coverage-round',
    practice: true,
    stage,
    duration: 180,
    players,
    options: {},
    player: (id: string) => playerMap.get(id),
    inputTime: (input) => input.timestamp,
    now: () => 1000,
    gameTime: () => 0,
    random: () => 0.25,
    createCanvas: () => {
      const canvas = document.createElement('canvas')
      return { canvas, g: {} as CanvasRenderingContext2D, width: 1920, height: 1080 }
    },
    after: () => () => {},
    setTimeout: () => 0,
    setInterval: () => 0,
    addListener: () => {},
    requestFrame: () => 0,
    sendToPlayers: () => {},
    end: () => {},
    audio: {
      beep: () => {},
      hit: () => {},
      success: () => {},
      fail: () => {},
      tick: () => {},
      whoosh: () => {},
      countdown: () => {},
      go: () => {},
      score: () => {},
      finish: () => {},
      victory: () => {},
      startBgm: () => {},
      stopBgm: () => {},
      pauseBgm: () => {},
      resumeBgm: () => {},
      setBgmDuck: () => {},
      bgmBeat: () => null,
      getOutputNode: () => null,
    },
  }
}

function assertExistingAssetUrl(rawUrl: string, label: string) {
  expect(rawUrl, `${label} 應為本地 character-models 路徑`).toMatch(/^\/character-models\/.+\.webp$/)
  const abs = path.join(PUBLIC_ROOT, rawUrl.replace(/^\//, ''))
  expect(fs.existsSync(abs), `${label} 檔案不存在：${abs}`).toBe(true)
  expect(fs.statSync(abs).size, `${label} 檔案過小疑似空白：${abs}`).toBeGreaterThan(1000)
}

function verifyMountedImages(stage: HTMLElement, gameId: string): string[] {
  const imgs = Array.from(stage.querySelectorAll('img'))
  expect(imgs.length, `${gameId} 應渲染出至少一張角色立繪 <img>`).toBeGreaterThan(0)
  const urls: string[] = []
  for (const img of imgs) {
    const src = img.getAttribute('src') ?? ''
    assertExistingAssetUrl(src, `${gameId} img[src]`)
    urls.push(src)
    const fallback = img.getAttribute('data-fallback-src')
    if (fallback) {
      assertExistingAssetUrl(fallback, `${gameId} img[data-fallback-src]`)
      urls.push(fallback)
    }
  }
  return urls
}

describe('角色立繪完整性與 303/308/314/315/317 零 404 驗證', () => {
  it('全部 192 位角色模型（187 位可選＋5 位暫時隱藏）皆有大頭貼與全身圖', () => {
    const allIds = Object.keys(PLAYABLE_CHARACTER_MODELS)
    expect([...HIDDEN_CHARACTERS].sort()).toEqual(['anya', 'cc-sakura', 'luffy', 'tanjiro', 'usagi'])
    expect(SELECTABLE_CHARACTERS.length).toBe(187)
    expect(allIds.length).toBe(192)
    for (const id of ['bunny', 'bear', 'cat', 'frog', 'fox', 'penguin', 'panda', 'chick', 'otter', 'dino', 'owl', 'pig']) {
      expect(allIds).toContain(id)
      expect(SELECTABLE_CHARACTERS).toContain(id)
    }
    for (const id of allIds) {
      const headUrl = characterPortraitUrl(id, 'head')
      const fullUrl = characterPortraitUrl(id, 'full')
      assertExistingAssetUrl(headUrl, `${id} head`)
      assertExistingAssetUrl(fullUrl, `${id} full`)
    }
  })

  it('303、308、314、315、317 掛載所有 187 位可選角色（含原創動物 12 位與保留角色相容性）時零缺圖', async () => {
    const restoredIds = ['conan', 'anya', 'rimuru', 'luffy', 'usagi', 'tanjiro', 'cc-sakura']
    const selectable = [...SELECTABLE_CHARACTERS]
    const batches: string[][] = [
      [...restoredIds, selectable[0]].slice(0, 8),
    ]
    for (let i = 0; i < selectable.length; i += 8) {
      batches.push(selectable.slice(i, i + 8))
    }

    for (const { id, game } of TARGET_GAMES) {
      const seenChars = new Set<string>()
      let sawFullPortrait = false
      for (const batch of batches) {
        const stage = document.createElement('div')
        document.body.appendChild(stage)
        const roster = makeRoster(batch)
        const ctx = makeMockContext(id, roster, stage)
        const inst = game.create(ctx)
        try {
          await inst.initialize()
          inst.start()
          inst.update(0.1, 0.1)
          const urls = verifyMountedImages(stage, id)
          if (urls.some((u) => u.endsWith('-full.webp'))) sawFullPortrait = true
          for (const el of stage.querySelectorAll('[data-character]')) {
            const c = el.getAttribute('data-character')
            if (c) seenChars.add(c)
          }
        } finally {
          inst.destroy()
          stage.remove()
        }
      }
      for (const charId of selectable) {
        expect(seenChars.has(charId), `${id} 應覆蓋可選角色 ${charId}`).toBe(true)
      }
      expect(seenChars.has('conan'), `${id} 應覆蓋保留角色 conan`).toBe(true)
      expect(seenChars.has('anya'), `${id} 應覆蓋保留角色 anya`).toBe(true)
      expect(seenChars.has('rimuru'), `${id} 應覆蓋開放角色 rimuru`).toBe(true)
      for (const animalId of ['bunny', 'bear', 'cat', 'frog', 'fox', 'penguin', 'panda', 'chick', 'otter', 'dino', 'owl', 'pig']) {
        expect(seenChars.has(animalId), `${id} 應覆蓋原創動物 ${animalId}`).toBe(true)
      }
      if (id !== '308-party-bingo') {
        expect(sawFullPortrait, `${id} 主角聚光卡應渲染全身圖`).toBe(true)
      }
    }
  })
})
