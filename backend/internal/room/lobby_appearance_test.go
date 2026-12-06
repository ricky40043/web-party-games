package room

import (
	"testing"
	"time"
)

func TestConfirmedLobbyAppearancePreservesIdentityAndDeduplicates(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	a, _ := s.AddPlayerWithCharacter(r, "A", "a", "pikachu")
	b, _ := s.AddPlayerWithCharacter(r, "B", "b", "luffy")
	now := time.Now().Add(5 * time.Second)
	a.Lobby.X, a.Lobby.Z, a.Lobby.Facing = 1.2, -2.3, .7
	original, peer := a.Lobby, b.Lobby
	id, token := a.ID, a.Token
	a.Ready = true
	zero, one, two := uint64(0), uint64(1), uint64(2)
	if err := r.ConfirmLobbyAppearance(a.ID, "", "goku", &zero, now); err != nil {
		t.Fatal(err)
	}
	first := a.Lobby
	if a.Character != "goku" || first.AppearanceVersion != 1 || first.EntryAt <= original.EntryAt || first.EntryEnd-first.EntryAt != LobbyEntryDuration.Milliseconds() {
		t.Fatal("first confirmed swap did not create arrival")
	}
	if err := r.ConfirmLobbyAppearance(a.ID, "", "luffy", &one, now.Add(5*time.Second)); err != nil {
		t.Fatal(err)
	}
	second := a.Lobby
	if a.Character != "luffy" || second.AppearanceVersion != 2 || second.EntryAt <= first.EntryAt {
		t.Fatal("second confirmed swap did not create distinct arrival")
	}
	for _, duplicate := range []struct {
		id string
		v  *uint64
	}{{"goku", &zero}, {"luffy", &one}, {"luffy", &two}} {
		if err := r.ConfirmLobbyAppearance(a.ID, "", duplicate.id, duplicate.v, now.Add(10*time.Second)); err != nil {
			t.Fatal(err)
		}
		if a.Lobby != second || a.Character != "luffy" {
			t.Fatal("duplicate or same-character request replayed")
		}
	}
	if a.ID != id || a.Token != token || !a.Ready || a.Lobby.X != original.X || a.Lobby.Z != original.Z || a.Lobby.Facing != original.Facing || a.Lobby.Slot != original.Slot || b.Lobby != peer {
		t.Fatal("identity, pose, ready state or peer changed")
	}
	r.Status = StatusPlaying
	if err := r.ConfirmLobbyAppearance(a.ID, "", "goku", &two, now.Add(15*time.Second)); err == nil || a.Lobby != second {
		t.Fatal("non-lobby swap accepted")
	}
}
