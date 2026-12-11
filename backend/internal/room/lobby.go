package room

import (
	"fmt"
	"math"
	"time"
)

const (
	LobbyLimit         = 7.0
	LobbyRange         = 1.85
	LobbySpeed         = 3.6
	LobbyEntryDuration = 3400 * time.Millisecond
	LobbyCooldown      = 750 * time.Millisecond
)

type LobbyPose struct {
	X                 float64 `json:"x"`
	Z                 float64 `json:"z"`
	Facing            float64 `json:"facing"`
	Slot              int     `json:"slot"`
	EntryAt           int64   `json:"entryAt"`
	EntryEnd          int64   `json:"entryEnd"`
	AppearanceVersion uint64  `json:"appearanceVersion"`
	MoveUntil         int64   `json:"moveUntil"`
	Action            string  `json:"action"`
	ActionUntil       int64   `json:"actionUntil"`
	HitUntil          int64   `json:"hitUntil"`
	HeldProp          string  `json:"heldProp,omitempty"`
	HeldAmmo          int     `json:"heldAmmo,omitempty"`

	lastMove   int64
	lastAction int64
}

type LobbyProp struct {
	ID        string  `json:"id"`
	Kind      string  `json:"kind"`
	X         float64 `json:"x"`
	Z         float64 `json:"z"`
	RespawnAt int64   `json:"respawnAt,omitempty"`
}

type LobbyProjectile struct {
	ID          string  `json:"id"`
	Kind        string  `json:"kind"`
	FromID      string  `json:"fromId"`
	StartX      float64 `json:"startX"`
	StartZ      float64 `json:"startZ"`
	EndX        float64 `json:"endX"`
	EndZ        float64 `json:"endZ"`
	LaunchedAt  int64   `json:"launchedAt"`
	LandAt      int64   `json:"landAt"`
	HitPlayerID string  `json:"hitPlayerId,omitempty"`
}

type LobbySnapshot struct {
	Revision    uint64               `json:"revision"`
	Poses       map[string]LobbyPose `json:"poses"`
	Props       []LobbyProp          `json:"props,omitempty"`
	Projectiles []LobbyProjectile    `json:"projectiles,omitempty"`
}

var lobbyPropKinds = []string{"bomb", "shuriken", "pie", "snowball", "hammer"}

func (r *Room) ensureLobbyProps(now int64) {
	if len(r.LobbyProps) == 0 {
		spots := [][3]any{
			{"prop-1", "bomb", [2]float64{-4.8, -3.8}},
			{"prop-2", "shuriken", [2]float64{4.8, -3.8}},
			{"prop-3", "pie", [2]float64{-4.8, 3.8}},
			{"prop-4", "snowball", [2]float64{4.8, 3.8}},
			{"prop-5", "hammer", [2]float64{0, -4.6}},
		}
		r.LobbyProps = make([]LobbyProp, len(spots))
		for i, sp := range spots {
			pos := sp[2].([2]float64)
			r.LobbyProps[i] = LobbyProp{
				ID:   sp[0].(string),
				Kind: sp[1].(string),
				X:    pos[0],
				Z:    pos[1],
			}
		}
	}
	for i := range r.LobbyProps {
		if r.LobbyProps[i].RespawnAt > 0 && now >= r.LobbyProps[i].RespawnAt {
			r.LobbyProps[i].RespawnAt = 0
			r.LobbyPropSeq++
			r.LobbyProps[i].Kind = lobbyPropKinds[int(r.LobbyPropSeq)%len(lobbyPropKinds)]
		}
	}
	if len(r.LobbyProjectiles) > 0 {
		kept := r.LobbyProjectiles[:0]
		for _, pr := range r.LobbyProjectiles {
			if now < pr.LandAt+900 {
				kept = append(kept, pr)
			}
		}
		r.LobbyProjectiles = kept
	}
}

