/**
 * 伺服器時鐘估計：PING 帶出 Date.now()，PONG 帶回 serverTime，
 * offset = serverTime + rtt/2 - 收到時的本機時間。取最近樣本中 RTT 最小的那個，最不受排隊延遲影響。
 */
export class ServerClock {
  private samples: { rtt: number; offset: number }[] = []
  offset = 0
  rtt = 0
  synced = false

  addSample(sentAt: number, serverTime: number, receivedAt: number) {
    const rtt = Math.max(0, receivedAt - sentAt)
    this.samples.push({ rtt, offset: serverTime + rtt / 2 - receivedAt })
    if (this.samples.length > 12) this.samples.shift()
    const best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a))
    this.offset = best.offset
    const sorted = this.samples.map((s) => s.rtt).sort((a, b) => a - b)
    this.rtt = sorted[Math.floor(sorted.length / 2)]
    this.synced = true
  }

  now(local = Date.now()) {
    return local + this.offset
  }
}

export const serverClock = new ServerClock()
