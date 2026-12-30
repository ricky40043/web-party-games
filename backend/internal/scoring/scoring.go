// Package scoring 把各遊戲自己的原始分數（Raw Score）換算成平台的名次與 Party Score。
package scoring

import (
	"math"
	"sort"
)

// PartyPoints 第 1～8 名的平台積分。第 9 名以後（理論上不會發生）給 0。
var PartyPoints = []int{100, 80, 65, 50, 40, 30, 20, 10}

// PointsForRank 名次（1 起算）對應的積分
func PointsForRank(rank int) int {
	if rank < 1 || rank > len(PartyPoints) {
		return 0
	}
	return PartyPoints[rank-1]
}

// Entry 一位玩家在一回合的結算
type Entry struct {
	PlayerID     string  `json:"playerId"`
	Raw          float64 `json:"raw"`
	HasScore     bool    `json:"hasScore"`
	Rank         int     `json:"rank"`
	Points       int     `json:"points"`
	TeamID       string  `json:"teamId,omitempty"`
	TeamRank     int     `json:"teamRank,omitempty"`
	Contribution int     `json:"contribution,omitempty"` // 團隊遊戲的個人貢獻加分
}

// Input 回合結算的輸入
type Input struct {
	IntegerTeamAverage bool               // 每人回報整數成績除以本隊人數
	Roster             []string           // 本回合名單（順序只影響輸出順序）
	Scores             map[string]float64 // 主畫面回報的原始分數；名單外的會被忽略
	LowerIsBetter      bool
	Teams              map[string]string // playerId → teamId；nil 代表個人賽
}

// MaxContribution 團隊遊戲裡個人貢獻最多能多拿幾分
const MaxContribution = 20

// Rank 依原始分數排名並給分。
//
//   - 同分同名次（1、1、3），同名次拿同樣積分
//   - 沒有分數的玩家（斷線、主畫面沒回報）排在最後，全部同名次
//   - 團隊遊戲：以隊伍總分排名，隊員都拿隊伍名次的積分，再依隊內貢獻比例加 0～MaxContribution 分
func Rank(in Input) []Entry {
	if len(in.Teams) > 0 {
		return rankTeams(in)
	}

	entries := make([]Entry, 0, len(in.Roster))
	for _, id := range in.Roster {
		raw, ok := in.Scores[id]
		entries = append(entries, Entry{PlayerID: id, Raw: raw, HasScore: ok})
	}
	sort.SliceStable(entries, func(i, j int) bool {
		return better(entries[i].Raw, entries[i].HasScore, entries[j].Raw, entries[j].HasScore, in.LowerIsBetter)
	})
	for i := range entries {
		if i > 0 && same(entries[i].Raw, entries[i].HasScore, entries[i-1].Raw, entries[i-1].HasScore) {
			entries[i].Rank = entries[i-1].Rank
		} else {
			entries[i].Rank = i + 1
		}
		entries[i].Points = PointsForRank(entries[i].Rank)
	}
	return entries
}

// better a 是否排在 b 前面。沒有分數的一律墊底。
func better(va float64, oka bool, vb float64, okb bool, lowerIsBetter bool) bool {
	if oka != okb {
		return oka
	}
	if !oka {
		return false
	}
	if lowerIsBetter {
		return va < vb
	}
	return va > vb
}

// same 兩個分數是否同名次
func same(va float64, oka bool, vb float64, okb bool) bool {
	return oka == okb && (!oka || va == vb)
}

// 把各自除過隊伍人數的成績還原成整數，再乘對方人數比較平均值。
func crossProduct(shares []float64, otherSize int) (float64, bool) {
	n := float64(len(shares))
	var sum int64
	for _, raw := range shares {
		value := math.Round(raw * n)
		if value/n != raw || math.Abs(value) >= 1<<53 {
			return 0, false
		}
		sum += int64(value)
		if sum <= -(1<<53) || sum >= 1<<53 {
			return 0, false
		}
	}
	product := sum * int64(otherSize)
	return float64(product), product > -(1<<53) && product < 1<<53
}

func rankTeams(in Input) []Entry {
	type team struct {
		id        string
		total     float64
		rankValue float64
		shares    []float64
		any       bool
	}
	teamIdx := map[string]int{}
	teams := []team{}
	for _, id := range in.Roster {
		tid := in.Teams[id]
		if tid == "" {
			tid = "solo:" + id // 沒分到隊的人自成一隊，不讓他白拿別隊的分
		}
		if _, ok := teamIdx[tid]; !ok {
			teamIdx[tid] = len(teams)
			teams = append(teams, team{id: tid})
		}
		t := &teams[teamIdx[tid]]
		if in.IntegerTeamAverage {
			t.shares = append(t.shares, in.Scores[id])
		}
		if raw, ok := in.Scores[id]; ok {
			t.total += raw
			t.any = true
		}
	}

	// 兩隊都可還原才改用交叉乘積。個人貢獻沿用原始 total。
	for i := range teams {
		teams[i].rankValue = teams[i].total
	}
	if in.IntegerTeamAverage && len(teams) == 2 {
		a, b := teams[0].shares, teams[1].shares
		left, okA := crossProduct(a, len(b))
		right, okB := crossProduct(b, len(a))
		if okA && okB {
			teams[0].rankValue, teams[1].rankValue = left, right
		}
	}
	sort.SliceStable(teams, func(i, j int) bool {
		return better(teams[i].rankValue, teams[i].any, teams[j].rankValue, teams[j].any, in.LowerIsBetter)
	})
	teamRank := make(map[string]int, len(teams))
	for i, t := range teams {
		if i > 0 && same(t.rankValue, t.any, teams[i-1].rankValue, teams[i-1].any) {
			teamRank[t.id] = teamRank[teams[i-1].id]
		} else {
			teamRank[t.id] = i + 1
		}
	}

	totals := map[string]float64{}
	for _, t := range teams {
		totals[t.id] = t.total
	}

	entries := make([]Entry, 0, len(in.Roster))
	for _, id := range in.Roster {
		tid := in.Teams[id]
		if tid == "" {
			tid = "solo:" + id
		}
		raw, ok := in.Scores[id]
		rank := teamRank[tid]
		e := Entry{PlayerID: id, Raw: raw, HasScore: ok, TeamID: tid, TeamRank: rank, Rank: rank, Points: PointsForRank(rank)}
		// 貢獻加分只在「越高越好」且隊伍總分為正時有意義
		if ok && !in.LowerIsBetter && totals[tid] > 0 && raw > 0 {
			e.Contribution = int(float64(MaxContribution)*raw/totals[tid] + 0.5)
			e.Points += e.Contribution
		}
		entries = append(entries, e)
	}
	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].Rank != entries[j].Rank {
			return entries[i].Rank < entries[j].Rank
		}
		return entries[i].Contribution > entries[j].Contribution
	})
	return entries
}

// Standing 累計排行榜的一列
type Standing struct {
	PlayerID string `json:"playerId"`
	Total    int    `json:"total"`
	Rank     int    `json:"rank"`
}

// Standings 依累計總分排名（同分同名次）
func Standings(order []string, totals map[string]int) []Standing {
	out := make([]Standing, 0, len(order))
	for _, id := range order {
		out = append(out, Standing{PlayerID: id, Total: totals[id]})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Total > out[j].Total })
	for i := range out {
		if i > 0 && out[i].Total == out[i-1].Total {
			out[i].Rank = out[i-1].Rank
		} else {
			out[i].Rank = i + 1
		}
	}
	return out
}
