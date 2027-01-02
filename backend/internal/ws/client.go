package ws

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"party-games/internal/ratelimit"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = (pongWait * 9) / 10
	maxMessageSize = 16 * 1024
	sendBuffer     = 256
	// 可丟棄訊息（連續輸入）在佇列超過這個長度時就丟，保留空間給離散事件
	droppableHighWater = sendBuffer / 2
	// 手機狀態積到這麼多就開始合併成一則最新狀態
	stateHighWater = 32
	// 合併中的狀態超過這個大小就先排進佇列，避免一直換欄位名稱把記憶體撐大
	maxPendingState  = 32 * 1024
	pendingFieldCost = 64 // 每個欄位在 map 裡的固定開銷（估計值）
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  2048,
	WriteBufferSize: 2048,
	CheckOrigin:     func(r *http.Request) bool { return true },
}

type inMessage struct {
	Type string          `json:"type"`
	Data json.RawMessage `json:"data"`
}

type outMessage struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

// Client 一條 WebSocket 連線。身分欄位會被其他 goroutine（Hub、計時器）讀，要經過 mu。
type Client struct {
	ID   string
	hub  *Hub
	conn *websocket.Conn
	send chan []byte

	mu       sync.Mutex
	roomID   string
	playerID string
	isHost   bool

	// qmu 保護 send 的關閉：channel 的「關閉」與「寫入」同時發生是資料競爭
	// （beauty-game 用 recover 吞掉 panic，-race 仍會抓到）
	qmu    sync.Mutex
	closed bool
	// 塞車時合併中的手機狀態（同一回合逐欄位取最新）；受 qmu 保護
	pendingRound string
	pendingState map[string]json.RawMessage
	pendingBytes int

	// 以下只在 readPump goroutine 使用
	limDiscrete   *ratelimit.Bucket
	limContinuous *ratelimit.Bucket
	limOther      *ratelimit.Bucket
	limHostState  *ratelimit.Bucket // HOST_TO_PLAYERS 獨立計算，不佔用結算等訊息的額度
	lastLimitWarn time.Time
}

func newClient(conn *websocket.Conn, hub *Hub) *Client {
	return &Client{
		ID:            uuid.NewString(),
		hub:           hub,
		conn:          conn,
		send:          make(chan []byte, sendBuffer),
		limDiscrete:   ratelimit.New(30, 40),
		limContinuous: ratelimit.New(40, 60),
		limOther:      ratelimit.New(40, 80),
		limHostState:  ratelimit.New(200, 400), // 8 人各自更新提示，每秒 10～20 次
	}
}

func (c *Client) identity() (roomID, playerID string, isHost bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.roomID, c.playerID, c.isHost
}

func (c *Client) roomIDUnsafe() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.roomID
}

func (c *Client) setIdentity(roomID, playerID string, isHost bool) {
	c.mu.Lock()
	c.roomID, c.playerID, c.isHost = roomID, playerID, isHost
	c.mu.Unlock()
}

func (c *Client) clearIdentity() { c.setIdentity("", "", false) }

func (c *Client) closeSend() {
	c.qmu.Lock()
	defer c.qmu.Unlock()
	if !c.closed {
		c.closed = true
		close(c.send)
	}
}

// enqueue 放進送出佇列。
//   - 可丟棄的（連續輸入）：佇列過半就丟，新的狀態馬上會再來
//   - 不可丟棄的：佇列滿了代表這條連線跟不上，直接斷線讓它重連拿 snapshot，
//     比默默漏掉一則「回合結束」好
func (c *Client) enqueue(payload []byte, droppable bool) {
	c.qmu.Lock()
	defer c.qmu.Unlock()
	if c.closed {
		return
	}
	if droppable && len(c.send) >= droppableHighWater {
		c.hub.Stats.ContinuousDropped.Add(1)
		return
	}
	if !droppable {
		c.flushStateLocked() // 換階段、結算等訊息不能超前還沒送出的狀態
	}
	c.pushLocked(payload, droppable)
}

