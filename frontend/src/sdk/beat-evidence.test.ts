import { describe, expect, it } from 'vitest'
import evidence from './beat-evidence.json'
import { BGM_TRACKS } from './bgm-tracks'
import { CUSTOM_MP3_TRACKS, buildCustomTrackBeats } from './custom-tracks'
import { seededRandom } from './random'
import { chartForTrack as beatDrummerChart } from '../games/018-beat-drummer/logic'
import { chartForTrack as kitchenChart } from '../games/019-kitchen-rhythm/logic'
import { chartForTrack as danceChart } from '../games/033-dance-copy/logic'
import { buildRecordedSchedule } from '../games/034-conductor/music'
import { generateChart as hotdogChart } from '../games/035-hotdog-catch/logic'
import { chartForTrack as sandwichChart } from '../games/036-sandwich-stack/logic'
import { Logic as TableclothLogic } from '../games/250-tablecloth-pull/logic'
import { Logic as MarchingLogic } from '../games/251-marching-baton/logic'
import { Logic as FruitSkewerLogic } from '../games/265-fruit-skewer-beat/logic'
import { makeChart as laundryChart } from '../games/296-laundry-rhythm/logic'
import { makeChart as voyageChart } from '../games/297-star-voyage/logic'

const STRICT_GRID_IDS = new Set(['N01', 'N02', 'N04', 'N05', 'N06', 'N08'])
const DRIFT_IDS = new Set(['N03', 'N07', 'N09', 'N10'])

type EvidenceEntry = { ms: number[]; weak: number[]; halves: Record<string, number> }
const evidenceMap = evidence as Record<string, EvidenceEntry>

describe('beat-evidence.json 拍點精準度品質門檻', () => {
  it.each(CUSTOM_MP3_TRACKS)('$id ($file) 拍點單調遞增、偏移一致、無異常跳拍或歪半拍', (spec) => {
    const ev = evidenceMap[spec.file]
    expect(ev).toBeDefined()
    expect(ev.ms.length).toBeGreaterThan(40)

    // 所有拍點在 0..40000ms 且嚴格遞增
    for (let i = 0; i < ev.ms.length; i++) {
      expect(ev.ms[i]).toBeGreaterThanOrEqual(0)
      expect(ev.ms[i]).toBeLessThan(40000)
      if (i > 0) expect(ev.ms[i]).toBeGreaterThan(ev.ms[i - 1])
    }

    // custom-tracks.ts 與 bgm-tracks.ts offset 皆須與第 0 拍誤差 <= 5ms
    expect(Math.abs(ev.ms[0] - spec.offset * 1000)).toBeLessThanOrEqual(5)
    const bgm = BGM_TRACKS.find((t) => t.id === spec.id)
    expect(bgm).toBeDefined()
    expect(Math.abs(bgm!.offset * 1000 - ev.ms[0])).toBeLessThanOrEqual(5)

    const dts = ev.ms.slice(1).map((t, i) => t - ev.ms[i])
    const period = 60000 / spec.bpm

    if (STRICT_GRID_IDS.has(spec.id)) {
      // 嚴格等速曲：相鄰拍距誤差 <= 2ms，且與理論等距網格誤差 <= 2ms
      expect(Math.max(...dts) - Math.min(...dts)).toBeLessThanOrEqual(2)
      ev.ms.forEach((ms, i) => {
        expect(Math.abs(ms - (spec.offset * 1000 + i * period))).toBeLessThanOrEqual(2)
      })
    } else if (DRIFT_IDS.has(spec.id)) {
      // 真實微變速／浮動曲：任兩相鄰拍距跳變 <= 10ms，平均拍距與 BPM 相符（<= 2%）
      for (let i = 1; i < dts.length; i++) {
        expect(Math.abs(dts[i] - dts[i - 1])).toBeLessThanOrEqual(10)
      }
      const avgDt = dts.reduce((a, b) => a + b, 0) / dts.length
      expect(Math.abs(avgDt - period) / period).toBeLessThanOrEqual(0.02)
    }

    // weak 皆為有效奇數索引
    for (const w of ev.weak) {
      expect(w % 2).toBe(1)
      expect(w).toBeGreaterThanOrEqual(1)
      expect(w).toBeLessThan(ev.ms.length - 1)
    }

    // halves 嚴格落在精準中點（誤差 <= 1ms），與前後拍間隔皆 >= 220ms
    for (const [key, mid] of Object.entries(ev.halves)) {
      const idx = Number(key)
      expect(ev.ms[idx]).toBeDefined()
      expect(ev.ms[idx + 1]).toBeDefined()
      const expectedMid = Math.round((ev.ms[idx] + ev.ms[idx + 1]) / 2)
      expect(Math.abs(mid - expectedMid)).toBeLessThanOrEqual(1)
      expect(mid - ev.ms[idx]).toBeGreaterThanOrEqual(220)
      expect(ev.ms[idx + 1] - mid).toBeGreaterThanOrEqual(220)
    }

    // 150 BPM 高速曲不包含過密半拍
    if (spec.bpm >= 140) {
      expect(Object.keys(ev.halves)).toHaveLength(0)
    }
  })

  it('03-bubble-rush 尾段（第 65 拍後）正確跟隨真實加速（約 125 BPM / ~480ms）', () => {
    const ev = evidenceMap['custom/03-bubble-rush.mp3']
    const lateDts = ev.ms.slice(68, 76).map((t, i) => t - ev.ms[67 + i])
    const avgLateDt = lateDts.reduce((a, b) => a + b, 0) / lateDts.length
    expect(avgLateDt).toBeGreaterThanOrEqual(476)
    expect(avgLateDt).toBeLessThanOrEqual(484)
  })
})

