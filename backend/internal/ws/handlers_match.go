package ws

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"time"

	"party-games/internal/match"
	"party-games/internal/room"
)

// ─── 快照 ───────────────────────────────────────────────

// withSnapshot 組出房間完整狀態（需持有 r 的鎖），extra 的欄位會一起放進去
func (h *Hub) withSnapshot(r *room.Room, extra map[string]any) map[string]any {
	data := map[string]any{"snapshot": h.snapshot(r)}
	for k, v := range extra {
		data[k] = v
	}
	return data
}

func (h *Hub) snapshot(r *room.Room) map[string]any {
	totals := map[string]int{}
	var matchData any
	if m := r.Match; m != nil {
		for k, v := range m.Totals {
			totals[k] = v
		}
		matchData = map[string]any{
			"matchId":   m.MatchID,
			"playlist":  m.Playlist,
			"index":     m.Index,
			"round":     m.Round,
			"standings": m.Standings(),
			"history":   m.History,
			"finished":  m.Finished,
		}
	}
	players := r.PlayerList()
	list := make([]map[string]any, 0, len(players))
	for _, p := range players {
		character := p.Character
		if r.Status == room.StatusPlaying {
			gameID := ""
			if r.Match != nil && r.Match.Round != nil {
				gameID = r.Match.Round.GameID
			}
			character = room.CharacterForGame(character, gameID)
		}
		list = append(list, map[string]any{
			"id": p.ID, "name": p.Name, "avatar": p.Avatar, "color": p.Color, "character": character,
			"ready": p.Ready, "connected": p.Connected, "total": totals[p.ID],
		})
	}
	r.SnapshotRev++
	return map[string]any{
		"rev":           r.SnapshotRev,
		"maxPlayers":    h.rooms.MaxPlayers(),
		"lobby":         r.LobbyState(),
		"roomId":        r.ID,
		"hostName":      r.HostName,
		"hostConnected": r.HostConnected,
		"status":        r.Status,
		"settings":      r.Settings,
		"players":       list,
		"match":         matchData,
		"joinUrl":       h.BuildJoinURL(r.ID),
		"serverTime":    h.now().UnixMilli(),
	}
}

// ─── 計時器 ─────────────────────────────────────────────

// reschedule 依目前回合階段重排這間房唯一的計時器（需持有 r 的鎖）。
// 每次重排 TimerGen +1，舊的計時器觸發時發現世代不同就什麼都不做。
func (h *Hub) reschedule(r *room.Room) {
	if r.Timer != nil {
		r.Timer.Stop()
		r.Timer = nil
	}
	r.TimerGen++
	if r.Match == nil || r.Match.Round == nil {
		return
	}
	rd := r.Match.Round
	now := h.now().UnixMilli()
	var at int64
	switch rd.Phase {
	case match.PhaseCountdown:
		at = rd.StartsAt
	case match.PhasePlaying:
		at = rd.EndsAt
	case match.PhasePaused:
		if rd.PauseReason == match.ReasonHostDisconnected {
			at = rd.PausedAt + r.Match.Timing.HostLost.Milliseconds()
		} else {
			at = rd.PausedAt + r.Match.Timing.MaxPause.Milliseconds()
		}
	default:
		return
	}
	gen := r.TimerGen
	delay := time.Duration(at-now) * time.Millisecond
	if delay < 0 {
		delay = 0
	}
	r.Timer = time.AfterFunc(delay, func() { h.onTimer(r, gen) })
}

