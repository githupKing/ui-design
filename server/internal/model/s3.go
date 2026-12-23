package model

import (
	"context"
	"example.com/design-workbench/server/internal/domain"
	"fmt"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"io"
	"net/url"
	"strings"
	"time"
)

type S3 struct {
	Client       *minio.Client
	UploadClient *minio.Client
	Bucket       string
}

func OpenS3(endpoint, region, bucket, accessKey, secretKey string, secure bool, publicEndpoint string) (*S3, error) {
	client, err := minio.New(endpoint, &minio.Options{Creds: credentials.NewStaticV4(accessKey, secretKey, ""), Secure: secure, Region: region})
	if err != nil {
		return nil, err
	}
	uploadClient := client
	if publicEndpoint != "" && publicEndpoint != endpoint {
		uploadSecure := secure
		if strings.Contains(publicEndpoint, "://") {
			u, parseErr := url.Parse(publicEndpoint)
			if parseErr != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" {
				return nil, fmt.Errorf("public S3 endpoint must be an HTTP(S) origin without credentials, path or query")
			}
			publicEndpoint, uploadSecure = u.Host, u.Scheme == "https"
		}
		uploadClient, err = minio.New(publicEndpoint, &minio.Options{Creds: credentials.NewStaticV4(accessKey, secretKey, ""), Secure: uploadSecure, Region: region})
		if err != nil {
			return nil, err
		}
	}
	return &S3{Client: client, UploadClient: uploadClient, Bucket: bucket}, nil
}
func (s *S3) Ready(ctx context.Context) error {
	exists, err := s.Client.BucketExists(ctx, s.Bucket)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("bucket is not initialized")
	}
	return nil
}
func (s *S3) Open(ctx context.Context, key string) (*domain.AssetStream, error) {
	object, err := s.Client.GetObject(ctx, s.Bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	stat, err := object.Stat()
	if err != nil {
		object.Close()
		return nil, err
	}
	return &domain.AssetStream{Body: object, Size: stat.Size, ContentType: stat.ContentType}, nil
}
func (s *S3) PresignUpload(ctx context.Context, key string, ttl time.Duration) (*url.URL, error) {
	return s.UploadClient.PresignedPutObject(ctx, s.Bucket, key, ttl)
}
func (s *S3) Put(ctx context.Context, key string, body io.Reader, size int64, contentType string) error {
	_, err := s.Client.PutObject(ctx, s.Bucket, key, body, size, minio.PutObjectOptions{ContentType: contentType})
	return err
}
