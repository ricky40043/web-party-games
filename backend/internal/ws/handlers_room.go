package ws

import (
	"encoding/json"
	"errors"
	"log"

	"party-games/internal/match"
	"party-games/internal/room"
)

const reasonHostDisconnected = match.ReasonHostDisconnected

func decode(raw json.RawMessage, out any) error {
	if len(raw) == 0 {
		return nil
	}
	return json.Unmarshal(raw, out)
}

// errCode 把服務層錯誤轉成協定錯誤碼
func errCode(err error) string {
	switch {
	case errors.Is(err, room.ErrRoomNotFound):
		return "ROOM_NOT_FOUND"
	case errors.Is(err, room.ErrRoomFull):
		return "ROOM_FULL"
	case errors.Is(err, room.ErrNameRequired):
		return "NAME_REQUIRED"
	case errors.Is(err, room.ErrNameTaken):
		return "NAME_TAKEN"
	case errors.Is(err, room.ErrKicked):
		return "KICKED"
	case errors.Is(err, room.ErrBadToken):
		return "BAD_TOKEN"
	case errors.Is(err, room.ErrColorTaken):
		return "COLOR_TAKEN"
	case errors.Is(err, match.ErrStaleRound):
		return "STALE_ROUND"
	case errors.Is(err, match.ErrBadPhase), errors.Is(err, match.ErrFinished):
		return "BAD_PHASE"
	default:
		return "BAD_PAYLOAD"
	}
}

func (c *Client) fail(err error) { c.sendError(errCode(err), err.Error()) }

// roomCtx 取這條連線的房間並加鎖，同時確認這條連線仍是該身分的「現役」連線。
// 回傳 nil 代表已經回過錯誤。呼叫端負責 Unlock。
func (c *Client) roomCtx(needHost bool) (*room.Room, *room.Player) {
	roomID, playerID, isHost := c.identity()
	if roomID == "" {
		c.sendError("NOT_IN_ROOM", "你不在任何房間裡")
		return nil, nil
	}
	r, err := c.hub.rooms.Get(roomID)
	if err != nil {
		c.fail(err)
		return nil, nil
	}
	r.Lock()
	if isHost {
		if r.HostConnID != c.ID {
			r.Unlock()
			c.sendError("NOT_IN_ROOM", "這個分頁已被新的主畫面取代")
			return nil, nil
		}
		return r, nil
	}
	if needHost {
		r.Unlock()
		c.sendError("NOT_HOST", "只有房主可以做這個操作")
		return nil, nil
	}
	p, ok := r.Players[playerID]
	if !ok || p.ConnID != c.ID {
		r.Unlock()
		c.sendError("NOT_IN_ROOM", "你已經不在這個房間裡")
		return nil, nil
	}
	return r, p
}

