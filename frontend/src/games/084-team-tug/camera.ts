/** 旗子離中線的距離（場景單位），拉到底時繩子也剛好滑這麼遠。 */
export const FLAG_X = 7.5
/** 名牌半寬加一點邊。 */
export const NAME_MARGIN = 2.4
/** 鏡頭每退 1 單位，z=0 處可以看到的半寬（16:9、fov 40，保守值）。 */
export const HALF_WIDTH_PER_NEAR = 0.62

/**
 * 拔河鏡頭：繩子滑走時鏡頭跟著平移一半，再退到最後一位的名牌與兩支旗子都在畫面內。
 * 只往後退的話，8 人拉到底需要退到 33，角色會小到看不清。
 */
export function tugView(line: number, slide: number, aspect: number) {
  const pan = slide * 0.5
  const reach = Math.max(8.7, line + Math.abs(slide - pan) + NAME_MARGIN, FLAG_X + 1.2 + Math.abs(pan))
  return { pan, near: reach / (HALF_WIDTH_PER_NEAR * Math.min(1, aspect / (16 / 9))) }
}
