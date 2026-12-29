package ws

import (
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"party-games/internal/catalog"
)

// 遊戲開始後才加入的人：當局觀戰、下一款上場。

func matchOf(d map[string]any) map[string]any {
	return d["snapshot"].(map[string]any)["match"].(map[string]any)
}

func rosterOf(d map[string]any) []string {
	out := []string{}
	list, _ := snapshotRound(d)["roster"].([]any)
	for _, id := range list {
		out = append(out, id.(string))
	}
	return out
}

func standingsOf(d map[string]any) map[string]float64 {
	out := map[string]float64{}
	for _, s := range matchOf(d)["standings"].([]any) {
		m := s.(map[string]any)
		out[m["playerId"].(string)] = m["total"].(float64)
	}
	return out
}

func containsAll(s string, parts ...string) bool {
	for _, p := range parts {
		if !strings.Contains(s, p) {
			return false
		}
	}
	return true
}

func has(list []string, id string) bool {
	for _, x := range list {
		if x == id {
			return true
		}
	}
	return false
}

// joinLate 加入並回傳 JOIN_SUCCESS 的內容
func (e *env) joinLate(t *testing.T, roomID, name, character string) (*tc, map[string]any) {
	t.Helper()
	p := e.dial(t)
	p.send("JOIN_ROOM", map[string]any{"roomId": roomID, "playerName": name, "character": character})
	d := p.expect("JOIN_SUCCESS")
	p.roomID, p.playerID, p.token = roomID, d["playerId"].(string), d["playerToken"].(string)
	return p, d
}

func TestLateJoinWatchesThenPlaysNextGame(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	rid, gid := startRound(t, h, []*tc{a, b}, []string{"g-a", "g-b"})

	c, joined := e.joinLate(t, h.roomID, "晚到的人", "cat")
	if r := snapshotRound(joined); r["phase"] != "playing" || r["roundId"] != rid {
		t.Fatalf("加入時應看到進行中的回合: %v", r)
	}
	if has(rosterOf(joined), c.playerID) {
		t.Fatal("當局名單不可包含中途加入者")
	}
	if d := h.expect("ROOM_UPDATED"); len(d["snapshot"].(map[string]any)["players"].([]any)) != 3 {
		t.Fatal("主畫面應立刻看到第三人")
	}

	// 當局輸入被拒
	rejected := e.hub.Stats.InputsRejected.Load()
	input(c, gid, rid, 1, false, map[string]any{})
	h.none("PLAYER_INPUT", 120*time.Millisecond)
	if e.hub.Stats.InputsRejected.Load() != rejected+1 {
		t.Fatal("中途加入者的當局輸入應被拒絕並計數")
	}

	// 就算主畫面誤報他的分數，也不會進結算或影響別人
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": map[string]float64{a.playerID: 5, b.playerID: 3, c.playerID: 99}})
	d := h.expect("ROUND_SETTLED")
	entries := d["result"].(map[string]any)["entries"].([]any)
	if len(entries) != 2 || entries[0].(map[string]any)["playerId"] != a.playerID {
		t.Fatalf("當局結算只能有原本兩人: %v", entries)
	}
	if st := standingsOf(d); st[c.playerID] != 0 || st[a.playerID] <= st[b.playerID] {
		t.Fatalf("中途加入者總分應從 0 開始: %v", st)
	}

	h.send("NEXT_ROUND", nil)
	h.expect("ROUND_NEXT")
	h.send("ROUND_BEGIN", map[string]any{"practice": false})
	if ro := rosterOf(h.expect("ROUND_COUNTDOWN")); len(ro) != 3 || ro[2] != c.playerID {
		t.Fatalf("下一款應有三人: %v", ro)
	}
	next := h.expect("ROUND_PLAYING")
	for _, p := range next["snapshot"].(map[string]any)["players"].([]any) {
		m := p.(map[string]any)
		if m["id"] == c.playerID && (m["character"] != "cat" || m["name"] != "晚到的人") {
			t.Fatalf("應沿用自己選的角色與名字: %v", m)
		}
	}
	r := snapshotRound(next)
	input(c, r["gameId"].(string), r["roundId"].(string), 1, false, map[string]any{})
	if in := h.expect("PLAYER_INPUT"); in["playerId"] != c.playerID {
		t.Fatal(in)
	}
	h.send("ROUND_RESULT", map[string]any{"roundId": r["roundId"], "scores": map[string]float64{a.playerID: 1, b.playerID: 2, c.playerID: 9}})
	if d := h.expect("ROUND_SETTLED"); len(d["result"].(map[string]any)["entries"].([]any)) != 3 {
		t.Fatal("下一款結算應有三人")
	}
	h.send("NEXT_ROUND", nil)
	if st := standingsOf(h.expect("MATCH_FINISHED")); len(st) != 3 || st[c.playerID] == 0 {
		t.Fatalf("上過場的中途加入者要列入總頒獎: %v", st)
	}
}

