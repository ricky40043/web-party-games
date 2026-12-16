import { playableTimes } from '@/sdk/beat-evidence'

export type BeatStyle = 'strong' | 'normal' | 'sub' | 'accent'

export interface ConductorBeat {
  t: number
  strong: boolean
  beatInBar: number
  beatsPerBar: number
  style: BeatStyle
  bpm: number
  label: string
  section?: string
}

type MelodyNote = readonly [midi: number, beats: number, vel?: number]

interface SectionTempo {
  /** 此段落涵蓋多少拍 */
  beats: number
  startBpm: number
  endBpm: number
  label: string
}

export interface ConductorPiece {
  id: string
  title: string
  subtitle: string
  color: string
  beatsPerBar: number
  timbre: 'piano' | 'strings' | 'brass'
  /** 每個小節的指揮拍點位置（單位：拍，0 起算；可含 0.5 切分／雙連揮，或刻意留白休止！） */
  barPatterns: readonly (readonly { pos: number; style: BeatStyle; label: string }[])[]
  /** 樂段速度變化曲線（漸快 Accelerando / 轉速 / 高潮） */
  tempos: readonly SectionTempo[]
  /** 和聲進行（每小節一組 [低音根音, 五音, 三音]） */
  harmonies: readonly (readonly [number, number, number])[]
  /** 主旋律（音高 MIDI 0 = 休止符，拍長） */
  melody: readonly MelodyNote[]
}

const COUNT_IN_SECONDS = 1.0

// 1. 貝多芬《歡樂頌》：4/4 拍，從優雅中板漸快至激昂終曲，含附點切分與留白呼吸拍
const ODE_OPENING: readonly MelodyNote[] = [
  [64, 1], [64, 1], [65, 1], [67, 1],
  [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1],
]
const ODE_PIECE: ConductorPiece = {
  id: 'ode-to-joy',
  title: '貝多芬《歡樂頌》',
  subtitle: '四四拍・附點切分與漸快終曲',
  color: '#fcd34d',
  beatsPerBar: 4,
  timbre: 'piano',
  barPatterns: [
    // 標準莊嚴四拍
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }, { pos: 3, style: 'normal', label: '4' }],
    // 附點呼吸拍（第 3 拍長音留白，第 4 拍重音收束）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'accent', label: '3' }, { pos: 2.5, style: 'sub', label: '⚡' }, { pos: 3, style: 'accent', label: '4' }],
    // 雙連快揮（第 3 拍拆成雙連揮）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }, { pos: 2.5, style: 'sub', label: '⚡' }, { pos: 3, style: 'normal', label: '4' }],
    // 休止留白重音（1、2、3 揮完，第 4 拍留白蓄力！）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'accent', label: '3' }],
  ],
  tempos: [
    { beats: 16, startBpm: 98, endBpm: 102, label: '莊嚴主題' },
    { beats: 16, startBpm: 104, endBpm: 112, label: '變奏切分' },
    { beats: 16, startBpm: 114, endBpm: 122, label: '歡騰漸快' },
    { beats: 24, startBpm: 122, endBpm: 132, label: '終曲高潮' },
  ],
  harmonies: [
    [48, 55, 64], [43, 55, 62], [48, 55, 64], [43, 53, 62],
    [48, 55, 64], [47, 55, 62], [48, 55, 64], [48, 55, 64],
    [43, 55, 62], [48, 55, 64], [43, 55, 62], [43, 55, 62],
    [48, 55, 64], [47, 55, 62], [48, 55, 64], [48, 55, 64],
  ],
  melody: [
    ...ODE_OPENING, [64, 1.5], [62, 0.5], [62, 2],
    ...ODE_OPENING, [62, 1.5], [60, 0.5], [60, 2],
    [62, 1], [62, 1], [64, 1], [60, 1],
    [62, 1], [64, 0.5], [65, 0.5], [64, 1], [60, 1],
    [62, 1], [64, 0.5], [65, 0.5], [64, 1], [62, 1],
    [60, 1], [62, 1], [55, 2],
    ...ODE_OPENING, [62, 1.5], [60, 0.5], [60, 2],
  ],
}

