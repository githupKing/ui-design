package domain

import (
	"maps"
	"reflect"
	"sort"
	"unicode/utf16"
)

type textSpan struct {
	Start, End int
	Style      map[string]any
}
type mergeTextState struct {
	Content []uint16
	Runs    []textSpan
	Fields  map[string]any
}
type textEdit struct {
	Start, End int
	Insert     []uint16
}

func readMergeText(value any) (mergeTextState, bool) {
	t := mergeTextState{Fields: map[string]any{}}
	m, ok := value.(map[string]any)
	if !ok {
		return t, false
	}
	s, ok := m["content"].(string)
	if !ok {
		return t, false
	}
	t.Content = utf16.Encode([]rune(s))
	if len(t.Content) > 10000 {
		return t, false
	}
	for k, v := range m {
		if k != "content" && k != "runs" {
			t.Fields[k] = v
		}
	}
	if raw, has := m["runs"]; has {
		runs, ok := raw.([]any)
		if !ok || len(runs) > 2000 {
			return t, false
		}
		end := 0
		for _, raw := range runs {
			run, ok := raw.(map[string]any)
			if !ok {
				return t, false
			}
			start, sok := run["start"].(float64)
			finish, eok := run["end"].(float64)
			style, pok := run["style"].(map[string]any)
			if !sok || !eok || !pok || start != float64(int(start)) || finish != float64(int(finish)) || int(start) < end || finish <= start || int(finish) > len(t.Content) || !textBoundary(t.Content, int(start)) || !textBoundary(t.Content, int(finish)) {
				return t, false
			}
			t.Runs = append(t.Runs, textSpan{int(start), int(finish), style})
			end = int(finish)
		}
	}
	return t, true
}
func textBoundary(text []uint16, at int) bool {
	return at >= 0 && at <= len(text) && (at == 0 || at == len(text) || !(text[at-1] >= 0xd800 && text[at-1] <= 0xdbff && text[at] >= 0xdc00 && text[at] <= 0xdfff))
}
func diffText(before, after []uint16) textEdit {
	start, end, nextEnd := 0, len(before), len(after)
	for start < end && start < nextEnd && before[start] == after[start] {
		start++
	}
	for start > 0 && (!textBoundary(before, start) || !textBoundary(after, start)) {
		start--
	}
	for end > start && nextEnd > start && before[end-1] == after[nextEnd-1] {
		end--
		nextEnd--
	}
	for end < len(before) && (!textBoundary(before, end) || !textBoundary(after, nextEnd)) {
		end++
		nextEnd++
	}
	return textEdit{start, end, after[start:nextEnd]}
}
func normalizeMergeRuns(runs []textSpan) []textSpan {
	sort.SliceStable(runs, func(i, j int) bool { return runs[i].Start < runs[j].Start })
	out := []textSpan{}
	for _, r := range runs {
		if r.End <= r.Start || len(r.Style) == 0 {
			continue
		}
		if len(out) > 0 && out[len(out)-1].End == r.Start && reflect.DeepEqual(out[len(out)-1].Style, r.Style) {
			out[len(out)-1].End = r.End
		} else {
			out = append(out, r)
		}
	}
	return out
}
func projectText(t mergeTextState, e textEdit) mergeTextState {
	content := make([]uint16, 0, len(t.Content)+len(e.Insert)-(e.End-e.Start))
	content = append(content, t.Content[:e.Start]...)
	content = append(content, e.Insert...)
	content = append(content, t.Content[e.End:]...)
	delta := len(e.Insert) - (e.End - e.Start)
	runs := []textSpan{}
	for _, r := range t.Runs {
		if r.Start < e.Start {
			runs = append(runs, textSpan{r.Start, min(r.End, e.Start), r.Style})
		}
		if r.End > e.End {
			runs = append(runs, textSpan{max(r.Start, e.End) + delta, r.End + delta, r.Style})
		}
	}
	if len(e.Insert) > 0 {
		for _, r := range t.Runs {
			if r.Start <= e.Start && r.End >= e.End {
				style := r.Style
				if e.Start == e.End && (e.Start == r.Start || e.Start == r.End) && style["href"] != nil {
					style = maps.Clone(style)
					delete(style, "href")
				}
				if len(style) > 0 {
					runs = append(runs, textSpan{e.Start, e.Start + len(e.Insert), style})
				}
				break
			}
		}
	}
	return mergeTextState{content, normalizeMergeRuns(runs), t.Fields}
}
func mergeTextFields(base, local, remote map[string]any) (map[string]any, bool) {
	out := map[string]any{}
	keys := map[string]bool{}
	for _, m := range []map[string]any{base, local, remote} {
		for k := range m {
			keys[k] = true
		}
	}
	for k := range keys {
		b, bh := base[k]
		a, ah := local[k]
		c, ch := remote[k]
		ab := ah == bh && reflect.DeepEqual(a, b)
		cb := ch == bh && reflect.DeepEqual(c, b)
		ac := ah == ch && reflect.DeepEqual(a, c)
		if !ab && !cb && !ac {
			return nil, false
		}
		if ab {
			if ch {
				out[k] = c
			}
		} else if ah {
			out[k] = a
		}
	}
	return out, true
}
func mergeTextValue(before, local, remote any) (map[string]any, bool) {
	b, bok := readMergeText(before)
	a, aok := readMergeText(local)
	c, cok := readMergeText(remote)
	if !bok || !aok || !cok {
		return nil, false
	}
	ea, ec := diffTexts(b.Content, a.Content), diffTexts(b.Content, c.Content)
	equal := func(a, b []uint16) bool { return string(utf16.Decode(a)) == string(utf16.Decode(b)) }
	same := func(a, b textEdit) bool { return a.Start == b.Start && a.End == b.End && equal(a.Insert, b.Insert) }
	for _, x := range ea {
		for _, y := range ec {
			if !same(x, y) && (x.Start == y.Start || !(x.End <= y.Start || y.End <= x.Start)) {
				return nil, false
			}
		}
	}
	onlyA, onlyC := []textEdit{}, []textEdit{}
	for _, x := range ea {
		shared := false
		for _, y := range ec {
			if same(x, y) {
				shared = true
				break
			}
		}
		if !shared {
			onlyA = append(onlyA, transformTextEdit(x, ec))
		}
	}
	for _, y := range ec {
		shared := false
		for _, x := range ea {
			if same(x, y) {
				shared = true
				break
			}
		}
		if !shared {
			onlyC = append(onlyC, transformTextEdit(y, ea))
		}
	}
	base, left, right := projectTexts(projectTexts(b, ea), onlyC), projectTexts(a, onlyC), projectTexts(c, onlyA)
	if !equal(base.Content, left.Content) || !equal(left.Content, right.Content) {
		return nil, false
	}
	fields, ok := mergeTextFields(b.Fields, a.Fields, c.Fields)
	if !ok {
		return nil, false
	}
	points := map[int]bool{0: true, len(left.Content): true}
	streams := [][]textSpan{base.Runs, left.Runs, right.Runs}
	for _, runs := range streams {
		for _, r := range runs {
			points[r.Start] = true
			points[r.End] = true
		}
	}
	ordered := []int{}
	for p := range points {
		ordered = append(ordered, p)
	}
	sort.Ints(ordered)
	positions := []int{0, 0, 0}
	runs := []textSpan{}
	for i := 0; i < len(ordered)-1; i++ {
		start, end := ordered[i], ordered[i+1]
		styles := []map[string]any{{}, {}, {}}
		for j, stream := range streams {
			for positions[j] < len(stream) && stream[positions[j]].End <= start {
				positions[j]++
			}
			if positions[j] < len(stream) {
				r := stream[positions[j]]
				if r.Start <= start && r.End >= end {
					styles[j] = r.Style
				}
			}
		}
		style, ok := mergeTextFields(styles[0], styles[1], styles[2])
		if !ok {
			return nil, false
		}
		if len(style) > 0 {
			runs = append(runs, textSpan{start, end, style})
		}
	}
	fields["content"] = string(utf16.Decode(left.Content))
	normalized := normalizeMergeRuns(runs)
	if len(normalized) > 0 {
		output := []any{}
		for _, r := range normalized {
			output = append(output, map[string]any{"start": float64(r.Start), "end": float64(r.End), "style": r.Style})
		}
		fields["runs"] = output
	}
	return fields, true
}

