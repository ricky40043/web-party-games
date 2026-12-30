package ws

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"party-games/internal/catalog"
	"party-games/internal/room"
)

// slowConn 模擬網路慢的手機：每秒只能送出 rate 位元組，並可先完全卡住一段時間。
type slowConn struct {
	net.Conn
	link *slowLink
}

type slowLink struct {
	rate  atomic.Int64 // 0 = 不限速
	stall atomic.Int64 // 卡到這個時間（UnixNano）
}

func (s *slowConn) Write(b []byte) (int, error) {
	if d := s.link.stall.Load() - time.Now().UnixNano(); d > 0 {
		time.Sleep(time.Duration(d))
	}
	if r := s.link.rate.Load(); r > 0 {
		time.Sleep(time.Duration(int64(len(b)) * int64(time.Second) / r))
	}
	return s.Conn.Write(b)
}

type slowListener struct {
	net.Listener
	next atomic.Pointer[slowLink] // 下一條連線套用
}

func (l *slowListener) Accept() (net.Conn, error) {
	c, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	if link := l.next.Swap(nil); link != nil {
		return &slowConn{Conn: c, link: link}, nil
	}
	return c, nil
}

// 主畫面每秒送 160 則（8 人各 20 則或全體廣播），一支慢手機不能被斷線，最後的鎖定與結算也要到。
func TestSlowPhoneKeepsFinalStateAndResult(t *testing.T) {
	cases := []struct {
		name      string
		broadcast bool
		stall     time.Duration
		rate      int64
	}{
		{"各自更新、卡住 3 秒", false, 3 * time.Second, 0},
		{"各自更新、每秒 6 KB", false, 0, 6 << 10},
		{"全體廣播、卡住 3 秒", true, 3 * time.Second, 0},
		{"全體廣播、每秒 12 KB", true, 0, 12 << 10},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			cat, err := catalog.Parse([]byte(testCatalog))
			if err != nil {
				t.Fatal(err)
			}
			hub := NewHub(room.NewService(8, 6), cat, "http://test")
			hub.Timing.Countdown = 60 * time.Millisecond
			srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { ServeWS(hub, w, r) }))
			ln := &slowListener{Listener: srv.Listener}
			srv.Listener = ln
			srv.Start()
			t.Cleanup(srv.Close)
			e := &env{srv: srv, hub: hub}

			h := e.host(t)
			link := &slowLink{}
			ln.next.Store(link)
			players := make([]*tc, 8)
			scores := map[string]float64{}
			for i := range players {
				players[i] = e.player(t, h.roomID)
				scores[players[i].playerID] = float64(i)
			}
			slow := players[0]
			rid, _ := startRound(t, h, players, []string{"g-a"})
			slow.expect("ROUND_PLAYING")
			link.rate.Store(tt.rate)
			link.stall.Store(time.Now().Add(tt.stall).UnixNano())

			// 只在開頭送一次的欄位，之後被合併也不能不見
			h.send("HOST_TO_PLAYERS", map[string]any{"roundId": rid, "targets": []string{}, "state": map[string]any{"role": "seeker"}})
			tick := time.NewTicker(50 * time.Millisecond)
			defer tick.Stop()
			for n := 1; n <= 80; n++ { // 4 秒，每秒 160 則
				for _, p := range players {
					targets := []string{p.playerID}
					if tt.broadcast {
						targets = []string{}
					}
					h.send("HOST_TO_PLAYERS", map[string]any{"roundId": rid, "targets": targets, "state": map[string]any{
						"prompt": "按住吸氣，看主畫面量表滿格再放開", "score": "68%", "n": n, "locked": false}})
				}
				<-tick.C
			}
			h.send("HOST_TO_PLAYERS", map[string]any{"roundId": rid, "targets": []string{}, "state": map[string]any{"prompt": "回合結束", "locked": true}})
			h.send("ROUND_RESULT", map[string]any{"roundId": rid, "scores": scores})
			h.expect("ROUND_SETTLED")

			state := map[string]any{}
			deadline := time.After(20 * time.Second)
			for settled := false; !settled; {
				select {
				case m, ok := <-slow.in:
					if !ok {
						t.Fatalf("慢手機被斷線（佇列滿 %d 次）", hub.Stats.SlowClientsKilled.Load())
					}
					switch m.Type {
					case "CONTROLLER_STATE":
						var d struct{ State map[string]any }
						if err := json.Unmarshal(m.Data, &d); err != nil {
							t.Fatal(err)
						}
						for k, v := range d.State {
							state[k] = v
						}
					case "ROUND_SETTLED":
						settled = true
					}
				case <-deadline:
					t.Fatal("慢手機 20 秒內沒收到結算")
				}
			}
			if state["locked"] != true || state["prompt"] != "回合結束" || state["role"] != "seeker" || state["n"] != float64(80) {
				t.Fatalf("結算前的最後狀態不完整: %v", state)
			}
			if n := hub.Stats.SlowClientsKilled.Load(); n != 0 {
				t.Fatalf("有 %d 支手機被斷線", n)
			}
		})
	}
}

