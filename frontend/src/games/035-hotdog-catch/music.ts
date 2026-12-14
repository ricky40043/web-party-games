import type { MusicTrack } from '@/sdk/rhythm-timeline'

export interface HotdogTrack {
  id: string
  title: string
  subtitle: string
  color: string
  startBpm: number
  endBpm: number
  rootMidi: number
  /** 曲目風格音色 */
  style: 'picnic' | 'salsa' | 'disco' | 'ragtime' | 'rock'
  /** 每小節 4 拍內的建議節奏型（拍內偏移，含 .5 為切分／雙連快接，刻意留白創造張力） */
  patterns: readonly (readonly number[])[]
  /** 4 小節一組的和弦根音偏移（半音） */
  chords: readonly number[]
  /** 16 步（每步半拍）主旋律音階偏移（null = 休止） */
  melody: readonly (number | null)[]
}

export const HOTDOG_TRACKS: readonly HotdogTrack[] = [
  {
    id: 'hotdog-picnic',
    title: '陽光美式野餐',
    subtitle: '輕快切分・清爽雙連',
    color: '#fba656',
    startBpm: 106,
    endBpm: 120,
    rootMidi: 60,
    style: 'picnic',
    patterns: [
      [0, 1, 2.5, 3],
      [0, 1.5, 2, 3],
      [0, 0.5, 1, 2.5, 3],
      [0, 1.5, 3],
    ],
    chords: [0, 5, 7, 0],
    melody: [0, null, 4, 7, 9, null, 7, 4, 5, null, 9, 7, 4, 2, 0, null],
  },
  {
    id: 'hotdog-salsa',
    title: '墨西哥辣醬森巴',
    subtitle: '拉丁反拍・三連快接',
    color: '#fb7185',
    startBpm: 116,
    endBpm: 132,
    rootMidi: 62,
    style: 'salsa',
    patterns: [
      [0, 0.5, 1.5, 2.5, 3],
      [0, 1.5, 2.5, 3.5],
      [0, 0.5, 1, 2, 2.5, 3],
      [0, 1.5, 2, 3.5],
    ],
    chords: [0, 3, 5, 7],
    melody: [0, 3, null, 7, 10, null, 7, 5, 3, null, 5, 7, 12, null, 10, 7],
  },
  {
    id: 'hotdog-disco',
    title: '復古迪斯可餐車',
    subtitle: 'Funk 貝斯・跳躍反拍',
    color: '#c084fc',
    startBpm: 120,
    endBpm: 136,
    rootMidi: 57,
    style: 'disco',
    patterns: [
      [0, 1, 1.5, 2.5, 3],
      [0.5, 1.5, 2, 3, 3.5],
      [0, 0.5, 2, 2.5, 3],
      [0, 1.5, 2.5, 3],
    ],
    chords: [0, 5, 7, 10],
    melody: [0, 7, null, 10, 12, null, 10, 7, 5, 7, null, 3, 0, null, 7, 10],
  },
  {
    id: 'hotdog-ragtime',
    title: '夜市快炒爵士',
    subtitle: '跳音突停・驚喜節拍',
    color: '#38bdf8',
    startBpm: 112,
    endBpm: 130,
    rootMidi: 65,
    style: 'ragtime',
    patterns: [
      [0, 0.5, 1.5, 2, 3.5],
      [0, 1, 1.5, 3],
      [0, 0.5, 1, 2.5],
      [0, 1.5, 2.5, 3, 3.5],
    ],
    chords: [0, 4, 7, 9],
    melody: [0, 4, 7, null, 9, 7, 4, 2, 0, null, 7, 9, 12, 9, 7, null],
  },
  {
    id: 'hotdog-rush',
    title: '極速熱狗大胃王',
    subtitle: '搖滾加速・狂接連打',
    color: '#facc15',
    startBpm: 126,
    endBpm: 148,
    rootMidi: 64,
    style: 'rock',
    patterns: [
      [0, 0.5, 1, 2, 2.5, 3],
      [0, 1, 1.5, 2, 3, 3.5],
      [0, 0.5, 1.5, 2, 2.5, 3.5],
      [0, 0.5, 1, 1.5, 2.5, 3],
    ],
    chords: [0, 7, 5, 7],
    melody: [0, 0, 7, 7, 9, 7, 5, 4, 0, 4, 7, 12, 11, 9, 7, null],
  },
]

/** 依 roundId 或指定編號（1..5，0 為隨機）挑出當局熱狗曲目 */
export function chooseHotdogTrack(roundId = '', selected?: number): HotdogTrack {
  if (selected !== undefined && Number.isInteger(selected) && selected >= 1 && selected <= HOTDOG_TRACKS.length) {
    return HOTDOG_TRACKS[selected - 1]
  }
  if (!roundId) return HOTDOG_TRACKS[0]
  let hash = 2166136261
  for (const ch of roundId) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  return HOTDOG_TRACKS[(hash >>> 0) % HOTDOG_TRACKS.length]
}

