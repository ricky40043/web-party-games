// Package ratelimit 是給每條連線用的 token bucket。只在 readPump 的 goroutine 裡使用，不需要鎖。
package ratelimit

import "time"

// Bucket 每秒補 rate 個 token，最多存 burst 個
type Bucket struct {
	rate   float64
	burst  float64
	tokens float64
	last   time.Time
	now    func() time.Time
}

// New 建立 bucket，一開始是滿的
func New(rate, burst float64) *Bucket {
	return &Bucket{rate: rate, burst: burst, tokens: burst, now: time.Now}
}

// WithClock 測試用：換掉時鐘
func (b *Bucket) WithClock(now func() time.Time) *Bucket {
	b.now = now
	return b
}

// Allow 拿一個 token；拿不到回 false
func (b *Bucket) Allow() bool {
	now := b.now()
	if !b.last.IsZero() {
		b.tokens += now.Sub(b.last).Seconds() * b.rate
		if b.tokens > b.burst {
			b.tokens = b.burst
		}
	}
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}