// Lobby state is owned by the room mutex. Client coordinates are never trusted.
func (r *Room) InitLobbyPose(p *Player, now time.Time) {
	used := [8]bool{}
	for _, other := range r.Players {
		if other.Lobby.Slot >= 0 && other.Lobby.Slot < len(used) {
			used[other.Lobby.Slot] = true
		}
	}
	slot := 0
	for i, taken := range used {
		if !taken {
			slot = i
			break
		}
	}
	positions := [8][2]float64{{-3, 0}, {3, 0}, {-3, -4}, {3, -4}, {-3, 4}, {3, 4}, {0, -5}, {0, 5}}
	p.Lobby = LobbyPose{X: positions[slot][0], Z: positions[slot][1], Slot: slot}
	for i := 0; i < 16; i++ {
		free := true
		for _, other := range r.Players {
			if math.Hypot(other.Lobby.X-p.Lobby.X, other.Lobby.Z-p.Lobby.Z) < 1.2 {
				free = false
				break
			}
		}
		if free {
			break
		}
		a := float64(i) * math.Pi / 8
		p.Lobby.X = clampLobby(positions[slot][0] + 2*math.Cos(a))
		p.Lobby.Z = clampLobby(positions[slot][1] + 2*math.Sin(a))
	}
	r.BeginLobbyEntry(p, now)
}

func (r *Room) BeginLobbyEntry(p *Player, now time.Time) {
	t := now.UnixMilli()
	if r.Status == StatusLobby {
		p.Lobby.EntryAt = t + int64(p.Lobby.Slot%4)*100
		p.Lobby.EntryEnd = p.Lobby.EntryAt + LobbyEntryDuration.Milliseconds()
	} else {
		p.Lobby.EntryAt = 0
		p.Lobby.EntryEnd = 0
	}
	r.LobbyRevision++
}

func (r *Room) LobbyState() LobbySnapshot {
	r.ensureLobbyProps(time.Now().UnixMilli())
	poses := make(map[string]LobbyPose, len(r.Players))
	for id, p := range r.Players {
		poses[id] = p.Lobby
	}
	props := make([]LobbyProp, len(r.LobbyProps))
	copy(props, r.LobbyProps)
	projs := make([]LobbyProjectile, len(r.LobbyProjectiles))
	copy(projs, r.LobbyProjectiles)
	return LobbySnapshot{
		Revision:    r.LobbyRevision,
		Poses:       poses,
		Props:       props,
		Projectiles: projs,
	}
}

func clampLobby(v float64) float64 { return math.Max(-LobbyLimit, math.Min(LobbyLimit, v)) }

