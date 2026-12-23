package model

import (
	"context"
	"testing"
	"time"
)

func TestPresignUsesBrowserEndpoint(t *testing.T) {
	s, err := OpenS3("minio:9000", "us-east-1", "test-bucket", "test-access", "test-secret-not-a-live-key", false, "localhost:19000")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	url, err := s.PresignUpload(ctx, "pending/file/asset", time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if url.Host != "localhost:19000" || url.Path != "/test-bucket/pending/file/asset" || url.Query().Get("X-Amz-Signature") == "" {
		t.Fatal("invalid browser upload URL")
	}
	if s.Client.EndpointURL().Host != "minio:9000" {
		t.Fatal("server endpoint unexpectedly changed")
	}
}

func TestPresignHTTPSOriginKeepsPrivateHTTPStorage(t *testing.T) {
	s, err := OpenS3("minio:9000", "us-east-1", "test-bucket", "test-access", "synthetic-secret", false, "https://design.example.test")
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.PresignUpload(context.Background(), "pending/file/asset", time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if u.Scheme != "https" || u.Host != "design.example.test" || u.Path != "/test-bucket/pending/file/asset" || u.Query().Get("X-Amz-Signature") == "" {
		t.Fatal("public upload must use the signed HTTPS origin")
	}
	if s.Client.EndpointURL().Scheme != "http" || s.Client.EndpointURL().Host != "minio:9000" {
		t.Fatal("private storage connection changed")
	}
	for _, endpoint := range []string{"ftp://design.example.test", "https://user:secret@design.example.test", "https://design.example.test/prefix", "https://design.example.test?key=secret", "https://design.example.test#fragment", "https://"} {
		if _, err := OpenS3("minio:9000", "us-east-1", "test-bucket", "test-access", "synthetic-secret", false, endpoint); err == nil {
			t.Fatalf("invalid public endpoint accepted: %s", endpoint)
		}
	}
}