func (h *Hub) onTimer(r *room.Room, gen uint64) {
	ob := &outbox{}
	r.Lock()
	if r.TimerGen != gen || r.Match == nil || r.Match.Round == nil {
		r.Unlock()
		return
	}
	rd := r.Match.Round
	now := h.now()
	switch rd.Phase {
	case match.PhaseCountdown:
		if r.Match.StartPlaying(rd.RoundID, now) {
			ob.toRoom(r.ID, "ROUND_PLAYING", h.withSnapshot(r, nil))
		}
	case match.PhasePlaying:
		if now.UnixMilli() >= rd.EndsAt {
			h.abortLocked(r, rd.RoundID, match.ReasonTimeout, ob)
		}
	case match.PhasePaused:
		reason := match.ReasonPauseTooLong
		if rd.PauseReason == match.ReasonHostDisconnected {
			reason = match.ReasonHostLost
		}
		h.abortLocked(r, rd.RoundID, reason, ob)
	}
	h.reschedule(r)
	r.Unlock()
	h.flush(ob)
}

func (h *Hub) abortLocked(r *room.Room, roundID, reason string, ob *outbox) {
	if err := r.Match.Abort(roundID, reason); err == nil {
		ob.toRoom(r.ID, "ROUND_ABORTED", h.withSnapshot(r, map[string]any{"reason": reason, "roundId": roundID}))
	}
}

// recoverHostRound 主畫面重連時處理進行中的回合（需持有鎖）。
// 遊戲世界只活在主畫面：頁面重整過就沒了，這一款回到說明重來；
// 只是網路斷一下（主畫面手上還有同一個 roundId）就自動繼續。
func (h *Hub) recoverHostRound(r *room.Room, liveRoundID string, ob *outbox) {
	if r.Match == nil || r.Match.Round == nil || r.Match.Round.RoundID == "" {
		return
	}
	rd := r.Match.Round
	switch rd.Phase {
	case match.PhaseCountdown, match.PhasePlaying, match.PhasePaused:
	default:
		return
	}
	if liveRoundID == rd.RoundID {
		if rd.Phase == match.PhasePaused && rd.PauseReason == match.ReasonHostDisconnected {
			_ = r.Match.Resume(rd.RoundID, h.now())
			ob.toRoom(r.ID, "ROUND_RESUMED", h.withSnapshot(r, nil))
		}
	} else {
		roundID := rd.RoundID
		_ = r.Match.Restart(roundID)
		ob.toRoom(r.ID, "ROUND_ABORTED", h.withSnapshot(r, map[string]any{"reason": "host_reload", "roundId": roundID}))
	}
	h.reschedule(r)
}

// ─── 比賽流程（房主） ───────────────────────────────────

// idleOpponentID 僅存在回合 roster，不建立房間玩家、連線或積分帳號。
const idleOpponentID = "idle-opponent"

func (h *Hub) buildPlaylist(r *room.Room, players int) []string {
	if r.Settings.SelectionMode == "custom" {
		out := make([]string, 0, len(r.Settings.Playlist))
		for _, id := range r.Settings.Playlist {
			if h.catalog.IsPlayable(id, players) {
				out = append(out, id)
			}
		}
		return out
	}
	pool := h.catalog.Playable(players)
	if len(pool) == 0 {
		return nil
	}
	rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
	n := r.Settings.Rounds
	out := make([]string, 0, n)
	// 場次比可玩的款數多時，整副洗完再洗一副，盡量不連續重複
	for len(out) < n {
		for _, g := range pool {
			if len(out) == n {
				break
			}
			out = append(out, g.GameID)
		}
		rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
	}
	return out
}

func (c *Client) handleStartMatch(raw json.RawMessage) {
	var req struct {
		Force      bool `json:"force"`
		SoloMobile bool `json:"soloMobile"`
	}
	_ = decode(raw, &req)
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Status == room.StatusPlaying {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽已經開始了")
		return
	}
	connected := r.ConnectedPlayers()
	solo := req.SoloMobile && len(connected) == 1
	if len(connected) < 2 && !solo {
		r.Unlock()
		c.sendError("NOT_ENOUGH_PLAYERS", "至少要 2 位玩家才能開始")
		return
	}
	if !req.Force && !r.AllReady() {
		r.Unlock()
		c.sendError("NOT_ALL_READY", "還有玩家沒有按準備")
		return
	}
	playerCount := len(connected)
	if solo {
		playerCount = 2
	}
	playlist := c.hub.buildPlaylist(r, playerCount)
	if len(playlist) == 0 {
		r.Unlock()
		c.sendError("EMPTY_PLAYLIST", "沒有可以玩的遊戲，請先選遊戲")
		return
	}
	c.startMatchLocked(r, playlist, solo)
}

