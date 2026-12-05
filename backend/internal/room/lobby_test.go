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
	now = now.Add(LobbyEntryDuration + 800*time.Millisecond)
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

func TestLobbyHighfivePairsNearbyPlayersWithoutPushing(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	a, _ := s.AddPlayer(r, "A", "a")
	b, _ := s.AddPlayer(r, "B", "b")
	now := time.UnixMilli(100000)
	r.BeginLobbyEntry(a, now)
	r.BeginLobbyEntry(b, now)
	b.Lobby.X, b.Lobby.Z = a.Lobby.X+.9, a.Lobby.Z
	if r.LobbyInput(a, "highfive", 0, 0, now) {
		t.Fatal("arrival must lock high fives")
	}
	now = now.Add(LobbyEntryDuration + 800*time.Millisecond)
	b.Lobby.X = a.Lobby.X + 3
	if r.LobbyInput(a, "highfive", 0, 0, now) || a.Lobby.Action != "" || b.Lobby.Action != "" {
		t.Fatal("far high five must not animate either player")
	}
	b.Lobby.X = a.Lobby.X + .9
	ax, az, bx, bz := a.Lobby.X, a.Lobby.Z, b.Lobby.X, b.Lobby.Z
	if !r.LobbyInput(a, "highfive", 0, 0, now) {
		t.Fatal("nearby high five must succeed")
	}
	if a.Lobby.Action != "highfive" || b.Lobby.Action != "highfive" || a.Lobby.ActionUntil != b.Lobby.ActionUntil || a.Lobby.ActionUntil <= now.UnixMilli() {
		t.Fatal("both players must animate at the same time")
	}
	if a.Lobby.X != ax || a.Lobby.Z != az || b.Lobby.X != bx || b.Lobby.Z != bz || a.Lobby.HitUntil != 0 || b.Lobby.HitUntil != 0 {
		t.Fatal("high five must never push or stun either player")
	}
	if r.LobbyInput(b, "highfive", 0, 0, now.Add(time.Millisecond)) {
		t.Fatal("both players must share the cooldown")
	}
	r.Status = StatusPlaying
	if r.LobbyInput(a, "highfive", 0, 0, now.Add(time.Second)) {
		t.Fatal("high five is forbidden outside the lobby")
	}
}

func TestLobbyJoystickReleaseStopsImmediatelyWithoutBypassingRate(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	p, _ := s.AddPlayer(r, "A", "a")
	now := time.Now().Add(5 * time.Second)
	if !r.LobbyInput(p, "move", .5, -.5, now) {
		t.Fatal("diagonal joystick move rejected")
	}
	x, z := p.Lobby.X, p.Lobby.Z
	if !r.LobbyInput(p, "move", 0, 0, now.Add(time.Millisecond)) || p.Lobby.MoveUntil > now.UnixMilli()+1 {
		t.Fatal("fast release must stop even inside movement throttle")
	}
	if r.LobbyInput(p, "move", 1, 0, now.Add(2*time.Millisecond)) || p.Lobby.X != x || p.Lobby.Z != z {
		t.Fatal("release must not bypass throttle or shift the player")
	}
	if reason := r.LobbyHighfiveRejection(p, now); reason != "out_of_range" {
		t.Fatalf("solo feedback = %q", reason)
	}
}
