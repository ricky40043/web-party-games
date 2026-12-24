// Package photo 是純記憶體照片暫存庫，供 #306 今日我最美等拍照類遊戲使用。
// 照片不落地、不寫入磁碟，房間關閉時由 Hub 回呼整批釋放。
package photo

import (
	"bytes"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
)

var (
	// ErrTooLarge 單張照片超過上限
	ErrTooLarge = errors.New("照片太大")
	// ErrRoomQuota 該房間照片配額已滿
	ErrRoomQuota = errors.New("這個房間的照片已達上限")
	// ErrUnsupportedType 非支援的圖片格式
	ErrUnsupportedType = errors.New("只接受 JPEG / PNG / WebP 圖片")
	// ErrNotFound 照片不存在
	ErrNotFound = errors.New("找不到這張照片")
)

// Photo 一張存在記憶體中的照片
type Photo struct {
	ID          string
	RoomID      string
	ContentType string
	Data        []byte
	CreatedAt   time.Time
}

// Limits 儲存限制
type Limits struct {
	MaxPhotoBytes int64
	MaxRoomPhotos int
	MaxRoomBytes  int64
}

// DefaultLimits 預設配額（單張 2MB、單房最多 160 張 / 60MB）
func DefaultLimits() Limits {
	return Limits{
		MaxPhotoBytes: 2 * 1024 * 1024,
		MaxRoomPhotos: 160,
		MaxRoomBytes:  60 * 1024 * 1024,
	}
}

// Store 純記憶體照片庫
type Store struct {
	mu     sync.RWMutex
	limits Limits

	photos    map[string]*Photo   // photoID -> 照片
	byRoom    map[string][]string // roomID  -> photoID 列表
	roomBytes map[string]int64    // roomID  -> 已用容量
}

// New 建立照片庫
func New(limits Limits) *Store {
	return &Store{
		limits:    limits,
		photos:    make(map[string]*Photo),
		byRoom:    make(map[string][]string),
		roomBytes: make(map[string]int64),
	}
}

// Limits 回傳目前限制設定
func (s *Store) Limits() Limits { return s.limits }

// detectContentType 用 magic bytes 判斷格式，不信任 client 送的 Content-Type
func detectContentType(data []byte) (string, bool) {
	switch {
	case len(data) >= 3 && bytes.Equal(data[:3], []byte{0xFF, 0xD8, 0xFF}):
		return "image/jpeg", true
	case len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}):
		return "image/png", true
	case len(data) >= 12 && bytes.Equal(data[:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")):
		return "image/webp", true
	default:
		return "", false
	}
}

// Put 存入一張照片，回傳 Photo
func (s *Store) Put(roomID string, data []byte) (*Photo, error) {
	size := int64(len(data))
	if size == 0 {
		return nil, ErrUnsupportedType
	}
	if size > s.limits.MaxPhotoBytes {
		return nil, fmt.Errorf("%w（上限 %d KB）", ErrTooLarge, s.limits.MaxPhotoBytes/1024)
	}

	contentType, ok := detectContentType(data)
	if !ok {
		return nil, ErrUnsupportedType
	}

	copied := make([]byte, len(data))
	copy(copied, data)

	s.mu.Lock()
	defer s.mu.Unlock()

	if len(s.byRoom[roomID]) >= s.limits.MaxRoomPhotos || s.roomBytes[roomID]+size > s.limits.MaxRoomBytes {
		return nil, ErrRoomQuota
	}

	p := &Photo{
		ID:          uuid.NewString(),
		RoomID:      roomID,
		ContentType: contentType,
		Data:        copied,
		CreatedAt:   time.Now(),
	}
	s.photos[p.ID] = p
	s.byRoom[roomID] = append(s.byRoom[roomID], p.ID)
	s.roomBytes[roomID] += size
	return p, nil
}

// Get 取出照片
func (s *Store) Get(photoID string) (*Photo, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, ok := s.photos[photoID]
	if !ok {
		return nil, ErrNotFound
	}
	return p, nil
}

// Delete 刪除單張照片
func (s *Store) Delete(photoID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.photos[photoID]
	if !ok {
		return false
	}
	delete(s.photos, photoID)
	s.roomBytes[p.RoomID] -= int64(len(p.Data))
	if s.roomBytes[p.RoomID] < 0 {
		s.roomBytes[p.RoomID] = 0
	}
	ids := s.byRoom[p.RoomID]
	for i, id := range ids {
		if id == photoID {
			s.byRoom[p.RoomID] = append(ids[:i], ids[i+1:]...)
			break
		}
	}
	return true
}

// PurgeRoom 房間關閉或清理時整批釋放
func (s *Store) PurgeRoom(roomID string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	ids := s.byRoom[roomID]
	for _, id := range ids {
		delete(s.photos, id)
	}
	delete(s.byRoom, roomID)
	delete(s.roomBytes, roomID)
	return len(ids)
}

// Stats 回傳目前暫存統計
func (s *Store) Stats() (photos int, rooms int, totalBytes int64) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, b := range s.roomBytes {
		totalBytes += b
	}
	return len(s.photos), len(s.byRoom), totalBytes
}
