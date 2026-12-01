// Package catalog 內嵌 112 款遊戲的目錄。games.json 是前後端共用的唯一來源：
// 前端用 Vite 直接 import 同一個檔案，GAME_ROADMAP.md 也由它產生。
package catalog

import (
	_ "embed"
	"encoding/json"
	"fmt"
)

//go:embed games.json
var raw []byte

// Status 實作狀態。只有 done 的遊戲能被選進比賽
type Status string

const (
	StatusPlanned    Status = "planned"
	StatusInProgress Status = "in-progress"
	StatusDone       Status = "done"
)

// Game 目錄裡的一款遊戲（後端只需要的欄位）
type Game struct {
	GameID               string `json:"gameId"`
	Number               int    `json:"number"`
	Tier                 string `json:"tier"`
	Name                 string `json:"name"`
	ControllerType       string `json:"controllerType"`
	MinPlayers           int    `json:"minPlayers"`
	MaxPlayers           int    `json:"maxPlayers"`
	Duration             int    `json:"duration"`
	ImplementationStatus Status `json:"implementationStatus"`
}

// Catalog 依 gameId 索引的目錄
type Catalog struct {
	games []Game
	byID  map[string]Game
}

// Load 解析內嵌的 games.json
func Load() (*Catalog, error) { return Parse(raw) }

// Parse 解析目錄內容（測試可以餵自己的版本）
func Parse(data []byte) (*Catalog, error) {
	var doc struct {
		Games []Game `json:"games"`
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("games.json 格式錯誤: %w", err)
	}
	c := &Catalog{games: doc.Games, byID: make(map[string]Game, len(doc.Games))}
	for _, g := range doc.Games {
		if _, dup := c.byID[g.GameID]; dup {
			return nil, fmt.Errorf("gameId 重複: %s", g.GameID)
		}
		if g.MinPlayers < 1 || g.MaxPlayers < g.MinPlayers || g.Duration <= 0 {
			return nil, fmt.Errorf("%s 的人數或秒數不合理", g.GameID)
		}
		c.byID[g.GameID] = g
	}
	return c, nil
}

// MustLoad 啟動時用：目錄壞了就不該啟動
func MustLoad() *Catalog {
	c, err := Load()
	if err != nil {
		panic(err)
	}
	return c
}

// Get 依 id 取遊戲
func (c *Catalog) Get(id string) (Game, bool) {
	g, ok := c.byID[id]
	return g, ok
}

// All 全部遊戲（依編號）
func (c *Catalog) All() []Game { return append([]Game(nil), c.games...) }

// Playable 已完成且支援這個人數的遊戲
func (c *Catalog) Playable(players int) []Game {
	out := make([]Game, 0)
	for _, g := range c.games {
		if g.ImplementationStatus == StatusDone && players >= g.MinPlayers && players <= g.MaxPlayers {
			out = append(out, g)
		}
	}
	return out
}

// IsPlayable 這款能不能以這個人數開打
func (c *Catalog) IsPlayable(id string, players int) bool {
	g, ok := c.byID[id]
	return ok && g.ImplementationStatus == StatusDone && players >= g.MinPlayers && players <= g.MaxPlayers
}
