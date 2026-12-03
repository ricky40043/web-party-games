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
