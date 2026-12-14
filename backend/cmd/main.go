package main

import (
	"context"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"party-games/internal/catalog"
	"party-games/internal/config"
	"party-games/internal/room"
	"party-games/internal/ws"

	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

// staticRoot 前端 build 產物的位置。宣告成變數讓測試能指到暫存目錄。
var staticRoot = "./static"

func main() {
	if err := godotenv.Load(); err != nil {
		log.Println("提示: 沒有 .env 檔，改用系統環境變數")
	}
	cfg := config.Load()
	if cfg.Environment == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	addr := ":" + cfg.Port
	recordingAddressFile := os.Getenv("WPG_MEDIA_ADDRESS_FILE")
	if recordingAddressFile != "" {
		addr = "127.0.0.1:0"
	}
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatalf("❌ 服務啟動失敗: %v", err)
	}
	if recordingAddressFile != "" {
		cfg.FrontendURL = "http://" + listener.Addr().String()
		cfg.CORSOrigins = []string{cfg.FrontendURL}
		if err := os.WriteFile(recordingAddressFile, []byte(cfg.FrontendURL+"\n"), 0600); err != nil {
			log.Fatalf("❌ 無法回報錄製伺服器網址: %v", err)
		}
	}

	cat := catalog.MustLoad()
	rooms := room.NewService(cfg.MaxPlayersPerRoom, cfg.RoomIDLength)
	hub := ws.NewHub(rooms, cat, cfg.FrontendURL)
	go hub.Run()

	done := 0
	for _, g := range cat.All() {
		if g.ImplementationStatus == catalog.StatusDone {
			done++
		}
	}
	log.Printf("🎮 遊戲目錄 %d 款，已完成 %d 款", len(cat.All()), done)

	server := &http.Server{Handler: setupRoutes(cfg, hub)}
	go func() {
		log.Printf("🎉 Web Party Games 啟動於 %s（WebSocket /ws）", listener.Addr())
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			log.Fatalf("❌ 服務啟動失敗: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		log.Fatalf("❌ 關閉失敗: %v", err)
	}
	log.Println("✅ 已關閉")
}

func setupRoutes(cfg *config.Config, hub *ws.Hub) *gin.Engine {
	router := gin.New()
	router.Use(gin.Recovery())
	router.Use(corsMiddleware(cfg))
	router.Use(cacheMiddleware())

	router.GET("/api/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "time": time.Now().UnixMilli(), "stats": hub.HealthStats()})
	})
	router.GET("/api/rooms/:id", func(c *gin.Context) {
		res := hub.LookupRoom(c.Param("id"))
		if !res.Exists {
			c.JSON(http.StatusNotFound, res)
			return
		}
		c.JSON(http.StatusOK, res)
	})
	router.GET("/ws", func(c *gin.Context) { ws.ServeWS(hub, c.Writer, c.Request) })
	router.Static("/assets", filepath.Join(staticRoot, "assets"))
	router.NoRoute(func(c *gin.Context) {
		if strings.HasPrefix(c.Request.URL.Path, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"error": "not found"})
			return
		}
		if file, ok := staticFile(c.Request.URL.Path); ok {
			c.File(file)
			return
		}
		c.File(filepath.Join(staticRoot, "index.html"))
	})
	return router
}

// staticFile 網址路徑對應到 ./static 的實體檔案；path.Clean 擋掉目錄穿越
func staticFile(urlPath string) (string, bool) {
	clean := path.Clean("/" + strings.TrimPrefix(urlPath, "/"))
	if clean == "/" {
		return "", false
	}
	full := filepath.Join(staticRoot, filepath.FromSlash(clean))
	info, err := os.Stat(full)
	if err != nil || info.IsDir() {
		return "", false
	}
	return full, true
}

// cacheMiddleware 帶雜湊的 /assets 永久快取，index.html 每次都回來確認（沿用 beauty-game 的經驗）
func cacheMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		p := c.Request.URL.Path
		switch {
		case strings.HasPrefix(p, "/api/") || p == "/ws":
		case strings.HasPrefix(p, "/assets/"):
			c.Header("Cache-Control", "public, max-age=31536000, immutable")
		default:
			c.Header("Cache-Control", "no-cache")
		}
		c.Next()
	}
}

func corsMiddleware(cfg *config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.Request.Header.Get("Origin")
		if cfg.Environment != "production" {
			c.Header("Access-Control-Allow-Origin", "*")
		} else {
			for _, allowed := range cfg.CORSOrigins {
				if origin == allowed {
					c.Header("Access-Control-Allow-Origin", origin)
					break
				}
			}
		}
		c.Header("Access-Control-Allow-Methods", "GET, OPTIONS")
		c.Header("Access-Control-Allow-Headers", "Origin, Content-Type, Accept")
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
