package photo

import (
	"bytes"
	"errors"
	"sync"
	"testing"
)

func sampleJPEG() []byte { return []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10} }
func samplePNG() []byte  { return []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x01} }
func sampleWebP() []byte {
	return []byte{'R', 'I', 'F', 'F', 0x00, 0x00, 0x00, 0x00, 'W', 'E', 'B', 'P'}
}

func TestStorePutGetDeleteAndPurge(t *testing.T) {
	s := New(Limits{MaxPhotoBytes: 1024, MaxRoomPhotos: 3, MaxRoomBytes: 2048})

	p1, err := s.Put("R1", sampleJPEG())
	if err != nil || p1.ContentType != "image/jpeg" {
		t.Fatalf("put jpeg failed: %v %+v", err, p1)
	}
	p2, err := s.Put("R1", samplePNG())
	if err != nil || p2.ContentType != "image/png" {
		t.Fatalf("put png failed: %v %+v", err, p2)
	}
	p3, err := s.Put("R2", sampleWebP())
	if err != nil || p3.ContentType != "image/webp" {
		t.Fatalf("put webp failed: %v %+v", err, p3)
	}

	got, err := s.Get(p1.ID)
	if err != nil || !bytes.Equal(got.Data, sampleJPEG()) {
		t.Fatalf("get p1 mismatch: %v", err)
	}

	if !s.Delete(p2.ID) || s.Delete(p2.ID) {
		t.Fatal("delete should succeed once")
	}
	if _, err := s.Get(p2.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deleted photo should return ErrNotFound, got %v", err)
	}

	purged := s.PurgeRoom("R1")
	if purged != 1 {
		t.Fatalf("expected 1 purged photo, got %d", purged)
	}
	if _, err := s.Get(p1.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("purged photo must not exist")
	}
	if photos, rooms, _ := s.Stats(); photos != 1 || rooms != 1 {
		t.Fatalf("unexpected stats after purge: photos=%d rooms=%d", photos, rooms)
	}
}

func TestStoreValidationAndQuotas(t *testing.T) {
	s := New(Limits{MaxPhotoBytes: 16, MaxRoomPhotos: 2, MaxRoomBytes: 20})

	if _, err := s.Put("R1", nil); !errors.Is(err, ErrUnsupportedType) {
		t.Fatalf("empty data should fail: %v", err)
	}
	if _, err := s.Put("R1", []byte("not-an-image")); !errors.Is(err, ErrUnsupportedType) {
		t.Fatalf("invalid magic bytes should fail: %v", err)
	}
	big := append(sampleJPEG(), make([]byte, 32)...)
	if _, err := s.Put("R1", big); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("oversized image should fail: %v", err)
	}
	if _, err := s.Put("R1", append(sampleJPEG(), make([]byte, 6)...)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Put("R1", append(sampleJPEG(), make([]byte, 6)...)); !errors.Is(err, ErrRoomQuota) {
		t.Fatalf("room byte quota should fail: %v", err)
	}
}

func TestStoreConcurrentAccess(t *testing.T) {
	s := New(DefaultLimits())
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			p, err := s.Put("CONC", sampleJPEG())
			if err != nil {
				t.Errorf("concurrent put: %v", err)
				return
			}
			_, _ = s.Get(p.ID)
			s.Delete(p.ID)
		}()
	}
	wg.Wait()
	s.PurgeRoom("CONC")
}
