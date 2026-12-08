package clientconfig

import (
	"reflect"
	"strings"
	"testing"

	"github.com/samber/lo"
)

func TestOpenCodeSelectedModels(t *testing.T) {
	for _, tc := range []struct {
		name string
		opts Options
		want []string
	}{
		{"legacy model", Options{Model: "cc/m"}, []string{"cc/m"}},
		{"selection wins over legacy", Options{Model: "unused", Models: []string{"a/m", "b/n"}}, []string{"a/m", "b/n"}},
		{"normalize without changing provider", Options{Models: []string{" 9router/ag/m ", "ag/m", "oc/n", "", " "}}, []string{"ag/m", "oc/n"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := openCodeSelectedModels(tc.opts); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("selected models = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestOpenCodeSelectionPrunesJSONCOverrides(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", "")
	home := t.TempDir()
	override := opencodePaths(home).Files[0]
	override.Path += "c"
	writeFixture(t, override.Path, `{
  // Keep selected overrides and unrelated providers.
  "provider": {
    "9router": {"models": {"removed/model": {}, "kept/model": {"limit": {"input": 4096}}}},
    "other": {"models": {"removed/model": {}}}
  },
  "mcp": {"custom": {}}
}`)
	result, err := newOpenCodeAdapter().Apply(Options{
		Home: home, BaseURL: "http://localhost:20128", Models: []string{"kept/model"},
	})
	if err != nil {
		t.Fatal(err)
	}
	doc, err := readOpenCodeDocument(override)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(doc.modelNames(), []string{"kept/model"}) {
		t.Fatalf("override models = %v", doc.modelNames())
	}
	got := readFixture(t, override.Path)
	for _, keep := range []string{"// Keep selected", `"input": 4096`, `"other": {"models": {"removed/model": {}}}`, `"mcp": {"custom": {}}`} {
		if !strings.Contains(got, keep) {
			t.Errorf("override lost %q", keep)
		}
	}
	if len(result.Backups) != 1 {
		t.Fatalf("expected backup of existing override, got %+v", result)
	}
}

func TestOpenCodeMultiModelMergePreservesConfiguration(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", "")
	home := t.TempDir()
	path := opencodePaths(home).Files[0].Path
	writeFixture(t, path, `{
  // keep my comments and custom options
  "provider": {
    "other": {"npm": "custom-adapter", "models": {"private": {}}},
    "9router": {
      "npm": "@ai-sdk/openai-compatible", "name": "My gateway",
      "options": {"apiKey": "saved-secret", "timeout": 12345},
      "models": {
        "removed/model": {"name": "Remove me when deselected", "limit": {"context": 999999}},
        "glm/glm-5.3": {"name": "My GLM", "variants": {"my-effort": {"reasoningEffort": "high"}}, "options": {"temperature": 0.2}}
      }
    }
  },
  "agent": {"reviewer": {"model": "other/private"}, "explorer": {"description": "My explorer", "tools": {"edit": false}}},
  "mcp": {"my-server": {"command": ["example"]}}
}
`)
	opts := Options{
		Home: home, BaseURL: "http://localhost:20128",
		Models:      []string{"glm/glm-5.3", "9router/ag/claude-sonnet-5-5"},
		ActiveModel: lo.ToPtr("ag/claude-sonnet-5-5"), SubagentModel: "glm/glm-5.3",
		ModelLimits: map[string]ModelLimits{
			"glm/glm-5.3":          {ContextWindow: 200000, MaxOutput: 32000},
			"ag/claude-sonnet-5-5": {ContextWindow: 1000000, MaxOutput: 64000},
		},
	}
	adapter := newOpenCodeAdapter()
	result, err := adapter.Apply(opts)
	if err != nil {
		t.Fatal(err)
	}
	if !result.Changed || len(result.Backups) != 1 {
		t.Fatalf("first apply result = %+v", result)
	}
	got := readFixture(t, path)
	for _, keep := range []string{
		"// keep my comments and custom options", `"other": {"npm": "custom-adapter"`,
		`"name": "My gateway"`, `"apiKey": "saved-secret"`, `"timeout": 12345`,
		`"My GLM"`,
		`"variants": {"my-effort": {"reasoningEffort": "high"}}`, `"temperature": 0.2`,
		`"description": "My explorer"`, `"tools": {"edit": false}`, `"my-server"`,
		`"model": "9router/ag/claude-sonnet-5-5"`, `"baseURL": "http://localhost:20128/v1"`,
	} {
		if !strings.Contains(got, keep) {
			t.Errorf("configuration lost %q", keep)
		}
	}
	if strings.Contains(got, "removed/model") {
		t.Errorf("deselected model remained in configuration:\n%s", got)
	}
	doc, err := readOpenCodeDocument(opencodePaths(home).Files[0])
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(doc.modelNames(), []string{"glm/glm-5.3", "ag/claude-sonnet-5-5"}) {
		t.Fatalf("model list = %v", doc.modelNames())
	}
	if strings.Contains(got, "9router/9router/") {
		t.Error("duplicated gateway prefix")
	}
	current, err := adapter.(CurrentConfigReader).Current(Options{Home: home})
	if err != nil {
		t.Fatal(err)
	}
	if current["hasApiKey"] != true || current["activeModel"] != "ag/claude-sonnet-5-5" || current["subagentModel"] != "glm/glm-5.3" {
		t.Fatalf("read-back = %+v", current)
	}
	if _, exists := current["apiKey"]; exists {
		t.Error("read-back exposed a stored credential")
	}
	for _, want := range []string{`"context": 200000`, `"output": 32000`, `"context": 1000000`, `"output": 64000`} {
		if !strings.Contains(got, want) {
			t.Errorf("missing resolved model capacity %s", want)
		}
	}
	result, err = adapter.Apply(opts)
	if err != nil || result.Changed || len(result.Backups) != 0 {
		t.Fatalf("second apply was not idempotent: %+v, %v", result, err)
	}
}

func TestOpenCodeActiveModelChoices(t *testing.T) {
	for _, tc := range []struct {
		name   string
		active *string
		want   string
	}{
		{"omitted defaults to first selected", nil, "9router/a/m"},
		{"explicit selection", lo.ToPtr("b/n"), "9router/b/n"},
		{"explicit clear", lo.ToPtr(""), ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			home := t.TempDir()
			opts := Options{Home: home, BaseURL: "http://localhost", Models: []string{"a/m", "b/n"}, ActiveModel: tc.active}
			adapter := newOpenCodeAdapter()
			if _, err := adapter.Apply(opts); err != nil {
				t.Fatal(err)
			}
			current, err := adapter.(CurrentConfigReader).Current(Options{Home: home})
			if err != nil || current["model"] != tc.want {
				t.Fatalf("current model = %v, err %v; want %q", current["model"], err, tc.want)
			}
		})
	}
}

func TestOpenCodeRefusesInvalidConfigWithoutOverwriting(t *testing.T) {
	for _, tc := range []struct {
		name     string
		original string
		models   []string
	}{
		{"malformed JSONC", `{"provider":`, []string{"a/m"}},
		{"explicit empty selection", `{"model":"other/private"}`, []string{}},
		{"whitespace-only selection", `{"model":"other/private"}`, []string{" "}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			home := t.TempDir()
			path := opencodePaths(home).Files[0].Path
			writeFixture(t, path, tc.original)
			_, err := newOpenCodeAdapter().Apply(Options{Home: home, BaseURL: "http://localhost", Models: tc.models})
			if err == nil {
				t.Fatal("invalid apply succeeded")
			}
			if got := readFixture(t, path); got != tc.original {
				t.Fatal("invalid apply modified the config")
			}
		})
	}
}

func TestOpenCodeResetPreservesForeignExplorer(t *testing.T) {
	home := t.TempDir()
	path := opencodePaths(home).Files[0].Path
	original := `{"model":"other/private","agent":{"explorer":{"model":"other/private","description":"Mine","tools":{"edit":false}}}}`
	writeFixture(t, path, original)
	if _, err := newOpenCodeAdapter().Reset(Options{Home: home}); err != nil {
		t.Fatal(err)
	}
	if got := readFixture(t, path); got != original {
		t.Fatal("reset changed a foreign model or explorer")
	}
}