// 2. 小約翰史特勞斯《藍色多瑙河》：優雅 3/4 圓舞曲（三拍子強-弱-弱 + 華爾滋切分搖擺）
const DANUBE_PIECE: ConductorPiece = {
  id: 'blue-danube',
  title: '史特勞斯《藍色多瑙河》',
  subtitle: '三四拍圓舞曲・優雅搖擺與加速旋轉',
  color: '#38bdf8',
  beatsPerBar: 3,
  timbre: 'strings',
  barPatterns: [
    // 標準華爾滋三拍（蓬－恰－恰）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }],
    // 搖擺留白（1 強拍＋第 3 拍輕挑）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 2, style: 'accent', label: '3' }],
    // 旋轉快揮（1－2－2.5－3）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 1.5, style: 'sub', label: '⚡' }, { pos: 2, style: 'normal', label: '3' }],
    // 優雅雙拍停頓（1－2，第 3 拍休止）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }],
  ],
  tempos: [
    { beats: 18, startBpm: 112, endBpm: 118, label: '序曲圓舞' },
    { beats: 24, startBpm: 120, endBpm: 130, label: '旋轉華爾滋' },
    { beats: 36, startBpm: 132, endBpm: 146, label: '維也納高潮' },
  ],
  harmonies: [
    [50, 57, 66], [50, 57, 66], [45, 55, 64], [45, 55, 64],
    [45, 55, 64], [45, 55, 64], [50, 57, 66], [50, 57, 66],
    [50, 57, 66], [55, 62, 67], [55, 62, 67], [45, 55, 64],
    [50, 57, 66], [45, 55, 64], [50, 57, 66], [50, 57, 66],
  ],
  melody: [
    [62, 1], [66, 1], [69, 1], [69, 2], [0, 1], [78, 1], [78, 1], [0, 1], [74, 1], [74, 1], [0, 1],
    [62, 1], [66, 1], [69, 1], [69, 2], [0, 1], [76, 1], [76, 1], [0, 1], [73, 1], [73, 1], [0, 1],
    [61, 1], [64, 1], [71, 1], [71, 2], [0, 1], [79, 1], [79, 1], [0, 1], [76, 1], [76, 1], [0, 1],
    [62, 1], [66, 1], [74, 1], [74, 2], [0, 1], [78, 1], [76, 1], [74, 1], [73, 2], [69, 1],
    [62, 1], [66, 1], [69, 1], [74, 1], [78, 1], [76, 1], [74, 3],
  ],
}

