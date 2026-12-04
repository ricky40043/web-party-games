package match

import (
	"testing"
	"time"
)

var t0 = time.Unix(1_700_000_000, 0)

func startPlaying(t *testing.T, m *Match, practice bool) *Round {
	t.Helper()
	r, err := m.Begin(practice, []string{"a", "b"}, 10, t0)
	if err != nil {
		t.Fatal(err)
	}
	if m.StartPlaying(r.RoundID, t0.Add(time.Second)) {
		t.Fatal("倒數還沒結束不應開始")
	}
	if !m.StartPlaying(r.RoundID, t0.Add(3*time.Second)) {
		t.Fatal("倒數結束應開始")
	}
	return r
}

func TestFullMatchFlow(t *testing.T) {
	m := New([]string{"g1", "g2"}, []string{"a", "b"}, DefaultTiming())
	r := startPlaying(t, m, false)
	res, already, err := m.Settle(r.RoundID, map[string]float64{"a": 5, "b": 3}, false, nil, nil)
	if err != nil || already {
		t.Fatal(err, already)
	}
	if res.Entries[0].PlayerID != "a" || m.Totals["a"] != 100 || m.Totals["b"] != 80 {
		t.Fatalf("結算錯誤: %+v %+v", res, m.Totals)
	}
	if fin, err := m.Next(); fin || err != nil {
		t.Fatal(fin, err)
	}
	if m.Round.GameID != "g2" || m.Round.Phase != PhaseInstructions {
		t.Fatalf("應進第二款說明: %+v", m.Round)
	}
	r2 := startPlaying(t, m, false)
	if _, _, err := m.Settle(r2.RoundID, map[string]float64{"a": 1, "b": 9}, false, nil, nil); err != nil {
		t.Fatal(err)
	}
	if fin, _ := m.Next(); !fin || !m.Finished {
		t.Fatal("兩款打完應結束")
	}
	st := m.Standings()
	if st[0].Total != 180 || st[0].Rank != 1 || st[1].Rank != 1 {
		t.Fatalf("同分 180 應並列第一: %+v", st)
	}
}

func TestSettleIsIdempotent(t *testing.T) {
	m := New([]string{"g1"}, []string{"a", "b"}, DefaultTiming())
	r := startPlaying(t, m, false)
	first, _, _ := m.Settle(r.RoundID, map[string]float64{"a": 5, "b": 3}, false, nil, nil)
	again, already, err := m.Settle(r.RoundID, map[string]float64{"a": 0, "b": 99}, false, nil, nil)
	if err != nil || !already || again != first {
		t.Fatal("重複結算應回傳第一次的結果", err, already)
	}
	if m.Totals["a"] != 100 || m.Totals["b"] != 80 || len(m.History) != 1 {
		t.Fatalf("重複結算不應再加分: %+v", m.Totals)
	}
}

func TestStaleRoundRejected(t *testing.T) {
	m := New([]string{"g1", "g2"}, []string{"a", "b"}, DefaultTiming())
	r := startPlaying(t, m, false)
	_, _, _ = m.Settle(r.RoundID, map[string]float64{"a": 1}, false, nil, nil)
	_, _ = m.Next()
	r2 := startPlaying(t, m, false)
	if err := m.AcceptInput("a", r.RoundID, "g1", 99); err != ErrStaleRound {
		t.Fatalf("上一回合的輸入應被拒: %v", err)
	}
	if _, _, err := m.Settle("bogus", nil, false, nil, nil); err != ErrStaleRound {
		t.Fatalf("不存在的 roundId 應被拒: %v", err)
	}
	if err := m.AcceptInput("a", r2.RoundID, "g1", 1); err != ErrWrongGame {
		t.Fatalf("gameId 不符應被拒: %v", err)
	}
}

func TestInputValidation(t *testing.T) {
	m := New([]string{"g1"}, []string{"a", "b"}, DefaultTiming())
	r, _ := m.Begin(false, []string{"a", "b"}, 10, t0)
	if err := m.AcceptInput("a", r.RoundID, "g1", 1); err != ErrBadPhase {
		t.Fatalf("倒數中不收輸入: %v", err)
	}
	m.StartPlaying(r.RoundID, t0.Add(3*time.Second))
	if err := m.AcceptInput("a", r.RoundID, "g1", 1); err != nil {
		t.Fatal(err)
	}
	if err := m.AcceptInput("a", r.RoundID, "g1", 1); err != ErrStaleSeq {
		t.Fatalf("重複序號應被拒: %v", err)
	}
	if err := m.AcceptInput("a", r.RoundID, "g1", 5); err != nil {
		t.Fatal(err)
	}
	if err := m.AcceptInput("a", r.RoundID, "g1", 3); err != ErrStaleSeq {
		t.Fatalf("亂序的舊序號應被拒: %v", err)
	}
	if err := m.AcceptInput("late", r.RoundID, "g1", 1); err != ErrNotInRoster {
		t.Fatalf("名單外應被拒: %v", err)
	}
	_ = m.Pause(r.RoundID, ReasonHost, t0.Add(5*time.Second))
	if err := m.AcceptInput("b", r.RoundID, "g1", 1); err != ErrBadPhase {
		t.Fatalf("暫停中不收輸入: %v", err)
	}
}