func (c *Client) handleCreateRoom(raw json.RawMessage) {
	var req struct {
		HostName string `json:"hostName"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "建房參數格式錯誤")
		return
	}
	c.leaveCurrent()
	r := c.hub.rooms.Create(req.HostName)
	r.Lock()
	r.HostConnID = c.ID
	data := c.hub.withSnapshot(r, map[string]any{"roomId": r.ID, "hostToken": r.HostToken, "joinUrl": c.hub.BuildJoinURL(r.ID)})
	r.Unlock()
	c.setIdentity(r.ID, "", true)
	c.hub.attach(c, r.ID)
	log.Printf("🏠 開房 %s", r.ID)
	c.sendMessage("ROOM_CREATED", data)
}

// leaveCurrent 這條連線換房時先離開舊的群組（身分不變更，舊房的人只是看到他斷線）
func (c *Client) leaveCurrent() {
	if roomID, _, _ := c.identity(); roomID != "" {
		c.hub.detach(c, roomID)
		c.clearIdentity()
	}
}

// joinedAlready 這條連線已經是這間房的玩家時，回傳與首次加入相同的身分；否則回傳 nil。
// 手機等不到第一份回覆會在同一條連線重送 JOIN_ROOM，不能因此多占一席或丟掉原本的身分。
// 身分只看連線本身的綁定，不看 payload。
func (c *Client) joinedAlready(r *room.Room) []byte {
	roomID, playerID, isHost := c.identity()
	if isHost || playerID == "" || roomID != r.ID {
		return nil
	}
	r.Lock()
	defer r.Unlock()
	p, ok := r.Players[playerID]
	if !ok || p.ConnID != c.ID {
		return nil
	}
	r.Touch()
	return encode("JOIN_SUCCESS", c.hub.withSnapshot(r, map[string]any{"roomId": r.ID, "playerId": p.ID, "playerToken": p.Token}))
}

func (c *Client) handleJoinRoom(raw json.RawMessage) {
	var req struct {
		RoomID     string `json:"roomId"`
		PlayerName string `json:"playerName"`
		Character  string `json:"character"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "加入參數格式錯誤")
		return
	}
	r, err := c.hub.rooms.Get(req.RoomID)
	if err != nil {
		c.fail(err)
		return
	}
	if payload := c.joinedAlready(r); payload != nil {
		c.enqueue(payload, false)
		return
	}
	c.leaveCurrent()
	ob := &outbox{}
	r.Lock()
	p, err := c.hub.rooms.AddPlayerWithCharacter(r, req.PlayerName, c.ID, req.Character)
	if err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	r.BeginLobbyEntry(p, c.hub.now())
	reply := map[string]any{"roomId": r.ID, "playerId": p.ID, "playerToken": p.Token}
	ob.toRoom(r.ID, "ROOM_UPDATED", c.hub.withSnapshot(r, nil))
	ob.toConn(r.HostConnID, "PLAYER_CONNECTION", map[string]any{"playerId": p.ID, "connected": true}, false)
	r.Unlock()

	c.setIdentity(r.ID, p.ID, false)
	c.hub.attach(c, r.ID)
	c.sendJoined(r, "JOIN_SUCCESS", reply)
	c.hub.flush(ob)
}

// sendJoined 回覆加入／接回成功。快照在連線掛進房間「之後」才組：
// 遊戲進行中加入時，掛進來之前剛好換階段的廣播不會漏掉。
// 快照裡有回合的指標，必須在鎖內序列化完，否則會和計時器換階段互相競爭。
func (c *Client) sendJoined(r *room.Room, typ string, reply map[string]any) {
	r.Lock()
	payload := encode(typ, c.hub.withSnapshot(r, reply))
	r.Unlock()
	c.enqueue(payload, false)
}

func (c *Client) handleCheckRoom(raw json.RawMessage) {
	var req struct {
		RoomID   string `json:"roomId"`
		PlayerID string `json:"playerId"`
	}
	_ = decode(raw, &req)
	r, err := c.hub.rooms.Get(req.RoomID)
	if err != nil {
		c.sendMessage("ROOM_STATUS", map[string]any{"exists": false, "roomId": req.RoomID})
		return
	}
	r.Lock()
	_, exists := r.Players[req.PlayerID]
	kicked := r.Kicked[req.PlayerID]
	status := r.Status
	r.Unlock()
	c.sendMessage("ROOM_STATUS", map[string]any{
		"exists": true, "roomId": r.ID, "status": status, "playerExists": exists, "kicked": kicked,
	})
}

