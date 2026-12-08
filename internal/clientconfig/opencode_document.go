package clientconfig

import (
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/samber/lo"
)

type openCodeDocument struct {
	source []byte
	parser *jsonParser
	root   *jsonNode
}

func readOpenCodeDocument(file TargetFile) (openCodeDocument, error) {
	g, err := resolveGuard(file.Dir, relFromDir(file.Dir, file.Path))
	if errors.Is(err, ErrBaseMissing) {
		return openCodeDocument{}, nil
	}
	if err != nil {
		return openCodeDocument{}, err
	}
	source, err := readThroughGuard(g)
	if err != nil || len(source) == 0 {
		return openCodeDocument{}, err
	}
	parser, root, err := parseJSONC(source)
	if err != nil {
		return openCodeDocument{}, fmt.Errorf("readOpenCodeDocument: %w", err)
	}
	return openCodeDocument{source: source, parser: parser, root: root}, nil
}

func (d openCodeDocument) node(path ...string) *jsonNode {
	node := d.root
	for _, key := range path {
		if node == nil || node.kind != jLBrace {
			return nil
		}
		member := findJSONMember(node, key)
		if member == nil {
			return nil
		}
		node = member.val
	}
	return node
}

func (d openCodeDocument) text(path ...string) string {
	node := d.node(path...)
	if node == nil || node.kind != jString {
		return ""
	}
	token := d.parser.toks[node.tok]
	value, _ := jsonStringValue(d.source[token.off:token.end()])
	return value
}

func (d openCodeDocument) modelNames() []string {
	models := d.node("provider", opencodeProviderKey, "models")
	if models == nil || models.kind != jLBrace {
		return []string{}
	}
	return lo.Map(models.members, func(member jsonMember, _ int) string { return member.key })
}

func (d openCodeDocument) providerEdits(models []string, opts Options) []Edit {
	if d.node("provider", opencodeProviderKey) == nil {
		entries := lo.Map(models, func(model string, _ int) string {
			return jsonString(model) + `: ` + openCodeModelJSON(model, opts)
		})
		provider := `{"npm": "@ai-sdk/openai-compatible", "options": {"baseURL": ` +
			jsonString(withV1(opts.BaseURL)) + `, "apiKey": ` + jsonString(opts.APIKey) +
			`}, "models": {` + strings.Join(entries, ", ") + `}}`
		return []Edit{{KeyPath: []string{"provider", opencodeProviderKey}, ValueJSON: provider, CreateIfMissing: true}}
	}
	edits := []Edit{{KeyPath: []string{"provider", opencodeProviderKey, "options", "baseURL"}, Value: withV1(opts.BaseURL), CreateIfMissing: true}}
	// An omitted key means keep the credential already saved on this machine.
	if opts.APIKey != "" {
		edits = append(edits, Edit{KeyPath: []string{"provider", opencodeProviderKey, "options", "apiKey"}, Value: opts.APIKey, CreateIfMissing: true})
	}
	if opts.Models != nil {
		edits = append(edits, d.pruneModelEdits(models)...)
	}
	for _, model := range models {
		edits = append(edits, d.modelEdits(model, opts)...)
	}
	return edits
}

func (d openCodeDocument) pruneModelEdits(models []string) []Edit {
	var edits []Edit
	for _, existing := range d.modelNames() {
		if !lo.Contains(models, existing) {
			edits = append(edits, Edit{KeyPath: []string{"provider", opencodeProviderKey, "models", existing}, Delete: true})
		}
	}
	return edits
}

func openCodeModelJSON(model string, opts Options) string {
	entry := `{"name": ` + jsonString(model)
	if variants := opencodeEffortVariants(model); variants != "" {
		entry += `, "variants": ` + variants
	}
	if limits := openCodeModelLimits(model, opts); limits.ContextWindow > 0 {
		entry += `, "limit": {"context": ` + strconv.Itoa(limits.ContextWindow)
		if limits.MaxOutput > 0 {
			entry += `, "output": ` + strconv.Itoa(limits.MaxOutput)
		}
		entry += `}`
	}
	return entry + `}`
}

func openCodeModelLimits(model string, opts Options) ModelLimits {
	if limits, ok := opts.ModelLimits[model]; ok {
		return limits
	}
	return opts.ModelLimits[opencodePrefix+model]
}

func (d openCodeDocument) modelEdits(model string, opts Options) []Edit {
	path := []string{"provider", opencodeProviderKey, "models", model}
	if d.node(path...) == nil {
		return []Edit{{KeyPath: path, ValueJSON: openCodeModelJSON(model, opts), CreateIfMissing: true}}
	}
	var edits []Edit
	if d.node(append(path, "name")...) == nil {
		edits = append(edits, Edit{KeyPath: append(path, "name"), Value: model, CreateIfMissing: true})
	}
	if variants := opencodeEffortVariants(model); variants != "" && d.node(append(path, "variants")...) == nil {
		edits = append(edits, Edit{KeyPath: append(path, "variants"), ValueJSON: variants, CreateIfMissing: true})
	}
	limits := openCodeModelLimits(model, opts)
	if limits.ContextWindow > 0 {
		edits = append(edits, Edit{KeyPath: append(path, "limit", "context"), ValueJSON: strconv.Itoa(limits.ContextWindow), CreateIfMissing: true})
	}
	if limits.MaxOutput > 0 {
		edits = append(edits, Edit{KeyPath: append(path, "limit", "output"), ValueJSON: strconv.Itoa(limits.MaxOutput), CreateIfMissing: true})
	}
	return edits
}
