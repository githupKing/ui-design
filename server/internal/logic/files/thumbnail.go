package files

import (
	"bytes"
	"encoding/base64"
	"example.com/design-workbench/server/internal/domain"
	"image/png"
	"strings"
)

func checkThumbnail(data string) error {
	if data == "" {
		return nil
	}
	const prefix = "data:image/png;base64,"
	if !strings.HasPrefix(data, prefix) || len(data) > 90000 {
		return domain.Invalid("缩略图必须为不超过 64 KB 的 PNG")
	}
	raw, err := base64.StdEncoding.DecodeString(data[len(prefix):])
	if err != nil || len(raw) > 65536 {
		return domain.Invalid("缩略图格式错误")
	}
	config, err := png.DecodeConfig(bytes.NewReader(raw))
	if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 512 || config.Height > 512 {
		return domain.Invalid("缩略图最大为 512 × 512")
	}
	if _, err = png.Decode(bytes.NewReader(raw)); err != nil {
		return domain.Invalid("缩略图无法解码")
	}
	return nil
}
