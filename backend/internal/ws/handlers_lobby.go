package ws

import "encoding/json"

func (c *Client) handleLobbyInput(raw json.RawMessage) {
	var req struct {
		Action string   `json:"action"`
		X      *float64 `json:"x"`
		Z      *float64 `json:"z"`
	}
	if decode(raw, &req) != nil {
		return
	}
	x, z := 0.0, 0.0
	if req.Action == "move" {
		if req.X == nil || req.Z == nil {
			return
		}
		x, z = *req.X, *req.Z
	}
	r, p := c.roomCtx(false)
	if r == nil {
		return
	}
	if !r.LobbyInput(p, req.Action, x, z, c.hub.now()) {
		r.Unlock()
		return
	}
	ob := &outbox{}
	ob.toRoom(r.ID, "LOBBY_STATE", map[string]any{"roomId": r.ID, "lobby": r.LobbyState()})
	r.Unlock()
	c.hub.flush(ob)
}
