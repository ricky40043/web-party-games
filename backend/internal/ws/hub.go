// Package ws 是 Hub-and-Spoke 的 WebSocket 層（沿用 beauty-game 的 hub/client 架構）。
//
// 鎖的順序：room.mu → hub.mu。持有 hub.mu 時絕不能去拿 room.mu。
// 廣播一律先在 room 鎖內把要送的內容放進 outbox，解鎖後再 flush。
package ws

import (
	"crypto/subtle"
	"encoding/json"
	"log"
	"sync"
	"sync/atomic"
	"time"

	"party-games/internal/catalog"
	"party-games/internal/match"
	"party-games/internal/room"
)

const (
	// roomIdleLimit 房間多久沒有任何活動就清掉
	roomIdleLimit = 2 * time.Hour
	// roomEmptyLimit 房間沒有任何連線多久就清掉
	roomEmptyLimit = 30 * time.Minute
)

// Stats 給 /api/health 與壓測看的計數器
type Stats struct {
	InputsForwarded   atomic.Int64
	InputsRejected    atomic.Int64
	ContinuousDropped atomic.Int64
	RateLimited       atomic.Int64
	SlowClientsKilled atomic.Int64
}

// Hub 集中管理所有連線
type Hub struct {
	mu        sync.RWMutex
	clients   map[string]*Client            // connID → client
	roomConns map[string]map[string]*Client // roomID → connID → client

	rooms        *room.Service
	catalog      *catalog.Catalog
	frontendURL  string
	onRoomClosed func(roomID string)
	Stats        Stats
	Timing       match.Timing
	now          func() time.Time
}

// SetOnRoomClosed 註冊房間關閉時的資源清理回呼（例如釋放記憶體照片庫）
func (h *Hub) SetOnRoomClosed(fn func(roomID string)) {
	h.mu.Lock()
	h.onRoomClosed = fn
	h.mu.Unlock()
}

// VerifyRoomPlayer 使用常數時間比對驗證 roomId + playerId + playerToken 是否合法
func (h *Hub) VerifyRoomPlayer(roomID, playerID, token string) bool {
	if roomID == "" || playerID == "" || token == "" {
		return false
	}
	r, err := h.rooms.Get(roomID)
	if err != nil {
		return false
	}
	r.Lock()
	p, ok := r.Players[playerID]
	var expected string
	if ok && p != nil {
		expected = p.Token
	}
	r.Unlock()
	if !ok || expected == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(expected), []byte(token)) == 1
}

// CloseRoom 關閉指定房間並觸發資源釋放回呼
func (h *Hub) CloseRoom(roomID, reason string) bool {
	r, err := h.rooms.Get(roomID)
	if err != nil {
		return false
	}
	h.closeRoom(r, reason)
	return true
}

// NewHub 建立 Hub
func NewHub(rooms *room.Service, cat *catalog.Catalog, frontendURL string) *Hub {
	return &Hub{
		clients:     make(map[string]*Client),
		roomConns:   make(map[string]map[string]*Client),
		rooms:       rooms,
		catalog:     cat,
		frontendURL: frontendURL,
		Timing:      match.DefaultTiming(),
		now:         time.Now,
	}
}

// Run 啟動房間清理器
func (h *Hub) Run() {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		h.cleanRooms()
	}
}

func (h *Hub) register(c *Client) {
	h.mu.Lock()
	h.clients[c.ID] = c
	h.mu.Unlock()
}

// attach 把連線掛到房間的廣播群組（會先從舊房間移除）
func (h *Hub) attach(c *Client, roomID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if old := c.roomIDUnsafe(); old != "" && old != roomID {
		if set := h.roomConns[old]; set != nil {
			delete(set, c.ID)
			if len(set) == 0 {
				delete(h.roomConns, old)
			}
		}
	}
	if h.roomConns[roomID] == nil {
		h.roomConns[roomID] = make(map[string]*Client)
	}
	h.roomConns[roomID][c.ID] = c
}