// 每個階段都能加入，名單在按開始那一刻才決定
func TestLateJoinInEveryPhase(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{"g-a", "g-b"}})
	h.expect("ROOM_UPDATED")
	h.send("START_MATCH", map[string]any{"force": true})
	h.expect("MATCH_STARTED")

	phase := func(d map[string]any, want string) {
		t.Helper()
		if got := snapshotRound(d)["phase"]; got != want {
			t.Fatalf("階段 = %v，應為 %s", got, want)
		}
	}
	// 說明：這款就上場
	c, d := e.joinLate(t, h.roomID, "", "")
	phase(d, "instructions")

	// 試玩中：試玩觀戰，同一款正式開始就上場
	h.send("ROUND_BEGIN", map[string]any{"practice": true})
	practice := h.expect("ROUND_PLAYING")
	if !has(rosterOf(practice), c.playerID) {
		t.Fatal("說明階段加入的人，試玩就該上場")
	}
	p4, d := e.joinLate(t, h.roomID, "", "")
	phase(d, "playing")
	h.send("ROUND_RESULT", map[string]any{"roundId": snapshotRound(practice)["roundId"], "scores": map[string]float64{a.playerID: 1}})
	h.expect("ROUND_SETTLED")

	// 倒數中：當局觀戰
	h.send("ROUND_BEGIN", map[string]any{"practice": false})
	cd := h.expect("ROUND_COUNTDOWN")
	if ro := rosterOf(cd); len(ro) != 4 || !has(ro, p4.playerID) {
		t.Fatalf("試玩中加入的人，正式開始就該上場: %v", ro)
	}
	p5, d := e.joinLate(t, h.roomID, "", "")
	if has(rosterOf(d), p5.playerID) {
		t.Fatal("倒數中名單已鎖定")
	}
	playing := h.expect("ROUND_PLAYING")
	if has(rosterOf(playing), p5.playerID) {
		t.Fatal("倒數中加入的人不可進入當局")
	}
	rid := snapshotRound(playing)["roundId"]

	// 暫停中
	h.send("ROUND_PAUSE", map[string]any{"roundId": rid})
	h.expect("ROUND_PAUSED")
	p6, d := e.joinLate(t, h.roomID, "", "")
	phase(d, "paused")
	h.send("ROUND_RESUME", map[string]any{"roundId": rid})
	h.expect("ROUND_RESUMED")

	// 單款結算
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": map[string]float64{a.playerID: 3, b.playerID: 1}})
	h.expect("ROUND_SETTLED")
	p7, d := e.joinLate(t, h.roomID, "", "")
	phase(d, "settled")

	// 下一款全部上場
	h.send("NEXT_ROUND", nil)
	h.expect("ROUND_NEXT")
	_, _ = beginRound(t, h)
	e.assertRoster(t, h.roomID, a, b, c, p4, p5, p6, p7)

	// 總頒獎：可以加入，但不上頒獎台；回大廳後一切正常
	h.send("FINISH_MATCH", nil)
	h.expect("MATCH_FINISHED")
	p8, d := e.joinLate(t, h.roomID, "", "")
	if s := d["snapshot"].(map[string]any); s["status"] != "finished" || len(s["players"].([]any)) != 8 {
		t.Fatalf("總頒獎時也要能加入: %v", s["status"])
	}
	if st := standingsOf(d); len(st) != 7 {
		t.Fatalf("沒上過場的人不列入總頒獎: %v", st)
	}
	h.send("REMATCH", nil)
	h.expect("MATCH_STARTED")
	_, _ = beginRound(t, h)
	e.assertRoster(t, h.roomID, a, b, c, p4, p5, p6, p7, p8)
}

