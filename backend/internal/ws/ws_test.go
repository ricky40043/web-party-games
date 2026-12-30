package ws

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"party-games/internal/catalog"
	"party-games/internal/match"
	"party-games/internal/room"

	"github.com/gorilla/websocket"
)

// 測試用目錄：兩款完成、一款未完成；g-short 只有 1 秒，用來測截止逾時
const testCatalog = `{"games":[
 {"gameId":"g-a","number":1,"options":[{"key":"rounds","values":[1,2,3]}],"minPlayers":2,"maxPlayers":8,"duration":30,"implementationStatus":"done"},
 {"gameId":"g-b","number":2,"minPlayers":2,"maxPlayers":8,"duration":30,"implementationStatus":"done"},
 {"gameId":"g-short","number":3,"minPlayers":2,"maxPlayers":8,"duration":1,"implementationStatus":"done"},
 {"gameId":"g-todo","number":4,"minPlayers":2,"maxPlayers":8,"duration":30,"implementationStatus":"planned"},
 {"gameId":"g-beta","number":5,"minPlayers":2,"maxPlayers":8,"duration":30,"timeLimit":90,"implementationStatus":"in-progress"}]}`

type env struct {
	srv *httptest.Server
	hub *Hub
}

func newEnv(t *testing.T, tune ...func(*match.Timing)) *env {
	t.Helper()
	cat, err := catalog.Parse([]byte(testCatalog))
	if err != nil {
		t.Fatal(err)
	}
	hub := NewHub(room.NewService(8, 6), cat, "http://test")
	hub.Timing.Countdown = 60 * time.Millisecond
	for _, f := range tune {
		f(&hub.Timing)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { ServeWS(hub, w, r) }))
	t.Cleanup(srv.Close)
	return &env{srv: srv, hub: hub}
}

type msg struct {
	Type string          `json:"type"`
	Data json.RawMessage `json:"data"`
}

// waitLimit 等不到就算失敗的上限。只是防止測試卡死，不是通過條件，電腦忙時也不該碰到。
const waitLimit = 15 * time.Second

type tc struct {
	t     *testing.T
	conn  *websocket.Conn
	in    chan msg
	wmu   sync.Mutex
	kept  []msg // fence 途中讀到、還沒被取用的訊息
	pings int
	// 從 JOIN_SUCCESS / ROOM_CREATED 取得
	roomID, playerID, token, hostToken string
}

func (e *env) dial(t *testing.T) *tc {
	t.Helper()
	url := "ws" + strings.TrimPrefix(e.srv.URL, "http")
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatal(err)
	}
	c := &tc{t: t, conn: conn, in: make(chan msg, 4096)}
	go func() {
		defer close(c.in)
		for {
			_, raw, err := conn.ReadMessage()
			if err != nil {
				return
			}
			var m msg
			if json.Unmarshal(raw, &m) == nil {
				c.in <- m
			}
		}
	}()
	t.Cleanup(func() { _ = conn.Close() })
	return c
}

func (c *tc) send(typ string, data any) {
	c.wmu.Lock()
	defer c.wmu.Unlock()
	if err := c.conn.WriteJSON(map[string]any{"type": typ, "data": data}); err != nil {
		c.t.Logf("send %s: %v", typ, err)
	}
}

// next 取下一則訊息；連線已關閉回傳 false
func (c *tc) next(deadline <-chan time.Time, want string) (msg, bool) {
	c.t.Helper()
	if len(c.kept) > 0 {
		m := c.kept[0]
		c.kept = c.kept[1:]
		return m, true
	}
	select {
	case m, ok := <-c.in:
		return m, ok
	case <-deadline:
		c.t.Fatalf("等不到 %s", want)
		return msg{}, false
	}
}

func (m msg) data() map[string]any {
	var out map[string]any
	_ = json.Unmarshal(m.Data, &out)
	return out
}

// expect 讀到指定類型為止（略過其他訊息）
func (c *tc) expect(typ string) map[string]any {
	c.t.Helper()
	deadline := time.After(waitLimit)
	for {
		m, ok := c.next(deadline, typ)
		if !ok {
			c.t.Fatalf("連線已關閉，等不到 %s", typ)
		}
		if m.Type == typ {
			return m.data()
		}
	}
}

// fence 送 PING 並讀到對應的 PONG，回傳途中的訊息。伺服器對同一條連線依序處理、依序送出，所以讀到 PONG 時：
// 這條連線先前送的訊息都已處理並轉送完，伺服器先前排給這條連線的訊息也都收到了。
// 不靠等待時間：電腦再慢也不會提早下結論。
func (c *tc) fence() []msg {
	c.t.Helper()
	c.pings++
	id := float64(c.pings)
	c.send("PING", map[string]any{"t": id})
	deadline := time.After(waitLimit)
	var got []msg
	for {
		m, ok := c.next(deadline, "PONG")
		if !ok {
			c.t.Fatal("連線已關閉，等不到 PONG")
		}
		if m.Type == "PONG" && m.data()["t"] == id {
			return got
		}
		got = append(got, m)
	}
}

// collect 等 senders 先前送出的訊息都處理完，回傳 c 收到的所有指定類型訊息
func (c *tc) collect(typ string, senders ...*tc) []map[string]any {
	c.t.Helper()
	for _, s := range senders {
		s.kept = s.fence() // 留給之後的 expect
	}
	out := []map[string]any{}
	for _, m := range c.fence() {
		if m.Type == typ {
			out = append(out, m.data())
		}
	}
	return out
}

// none 等 senders 先前送出的訊息都處理完，c 都不應收到指定類型
func (c *tc) none(typ string, senders ...*tc) {
	c.t.Helper()
	if got := c.collect(typ, senders...); len(got) > 0 {
		c.t.Fatalf("不應收到 %s: %v", typ, got)
	}
}

// waitClosed 讀到連線被伺服器關閉為止
func (c *tc) waitClosed() {
	c.t.Helper()
	deadline := time.After(waitLimit)
	for {
		if _, ok := c.next(deadline, "連線關閉"); !ok {
			return
		}
	}
}