// detach 把連線移出房間群組
func (h *Hub) detach(c *Client, roomID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if set := h.roomConns[roomID]; set != nil {
		delete(set, c.ID)
		if len(set) == 0 {
			delete(h.roomConns, roomID)
		}
	}
}

func (h *Hub) client(connID string) *Client {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.clients[connID]
}

func (h *Hub) roomHasConns(roomID string) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.roomConns[roomID]) > 0
}

// unregister 連線結束。只有「目前代表這個身分的連線」斷了，才把人標成離線，
// 否則舊分頁晚到的斷線事件會把剛接回來的人又標成離線。
func (h *Hub) unregister(c *Client) {
	h.mu.Lock()
	if _, ok := h.clients[c.ID]; !ok {
		h.mu.Unlock()
		return
	}
	delete(h.clients, c.ID)
	h.mu.Unlock()

	roomID, playerID, isHost := c.identity()
	c.closeSend()
	if roomID == "" {
		return
	}
	h.detach(c, roomID)

	r, err := h.rooms.Get(roomID)
	if err != nil {
		return
	}
	ob := &outbox{}
	r.Lock()
	switch {
	case isHost && r.HostConnID == c.ID:
		r.HostConnected = false
		r.HostLostAt = h.now()
		if r.Match != nil && r.Match.Round != nil && r.Match.Round.RoundID != "" {
			if err := r.Match.Pause(r.Match.Round.RoundID, reasonHostDisconnected, h.now()); err == nil {
				h.reschedule(r)
				ob.toRoom(r.ID, "ROUND_PAUSED", h.withSnapshot(r, map[string]any{"reason": reasonHostDisconnected}))
			}
		}
		ob.toRoom(r.ID, "HOST_CONNECTION", map[string]any{"connected": false})
	case !isHost && playerID != "":
		if p, ok := r.Players[playerID]; ok && p.ConnID == c.ID {
			p.Connected = false
			ob.toConn(r.HostConnID, "PLAYER_CONNECTION", map[string]any{"playerId": playerID, "connected": false}, false)
			ob.toRoom(r.ID, "ROOM_UPDATED", h.withSnapshot(r, nil))
		}
	}
	r.Touch()
	r.Unlock()
	h.flush(ob)
}

// replaceConn 同一身分從新連線接回：通知舊連線並關掉它。必須在 room 鎖外呼叫。
func (h *Hub) replaceConn(oldConnID, newConnID string) {
	if oldConnID == "" || oldConnID == newConnID {
		return
	}
	old := h.client(oldConnID)
	if old == nil {
		return
	}
	roomID, _, _ := old.identity()
	old.clearIdentity()
	if roomID != "" {
		h.detach(old, roomID)
	}
	old.sendMessage("SESSION_REPLACED", map[string]any{})
	old.closeSend() // writePump 會把佇列送完再關連線
}

// cleanRooms 清掉閒置太久或沒有任何連線太久的房間
func (h *Hub) cleanRooms() {
	now := h.now()
	for _, r := range h.rooms.All() {
		r.Lock()
		idle := now.Sub(r.LastActivity)
		id := r.ID
		r.Unlock()
		if idle > roomIdleLimit || (idle > roomEmptyLimit && !h.roomHasConns(id)) {
			h.closeRoom(r, "房間閒置太久已自動關閉")
		}
	}
}

// closeRoom 關房：停計時器、通知、刪除
func (h *Hub) closeRoom(r *room.Room, reason string) {
	r.Lock()
	if r.Timer != nil {
		r.Timer.Stop()
	}
	r.TimerGen++
	id := r.ID
	r.Unlock()

	payload := encode("ROOM_CLOSED", map[string]any{"roomId": id, "reason": reason})
	h.mu.Lock()
	targets := make([]*Client, 0, len(h.roomConns[id]))
	for _, c := range h.roomConns[id] {
		targets = append(targets, c)
	}
	delete(h.roomConns, id)
	cb := h.onRoomClosed
	h.mu.Unlock()
	for _, c := range targets {
		c.enqueue(payload, false)
		c.clearIdentity()
	}
	h.rooms.Delete(id)
	if cb != nil {
		cb(id)
	}
	log.Printf("🧹 關閉房間 %s：%s", id, reason)
}