// LobbyInput validates phase, identity, rate, speed, reach and cooldown.
func (r *Room) LobbyInput(p *Player, action string, x, z float64, now time.Time) bool {
	if r.Status != StatusLobby || p == nil || !p.Connected || r.Players[p.ID] != p {
		return false
	}
	t := now.UnixMilli()
	q := &p.Lobby
	if action == "skip" {
		if t >= q.EntryEnd {
			return false
		}
		q.EntryAt, q.EntryEnd = 0, 0
		r.LobbyRevision++
		return true
	}
	if t < q.EntryEnd || t < q.HitUntil {
		return false
	}
	switch action {
	case "move":
		if math.IsNaN(x) || math.IsNaN(z) || math.IsInf(x, 0) || math.IsInf(z, 0) || math.Abs(x) > 1 || math.Abs(z) > 1 {
			return false
		}
		n := math.Hypot(x, z)
		if n < .05 {
			// A release may arrive immediately after a sampled move. Stop
			// without consuming or relaxing the movement rate limit.
			if q.MoveUntil <= t {
				return false
			}
			q.MoveUntil = t
			break
		}
		if q.lastMove != 0 && t-q.lastMove < 45 {
			return false
		}
		dt := .05
		if q.lastMove != 0 {
			dt = math.Min(.08, float64(t-q.lastMove)/1000)
		}
		q.lastMove = t
		x, z = x/math.Max(1, n), z/math.Max(1, n)
		q.X, q.Z = clampLobby(q.X+x*LobbySpeed*dt), clampLobby(q.Z+z*LobbySpeed*dt)
		q.Facing = math.Atan2(x, z)
		q.MoveUntil = t + 140
		if q.Action == "dance" {
			q.Action = ""
			q.ActionUntil = 0
		}
	case "highfive":
		target, distance, _ := r.lobbyHighfive(p, t)
		if target == nil {
			return false
		}
		peer := &target.Lobby
		q.lastAction, peer.lastAction = t, t
		q.Action, peer.Action = "highfive", "highfive"
		q.ActionUntil, peer.ActionUntil = t+650, t+650
		if distance > .001 {
			dx, dz := peer.X-q.X, peer.Z-q.Z
			q.Facing = math.Atan2(dx, dz)
			peer.Facing = math.Atan2(-dx, -dz)
		}
	case "slap", "wave":
		if action == "slap" && p.Character == SunshineCharacter {
			return false
		}
		if q.lastAction != 0 && t-q.lastAction < LobbyCooldown.Milliseconds() {
			return false
		}
		q.lastAction = t
		q.Action, q.ActionUntil = action, t+430
		if action == "slap" {
			target, best := r.nearestLobbyPlayer(p, t, false)
			if target != nil {
				dx, dz := target.Lobby.X-q.X, target.Lobby.Z-q.Z
				if best < .001 {
					dx, dz, best = math.Sin(q.Facing), math.Cos(q.Facing), 1
				}
				q.Facing = math.Atan2(dx, dz)
				target.Lobby.X = clampLobby(target.Lobby.X + dx/best*.55)
				target.Lobby.Z = clampLobby(target.Lobby.Z + dz/best*.55)
				target.Lobby.HitUntil = t + 350
				target.Lobby.MoveUntil = t
			}
		}
	case "dance":
		if q.lastAction != 0 && t-q.lastAction < 400 {
			return false
		}
		q.lastAction = t
		q.Action, q.ActionUntil = "dance", t+5500
	case "prop":
		r.ensureLobbyProps(t)
		if q.HeldProp == "" {
			bestIdx := -1
			bestDist := 2.6
			for i, prop := range r.LobbyProps {
				if prop.RespawnAt > t {
					continue
				}
				d := math.Hypot(prop.X-q.X, prop.Z-q.Z)
				if d < bestDist {
					bestDist = d
					bestIdx = i
				}
			}
			if bestIdx < 0 {
				return false
			}
			q.HeldProp = r.LobbyProps[bestIdx].Kind
			switch q.HeldProp {
			case "hammer":
				q.HeldAmmo = 5 // rifle: 5 shots
			case "snowball":
				q.HeldAmmo = 4 // saber: 4 melee slashes
			case "pie":
				q.HeldAmmo = 3 // war hammer: 3 heavy slams
			case "shuriken":
				q.HeldAmmo = 3 // kunai: 3 straight throws
			default:
				q.HeldAmmo = 1 // grenade: 1 throw
			}
			r.LobbyProps[bestIdx].RespawnAt = t + 4500
			q.Action, q.ActionUntil = "pickup", t+320
			q.lastAction = t
		} else {
			kind := q.HeldProp
			cooldown := int64(380)
			if kind == "hammer" {
				cooldown = 240
			} else if kind == "shuriken" {
				cooldown = 280
			}
			if q.lastAction != 0 && t-q.lastAction < cooldown {
				return false
			}

			q.HeldAmmo--
			if q.HeldAmmo <= 0 {
				q.HeldProp = ""
				q.HeldAmmo = 0
			}
			q.lastAction = t

			findNearest := func(maxDist float64) (*Player, float64) {
				var target *Player
				best := maxDist
				for _, other := range r.Players {
					pose := &other.Lobby
					if other == p || !other.Connected || pose.EntryEnd > t || other.Character == SunshineCharacter {
						continue
					}
					d := math.Hypot(pose.X-q.X, pose.Z-q.Z)
					if d < best {
						best = d
						target = other
					}
				}
				return target, best
			}

			r.LobbyPropSeq++
			projID := fmt.Sprintf("proj-%d", r.LobbyPropSeq)

			switch kind {
			case "snowball": // Saber: close-range melee slash
				q.Action, q.ActionUntil = "slash", t+440
				target, dist := findNearest(3.0)
				hitID := ""
				if target != nil {
					dx, dz := target.Lobby.X-q.X, target.Lobby.Z-q.Z
					if dist < .001 {
						dx, dz, dist = math.Sin(q.Facing), math.Cos(q.Facing), 1
					}
					q.Facing = math.Atan2(dx, dz)
					hitID = target.ID
					target.Lobby.X = clampLobby(target.Lobby.X + dx/dist*1.1)
					target.Lobby.Z = clampLobby(target.Lobby.Z + dz/dist*1.1)
					target.Lobby.HitUntil = t + 450
					target.Lobby.MoveUntil = t
				}
				r.LobbyProjectiles = append(r.LobbyProjectiles, LobbyProjectile{
					ID:          projID,
					Kind:        "slash",
					FromID:      p.ID,
					StartX:      q.X,
					StartZ:      q.Z,
					EndX:        q.X + math.Sin(q.Facing)*2.0,
					EndZ:        q.Z + math.Cos(q.Facing)*2.0,
					LaunchedAt:  t,
					LandAt:      t + 480,
					HitPlayerID: hitID,
				})

			case "pie": // War Hammer: heavy ground slam AoE
				q.Action, q.ActionUntil = "slam", t+440
				slamX := clampLobby(q.X + math.Sin(q.Facing)*1.3)
				slamZ := clampLobby(q.Z + math.Cos(q.Facing)*1.3)
				hitID := ""
				for _, other := range r.Players {
					pose := &other.Lobby
					if other == p || !other.Connected || pose.EntryEnd > t || other.Character == SunshineCharacter {
						continue
					}
					dx, dz := pose.X-slamX, pose.Z-slamZ
					d := math.Hypot(dx, dz)
					if d <= 3.3 {
						if d < .001 {
							dx, dz, d = math.Sin(q.Facing), math.Cos(q.Facing), 1
						}
						hitID = other.ID
						pose.X = clampLobby(pose.X + dx/d*1.45)
						pose.Z = clampLobby(pose.Z + dz/d*1.45)
						pose.HitUntil = t + 580
						pose.MoveUntil = t
					}
				}
				r.LobbyProjectiles = append(r.LobbyProjectiles, LobbyProjectile{
					ID:          projID,
					Kind:        "slam",
					FromID:      p.ID,
					StartX:      q.X,
					StartZ:      q.Z,
					EndX:        slamX,
					EndZ:        slamZ,
					LaunchedAt:  t,
					LandAt:      t + 340,
					HitPlayerID: hitID,
				})

			case "shuriken": // Kunai: fast straight-line dart shot
				q.Action, q.ActionUntil = "throw_kunai", t+360
				target, dist := findNearest(12.0)
				var endX, endZ float64
				hitID := ""
				if target != nil {
					dx, dz := target.Lobby.X-q.X, target.Lobby.Z-q.Z
					if dist < .001 {
						dx, dz, dist = math.Sin(q.Facing), math.Cos(q.Facing), 1
					}
					q.Facing = math.Atan2(dx, dz)
					endX, endZ = target.Lobby.X, target.Lobby.Z
					hitID = target.ID
					target.Lobby.X = clampLobby(target.Lobby.X + dx/dist*0.75)
					target.Lobby.Z = clampLobby(target.Lobby.Z + dz/dist*0.75)
					target.Lobby.HitUntil = t + 420
					target.Lobby.MoveUntil = t
				} else {
					endX = clampLobby(q.X + math.Sin(q.Facing)*8.8)
					endZ = clampLobby(q.Z + math.Cos(q.Facing)*8.8)
				}
				r.LobbyProjectiles = append(r.LobbyProjectiles, LobbyProjectile{
					ID:          projID,
					Kind:        "kunai",
					FromID:      p.ID,
					StartX:      q.X,
					StartZ:      q.Z,
					EndX:        endX,
					EndZ:        endZ,
					LaunchedAt:  t,
					LandAt:      t + 360,
					HitPlayerID: hitID,
				})

			case "hammer": // AKMN Rifle: fast straight-line bullet shot + muzzle flash
				q.Action, q.ActionUntil = "shoot", t+240
				target, dist := findNearest(12.0)
				var endX, endZ float64
				hitID := ""
				if target != nil {
					dx, dz := target.Lobby.X-q.X, target.Lobby.Z-q.Z
					if dist < .001 {
						dx, dz, dist = math.Sin(q.Facing), math.Cos(q.Facing), 1
					}
					q.Facing = math.Atan2(dx, dz)
					endX, endZ = target.Lobby.X, target.Lobby.Z
					hitID = target.ID
					target.Lobby.X = clampLobby(target.Lobby.X + dx/dist*0.65)
					target.Lobby.Z = clampLobby(target.Lobby.Z + dz/dist*0.65)
					target.Lobby.HitUntil = t + 400
					target.Lobby.MoveUntil = t
				} else {
					endX = clampLobby(q.X + math.Sin(q.Facing)*11.0)
					endZ = clampLobby(q.Z + math.Cos(q.Facing)*11.0)
				}
				r.LobbyProjectiles = append(r.LobbyProjectiles, LobbyProjectile{
					ID:          projID,
					Kind:        "bullet",
					FromID:      p.ID,
					StartX:      q.X,
					StartZ:      q.Z,
					EndX:        endX,
					EndZ:        endZ,
					LaunchedAt:  t,
					LandAt:      t + 280,
					HitPlayerID: hitID,
				})

			default: // Stick Grenade: parabolic lob + AoE explosion
				q.Action, q.ActionUntil = "throw_grenade", t+450
				target, dist := findNearest(12.0)
				var endX, endZ float64
				hitID := ""
				if target != nil {
					dx, dz := target.Lobby.X-q.X, target.Lobby.Z-q.Z
					if dist < .001 {
						dx, dz, dist = math.Sin(q.Facing), math.Cos(q.Facing), 1
					}
					q.Facing = math.Atan2(dx, dz)
					endX, endZ = target.Lobby.X, target.Lobby.Z
				} else {
					endX = clampLobby(q.X + math.Sin(q.Facing)*6.0)
					endZ = clampLobby(q.Z + math.Cos(q.Facing)*6.0)
				}
				for _, other := range r.Players {
					pose := &other.Lobby
					if other == p || !other.Connected || pose.EntryEnd > t || other.Character == SunshineCharacter {
						continue
					}
					dx, dz := pose.X-endX, pose.Z-endZ
					d := math.Hypot(dx, dz)
					if d <= 3.0 {
						if d < .001 {
							dx, dz, d = math.Sin(q.Facing), math.Cos(q.Facing), 1
						}
						hitID = other.ID
						pose.X = clampLobby(pose.X + dx/d*1.55)
						pose.Z = clampLobby(pose.Z + dz/d*1.55)
						pose.HitUntil = t + 600
						pose.MoveUntil = t
					}
				}
				r.LobbyProjectiles = append(r.LobbyProjectiles, LobbyProjectile{
					ID:          projID,
					Kind:        "grenade",
					FromID:      p.ID,
					StartX:      q.X,
					StartZ:      q.Z,
					EndX:        endX,
					EndZ:        endZ,
					LaunchedAt:  t,
					LandAt:      t + 580,
					HitPlayerID: hitID,
				})
			}
		}
	default:
		return false
	}
	r.LobbyRevision++
	r.Touch()
	return true
}

