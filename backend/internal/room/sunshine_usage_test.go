package room

import (
	"testing"
	"time"
)

func TestSunshineAllowedGameAndPeacefulLobby(t *testing.T) {
	if CharacterForGame(SunshineCharacter, SunshineGame) != SunshineCharacter || CharacterForGame(SunshineCharacter, "future") != "bunny" || CharacterForGame("cat", "future") != "cat" {
		t.Fatal("allowlist failed")
	}
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	a, err := s.AddPlayerWithCharacter(r, "A", "a", SunshineCharacter)
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.AddPlayerWithCharacter(r, "B", "b", "cat")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().Add(10 * time.Second)
	b.Lobby.X, b.Lobby.Z = a.Lobby.X+.5, a.Lobby.Z
	if r.LobbyInput(a, "slap", 0, 0, now) {
		t.Fatal("Sunshine must not attack")
	}
	bx, bz := a.Lobby.X, a.Lobby.Z
	r.LobbyInput(b, "slap", 0, 0, now)
	if a.Lobby.HitUntil != 0 || a.Lobby.X != bx || a.Lobby.Z != bz {
		t.Fatal("Sunshine must not be targeted")
	}
	if !r.LobbyInput(a, "wave", 0, 0, now) {
		t.Fatal("wave must work")
	}
}