// Bound work and memory; expensive/ambiguous changes fall back to one conservative replacement.
func diffTexts(before, after []uint16) []textEdit {
	whole := diffText(before, after)
	if whole.Start == whole.End && len(whole.Insert) == 0 {
		return nil
	}
	a, b := utf16.Decode(before[whole.Start:whole.End]), utf16.Decode(whole.Insert)
	limit := min(512, len(a)+len(b))
	offset := limit + 1
	v := make([]int, limit*2+3)
	for i := range v {
		v[i] = -1
	}
	v[offset+1] = 0
	trace := [][]int{}
	work := 0
	type step struct {
		kind byte
		char rune
	}
	for d := 0; d <= limit; d++ {
		trace = append(trace, append([]int(nil), v...))
		for k := -d; k <= d; k += 2 {
			work++
			if work > 2000000 {
				return []textEdit{whole}
			}
			x := 0
			if k == -d || k != d && v[offset+k-1] < v[offset+k+1] {
				x = v[offset+k+1]
			} else {
				x = v[offset+k-1] + 1
			}
			y := x - k
			for x < len(a) && y < len(b) && a[x] == b[y] {
				x++
				y++
				work++
				if work > 2000000 {
					return []textEdit{whole}
				}
			}
			v[offset+k] = x
			if x < len(a) || y < len(b) {
				continue
			}
			steps := []step{}
			x = len(a)
			y = len(b)
			for depth := d; depth >= 0; depth-- {
				previous := trace[depth]
				diagonal := x - y
				pk := diagonal - 1
				if diagonal == -depth || diagonal != depth && previous[offset+diagonal-1] < previous[offset+diagonal+1] {
					pk = diagonal + 1
				}
				px := previous[offset+pk]
				py := px - pk
				for x > px && y > py {
					x--
					y--
					steps = append(steps, step{'=', a[x]})
				}
				if depth == 0 {
					break
				}
				if x == px {
					y--
					steps = append(steps, step{'+', b[y]})
				} else {
					x--
					steps = append(steps, step{'-', a[x]})
				}
			}
			out := []textEdit{}
			position := whole.Start
			var current *textEdit
			for i := len(steps) - 1; i >= 0; i-- {
				s := steps[i]
				units := utf16.Encode([]rune{s.char})
				if s.kind == '=' {
					if current != nil {
						out = append(out, *current)
						current = nil
					}
					position += len(units)
				} else {
					if current == nil {
						current = &textEdit{Start: position, End: position}
					}
					if s.kind == '-' {
						position += len(units)
						current.End = position
					} else {
						current.Insert = append(current.Insert, units...)
					}
				}
			}
			if current != nil {
				out = append(out, *current)
			}
			return out
		}
	}
	return []textEdit{whole}
}
func transformTextEdit(e textEdit, applied []textEdit) textEdit {
	shift := 0
	for _, a := range applied {
		if a.End <= e.Start && a.Start != e.Start {
			shift += len(a.Insert) - (a.End - a.Start)
		}
	}
	e.Start += shift
	e.End += shift
	return e
}
func projectTexts(text mergeTextState, edits []textEdit) mergeTextState {
	ordered := append([]textEdit(nil), edits...)
	sort.SliceStable(ordered, func(i, j int) bool { return ordered[i].Start > ordered[j].Start })
	for _, e := range ordered {
		text = projectText(text, e)
	}
	return text
}
