package room

import "testing"

func TestJoinLimitsAndColors(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	if len(r.ID) != 4 || r.HostName != "主持人" {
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
	s := NewService(8, 4)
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
	s := NewService(8, 4)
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
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	r.Settings.RequireNickname = true
	if _, err := s.AddPlayer(r, "  ", ""); err != ErrNameRequired {
		t.Fatal("要求取名時空名字應失敗")
	}
}

func TestNewRoomPlaylistIsEmptyArrayNotNull(t *testing.T) {
	r := NewService(8, 4).Create("")
	if r.Settings.Playlist == nil {
		t.Fatal("playlist 必須是空陣列，nil 會序列化成 null 讓前端整頁掛掉")
	}
}

func TestAutoNameMatchesCharacter(t *testing.T) {
	s := NewService(8, 4)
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

func TestRoomIDIsFourDigits(t *testing.T) {
	s := NewService(8, 0) // 沒指定位數時用預設 4 碼
	for i := 0; i < 300; i++ {
		id := s.Create("").ID
		if len(id) != DefaultIDLength || DefaultIDLength != 4 {
			t.Fatalf("房號應為 4 碼: %q", id)
		}
		for _, ch := range id {
			if ch < '0' || ch > '9' {
				t.Fatalf("房號只能有數字: %q", id)
			}
		}
	}
}

func TestRoomIDNeverDuplicatesEvenWhenSpaceIsExhausted(t *testing.T) {
	s := NewService(8, 4)
	seen := map[string]bool{}
	// 開滿整個 4 碼空間（10000 間）再多開一些：不能重號、也不能失敗
	for i := 0; i < 10050; i++ {
		id := s.Create("").ID
		if seen[id] {
			t.Fatalf("房號重複: %q（第 %d 間）", id, i)
		}
		seen[id] = true
	}
	if s.Count() != 10050 {
		t.Fatalf("房間數 = %d", s.Count())
	}
	longer := 0
	for id := range seen {
		if len(id) > 4 {
			longer++
		}
	}
	if longer != 50 {
		t.Fatalf("4 碼用完後應改發 5 碼，實際 %d 間", longer)
	}
}

func TestJoinWithSelectedCharacter(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	a, err := s.AddPlayerWithCharacter(r, "", "c1", "dino")
	if err != nil || a.Character != "dino" {
		t.Fatalf("指定角色應生效: %v %v", a, err)
	}
	b, err := s.AddPlayerWithCharacter(r, "", "c2", "dino")
	if err != nil || b.Character != "dino" || b.Color == a.Color || b.Name == a.Name {
		t.Fatalf("角色可重複，但顏色與名稱須不同: %v %v", b, err)
	}
	if _, err := s.AddPlayerWithCharacter(r, "", "c3", "invalid"); err != ErrBadValue || len(r.Players) != 2 {
		t.Fatalf("無效角色應拒絕且不新增玩家: %v", err)
	}
	if _, err := r.Authenticate(a.ID, a.Token); err != nil || a.Character != "dino" {
		t.Fatalf("重連應保留角色: %v", err)
	}
}

func TestAnimeCharacterCatalog(t *testing.T) {
	s := NewService(8, 4)
	r := s.Create("")
	r.Lock()
	defer r.Unlock()
	if len(Characters) != 316 || len(CharacterNames) != len(Characters) {
		t.Fatalf("角色目錄應有 316 個唯一角色及對應暱稱")
	}
	seen := map[string]bool{}
	for _, id := range Characters {
		if seen[id] || CharacterNames[id] == "" {
			t.Fatalf("重複角色或缺少名稱: %s", id)
		}
		seen[id] = true
		p, err := s.AddPlayerWithCharacter(r, "", id, id)
		if err != nil || (p.Character != id) != HiddenCharacters[id] {
			t.Fatalf("角色 %s 無法加入: %v", id, err)
		}
		r.Remove(p.ID)
	}
}
