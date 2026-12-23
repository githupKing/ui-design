// Package sms keeps delivery separate from authentication. Preview never contacts a carrier.
package sms

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"
)

type Config struct {
	Mode             string `json:",default=disabled"`
	PreviewDirectory string `json:",optional"`
	AliyunFile       string `json:",optional"`
}
type Message struct {
	ChallengeID string    `json:"challengeId"`
	Phone       string    `json:"phone"`
	Purpose     string    `json:"purpose"`
	Code        string    `json:"code"`
	ExpiresAt   time.Time `json:"expiresAt"`
}

// Delivery implementations keep provider credentials and OTPs server-side.
type Sender interface {
	Send(context.Context, Message) error
}
type Preview struct{ directory string }

func New(c Config) (Sender, error) {
	if c.Mode == "" || c.Mode == "disabled" {
		return nil, nil
	}
	if c.Mode == "aliyun" {
		return newAliyun(c.AliyunFile)
	}
	if c.Mode != "preview" {
		return nil, errors.New("SMS delivery supports disabled, preview or aliyun")
	}
	if !filepath.IsAbs(c.PreviewDirectory) {
		return nil, errors.New("SMS preview directory must be absolute")
	}
	if e := os.MkdirAll(c.PreviewDirectory, 0700); e != nil {
		return nil, e
	}
	if e := os.Chmod(c.PreviewDirectory, 0700); e != nil {
		return nil, e
	}
	return &Preview{directory: c.PreviewDirectory}, nil
}
func (p *Preview) Send(ctx context.Context, m Message) error {
	if e := ctx.Err(); e != nil {
		return e
	}
	raw, e := json.MarshalIndent(m, "", "  ")
	if e != nil {
		return e
	}
	f, e := os.CreateTemp(p.directory, ".sms-")
	if e != nil {
		return e
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if _, e = f.Write(raw); e != nil {
		f.Close()
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	if e = ctx.Err(); e != nil {
		return e
	}
	return os.Rename(tmp, filepath.Join(p.directory, m.ChallengeID+".json"))
}