func (c *Client) handleRejoinRoom(raw json.RawMessage) {
	var req struct {
		RoomID      string `json:"roomId"`
		PlayerID    string `json:"playerId"`
		PlayerToken string `json:"playerToken"`
		HostToken   string `json:"hostToken"`
		// LiveRoundID 主畫面手上還活著的遊戲回合（只是網路斷了一下、頁面沒重整）
		LiveRoundID string `json:"liveRoundId"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "重連參數格式錯誤")
		return
	}
	r, err := c.hub.rooms.Get(req.RoomID)
	if err != nil {
		c.fail(err)
		return
	}

	ob := &outbox{}
	r.Lock()
	if req.HostToken != "" {
		if req.HostToken != r.HostToken {
			r.Unlock()
			c.sendError("BAD_TOKEN", "房主身分驗證失敗")
			return
		}
		old := r.HostConnID
		r.HostConnID = c.ID
		r.HostConnected = true
		c.hub.recoverHostRound(r, req.LiveRoundID, ob)
		reply := map[string]any{"role": "host", "hostToken": r.HostToken, "joinUrl": c.hub.BuildJoinURL(r.ID)}
		ob.toRoom(r.ID, "HOST_CONNECTION", map[string]any{"connected": true})
		r.Touch()
		r.Unlock()

		c.hub.replaceConn(old, c.ID)
		c.leaveCurrent()
		c.setIdentity(r.ID, "", true)
		c.hub.attach(c, r.ID)
		c.sendJoined(r, "REJOIN_SUCCESS", reply)
		c.hub.flush(ob)
		return
	}

	p, err := r.Authenticate(req.PlayerID, req.PlayerToken)
	if err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	old := p.ConnID
	p.ConnID = c.ID
	p.Connected = true
	r.ReplaceHiddenCharacter(p)
	r.Touch()
	reply := map[string]any{"role": "player", "playerId": p.ID}
	ob.toRoom(r.ID, "ROOM_UPDATED", c.hub.withSnapshot(r, nil))
	ob.toConn(r.HostConnID, "PLAYER_CONNECTION", map[string]any{"playerId": p.ID, "connected": true}, false)
	r.Unlock()

	c.hub.replaceConn(old, c.ID)
	c.leaveCurrent()
	c.setIdentity(r.ID, p.ID, false)
	c.hub.attach(c, r.ID)
	c.sendJoined(r, "REJOIN_SUCCESS", reply)
	c.hub.flush(ob)
}

func (c *Client) handleLeaveRoom() {
	roomID, playerID, isHost := c.identity()
	if roomID == "" {
		return
	}
	r, err := c.hub.rooms.Get(roomID)
	if err != nil {
		c.clearIdentity()
		return
	}
	if isHost {
		r.Lock()
		current := r.HostConnID == c.ID
		r.Unlock()
		if current {
			c.hub.closeRoom(r, "房主已關閉房間")
		}
		return
	}
	ob := &outbox{}
	r.Lock()
	if p, ok := r.Players[playerID]; ok && p.ConnID == c.ID {
		r.Remove(playerID)
		ob.toRoom(r.ID, "ROOM_UPDATED", c.hub.withSnapshot(r, nil))
		ob.toConn(r.HostConnID, "PLAYER_CONNECTION", map[string]any{"playerId": playerID, "connected": false, "left": true}, false)
	}
	r.Unlock()
	c.hub.detach(c, roomID)
	c.clearIdentity()
	c.hub.flush(ob)
}

func (c *Client) handleSetAppearance(raw json.RawMessage) {
	var req struct {
		Color             string  `json:"color"`
		Character         string  `json:"character"`
		AppearanceVersion *uint64 `json:"appearanceVersion"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "參數格式錯誤")
		return
	}
	r, p := c.roomCtx(false)
	if r == nil {
		return
	}
	if p == nil {
		r.Unlock()
		c.sendError("NOT_PLAYER", "房主沒有角色")
		return
	}
	if err := r.ConfirmLobbyAppearance(p.ID, req.Color, req.Character, req.AppearanceVersion, c.hub.now()); err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	c.broadcastRoomUpdated(r)
}

func (c *Client) handleSetReady(raw json.RawMessage) {
	var req struct {
		Ready bool `json:"ready"`
	}
	_ = decode(raw, &req)
	r, p := c.roomCtx(false)
	if r == nil {
		return
	}
	if p == nil {
		r.Unlock()
		return
	}
	p.Ready = req.Ready
	r.Touch()
	c.broadcastRoomUpdated(r)
}