// waitClients 等到伺服器只剩 n 條連線
func (e *env) waitClients(t *testing.T, n int) {
	t.Helper()
	for end := time.Now().Add(waitLimit); ; time.Sleep(time.Millisecond) {
		got := e.hub.HealthStats()["clients"]
		if got == n {
			return
		}
		if time.Now().After(end) {
			t.Fatalf("伺服器應剩 %d 條連線，實際 %v", n, got)
		}
	}
}

func (e *env) host(t *testing.T) *tc {
	h := e.dial(t)
	h.send("CREATE_ROOM", map[string]any{"hostName": "主持人"})
	d := h.expect("ROOM_CREATED")
	h.roomID, h.hostToken = d["roomId"].(string), d["hostToken"].(string)
	return h
}

func (e *env) player(t *testing.T, roomID string) *tc {
	p := e.dial(t)
	p.send("JOIN_ROOM", map[string]any{"roomId": roomID})
	d := p.expect("JOIN_SUCCESS")
	p.roomID, p.playerID, p.token = roomID, d["playerId"].(string), d["playerToken"].(string)
	return p
}

func snapshotRound(d map[string]any) map[string]any {
	s := d["snapshot"].(map[string]any)
	m, _ := s["match"].(map[string]any)
	if m == nil {
		return nil
	}
	r, _ := m["round"].(map[string]any)
	return r
}

// startRound 全員 Ready → 開賽 → 開始回合，回傳 roundId 與 gameId
func startRound(t *testing.T, h *tc, players []*tc, playlist []string) (string, string) {
	t.Helper()
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": playlist})
	h.expect("ROOM_UPDATED")
	for _, p := range players {
		p.send("SET_READY", map[string]any{"ready": true})
	}
	h.send("START_MATCH", map[string]any{"force": true})
	h.expect("MATCH_STARTED")
	return beginRound(t, h)
}

func beginRound(t *testing.T, h *tc) (string, string) {
	t.Helper()
	h.send("ROUND_BEGIN", map[string]any{"practice": false})
	h.expect("ROUND_COUNTDOWN")
	d := h.expect("ROUND_PLAYING")
	r := snapshotRound(d)
	return r["roundId"].(string), r["gameId"].(string)
}

func input(p *tc, gameID, roundID string, seq int, continuous bool, data any) {
	typ := "press"
	if continuous {
		typ = "axis"
	}
	p.send("GAME_INPUT", map[string]any{
		"gameId": gameID, "roundId": roundID, "sequenceNumber": seq,
		"timestamp": float64(time.Now().UnixMilli()), "inputType": typ, "continuous": continuous, "inputData": data,
	})
}

// ─── 測試 ──────────────────────────────────────────────

func TestEightPlayersFullMatch(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	players := make([]*tc, 8)
	for i := range players {
		players[i] = e.player(t, h.roomID)
	}
	extra := e.dial(t)
	extra.send("JOIN_ROOM", map[string]any{"roomId": h.roomID})
	if d := extra.expect("ERROR"); d["code"] != "ROOM_FULL" {
		t.Fatalf("第 9 人應 ROOM_FULL: %v", d)
	}

	// 未完成的遊戲不能被選進清單
	roundID, gameID := startRound(t, h, players, []string{"g-todo", "g-a", "g-b"})
	if gameID != "g-a" {
		t.Fatalf("未完成的 g-todo 應被濾掉，第一款應是 g-a，實際 %s", gameID)
	}

	// 每位玩家送一個輸入，房主要收到 8 則且 playerId 正確（由伺服器決定，不是 payload）
	for i, p := range players {
		input(p, gameID, roundID, 1, false, map[string]any{"i": i, "playerId": "forged"})
	}
	got := map[string]bool{}
	for i := 0; i < 8; i++ {
		d := h.expect("PLAYER_INPUT")
		got[d["playerId"].(string)] = true
		if d["serverTs"] == nil {
			t.Fatal("轉送的輸入應帶 serverTs")
		}
	}
	for _, p := range players {
		if !got[p.playerID] {
			t.Fatalf("房主沒收到 %s 的輸入", p.playerID)
		}
		p.none("PLAYER_INPUT") // 輸入只送房主
	}

	scores := map[string]any{}
	for i, p := range players {
		scores[p.playerID] = 8 - i
	}
	h.send("ROUND_RESULT", map[string]any{"roundId": roundID, "scores": scores})
	settled := players[7].expect("ROUND_SETTLED")
	res := settled["result"].(map[string]any)
	entries := res["entries"].([]any)
	if first := entries[0].(map[string]any); first["playerId"] != players[0].playerID || first["points"].(float64) != 100 {
		t.Fatalf("第一名應是 players[0] 100 分: %v", first)
	}
	if last := entries[7].(map[string]any); last["points"].(float64) != 10 {
		t.Fatalf("第八名應 10 分: %v", last)
	}

	// 重複結算：只回給房主 duplicate，不加分
	h.expect("ROUND_SETTLED")
	h.send("ROUND_RESULT", map[string]any{"roundId": roundID, "scores": map[string]any{players[7].playerID: 999}})
	dup := h.expect("ROUND_SETTLED")
	if dup["duplicate"] != true {
		t.Fatal("重複結算應標 duplicate")
	}
	players[0].expect("ROUND_SETTLED") // 第一次結算的廣播
	players[0].none("ROUND_SETTLED")
	standings := dup["snapshot"].(map[string]any)["match"].(map[string]any)["standings"].([]any)
	if top := standings[0].(map[string]any); top["total"].(float64) != 100 {
		t.Fatalf("重複結算後總分不應改變: %v", top)
	}

	h.send("NEXT_ROUND", nil)
	h.expect("ROUND_NEXT")
	roundID2, _ := beginRound(t, h)
	h.send("ROUND_RESULT", map[string]any{"roundId": roundID2, "scores": scores})
	h.expect("ROUND_SETTLED")
	h.send("NEXT_ROUND", nil)
	fin := players[3].expect("MATCH_FINISHED")
	st := fin["snapshot"].(map[string]any)["match"].(map[string]any)["standings"].([]any)
	if top := st[0].(map[string]any); top["total"].(float64) != 200 {
		t.Fatalf("兩款第一名應累計 200: %v", top)
	}

	// 再玩一局：同一批人、總分歸零
	h.send("REMATCH", nil)
	re := h.expect("MATCH_STARTED")
	st = re["snapshot"].(map[string]any)["match"].(map[string]any)["standings"].([]any)
	if st[0].(map[string]any)["total"].(float64) != 0 || len(st) != 8 {
		t.Fatal("再玩一局應保留 8 人且歸零")
	}
}

