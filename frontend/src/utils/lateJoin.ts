import type { RoundView, Snapshot } from '@/stores/room'

/** 不在目前回合名單裡的人，最快什麼時候能上場 */
export type EntryTiming = 'this' | 'afterPractice' | 'next' | 'afterMatch'

/** 名單在主持人按「開始」那一刻才鎖定，所以說明階段加入的人這一款就能玩 */
export function entryTiming(status: Snapshot['status'], round: RoundView | null): EntryTiming {
  if (status !== 'playing' || !round) return 'afterMatch'
  if (round.phase === 'instructions') return 'this'
  if (round.practice && ['countdown', 'playing', 'paused'].includes(round.phase)) return 'afterPractice'
  return round.index + 1 < round.total ? 'next' : 'afterMatch'
}

/** 電視上的加入提示 */
export const joinedNotice = (name: string, timing: EntryTiming) =>
  `${name} 已加入，${{ this: '這一款就上場', afterPractice: '試玩結束就上場', next: '下一款上場', afterMatch: '下一場上場' }[timing]}`

/** 手機上的觀戰提示 */
export const waitingText: Record<EntryTiming, { title: string; detail: string }> = {
  this: { title: '你已加入！', detail: '主持人按開始，你就能一起玩' },
  afterPractice: { title: '👀 現在是試玩，先觀戰', detail: '試玩結束、正式開始時你就能上場' },
  next: { title: '👀 這一款你先觀戰', detail: '下一款會自動上場，不用重新整理' },
  afterMatch: { title: '👀 這是最後一款，先觀戰', detail: '這場沒有下一款了。頒獎後等主持人回大廳，就能一起玩下一場' },
}
