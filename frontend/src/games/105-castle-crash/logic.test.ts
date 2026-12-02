import { describe, expect, it } from 'vitest'
import {
  BOMB_DAMAGE,
  BOSS_Y,
  CastleCrashLogic,
  DASH_COOLDOWN,
  KEY_SCORE,
  RAM_BASE_DAMAGE,
  RAM_ZONE,
  STAGE_TRANSITION_SEC,
  STUN_DURATION,
  VICTORY_BONUS,
  comboMultiplier,
  scaleBossMaxHp,
  scaleGateMaxHp,
  scaleKeyTarget,
} from './logic'

function seeded(seed = 42) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('105-castle-crash logic', () => {
  it('依人數正確縮放三階段血量與目標數', () => {
    expect(scaleGateMaxHp(2)).toBe(270)
    expect(scaleGateMaxHp(8)).toBe(720)
    expect(scaleKeyTarget(2)).toBe(10)
    expect(scaleKeyTarget(8)).toBe(22)
    expect(scaleBossMaxHp(2)).toBe(380)
    expect(scaleBossMaxHp(8)).toBe(980)

    expect(comboMultiplier(1)).toBe(1)
    expect(comboMultiplier(2)).toBe(1.5)
    expect(comboMultiplier(3)).toBe(2.2)
    expect(comboMultiplier(5)).toBe(2.2)
  })

  it('階段 1：在攻城槌區域內才可撞門，且 0.4 秒合擊窗口觸發 ×1 / ×1.5 / ×2.2', () => {
    const logic = new CastleCrashLogic(['p1', 'p2', 'p3'], 120, seeded(1))
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!
    const p3 = logic.players.get('p3')!

    // 預設在攻城槌區外，按動作無效
    p1.body.x = 300
    p1.body.y = 580
    expect(logic.triggerAction('p1', 1).kind).toBe('none')

    // 三人移進攻城槌區
    p1.body.x = RAM_ZONE.x + 120
    p1.body.y = RAM_ZONE.y + 120
    p2.body.x = RAM_ZONE.x + 180
    p2.body.y = RAM_ZONE.y + 140
    p3.body.x = RAM_ZONE.x + 220
    p3.body.y = RAM_ZONE.y + 160

    // 第 1 人按：×1
    const r1 = logic.triggerAction('p1', 2.0)
    expect(r1.kind).toBe('ram')
    expect(r1.ram?.mult).toBe(1)
    expect(r1.ram?.damage).toBe(RAM_BASE_DAMAGE)

    // 0.15 秒後第 2 人按：×1.5
    const r2 = logic.triggerAction('p2', 2.15)
    expect(r2.kind).toBe('ram')
    expect(r2.ram?.comboCount).toBe(2)
    expect(r2.ram?.mult).toBe(1.5)
    expect(r2.ram?.damage).toBe(Math.round(RAM_BASE_DAMAGE * 1.5))

    // 再過 0.15 秒第 3 人按（距 p1 僅 0.3 秒）：×2.2
    const r3 = logic.triggerAction('p3', 2.3)
    expect(r3.kind).toBe('ram')
    expect(r3.ram?.comboCount).toBe(3)
    expect(r3.ram?.mult).toBe(2.2)
    expect(r3.ram?.damage).toBe(Math.round(RAM_BASE_DAMAGE * 2.2))

    // 冷卻中不可重複按
    expect(logic.triggerAction('p1', 2.4).kind).toBe('none')

    // 總傷害與個人貢獻吻合
    const totalDmg = (r1.ram?.damage ?? 0) + (r2.ram?.damage ?? 0) + (r3.ram?.damage ?? 0)
    expect(logic.gateHp).toBe(logic.gateMaxHp - totalDmg)
    expect(p1.score).toBe(r1.ram?.damage)
    expect(p2.score).toBe(r2.ram?.damage)
    expect(p3.score).toBe(r3.ram?.damage)
  })

  it('階段 1：滾油/落石紅圈落地造成暈眩 1.2 秒，城門破門後進階段 2', () => {
    const logic = new CastleCrashLogic(['p1', 'p2'], 120, seeded(2))
    const p1 = logic.players.get('p1')!
    p1.invulnLeft = 0
    p1.body.x = RAM_ZONE.x + 150
    p1.body.y = RAM_ZONE.y + 150

    // 放入一個即將落地的紅圈在 p1 腳下
    logic.hazards.push({
      id: 99,
      x: p1.body.x,
      y: p1.body.y,
      r: 85,
      elapsed: 1.2,
      warnDuration: 1.25,
      kind: 'rock',
    })

    const ev = logic.step(0.1, 1.0)
    expect(ev.hazardImpacts.length).toBe(1)
    expect(ev.hazardImpacts[0].hitPlayerIds).toContain('p1')
    expect(p1.stunLeft).toBeCloseTo(STUN_DURATION, 2)
    // 暈眩期間無法撞門
    expect(logic.triggerAction('p1', 1.1).kind).toBe('none')

    // 讓 p2 破門
    const p2 = logic.players.get('p2')!
    p2.body.x = RAM_ZONE.x + 160
    p2.body.y = RAM_ZONE.y + 150
    logic.gateHp = 15
    const hit = logic.triggerAction('p2', 1.2)
    expect(hit.kind).toBe('ram')
    expect(hit.stageCleared).toBe(1)
    expect(logic.stage).toBe(2)
    expect(logic.transitionLeft).toBeCloseTo(STAGE_TRANSITION_SEC, 2)
  })

  it('階段 2：撿鑰匙加分、衝刺閃箭與收集齊全進階段 3', () => {
    const logic = new CastleCrashLogic(['p1', 'p2'], 120, seeded(3))
    // 直接破門進階段 2 並走完轉場
    const p1 = logic.players.get('p1')!
    p1.body.x = RAM_ZONE.x + 150
    p1.body.y = RAM_ZONE.y + 150
    logic.gateHp = 10
    logic.triggerAction('p1', 1.0)
    for (let i = 0; i < 20; i++) logic.step(0.1, 1.0 + (i + 1) * 0.1)
    expect(logic.stage).toBe(2)
    expect(logic.transitionLeft).toBe(0)

    // 測試衝刺無敵穿過弓箭
    p1.invulnLeft = 0
    const dash = logic.triggerAction('p1', 4.0)
    expect(dash.kind).toBe('dash')
    expect(p1.actionCd).toBeCloseTo(DASH_COOLDOWN, 2)
    logic.arrows.push({ id: 500, x: p1.body.x, y: p1.body.y, vx: -500, length: 76 })
    const evDash = logic.step(0.05, 4.05)
    expect(evDash.arrowHits.length).toBe(0)
    expect(p1.stunLeft).toBe(0)

    // 非衝刺且無無敵時被箭射中會暈眩
    const p2 = logic.players.get('p2')!
    p2.invulnLeft = 0
    p2.dashLeft = 0
    logic.arrows.push({ id: 501, x: p2.body.x + 10, y: p2.body.y, vx: -500, length: 76 })
    const evHit = logic.step(0.02, 4.1)
    expect(evHit.arrowHits.some((h) => h.playerId === 'p2')).toBe(true)
    expect(p2.stunLeft).toBeCloseTo(STUN_DURATION, 2)

    // 撿最後一把鑰匙通關進階段 3
    logic.keysCollected = logic.keysTarget - 1
    logic.keys = [{ id: 600, x: p1.body.x, y: p1.body.y, r: 26, bobPhase: 0 }]
    const prevScore = p1.score
    const evKey = logic.step(0.02, 4.2)
    expect(evKey.keyPickups.length).toBe(1)
    expect(p1.score).toBe(prevScore + KEY_SCORE)
    expect(evKey.stageCleared).toBe(2)
    expect(logic.stage).toBe(3)
  })

  it('階段 3：踢炸彈擊倒暗影魔王，全員獲得 +150 通關獎勵並結束遊戲', () => {
    const logic = new CastleCrashLogic(['p1', 'p2'], 120, seeded(4))
    // 推進到階段 3
    const p1 = logic.players.get('p1')!
    p1.body.x = RAM_ZONE.x + 150
    p1.body.y = RAM_ZONE.y + 150
    logic.gateHp = 10
    logic.triggerAction('p1', 1.0)
    for (let i = 0; i < 20; i++) logic.step(0.1, 1.0 + (i + 1) * 0.1)

    logic.keysCollected = logic.keysTarget - 1
    logic.keys = [{ id: 601, x: p1.body.x, y: p1.body.y, r: 26, bobPhase: 0 }]
    logic.step(0.05, 4.0)
    for (let i = 0; i < 20; i++) logic.step(0.1, 4.0 + (i + 1) * 0.1)
    expect(logic.stage).toBe(3)
    expect(logic.transitionLeft).toBe(0)

    // 壓低魔王血量到一顆炸彈即可擊殺
    logic.bossHp = BOMB_DAMAGE
    logic.bossX = 960
    p1.body.x = 960
    p1.body.y = 650
    logic.bombs = [
      {
        id: 700,
        x: 960,
        y: 620,
        vx: 0,
        vy: 0,
        r: 28,
        state: 'idle',
        fuseLeft: 6,
      },
    ]

    const kick = logic.triggerAction('p1', 7.0)
    expect(kick.kind).toBe('kick')

    // 推進炸彈飛向魔王直到命中
    let won = false
    for (let i = 0; i < 20; i++) {
      const ev = logic.step(0.05, 7.0 + (i + 1) * 0.05)
      if (ev.victory) {
        won = true
        break
      }
    }
    expect(won).toBe(true)
    expect(logic.victory).toBe(true)
    expect(logic.bossHp).toBe(0)
    expect(logic.isOver(8.0)).toBe(true)

    const result = logic.getResult(8.0)
    expect(result).not.toBeNull()
    // p1：破門(22) + 鑰匙(30) + 踢彈(55) + 勝利獎勵(150) = 257
    expect(result!.scores.p1).toBe(RAM_BASE_DAMAGE + KEY_SCORE + BOMB_DAMAGE + VICTORY_BONUS)
    // p2 未造成傷害但合作通關一樣拿到 +150 獎勵
    expect(result!.scores.p2).toBe(VICTORY_BONUS)
    expect(result!.details.p1).toContain('🏆')
  })

  it('斷線歸零搖桿與時間到未全通時依累計貢獻結算（支援同分）', () => {
    const logic = new CastleCrashLogic(['p1', 'p2'], 120, seeded(5))
    logic.setStick('p1', 1, 0)
    logic.setDisconnected('p1', true)
    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })

    // 遊戲未結束時 getResult 回傳 null
    expect(logic.getResult(60)).toBeNull()

    // 重連後可恢復控制
    logic.setDisconnected('p1', false)
    logic.setStick('p1', 0.5, 0.5)
    expect(logic.stick.get('p1').x).toBeGreaterThan(0)

    // 時間到未全通：不給 +150 獎勵，兩人同分 0
    logic.step(0.05, 120)
    const res = logic.getResult(120)
    expect(res).not.toBeNull()
    expect(logic.victory).toBe(false)
    expect(res!.scores).toEqual({ p1: 0, p2: 0 })
    expect(res!.details.p1).not.toContain('🏆')
  })

  it('階段 3：火球命中玩家會暈眩 1.2 秒', () => {
    const logic = new CastleCrashLogic(['p1', 'p2'], 120, seeded(6))
    logic.stage = 3
    logic.transitionLeft = 0
    const p1 = logic.players.get('p1')!
    p1.body.x = 960
    p1.body.y = 500
    p1.invulnLeft = 0
    logic.fireballs.push({ id: 800, x: 960, y: BOSS_Y + 250, vx: 0, vy: 200, r: 22 })
    const ev = logic.step(0.05, 10)
    expect(ev.fireballHits.some((f) => f.playerId === 'p1')).toBe(true)
    expect(p1.stunLeft).toBeCloseTo(STUN_DURATION, 2)
  })
})