func (e *env) assertRoster(t *testing.T, roomID string, want ...*tc) {
	t.Helper()
	r, err := e.hub.rooms.Get(roomID)
	if err != nil {
		t.Fatal(err)
	}
	r.Lock()
	got := append([]string(nil), r.Match.Round.Roster...)
	r.Unlock()
	if len(got) != len(want) {
		t.Fatalf("名單人數 = %d，應為 %d", len(got), len(want))
	}
	for _, p := range want {
		if !has(got, p.playerID) {
			t.Fatalf("名單少了 %s", p.playerID)
		}
	}
}

func TestLateJoinOnLastGameSkipsAwards(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	rid, _ := startRound(t, h, []*tc{a, b}, []string{"g-a"})
	c, _ := e.joinLate(t, h.roomID, "", "")
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": map[string]float64{a.playerID: 3, b.playerID: 1}})
	h.expect("ROUND_SETTLED")
	h.send("NEXT_ROUND", nil)
	if st := standingsOf(h.expect("MATCH_FINISHED")); len(st) != 2 {
		t.Fatalf("最後一款才加入的人不上頒獎台: %v", st)
	}
	h.send("RETURN_TO_LOBBY", nil)
	h.expect("RETURNED_TO_LOBBY")
	startRound(t, h, []*tc{a, b, c}, []string{"g-a"})
	e.assertRoster(t, h.roomID, a, b, c)
}

func TestSecondPlayerJoinsDuringSoloRound(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{"g-a", "g-b"}})
	h.expect("ROOM_UPDATED")
	h.send("START_MATCH", map[string]any{"soloMobile": true, "force": true})
	h.expect("MATCH_STARTED")
	rid, _ := beginRound(t, h)
	b, d := e.joinLate(t, h.roomID, "", "")
	if ro := rosterOf(d); len(ro) != 2 || ro[1] != idleOpponentID {
		t.Fatalf("單人局進行中名單不變: %v", ro)
	}
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": map[string]float64{a.playerID: 3, idleOpponentID: 0}})
	h.expect("ROUND_SETTLED")
	h.send("NEXT_ROUND", nil)
	h.expect("ROUND_NEXT")
	beginRound(t, h)
	e.assertRoster(t, h.roomID, a, b) // 真人補上，不再有靜止對手
}

func TestWaitingPlayerReconnects(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	rid, gid := startRound(t, h, []*tc{a, b}, []string{"g-a", "g-b"})
	c, _ := e.joinLate(t, h.roomID, "", "")
	_ = c.conn.Close()

	c2 := e.dial(t)
	c2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": c.playerID, "playerToken": c.token})
	if d := c2.expect("REJOIN_SUCCESS"); d["playerId"] != c.playerID || has(rosterOf(d), c.playerID) {
		t.Fatalf("等待中重連仍是同一人、仍在觀戰: %v", d["playerId"])
	}
	input(c2, gid, rid, 1, false, map[string]any{})
	h.none("PLAYER_INPUT", 100*time.Millisecond)
	h.send("ROUND_ABORT", map[string]any{"roundId": rid, "next": true})
	h.expect("ROUND_NEXT")
	beginRound(t, h)
	c2.playerID = c.playerID
	e.assertRoster(t, h.roomID, a, b, c2)
}

func TestHostReloadBringsWaitingPlayerIn(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	startRound(t, h, []*tc{a, b}, []string{"g-a"})
	c, _ := e.joinLate(t, h.roomID, "", "")
	h2 := e.dial(t)
	h2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "hostToken": h.hostToken})
	d := h2.expect("REJOIN_SUCCESS")
	if snapshotRound(d)["phase"] != "instructions" || len(d["snapshot"].(map[string]any)["players"].([]any)) != 3 {
		t.Fatal("主畫面重整後回到說明，等待中的人還在")
	}
	beginRound(t, h2) // 同一款從頭開始，等待中的人直接上場
	e.assertRoster(t, h.roomID, a, b, c)
}