describe('跨全部節奏遊戲的譜面時間合理性', () => {
  function assertSingleLaneSpacing(times: readonly number[], minGapMs: number, maxMs: number, label: string) {
    expect(times.length, label).toBeGreaterThan(0)
    for (let i = 0; i < times.length; i++) {
      expect(times[i], `${label}[${i}]`).toBeGreaterThanOrEqual(0)
      expect(times[i], `${label}[${i}]`).toBeLessThanOrEqual(maxMs)
      if (i > 0) {
        expect(times[i] - times[i - 1], `${label} gap@${i}`).toBeGreaterThanOrEqual(minGapMs)
      }
    }
  }

  it.each(CUSTOM_MP3_TRACKS)('11 款節奏遊戲在 $id 下皆無負值、越界或短於 200ms 的單軌連點', (spec) => {
    const beats = buildCustomTrackBeats(spec, spec.duration)
    const maxMs = spec.duration * 1000

    // 018 節拍鼓手（同軌間隔 >= 200ms）
    const drummer = beatDrummerChart(seededRandom('018'), beats, spec.duration)
    for (const lane of [0, 1]) {
      assertSingleLaneSpacing(drummer.filter((n) => n.lane === lane).map((n) => n.t), 200, maxMs, `018:${spec.id}:L${lane}`)
    }

    // 019 節奏廚房
    const kitchen = kitchenChart(seededRandom('019'), beats, spec.duration)
    for (const lane of [0, 1, 2]) {
      assertSingleLaneSpacing(kitchen.filter((n) => n.lane === lane).map((n) => n.t), 200, maxMs, `019:${spec.id}:L${lane}`)
    }

    // 033 舞步模仿
    const dance = danceChart(seededRandom('033'), beats, spec.duration)
    for (const lane of [0, 1, 2, 3]) {
      assertSingleLaneSpacing(dance.filter((n) => n.lanes.includes(lane)).map((n) => n.t), 200, maxMs, `033:${spec.id}:L${lane}`)
    }

    // 034 小小指揮家
    const conductor = buildRecordedSchedule(beats, spec.bpm, spec.duration)
    assertSingleLaneSpacing(conductor.map((b) => Math.round(b.t * 1000)), 200, maxMs, `034:${spec.id}`)

    // 035 熱狗接接樂
    const hotdog = hotdogChart(seededRandom('035'), spec.duration, undefined, undefined, beats)
    assertSingleLaneSpacing(hotdog.map((n) => n.t), 200, maxMs, `035:${spec.id}`)

    // 036 三明治疊疊
    const sandwich = sandwichChart(seededRandom('036'), beats, spec.duration)
    for (const lane of [0, 1]) {
      assertSingleLaneSpacing(sandwich.filter((n) => n.lane === lane).map((n) => n.t), 200, maxMs, `036:${spec.id}:L${lane}`)
    }

    // 250 餐桌抽布節奏
    const tablecloth = new TableclothLogic(['a'], seededRandom('250'), spec.duration, undefined, undefined, beats)
    assertSingleLaneSpacing(tablecloth.cues.map((c) => Math.round(c.at * 1000)), 300, maxMs, `250:${spec.id}`)

    // 251 儀隊起停節拍
    const marching = new MarchingLogic(['a'], seededRandom('251'), spec.duration, beats)
    assertSingleLaneSpacing(marching.beats.map((b) => Math.round(b.at * 1000)), 300, maxMs, `251:${spec.id}`)

    // 265 飛果穿刺節拍
    const fruit = new FruitSkewerLogic(['a'], seededRandom('265'), spec.duration, beats)
    assertSingleLaneSpacing(fruit.beats.map((t) => Math.round(t * 1000)), 300, maxMs, `265:${spec.id}`)

    // 296 泡泡洗衣舞會（同軌同類間隔 >= 200ms）
    const laundry = laundryChart(beats, 3)
    for (let lane = 0; lane < 8; lane++) {
      assertSingleLaneSpacing(
        laundry.filter((n) => n.lane === lane && n.kind !== 'shake' && n.kind !== 'touch' && n.kind !== 'touchHold').map((n) => n.t),
        200,
        maxMs,
        `296:${spec.id}:L${lane}`,
      )
    }

    // 297 星際節奏航行（同一時刻非雙押間隔 >= 190ms）
    const voyage = voyageChart(beats, 3)
    const uniqueVoyageTimes = [...new Set(voyage.map((n) => n.t))].sort((a, b) => a - b)
    assertSingleLaneSpacing(uniqueVoyageTimes, 190, maxMs, `297:${spec.id}`)
  })
})
