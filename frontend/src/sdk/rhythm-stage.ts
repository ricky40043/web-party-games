import * as THREE from 'three'
import { BatchStage } from './batch-176-stage'
import * as draw from './draw'
import type { Round } from './round-176-base'
import type { PhoneRhythmNote, PhoneRhythmVisual } from './phone-visual'
import type { PlayerInput } from './types'

export function drawRhythmRail(g: CanvasRenderingContext2D, notes: readonly PhoneRhythmNote[], songMs: number, label: string, y = 171) {
  const left = 650
  const right = 1280
  const target = left + 101
  const upcoming = notes.filter(note => note.t - songMs >= -210 && note.t - songMs <= 1700)
  const active = upcoming.some(note => songMs >= note.t && songMs - note.t < 85)
  g.save()
  draw.roundRect(g, left, y, right - left, 94, 18, '#081426ee', active ? '#fef08a' : '#73a7c8', active ? 4 : 2)
  draw.text(g, label, left + 20, y + 21, 20, '#e0f2fe', 'left')
  g.beginPath()
  g.moveTo(left + 17, y + 58)
  g.lineTo(right - 18, y + 58)
  g.lineWidth = 2
  g.strokeStyle = '#7dd3fc70'
  g.stroke()
  draw.roundRect(g, target - 4, y + 38, 8, 42, 4, active ? '#fff7be' : '#facc15')
  for (const note of upcoming) {
    const x = target + (note.t - songMs) * 0.285
    const color = note.color ?? '#7dd3fc'
    g.shadowColor = color
    g.shadowBlur = 13
    draw.roundRect(g, x - 17, y + 42, 34, 32, 11, color)
    g.shadowBlur = 0
    draw.text(g, note.label ?? '♪', x, y + 59, 21, '#061023')
  }
  g.restore()
}

/** Shared timing UI for the expansion games, which keep their own rules and 3D scenes. */
export abstract class RhythmStage<L extends Round> extends BatchStage<L> {
  protected abstract rhythmNotes(): PhoneRhythmNote[]
  protected abstract rhythmLabels: NonNullable<PhoneRhythmVisual['laneLabels']>
  protected abstract rhythmTitle: string
  private chart: PhoneRhythmNote[] = []
  private chartOrigin = 0
  private feedbackSeq = 0
  private lastGrade: { at: number; name: string; text: string; color: string } | null = null

  protected begin() {
    this.chart = this.rhythmNotes()
    this.chartOrigin = this.ctx.now()
    this.ctx.sendToPlayers({ phoneVisual: this.visual() })
    if (this.ctx.music) return
    this.ctx.audio.setRhythmTrack?.(this.chart.flatMap((note, i) => [
      { t: note.t, freq: i % 4 === 0 ? 98 : 147, dur: .14, type: 'sine', vol: .13 },
      { t: note.t, freq: [523, 587, 659, 784, 659, 587, 440, 392][i % 8], dur: .19, type: 'triangle', vol: .11 },
    ]))
  }

  protected visual(): PhoneRhythmVisual {
    return { kind: 'rhythm', title: this.rhythmTitle, originMs: this.chartOrigin, lookaheadMs: 1700,
      lanes: this.rhythmLabels.length, laneLabels: this.rhythmLabels, notes: this.chart }
  }

  protected rhythmInput(input: PlayerInput) { return input.inputType === 'press' }

  protected gradeInput(id: string, points: number, accepted: boolean) {
    const kind = points >= 3 ? 'perfect' as const : points > 0 ? 'good' as const : 'miss' as const
    const text = kind === 'perfect' ? '完美 +3' : kind === 'good' ? '稍偏 +1' : accepted ? '沒踩到拍點' : '未命中'
    const color = kind === 'perfect' ? '#fef08a' : kind === 'good' ? '#86efac' : '#fda4af'
    return { kind, text, color, score: `${this.logic.players[id].score} 分` }
  }

  protected play(input: PlayerInput) {
    if (!this.rhythmInput(input)) {
      if (input.inputType === 'axis') super.play(input)
      return
    }
    const player = this.logic.players[input.playerId]
    if (!player) return
    const before = player.score
    const hitAt = Math.max(0, this.ctx.inputTime(input) - this.chartOrigin)
    const accepted = this.logic.press(input.playerId, hitAt / 1000)
    const points = player.score - before
    const { kind, text, color, score } = this.gradeInput(input.playerId, points, accepted)
    if (kind === 'perfect') this.ctx.audio?.beep(988, 0.055, 'triangle', 0.08)
    else if (kind === 'good') this.ctx.audio?.beep(659, 0.05, 'sine', 0.065)
    else this.ctx.audio?.beep(160, 0.065, 'triangle', 0.05)
    const elapsed = this.ctx.gameTime()
    const nearest = this.chart.reduce<PhoneRhythmNote | undefined>((best, note) =>
      !best || Math.abs(note.t - hitAt) < Math.abs(best.t - hitAt) ? note : best, undefined)
    this.lastGrade = { at: elapsed, name: this.ctx.player(input.playerId)?.name ?? '', text, color }
    this.ctx.sendToPlayers({ score, feedback: { kind, text, color, lane: nearest?.lane, seq: ++this.feedbackSeq } }, [input.playerId])
    if (points > 0) {
      const character = this.chars.get(input.playerId)
      if (character) {
        const pos = character.root.getWorldPosition(new THREE.Vector3())
        this.particles.spawnSparks(pos.x, pos.y + 1, pos.z, points === 3 ? 0xffe393 : 0x86efac, points === 3 ? 14 : 6)
      }
    }
  }

  protected extraHud(g: CanvasRenderingContext2D) {
    drawRhythmRail(g, this.chart, this.now * 1000, this.rhythmTitle, 158)
    if (this.lastGrade && this.now - this.lastGrade.at <= .58) {
      draw.roundRect(g, 1320, 161, 330, 57, 19, '#0b1328dd', this.lastGrade.color, 3)
      draw.text(g, `${this.lastGrade.name}  ${this.lastGrade.text}`, 1485, 190, 24, this.lastGrade.color)
    }
  }
}
