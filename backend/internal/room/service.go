package room

import (
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"sync"
	"time"

	"party-games/internal/names"

	"github.com/google/uuid"
)

var (
	ErrRoomNotFound = errors.New("找不到這個房間")
	ErrRoomFull     = errors.New("房間人數已滿（最多 8 人）")
	ErrNameRequired = errors.New("這個房間需要輸入暱稱")
	ErrNameTaken    = errors.New("這個暱稱已經有人用了")
	ErrKicked       = errors.New("你已被房主請出這個房間")
	ErrBadToken     = errors.New("身分驗證失敗")
	ErrColorTaken   = errors.New("這個顏色已經有人選了")
	ErrBadValue     = errors.New("不支援的選項")
)

// DefaultIDLength 房號位數：4 碼純數字
const DefaultIDLength = 4

// Service 記憶體房間表。service 的鎖只保護 map 本身，房間內容由各自的 room.mu 保護。
type Service struct {
	mu         sync.RWMutex
	rooms      map[string]*Room
	maxPlayers int
	idLength   int
}

// NewService 建立房間服務
func NewService(maxPlayers, idLength int) *Service {
	if idLength <= 0 {
		idLength = DefaultIDLength
	}
	return &Service{rooms: make(map[string]*Room), maxPlayers: maxPlayers, idLength: idLength}
}

// Create 開房
func (s *Service) Create(hostName string) *Room {
	hostName = names.Sanitize(hostName)
	if hostName == "" {
		hostName = "主持人"
	}
	now := time.Now()
	r := &Room{
		HostName:      hostName,
		HostToken:     uuid.NewString(),
		HostConnected: true,
		Players:       make(map[string]*Player),
		Kicked:        make(map[string]bool),
		Status:        StatusLobby,
		Settings:      Settings{SelectionMode: "random", Playlist: []string{}, Rounds: 5, Practice: true, Intro: true},
		CreatedAt:     now,
		LastActivity:  now,
	}
	s.mu.Lock()
	r.ID = s.newIDLocked()
	s.rooms[r.ID] = r
	s.mu.Unlock()
	return r
}

// Get 取房間
func (s *Service) Get(id string) (*Room, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r, ok := s.rooms[strings.ToUpper(strings.TrimSpace(id))]
	if !ok {
		return nil, ErrRoomNotFound
	}
	return r, nil
}

// Delete 刪房
func (s *Service) Delete(id string) {
	s.mu.Lock()
	delete(s.rooms, strings.ToUpper(id))
	s.mu.Unlock()
}

// Count 房間數
func (s *Service) Count() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.rooms)
}

// MaxPlayers 單房人數上限
func (s *Service) MaxPlayers() int {
	return s.maxPlayers
}

// All 全部房間（清理用）
func (s *Service) All() []*Room {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]*Room, 0, len(s.rooms))
	for _, r := range s.rooms {
		out = append(out, r)
	}
	return out
}

// AddPlayer 加入新玩家（需持有 r 的鎖）。沒給名字且房間不要求取名時自動配暱稱。
func (s *Service) AddPlayer(r *Room, requestedName, connID string) (*Player, error) {
	return s.AddPlayerWithCharacter(r, requestedName, connID, "")
}

// AddPlayerWithCharacter 加入時指定角色；空字串保留原本隨機分配。需持有 r 的鎖。
func (s *Service) AddPlayerWithCharacter(r *Room, requestedName, connID, character string) (*Player, error) {
	if len(r.Players) >= s.maxPlayers {
		return nil, ErrRoomFull
	}
	taken := make(map[string]bool, len(r.Players))
	for _, p := range r.Players {
		taken[p.Name] = true
	}
	name := names.Sanitize(requestedName)
	if character == "" {
		for character == "" || character == SunshineCharacter || HiddenCharacters[character] {
			character = Characters[rand.Intn(len(Characters))]
		}
	} else if !validCharacter(character) {
		return nil, ErrBadValue
	}
	character = r.availableCharacter(character)
	avatar := names.RandomAvatar()
	if name == "" {
		if r.Settings.RequireNickname {
			return nil, ErrNameRequired
		}
		// 名字跟著角色取，畫面上的「慵懶的水獺」就真的是水獺
		name = names.GenerateFor(CharacterNames[character], taken)
	} else if taken[name] {
		return nil, ErrNameTaken
	}

	p := &Player{
		ID:        uuid.NewString(),
		Token:     uuid.NewString(),
		Name:      name,
		Avatar:    avatar,
		Color:     r.FreeColor(),
		Character: character,
		Connected: true,
		ConnID:    connID,
		JoinedAt:  time.Now(),
	}
	r.InitLobbyPose(p, p.JoinedAt)
	r.Players[p.ID] = p
	if r.Match != nil {
		r.Match.AddPlayer(p.ID)
	}
	r.Touch()
	return p, nil
}

// Authenticate 用 playerId + token 驗證玩家（需持有鎖）
func (r *Room) Authenticate(playerID, token string) (*Player, error) {
	if r.Kicked[playerID] {
		return nil, ErrKicked
	}
	p, ok := r.Players[playerID]
	if !ok {
		return nil, ErrBadToken
	}
	if token == "" || p.Token != token {
		return nil, ErrBadToken
	}
	return p, nil
}

