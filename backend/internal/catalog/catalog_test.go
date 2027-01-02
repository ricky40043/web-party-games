package catalog

import "testing"

func TestEmbeddedCatalogPreservesOriginalGames(t *testing.T) {
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	all := c.All()
	if len(all) < 112 {
		t.Fatalf("目錄至少應保留原有 112 款，實際 %d", len(all))
	}
	tiers := map[string]int{}
	for i, g := range all {
		if g.Number != i+1 {
			t.Fatalf("%s 編號 %d 應為 %d", g.GameID, g.Number, i+1)
		}
		if g.MinPlayers > 2 || g.MaxPlayers < 8 {
			t.Fatalf("%s 不支援 2～8 人", g.GameID)
		}
		if i < 112 {
			tiers[g.Tier]++
		}
	}
	want := map[string]int{"P0": 36, "P1": 22, "P2": 24, "P3": 30}
	for k, v := range want {
		if tiers[k] != v {
			t.Fatalf("%s 應有 %d 款，實際 %d", k, v, tiers[k])
		}
	}
}

func TestPlayableOnlyDone(t *testing.T) {
	c, err := Parse([]byte(`{"games":[
	 {"gameId":"a","minPlayers":2,"maxPlayers":8,"duration":10,"implementationStatus":"done"},
	 {"gameId":"b","minPlayers":2,"maxPlayers":8,"duration":10,"implementationStatus":"planned"},
	 {"gameId":"c","minPlayers":4,"maxPlayers":8,"duration":10,"implementationStatus":"done"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if got := len(c.Playable(2)); got != 1 {
		t.Fatalf("2 人可玩應只有 a，實際 %d 款", got)
	}
	if !c.IsPlayable("c", 4) || c.IsPlayable("c", 3) || c.IsPlayable("b", 4) || c.IsPlayable("zzz", 4) {
		t.Fatal("IsPlayable 判斷錯誤")
	}
}

func TestParseRejectsDuplicates(t *testing.T) {
	_, err := Parse([]byte(`{"games":[{"gameId":"a","minPlayers":2,"maxPlayers":8,"duration":1},{"gameId":"a","minPlayers":2,"maxPlayers":8,"duration":1}]}`))
	if err == nil {
		t.Fatal("重複 gameId 應該報錯")
	}
}

func TestBetaGamesExplicitSelectionOnly(t *testing.T) {
	c, err := Parse([]byte(`{"games":[
	 {"gameId":"stable","minPlayers":2,"maxPlayers":8,"duration":10,"implementationStatus":"done"},
	 {"gameId":"beta","minPlayers":2,"maxPlayers":8,"duration":10,"implementationStatus":"in-progress"},
	 {"gameId":"planned","minPlayers":2,"maxPlayers":8,"duration":10,"implementationStatus":"planned"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if !c.CanSelect("beta") || !c.IsPlayable("beta", 2) || !c.IsPlayable("beta", 8) || c.IsPlayable("beta", 1) || c.IsPlayable("beta", 9) {
		t.Fatal("測試版應允許自選，但仍限制玩家人數")
	}
	if c.CanSelect("planned") || c.CanSelect("missing") || c.IsPlayable("planned", 2) {
		t.Fatal("未實作遊戲仍須禁止選取")
	}
	pool := c.Playable(2)
	if len(pool) != 1 || pool[0].GameID != "stable" {
		t.Fatal("隨機池必須只包含正式版")
	}
}

func TestRoundSecondsUsesTimeLimit(t *testing.T) {
	c, err := Parse([]byte(`{"games":[
	 {"gameId":"a","minPlayers":2,"maxPlayers":8,"duration":300},
	 {"gameId":"b","minPlayers":2,"maxPlayers":8,"duration":300,"timeLimit":750}]}`))
	if err != nil {
		t.Fatal(err)
	}
	for id, want := range map[string]int{"a": 300, "b": 750} {
		if g, _ := c.Get(id); g.RoundSeconds() != want {
			t.Fatalf("%s 整局上限應為 %d，實際 %d", id, want, g.RoundSeconds())
		}
	}
	if _, err := Parse([]byte(`{"games":[{"gameId":"a","minPlayers":2,"maxPlayers":8,"duration":300,"timeLimit":200}]}`)); err == nil {
		t.Fatal("整局上限短於預估秒數應該報錯")
	}
}