// startMatchLocked 開新比賽並廣播（持有鎖進來、解鎖出去）
func (c *Client) startMatchLocked(r *room.Room, playlist []string, solo bool) {
	r.Match = match.New(playlist, r.PlayerOrder(), c.hub.Timing)
	r.Match.SoloMobile = solo
	r.Status = room.StatusPlaying
	r.Touch()
	c.hub.reschedule(r)
	ob := &outbox{}
	ob.toRoom(r.ID, "MATCH_STARTED", c.hub.withSnapshot(r, nil))
	r.Unlock()
	c.hub.flush(ob)
}

func (c *Client) handleRoundBegin(raw json.RawMessage) {
	var req struct {
		Practice  bool           `json:"practice"`
		TimeScale *float64       `json:"timeScale"`
		Options   map[string]int `json:"options"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_REQUEST", "遊戲時間倍率格式錯誤")
		return
	}
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽還沒開始")
		return
	}
	// 名單 = 參賽者中目前連線的人；中途加入的已在 AddPlayer 時進了 Order
	roster := make([]string, 0)
	for _, id := range r.Match.Order {
		if p, ok := r.Players[id]; ok && p.Connected {
			roster = append(roster, id)
		}
	}
	if r.Match.SoloMobile && len(roster) == 1 {
		roster = append(roster, idleOpponentID)
	}
	if r.Match.Round == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽已經結束")
		return
	}
	duration := 60
	g, ok := c.hub.catalog.Get(r.Match.Round.GameID)
	if ok {
		duration = g.RoundSeconds()
	}
	need := max(2, g.MinPlayers)
	if req.Practice {
		need = 1
	}
	if len(roster) < need {
		r.Unlock()
		c.sendError("NOT_ENOUGH_PLAYERS", "連線中的玩家不夠")
		return
	}
	// 清單是依開賽時的人數挑的；中途加人後可能超過這款的上限，房主可以跳過這款
	if ok && len(roster) > g.MaxPlayers {
		r.Unlock()
		c.sendError("TOO_MANY_PLAYERS", fmt.Sprintf("這款最多 %d 人，現在有 %d 人，請按「跳過這款」", g.MaxPlayers, len(roster)))
		return
	}
	scale := 1.0
	if req.TimeScale != nil {
		scale = *req.TimeScale
	}
	if !(scale >= 0.5 && scale <= 2) {
		r.Unlock()
		c.sendError("BAD_REQUEST", "遊戲時間倍率必須介於 0.5 到 2")
		return
	}
	options := map[string]int{}
	for key, value := range req.Options {
		valid := false
		for _, option := range g.Options {
			if option.Key == key {
				for _, allowed := range option.Values {
					if value == allowed {
						valid = true
						break
					}
				}
				break
			}
		}
		if !valid {
			r.Unlock()
			c.sendError("BAD_REQUEST", "遊戲參數無效")
			return
		}
		options[key] = value
	}
	if _, err := r.Match.BeginScaled(req.Practice, roster, duration, scale, c.hub.now()); err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	r.Match.Round.Options = options
	r.Match.Round.IntegerTeamAverage = g.IntegerTeamAverage
	r.Touch()
	c.hub.reschedule(r)
	ob := &outbox{}
	ob.toRoom(r.ID, "ROUND_COUNTDOWN", c.hub.withSnapshot(r, nil))
	r.Unlock()
	c.hub.flush(ob)
}

type roundRef struct {
	RoundID string `json:"roundId"`
	Restart bool   `json:"restart"`
	// Next：中止後直接進下一款（遊戲進行中由主持人提前結束這一款）
	Next bool `json:"next"`
}

func (c *Client) handleRoundPause(raw json.RawMessage) {
	var req roundRef
	_ = decode(raw, &req)
	c.roundOp(func(r *room.Room) (string, error) {
		return "ROUND_PAUSED", r.Match.Pause(req.RoundID, match.ReasonHost, c.hub.now())
	}, map[string]any{"reason": match.ReasonHost})
}

func (c *Client) handleRoundResume(raw json.RawMessage) {
	var req roundRef
	_ = decode(raw, &req)
	c.roundOp(func(r *room.Room) (string, error) {
		return "ROUND_RESUMED", r.Match.Resume(req.RoundID, c.hub.now())
	}, nil)
}

func (c *Client) handleRoundAbort(raw json.RawMessage) {
	var req roundRef
	_ = decode(raw, &req)
	if req.Next && !req.Restart {
		c.abortAndNext(req.RoundID)
		return
	}
	c.roundOp(func(r *room.Room) (string, error) {
		if req.Restart {
			return "ROUND_ABORTED", r.Match.Restart(req.RoundID)
		}
		return "ROUND_ABORTED", r.Match.Abort(req.RoundID, match.ReasonHost)
	}, map[string]any{"reason": match.ReasonHost, "roundId": req.RoundID})
}

// abortAndNext 主持人在遊戲進行中（或說明、暫停時）提前結束這一款：不計分，直接進下一款。
// 在同一把鎖內完成「中止＋下一款」，玩家不會卡在作廢畫面，也不會和其他操作交錯。
// 試玩回合不進下一款，而是回到這一款的說明（和原本中止試玩的行為一致）。
func (c *Client) abortAndNext(roundID string) {
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽還沒開始")
		return
	}
	rd := r.Match.Round
	practice := rd != nil && rd.Practice && rd.RoundID != ""
	if rd != nil && rd.Phase != match.PhaseAborted && rd.Phase != match.PhaseSettled {
		if err := r.Match.Abort(roundID, match.ReasonHost); err != nil {
			r.Unlock()
			c.fail(err)
			return
		}
	}
	ob := &outbox{}
	if practice {
		ob.toRoom(r.ID, "ROUND_ABORTED", c.hub.withSnapshot(r, map[string]any{"reason": match.ReasonHost, "roundId": roundID}))
	} else {
		finished, err := r.Match.Next()
		if err != nil {
			r.Unlock()
			c.fail(err)
			return
		}
		if finished {
			r.Status = room.StatusFinished
			ob.toRoom(r.ID, "MATCH_FINISHED", c.hub.withSnapshot(r, map[string]any{"skipped": roundID}))
		} else {
			ob.toRoom(r.ID, "ROUND_NEXT", c.hub.withSnapshot(r, map[string]any{"skipped": roundID}))
		}
	}
	r.Touch()
	c.hub.reschedule(r)
	r.Unlock()
	c.hub.flush(ob)
}

// roundOp 房主的回合操作共用流程
func (c *Client) roundOp(op func(r *room.Room) (string, error), extra map[string]any) {
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽還沒開始")
		return
	}
	typ, err := op(r)
	if err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	r.Touch()
	c.hub.reschedule(r)
	ob := &outbox{}
	ob.toRoom(r.ID, typ, c.hub.withSnapshot(r, extra))
	r.Unlock()
	c.hub.flush(ob)
}

func (c *Client) handleRoundResult(raw json.RawMessage) {
	var req struct {
		RoundID       string             `json:"roundId"`
		Scores        map[string]float64 `json:"scores"`
		LowerIsBetter bool               `json:"lowerIsBetter"`
		Teams         map[string]string  `json:"teams"`
		Details       map[string]string  `json:"details"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "結果格式錯誤")
		return
	}
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽還沒開始")
		return
	}
	res, already, err := r.Match.Settle(req.RoundID, req.Scores, req.LowerIsBetter, req.Teams, req.Details)
	if err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	ob := &outbox{}
	if already {
		// 冪等：重送只回給房主確認，不重新廣播、不加分
		ob.toConn(c.ID, "ROUND_SETTLED", c.hub.withSnapshot(r, map[string]any{"result": res, "duplicate": true}), false)
	} else {
		r.Touch()
		c.hub.reschedule(r)
		ob.toRoom(r.ID, "ROUND_SETTLED", c.hub.withSnapshot(r, map[string]any{"result": res}))
	}
	r.Unlock()
	c.hub.flush(ob)
}