func TestOnlyHostCanControl(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	_ = e.player(t, h.roomID)
	for _, typ := range []string{"START_MATCH", "ROUND_BEGIN", "NEXT_ROUND", "KICK_PLAYER", "UPDATE_SETTINGS", "ROUND_RESULT", "REMATCH"} {
		a.send(typ, map[string]any{})
		if d := a.expect("ERROR"); d["code"] != "NOT_HOST" {
			t.Fatalf("%s 應回 NOT_HOST: %v", typ, d)
		}
	}
}

func TestStartRequiresReadyAndPlayers(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	h.send("START_MATCH", nil)
	if d := h.expect("ERROR"); d["code"] != "NOT_ENOUGH_PLAYERS" {
		t.Fatal(d)
	}
	_ = e.player(t, h.roomID)
	a.send("SET_READY", map[string]any{"ready": true})
	h.send("START_MATCH", nil)
	if d := h.expect("ERROR"); d["code"] != "NOT_ALL_READY" {
		t.Fatal(d)
	}
}

func TestSoloMobileIdleOpponent(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	h.send("START_MATCH", map[string]any{"soloMobile": true, "force": true})
	if d := h.expect("ERROR"); d["code"] != "NOT_ENOUGH_PLAYERS" {
		t.Fatal(d)
	}
	a := e.player(t, h.roomID)
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{"g-a"}})
	h.expect("ROOM_UPDATED")
	h.send("START_MATCH", map[string]any{"soloMobile": true})
	if d := h.expect("ERROR"); d["code"] != "NOT_ALL_READY" {
		t.Fatal(d)
	}
	h.send("START_MATCH", map[string]any{"soloMobile": true, "force": true})
	h.expect("MATCH_STARTED")

	h.send("ROUND_BEGIN", map[string]any{"practice": true})
	practice := snapshotRound(h.expect("ROUND_COUNTDOWN"))
	roster := practice["roster"].([]any)
	if len(roster) != 2 || roster[0] != a.playerID || roster[1] != idleOpponentID {
		t.Fatalf("手機試玩名單錯誤: %v", roster)
	}
	h.expect("ROUND_PLAYING")
	h.send("ROUND_RESULT", map[string]any{"roundId": practice["roundId"], "scores": map[string]float64{a.playerID: 3, idleOpponentID: 0}})
	h.expect("ROUND_SETTLED")

	rid, gid := beginRound(t, h)
	a.send("GAME_INPUT", map[string]any{"gameId": gid, "roundId": rid, "sequenceNumber": 1, "inputType": "press", "inputData": map[string]any{}, "playerId": idleOpponentID})
	if d := h.expect("PLAYER_INPUT"); d["playerId"] != a.playerID {
		t.Fatalf("不得偽造對手輸入: %v", d)
	}
	h.send("GAME_INPUT", map[string]any{"gameId": gid, "roundId": rid, "sequenceNumber": 2, "inputType": "press", "inputData": map[string]any{}})
	h.none("PLAYER_INPUT")
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": map[string]float64{a.playerID: 5, idleOpponentID: 0}})
	d := h.expect("ROUND_SETTLED")
	s := d["snapshot"].(map[string]any)
	if len(s["players"].([]any)) != 1 || len(s["match"].(map[string]any)["standings"].([]any)) != 1 {
		t.Fatalf("虛擬對手不可佔用房間或排行榜: %v", s)
	}
	h.send("NEXT_ROUND", nil)
	h.expect("MATCH_FINISHED")
	h.send("REMATCH", nil)
	h.expect("MATCH_STARTED")

	// 第二個真人在回合開始前加入，下一回合不再補虛擬對手。
	b := e.player(t, h.roomID)
	h.send("ROUND_BEGIN", map[string]any{"practice": false})
	rd := snapshotRound(h.expect("ROUND_COUNTDOWN"))
	roster = rd["roster"].([]any)
	if len(roster) != 2 || roster[0] != a.playerID || roster[1] != b.playerID {
		t.Fatalf("第二支手機加入後應使用真人名單: %v", roster)
	}
}

func TestRoomIsolation(t *testing.T) {
	e := newEnv(t)
	h1, h2 := e.host(t), e.host(t)
	p1 := []*tc{e.player(t, h1.roomID), e.player(t, h1.roomID)}
	p2 := []*tc{e.player(t, h2.roomID), e.player(t, h2.roomID)}
	r1, g1 := startRound(t, h1, p1, []string{"g-a"})
	r2, g2 := startRound(t, h2, p2, []string{"g-a"})

	// 房間 1 的玩家拿房間 2 的 roundId（甚至在 payload 偽造 roomId）也進不去房間 2
	p1[0].send("GAME_INPUT", map[string]any{"roomId": h2.roomID, "gameId": g2, "roundId": r2, "sequenceNumber": 1, "inputType": "press", "inputData": map[string]any{}})
	h2.none("PLAYER_INPUT", p1[0])
	h1.none("PLAYER_INPUT")

	input(p1[0], g1, r1, 2, false, nil)
	d := h1.expect("PLAYER_INPUT")
	if d["playerId"] != p1[0].playerID {
		t.Fatal("房間 1 的輸入應到房間 1")
	}
	h2.none("PLAYER_INPUT", p1[0])

	// 房間 2 的廣播不會到房間 1
	h2.send("ROUND_PAUSE", map[string]any{"roundId": r2})
	p2[0].expect("ROUND_PAUSED")
	p1[0].none("ROUND_PAUSED", h2)

	// 房主 1 不能操作房間 2 的回合
	h1.send("ROUND_RESULT", map[string]any{"roundId": r2, "scores": map[string]any{}})
	if d := h1.expect("ERROR"); d["code"] != "STALE_ROUND" {
		t.Fatalf("跨房結算應被拒: %v", d)
	}
}

