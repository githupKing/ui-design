package realtime

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/svc"

	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/zeromicro/go-zero/core/logx"
	"github.com/zeromicro/go-zero/rest"
	"github.com/zeromicro/go-zero/rest/pathvar"
)

const (
	authTimeout = 10 * time.Second
	readLimit   = 64 * 1024
	writeWait   = 10 * time.Second
	pingPeriod  = 8 * time.Second // renew idle peers before the 15 s presence lease expires
	readWait    = 90 * time.Second
)

type inbound struct {
	Type      string   `json:"type"`
	Token     string   `json:"token"`
	ClientID  string   `json:"clientId"`
	PageID    string   `json:"pageId"`
	X         float64  `json:"x"`
	Y         float64  `json:"y"`
	Active    bool     `json:"active"`
	Selection []string `json:"selection"`
	ViewX     float64  `json:"viewX,omitempty"`
	ViewY     float64  `json:"viewY,omitempty"`
	Zoom      float64  `json:"zoom,omitempty"`
}

type outbound struct {
	Type     string `json:"type"`
	Version  int64  `json:"version,omitempty"`
	Peer     *peer  `json:"peer,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}
type peer struct {
	ClientID    string   `json:"clientId"`
	UserID      string   `json:"userId"`
	DisplayName string   `json:"displayName"`
	PageID      string   `json:"pageId"`
	X           float64  `json:"x"`
	Y           float64  `json:"y"`
	Active      bool     `json:"active"`
	Selection   []string `json:"selection"`
	ViewX       float64  `json:"viewX"`
	ViewY       float64  `json:"viewY"`
	Zoom        float64  `json:"zoom,omitempty"`
}

type busPresence struct {
	Origin   string `json:"origin,omitempty"`
	Leaving  bool   `json:"leaving,omitempty"`
	File     string `json:"file"`
	Presence peer   `json:"presence"`
}

// PostgreSQL delivers notifications back to the publishing process too.
var presenceOrigin = uuid.NewString()
var presencePublisher func(string)

// SetPresencePublisher is wired by main to the PostgreSQL notification bus.
func SetPresencePublisher(publish func(string)) { presencePublisher = publish }

func publishPresence(file string, snapshot peer, leaving bool) {
	if presencePublisher == nil {
		return
	}
	message := busPresence{Origin: presenceOrigin, File: file, Presence: snapshot, Leaving: leaving}
	if encoded, err := json.Marshal(message); err == nil {
		presencePublisher(string(encoded))
	}
}

// ApplyRemotePresence receives a peer snapshot published by another instance,
// stores it locally for sync responses, and pushes it to local WebSocket clients.
func ApplyRemotePresence(svcCtx *svc.ServiceContext, payload string) {
	var message busPresence
	if err := json.Unmarshal([]byte(payload), &message); err != nil || message.Origin == presenceOrigin || message.Presence.ClientID == "" || message.Presence.UserID == "" {
		return
	}
	if _, err := uuid.Parse(message.File); err != nil || len(message.Presence.Selection) > 100 || !domain.ValidView(message.Presence.ViewX, message.Presence.ViewY, message.Presence.Zoom) {
		return
	}
	if message.Leaving {
		svcCtx.Presence.Disconnect(message.File, message.Presence.UserID, message.Presence.ClientID)
		return
	}
	value := domain.Presence{ClientID: message.Presence.ClientID, UserID: message.Presence.UserID, DisplayName: message.Presence.DisplayName, PageID: message.Presence.PageID, X: message.Presence.X, Y: message.Presence.Y, Active: message.Presence.Active, ViewX: message.Presence.ViewX, ViewY: message.Presence.ViewY, Zoom: message.Presence.Zoom, Selection: message.Presence.Selection}
	if svcCtx.Presence.Track(message.File, value) {
		broadcastPresence(message.File, message.Presence)
	}
}

type client struct {
	ws       *websocket.Conn
	send     chan any
	done     chan struct{}
	once     sync.Once
	fileID   string
	userID   string
	clientID string
}

var registry = struct {
	sync.Mutex
	files map[string]map[*client]struct{}
}{files: map[string]map[*client]struct{}{}}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	// Authentication is carried in the first frame and never in cookies, so
	// browser Origin is not an authorization boundary; the token is.
	CheckOrigin: func(*http.Request) bool { return true },
}

// Register mounts the realtime endpoint outside the generated JSON routes.
// The route deliberately has no HTTP auth middleware: browsers cannot set an
// Authorization header on WebSocket, so the first frame carries the token.
func Register(server *rest.Server, svcCtx *svc.ServiceContext) {
	server.AddRoutes([]rest.Route{{
		Method:  http.MethodGet,
		Path:    "/files/:fileId/events",
		Handler: Handler(svcCtx),
	}}, rest.WithPrefix("/api/v1"), rest.WithTimeout(time.Hour))
}

func Handler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fileID, err := uuid.Parse(pathvar.Vars(r)["fileId"])
		if err != nil {
			http.Error(w, "invalid file", http.StatusBadRequest)
			return
		}
		ws, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		ws.SetReadLimit(readLimit)
		ws.SetReadDeadline(time.Now().Add(authTimeout))
		var auth inbound
		if err := ws.ReadJSON(&auth); err != nil || auth.Type != "auth" {
			_ = ws.Close()
			return
		}
		userID, err := authenticate(svcCtx, r.Context(), auth.Token)
		if err != nil {
			logx.Errorf("realtime auth failed: %v", err)
			_ = ws.WriteJSON(outbound{Type: "error", ClientID: "AUTH_REQUIRED"})
			_ = ws.Close()
			return
		}
		file, err := svcCtx.Workbench.AccessFile(r.Context(), userID, fileID)
		if err != nil {
			_ = ws.WriteJSON(outbound{Type: "error", ClientID: "FORBIDDEN"})
			_ = ws.Close()
			return
		}
		members, err := svcCtx.Workbench.Members(r.Context(), userID, fileID)
		if err != nil {
			_ = ws.Close()
			return
		}
		display := ""
		for _, member := range members {
			if member.UserID == userID {
				display = member.DisplayName
			}
		}
		clientID := strings.TrimSpace(auth.ClientID)
		if clientID == "" || len(clientID) > 80 {
			clientID = uuid.NewString()
		}
		current := &client{ws: ws, send: make(chan any, 64), done: make(chan struct{}), fileID: fileID.String(), userID: userID.String(), clientID: clientID}
		register(current)
		defer current.close(svcCtx)
		current.send <- outbound{Type: "ready", Version: file.CurrentVersion}
		go current.writer()

		waiter, cancel := svcCtx.Realtime.Wait(fileID.String(), "ws:"+clientID)
		if waiter == nil {
			current.send <- outbound{Type: "fallback"}
			return
		}
		defer cancel()
		messages := make(chan inbound, 8)
		go func() {
			for {
				var message inbound
				ws.SetReadDeadline(time.Now().Add(readWait))
				if err := ws.ReadJSON(&message); err != nil {
					current.closeOnce()
					return
				}
				select {
				case messages <- message:
				case <-current.done:
					return
				}
			}
		}()
		ticker := time.NewTicker(pingPeriod)
		defer ticker.Stop()
		var lastRelay time.Time
		for {
			select {
			case <-r.Context().Done():
				return
			case <-current.done:
				return
			case <-waiter:
				select {
				case current.send <- outbound{Type: "changed"}:
				default:
				}
			case <-ticker.C:
				select {
				case current.send <- outbound{Type: "ping"}:
				default:
				}
			case message := <-messages:
				if message.Type != "presence" {
					continue
				}
				if len(message.PageID) > 80 || len(message.Selection) > 100 || !domain.ValidView(message.ViewX, message.ViewY, message.Zoom) || abs(message.X) > 10000000 || abs(message.Y) > 10000000 {
					continue
				}
				value := domain.Presence{ClientID: current.clientID, UserID: current.userID, DisplayName: display, PageID: message.PageID, X: message.X, Y: message.Y, Active: message.Active, ViewX: message.ViewX, ViewY: message.ViewY, Zoom: message.Zoom, Selection: message.Selection}
				if !svcCtx.Presence.Track(current.fileID, value) {
					continue
				}
				// Cursor-only movement intentionally does not wake HTTP long-polls,
				// but WebSocket peers can receive it at the client's 80 ms throttle.
				snapshot := peer{ClientID: value.ClientID, UserID: value.UserID, DisplayName: value.DisplayName, PageID: value.PageID, X: value.X, Y: value.Y, Active: value.Active, ViewX: value.ViewX, ViewY: value.ViewY, Zoom: value.Zoom, Selection: value.Selection}
				broadcastPresence(current.fileID, snapshot)
				if time.Since(lastRelay) >= 200*time.Millisecond {
					publishPresence(current.fileID, snapshot, false)
					lastRelay = time.Now()
				}
			}
		}
	}
}

func authenticate(svcCtx *svc.ServiceContext, ctx context.Context, raw string) (uuid.UUID, error) {
	claims := jwt.MapClaims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(token *jwt.Token) (any, error) {
		if token.Method.Alg() != "HS256" {
			return nil, domain.AuthRequired()
		}
		return []byte(svcCtx.Config.Auth.AccessSecret), nil
	})
	if err != nil || !token.Valid {
		logx.Errorf("realtime jwt parse failed: %v valid=%v", err, token != nil && token.Valid)
		return uuid.Nil, domain.AuthRequired()
	}
	uid, ok := claims["uid"].(string)
	if !ok || uid == "" {
		return uuid.Nil, domain.AuthRequired()
	}
	sid, _ := claims["sid"].(string)
	if err := svcCtx.Workbench.CheckSession(ctx, uid, sid); err != nil {
		logx.Errorf("realtime session check failed: %v", err)
		return uuid.Nil, err
	}
	return uuid.Parse(uid)
}

func (c *client) writer() {
	for {
		select {
		case <-c.done:
			return
		case message := <-c.send:
			c.ws.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.ws.WriteJSON(message); err != nil {
				c.closeOnce()
				return
			}
		}
	}
}
func (c *client) closeOnce() {
	c.once.Do(func() { close(c.done); _ = c.ws.Close() })
}
func (c *client) close(svcCtx *svc.ServiceContext) {
	c.closeOnce()
	if unregister(c, svcCtx.Presence) {
		publishPresence(c.fileID, peer{UserID: c.userID, ClientID: c.clientID}, true)
	}
}
func register(c *client) {
	registry.Lock()
	defer registry.Unlock()
	group := registry.files[c.fileID]
	if group == nil {
		group = map[*client]struct{}{}
		registry.files[c.fileID] = group
	}
	group[c] = struct{}{}
}
func unregister(c *client, hub *domain.PresenceHub) bool {
	registry.Lock()
	defer registry.Unlock()
	group := registry.files[c.fileID]
	if _, ok := group[c]; !ok {
		return false
	}
	delete(group, c)
	if len(group) == 0 {
		delete(registry.files, c.fileID)
	}
	// A reconnect may have registered before the previous reader exited.
	for active := range group {
		if active.userID == c.userID && active.clientID == c.clientID {
			return false
		}
	}
	hub.Disconnect(c.fileID, c.userID, c.clientID)
	return true
}
func broadcastPresence(file string, snapshot peer) {
	message := outbound{Type: "presence", Peer: &snapshot}
	registry.Lock()
	defer registry.Unlock()
	for target := range registry.files[file] {
		if target.userID == snapshot.UserID {
			continue
		}
		select {
		case target.send <- message:
		default:
		}
	}
}
func abs(value float64) float64 {
	if value < 0 {
		return -value
	}
	return value
}
