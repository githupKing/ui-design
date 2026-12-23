package domain

import (
	"encoding/binary"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/sfnt"
	"testing"
)

func TestFontParsingAndCollectionExtraction(t *testing.T) {
	faces, e := ParseFontFaces(goregular.TTF)
	if e != nil || len(faces) != 1 || faces[0].Family != "Go" || faces[0].Weight != 400 {
		t.Fatalf("faces=%v error=%v", len(faces), e)
	}
	source := append([]byte(nil), goregular.TTF...)
	count := int(binary.BigEndian.Uint16(source[4:6]))
	for i := 0; i < count; i++ {
		at := 12 + i*16 + 8
		binary.BigEndian.PutUint32(source[at:at+4], binary.BigEndian.Uint32(source[at:at+4])+16)
	}
	ttc := make([]byte, 16)
	copy(ttc, "ttcf")
	binary.BigEndian.PutUint32(ttc[4:8], 0x10000)
	binary.BigEndian.PutUint32(ttc[8:12], 1)
	binary.BigEndian.PutUint32(ttc[12:16], 16)
	ttc = append(ttc, source...)
	faces, e = ParseFontFaces(ttc)
	if e != nil || len(faces) != 1 {
		t.Fatal(e)
	}
	if _, e = sfnt.Parse(faces[0].Data); e != nil {
		t.Fatal(e)
	}
	var checksum uint32
	for i := 0; i < len(faces[0].Data); i += 4 {
		checksum += binary.BigEndian.Uint32(faces[0].Data[i : i+4])
	}
	if checksum != 0xB1B0AFBA {
		t.Fatal("invalid extracted checksum")
	}
}
func TestFontRejectsTruncationUnboundedOffsetsAndDuplicateTables(t *testing.T) {
	values := [][]byte{nil, []byte("not a font"), goregular.TTF[:120], make([]byte, MaxFontBytes+1)}
	bad := append([]byte(nil), goregular.TTF...)
	binary.BigEndian.PutUint32(bad[20:24], 0xfffffff0)
	values = append(values, bad)
	bad = append([]byte(nil), goregular.TTF...)
	copy(bad[28:32], bad[12:16])
	values = append(values, bad)
	for i, data := range values {
		if _, e := ParseFontFaces(data); e == nil {
			t.Fatalf("case %d accepted", i)
		}
	}
}
