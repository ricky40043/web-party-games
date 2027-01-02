package room

import (
	"testing"
	"time"
)

func TestHiddenCharactersAreReplacedNotRejected(t *testing.T) {
	s := NewService(8, 4)
	for _, id := range []string{"anya", "luffy", "tanjiro", "usagi", "cc-sakura"} {
		if !validCharacter(id) || CharacterNames[id] == "" {
			t.Fatalf("%s 的資料應保留", id)
		}
		r := s.Create("")
		r.Lock()
		used := map[string]bool{}
		for i := 0; i < 4; i++ {
			p, err := s.AddPlayerWithCharacter(r, "", "c", id)
			if err != nil {
				t.Fatalf("記住 %s 的玩家不能被拒絕: %v", id, err)
			}
			if HiddenCharacters[p.Character] || !validCharacter(p.Character) || used[p.Character] {
				t.Fatalf("%s 應換成沒人用的可用角色，得到 %s", id, p.Character)
			}
			used[p.Character] = true
		}
		r.Unlock()
	}
}

func TestRandomCharacterNeverHidden(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	for i := 0; i < 8000; i++ {
		p, err := s.AddPlayer(r, "", "c")
		if err != nil || HiddenCharacters[p.Character] {
			t.Fatalf("隨機分配到隱藏角色 %v %v", p, err)
		}
		r.Remove(p.ID)
	}
}

func TestLobbySwapToHiddenCharacterStillConfirms(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	p, _ := s.AddPlayerWithCharacter(r, "A", "a", "bear")
	zero := uint64(0)
	if err := r.ConfirmLobbyAppearance(p.ID, "", "anya", &zero, time.Now()); err != nil {
		t.Fatal(err)
	}
	// 版本要前進，手機才不會一直等確認
	if p.Character == "bear" || HiddenCharacters[p.Character] || p.Lobby.AppearanceVersion != 1 {
		t.Fatalf("換角結果錯誤: %s v%d", p.Character, p.Lobby.AppearanceVersion)
	}
	got := p.Character
	if err := r.ConfirmLobbyAppearance(p.ID, "", "anya", &zero, time.Now()); err != nil || p.Character != got {
		t.Fatal("重送的換角不能再換一次")
	}
}

func TestReplaceHiddenCharacterOnRejoin(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	p, _ := s.AddPlayerWithCharacter(r, "A", "a", "bear")
	r.ReplaceHiddenCharacter(p)
	if p.Character != "bear" {
		t.Fatal("可用角色不能被換掉")
	}
	p.Character = "anya" // 進行中的房間留下的舊資料
	r.Status = StatusPlaying
	r.ReplaceHiddenCharacter(p)
	if HiddenCharacters[p.Character] || !validCharacter(p.Character) || p.Name != "A" {
		t.Fatalf("重連後仍是隱藏角色: %s", p.Character)
	}
}