func TestStaleAndDuplicateInputs(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	ps := []*tc{e.player(t, h.roomID), e.player(t, h.roomID)}
	r1, g := startRound(t, h, ps, []string{"g-a", "g-b"})

	input(ps[0], g, r1, 5, false, nil)
	h.expect("PLAYER_INPUT")
	input(ps[0], g, r1, 5, false, nil) // 重複
	input(ps[0], g, r1, 3, false, nil) // 亂序舊的
	input(ps[0], "g-b", r1, 9, false, nil)
	h.none("PLAYER_INPUT", ps[0])

	h.send("ROUND_RESULT", map[string]any{"roundId": r1, "scores": map[string]any{}})
	h.expect("ROUND_SETTLED")
	input(ps[0], g, r1, 10, false, nil) // 已結算
	h.none("PLAYER_INPUT", ps[0])

	h.send("NEXT_ROUND", nil)
	h.expect("ROUND_NEXT")
	r2, g2 := beginRound(t, h)
	input(ps[1], g, r1, 1, false, nil) // 上一回合
	h.none("PLAYER_INPUT", ps[1])
	input(ps[1], g2, r2, 1, false, nil)
	h.expect("PLAYER_INPUT")

	if e.hub.Stats.InputsRejected.Load() < 5 {
		t.Fatalf("應記錄被拒的輸入，實際 %d", e.hub.Stats.InputsRejected.Load())
	}
	// 過期結算
	h.send("ROUND_RESULT", map[string]any{"roundId": "not-a-round", "scores": map[string]any{}})
	if d := h.expect("ERROR"); d["code"] != "STALE_ROUND" {
		t.Fatal(d)
	}
}

func TestReconnectAndSessionReplace(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	b := e.player(t, h.roomID)
	_, _ = startRound(t, h, []*tc{a, b}, []string{"g-a"})

	// 錯的 token 接不回
	bad := e.dial(t)
	bad.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": a.playerID, "playerToken": "nope"})
	if d := bad.expect("ERROR"); d["code"] != "BAD_TOKEN" {
		t.Fatal(d)
	}

	// 斷線 → 房主收到離線
	_ = a.conn.Close()
	if d := h.expect("PLAYER_CONNECTION"); d["playerId"] != a.playerID || d["connected"] != false {
		t.Fatal(d)
	}
	// 帶 token 接回 → 同一人、房主收到上線
	a2 := e.dial(t)
	a2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": a.playerID, "playerToken": a.token})
	d := a2.expect("REJOIN_SUCCESS")
	if d["playerId"] != a.playerID || snapshotRound(d)["phase"] != "playing" {
		t.Fatalf("接回應是同一人且看得到進行中的回合: %v", d)
	}
	if d := h.expect("PLAYER_CONNECTION"); d["connected"] != true {
		t.Fatal(d)
	}

	// 同一身分再從新連線接回：舊連線收到 SESSION_REPLACED，且它關掉不會把人標成離線
	a3 := e.dial(t)
	a3.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": a.playerID, "playerToken": a.token})
	a3.expect("REJOIN_SUCCESS")
	a2.expect("SESSION_REPLACED")
	a2.waitClosed()
	e.waitClients(t, 4) // 主畫面、b、bad、a3；a2 的斷線已開始處理
	for _, d := range h.collect("PLAYER_CONNECTION", a3) {
		if d["connected"] == false {
			t.Fatal("被取代的舊連線關閉時不應把玩家標成離線")
		}
	}

	// 被取代的舊連線送的輸入不會被轉送
	r := snapshotRound(d)
	input(a2, "g-a", r["roundId"].(string), 100, false, nil)
	h.none("PLAYER_INPUT", a3)
	input(a3, "g-a", r["roundId"].(string), 101, false, nil)
	h.expect("PLAYER_INPUT")
}

func TestHostDisconnectPausesThenAborts(t *testing.T) {
	e := newEnv(t, func(tm *match.Timing) { tm.HostLost = 300 * time.Millisecond })
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	roundID, g := startRound(t, h, []*tc{a, b}, []string{"g-a"})
	_ = h.conn.Close()
	if d := a.expect("ROUND_PAUSED"); d["reason"] != match.ReasonHostDisconnected {
		t.Fatal(d)
	}
	// 暫停中輸入不轉送（房主也不在）
	input(a, g, roundID, 1, false, nil)
	d := a.expect("ROUND_ABORTED")
	if d["reason"] != match.ReasonHostLost {
		t.Fatalf("房主失聯應作廢回合: %v", d)
	}
}

func TestHostReloadRestartsRound(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	roundID, _ := startRound(t, h, []*tc{a, b}, []string{"g-a"})

	// 只是網路斷一下：主畫面帶著同一個 roundId 回來 → 自動繼續
	_ = h.conn.Close()
	a.expect("ROUND_PAUSED")
	h2 := e.dial(t)
	h2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "hostToken": h.hostToken, "liveRoundId": roundID})
	h2.expect("REJOIN_SUCCESS")
	if d := a.expect("ROUND_RESUMED"); snapshotRound(d)["phase"] != "playing" {
		t.Fatal(d)
	}

	// 頁面重新整理：遊戲世界不在了 → 回到這款的說明
	h3 := e.dial(t)
	h3.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "hostToken": h.hostToken})
	d := h3.expect("REJOIN_SUCCESS")
	if snapshotRound(d)["phase"] != "instructions" {
		t.Fatalf("重整後應回說明: %v", snapshotRound(d))
	}
	if d := a.expect("ROUND_ABORTED"); d["reason"] != "host_reload" {
		t.Fatal(d)
	}
	h2.expect("SESSION_REPLACED")
	// 舊的主畫面分頁被伺服器關掉，不能再操作
	h2.waitClosed()
}

