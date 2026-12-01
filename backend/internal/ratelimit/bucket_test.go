package ratelimit

import (
	"testing"
	"time"
)

func TestBucket(t *testing.T) {
	now := time.Unix(0, 0)
	b := New(10, 5).WithClock(func() time.Time { return now })
	for i := 0; i < 5; i++ {
		if !b.Allow() {
			t.Fatalf("前 5 次（burst）應放行，第 %d 次被擋", i+1)
		}
	}
	if b.Allow() {
		t.Fatal("burst 用完應被擋")
	}
	now = now.Add(300 * time.Millisecond) // 補 3 個
	n := 0
	for b.Allow() {
		n++
	}
	if n != 3 {
		t.Fatalf("300ms 應補 3 個，實際 %d", n)
	}
	now = now.Add(time.Hour)
	n = 0
	for b.Allow() {
		n++
	}
	if n != 5 {
		t.Fatalf("補滿不應超過 burst，實際 %d", n)
	}
}
