/*
 * 顯示能力不足時（軟體繪圖、內建顯示卡太弱），瀏覽器會把來不及畫的畫面一張張排隊。
 * 遊戲結束要關閉 3D 畫面時，得等整排畫完才輪到成績頁，曾經因此停住 20～30 秒。
 * 這裡追蹤已送出但還沒畫完的張數，落後時先不送新畫面；時間、輸入、計分照常推進。
 */

/** 正常電腦常有 1～2 張在排隊；超過這個數且最舊的一張等了一陣子，才算落後 */
const MAX_PENDING = 3
const PENDING_MS = 50
/** 最舊的一張等超過這麼久，代表畫一張就很慢，之後一次只送一張 */
const SLOW_MS = 250

/** 提示出現那一格一定要送去畫；但排隊最多到這個數，免得又累積起來 */
const MAX_CUE_PENDING = 2

let frame = 0
let live = false
let cue = false

/** 剛發出新提示（例如「拔槍！」）：下一次要畫時不跳過，主畫面才不會比手機慢 */
export function cueFrame() {
  cue = true
}

/** 正式遊戲迴圈的一格。逐格推進（測試、封面擷取）不經過這裡，每一格都會畫。 */
export function liveFrame(run: () => void) {
  frame++
  live = true
  try {
    run()
  } finally {
    live = false
  }
}

export class GpuPacer {
  private readonly pending: { sync: WebGLSync; at: number }[] = []
  private slow = false
  private decidedFrame = -1
  private decision = false

  constructor(private readonly gl: WebGL2RenderingContext, private readonly now = () => performance.now()) {}

  /** 這一格要不要跳過不畫；同一格問幾次答案都一樣 */
  shouldSkip(): boolean {
    if (!live || typeof this.gl.fenceSync !== 'function') return false
    if (this.decidedFrame === frame) return this.decision
    this.decidedFrame = frame
    this.decision = this.behind() && !(cue && this.pending.length < MAX_CUE_PENDING)
    if (!this.decision) cue = false
    return this.decision
  }

  private behind(): boolean {
    const gl = this.gl
    if (gl.isContextLost()) {
      this.pending.length = 0
      return false
    }
    while (this.pending.length && gl.getSyncParameter(this.pending[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) {
      const done = this.pending.shift()!
      this.slow = this.now() - done.at > SLOW_MS
      gl.deleteSync(done.sync)
    }
    if (!this.pending.length) return false
    const waited = this.now() - this.pending[0].at
    if (waited > SLOW_MS) this.slow = true
    return this.slow || (this.pending.length >= MAX_PENDING && waited > PENDING_MS)
  }

  /** 畫完一格後呼叫，記下這一張何時送出 */
  submitted() {
    if (!live || typeof this.gl.fenceSync !== 'function' || this.gl.isContextLost()) return
    const sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!sync) return
    this.pending.push({ sync, at: this.now() })
    this.gl.flush()
  }

  dispose() {
    for (const { sync } of this.pending) this.gl.deleteSync(sync)
    this.pending.length = 0
  }
}