// 主畫面斷線時算出的結果：接回身分前送會被拒收，接回後重送才算，重複送只計一次。
func TestHostResendsResultAfterReconnect(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	rid, _ := startRound(t, h, []*tc{a, b}, []string{"g-a"})
	result := map[string]any{"roundId": rid, "scores": map[string]float64{a.playerID: 2, b.playerID: 1}}
	_ = h.conn.Close()
	a.expect("ROUND_PAUSED")

	h2 := e.dial(t)
	h2.send("ROUND_RESULT", result)
	if d := h2.expect("ERROR"); d["code"] != "NOT_IN_ROOM" {
		t.Fatalf("接回前不應接受結算: %v", d)
	}
	h2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "hostToken": h.hostToken, "liveRoundId": rid})
	h2.expect("REJOIN_SUCCESS")
	h2.send("ROUND_RESULT", result)
	if d := h2.expect("ROUND_SETTLED"); d["duplicate"] == true {
		t.Fatal("第一次結算不應是重複")
	}
	a.expect("ROUND_SETTLED")

	// 確認訊息沒收到又斷線、重整再送，都只會拿回第一次的結果
	_ = h2.conn.Close()
	h3 := e.dial(t)
	h3.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "hostToken": h.hostToken})
	h3.expect("REJOIN_SUCCESS")
	h3.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": map[string]float64{b.playerID: 9}})
	d := h3.expect("ROUND_SETTLED")
	if d["duplicate"] != true {
		t.Fatal("重送應標示為重複")
	}
	for _, raw := range d["snapshot"].(map[string]any)["players"].([]any) {
		p := raw.(map[string]any)
		if want := map[string]float64{a.playerID: 100, b.playerID: 80}[p["id"].(string)]; p["total"] != want {
			t.Fatalf("累計應為 %v，實際 %v", want, p["total"])
		}
	}
	a.none("ROUND_SETTLED", h3)
}

// 手機換了連線、舊連線還沒斷：主畫面只會收到接回通知，新連線收得到之後的狀態。
func TestPlayerTakeoverNotifiesHost(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	rid, _ := startRound(t, h, []*tc{a, b}, []string{"g-a"})
	h.collect("PLAYER_CONNECTION", a, b)
	a2 := e.dial(t)
	a2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": a.playerID, "playerToken": a.token})
	a2.expect("REJOIN_SUCCESS")
	got := h.collect("PLAYER_CONNECTION", a2)
	if len(got) != 1 || got[0]["playerId"] != a.playerID || got[0]["connected"] != true {
		t.Fatalf("主畫面應只收到一次接回: %v", got)
	}
	h.send("HOST_TO_PLAYERS", map[string]any{"roundId": rid, "targets": []string{a.playerID}, "state": map[string]any{"role": "spy"}})
	if s := a2.expect("CONTROLLER_STATE")["state"].(map[string]any); s["role"] != "spy" {
		t.Fatal(s)
	}
}

func TestDeadlineAbortsRound(t *testing.T) {
	e := newEnv(t, func(tm *match.Timing) { tm.Grace = 100 * time.Millisecond })
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	roundID, _ := startRound(t, h, []*tc{a, b}, []string{"g-short"})
	d := a.expect("ROUND_ABORTED")
	if d["reason"] != match.ReasonTimeout {
		t.Fatal(d)
	}
	h.send("ROUND_RESULT", map[string]any{"roundId": roundID, "scores": map[string]any{a.playerID: 1}})
	if d := h.expect("ERROR"); d["code"] != "BAD_PHASE" {
		t.Fatalf("逾時作廢後不能結算: %v", d)
	}
}

func TestPracticeRoundNotScored(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{"g-a"}})
	h.send("START_MATCH", map[string]any{"force": true})
	h.expect("MATCH_STARTED")
	h.send("ROUND_BEGIN", map[string]any{"practice": true})
	d := h.expect("ROUND_PLAYING")
	r := snapshotRound(d)
	if r["practice"] != true {
		t.Fatal("應是試玩")
	}
	h.send("ROUND_RESULT", map[string]any{"roundId": r["roundId"], "scores": map[string]any{a.playerID: 5, b.playerID: 1}})
	s := a.expect("ROUND_SETTLED")
	st := s["snapshot"].(map[string]any)["match"].(map[string]any)["standings"].([]any)
	if st[0].(map[string]any)["total"].(float64) != 0 {
		t.Fatal("試玩不計分")
	}
	if snapshotRound(s)["phase"] != "instructions" {
		t.Fatal("試玩結束應回到說明")
	}
}

func TestKickPlayer(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	h.send("KICK_PLAYER", map[string]any{"playerId": a.playerID})
	a.expect("KICKED")
	a2 := e.dial(t)
	a2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": a.playerID, "playerToken": a.token})
	if d := a2.expect("ERROR"); d["code"] != "KICKED" {
		t.Fatal(d)
	}
	a.send("SET_READY", map[string]any{"ready": true})
	if d := a.expect("ERROR"); d["code"] != "NOT_IN_ROOM" {
		t.Fatal(d)
	}
}

// 灌 1000 則連續輸入：伺服器限速、不崩潰，房主收到的量有上限，而且每一則都有交代；
// 別人的離散事件一則不少、順序不變。主畫面收得慢時也一樣。
func TestHighFrequencyInputIsBounded(t *testing.T) {
	for _, tt := range []struct {
		name  string
		stall time.Duration
	}{{"正常", 0}, {"主畫面卡住 1.2 秒", 1200 * time.Millisecond}} {
		t.Run(tt.name, func(t *testing.T) {
			e, ln := newSlowEnv(t)
			link := &slowLink{}
			ln.next.Store(link)
			h := e.host(t)
			ps := []*tc{e.player(t, h.roomID), e.player(t, h.roomID)}
			roundID, g := startRound(t, h, ps, []string{"g-a"})
			link.stall.Store(time.Now().Add(tt.stall).UnixNano())

			const flood = 1000
			start := time.Now()
			for i := 1; i <= flood; i++ {
				input(ps[0], g, roundID, i, true, map[string]any{"x": 0.5, "y": 0})
			}
			ps[0].fence()
			elapsed := time.Since(start).Seconds()
			for i := 1; i <= 5; i++ {
				input(ps[1], g, roundID, i, false, map[string]any{"n": i})
			}
			cont, disc := 0, []float64{}
			for _, d := range h.collect("PLAYER_INPUT", ps[1]) {
				if d["continuous"] == true {
					cont++
				} else {
					disc = append(disc, d["inputData"].(map[string]any)["n"].(float64))
				}
			}
			st := &e.hub.Stats
			limited, dropped := int(st.RateLimited.Load()), int(st.ContinuousDropped.Load())
			detail := fmt.Sprintf("收到 %d、限速 %d、塞車丟棄 %d、拒收 %d、斷線 %d、歷時 %.2f 秒",
				cont, limited, dropped, st.InputsRejected.Load(), st.SlowClientsKilled.Load(), elapsed)
			if fmt.Sprint(disc) != "[1 2 3 4 5]" {
				t.Fatalf("離散事件應全部到達且保序: %v（%s）", disc, detail)
			}
			if limit := int(60 + 40*elapsed + 1); cont+dropped > limit || limited == 0 {
				t.Fatalf("連續輸入應被限速，上限約 %d（%s）", limit, detail)
			}
			if cont+dropped+limited != flood || st.InputsRejected.Load() != 0 || st.SlowClientsKilled.Load() != 0 {
				t.Fatalf("%d 則輸入有不明去向（%s）", flood, detail)
			}
		})
	}
}

