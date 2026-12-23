package mailpreview

import (
	"bytes"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"mime"
	"mime/quotedprintable"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func Init(directory string) error {
	if !filepath.IsAbs(directory) || filepath.Clean(directory) == "/" {
		return errors.New("mail preview requires a dedicated absolute directory")
	}
	if err := os.MkdirAll(directory, 0700); err != nil {
		return err
	}
	info, err := os.Lstat(directory)
	if err != nil {
		return err
	}
	if !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return errors.New("mail preview directory must be private (0700), not a symbolic link")
	}
	probe, err := os.CreateTemp(directory, ".ready-")
	if err != nil {
		return fmt.Errorf("mail preview directory is not writable: %w", err)
	}
	name := probe.Name()
	if err = probe.Close(); err != nil {
		os.Remove(name)
		return err
	}
	return os.Remove(name)
}
func Write(directory, id, to, subject, body string) error {
	if _, err := uuid.Parse(id); err != nil {
		return err
	}
	if strings.ContainsAny(to+subject, "\r\n") {
		return errors.New("invalid email header")
	}
	address, err := mail.ParseAddress(to)
	if err != nil {
		return err
	}
	if err = Init(directory); err != nil {
		return err
	}
	var message bytes.Buffer
	fmt.Fprintf(&message, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMessage-ID: <%s@design-workbench.invalid>\r\nX-Design-Preview: true\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n", (&mail.Address{Name: "界舟设计", Address: "preview@design-workbench.invalid"}).String(), address.String(), mime.QEncoding.Encode("UTF-8", subject), time.Now().Format(time.RFC1123Z), id)
	writer := quotedprintable.NewWriter(&message)
	if _, err = writer.Write([]byte(body)); err != nil {
		return err
	}
	if err = writer.Close(); err != nil {
		return err
	}
	file, err := os.CreateTemp(directory, ".mail-")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if _, err = file.Write(message.Bytes()); err != nil {
		return err
	}
	if err = file.Sync(); err != nil {
		return err
	}
	if err = file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), filepath.Join(directory, id+".eml"))
}
func Prune(directory string, now time.Time) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return
	}
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".eml") {
			continue
		}
		if _, err := uuid.Parse(strings.TrimSuffix(entry.Name(), ".eml")); err != nil {
			continue
		}
		info, err := entry.Info()
		if err == nil && info.Mode().IsRegular() && info.ModTime().Before(now.Add(-24*time.Hour)) {
			os.Remove(filepath.Join(directory, entry.Name()))
		}
	}
}
