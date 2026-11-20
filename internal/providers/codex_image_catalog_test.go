package providers

import (
	"slices"
	"testing"
)

// Upstream decolua/9router@896ef10c declares these tool models as image-only.
// Text context windows are not published for them; preserve the existing image
// lane's compatibility limits rather than inventing new LLM context numbers.
func TestCodexImageCatalog(t *testing.T) {
	tests := []struct {
		provider string
		model    string
	}{
		{"codex", "gpt-image-2.6-flare"},
		{"codex", "gpt-image-2.6-sunburst"},
		{"cx", "gpt-image-2.6-flare"},
		{"cx", "gpt-image-2.6-sunburst"},
	}
	for _, tt := range tests {
		t.Run(tt.provider+"/"+tt.model, func(t *testing.T) {
			if !slices.Contains(GetProviderModels(tt.provider), tt.model) {
				t.Fatalf("published catalog is missing %s", tt.model)
			}
			if kind := GetProviderModelKind(tt.provider, tt.model); kind != "image" {
				t.Errorf("kind = %q, want image", kind)
			}
			caps := GetCapabilitiesForModel(tt.provider, tt.model)
			detail := GetCapabilitiesDetailForModel(tt.provider, tt.model)
			if !caps.ImageOutput || !caps.Tools || !detail.ImageOutput || !detail.Tools {
				t.Errorf("image tool capabilities missing: caps=%+v detail=%+v", caps, detail)
			}
			baseline := GetCapabilitiesDetailForModel(tt.provider, "gpt-image-2.5")
			if detail.ContextWindow != baseline.ContextWindow || detail.MaxOutput != baseline.MaxOutput {
				t.Errorf("image compatibility limits = %d/%d, want %d/%d",
					detail.ContextWindow, detail.MaxOutput, baseline.ContextWindow, baseline.MaxOutput)
			}
		})
	}
}
