// Package match 是比賽與回合的狀態機。純邏輯、不碰 I/O、時間由呼叫端傳入，
// 呼叫端（ws 套件）必須在持有 room.mu 時呼叫這裡的任何方法。
package match

import (
	"errors"
	"math"
	"time"

	"party-games/internal/scoring"

	"github.com/google/uuid"
)

// Phase 回合階段
type Phase string

const (
	PhaseInstructions Phase = "instructions" // 主畫面播說明，等房主按開始（或試玩）
	PhaseCountdown    Phase = "countdown"    // 3、2、1
	PhasePlaying      Phase = "playing"
	PhasePaused       Phase = "paused"
	PhaseSettled      Phase = "settled" // 正式回合已結算
	PhaseAborted      Phase = "aborted" // 跳過、逾時、房主失聯
)

// Timing 回合相關的時間設定。每場比賽各帶一份（測試可以縮短，不必改全域變數）。
type Timing struct {
	Countdown time.Duration // 3、2、1
	Grace     time.Duration // 遊戲表定秒數之外的寬限；超過還沒結果就作廢，避免無限進行
	HostLost  time.Duration // 房主斷線多久後作廢當前回合
	MaxPause  time.Duration // 房主手動暫停的上限
}

// DefaultTiming 正式環境的時間設定
func DefaultTiming() Timing {
	return Timing{Countdown: 3 * time.Second, Grace: 30 * time.Second, HostLost: 60 * time.Second, MaxPause: 10 * time.Minute}
}

// 暫停與作廢原因
const (
	ReasonHost             = "host"
	ReasonHostDisconnected = "host_disconnected"
	ReasonTimeout          = "timeout"
	ReasonHostLost         = "host_lost"
	ReasonPauseTooLong     = "pause_too_long"
)

var (
	ErrBadPhase    = errors.New("目前的階段不能做這個操作")
	ErrStaleRound  = errors.New("這個回合已經過期")
	ErrWrongGame   = errors.New("輸入的遊戲與目前回合不符")
	ErrNotInRoster = errors.New("你不在這個回合的名單裡")
	ErrStaleSeq    = errors.New("輸入序號過期或重複")
	ErrFinished    = errors.New("比賽已經結束")
)

// Round 一個回合（同一款遊戲的試玩與正式各是一個回合）
type Round struct {
	RoundID     string         `json:"roundId"`
	GameID      string         `json:"gameId"`
	Index       int            `json:"index"`
	Total       int            `json:"total"`
	Practice    bool           `json:"practice"`
	Phase       Phase          `json:"phase"`
	Roster      []string       `json:"roster"`
	Duration    float64        `json:"duration"`
	TimeScale   float64        `json:"timeScale"`
	Options     map[string]int `json:"options,omitempty"`
	StartsAt    int64          `json:"startsAt,omitempty"` // 伺服器毫秒：倒數結束、開始遊玩的時間
	EndsAt      int64          `json:"endsAt,omitempty"`   // 伺服器毫秒：截止時間（含寬限）
	PausedAt    int64          `json:"pausedAt,omitempty"`
	PauseReason string         `json:"pauseReason,omitempty"`
	AbortReason string         `json:"abortReason,omitempty"`
	PracticeRun int            `json:"practiceRun"` // 這款已經試玩過幾次

	IntegerTeamAverage bool `json:"-"`

	resumeTo Phase
	lastSeq  map[string]int64
	inRoster map[string]bool
}

// Result 一個回合的結算
type Result struct {
	RoundID       string            `json:"roundId"`
	GameID        string            `json:"gameId"`
	Index         int               `json:"index"`
	Practice      bool              `json:"practice"`
	LowerIsBetter bool              `json:"lowerIsBetter"`
	Entries       []scoring.Entry   `json:"entries"`
	Details       map[string]string `json:"details,omitempty"`
}

// Match 一場比賽
type Match struct {
	MatchID    string         `json:"matchId"`
	Playlist   []string       `json:"playlist"`
	Index      int            `json:"index"`
	Round      *Round         `json:"round"`
	History    []Result       `json:"history"`
	Totals     map[string]int `json:"totals"`
	Order      []string       `json:"order"` // 參賽者（加入順序），排行榜用
	Finished   bool           `json:"finished"`
	SoloMobile bool           `json:"-"` // 手機單人模式：僅真人不足兩人時補靜止對手
	Timing     Timing         `json:"-"`

	settled map[string]*Result // roundId → 結算，冪等的依據（含試玩）
	waiting map[string]bool    // 開賽後才加入、還沒上過正式回合的人
}