// 塞車時只有 CONTROLLER_STATE 會合併：其他訊息一則不少、順序不變，
// 而且每一則之前手機拿到的狀態，都是主畫面在那之前送出的最新值。
func TestCongestedQueueMergesOnlyControllerState(t *testing.T) {
	c := newClient(nil, &Hub{}) // 不啟動 writePump，模擬手機完全沒在收
	put := func(round string, fields map[string]any) {
		raw, _ := json.Marshal(fields)
		c.enqueueState(round, raw, controllerState(round, json.RawMessage(raw)))
	}
	n := 0
	burst := func(round string) {
		for i := 0; i < 160; i++ {
			n++
			put(round, map[string]any{"n": n, "locked": false})
		}
	}
	put("r1", map[string]any{"role": "seeker"})
	burst("r1")
	c.sendMessage("PLAYER_CONNECTION", map[string]any{"mark": n})
	burst("r1")
	c.sendMessage("ROUND_PAUSED", map[string]any{"mark": n})
	c.sendMessage("ROUND_RESUMED", map[string]any{"mark": n})
	burst("r1")
	put("r1", map[string]any{"locked": true})
	c.sendMessage("ROUND_SETTLED", map[string]any{"mark": n, "locked": true})
	burst("r2") // 換下一回合：不能混到上一回合的欄位
	c.sendMessage("KICKED", map[string]any{"mark": n})
	burst("r2")

	var got []string
	states := map[string]map[string]any{}
	last := ""
	read := func(payload []byte) {
		var m struct {
			Type string
			Data struct {
				RoundID string
				State   map[string]any
				Mark    float64
				Locked  bool
			}
		}
		if err := json.Unmarshal(payload, &m); err != nil {
			t.Fatal(err)
		}
		if m.Type == "CONTROLLER_STATE" {
			last = m.Data.RoundID
			if states[last] == nil {
				states[last] = map[string]any{}
			}
			for k, v := range m.Data.State {
				states[last][k] = v
			}
			return
		}
		got = append(got, m.Type)
		if s := states[last]; s["n"] != m.Data.Mark || s["locked"] != m.Data.Locked {
			t.Fatalf("%s 之前的狀態不是最新: %v，應為 %v", m.Type, s, m.Data)
		}
	}
	for len(c.send) > 0 {
		read(<-c.send)
	}
	if p := c.takeDrainedState(); p != nil {
		read(p)
	}
	if want := "[PLAYER_CONNECTION ROUND_PAUSED ROUND_RESUMED ROUND_SETTLED KICKED]"; fmt.Sprint(got) != want {
		t.Fatalf("訊息順序 %v，應為 %s", got, want)
	}
	if states["r1"]["role"] != "seeker" || states["r2"]["role"] != nil || states["r2"]["n"] != float64(n) {
		t.Fatalf("最後狀態錯誤: %v", states)
	}
}