func TestConcurrentLateJoinForLastSeat(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	players := []*tc{}
	for i := 0; i < 7; i++ {
		players = append(players, e.player(t, h.roomID))
	}
	rid, _ := startRound(t, h, players, []string{"g-a", "g-b"})

	const rivals = 6
	results := make(chan string, rivals)
	conns := make([]*tc, rivals)
	for i := range conns {
		conns[i] = e.dial(t)
	}
	var wg sync.WaitGroup
	for i, c := range conns {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c.send("JOIN_ROOM", map[string]any{"roomId": h.roomID, "playerName": fmt.Sprintf("搶位%d", i)})
			deadline := time.After(3 * time.Second)
			for {
				select {
				case m := <-c.in:
					if m.Type == "JOIN_SUCCESS" || m.Type == "ERROR" {
						results <- m.Type + string(m.Data)
						return
					}
				case <-deadline:
					results <- "timeout"
					return
				}
			}
		}()
	}
	wg.Wait()
	close(results)
	won, full := 0, 0
	for r := range results {
		switch {
		case strings.HasPrefix(r, "JOIN_SUCCESS"):
			won++
		case containsAll(r, "ROOM_FULL", "房間人數已滿"):
			full++
		}
	}
	if won != 1 || full != rivals-1 {
		t.Fatalf("最後一席只能一人拿到，其餘要有清楚訊息: 成功 %d、已滿 %d", won, full)
	}
	h.send("ROUND_ABORT", map[string]any{"roundId": rid, "next": true})
	h.expect("ROUND_NEXT")
	h.send("ROUND_BEGIN", map[string]any{"practice": false})
	if ro := rosterOf(h.expect("ROUND_COUNTDOWN")); len(ro) != 8 {
		t.Fatalf("下一款應有 8 人: %d", len(ro))
	}
}

// 人數增加後，後面的遊戲不支援該人數：擋下開始、說明原因，而且可以跳過
func TestLateJoinOverGameLimitCanSkip(t *testing.T) {
	e := newEnv(t)
	cat, err := catalog.Parse([]byte(`{"games":[
	 {"gameId":"g-a","number":1,"minPlayers":2,"maxPlayers":8,"duration":30,"implementationStatus":"done"},
	 {"gameId":"g-duo","number":2,"minPlayers":2,"maxPlayers":2,"duration":30,"implementationStatus":"done"},
	 {"gameId":"g-b","number":3,"minPlayers":2,"maxPlayers":8,"duration":30,"implementationStatus":"done"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	e.hub.catalog = cat
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	rid, _ := startRound(t, h, []*tc{a, b}, []string{"g-a", "g-duo", "g-b"})
	c, _ := e.joinLate(t, h.roomID, "", "")
	h.send("ROUND_ABORT", map[string]any{"roundId": rid, "next": true})
	h.expect("ROUND_NEXT")
	for _, practice := range []bool{false, true} {
		h.send("ROUND_BEGIN", map[string]any{"practice": practice})
		if d := h.expect("ERROR"); d["code"] != "TOO_MANY_PLAYERS" || !containsAll(d["message"].(string), "最多 2 人", "跳過這款") {
			t.Fatalf("超過人數要說清楚: %v", d)
		}
	}
	h.send("ROUND_ABORT", map[string]any{"roundId": "", "next": true})
	if d := h.expect("ROUND_NEXT"); snapshotRound(d)["gameId"] != "g-b" {
		t.Fatal("跳過後應進下一款")
	}
	beginRound(t, h)
	e.assertRoster(t, h.roomID, a, b, c)
}

func TestSnapshotRevIncreases(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	_, first := e.joinLate(t, h.roomID, "", "")
	_, second := e.joinLate(t, h.roomID, "", "")
	rev := func(d map[string]any) float64 { return d["snapshot"].(map[string]any)["rev"].(float64) }
	if rev(second) <= rev(first) {
		t.Fatal("較新的快照版本號要比較大")
	}
	if second["snapshot"].(map[string]any)["maxPlayers"].(float64) != 8 {
		t.Fatal("快照要帶人數上限")
	}
}