// New 開一場新比賽，停在第一款的說明階段
func New(playlist []string, players []string, timing Timing) *Match {
	m := &Match{
		Timing:   timing,
		MatchID:  uuid.NewString(),
		Playlist: append([]string(nil), playlist...),
		Totals:   make(map[string]int),
		History:  make([]Result, 0),
		settled:  make(map[string]*Result),
		waiting:  make(map[string]bool),
	}
	for _, p := range players {
		m.AddPlayer(p)
	}
	clear(m.waiting) // 開賽時就在的人不算中途加入
	m.Round = m.instructions(0, 0)
	return m
}

func (m *Match) instructions(index, practiceRun int) *Round {
	return &Round{
		GameID:      m.Playlist[index],
		Index:       index,
		Total:       len(m.Playlist),
		Phase:       PhaseInstructions,
		PracticeRun: practiceRun,
	}
}

// AddPlayer 中途加入的人從下一個回合開始參賽
func (m *Match) AddPlayer(id string) {
	if _, ok := m.Totals[id]; ok {
		return
	}
	m.Totals[id] = 0
	m.waiting[id] = true
	m.Order = append(m.Order, id)
}

// RemovePlayer 被踢或主動離開
func (m *Match) RemovePlayer(id string) {
	delete(m.Totals, id)
	delete(m.waiting, id)
	for i, p := range m.Order {
		if p == id {
			m.Order = append(m.Order[:i], m.Order[i+1:]...)
			break
		}
	}
}

func ms(t time.Time) int64 { return t.UnixMilli() }

// Begin 房主按開始（或試玩）：產生新的 roundId，進入倒數
func (m *Match) Begin(practice bool, roster []string, duration int, now time.Time) (*Round, error) {
	return m.BeginScaled(practice, roster, duration, 1, now)
}

// BeginScaled 鎖定本回合時間倍率，duration 仍為目錄預設秒數。
func (m *Match) BeginScaled(practice bool, roster []string, duration int, scale float64, now time.Time) (*Round, error) {
	if !(scale >= 0.5 && scale <= 2) {
		return nil, errors.New("遊戲時間倍率必須介於 0.5 到 2")
	}
	if m.Finished {
		return nil, ErrFinished
	}
	r := m.Round
	if r == nil || r.Phase != PhaseInstructions {
		return nil, ErrBadPhase
	}
	r.RoundID = uuid.NewString()
	r.Practice = practice
	r.Roster = append([]string(nil), roster...)
	r.inRoster = make(map[string]bool, len(roster))
	for _, id := range roster {
		r.inRoster[id] = true
		if !practice {
			delete(m.waiting, id)
		}
	}
	r.lastSeq = make(map[string]int64, len(roster))
	r.TimeScale = scale
	r.Duration = float64(duration) * scale
	r.Phase = PhaseCountdown
	r.StartsAt = ms(now.Add(m.Timing.Countdown))
	r.EndsAt = 0
	r.PausedAt = 0
	r.PauseReason = ""
	return r, nil
}

// StartPlaying 倒數結束。回傳 false 代表這個計時器已經過期（回合換了或被暫停）
func (m *Match) StartPlaying(roundID string, now time.Time) bool {
	r := m.Round
	if r == nil || r.RoundID != roundID || r.Phase != PhaseCountdown || ms(now) < r.StartsAt {
		return false
	}
	r.Phase = PhasePlaying
	r.EndsAt = ms(now.Add(time.Duration(math.Round(r.Duration*1000))*time.Millisecond + m.Timing.Grace))
	return true
}

// Pause 倒數或遊玩中暫停
func (m *Match) Pause(roundID, reason string, now time.Time) error {
	r := m.Round
	if r == nil || r.RoundID != roundID {
		return ErrStaleRound
	}
	if r.Phase != PhaseCountdown && r.Phase != PhasePlaying {
		return ErrBadPhase
	}
	r.resumeTo = r.Phase
	r.Phase = PhasePaused
	r.PausedAt = ms(now)
	r.PauseReason = reason
	return nil
}

// Resume 繼續；暫停的時間要從倒數與截止時間裡扣回來
func (m *Match) Resume(roundID string, now time.Time) error {
	r := m.Round
	if r == nil || r.RoundID != roundID {
		return ErrStaleRound
	}
	if r.Phase != PhasePaused {
		return ErrBadPhase
	}
	paused := ms(now) - r.PausedAt
	r.Phase = r.resumeTo
	if r.Phase == PhaseCountdown {
		// 倒數重新從 3 開始，比接著剩下的秒數直覺
		r.StartsAt = ms(now.Add(m.Timing.Countdown))
	} else {
		r.EndsAt += paused
	}
	r.PausedAt = 0
	r.PauseReason = ""
	return nil
}

