package model

import (
	"context"
	"database/sql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"time"
)

type Postgres struct {
	DB   *gorm.DB
	pool *sql.DB
}

func OpenPostgres(dsn string, maxOpen, maxIdle int) (*Postgres, error) {
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{DisableAutomaticPing: true, TranslateError: true, Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		return nil, err
	}
	pool, err := db.DB()
	if err != nil {
		return nil, err
	}
	pool.SetMaxOpenConns(maxOpen)
	pool.SetMaxIdleConns(maxIdle)
	pool.SetConnMaxLifetime(30 * time.Minute)
	pool.SetConnMaxIdleTime(5 * time.Minute)
	return &Postgres{DB: db, pool: pool}, nil
}
func (p *Postgres) Ready(ctx context.Context) error {
	if err := p.pool.PingContext(ctx); err != nil {
		return err
	}
	// Connectivity alone does not prove the initial migration was applied.
	var present bool
	err := p.DB.WithContext(ctx).Raw("SELECT to_regclass('file_share_releases') IS NOT NULL AND to_regclass('library_releases') IS NOT NULL AND to_regclass('team_fonts') IS NOT NULL AND to_regclass('test_subscriptions') IS NOT NULL AND to_regclass('operations_snapshots') IS NOT NULL AND to_regclass('operations_alerts') IS NOT NULL AND to_regclass('operations_backup_jobs') IS NOT NULL AND to_regclass('operations_backup_policies') IS NOT NULL AND to_regclass('subscription_baselines') IS NOT NULL AND to_regclass('subscription_grants') IS NOT NULL AND to_regclass('billing_job_runs') IS NOT NULL AND to_regclass('billing_jobs') IS NOT NULL AND to_regclass('payment_refunds') IS NOT NULL AND to_regclass('team_transfers') IS NOT NULL AND to_regclass('order_resolutions') IS NOT NULL AND to_regclass('sms_challenges') IS NOT NULL AND to_regclass('teams') IS NOT NULL AND to_regclass('team_members') IS NOT NULL AND to_regclass('account_subscriptions') IS NOT NULL AND to_regclass('payment_orders') IS NOT NULL AND to_regclass('auth_sessions') IS NOT NULL AND to_regclass('comment_threads') IS NOT NULL AND to_regclass('file_comments') IS NOT NULL AND to_regclass('comment_notifications') IS NOT NULL AND to_regclass('file_versions') IS NOT NULL AND to_regclass('design_folders') IS NOT NULL AND to_regclass('file_members') IS NOT NULL AND to_regclass('file_operations') IS NOT NULL AND to_regclass('design_files') IS NOT NULL AND to_regclass('app_users') IS NOT NULL AND to_regclass('file_assets') IS NOT NULL AND to_regclass('file_save_requests') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'design_files' AND column_name = 'create_request_name')").Scan(&present).Error
	if err != nil {
		return err
	}
	if !present {
		return sql.ErrNoRows
	}
	return nil
}
func (p *Postgres) Close() error { return p.pool.Close() }