func (c *Client) handleNextRound() {
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽還沒開始")
		return
	}
	finished, err := r.Match.Next()
	if err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	ob := &outbox{}
	if finished {
		r.Status = room.StatusFinished
		ob.toRoom(r.ID, "MATCH_FINISHED", c.hub.withSnapshot(r, nil))
	} else {
		ob.toRoom(r.ID, "ROUND_NEXT", c.hub.withSnapshot(r, nil))
	}
	r.Touch()
	c.hub.reschedule(r)
	r.Unlock()
	c.hub.flush(ob)
}

func (c *Client) handleFinishMatch() {
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽還沒開始")
		return
	}
	r.Match.Round = nil
	r.Status = room.StatusFinished
	r.Touch()
	c.hub.reschedule(r)
	ob := &outbox{}
	ob.toRoom(r.ID, "MATCH_FINISHED", c.hub.withSnapshot(r, nil))
	r.Unlock()
	c.hub.flush(ob)
}

func (c *Client) handleReturnToLobby() {
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	r.Match = nil
	r.Status = room.StatusLobby
	r.LobbyRevision++
	r.ResetReady()
	r.Touch()
	c.hub.reschedule(r)
	ob := &outbox{}
	ob.toRoom(r.ID, "RETURNED_TO_LOBBY", c.hub.withSnapshot(r, nil))
	r.Unlock()
	c.hub.flush(ob)
}