func (c *Client) handleRename(raw json.RawMessage) {
	var req struct {
		Name string `json:"name"`
	}
	_ = decode(raw, &req)
	r, p := c.roomCtx(false)
	if r == nil {
		return
	}
	if p == nil || r.Status == room.StatusPlaying {
		r.Unlock()
		c.sendError("BAD_PHASE", "遊戲進行中不能改名")
		return
	}
	if err := r.Rename(p.ID, req.Name); err != nil {
		r.Unlock()
		c.fail(err)
		return
	}
	c.broadcastRoomUpdated(r)
}

func (c *Client) handleKick(raw json.RawMessage) {
	var req struct {
		PlayerID string `json:"playerId"`
	}
	_ = decode(raw, &req)
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	connID, ok := r.Kick(req.PlayerID)
	if !ok {
		r.Unlock()
		c.sendError("BAD_PAYLOAD", "找不到這位玩家")
		return
	}
	hostConn := r.HostConnID
	roomID := r.ID
	ob := &outbox{}
	ob.toRoom(r.ID, "ROOM_UPDATED", c.hub.withSnapshot(r, nil))
	ob.toConn(hostConn, "PLAYER_CONNECTION", map[string]any{"playerId": req.PlayerID, "connected": false, "left": true}, false)
	r.Unlock()

	if kicked := c.hub.client(connID); kicked != nil {
		kicked.clearIdentity()
		c.hub.detach(kicked, roomID)
		kicked.sendMessage("KICKED", map[string]any{"roomId": roomID})
	}
	c.hub.flush(ob)
}

func (c *Client) handleUpdateSettings(raw json.RawMessage) {
	var req struct {
		SelectionMode   *string   `json:"selectionMode"`
		Playlist        *[]string `json:"playlist"`
		Rounds          *int      `json:"rounds"`
		Practice        *bool     `json:"practice"`
		Intro           *bool     `json:"intro"`
		RequireNickname *bool     `json:"requireNickname"`
		LobbyVenue      *string   `json:"lobbyVenue"`
	}
	if err := decode(raw, &req); err != nil {
		c.sendError("BAD_PAYLOAD", "設定格式錯誤")
		return
	}
	r, _ := c.roomCtx(true)
	if r == nil {
		return
	}
	if r.Status == room.StatusPlaying {
		r.Unlock()
		c.sendError("BAD_PHASE", "比賽進行中不能改設定")
		return
	}
	s := &r.Settings
	if req.SelectionMode != nil && (*req.SelectionMode == "custom" || *req.SelectionMode == "random") {
		s.SelectionMode = *req.SelectionMode
	}
	if req.Playlist != nil {
		list := make([]string, 0, len(*req.Playlist))
		for _, id := range *req.Playlist {
			if c.hub.catalog.CanSelect(id) && len(list) < 50 {
				list = append(list, id)
			}
		}
		s.Playlist = list
	}
	if req.Rounds != nil && *req.Rounds >= 1 && *req.Rounds <= 50 {
		s.Rounds = *req.Rounds
	}
	if req.Practice != nil {
		s.Practice = *req.Practice
	}
	if req.Intro != nil {
		s.Intro = *req.Intro
	}
	if req.RequireNickname != nil {
		s.RequireNickname = *req.RequireNickname
	}
	if req.LobbyVenue != nil && room.ValidLobbyVenue(*req.LobbyVenue) {
		s.LobbyVenue = *req.LobbyVenue
	}
	r.Touch()
	c.broadcastRoomUpdated(r)
}

// broadcastRoomUpdated 在鎖內組 snapshot、解鎖後廣播。呼叫前必須持有 r 的鎖，函式會負責解鎖。
func (c *Client) broadcastRoomUpdated(r *room.Room) {
	ob := &outbox{}
	ob.toRoom(r.ID, "ROOM_UPDATED", c.hub.withSnapshot(r, nil))
	r.Unlock()
	c.hub.flush(ob)
}
