package model

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"os"
	"strings"
	"testing"
	"time"
)

type stageProfile struct{ total map[string]time.Duration }

func (p *stageProfile) LogMode(logger.LogLevel) logger.Interface      { return p }
func (p *stageProfile) Info(context.Context, string, ...interface{})  {}
func (p *stageProfile) Warn(context.Context, string, ...interface{})  {}
func (p *stageProfile) Error(context.Context, string, ...interface{}) {}
func (p *stageProfile) Trace(_ context.Context, start time.Time, fc func() (string, int64), _ error) {
	sql, _ := fc()
	key := "other_sql"
	if strings.HasPrefix(sql, "UPDATE \"design_files\"") {
		key = "update_jsonb"
	}
	if strings.HasPrefix(sql, "INSERT INTO file_versions") {
		key = "copy_snapshot"
	}
	p.total[key] += time.Since(start)
}
func TestLiveOperationProfileIntegration(t *testing.T) {
	path := os.Getenv("DESIGN_BENCH_SCENE")
	if path == "" {
		t.Skip("set DESIGN_BENCH_SCENE for isolated profiling")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	r, users := depthDB(t)
	v, err := domain.NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err = json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	var id string
	var x float64
	for key, n := range doc["nodes"].(map[string]any) {
		if n.(map[string]any)["type"] == "rect" {
			id = key
			x = n.(map[string]any)["x"].(float64)
			break
		}
	}
	for _, mode := range []string{"pglz", "lz4"} {
		if err = r.DB.Exec("ALTER TABLE design_files ALTER COLUMN scene SET COMPRESSION " + mode).Error; err != nil {
			t.Fatal(err)
		}
		if err = r.DB.Exec("ALTER TABLE file_versions ALTER COLUMN scene SET COMPRESSION " + mode).Error; err != nil {
			t.Fatal(err)
		}
		file, err := r.CreateFile(context.Background(), users[0], uuid.New(), "isolated operation profile")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = r.Save(context.Background(), SaveInput{OwnerID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw}); err != nil {
			t.Fatal(err)
		}
		profile := &stageProfile{total: map[string]time.Duration{}}
		r.DB = r.DB.Session(&gorm.Session{Logger: profile})
		start := time.Now()
		for i := 0; i < 12; i++ {
			_, _, err = r.ApplyOperations(context.Background(), OperationsInput{UserID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 2 + int64(i), Changes: []domain.SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, HasAfter: true, Before: x + float64(i), After: x + float64(i) + 1}}}, v)
			if err != nil {
				t.Fatal(err)
			}
			if i == 0 {
				start = time.Now()
				profile.total = map[string]time.Duration{}
			}
		}
		t.Logf("compression=%s scene_bytes=%d warm_mean_ms=%.2f", mode, len(raw), float64(time.Since(start).Microseconds())/11000)
		for key, d := range profile.total {
			t.Logf("%s mean_ms=%.2f", key, float64(d.Microseconds())/11000)
		}
	}
}