func (c *Client) handleRematch() {
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil || len(r.Match.Playlist) == 0 {
		r.Unlock()
		c.sendError("BAD_PHASE", "沒有上一場的遊戲清單")
		return
	}
	connected := len(r.ConnectedPlayers())
	solo := r.Match.SoloMobile && connected == 1
	playerCount := connected
	if solo {
		playerCount = 2
	}
	playlist := make([]string, 0)
	for _, id := range r.Match.Playlist {
		if c.hub.catalog.IsPlayable(id, playerCount) {
			playlist = append(playlist, id)
		}
	}
	if (connected < 2 && !solo) || len(playlist) == 0 {
		r.Unlock()
		c.sendError("NOT_ENOUGH_PLAYERS", "玩家不夠或沒有可玩的遊戲")
		return
	}
	c.startMatchLocked(r, playlist, solo)
}

// ─── 熱路徑：玩家輸入 ───────────────────────────────────

type gameInput struct {
	GameID         string          `json:"gameId"`
	RoundID        string          `json:"roundId"`
	SequenceNumber int64           `json:"sequenceNumber"`
	Timestamp      float64         `json:"timestamp"`
	InputType      string          `json:"inputType"`
	Continuous     bool            `json:"continuous"`
	InputData      json.RawMessage `json:"inputData"`
}

type forwardedInput struct {
	gameInput
	PlayerID string `json:"playerId"`
	ServerTs int64  `json:"serverTs"`
}

const maxInputData = 1024