func TestConcurrentRoomsRace(t *testing.T) {
	// 多房間同時跑，給 -race 抓資料競爭
	e := newEnv(t)
	var wg sync.WaitGroup
	for k := 0; k < 4; k++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			h := e.host(t)
			ps := []*tc{e.player(t, h.roomID), e.player(t, h.roomID), e.player(t, h.roomID)}
			roundID, g := startRound(t, h, ps, []string{"g-a"})
			var pw sync.WaitGroup
			for _, p := range ps {
				pw.Add(1)
				go func(p *tc) {
					defer pw.Done()
					for i := 1; i <= 30; i++ {
						input(p, g, roundID, i, i%2 == 0, map[string]any{"i": i})
					}
				}(p)
			}
			pw.Wait()
			h.send("ROUND_RESULT", map[string]any{"roundId": roundID, "scores": map[string]any{ps[0].playerID: 1}})
			h.expect("ROUND_SETTLED")
		}()
	}
	wg.Wait()
}

func TestHostEndsGameEarlyAndGoesNext(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	roundID, _ := startRound(t, h, []*tc{a, b}, []string{"g-a", "g-b"})
	// 進行中：結束這一款，不計分，直接到第 2 款說明
	h.send("ROUND_ABORT", map[string]any{"roundId": roundID, "next": true})
	d := a.expect("ROUND_NEXT")
	r := snapshotRound(d)
	if r["phase"] != "instructions" || r["gameId"] != "g-b" {
		t.Fatalf("應進到第 2 款說明: %v", r)
	}
	st := d["snapshot"].(map[string]any)["match"].(map[string]any)["standings"].([]any)
	for _, s := range st {
		if s.(map[string]any)["total"].(float64) != 0 {
			t.Fatal("提前結束不計分")
		}
	}
	// 晚到的結果不能加分
	h.send("ROUND_RESULT", map[string]any{"roundId": roundID, "scores": map[string]any{a.playerID: 1}})
	if d := h.expect("ERROR"); d["code"] == "" {
		t.Fatal("舊回合結果應被拒絕")
	}
	// 最後一款提前結束 → 比賽結束
	roundID2, _ := beginRound(t, h)
	h.send("ROUND_ABORT", map[string]any{"roundId": roundID2, "next": true})
	a.expect("MATCH_FINISHED")
}

func TestHostEndsPracticeReturnsToInstructions(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	_ = b
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{"g-a", "g-b"}})
	h.send("START_MATCH", map[string]any{"force": true})
	h.expect("MATCH_STARTED")
	h.send("ROUND_BEGIN", map[string]any{"practice": true})
	r := snapshotRound(h.expect("ROUND_PLAYING"))
	h.send("ROUND_ABORT", map[string]any{"roundId": r["roundId"], "next": true})
	d := a.expect("ROUND_ABORTED")
	if r2 := snapshotRound(d); r2["phase"] != "instructions" || r2["gameId"] != "g-a" {
		t.Fatalf("結束試玩應回到同一款說明: %v", r2)
	}
}

func TestBetaGameCanStartOnProduction(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a, b := e.player(t, h.roomID), e.player(t, h.roomID)
	_, gameID := startRound(t, h, []*tc{a, b}, []string{"g-todo", "g-beta"})
	if gameID != "g-beta" {
		t.Fatalf("自選測試版應可直接開始，實際 %s", gameID)
	}
	r, err := e.hub.rooms.Get(h.roomID)
	if err != nil {
		t.Fatal(err)
	}
	r.Lock()
	defer r.Unlock()
	if d := r.Match.Round.Duration; d != 90 {
		t.Fatalf("截止時間應依整局上限 90 秒，實際 %v", d)
	}
}

func TestJoinSelectedCharacter(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	p := e.dial(t)
	p.send("JOIN_ROOM", map[string]any{"roomId": h.roomID, "character": "fox"})
	d := p.expect("JOIN_SUCCESS")
	check := func(data map[string]any) {
		t.Helper()
		players := data["snapshot"].(map[string]any)["players"].([]any)
		if len(players) != 1 || players[0].(map[string]any)["character"] != "fox" {
			t.Fatalf("玩家和房主快照應包含選取角色: %v", players)
		}
	}
	check(d)
	check(h.expect("ROOM_UPDATED"))
	bad := e.dial(t)
	bad.send("JOIN_ROOM", map[string]any{"roomId": h.roomID, "character": "invalid"})
	if d := bad.expect("ERROR"); d["code"] != "BAD_PAYLOAD" {
		t.Fatalf("無效角色應回傳錯誤: %v", d)
	}
}

// joinTwice 首份回覆還沒讀到就在同一條連線重送，回傳兩份 JOIN_SUCCESS
func joinTwice(t *testing.T, p *tc, first, retry map[string]any) (map[string]any, map[string]any) {
	t.Helper()
	p.send("JOIN_ROOM", first)
	p.send("JOIN_ROOM", retry)
	return p.expect("JOIN_SUCCESS"), p.expect("JOIN_SUCCESS")
}

