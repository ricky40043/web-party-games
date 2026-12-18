/**
 * 聚光燈持有者唱的原創詠嘆調（男高音音域，寫成 C 大調五聲音階：C D E G A）。
 * 2026-12-19 背景音樂改成真實歌曲後，改唱五聲音階並移調到那首歌的大調（transposeTo），
 * 節拍跟著歌曲走；歌曲沒載到時仍對齊原本的合成曲。
 * 對齊共用 BGM：116 BPM、每步一個八分音符、32 步一輪的和弦進行
 * （C｜F｜Dm｜C｜C｜Em｜F｜C–G，每半小節一個和弦），兩個樂句共 64 步後重複。
 */
export const ARIA_BPM = 116
/** 一個八分音符的秒數 */
export const ARIA_STEP_SEC = 60 / ARIA_BPM / 2
export const ARIA_STEPS = 64

export interface AriaNote {
  step: number
  len: number
  freq: number
  vowel: 'a' | 'o' | 'e'
}

const E4 = 329.63
const G4 = 392.0
const A4 = 440.0
const C5 = 523.25

export const ARIA: readonly AriaNote[] = [
  // 樂句 A
  { step: 0, len: 3, freq: E4, vowel: 'a' },
  { step: 3, len: 1, freq: G4, vowel: 'a' },
  { step: 4, len: 4, freq: A4, vowel: 'o' },
  { step: 8, len: 3, freq: G4, vowel: 'e' },
  { step: 11, len: 1, freq: E4, vowel: 'e' },
  { step: 12, len: 4, freq: G4, vowel: 'a' },
  { step: 16, len: 2, freq: G4, vowel: 'a' },
  { step: 18, len: 2, freq: C5, vowel: 'a' },
  { step: 20, len: 4, freq: A4, vowel: 'o' },
  { step: 24, len: 3, freq: A4, vowel: 'a' },
  { step: 27, len: 1, freq: G4, vowel: 'a' },
  { step: 28, len: 4, freq: E4, vowel: 'o' },
  // 樂句 B
  { step: 32, len: 2, freq: C5, vowel: 'a' },
  { step: 34, len: 2, freq: G4, vowel: 'a' },
  { step: 36, len: 4, freq: A4, vowel: 'e' },
  { step: 40, len: 2, freq: A4, vowel: 'a' },
  { step: 42, len: 2, freq: G4, vowel: 'a' },
  { step: 44, len: 4, freq: E4, vowel: 'a' },
  { step: 48, len: 2, freq: E4, vowel: 'o' },
  { step: 50, len: 2, freq: G4, vowel: 'o' },
  { step: 52, len: 4, freq: A4, vowel: 'o' },
  { step: 56, len: 2, freq: C5, vowel: 'a' },
  { step: 58, len: 2, freq: A4, vowel: 'a' },
  { step: 60, len: 4, freq: G4, vowel: 'a' },
]

const BY_STEP = new Map(ARIA.map((n) => [n.step, n]))

/** 從開演算起第 step 個八分音符要開始唱的音（沒有就回傳 undefined） */
export function ariaNoteAt(step: number): AriaNote | undefined {
  return BY_STEP.get(((step % ARIA_STEPS) + ARIA_STEPS) % ARIA_STEPS)
}

/**
 * 換聲部：魔王唱低八度（男低音）；被縮小的人唱高八度（滑稽的小聲音）。
 */
export function voicedFreq(freq: number, big: boolean, small: boolean) {
  if (big && !small) return freq / 2
  if (small && !big) return freq * 2
  return freq
}

/** 把 C 大調的音移到主音 major（0＝C）：往上或往下取最近的方向，音域不會跑太遠 */
export function transposeTo(freq: number, major: number) {
  const k = ((Math.round(major) % 12) + 12) % 12
  return freq * 2 ** ((k > 6 ? k - 12 : k) / 12)
}