// Kick 踢除玩家（需持有鎖）；同一 playerId 之後不能再接回
func (r *Room) Kick(playerID string) (connID string, ok bool) {
	p, exists := r.Players[playerID]
	if !exists {
		return "", false
	}
	r.Kicked[playerID] = true
	delete(r.Players, playerID)
	r.LobbyRevision++
	if r.Match != nil {
		r.Match.RemovePlayer(playerID)
	}
	r.Touch()
	return p.ConnID, true
}

// Remove 玩家主動離開（需持有鎖）
func (r *Room) Remove(playerID string) {
	delete(r.Players, playerID)
	r.LobbyRevision++
	if r.Match != nil {
		r.Match.RemovePlayer(playerID)
	}
	r.Touch()
}

// SetAppearance 改顏色與角色（需持有鎖）
func (r *Room) SetAppearance(playerID, color, character string) error {
	p, ok := r.Players[playerID]
	if !ok {
		return ErrBadToken
	}
	if color != "" {
		if !validColor(color) {
			return ErrBadValue
		}
		if r.ColorTaken(color, playerID) {
			return ErrColorTaken
		}
		p.Color = color
	}
	if character != "" {
		if !validCharacter(character) {
			return ErrBadValue
		}
		character = r.availableCharacter(character)
		p.Character = character
		if character == SunshineCharacter {
			p.Lobby.HitUntil = 0
			if p.Lobby.Action == "slap" {
				p.Lobby.Action = ""
				p.Lobby.ActionUntil = 0
			}
			r.LobbyRevision++
		}
	}
	r.Touch()
	return nil
}

// ConfirmLobbyAppearance is called under the room lock. The client's expected
// version is an optimistic concurrency token: delayed duplicate A->B requests
// cannot revert B->C or replay the arrival. Color-only updates never enter.
func (r *Room) ConfirmLobbyAppearance(playerID, color, character string, expected *uint64, now time.Time) error {
	p, ok := r.Players[playerID]
	if !ok {
		return ErrBadToken
	}
	if character == "" {
		return r.SetAppearance(playerID, color, "")
	}
	if r.Status != StatusLobby || !validCharacter(character) {
		return ErrBadValue
	}
	if expected != nil && *expected != p.Lobby.AppearanceVersion {
		return nil // stale or already applied; reply with authoritative snapshot
	}
	character = r.availableCharacter(character)
	if p.Character == character {
		return r.SetAppearance(playerID, color, "")
	}
	if err := r.SetAppearance(playerID, color, character); err != nil {
		return err
	}
	p.Lobby.AppearanceVersion++
	p.Lobby.MoveUntil = 0
	p.Lobby.Action, p.Lobby.ActionUntil, p.Lobby.HitUntil = "", 0, 0
	// Do not allocate a spawn slot or change coordinates/facing.
	previous := p.Lobby.EntryAt
	r.BeginLobbyEntry(p, now)
	if p.Lobby.EntryAt <= previous {
		p.Lobby.EntryAt = previous + 1
		p.Lobby.EntryEnd = p.Lobby.EntryAt + LobbyEntryDuration.Milliseconds()
	}
	return nil
}

// Rename 大廳改名（需持有鎖）
func (r *Room) Rename(playerID, name string) error {
	p, ok := r.Players[playerID]
	if !ok {
		return ErrBadToken
	}
	name = names.Sanitize(name)
	if name == "" {
		return errors.New("暱稱不能是空的")
	}
	for id, other := range r.Players {
		if id != playerID && other.Name == name {
			return ErrNameTaken
		}
	}
	p.Name = name
	r.Touch()
	return nil
}

// AllReady 連線中的玩家是否都按了 Ready（需持有鎖）
func (r *Room) AllReady() bool {
	for _, p := range r.Players {
		if p.Connected && !p.Ready {
			return false
		}
	}
	return true
}

// ResetReady 回大廳時大家重新 Ready（需持有鎖）
func (r *Room) ResetReady() {
	for _, p := range r.Players {
		p.Ready = false
	}
}

// newIDLocked 產生純數字房號（手機數字鍵盤就能輸入、口頭報號也不會看錯）。
// 4 碼只有 10000 種：先隨機試幾次，撞太多次就從隨機起點順序找空位；
// 整個號碼空間都用完時才多加一碼，確保開房永遠不會失敗或重號。
func (s *Service) newIDLocked() string {
	length := s.idLength
	for ; ; length++ {
		for attempt := 0; attempt < 200; attempt++ {
			id := randomDigits(length)
			if _, exists := s.rooms[id]; !exists {
				return id
			}
		}
		if length > 9 {
			break // 避免 10^length 溢位；實務上不會走到
		}
		space := 1
		for i := 0; i < length; i++ {
			space *= 10
		}
		start := rand.Intn(space)
		for i := 0; i < space; i++ {
			id := fmt.Sprintf("%0*d", length, (start+i)%space)
			if _, exists := s.rooms[id]; !exists {
				return id
			}
		}
	}
	return fmt.Sprintf("%d", time.Now().UnixNano())
}

func randomDigits(length int) string {
	b := make([]byte, length)
	for i := range b {
		b[i] = byte('0' + rand.Intn(10))
	}
	return string(b)
}
