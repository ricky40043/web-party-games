import { UNLIT_OVERRIDE_CHARACTERS } from '@/sdk/three/character-model'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'

const ANIMAL_PORTRAIT_IDS = [
  'bunny',
  'bear',
  'cat',
  'frog',
  'fox',
  'penguin',
  'panda',
  'chick',
  'otter',
  'dino',
  'owl',
  'pig',
] as const

/** 已是頭肩特寫的立繪，在小圓形頭像中無須再放大，避免裁切耳朵或頭部。 */
export const CLOSEUP_PORTRAIT_CHARACTERS: ReadonlySet<string> = new Set([
  ...ANIMAL_PORTRAIT_IDS,
  ...UNLIT_OVERRIDE_CHARACTERS,
  'pikachu',
])

/** 判斷角色在圓形小頭像中是否需要放大並對準頭部（適用半身人型立繪如 zoro、sanji、law、vroid-*）。 */
export function shouldZoomAvatarHead(character: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, character)) return false
  return !CLOSEUP_PORTRAIT_CHARACTERS.has(character)
}

/** 頭像背景樣式：圓形小頭像改用柔亮光暈透出外層代表色，讓深色頭巾／黑髮輪廓清楚；卡片則採較亮漸層底。 */
export function portraitBgClass(avatar: boolean): string {
  if (avatar) {
    return 'bg-[radial-gradient(circle_at_50%_32%,rgba(255,255,255,0.72),rgba(241,245,249,0.28)_62%,rgba(15,23,42,0.12)_100%)]'
  }
  return 'rounded-lg border border-white/15 bg-[radial-gradient(circle_at_50%_28%,#475569_0%,#312e81_68%,#1e1b4b_100%)] shadow-sm'
}

export function portraitImgClass(character: string, opts: { view?: 'head' | 'full'; avatar?: boolean } = {}): string {
  const base = portraitBgClass(Boolean(opts.avatar))
  if (opts.view === 'full') return `${base} object-contain`
  if (opts.avatar && shouldZoomAvatarHead(character)) {
    return `${base} object-cover object-top origin-[50%_10%] scale-[1.68]`
  }
  return `${base} object-cover`
}
