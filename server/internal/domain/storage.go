package domain

import (
	"context"
	"io"
	"net/url"
	"time"
)

type AssetStream struct {
	Body        io.ReadCloser
	Size        int64
	ContentType string
}
type ObjectStorage interface {
	Ready(context.Context) error
	Open(context.Context, string) (*AssetStream, error)
	PresignUpload(context.Context, string, time.Duration) (*url.URL, error)
	Put(context.Context, string, io.Reader, int64, string) error
}
