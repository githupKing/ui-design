package mailpreview

import (
	"github.com/google/uuid"
	"io"
	"mime"
	"mime/quotedprintable"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPrivatePreviewMessageAndRetention(t *testing.T) {
	dir := filepath.Join(t.TempDir(),"private-mail")
	id := uuid.NewString()
	body := "验证码：email.test-value\n\n中文评论 <script>不会作为 HTML 执行</script>"
	if err := Write(dir, id, "qa@example.test", "验证邮箱", body); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, id+".eml")
	info, _ := os.Stat(path)
	if info.Mode().Perm() != 0600 {
		t.Fatal("preview is not private")
	}
	file, _ := os.Open(path)
	defer file.Close()
	message, err := mail.ReadMessage(file)
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := new(mime.WordDecoder).DecodeHeader(message.Header.Get("Subject"))
	if subject != "验证邮箱" {
		t.Fatal(subject)
	}
	content, _ := io.ReadAll(quotedprintable.NewReader(message.Body))
	if strings.ReplaceAll(string(content), "\r\n", "\n") != body {
		t.Fatal("preview body changed")
	}
	if err = Write(dir, uuid.NewString(), "qa@example.test\r\nBcc: bad@example.test", "test", "test"); err == nil {
		t.Fatal("header injection accepted")
	}
	if err = Write(dir, "../outside", "qa@example.test", "test", "test"); err == nil {
		t.Fatal("path traversal accepted")
	}
	keep := filepath.Join(dir, "operator-notes.txt")
	os.WriteFile(keep, []byte("keep"), 0600)
	old := time.Now().Add(-25 * time.Hour)
	os.Chtimes(path, old, old)
	Prune(dir, time.Now())
	if _, err = os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("expired preview kept")
	}
	if _, err = os.Stat(keep); err != nil {
		t.Fatal("unrelated file removed")
	}
}
