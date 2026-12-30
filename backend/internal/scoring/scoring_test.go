package scoring

import "testing"

func byID(es []Entry) map[string]Entry {
	m := map[string]Entry{}
	for _, e := range es {
		m[e.PlayerID] = e
	}
	return m
}

func TestRankDefaultPoints(t *testing.T) {
	roster := []string{"a", "b", "c", "d", "e", "f", "g", "h"}
	scores := map[string]float64{"a": 8, "b": 7, "c": 6, "d": 5, "e": 4, "f": 3, "g": 2, "h": 1}
	got := byID(Rank(Input{Roster: roster, Scores: scores}))
	want := map[string]int{"a": 100, "b": 80, "c": 65, "d": 50, "e": 40, "f": 30, "g": 20, "h": 10}
	for id, pts := range want {
		if got[id].Points != pts {
			t.Fatalf("%s 應得 %d 分，實際 %d", id, pts, got[id].Points)
		}
	}
}

func TestRankTiesShareRankAndPoints(t *testing.T) {
	got := Rank(Input{Roster: []string{"a", "b", "c", "d"}, Scores: map[string]float64{"a": 10, "b": 10, "c": 5, "d": 5}})
	m := byID(got)
	if m["a"].Rank != 1 || m["b"].Rank != 1 || m["a"].Points != 100 || m["b"].Points != 100 {
		t.Fatalf("同分第一名應都是第 1 名 100 分: %+v", got)
	}
	if m["c"].Rank != 3 || m["d"].Rank != 3 || m["c"].Points != 65 {
		t.Fatalf("同分第三名應是第 3 名 65 分: %+v", got)
	}
	if got[0].Rank != 1 || got[3].Rank != 3 {
		t.Fatalf("輸出應依名次排序: %+v", got)
	}
}

func TestLowerIsBetterAndMissingScoresGoLast(t *testing.T) {
	got := byID(Rank(Input{
		Roster:        []string{"a", "b", "c", "d"},
		Scores:        map[string]float64{"a": 3.2, "b": 1.5, "x": 0}, // x 不在名單，要被忽略
		LowerIsBetter: true,
	}))
	if got["b"].Rank != 1 || got["a"].Rank != 2 {
		t.Fatalf("越低越好排名錯誤: %+v", got)
	}
	if got["c"].Rank != 3 || got["d"].Rank != 3 || got["c"].HasScore {
		t.Fatalf("沒有分數的應同列最後: %+v", got)
	}
	if _, ok := got["x"]; ok {
		t.Fatal("名單外的玩家不應出現")
	}
}

func TestTeamScoringWithContribution(t *testing.T) {
	got := byID(Rank(Input{
		Roster: []string{"a", "b", "c", "d"},
		Scores: map[string]float64{"a": 30, "b": 10, "c": 15, "d": 15},
		Teams:  map[string]string{"a": "red", "b": "red", "c": "blue", "d": "blue"},
	}))
	if got["a"].TeamRank != 1 || got["c"].TeamRank != 2 {
		t.Fatalf("紅隊 40 應勝藍隊 30: %+v", got)
	}
	if got["a"].Contribution != 15 || got["b"].Contribution != 5 {
		t.Fatalf("貢獻分應依隊內比例: a=%d b=%d", got["a"].Contribution, got["b"].Contribution)
	}
	if got["a"].Points != 115 || got["b"].Points != 105 || got["c"].Points != 90 {
		t.Fatalf("團隊積分錯誤: %+v", got)
	}
}

func TestTeamTie(t *testing.T) {
	got := byID(Rank(Input{
		Roster: []string{"a", "b"},
		Scores: map[string]float64{"a": 5, "b": 5},
		Teams:  map[string]string{"a": "x", "b": "y"},
	}))
	if got["a"].TeamRank != 1 || got["b"].TeamRank != 1 {
		t.Fatalf("同分隊伍應同名次: %+v", got)
	}
}

func TestStandings(t *testing.T) {
	s := Standings([]string{"a", "b", "c"}, map[string]int{"a": 100, "b": 180, "c": 100})
	if s[0].PlayerID != "b" || s[0].Rank != 1 || s[1].Rank != 2 || s[2].Rank != 2 {
		t.Fatalf("累計排行錯誤: %+v", s)
	}
}

func TestTeamIntegerAverage(t *testing.T) {
	in := Input{IntegerTeamAverage: true,
		Roster: []string{"a", "b", "c", "d", "e"},
		Scores: map[string]float64{"a": 1.0 / 3, "b": 4.0 / 3, "c": 1.0 / 3, "d": 1, "e": 1},
		Teams:  map[string]string{"a": "r", "b": "r", "c": "r", "d": "b", "e": "b"},
	}
	for _, e := range Rank(in) {
		if e.Rank != 1 || e.Raw != in.Scores[e.PlayerID] {
			t.Fatalf("平均同為 2 應並列，保留原始分數: %+v", e)
		}
	}
	in.Scores["a"] = 2.0 / 3
	if byID(Rank(in))["d"].Rank != 2 {
		t.Fatal("平均較低不應並列")
	}
}

func TestTeamDistinctFloats(t *testing.T) {
	in := Input{Roster: []string{"a", "b"}, Teams: map[string]string{"a": "r", "b": "b"}, Scores: map[string]float64{"a": 1, "b": 1.0000000000000002}}
	for _, enabled := range []bool{false, true} {
		in.IntegerTeamAverage = enabled
		if byID(Rank(in))["a"].Rank != 2 {
			t.Fatal("相鄰浮點數仍應分出高下")
		}
	}
}
