package realtimebus

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/zeromicro/go-zero/core/logx"
	"gorm.io/gorm"
)

const (
	fileChannel     = "design_file_events"
	presenceChannel = "design_presence_events"
)

// Bus fans document and presence notifications out to every API instance
// through PostgreSQL LISTEN/NOTIFY.
type Bus struct {
	dsn             string
	deliverFile     func(string)
	deliverPresence func(string)
	ctx             context.Context
	cancel          context.CancelFunc
}

func Start(dsn string, deliverFile, deliverPresence func(string)) *Bus {
	ctx, cancel := context.WithCancel(context.Background())
	bus := &Bus{dsn: dsn, deliverFile: deliverFile, deliverPresence: deliverPresence, ctx: ctx, cancel: cancel}
	go bus.listen()
	return bus
}

func (b *Bus) Close() {
	if b != nil {
		b.cancel()
	}
}

// Publish is best-effort: the local hub is already woken by the caller, and a
// transient database failure must not fail a successful save.
func (b *Bus) Publish(ctx context.Context, db *gorm.DB, fileID string) error {
	if b == nil || db == nil || fileID == "" {
		return nil
	}
	return db.WithContext(ctx).Exec("SELECT pg_notify(?, ?)", fileChannel, fileID).Error
}

// PublishPresence relays one already-throttled cursor/selection snapshot.
func (b *Bus) PublishPresence(ctx context.Context, db *gorm.DB, payload string) error {
	if b == nil || db == nil || payload == "" {
		return nil
	}
	return db.WithContext(ctx).Exec("SELECT pg_notify(?, ?)", presenceChannel, payload).Error
}

func (b *Bus) listen() {
	for {
		if b.ctx.Err() != nil {
			return
		}
		conn, err := pgx.Connect(b.ctx, b.dsn)
		if err != nil {
			logx.Errorf("realtime bus connect failed: %v", err)
			if !sleep(b.ctx, 2*time.Second) {
				return
			}
			continue
		}
		if _, err = conn.Exec(b.ctx, "LISTEN "+fileChannel+"; LISTEN "+presenceChannel); err != nil {
			_ = conn.Close(b.ctx)
			logx.Errorf("realtime bus listen failed: %v", err)
			if !sleep(b.ctx, 2*time.Second) {
				return
			}
			continue
		}
		for {
			notification, err := conn.WaitForNotification(b.ctx)
			if err != nil {
				break
			}
			switch notification.Channel {
			case fileChannel:
				if _, parseErr := uuid.Parse(notification.Payload); parseErr != nil {
					continue
				}
				if b.deliverFile != nil {
					b.deliverFile(notification.Payload)
				}
			case presenceChannel:
				if b.deliverPresence != nil {
					b.deliverPresence(notification.Payload)
				}
			}
		}
		_ = conn.Close(context.Background())
	}
}

func sleep(ctx context.Context, duration time.Duration) bool {
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