// AcceptInput 驗證一則玩家輸入。只有通過的才會轉給房主。
func (m *Match) AcceptInput(playerID, roundID, gameID string, seq int64) error {
	r := m.Round
	if r == nil || r.RoundID == "" || r.RoundID != roundID {
		return ErrStaleRound
	}
	if r.GameID != gameID {
		return ErrWrongGame
	}
	if r.Phase != PhasePlaying {
		return ErrBadPhase
	}
	if !r.inRoster[playerID] {
		return ErrNotInRoster
	}
	if seq <= r.lastSeq[playerID] {
		return ErrStaleSeq
	}
	r.lastSeq[playerID] = seq
	return nil
}

// InRoster 玩家是否在目前回合名單（給 HOST_TO_PLAYERS 等用）
func (m *Match) InRoster(playerID string) bool {
	return m.Round != nil && m.Round.inRoster[playerID]
}

// Settle 冪等結算。同一個 roundId 第二次呼叫回傳第一次的結果與 already = true，不會重複加分。
func (m *Match) Settle(roundID string, scores map[string]float64, lowerIsBetter bool, teams map[string]string, details map[string]string) (res *Result, already bool, err error) {
	if prev, ok := m.settled[roundID]; ok {
		return prev, true, nil
	}
	r := m.Round
	if r == nil || r.RoundID == "" || r.RoundID != roundID {
		return nil, false, ErrStaleRound
	}
	if r.Phase != PhasePlaying && r.Phase != PhasePaused {
		return nil, false, ErrBadPhase
	}

	res = &Result{
		RoundID:       r.RoundID,
		GameID:        r.GameID,
		Index:         r.Index,
		Practice:      r.Practice,
		LowerIsBetter: lowerIsBetter,
		Entries:       scoring.Rank(scoring.Input{Roster: r.Roster, Scores: scores, LowerIsBetter: lowerIsBetter, Teams: teams, IntegerTeamAverage: r.IntegerTeamAverage}),
		Details:       details,
	}
	m.settled[roundID] = res

	if r.Practice {
		// 試玩不計分，回到同一款的說明，讓房主決定再試一次或正式開始
		m.Round = m.instructions(r.Index, r.PracticeRun+1)
		return res, false, nil
	}

	for _, e := range res.Entries {
		if _, ok := m.Totals[e.PlayerID]; ok {
			m.Totals[e.PlayerID] += e.Points
		}
	}
	m.History = append(m.History, *res)
	r.Phase = PhaseSettled
	return res, false, nil
}

// Abort 作廢目前回合（不計分）。試玩回合作廢就回到說明。
func (m *Match) Abort(roundID, reason string) error {
	r := m.Round
	if r == nil {
		return ErrBadPhase
	}
	// 說明階段還沒有 roundId，房主可以直接跳過這一款
	if r.Phase == PhaseInstructions && roundID == "" {
		r.Phase = PhaseAborted
		r.AbortReason = reason
		return nil
	}
	if r.RoundID != roundID {
		return ErrStaleRound
	}
	switch r.Phase {
	case PhaseCountdown, PhasePlaying, PhasePaused:
	default:
		return ErrBadPhase
	}
	if r.Practice {
		m.Round = m.instructions(r.Index, r.PracticeRun+1)
		m.Round.AbortReason = reason
		return nil
	}
	r.Phase = PhaseAborted
	r.AbortReason = reason
	return nil
}

// Next 進下一款。回傳 finished = true 代表比賽結束
func (m *Match) Next() (finished bool, err error) {
	if m.Finished {
		return true, nil
	}
	r := m.Round
	if r == nil || (r.Phase != PhaseSettled && r.Phase != PhaseAborted) {
		return false, ErrBadPhase
	}
	if r.Index+1 >= len(m.Playlist) {
		m.Finished = true
		return true, nil
	}
	m.Index = r.Index + 1
	m.Round = m.instructions(m.Index, 0)
	return false, nil
}

// Standings 累計排行榜。比賽結束後不列入從沒上過正式回合的中途加入者，
// 免得最後一款才來的人以 0 分站上頒獎台。
func (m *Match) Standings() []scoring.Standing {
	order := m.Order
	if m.Finished || m.Round == nil {
		order = make([]string, 0, len(m.Order))
		for _, id := range m.Order {
			if !m.waiting[id] {
				order = append(order, id)
			}
		}
	}
	return scoring.Standings(order, m.Totals)
}

// Restart 放棄目前回合、回到同一款的說明（不計分）。
// 主畫面重新整理後遊戲世界已經不在了，只能從頭來。
func (m *Match) Restart(roundID string) error {
	r := m.Round
	if r == nil || r.RoundID != roundID {
		return ErrStaleRound
	}
	switch r.Phase {
	case PhaseCountdown, PhasePlaying, PhasePaused:
	default:
		return ErrBadPhase
	}
	m.Round = m.instructions(r.Index, r.PracticeRun)
	return nil
}
