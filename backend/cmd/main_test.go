package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"party-games/internal/catalog"
	"party-games/internal/config"
	"party-games/internal/photo"
	"party-games/internal/room"
	"party-games/internal/ws"
)

func TestRoomLookupEndpoint(t *testing.T) {
	cat := catalog.MustLoad()
	rooms := room.NewService(8, 4)
	hub := ws.NewHub(rooms, cat, "http://localhost:8082")
	photos := photo.New(photo.DefaultLimits())
	cfg := &config.Config{Environment: "test"}
	router := setupRoutes(cfg, hub, photos)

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

func makeMultipartPhoto(t *testing.T, data []byte) (*bytes.Buffer, string) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("photo", "selfie.jpg")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := fw.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := mw.Close(); err != nil {
		t.Fatal(err)
	}
	return &buf, mw.FormDataContentType()
}

func TestPhotoUploadAndPurgeOnClose(t *testing.T) {
	cat := catalog.MustLoad()
	rooms := room.NewService(8, 4)
	hub := ws.NewHub(rooms, cat, "http://localhost:8082")
	photos := photo.New(photo.Limits{MaxPhotoBytes: 1024, MaxRoomPhotos: 10, MaxRoomBytes: 4096})
	hub.SetOnRoomClosed(func(id string) { photos.PurgeRoom(id) })
	router := setupRoutes(&config.Config{Environment: "test"}, hub, photos)

	r := rooms.Create("測試房主")
	r.Lock()
	r.Players["p1"] = &room.Player{ID: "p1", Name: "小美", Token: "secret-tok"}
	r.Unlock()

	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46}

	// 1. 無憑證應回 401
	body1, ct1 := makeMultipartPhoto(t, jpeg)
	w1 := httptest.NewRecorder()
	req1 := httptest.NewRequest(http.MethodPost, "/api/rooms/"+r.ID+"/photos", body1)
	req1.Header.Set("Content-Type", ct1)
	router.ServeHTTP(w1, req1)
	if w1.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", w1.Code)
	}

	// 2. 錯誤格式應回 400
	bodyBad, ctBad := makeMultipartPhoto(t, []byte("plain text"))
	wBad := httptest.NewRecorder()
	reqBad := httptest.NewRequest(http.MethodPost, "/api/rooms/"+r.ID+"/photos", bodyBad)
	reqBad.Header.Set("Content-Type", ctBad)
	reqBad.Header.Set("X-Player-Id", "p1")
	reqBad.Header.Set("X-Player-Token", "secret-tok")
	router.ServeHTTP(wBad, reqBad)
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid image, got %d", wBad.Code)
	}

	// 3. 超出單張限制應回 413
	big := append([]byte{0xFF, 0xD8, 0xFF}, make([]byte, 2048)...)
	bodyBig, ctBig := makeMultipartPhoto(t, big)
	wBig := httptest.NewRecorder()
	reqBig := httptest.NewRequest(http.MethodPost, "/api/rooms/"+r.ID+"/photos", bodyBig)
	reqBig.Header.Set("Content-Type", ctBig)
	reqBig.Header.Set("X-Player-Id", "p1")
	reqBig.Header.Set("X-Player-Token", "secret-tok")
	router.ServeHTTP(wBig, reqBig)
	if wBig.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413 for oversized image, got %d", wBig.Code)
	}

	// 4. 合法上傳應回 201 並可讀取原圖
	bodyOk, ctOk := makeMultipartPhoto(t, jpeg)
	wOk := httptest.NewRecorder()
	reqOk := httptest.NewRequest(http.MethodPost, "/api/rooms/"+r.ID+"/photos", bodyOk)
	reqOk.Header.Set("Content-Type", ctOk)
	reqOk.Header.Set("X-Player-Id", "p1")
	reqOk.Header.Set("X-Player-Token", "secret-tok")
	router.ServeHTTP(wOk, reqOk)
	if wOk.Code != http.StatusCreated {
		t.Fatalf("expected 201 for valid jpeg, got %d (%s)", wOk.Code, wOk.Body.String())
	}
	var uploaded struct {
		PhotoID string `json:"photoId"`
		URL     string `json:"url"`
	}
	if err := json.Unmarshal(wOk.Body.Bytes(), &uploaded); err != nil {
		t.Fatal(err)
	}

	wGet := httptest.NewRecorder()
	router.ServeHTTP(wGet, httptest.NewRequest(http.MethodGet, uploaded.URL, nil))
	if wGet.Code != http.StatusOK || !bytes.Equal(wGet.Body.Bytes(), jpeg) {
		t.Fatalf("GET uploaded photo failed: code=%d", wGet.Code)
	}

	// 5. 關房後照片應自動清除，再讀回 404
	if !hub.CloseRoom(r.ID, "test close") {
		t.Fatal("expected CloseRoom to succeed")
	}
	wGone := httptest.NewRecorder()
	router.ServeHTTP(wGone, httptest.NewRequest(http.MethodGet, uploaded.URL, nil))
	if wGone.Code != http.StatusNotFound {
		t.Fatalf("expected 404 after room closed, got %d", wGone.Code)
	}
}