func (r *Room) nearestLobbyPlayer(p *Player, now int64, forHighfive bool) (*Player, float64) {
	var target *Player
	best := LobbyRange
	for _, other := range r.Players {
		pose := &other.Lobby
		if other == p || !other.Connected || pose.EntryEnd > now {
			continue
		}
		if !forHighfive && other.Character == SunshineCharacter {
			continue
		}
		if forHighfive && (pose.HitUntil > now || pose.ActionUntil > now || (pose.lastAction != 0 && now-pose.lastAction < LobbyCooldown.Milliseconds())) {
			continue
		}
		distance := math.Hypot(pose.X-p.Lobby.X, pose.Z-p.Lobby.Z)
		if distance < best || (distance == best && target != nil && other.ID < target.ID) {
			target, best = other, distance
		}
	}
	return target, best
}

// LobbyHighfiveRejection is used while holding the room lock for a declined attempt.
func (r *Room) LobbyHighfiveRejection(p *Player, now time.Time) string {
	_, _, reason := r.lobbyHighfive(p, now.UnixMilli())
	return reason
}

func (r *Room) lobbyHighfive(p *Player, now int64) (*Player, float64, string) {
	if r.Status != StatusLobby || p == nil || !p.Connected || r.Players[p.ID] != p ||
		p.Lobby.EntryEnd > now || p.Lobby.HitUntil > now {
		return nil, 0, "unavailable"
	}
	if p.Lobby.lastAction != 0 && now-p.Lobby.lastAction < LobbyCooldown.Milliseconds() {
		return nil, 0, "cooldown"
	}
	if target, distance := r.nearestLobbyPlayer(p, now, true); target != nil {
		return target, distance, "success"
	}
	if target, _ := r.nearestLobbyPlayer(p, now, false); target != nil {
		return nil, 0, "busy"
	}
	return nil, 0, "out_of_range"
}