func playersOf(d map[string]any) []any { return d["snapshot"].(map[string]any)["players"].([]any) }

func TestJoinRetryKeepsIdentity(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	p := e.dial(t)
	// 重試時 payload 換角色、小寫或帶空白房號、夾帶別的 playerId，都不影響身分
	a, b := joinTwice(t, p, map[string]any{"roomId": h.roomID, "character": "fox"},
		map[string]any{"roomId": " " + strings.ToLower(h.roomID) + " ", "character": "cat", "playerId": "forged"})
	if a["playerId"] != b["playerId"] || a["playerToken"] != b["playerToken"] || b["playerToken"] == "" {
		t.Fatalf("重試應拿回同一身分: %v / %v", a["playerId"], b["playerId"])
	}
	if ps := playersOf(b); len(ps) != 1 || ps[0].(map[string]any)["character"] != "fox" {
		t.Fatalf("重試不應新增或改變玩家: %v", ps)
	}
	if n := len(h.collect("PLAYER_CONNECTION", p)); n != 1 {
		t.Fatalf("房主只應看到一次加入，實際 %d", n)
	}

	// 重試後連線仍有身分：廣播收得到、輸入送得到房主
	p.playerID, p.token = b["playerId"].(string), b["playerToken"].(string)
	other := e.player(t, h.roomID)
	roundID, gameID := startRound(t, h, []*tc{p, other}, []string{"g-a"})
	p.expect("ROUND_PLAYING")
	input(p, gameID, roundID, 1, false, map[string]any{})
	if d := h.expect("PLAYER_INPUT"); d["playerId"] != p.playerID {
		t.Fatalf("房主應收到重試玩家的輸入: %v", d)
	}

	// 遊戲進行中再重試一次也一樣
	p.send("JOIN_ROOM", map[string]any{"roomId": h.roomID})
	if d := p.expect("JOIN_SUCCESS"); d["playerId"] != p.playerID || len(playersOf(d)) != 2 {
		t.Fatalf("遊戲中重試應拿回同一身分: %v", d)
	}

	// token 仍可在新連線接回
	p2 := e.dial(t)
	p2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": p.playerID, "playerToken": p.token})
	p2.expect("REJOIN_SUCCESS")
}

func TestJoinRetryOnLastSeat(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	for i := 0; i < 7; i++ {
		e.player(t, h.roomID)
	}
	req := map[string]any{"roomId": h.roomID}
	a, b := joinTwice(t, e.dial(t), req, req)
	if a["playerId"] != b["playerId"] || len(playersOf(b)) != 8 {
		t.Fatalf("最後一席重試應拿回同一身分且維持 8 人: %d", len(playersOf(b)))
	}
}

func TestJoinRetryWithSameName(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	req := map[string]any{"roomId": h.roomID, "playerName": "小明"}
	a, b := joinTwice(t, e.dial(t), req, req)
	if ps := playersOf(b); a["playerId"] != b["playerId"] || len(ps) != 1 || ps[0].(map[string]any)["name"] != "小明" {
		t.Fatalf("同暱稱重試應拿回同一身分: %v", ps)
	}
	// 別的連線用同一個名字仍然要被擋
	other := e.dial(t)
	other.send("JOIN_ROOM", req)
	if d := other.expect("ERROR"); d["code"] != "NAME_TAKEN" {
		t.Fatalf("別人用同名應 NAME_TAKEN: %v", d)
	}
}

func TestJoinOtherRoomStillLeavesCurrent(t *testing.T) {
	e := newEnv(t)
	h1, h2 := e.host(t), e.host(t)
	p := e.dial(t)
	a, _ := joinTwice(t, p, map[string]any{"roomId": h1.roomID}, map[string]any{"roomId": h1.roomID})
	p.send("JOIN_ROOM", map[string]any{"roomId": h2.roomID})
	b := p.expect("JOIN_SUCCESS")
	if b["roomId"] != h2.roomID || b["playerId"] == a["playerId"] || b["playerToken"] == a["playerToken"] {
		t.Fatalf("換房應拿到新房的新身分: %v", b)
	}
	p.expect("ROOM_UPDATED")
	h1.send("UPDATE_SETTINGS", map[string]any{"rounds": 3})
	h1.expect("ROOM_UPDATED")
	p.none("ROOM_UPDATED", h1) // 不再收到舊房廣播
	p.send("SET_READY", map[string]any{"ready": true})
	if d := p.expect("ROOM_UPDATED"); d["snapshot"].(map[string]any)["roomId"] != h2.roomID {
		t.Fatalf("操作應作用在新房: %v", d)
	}

	// 被踢出後重新加入不算重試，要走正常加入
	h2.send("KICK_PLAYER", map[string]any{"playerId": b["playerId"]})
	p.expect("KICKED")
	p.send("JOIN_ROOM", map[string]any{"roomId": h2.roomID})
	if d := p.expect("JOIN_SUCCESS"); d["playerId"] == b["playerId"] {
		t.Fatal("被踢後不應拿回原身分")
	}
}

func TestLobbyInputIsolationAndReconnect(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	b := e.player(t, h.roomID)
	a.send("LOBBY_INPUT", map[string]any{"action": "skip"})
	h.expect("LOBBY_STATE")
	b.send("LOBBY_INPUT", map[string]any{"action": "skip"})
	h.expect("LOBBY_STATE")
	a.send("LOBBY_INPUT", map[string]any{"action": "move", "x": 1, "z": 0, "playerId": b.playerID})
	d := h.expect("LOBBY_STATE")
	poses := d["lobby"].(map[string]any)["poses"].(map[string]any)
	pa := poses[a.playerID].(map[string]any)
	pb := poses[b.playerID].(map[string]any)
	if pa["x"].(float64) <= -3 || pb["x"].(float64) != 3 {
		t.Fatal("lobby input must only move authenticated sender")
	}
	h.none("PLAYER_INPUT", a)
	a2 := e.dial(t)
	a2.send("REJOIN_ROOM", map[string]any{"roomId": h.roomID, "playerId": a.playerID, "playerToken": a.token})
	res := a2.expect("REJOIN_SUCCESS")
	state := res["snapshot"].(map[string]any)["lobby"].(map[string]any)["poses"].(map[string]any)
	if len(state) != 2 || state[a.playerID].(map[string]any)["x"] != pa["x"] {
		t.Fatal("rejoin must keep position and not duplicate players")
	}
	_, _ = startRound(t, h, []*tc{a2, b}, []string{"g-a"})
	a2.send("LOBBY_INPUT", map[string]any{"action": "move", "x": 1, "z": 0})
	a2.kept = a2.fence()
	for _, m := range h.fence() {
		if m.Type == "LOBBY_STATE" || m.Type == "PLAYER_INPUT" {
			t.Fatalf("遊戲中不應處理大廳操作: %s", m.Type)
		}
	}
}

