// loadtest：對執行中的伺服器開 1 個主畫面 + N 個玩家（真實 WebSocket），
// 玩家以固定頻率送輸入，主畫面收到時計算「玩家送出 → 主畫面收到」的延遲。
// 送出時間放在 inputData 裡、與接收端同一個程序同一個時鐘，量到的是精確實測值。
//
//	go run ./cmd/loadtest -url ws://localhost:8082/ws -players 8 -seconds 10 -hz 10 -rooms 1
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"sort"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

type msg struct {
	Type string          `json:"type"`
	Data json.RawMessage `json:"data"`
}

type conn struct {
	c  *websocket.Conn
	in chan msg
	mu sync.Mutex
}

func dial(url string) *conn {
	c, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		log.Fatalf("連線失敗: %v", err)
	}
	cc := &conn{c: c, in: make(chan msg, 65536)}
	go func() {
		defer close(cc.in)
		for {
			_, raw, err := c.ReadMessage()
			if err != nil {
				return
			}
			var m msg
			if json.Unmarshal(raw, &m) == nil {
				cc.in <- m
			}
		}
	}()
	return cc
}

func (c *conn) send(typ string, data any) {
	c.mu.Lock()
	defer c.mu.Unlock()
	_ = c.c.WriteJSON(map[string]any{"type": typ, "data": data})
}

func (c *conn) expect(typ string) map[string]any {
	timeout := time.After(10 * time.Second)
	for {
		select {
		case m, ok := <-c.in:
			if !ok {
				log.Fatalf("連線中斷，等不到 %s", typ)
			}
			if m.Type == "ERROR" {
				log.Fatalf("伺服器錯誤（等 %s 時）: %s", typ, m.Data)
			}
			if m.Type == typ {
				var out map[string]any
				_ = json.Unmarshal(m.Data, &out)
				return out
			}
		case <-timeout:
			log.Fatalf("等不到 %s", typ)
		}
	}
}

func roundOf(d map[string]any) (string, string) {
	r := d["snapshot"].(map[string]any)["match"].(map[string]any)["round"].(map[string]any)
	return r["roundId"].(string), r["gameId"].(string)
}

type result struct {
	lat      []float64
	sent     int64
	received int64
}

func runRoom(url, game string, players, hz int, dur time.Duration) result {
	host := dial(url)
	host.send("CREATE_ROOM", map[string]any{"hostName": "loadtest"})
	roomID := host.expect("ROOM_CREATED")["roomId"].(string)
	ps := make([]*conn, players)
	for i := range ps {
		ps[i] = dial(url)
		ps[i].send("JOIN_ROOM", map[string]any{"roomId": roomID})
		ps[i].expect("JOIN_SUCCESS")
	}
	host.send("UPDATE_SETTINGS", map[string]any{"selectionMode": "custom", "playlist": []string{game}})
	host.expect("ROOM_UPDATED")
	host.send("START_MATCH", map[string]any{"force": true})
	host.expect("MATCH_STARTED")
	host.send("ROUND_BEGIN", map[string]any{"practice": false})
	roundID, gameID := roundOf(host.expect("ROUND_PLAYING"))

	var res result
	var mu sync.Mutex
	done := make(chan struct{})
	go func() {
		for m := range host.in {
			if m.Type != "PLAYER_INPUT" {
				continue
			}
			var d struct {
				InputData struct {
					T int64 `json:"t"`
				} `json:"inputData"`
			}
			if json.Unmarshal(m.Data, &d) == nil && d.InputData.T > 0 {
				mu.Lock()
				res.lat = append(res.lat, float64(time.Now().UnixNano()-d.InputData.T)/1e6)
				mu.Unlock()
				atomic.AddInt64(&res.received, 1)
			}
		}
		close(done)
	}()

	var wg sync.WaitGroup
	end := time.Now().Add(dur)
	for _, p := range ps {
		wg.Add(1)
		go func(p *conn) {
			defer wg.Done()
			tick := time.NewTicker(time.Second / time.Duration(hz))
			defer tick.Stop()
			seq := 0
			for time.Now().Before(end) {
				<-tick.C
				seq++
				p.send("GAME_INPUT", map[string]any{
					"gameId": gameID, "roundId": roundID, "sequenceNumber": seq,
					"timestamp": time.Now().UnixMilli(), "inputType": "press", "continuous": false,
					"inputData": map[string]any{"t": time.Now().UnixNano()},
				})
				atomic.AddInt64(&res.sent, 1)
			}
		}(p)
	}
	wg.Wait()
	time.Sleep(500 * time.Millisecond)
	host.send("LEAVE_ROOM", nil)
	_ = host.c.Close()
	for _, p := range ps {
		_ = p.c.Close()
	}
	<-done
	mu.Lock()
	defer mu.Unlock()
	return res
}

func pct(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	i := int(p / 100 * float64(len(sorted)))
	if i >= len(sorted) {
		i = len(sorted) - 1
	}
	return sorted[i]
}

func main() {
	url := flag.String("url", "ws://localhost:8082/ws", "WebSocket 位址")
	players := flag.Int("players", 8, "每間房玩家數")
	rooms := flag.Int("rooms", 1, "同時幾間房")
	seconds := flag.Int("seconds", 10, "每位玩家送輸入的秒數")
	hz := flag.Int("hz", 10, "每位玩家每秒送幾個離散輸入（伺服器限速 30/s）")
	game := flag.String("game", "001-mash-sprint", "用哪一款（必須是 done）")
	flag.Parse()

	var wg sync.WaitGroup
	results := make([]result, *rooms)
	for i := 0; i < *rooms; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			results[i] = runRoom(*url, *game, *players, *hz, time.Duration(*seconds)*time.Second)
		}(i)
	}
	wg.Wait()

	var all []float64
	var sent, recv int64
	for _, r := range results {
		all = append(all, r.lat...)
		sent += r.sent
		recv += r.received
	}
	sort.Float64s(all)
	host, _ := os.Hostname()
	fmt.Printf("環境：%s，%d 間房 × (1 主畫面 + %d 玩家)，每人 %d Hz × %d 秒\n", host, *rooms, *players, *hz, *seconds)
	fmt.Printf("送出 %d 則，主畫面收到 %d 則（%.1f%%）\n", sent, recv, float64(recv)*100/float64(max(sent, 1)))
	fmt.Printf("輸入延遲（玩家送出→主畫面收到）p50 %.2fms  p95 %.2fms  p99 %.2fms  max %.2fms\n",
		pct(all, 50), pct(all, 95), pct(all, 99), pct(all, 100))
}
