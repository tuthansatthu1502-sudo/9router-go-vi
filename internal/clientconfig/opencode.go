package clientconfig

import (
	"fmt"
	"strings"

	"github.com/samber/lo"

	"9router/proxy/internal/providers"
)

// Merged reference: decolua/9router@1855aa4, opencode-settings POST.
// Apply merges explicitly selected models; it never imports an entire catalog.
const (
	opencodePrefix      = "9router/"
	opencodeProviderKey = "9router"
)

type opencodeAdapter struct{ baseAdapter }

func newOpenCodeAdapter() Adapter {
	return opencodeAdapter{baseAdapter{id: "opencode", paths: opencodePaths}}
}

func (a opencodeAdapter) Plan(opts Options) ([]FilePlan, error) {
	paths, err := a.Paths(opts)
	if err != nil {
		return nil, err
	}
	doc, err := readOpenCodeDocument(paths.Files[0])
	if err != nil {
		return nil, err
	}
	models := openCodeSelectedModels(opts)
	if opts.Models != nil && len(models) == 0 {
		return nil, fmt.Errorf("opencode.Plan: %w: at least one model is required", ErrUnsupportedStructure)
	}
	plans := []FilePlan{{File: paths.Files[0], Edits: opencodeApplyEdits(doc, models, opts)}}
	if opts.Models == nil {
		return plans, nil
	}
	// OpenCode merges both files; an override can reintroduce a deselected model.
	override := paths.Files[0]
	override.Path += "c"
	override.Purpose = "OpenCode JSONC override"
	companion, err := readOpenCodeDocument(override)
	if err != nil {
		return nil, err
	}
	if edits := companion.pruneModelEdits(models); len(edits) > 0 {
		plans = append(plans, FilePlan{File: override, Edits: edits})
	}
	return plans, nil
}

// Current returns the saved selection without exposing the stored API key.
func (a opencodeAdapter) Current(opts Options) (map[string]any, error) {
	paths, err := a.Paths(opts)
	if err != nil {
		return nil, err
	}
	doc, err := readOpenCodeDocument(paths.Files[0])
	if err != nil {
		return nil, err
	}
	model := doc.text("model")
	active := ""
	if strings.HasPrefix(model, opencodePrefix) {
		active = strings.TrimPrefix(model, opencodePrefix)
	}
	return map[string]any{
		"model": model, "activeModel": active, "models": doc.modelNames(),
		"subagentModel": strings.TrimPrefix(doc.text("agent", "explorer", "model"), opencodePrefix),
		"baseUrl":       doc.text("provider", opencodeProviderKey, "options", "baseURL"),
		"hasApiKey":     doc.text("provider", opencodeProviderKey, "options", "apiKey") != "",
	}, nil
}

func (a opencodeAdapter) Apply(opts Options) (Result, error) {
	if len(openCodeSelectedModels(opts)) == 0 {
		return Result{}, fmt.Errorf("opencode.Apply: %w: at least one model is required", ErrUnsupportedStructure)
	}
	plans, err := a.Plan(opts)
	if err != nil {
		return Result{}, err
	}
	return applyPlans(plans, nil)
}

func (a opencodeAdapter) Reset(opts Options) (Result, error) {
	paths, err := a.Paths(opts)
	if err != nil {
		return Result{}, err
	}
	doc, err := readOpenCodeDocument(paths.Files[0])
	if err != nil {
		return Result{}, err
	}
	edits := []Edit{{KeyPath: []string{"provider", opencodeProviderKey}, Delete: true}}
	if strings.HasPrefix(doc.text("model"), opencodePrefix) {
		edits = append(edits, Edit{KeyPath: []string{"model"}, Delete: true})
	}
	if strings.HasPrefix(doc.text("agent", "explorer", "model"), opencodePrefix) {
		edits = append(edits, Edit{KeyPath: []string{"agent", "explorer", "model"}, Delete: true})
	}
	return applyPlans([]FilePlan{{File: paths.Files[0], Edits: edits}}, nil)
}

func openCodeSelectedModels(opts Options) []string {
	models := opts.Models
	if models == nil {
		models = []string{opts.Model}
	}
	return lo.Uniq(lo.FilterMap(models, func(model string, _ int) (string, bool) {
		model = strings.TrimPrefix(strings.TrimSpace(model), opencodePrefix)
		return model, model != ""
	}))
}

// Leaf edits keep the user's models, options, comments and tuned variants.
func opencodeApplyEdits(doc openCodeDocument, models []string, opts Options) []Edit {
	edits := doc.providerEdits(models, opts)
	if len(models) == 0 {
		return edits
	}
	active := models[0]
	if opts.ActiveModel != nil {
		active = strings.TrimPrefix(strings.TrimSpace(*opts.ActiveModel), opencodePrefix)
	}
	if active != "" {
		active = opencodePrefix + active
	}
	edits = append(edits, Edit{KeyPath: []string{"model"}, Value: active, CreateIfMissing: true})
	subagent := strings.TrimPrefix(strings.TrimSpace(opts.SubagentModel), opencodePrefix)
	if subagent == "" {
		subagent = models[0]
	}
	edits = append(edits, Edit{KeyPath: []string{"agent", "explorer", "model"}, Value: opencodePrefix + subagent, CreateIfMissing: true})
	for _, field := range [][2]string{{"description", "Explore the codebase"}, {"mode", "subagent"}} {
		if doc.node("agent", "explorer", field[0]) == nil {
			edits = append(edits, Edit{KeyPath: []string{"agent", "explorer", field[0]}, Value: field[1], CreateIfMissing: true})
		}
	}
	return edits
}

// Each variant uses the same reasoning level offered by the gateway.
func opencodeEffortVariants(model string) string {
	alias, modelID, hasSlash := strings.Cut(model, "/")
	if !hasSlash || alias == "" || modelID == "" {
		return ""
	}
	levels := providers.GetThinkingLevels(alias, modelID)
	if len(levels) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteByte('{')
	for i, level := range levels {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(jsonString(level))
		b.WriteString(`: {"reasoningEffort": `)
		b.WriteString(jsonString(level))
		b.WriteByte('}')
	}
	b.WriteByte('}')
	return b.String()
}

func jsonString(s string) string { return jsoncQuote(s) }

func jsonStringValue(raw []byte) (string, bool) {
	if len(raw) < 2 || raw[0] != '"' {
		return "", false
	}
	v, err := decodeJSONString(raw)
	return v, err == nil
}