// HealthStats /api/health 用
func (h *Hub) HealthStats() map[string]any {
	h.mu.RLock()
	clients, rooms := len(h.clients), len(h.roomConns)
	h.mu.RUnlock()
	return map[string]any{
		"clients":           clients,
		"activeRooms":       rooms,
		"totalRooms":        h.rooms.Count(),
		"inputsForwarded":   h.Stats.InputsForwarded.Load(),
		"inputsRejected":    h.Stats.InputsRejected.Load(),
		"continuousDropped": h.Stats.ContinuousDropped.Load(),
		"rateLimited":       h.Stats.RateLimited.Load(),
		"slowClientsKilled": h.Stats.SlowClientsKilled.Load(),
	}
}

// BuildJoinURL QR code 用的加入連結
func (h *Hub) BuildJoinURL(roomID string) string {
	if h.frontendURL == "" {
		return "/join/" + roomID
	}
	return h.frontendURL + "/join/" + roomID
}

// ─── outbox：鎖內收集、鎖外送出 ─────────────────────────────

type pending struct {
	roomID    string // 非空 = 廣播給整間房
	connID    string
	payload   []byte
	droppable bool
}

type outbox struct{ items []pending }

func (o *outbox) toRoom(roomID, typ string, data any) {
	o.items = append(o.items, pending{roomID: roomID, payload: encode(typ, data)})
}

func (o *outbox) toConn(connID, typ string, data any, droppable bool) {
	if connID == "" {
		return
	}
	o.items = append(o.items, pending{connID: connID, payload: encode(typ, data), droppable: droppable})
}

func (h *Hub) flush(o *outbox) {
	for _, it := range o.items {
		if it.roomID != "" {
			h.mu.RLock()
			targets := make([]*Client, 0, len(h.roomConns[it.roomID]))
			for _, c := range h.roomConns[it.roomID] {
				targets = append(targets, c)
			}
			h.mu.RUnlock()
			for _, c := range targets {
				c.enqueue(it.payload, it.droppable)
			}
			continue
		}
		if c := h.client(it.connID); c != nil {
			c.enqueue(it.payload, it.droppable)
		}
	}
}

func encode(typ string, data any) []byte {
	b, err := json.Marshal(outMessage{Type: typ, Data: data})
	if err != nil {
		log.Printf("⚠️ 序列化失敗 type=%s: %v", typ, err)
		return []byte(`{"type":"ERROR","data":{"code":"INTERNAL","message":"序列化失敗"}}`)
	}
	return b
}

// RoomLookup 供 HTTP 端點即時檢查房間是否存在與是否滿員（免進選角頁才發現不存在）
type RoomLookup struct {
	Exists      bool   `json:"exists"`
	RoomID      string `json:"roomId,omitempty"`
	PlayerCount int    `json:"playerCount,omitempty"`
	MaxPlayers  int    `json:"maxPlayers,omitempty"`
	Full        bool   `json:"full,omitempty"`
	Code        string `json:"code,omitempty"`
	Message     string `json:"message,omitempty"`
}

// LookupRoom 查詢指定房號目前是否存在
func (h *Hub) LookupRoom(roomID string) RoomLookup {
	r, err := h.rooms.Get(roomID)
	if err != nil {
		return RoomLookup{
			Exists:  false,
			Code:    "ROOM_NOT_FOUND",
			Message: room.ErrRoomNotFound.Error(),
		}
	}
	r.Lock()
	count := len(r.Players)
	id := r.ID
	r.Unlock()
	maxP := h.rooms.MaxPlayers()
	full := maxP > 0 && count >= maxP
	out := RoomLookup{
		Exists:      true,
		RoomID:      id,
		PlayerCount: count,
		MaxPlayers:  maxP,
		Full:        full,
	}
	if full {
		out.Code = "ROOM_FULL"
		out.Message = room.ErrRoomFull.Error()
	}
	return out
}
