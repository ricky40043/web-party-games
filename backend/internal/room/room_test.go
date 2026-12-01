package room

import "testing"

func TestJoinLimitsAndColors(t *testing.T) {
	s := NewService(8, 6)
	r := s.Create("")
	if len(r.ID) != 6 || r.HostName != "主持人" {
		t.Fatalf("房號或預設房主名錯誤: %q %q", r.ID, r.HostName)
	}
	r.Lock()
	defer r.Unlock()
	colors := map[string]bool{}
	for i := 0; i < 8; i++ {
		p, err := s.AddPlayer(r, "", "c")
		if err != nil {
			t.Fatal(err)
		}
		if colors[p.Color] {
			t.Fatalf("顏色重複: %s", p.Color)
		}
		colors[p.Color] = true
	}
	if _, err := s.AddPlayer(r, "", "c"); err != ErrRoomFull {
		t.Fatalf("第 9 人應被擋: %v", err)
	}
}

func TestAuthenticateAndKick(t *testing.T) {
	s := NewService(8, 6)
	r := s.Create("Ricky")
	r.Lock()
	defer r.Unlock()
	p, _ := s.AddPlayer(r, "小明", "c1")
	if _, err := r.Authenticate(p.ID, "wrong"); err != ErrBadToken {
		t.Fatal("錯 token 應失敗")
	}
	if _, err := r.Authenticate(p.ID, p.Token); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddPlayer(r, "小明", "c2"); err != ErrNameTaken {
		t.Fatal("同名應失敗")
	}
	r.Kick(p.ID)
	if _, err := r.Authenticate(p.ID, p.Token); err != ErrKicked {
		t.Fatal("被踢的人不能接回")
	}
}

func TestAppearance(t *testing.T) {
	s := NewService(8, 6)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	a, _ := s.AddPlayer(r, "", "")
	b, _ := s.AddPlayer(r, "", "")
	if err := r.SetAppearance(b.ID, a.Color, ""); err != ErrColorTaken {
		t.Fatal("撞色應失敗")
	}
	if err := r.SetAppearance(b.ID, "neon", ""); err != ErrBadValue {
		t.Fatal("不存在的顏色應失敗")
	}
	if err := r.SetAppearance(b.ID, "cyan", "dino"); err != nil || b.Character != "dino" {
		t.Fatal(err)
	}
}

func TestRequireNickname(t *testing.T) {
	s := NewService(8, 6)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	r.Settings.RequireNickname = true
	if _, err := s.AddPlayer(r, "  ", ""); err != ErrNameRequired {
		t.Fatal("要求取名時空名字應失敗")
	}
}

func TestNewRoomPlaylistIsEmptyArrayNotNull(t *testing.T) {
	r := NewService(8, 6).Create("")
	if r.Settings.Playlist == nil {
		t.Fatal("playlist 必須是空陣列，nil 會序列化成 null 讓前端整頁掛掉")
	}
}

func TestAutoNameMatchesCharacter(t *testing.T) {
	s := NewService(8, 6)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	for i := 0; i < 8; i++ {
		p, _ := s.AddPlayer(r, "", "")
		label := CharacterNames[p.Character]
		if len([]rune(p.Name)) < len([]rune(label)) || string([]rune(p.Name)[len([]rune(p.Name))-len([]rune(label)):]) != label {
			t.Fatalf("自動暱稱 %q 應以角色名 %q 結尾", p.Name, label)
		}
	}
}