func TestPracticeDoesNotScore(t *testing.T) {
	m := New([]string{"g1"}, []string{"a", "b"}, DefaultTiming())
	r := startPlaying(t, m, true)
	res, _, err := m.Settle(r.RoundID, map[string]float64{"a": 5, "b": 3}, false, nil, nil)
	if err != nil || !res.Practice {
		t.Fatal(err)
	}
	if m.Totals["a"] != 0 || len(m.History) != 0 {
		t.Fatal("試玩不應計分")
	}
	if m.Round.Phase != PhaseInstructions || m.Round.PracticeRun != 1 || m.Round.RoundID != "" {
		t.Fatalf("試玩後應回到說明: %+v", m.Round)
	}
	r2 := startPlaying(t, m, false)
	if r2.RoundID == r.RoundID {
		t.Fatal("正式回合必須是新的 roundId")
	}
	if err := m.AcceptInput("a", r.RoundID, "g1", 100); err != ErrStaleRound {
		t.Fatal("試玩的輸入不能進正式回合")
	}
}

func TestPauseExtendsDeadline(t *testing.T) {
	m := New([]string{"g1"}, []string{"a"}, DefaultTiming())
	r := startPlaying(t, m, false)
	before := r.EndsAt
	_ = m.Pause(r.RoundID, ReasonHost, t0.Add(5*time.Second))
	_ = m.Resume(r.RoundID, t0.Add(25*time.Second))
	if r.EndsAt-before != 20_000 {
		t.Fatalf("暫停 20 秒截止應順延 20 秒，實際 %d", r.EndsAt-before)
	}
	if r.Phase != PhasePlaying {
		t.Fatal("應回到遊玩")
	}
}

func TestAbortAndSkip(t *testing.T) {
	m := New([]string{"g1", "g2"}, []string{"a"}, DefaultTiming())
	if err := m.Abort("", ReasonHost); err != nil {
		t.Fatal("說明階段可直接跳過", err)
	}
	if _, err := m.Next(); err != nil {
		t.Fatal(err)
	}
	r := startPlaying(t, m, false)
	if err := m.Abort(r.RoundID, ReasonTimeout); err != nil {
		t.Fatal(err)
	}
	if _, _, err := m.Settle(r.RoundID, map[string]float64{"a": 1}, false, nil, nil); err != ErrBadPhase {
		t.Fatalf("作廢後不能結算: %v", err)
	}
	if fin, _ := m.Next(); !fin {
		t.Fatal("應結束")
	}
	if m.Totals["a"] != 0 {
		t.Fatal("作廢回合不計分")
	}
}

func TestScaledRoundDeadline(t *testing.T) {
	for _, tc := range []struct {
		scale    float64
		duration float64
	}{
		{0.5, 2.5},
		{1, 5},
		{2, 10},
	} {
		m := New([]string{"g1"}, []string{"a", "b"}, DefaultTiming())
		r, err := m.BeginScaled(false, []string{"a", "b"}, 5, tc.scale, t0)
		if err != nil || r.Duration != tc.duration || r.TimeScale != tc.scale {
			t.Fatalf("倍率 %v：回合時間錯誤 %+v %v", tc.scale, r, err)
		}
		start := t0.Add(3 * time.Second)
		if !m.StartPlaying(r.RoundID, start) {
			t.Fatal("開始失敗")
		}
		want := start.Add(time.Duration(tc.duration*1000)*time.Millisecond + m.Timing.Grace).UnixMilli()
		if r.EndsAt != want {
			t.Fatalf("倍率 %v：deadline=%d want=%d", tc.scale, r.EndsAt, want)
		}
	}
}

func TestRejectInvalidTimeScale(t *testing.T) {
	for _, scale := range []float64{0, -1, 0.49, 2.01, 99} {
		m := New([]string{"g1"}, []string{"a", "b"}, DefaultTiming())
		if _, err := m.BeginScaled(false, []string{"a", "b"}, 5, scale, t0); err == nil || m.Round.Phase != PhaseInstructions {
			t.Fatalf("不合法倍率 %v 不可開始", scale)
		}
	}
}
