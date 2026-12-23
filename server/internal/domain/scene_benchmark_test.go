package domain

import (
	"encoding/json"
	"os"
	"testing"
)

// Supply an authorized local copy, never check private design documents into the repo.
func benchmarkScene(b *testing.B) []byte {
	b.Helper()
	path := os.Getenv("DESIGN_BENCH_SCENE")
	if path == "" {
		b.Skip("set DESIGN_BENCH_SCENE to a private scene JSON copy")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		b.Fatal(err)
	}
	return raw
}

func BenchmarkSceneValidation(b *testing.B) {
	raw := benchmarkScene(b)
	validator, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		b.Fatal(err)
	}
	b.SetBytes(int64(len(raw)))
	b.ResetTimer()
	for b.Loop() {
		if err := validator.ValidateStructure(raw); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkSceneOperation(b *testing.B) {
	raw := benchmarkScene(b)
	var scene struct {
		Nodes map[string]struct {
			X float64 `json:"x"`
		}
	}
	if err := json.Unmarshal(raw, &scene); err != nil {
		b.Fatal(err)
	}
	var changes []SceneChange
	for id, node := range scene.Nodes {
		changes = []SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, Before: node.X, HasAfter: true, After: node.X + 1}}
		break
	}
	b.SetBytes(int64(len(raw)))
	b.ResetTimer()
	for b.Loop() {
		if _, err := ApplyChanges(raw, changes); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkValidatedSceneOperation(b *testing.B) {
	benchmarkValidatedSceneOperation(b, false)
}

func BenchmarkValidatedSceneOperationWarm(b *testing.B) {
	benchmarkValidatedSceneOperation(b, true)
}

func benchmarkValidatedSceneOperation(b *testing.B, warm bool) {
	raw := benchmarkScene(b)
	var scene struct {
		Nodes map[string]struct {
			X float64 `json:"x"`
		}
	}
	if err := json.Unmarshal(raw, &scene); err != nil {
		b.Fatal(err)
	}
	var changes []SceneChange
	for id, node := range scene.Nodes {
		changes = []SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, Before: node.X, HasAfter: true, After: node.X + 1}}
		break
	}
	validator, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		b.Fatal(err)
	}
	if warm {
		if _, err := ApplyValidatedChanges(raw, changes, validator); err != nil {
			b.Fatal(err)
		}
	}
	b.SetBytes(int64(len(raw)))
	b.ResetTimer()
	for b.Loop() {
		if _, err := ApplyValidatedChanges(raw, changes, validator); err != nil {
			b.Fatal(err)
		}
	}
}