/** 建立隨時間漸快的拍點網格（單位：秒），每首曲子都有自己的起訖速度曲線 */
export function buildHotdogBeats(track: HotdogTrack, duration: number): number[] {
  const beats: number[] = []
  let t = 0
  while (t < duration) {
    beats.push(Math.round(t * 1000) / 1000)
    const frac = Math.max(0, Math.min(1, t / Math.max(1, duration)))
    const bpm = track.startBpm + (track.endBpm - track.startBpm) * frac
    t += 60 / bpm
  }
  return beats
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** 離線多聲部合成 5 首風格截然不同的熱狗攤主題曲，所有鼓點與旋律 100% 鎖在拍點網格上 */
export function renderHotdogMusic(ac: AudioContext, roundId: string, duration: number, selected?: number) {
  const trackDef = chooseHotdogTrack(roundId, selected)
  const beats = buildHotdogBeats(trackDef, duration)
  const rate = 24000
  const buffer = ac.createBuffer(1, Math.ceil(duration * rate), rate)
  const pcm = buffer.getChannelData(0)

  const sine = (c: number) => Math.sin(2 * Math.PI * c)
  const mix = (at: number, len: number, fn: (t: number) => number) => {
    const start = Math.round(at * rate)
    if (start < 0 || start >= pcm.length) return
    const n = Math.min(pcm.length - start, Math.round(len * rate))
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const env = Math.min(1, t / 0.0025, (n - i) / (rate * 0.008))
      pcm[start + i] += fn(t) * env
    }
  }

  let noise = 0x51a7c3d9
  const white = () => {
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
    return noise / 0x80000000 - 1
  }

  for (let i = 0; i < beats.length; i++) {
    const at = beats[i]
    const next = beats[i + 1] ?? at + 60 / trackDef.endBpm
    const beatDur = Math.max(0.25, next - at)
    const step = i % 4
    const bar = Math.floor(i / 4)
    const chord = trackDef.chords[bar % trackDef.chords.length]
    const bassMidi = trackDef.rootMidi - 12 + chord + (step === 2 ? 7 : 0)
    const bassHz = hz(bassMidi)

    // 1. 依曲風合成不同律動鼓組
    if (trackDef.style === 'salsa') {
      // 拉丁森巴重拍低鼓 + 反拍康加敲擊
      if (step === 0 || step === 2) mix(at, 0.16, t => 0.36 * Math.exp(-24 * t) * sine(58 * t + 0.9 * (1 - Math.exp(-65 * t))))
      mix(at + beatDur * 0.5, 0.07, t => 0.14 * Math.exp(-32 * t) * sine(390 * t))
      if (step === 1 || step === 3) mix(at, 0.09, t => (0.12 * white() + 0.09 * sine(240 * t)) * Math.exp(-35 * t))
    } else if (trackDef.style === 'rock') {
      // 搖滾強勁大鼓 + 爆裂小鼓 + 八分鈸
      mix(at, 0.16, t => (step % 2 === 0 ? 0.44 : 0.22) * Math.exp(-26 * t) * sine(50 * t + 0.95 * (1 - Math.exp(-75 * t))))
      if (step % 2 === 1) mix(at, 0.12, t => (0.2 * white() + 0.1 * sine(185 * t)) * Math.exp(-30 * t))
      mix(at + beatDur * 0.5, 0.05, t => 0.065 * white() * Math.exp(-55 * t))
    } else {
      // 野餐 / 迪斯可 / 爵士
      mix(at, 0.16, t => (step === 0 ? 0.4 : 0.3) * Math.exp(-26 * t) * sine(54 * t + 0.85 * (1 - Math.exp(-70 * t))))
      if (step % 2 === 1) mix(at, 0.1, t => (0.15 * white() + 0.08 * sine(190 * t)) * Math.exp(-34 * t))
      mix(at + beatDur * 0.5, 0.045, t => 0.05 * white() * Math.exp(-62 * t))
    }

    // 2. 貝斯伴奏
    mix(at, beatDur * 0.72, t => 0.17 * Math.exp(-4.2 * t) * (0.78 * sine(bassHz * t) + 0.22 * sine(2 * bassHz * t)))

    // 3. 半拍步進主旋律（讓每首曲子一響起就超有記憶點！）
    for (const half of [0, 1]) {
      const mIdx = (i * 2 + half) % trackDef.melody.length
      const degree = trackDef.melody[mIdx]
      if (degree === null) continue
      const freq = hz(trackDef.rootMidi + chord + degree)
      const noteAt = at + half * beatDur * 0.5
      const len = beatDur * (trackDef.style === 'ragtime' ? 0.36 : 0.46)
      mix(noteAt, len, t => {
        const wave =
          trackDef.style === 'disco'
            ? 0.7 * sine(freq * t) + 0.22 * sine(freq * 2 * t) + 0.1 * sine(freq * 3 * t)
            : trackDef.style === 'rock'
              ? Math.tanh(1.8 * sine(freq * t)) * 0.65
              : 0.75 * sine(freq * t) + 0.25 * sine(freq * 2 * t)
        return 0.115 * Math.exp(-7.5 * t) * wave
      })
    }
  }

  // 防削波軟限幅
  for (let i = 0; i < pcm.length; i++) {
    if (pcm[i] > 0.95 || pcm[i] < -0.95) pcm[i] = Math.tanh(pcm[i])
  }

  const track: MusicTrack = {
    id: trackDef.title,
    file: '',
    bpm: trackDef.startBpm,
    offset: 0,
    duration,
    beats,
  }
  return { track, buffer, trackDef }
}
