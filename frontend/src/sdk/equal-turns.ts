/**
 * 輪流出手的遊戲：結束時每位在線玩家的出手次數相同。
 * 平常依座位輪流；時間不夠再走一圈（或已宣告收尾）時，只讓次數較少的人補，補齊就結束。
 */
export interface TurnRotation {
  /** 座位順序 */
  ids: readonly string[]
  turnsOf(id: string): number
  isOnline(id: string): boolean
  /** 剛出手（或剛離線）的人；從下一個座位找起 */
  from: string
  closing: boolean
  /** 距離強制結算還有幾秒 */
  timeLeft: number
  /** 一次出手最久幾秒 */
  turnSec: number
}

/** 換幀與換手的誤差 */
const TURN_MARGIN_SEC = 0.1

/** 在線玩家都補到 target 次，最久還要幾秒 */
function secondsToReach(r: TurnRotation, target: number): number {
  let turns = 0
  for (const id of r.ids) if (r.isOnline(id)) turns += Math.max(0, target - r.turnsOf(id))
  return turns * (r.turnSec + TURN_MARGIN_SEC)
}

const mostTurns = (r: TurnRotation) => Math.max(0, ...r.ids.map((id) => r.turnsOf(id)))

/** 是否還差人沒補齊 */
export const turnsUneven = (r: TurnRotation): boolean => secondsToReach(r, mostTurns(r)) > 0

/** 下一位；id 為 null 代表次數已相同、可以結算。沒有人在線時由呼叫端等人回來。 */
export function nextTurn(r: TurnRotation): { id: string | null; closing: boolean } {
  const n = r.ids.length
  const start = r.ids.indexOf(r.from)
  const seats = Array.from({ length: n }, (_, i) => r.ids[(start + 1 + i) % n]).filter((id) => r.isOnline(id))
  const most = mostTurns(r)
  if (!r.closing && seats.length) {
    const id = seats[0]
    // 先確認讓這位出手後，仍來得及把其他人補齊
    if (secondsToReach(r, Math.max(most, r.turnsOf(id) + 1)) <= r.timeLeft) return { id, closing: false }
  }
  return { id: seats.find((id) => r.turnsOf(id) < most) ?? null, closing: true }
}

/** 換題時目前這位最多能重新拿到幾秒，超過會讓後面的人補不完 */
export function turnBudget(r: TurnRotation, current: string): number {
  const target = Math.max(mostTurns(r), r.turnsOf(current) + 1)
  return r.timeLeft - secondsToReach(r, target) + r.turnSec
}