// 3. 莫札特《土耳其進行曲》：活潑 4/4 拍，充滿八分雙連揮與彈跳重音
const TURKISH_PIECE: ConductorPiece = {
  id: 'turkish-march',
  title: '莫札特《土耳其進行曲》',
  subtitle: '進行曲・活潑雙連揮與跳躍重音',
  color: '#f472b6',
  beatsPerBar: 4,
  timbre: 'piano',
  barPatterns: [
    // 雙連啟動（1－1.5－2－3－4）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 0.5, style: 'sub', label: '⚡' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }, { pos: 3, style: 'normal', label: '4' }],
    // 彈跳進行（1－2－3－3.5－4）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }, { pos: 2.5, style: 'sub', label: '⚡' }, { pos: 3, style: 'accent', label: '4' }],
    // 軍鼓連擊（1－2－3，第 4 拍突停留白！）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'accent', label: '2' }, { pos: 2, style: 'strong', label: '3' }],
    // 雙組快揮（1－1.5－2－3－3.5）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 0.5, style: 'sub', label: '⚡' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'strong', label: '3' }, { pos: 2.5, style: 'sub', label: '⚡' }],
  ],
  tempos: [
    { beats: 16, startBpm: 112, endBpm: 118, label: '輕快行軍' },
    { beats: 20, startBpm: 120, endBpm: 130, label: '軍鼓變奏' },
    { beats: 36, startBpm: 130, endBpm: 142, label: '華麗快板' },
  ],
  harmonies: [
    [45, 52, 60], [45, 52, 60], [40, 47, 56], [45, 52, 60],
    [48, 55, 64], [43, 50, 59], [48, 55, 64], [40, 47, 56],
    [45, 52, 60], [50, 57, 65], [40, 47, 56], [45, 52, 60],
  ],
  melody: [
    [71, 0.5], [69, 0.5], [68, 0.5], [69, 0.5], [72, 2],
    [74, 0.5], [72, 0.5], [71, 0.5], [72, 0.5], [76, 2],
    [77, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [83, 0.5], [81, 0.5], [80, 0.5], [81, 0.5],
    [84, 2], [81, 1], [76, 1],
    [72, 1], [74, 1], [76, 1], [76, 1],
    [77, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [71, 2],
    [69, 1], [72, 1], [76, 1], [81, 1],
    [79, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [69, 2],
  ],
}

// 4. 奧芬巴赫《康康舞曲》：超嗨 2/4 拍，雙拍跳躍 + 狂歡大加速衝刺！
const CANCAN_PIECE: ConductorPiece = {
  id: 'can-can',
  title: '奧芬巴赫《康康舞曲》',
  subtitle: '二四拍・熱血狂歡與急速衝刺',
  color: '#fb923c',
  beatsPerBar: 2,
  timbre: 'brass',
  barPatterns: [
    // 標準二拍（咚－噠）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }],
    // 快踢雙連（1－1.5－2）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 0.5, style: 'sub', label: '⚡' }, { pos: 1, style: 'accent', label: '2' }],
    // 蓄力重擊（只揮第 1 拍重音，第 2 拍留白！）
    [{ pos: 0, style: 'accent', label: '1' }],
    // 滿拍連衝（1－1.5－2）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 1.5, style: 'sub', label: '⚡' }],
  ],
  tempos: [
    { beats: 16, startBpm: 116, endBpm: 124, label: '康康開場' },
    { beats: 24, startBpm: 126, endBpm: 142, label: '高踢腿加速' },
    { beats: 48, startBpm: 142, endBpm: 158, label: '終極狂歡！' },
  ],
  harmonies: [
    [50, 57, 66], [50, 57, 66], [55, 62, 67], [45, 55, 64],
    [50, 57, 66], [45, 55, 64], [50, 57, 66], [45, 55, 64],
  ],
  melody: [
    [62, 1], [62, 1], [64, 0.5], [67, 0.5], [66, 0.5], [64, 0.5],
    [69, 1], [69, 1], [69, 0.5], [71, 0.5], [66, 0.5], [67, 0.5],
    [64, 1], [64, 1], [64, 0.5], [67, 0.5], [66, 0.5], [64, 0.5],
    [62, 0.5], [74, 0.5], [73, 0.5], [71, 0.5], [69, 0.5], [67, 0.5], [66, 0.5], [64, 0.5],
    [62, 1], [62, 1], [64, 0.5], [67, 0.5], [66, 0.5], [64, 0.5],
    [69, 1], [74, 1], [74, 2],
  ],
}

// 5. 葛利格《山魔王的大廳》：4/4 拍，從 86 BPM 鬼祟慢板一路狂飆到 156 BPM 的史詩漸快秀！
const MOUNTAIN_KING_PIECE: ConductorPiece = {
  id: 'mountain-king',
  title: '葛利格《山魔王的大廳》',
  subtitle: '四四拍・從慢板狂飆加速到極限',
  color: '#c084fc',
  beatsPerBar: 4,
  timbre: 'strings',
  barPatterns: [
    // 神秘跳音四拍
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }, { pos: 3, style: 'accent', label: '4' }],
    // 鬼祟突停（1－2－3，第 4 拍休止蓄勢）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'accent', label: '3' }],
    // 追逐雙連（1－2－2.5－3－4）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'normal', label: '3' }, { pos: 2.5, style: 'sub', label: '⚡' }, { pos: 3, style: 'accent', label: '4' }],
    // 雷鳴重拍（1－1.5－2－3－4）
    [{ pos: 0, style: 'strong', label: '1' }, { pos: 0.5, style: 'sub', label: '⚡' }, { pos: 1, style: 'normal', label: '2' }, { pos: 2, style: 'strong', label: '3' }, { pos: 3, style: 'accent', label: '4' }],
  ],
  tempos: [
    { beats: 16, startBpm: 86, endBpm: 98, label: '鬼祟潛行' },
    { beats: 16, startBpm: 102, endBpm: 122, label: '腳步逼近' },
    { beats: 20, startBpm: 126, endBpm: 146, label: '魔王追擊！' },
    { beats: 28, startBpm: 148, endBpm: 160, label: '雷鳴爆衝！' },
  ],
  harmonies: [
    [47, 54, 62], [47, 54, 62], [42, 49, 58], [47, 54, 62],
    [47, 54, 62], [52, 59, 67], [42, 49, 58], [47, 54, 62],
  ],
  melody: [
    [59, 0.5], [61, 0.5], [62, 0.5], [64, 0.5], [66, 0.5], [62, 0.5], [66, 1],
    [65, 0.5], [61, 0.5], [65, 1], [64, 0.5], [60, 0.5], [64, 1],
    [59, 0.5], [61, 0.5], [62, 0.5], [64, 0.5], [66, 0.5], [62, 0.5], [66, 0.5], [71, 0.5],
    [69, 0.5], [66, 0.5], [62, 0.5], [66, 0.5], [69, 2],
    [66, 0.5], [68, 0.5], [70, 0.5], [71, 0.5], [73, 0.5], [70, 0.5], [73, 1],
    [74, 0.5], [70, 0.5], [74, 1], [73, 0.5], [70, 0.5], [73, 1],
  ],
}

export const CONDUCTOR_PIECES: readonly ConductorPiece[] = [
  ODE_PIECE,
  DANUBE_PIECE,
  TURKISH_PIECE,
  CANCAN_PIECE,
  MOUNTAIN_KING_PIECE,
]

// 向後相容常數（預設第 1 首）
export const CONDUCTOR_TITLE = ODE_PIECE.title
export const CONDUCTOR_BPM = ODE_PIECE.tempos[0].startBpm
export const CONDUCTOR_COLOR = ODE_PIECE.color

/** 依 roundId 或指定索引（1..5，0 為隨機）挑出該局演奏曲目 */
export function chooseConductorPiece(roundId = '', selected?: number): ConductorPiece {
  if (selected !== undefined && Number.isInteger(selected) && selected >= 1 && selected <= CONDUCTOR_PIECES.length) {
    return CONDUCTOR_PIECES[selected - 1]
  }
  if (!roundId) return CONDUCTOR_PIECES[0]
  let hash = 2166136261
  for (const ch of roundId) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  return CONDUCTOR_PIECES[(hash >>> 0) % CONDUCTOR_PIECES.length]
}

/** 計算指定總拍數位置（可含小數拍）對應的真實時間（秒）與當下瞬時 BPM */
function buildBeatClock(piece: ConductorPiece) {
  const step = 0.25 // 以 16 分音符步長積分變速曲線，確保速度過渡絲滑無斷點
  const times: number[] = [COUNT_IN_SECONDS]
  const bpms: number[] = [piece.tempos[0].startBpm]
  const sections: string[] = [piece.tempos[0].label]

  const sampleAt = (beatPos: number) => {
    let acc = 0
    for (const sec of piece.tempos) {
      if (beatPos < acc + sec.beats) {
        const frac = (beatPos - acc) / Math.max(1, sec.beats)
        return { bpm: sec.startBpm + (sec.endBpm - sec.startBpm) * frac, label: sec.label }
      }
      acc += sec.beats
    }
    const last = piece.tempos[piece.tempos.length - 1]
    return { bpm: last.endBpm, label: last.label }
  }

  let curBeat = 0
  let curTime = COUNT_IN_SECONDS
  while (curTime < 65) {
    const info = sampleAt(curBeat)
    curTime += (60 / info.bpm) * step
    curBeat += step
    times.push(curTime)
    bpms.push(info.bpm)
    sections.push(info.label)
  }

  return (beatPos: number) => {
    const idxFloat = beatPos / step
    const lo = Math.max(0, Math.min(times.length - 2, Math.floor(idxFloat)))
    const frac = Math.max(0, Math.min(1, idxFloat - lo))
    const t = times[lo] + (times[lo + 1] - times[lo]) * frac
    const bpm = Math.round(bpms[lo] + (bpms[lo + 1] - bpms[lo]) * frac)
    return { t: Math.round(t * 1000) / 1000, bpm, section: sections[lo] }
  }
}

export function buildRecordedSchedule(beats: readonly number[], bpm: number, duration: number): ConductorBeat[] {
  return playableTimes(beats, COUNT_IN_SECONDS * 1000, duration * 1000 - 350).map(({ t, index }) => {
    const sub = !Number.isInteger(index)
    const beatInBar = Math.floor(index) % 4
    return {
      t: t / 1000,
      strong: index % 4 === 0,
      beatInBar,
      beatsPerBar: 4,
      style: sub ? 'sub' : beatInBar === 0 ? 'strong' : beatInBar === 2 ? 'accent' : 'normal',
      bpm,
      label: sub ? '⚡' : String(beatInBar + 1),
      section: sub ? '雙連快揮' : '實曲指揮',
    }
  })
}

export function buildConductorSchedule(duration: number, roundId = '', selected?: number) {
  const piece = chooseConductorPiece(roundId, selected)
  const atBeat = buildBeatClock(piece)
  const timeline: ConductorBeat[] = []
  const bpb = piece.beatsPerBar

  for (let bar = 0; bar < 60; bar++) {
    const pattern = piece.barPatterns[bar % piece.barPatterns.length]
    const barStart = bar * bpb
    for (const ev of pattern) {
      const { t, bpm, section } = atBeat(barStart + ev.pos)
      if (t >= duration - 0.35) {
        return { piece, timeline, beats: timeline.map((b) => b.t) }
      }
      timeline.push({
        t,
        strong: ev.style === 'strong',
        beatInBar: Math.floor(ev.pos) % bpb,
        beatsPerBar: bpb,
        style: ev.style,
        bpm,
        label: ev.label,
        section,
      })
    }
  }
  return { piece, timeline, beats: timeline.map((b) => b.t) }
}

function playVoice(
  context: OfflineAudioContext,
  midi: number,
  at: number,
  heldFor: number,
  velocity: number,
  timbre: ConductorPiece['timbre'],
) {
  if (midi <= 0 || heldFor <= 0.01) return
  const fundamental = 440 * 2 ** ((midi - 69) / 12)
  const partials =
    timbre === 'strings'
      ? [1, 0.52, 0.3, 0.16, 0.08]
      : timbre === 'brass'
        ? [1, 0.72, 0.48, 0.28, 0.15]
        : [1, 0.35, 0.16, 0.065, 0.033]
  const attack = timbre === 'strings' ? 0.025 : timbre === 'brass' ? 0.014 : 0.004
  partials.forEach((level, index) => {
    const harmonic = index + 1
    const osc = context.createOscillator()
    const env = context.createGain()
    const release = at + heldFor + (timbre === 'strings' ? 0.18 : 0.12)
    const peak = velocity * level
    osc.type = timbre === 'brass' && index === 0 ? 'sawtooth' : 'sine'
    osc.frequency.value = fundamental * harmonic * (1 + index * 0.0005)
    env.gain.setValueAtTime(0.0001, at)
    env.gain.linearRampToValueAtTime(peak, at + attack)
    env.gain.exponentialRampToValueAtTime(peak * (timbre === 'piano' ? 0.36 / harmonic : 0.62 / harmonic), at + Math.min(0.24, heldFor * 0.85))
    env.gain.exponentialRampToValueAtTime(0.0001, release)
    osc.connect(env).connect(context.destination)
    osc.start(at)
    osc.stop(release)
  })
}

function playTimpani(context: OfflineAudioContext, at: number, freq: number, vol: number) {
  const osc = context.createOscillator()
  const env = context.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq * 1.45, at)
  osc.frequency.exponentialRampToValueAtTime(freq, at + 0.07)
  env.gain.setValueAtTime(0.0001, at)
  env.gain.linearRampToValueAtTime(vol, at + 0.004)
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
  osc.connect(env).connect(context.destination)
  osc.start(at)
  osc.stop(at + 0.24)
}

