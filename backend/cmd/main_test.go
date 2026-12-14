package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"party-games/internal/catalog"
	"party-games/internal/config"
	"party-games/internal/room"
	"party-games/internal/ws"
)

func TestRoomLookupEndpoint(t *testing.T) {
	cat := catalog.MustLoad()
	rooms := room.NewService(8, 4)
	hub := ws.NewHub(rooms, cat, "http://localhost:8082")
	cfg := &config.Config{Environment: "test"}
	router := setupRoutes(cfg, hub)

	// 1. 不存在的房號應直接回傳 404 ROOM_NOT_FOUND
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/rooms/9999", nil)
	router.ServeHTTP(w, req)
	if w.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for missing room, got %d (%s)", w.Code, w.Body.String())
	}
	var missing ws.RoomLookup
	if err := json.Unmarshal(w.Body.Bytes(), &missing); err != nil {
		t.Fatalf("decode missing room response: %v", err)
	}
	if missing.Exists || missing.Code != "ROOM_NOT_FOUND" {
		t.Fatalf("unexpected missing room payload: %+v", missing)
	}

	// 2. 已建立的房號應回傳 200 exists=true
	r := rooms.Create("測試房主")
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequest(http.MethodGet, "/api/rooms/"+r.ID, nil)
	router.ServeHTTP(w2, req2)
	if w2.Code != http.StatusOK {
		t.Fatalf("expected 200 for existing room, got %d (%s)", w2.Code, w2.Body.String())
	}
	var found ws.RoomLookup
	if err := json.Unmarshal(w2.Body.Bytes(), &found); err != nil {
		t.Fatalf("decode existing room response: %v", err)
	}
	if !found.Exists || found.RoomID != r.ID || found.Full {
		t.Fatalf("unexpected existing room payload: %+v", found)
	}
}
