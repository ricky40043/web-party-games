package config

import (
	"os"
	"strconv"
	"strings"
)

// Config 全部來自環境變數並帶預設值（沿用 beauty-game 的作法）
type Config struct {
	Port        string
	Environment string
	FrontendURL string
	CORSOrigins []string

	MaxPlayersPerRoom int
	RoomIDLength      int
}

// Load 載入配置
func Load() *Config {
	frontendURL := strings.TrimSuffix(getEnv("FRONTEND_URL", "http://localhost:3355"), "/")
	origins := getEnvAsSlice("CORS_ORIGINS", []string{"http://localhost:3355", "http://localhost:5173"})
	found := false
	for _, o := range origins {
		if strings.TrimSuffix(o, "/") == frontendURL {
			found = true
		}
	}
	if !found && frontendURL != "" {
		origins = append(origins, frontendURL)
	}

	maxPlayers := getEnvAsInt("MAX_PLAYERS_PER_ROOM", 8)
	if maxPlayers < 2 || maxPlayers > 8 {
		maxPlayers = 8 // 平台設計就是 2～8 人，超過的話許多遊戲的版面放不下
	}

	return &Config{
		Port:              getEnv("PORT", "8082"),
		Environment:       getEnv("ENV", "development"),
		FrontendURL:       frontendURL,
		CORSOrigins:       origins,
		MaxPlayersPerRoom: maxPlayers,
		// 房號固定 4 碼純數字，不再由環境變數決定（舊的 .env 還留著 ROOM_ID_LENGTH=6 也不會讓房號變長）
		RoomIDLength: 4,
	}
}

func getEnv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func getEnvAsInt(key string, def int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func getEnvAsSlice(key string, def []string) []string {
	if v := os.Getenv(key); v != "" {
		return strings.Split(v, ",")
	}
	return def
}
