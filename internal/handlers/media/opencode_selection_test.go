package media

import (
	json "encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenCodeSettingsMultiModelRoundTrip(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	t.Setenv("XDG_CONFIG_HOME", "")
	handler := NewCLIToolHandler(nil)
	post := func(body string, wantStatus int) {
		t.Helper()
		rec := httptest.NewRecorder()
		handler.HandleCLIToolPost(rec, httptest.NewRequest(http.MethodPost, "/api/cli-tools/opencode-settings", strings.NewReader(body)))
		if rec.Code != wantStatus {
			t.Fatalf("POST = %d, want %d: %s", rec.Code, wantStatus, rec.Body.String())
		}
	}
	post(`{"baseUrl":"http://localhost:20128","apiKey":"do-not-expose","models":["ag/model-a","oc/model-b"],"activeModel":"oc/model-b","subagentModel":"ag/model-a"}`, http.StatusOK)
	post(`{"baseUrl":"http://localhost:20128","models":["ag/model-a","custom/model-c"],"activeModel":""}`, http.StatusOK)
	rec := httptest.NewRecorder()
	handler.HandleCLIToolGet(rec, httptest.NewRequest(http.MethodGet, "/api/cli-tools/opencode-settings", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET = %d: %s", rec.Code, rec.Body.String())
	}
	var response struct {
		CurrentConfig struct {
			Models        []string `json:"models"`
			ActiveModel   string   `json:"activeModel"`
			SubagentModel string   `json:"subagentModel"`
			HasAPIKey     bool     `json:"hasApiKey"`
		} `json:"currentConfig"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if len(response.CurrentConfig.Models) != 2 || response.CurrentConfig.Models[0] != "ag/model-a" || response.CurrentConfig.Models[1] != "custom/model-c" || response.CurrentConfig.ActiveModel != "" || !response.CurrentConfig.HasAPIKey {
		t.Fatalf("read-back = %+v", response)
	}
	if strings.Contains(rec.Body.String(), "do-not-expose") {
		t.Error("GET leaked the saved key")
	}
	stored, err := os.ReadFile(filepath.Join(home, ".config", "opencode", "opencode.json"))
	if err != nil || !strings.Contains(string(stored), "do-not-expose") {
		t.Fatalf("omitting the API key erased the credential: %v", err)
	}
	post(`{"baseUrl":"http://localhost","models":[]}`, http.StatusBadRequest)
	post(`{"baseUrl":"http://localhost","models":[" "]}`, http.StatusBadRequest)
	post(`{"baseUrl":"http://localhost"}`, http.StatusBadRequest)
}
