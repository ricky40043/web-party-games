// Package room 是記憶體房間管理。每間 Room 自帶 mutex，
// Room 的所有欄位只能在 room.mu 內讀寫；廣播請在解鎖後進行。
package room

import (
	"sort"
	"sync"
	"time"

	"party-games/internal/match"
)

// Status 房間狀態
type Status string

const (
	StatusLobby    Status = "lobby"
	StatusPlaying  Status = "playing"
	StatusFinished Status = "finished"
)

// Colors 玩家顏色（8 色，房內不可重複）
var Colors = []string{"red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"}

// Characters 原創角色（前端依 id 畫出對應造型，名稱與前端 players.ts 一致）
var Characters = []string{"bunny", "bear", "cat", "frog", "fox", "penguin", "panda", "chick", "otter", "dino", "owl", "pig"}

// CharacterNames 自動暱稱用的角色名稱
var CharacterNames = map[string]string{
	"bunny": "跳跳兔", "bear": "大熊", "cat": "喵喵", "frog": "呱呱", "fox": "小狐", "penguin": "企鵝",
	"panda": "圓仔", "chick": "小雞", "otter": "水獺", "dino": "小恐龍", "owl": "貓頭鷹", "pig": "小豬",
}

// Player 玩家
type Player struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Avatar    string `json:"avatar"`
	Color     string `json:"color"`
	Character string `json:"character"`
	Ready     bool   `json:"ready"`
	Connected bool   `json:"connected"`

	Token    string    `json:"-"` // 重連憑證，只交給本人
	ConnID   string    `json:"-"` // 目前代表他的連線；舊連線的事件以此判斷要不要理會
	JoinedAt time.Time `json:"-"`
}

// Settings 大廳設定
type Settings struct {
	SelectionMode   string   `json:"selectionMode"` // custom / random
	Playlist        []string `json:"playlist"`      // custom 時的順序
	Rounds          int      `json:"rounds"`        // random 時抽幾款
	Practice        bool     `json:"practice"`      // 每款開始前預設提供試玩
	Intro           bool     `json:"intro"`         // 播玩法說明動畫
	RequireNickname bool     `json:"requireNickname"`
}

// Room 一間房
type Room struct {
	mu sync.Mutex

	ID            string
	HostName      string
	HostToken     string
	HostConnID    string
	HostConnected bool
	HostLostAt    time.Time

	Players map[string]*Player
	Kicked  map[string]bool
	Status  Status
	Match   *match.Match

	Settings Settings

	CreatedAt    time.Time
	LastActivity time.Time

	// TimerGen 每次重新排程計時器就 +1，舊計時器觸發時比對不同就放棄
	TimerGen uint64
	Timer    *time.Timer
}

// Lock / Unlock 讓 ws 套件在多步驟操作時持有鎖
func (r *Room) Lock()   { r.mu.Lock() }
func (r *Room) Unlock() { r.mu.Unlock() }

// PlayerList 依加入順序（需持有鎖）
func (r *Room) PlayerList() []Player {
	out := make([]Player, 0, len(r.Players))
	for _, p := range r.Players {
		out = append(out, *p)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].JoinedAt.Before(out[j].JoinedAt) })
	return out
}

// PlayerOrder 依加入順序的 id（需持有鎖）
func (r *Room) PlayerOrder() []string {
	list := r.PlayerList()
	ids := make([]string, len(list))
	for i, p := range list {
		ids[i] = p.ID
	}
	return ids
}

// ConnectedPlayers 連線中的玩家 id（依加入順序，需持有鎖）
func (r *Room) ConnectedPlayers() []string {
	out := make([]string, 0)
	for _, p := range r.PlayerList() {
		if p.Connected {
			out = append(out, p.ID)
		}
	}
	return out
}

// FreeColor 第一個沒人用的顏色（需持有鎖）
func (r *Room) FreeColor() string {
	used := map[string]bool{}
	for _, p := range r.Players {
		used[p.Color] = true
	}
	for _, c := range Colors {
		if !used[c] {
			return c
		}
	}
	return Colors[0]
}

// ColorTaken 顏色是否被別人用了（需持有鎖）
func (r *Room) ColorTaken(color, except string) bool {
	for id, p := range r.Players {
		if id != except && p.Color == color {
			return true
		}
	}
	return false
}

// Touch 更新活動時間（需持有鎖）
func (r *Room) Touch() { r.LastActivity = time.Now() }

func validColor(c string) bool {
	for _, x := range Colors {
		if x == c {
			return true
		}
	}
	return false
}

func validCharacter(c string) bool {
	for _, x := range Characters {
		if x == c {
			return true
		}
	}
	return false
}