function playCueClick(context: OfflineAudioContext, at: number, style: BeatStyle) {
  const osc = context.createOscillator()
  const env = context.createGain()
  osc.type = 'triangle'
  osc.frequency.value = style === 'strong' ? 987.77 : style === 'sub' ? 1318.5 : style === 'accent' ? 1174.66 : 783.99
  const vol = style === 'strong' ? 0.11 : style === 'sub' ? 0.13 : 0.075
  env.gain.setValueAtTime(0.0001, at)
  env.gain.linearRampToValueAtTime(vol, at + 0.002)
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.055)
  osc.connect(env).connect(context.destination)
  osc.start(at)
  osc.stop(at + 0.065)
}

/** 離線多聲部交響渲染：主旋律＋和聲伴奏＋定音鼓＋拍點提示音 100% 鎖在同一個 sample clock */
export async function renderConductorMusic(duration: number, roundId = '', selected?: number) {
  const sampleRate = 24000
  const context = new OfflineAudioContext(1, Math.ceil(duration * sampleRate), sampleRate)
  const { piece, timeline, beats } = buildConductorSchedule(duration, roundId, selected)
  const atBeat = buildBeatClock(piece)
  const bpb = piece.beatsPerBar

  // 1. 左手和聲伴奏 + 強拍定音鼓（隨樂曲變速同步推進）
  for (let bar = 0; bar < 60; bar++) {
    const [root, fifth, third] = piece.harmonies[bar % piece.harmonies.length]
    const barStart = bar * bpb
    const head = atBeat(barStart)
    if (head.t >= duration - 0.15) break
    playTimpani(context, head.t, 440 * 2 ** ((root - 69) / 12), 0.22)
    // 古典曲的雙連揮以同一份樂譜演奏兩下定音鼓。小節第一拍已經有低鼓。
    const drumHz = 440 * 2 ** ((fifth - 69) / 12)
    for (const ev of piece.barPatterns[bar % piece.barPatterns.length]) {
      if (ev.style !== 'sub') continue
      const second = atBeat(barStart + ev.pos).t
      if (second >= duration - 0.35) continue
      if (ev.pos > 0.5) playTimpani(context, atBeat(barStart + ev.pos - 0.5).t, drumHz, 0.15)
      playTimpani(context, second, drumHz, 0.13)
    }
    for (let b = 0; b < bpb; b++) {
      const cur = atBeat(barStart + b)
      const next = atBeat(barStart + b + 1)
      if (cur.t >= duration - 0.15) break
      const stepDur = Math.max(0.18, next.t - cur.t)
      if (b === 0) {
        playVoice(context, root, cur.t, stepDur * 0.85, 0.2, piece.timbre)
      } else {
        playVoice(context, fifth, cur.t, stepDur * 0.65, 0.12, piece.timbre)
        playVoice(context, third, cur.t, stepDur * 0.6, 0.09, piece.timbre)
      }
    }
  }

  // 2. 主旋律循環演奏（精準貼合變速時間軸）
  let elapsedBeats = 0
  let safety = 0
  while (safety < 12) {
    safety++
    for (const [pitch, length, vel] of piece.melody) {
      const start = atBeat(elapsedBeats)
      const end = atBeat(elapsedBeats + length)
      if (start.t >= duration - 0.15) {
        safety = 99
        break
      }
      const dur = Math.max(0.08, (end.t - start.t) * 0.88)
      playVoice(context, pitch, start.t, dur, vel ?? (length <= 0.5 ? 0.17 : 0.22), piece.timbre)
      elapsedBeats += length
    }
  }

  // 3. 為每個指揮拍點（包含雙連快拍與強拍）混入輕巧清脆的指揮木魚點拍
  for (const beat of timeline) {
    playCueClick(context, beat.t, beat.style)
  }

  return { buffer: await context.startRendering(), beats, piece }
}