// handleGameInput 驗證後只送給房主。被拒的不回錯誤（避免放大流量），只計數。
func (c *Client) handleGameInput(raw json.RawMessage) {
	var in gameInput
	if err := json.Unmarshal(raw, &in); err != nil || in.InputType == "" || len(in.InputData) > maxInputData {
		c.hub.Stats.InputsRejected.Add(1)
		return
	}
	roomID, playerID, isHost := c.identity()
	if roomID == "" || isHost || playerID == "" {
		c.hub.Stats.InputsRejected.Add(1)
		return
	}
	r, err := c.hub.rooms.Get(roomID)
	if err != nil {
		c.hub.Stats.InputsRejected.Add(1)
		return
	}
	r.Lock()
	p, ok := r.Players[playerID]
	if !ok || p.ConnID != c.ID || r.Match == nil {
		r.Unlock()
		c.hub.Stats.InputsRejected.Add(1)
		return
	}
	if err := r.Match.AcceptInput(playerID, in.RoundID, in.GameID, in.SequenceNumber); err != nil {
		r.Unlock()
		c.hub.Stats.InputsRejected.Add(1)
		return
	}
	hostConn := r.HostConnID
	r.LastActivity = c.hub.now()
	r.Unlock()

	payload := encode("PLAYER_INPUT", forwardedInput{gameInput: in, PlayerID: playerID, ServerTs: c.hub.now().UnixMilli()})
	if host := c.hub.client(hostConn); host != nil {
		host.enqueue(payload, in.Continuous)
		c.hub.Stats.InputsForwarded.Add(1)
	}
}

const maxRTCSignal = 12 * 1024

// handleRTCSignal 轉送手機與主畫面建立直連用的信令，伺服器不解讀內容。
// 玩家只能送給自己房間的房主，對方看到的 playerId 由這條連線的身分決定；房主只能回給自己房間的玩家。
func (c *Client) handleRTCSignal(raw json.RawMessage) {
	var req struct {
		PlayerID string          `json:"playerId"`
		Signal   json.RawMessage `json:"signal"`
	}
	if err := json.Unmarshal(raw, &req); err != nil || len(req.Signal) == 0 || len(req.Signal) > maxRTCSignal {
		return
	}
	roomID, playerID, isHost := c.identity()
	if roomID == "" {
		return
	}
	r, err := c.hub.rooms.Get(roomID)
	if err != nil {
		return
	}
	target := ""
	r.Lock()
	if isHost {
		playerID = req.PlayerID
		if p, ok := r.Players[playerID]; ok && r.HostConnID == c.ID {
			target = p.ConnID
		}
	} else if p, ok := r.Players[playerID]; ok && p.ConnID == c.ID {
		target = r.HostConnID
	}
	r.Unlock()
	if cl := c.hub.client(target); cl != nil {
		cl.sendMessage("RTC_SIGNAL", map[string]any{"playerId": playerID, "signal": req.Signal})
	}
}

// handleHostToPlayers 主畫面更新手機控制器（提示、按鈕、私人分數）
func (c *Client) handleHostToPlayers(raw json.RawMessage) {
	var req struct {
		RoundID string          `json:"roundId"`
		Targets []string        `json:"targets"`
		State   json.RawMessage `json:"state"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "格式錯誤")
		return
	}
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Match == nil || r.Match.Round == nil || r.Match.Round.RoundID == "" || r.Match.Round.RoundID != req.RoundID {
		r.Unlock()
		return // 過期回合的控制器狀態，靜默丟棄
	}
	conns := make([]string, 0, len(r.Players))
	if len(req.Targets) == 0 {
		for _, p := range r.Players {
			conns = append(conns, p.ConnID)
		}
	} else {
		seen := make(map[string]bool, len(r.Players))
		for _, id := range req.Targets {
			if p, ok := r.Players[id]; ok && !seen[id] {
				seen[id] = true
				conns = append(conns, p.ConnID)
			}
		}
	}
	r.Unlock()
	payload := controllerState(req.RoundID, req.State)
	for _, id := range conns {
		if cl := c.hub.client(id); cl != nil {
			cl.enqueueState(req.RoundID, req.State, payload)
		}
	}
}