func TestRoundOptionsValidatedAndBroadcast(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	a := e.player(t, h.roomID)
	e.player(t, h.roomID)
	h.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{"g-a"}})
	h.send("START_MATCH", map[string]any{"force": true})
	h.expect("MATCH_STARTED")
	h.send("ROUND_BEGIN", map[string]any{"options": map[string]any{"rounds": 4}})
	if d := h.expect("ERROR"); d["code"] != "BAD_REQUEST" {
		t.Fatalf("expected an invalid option error: %v", d)
	}
	h.send("ROUND_BEGIN", map[string]any{"options": map[string]any{"rounds": 2}})
	r := snapshotRound(a.expect("ROUND_COUNTDOWN"))
	options, ok := r["options"].(map[string]any)
	if !ok || options["rounds"] != float64(2) {
		t.Fatalf("expected options in the player snapshot: %v", r)
	}
}

func TestRTCSignalStaysInRoomWithServerIdentity(t *testing.T) {
	e := newEnv(t)
	h1, h2 := e.host(t), e.host(t)
	a, b := e.player(t, h1.roomID), e.player(t, h1.roomID)
	x := e.player(t, h2.roomID)

	// 玩家冒充別人：房主看到的仍是連線本人，且只有自己的房主收得到
	a.send("RTC_SIGNAL", map[string]any{"playerId": b.playerID, "roomId": h2.roomID, "signal": map[string]any{"sid": "s1"}})
	if d := h1.expect("RTC_SIGNAL"); d["playerId"] != a.playerID {
		t.Fatalf("信令身分應由伺服器決定: %v", d)
	}
	h2.none("RTC_SIGNAL", a)
	b.none("RTC_SIGNAL")

	// 房主只能回給自己房間的那位玩家
	h1.send("RTC_SIGNAL", map[string]any{"playerId": x.playerID, "signal": map[string]any{"sid": "s1"}})
	x.none("RTC_SIGNAL", h1)
	h1.send("RTC_SIGNAL", map[string]any{"playerId": a.playerID, "signal": map[string]any{"sid": "s2"}})
	if d := a.expect("RTC_SIGNAL"); d["signal"].(map[string]any)["sid"] != "s2" {
		t.Fatalf("玩家應收到房主的回覆: %v", d)
	}
	b.none("RTC_SIGNAL", h1)

	// 被踢的人不能再送；過大的信令丟掉
	b.send("RTC_SIGNAL", map[string]any{"signal": strings.Repeat("x", maxRTCSignal+1)})
	h1.send("KICK_PLAYER", map[string]any{"playerId": a.playerID})
	a.expect("KICKED")
	a.send("RTC_SIGNAL", map[string]any{"signal": map[string]any{"sid": "s3"}})
	h1.none("RTC_SIGNAL", a, b)
}

func TestTeamAverageFromCatalog(t *testing.T) {
	e := newEnv(t)
	e.hub.catalog = catalog.MustLoad()
	h := e.host(t)
	players := make([]*tc, 5)
	scores := map[string]float64{}
	teams := map[string]string{}
	for i, raw := range []float64{1.0 / 3, 1, 4.0 / 3, 1, 1.0 / 3} {
		p := e.player(t, h.roomID)
		players[i] = p
		scores[p.playerID] = raw
		teams[p.playerID] = []string{"red", "blue"}[i%2]
	}
	rid, _ := startRound(t, h, players, []string{"231-cream-pie-duel"})
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": scores, "teams": teams})
	result := h.expect("ROUND_SETTLED")["result"].(map[string]any)
	entries := result["entries"].([]any)
	if len(entries) != 5 {
		t.Fatalf("結算應含五人: %v", entries)
	}
	for _, entry := range entries {
		if entry.(map[string]any)["teamRank"] != float64(1) {
			t.Fatalf("兩隊平均命中 2 次應並列: %v", entries)
		}
	}
}

// 主畫面替 8 位玩家逐一更新提示時，不能被一般訊息的限速丟掉，也不能連帶丟掉結算。
func TestHostStateBurstKeepsEveryUpdateAndResult(t *testing.T) {
	e := newEnv(t)
	h := e.host(t)
	players := make([]*tc, 8)
	scores := map[string]float64{}
	for i := range players {
		players[i] = e.player(t, h.roomID)
		scores[players[i].playerID] = float64(i)
	}
	rid, _ := startRound(t, h, players, []string{"g-a"})
	for _, p := range players {
		p.fence() // 開場的廣播先收完，佇列從空的開始；否則電腦忙時會進入塞車合併，那是另一個測試的範圍
	}
	const updates = 25 // 200 則，超過一般訊息的 80 則上限
	for n := 1; n <= updates; n++ {
		for _, p := range players {
			h.send("HOST_TO_PLAYERS", map[string]any{"roundId": rid, "targets": []string{p.playerID}, "state": map[string]any{"n": n}})
		}
	}
	h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": scores})
	for _, p := range players {
		for n := 1; n <= updates; n++ {
			got := p.expect("CONTROLLER_STATE")["state"].(map[string]any)["n"]
			if got != float64(n) {
				t.Fatalf("第 %d 則更新變成 %v", n, got)
			}
		}
	}
	h.expect("ROUND_SETTLED")
	if n := e.hub.Stats.RateLimited.Load(); n != 0 {
		t.Fatalf("主畫面更新被限速丟掉 %d 則", n)
	}
}
