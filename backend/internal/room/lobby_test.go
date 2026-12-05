package room

import (
	"math"
	"testing"
	"time"
)

func TestLobbyMovementAndPlayfulContact(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	a, _ := s.AddPlayer(r, "A", "a")
	b, _ := s.AddPlayer(r, "B", "b")
	now := time.UnixMilli(100000)
	r.BeginLobbyEntry(a, now)
	r.BeginLobbyEntry(b, now)
	if a.Lobby.Slot == b.Lobby.Slot || a.Lobby.X == b.Lobby.X {
		t.Fatal("distinct spawn points required")
	}
	if r.LobbyInput(a, "move", 1, 0, now) {
		t.Fatal("entry must lock movement")
	}
	now = now.Add(3 * time.Second)
	if !r.LobbyInput(a, "slap", 0, 0, now) || b.Lobby.HitUntil != 0 {
		t.Fatal("far slap must not hit")
	}
	if r.LobbyInput(a, "slap", 0, 0, now.Add(time.Millisecond)) {
		t.Fatal("cooldown bypass")
	}
	if r.LobbyInput(a, "move", math.NaN(), 0, now) || r.LobbyInput(a, "move", 2, 0, now) {
		t.Fatal("invalid axes")
	}
	for i := 0; i < 21; i++ {
		now = now.Add(60 * time.Millisecond)
		r.LobbyInput(a, "move", 1, 0, now)
	}
	if math.Hypot(a.Lobby.X-b.Lobby.X, a.Lobby.Z-b.Lobby.Z) >= LobbyRange {
		t.Fatal("movement failed")
	}
	if !r.LobbyInput(a, "slap", 0, 0, now) || b.Lobby.HitUntil <= now.UnixMilli() {
		t.Fatal("near slap must hit")
	}
	if r.LobbyInput(b, "slap", 0, 0, now) {
		t.Fatal("hit lock bypass")
	}
	now = now.Add(time.Second)
	a.Lobby.X = LobbyLimit
	r.LobbyInput(a, "move", 1, 0, now)
	if a.Lobby.X > LobbyLimit {
		t.Fatal("boundary bypass")
	}
	r.Status = StatusPlaying
	if r.LobbyInput(a, "move", 1, 0, now.Add(time.Second)) {
		t.Fatal("game phase accepted lobby input")
	}
}
