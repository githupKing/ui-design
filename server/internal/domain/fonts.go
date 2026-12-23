package domain

import (
	"encoding/binary"
	"errors"
	"golang.org/x/image/font/sfnt"
	"strings"
	"unicode/utf8"
)

const MaxFontBytes = 20 << 20

type FontFace struct {
	Family, Style string
	Weight        int
	Data          []byte
}

var fontInvalid = errors.New("字体文件无效，仅支持完整的 TTF、OTF 或 TTC，最大 20 MiB")

// Extract individual SFNT faces so browser loading does not depend on TTC support.
// Table offsets and allocation sizes are bounded before calling the font decoder.
func ParseFontFaces(data []byte) (faces []FontFace, err error) {
	defer func() {
		if recover() != nil {
			faces = nil
			err = fontInvalid
		}
	}()
	if len(data) < 12 || len(data) > MaxFontBytes {
		return nil, fontInvalid
	}
	offsets := []uint32{0}
	if string(data[:4]) == "ttcf" {
		count := binary.BigEndian.Uint32(data[8:12])
		if count < 1 || count > 32 || uint64(12+count*4) > uint64(len(data)) {
			return nil, fontInvalid
		}
		offsets = nil
		for i := uint32(0); i < count; i++ {
			offsets = append(offsets, binary.BigEndian.Uint32(data[12+i*4:16+i*4]))
		}
	}
	total := 0
	for _, offset := range offsets {
		if uint64(offset)+12 > uint64(len(data)) {
			return nil, fontInvalid
		}
		header := data[offset : offset+12]
		magic := string(header[:4])
		if magic != "\x00\x01\x00\x00" && magic != "OTTO" && magic != "true" {
			return nil, fontInvalid
		}
		count := int(binary.BigEndian.Uint16(header[4:6]))
		if count < 1 || count > 128 || uint64(offset)+12+uint64(count*16) > uint64(len(data)) {
			return nil, fontInvalid
		}
		type table struct {
			tag          string
			source, size uint32
		}
		tables := []table{}
		seen := map[string]bool{}
		size := 12 + count*16
		for i := 0; i < count; i++ {
			at := int(offset) + 12 + i*16
			t := table{string(data[at : at+4]), binary.BigEndian.Uint32(data[at+8 : at+12]), binary.BigEndian.Uint32(data[at+12 : at+16])}
			if seen[t.tag] || uint64(t.source)+uint64(t.size) > uint64(len(data)) || t.size > MaxFontBytes {
				return nil, fontInvalid
			}
			seen[t.tag] = true
			tables = append(tables, t)
			size += (int(t.size) + 3) &^ 3
			if size > MaxFontBytes {
				return nil, fontInvalid
			}
		}
		total += size
		if total > MaxFontBytes*2 {
			return nil, fontInvalid
		}
		out := make([]byte, size)
		copy(out, header)
		cursor := 12 + count*16
		headOffset := -1
		weight := 400
		style := "normal"
		for i, t := range tables {
			at := 12 + i*16
			copy(out[at:at+4], t.tag)
			binary.BigEndian.PutUint32(out[at+8:at+12], uint32(cursor))
			binary.BigEndian.PutUint32(out[at+12:at+16], t.size)
			copy(out[cursor:cursor+int(t.size)], data[t.source:t.source+t.size])
			if t.tag == "head" && t.size >= 12 {
				headOffset = cursor
				clear(out[cursor+8 : cursor+12])
			}
			if t.tag == "OS/2" && t.size >= 64 {
				weight = int(binary.BigEndian.Uint16(out[cursor+4 : cursor+6]))
				if binary.BigEndian.Uint16(out[cursor+62:cursor+64])&1 != 0 {
					style = "italic"
				}
			}
			var sum uint32
			for j := cursor; j < cursor+((int(t.size)+3)&^3); j += 4 {
				sum += binary.BigEndian.Uint32(out[j : j+4])
			}
			binary.BigEndian.PutUint32(out[at+4:at+8], sum)
			cursor += (int(t.size) + 3) &^ 3
		}
		if headOffset < 0 {
			return nil, fontInvalid
		}
		var sum uint32
		for i := 0; i < len(out); i += 4 {
			sum += binary.BigEndian.Uint32(out[i : i+4])
		}
		binary.BigEndian.PutUint32(out[headOffset+8:headOffset+12], 0xB1B0AFBA-sum)
		f, e := sfnt.Parse(out)
		if e != nil || f.NumGlyphs() == 0 {
			return nil, fontInvalid
		}
		name, e := f.Name(nil, sfnt.NameIDTypographicFamily)
		if e != nil || name == "" {
			name, e = f.Name(nil, sfnt.NameIDFamily)
		}
		name = strings.TrimSpace(name)
		if e != nil || !utf8.ValidString(name) || utf8.RuneCountInString(name) < 1 || utf8.RuneCountInString(name) > 120 || strings.ContainsAny(name, "\x00\r\n") {
			return nil, fontInvalid
		}
		if weight < 100 {
			weight = 100
		}
		if weight > 900 {
			weight = 900
		}
		faces = append(faces, FontFace{Family: name, Style: style, Weight: weight, Data: out})
	}
	return faces, nil
}