// enqueueState 送手機狀態（CONTROLLER_STATE）。手機端逐欄位合併，所以塞車時只留每個欄位的最新值，
// 不會因為提示太多把佇列塞滿而斷線，鎖定也不會遺失。
func (c *Client) enqueueState(roundID string, state json.RawMessage, payload []byte) {
	c.qmu.Lock()
	defer c.qmu.Unlock()
	if c.closed {
		return
	}
	if c.pendingState == nil && len(c.send) < stateHighWater {
		c.pushLocked(payload, false)
		return
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(state, &fields) != nil {
		c.flushStateLocked()
		c.pushLocked(payload, false)
		return
	}
	if c.pendingState != nil && c.pendingRound != roundID {
		c.flushStateLocked()
	}
	if c.pendingState == nil {
		c.pendingRound, c.pendingState = roundID, make(map[string]json.RawMessage, len(fields))
	}
	for k, v := range fields {
		if old, ok := c.pendingState[k]; ok {
			c.pendingBytes -= len(old)
		} else {
			c.pendingBytes += len(k) + pendingFieldCost
		}
		c.pendingBytes += len(v)
		c.pendingState[k] = v
	}
	if c.pendingBytes > maxPendingState {
		c.flushStateLocked()
	}
}

func (c *Client) flushStateLocked() {
	if payload := c.takeStateLocked(); payload != nil {
		c.pushLocked(payload, false)
	}
}

func (c *Client) takeStateLocked() []byte {
	if c.pendingState == nil {
		return nil
	}
	payload := controllerState(c.pendingRound, c.pendingState)
	c.pendingState, c.pendingBytes = nil, 0
	return payload
}

// takeDrainedState 佇列送完後，取出塞車期間合併的狀態
func (c *Client) takeDrainedState() []byte {
	c.qmu.Lock()
	defer c.qmu.Unlock()
	if c.closed || len(c.send) > 0 {
		return nil
	}
	return c.takeStateLocked()
}

func controllerState(roundID string, state any) []byte {
	return encode("CONTROLLER_STATE", map[string]any{"roundId": roundID, "state": state})
}

func (c *Client) pushLocked(payload []byte, droppable bool) {
	select {
	case c.send <- payload:
	default:
		if droppable {
			c.hub.Stats.ContinuousDropped.Add(1)
			return
		}
		c.hub.Stats.SlowClientsKilled.Add(1)
		log.Printf("⚠️ client=%s 佇列已滿，斷線讓它重連", c.ID)
		_ = c.conn.Close()
	}
}

func (c *Client) sendMessage(typ string, data any) { c.enqueue(encode(typ, data), false) }

func (c *Client) sendError(code, message string) {
	c.sendMessage("ERROR", map[string]any{"code": code, "message": message})
}

func (c *Client) readPump() {
	defer func() {
		c.hub.unregister(c)
		_ = c.conn.Close()
	}()
	c.conn.SetReadLimit(maxMessageSize)
	_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error { return c.conn.SetReadDeadline(time.Now().Add(pongWait)) })

	for {
		_, raw, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		// 應用層 PING 也算活著（有些代理會吞掉 WebSocket 控制幀）
		_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
		var msg inMessage
		if err := json.Unmarshal(raw, &msg); err != nil {
			c.sendError("BAD_MESSAGE", "訊息格式錯誤")
			continue
		}
		c.dispatch(&msg)
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		_ = c.conn.Close()
	}()
	for {
		select {
		case payload, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, payload); err != nil {
				return
			}
			if state := c.takeDrainedState(); state != nil {
				_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
				if err := c.conn.WriteMessage(websocket.TextMessage, state); err != nil {
					return
				}
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// limited 依訊息種類限速。被擋的訊息直接丟掉；每 2 秒最多回一次警告，避免放大流量。
func (c *Client) limited(msg *inMessage) bool {
	var b = c.limOther
	if msg.Type == "GAME_INPUT" {
		var probe struct {
			Continuous bool `json:"continuous"`
		}
		_ = json.Unmarshal(msg.Data, &probe)
		if probe.Continuous {
			b = c.limContinuous
		} else {
			b = c.limDiscrete
		}
	} else if msg.Type == "HOST_TO_PLAYERS" {
		b = c.limHostState
	}
	if b.Allow() {
		return false
	}
	c.hub.Stats.RateLimited.Add(1)
	if time.Since(c.lastLimitWarn) > 2*time.Second {
		c.lastLimitWarn = time.Now()
		c.sendError("RATE_LIMITED", "操作太頻繁了，部分輸入被忽略")
	}
	return true
}

func (c *Client) dispatch(msg *inMessage) {
	if msg.Type == "PING" {
		var p struct {
			T float64 `json:"t"`
		}
		_ = json.Unmarshal(msg.Data, &p)
		c.sendMessage("PONG", map[string]any{"t": p.T, "serverTime": c.hub.now().UnixMilli()})
		return
	}
	if c.limited(msg) {
		return
	}
	switch msg.Type {
	case "CREATE_ROOM":
		c.handleCreateRoom(msg.Data)
	case "JOIN_ROOM":
		c.handleJoinRoom(msg.Data)
	case "CHECK_ROOM":
		c.handleCheckRoom(msg.Data)
	case "REJOIN_ROOM":
		c.handleRejoinRoom(msg.Data)
	case "LEAVE_ROOM":
		c.handleLeaveRoom()
	case "SET_APPEARANCE":
		c.handleSetAppearance(msg.Data)
	case "SET_READY":
		c.handleSetReady(msg.Data)
	case "RENAME_PLAYER":
		c.handleRename(msg.Data)
	case "KICK_PLAYER":
		c.handleKick(msg.Data)
	case "UPDATE_SETTINGS":
		c.handleUpdateSettings(msg.Data)
	case "START_MATCH":
		c.handleStartMatch(msg.Data)
	case "ROUND_BEGIN":
		c.handleRoundBegin(msg.Data)
	case "ROUND_PAUSE":
		c.handleRoundPause(msg.Data)
	case "ROUND_RESUME":
		c.handleRoundResume(msg.Data)
	case "ROUND_RESULT":
		c.handleRoundResult(msg.Data)
	case "ROUND_ABORT":
		c.handleRoundAbort(msg.Data)
	case "NEXT_ROUND":
		c.handleNextRound()
	case "FINISH_MATCH":
		c.handleFinishMatch()
	case "RETURN_TO_LOBBY":
		c.handleReturnToLobby()
	case "REMATCH":
		c.handleRematch()
	case "LOBBY_INPUT":
		c.handleLobbyInput(msg.Data)
	case "GAME_INPUT":
		c.handleGameInput(msg.Data)
	case "RTC_SIGNAL":
		c.handleRTCSignal(msg.Data)
	case "HOST_TO_PLAYERS":
		c.handleHostToPlayers(msg.Data)
	default:
		c.sendError("UNKNOWN_TYPE", "不支援的訊息類型: "+msg.Type)
	}
}

// ServeWS 升級連線並啟動讀寫 goroutine
func ServeWS(hub *Hub, w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("⚠️ WebSocket 升級失敗: %v", err)
		return
	}
	c := newClient(conn, hub)
	hub.register(c)
	go c.writePump()
	go c.readPump()
}
