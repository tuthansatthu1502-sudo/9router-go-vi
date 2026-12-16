package dashboard

import (
	"bytes"
	json "encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestTestRelayPool(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("requires a POSIX shell for the ping fixture")
	}
	dir := t.TempDir()
	ping := `#!/bin/sh
[ "$LC_ALL" = C ] || exit 1
[ "$*" = '-n -c 1 -W 2 -- relay.example' ] || exit 1
printf '%s\n' '64 bytes from 192.0.2.1: icmp_seq=1 ttl=55 time=26.6 ms'
`
	if err := os.WriteFile(filepath.Join(dir, "ping"), []byte(ping), 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir)
	repo, cleanup := setupTestDB(t)
	defer cleanup()

	if _, err := repo.RawDB().Exec(`CREATE TABLE IF NOT EXISTS proxyPools (
		id TEXT PRIMARY KEY,
		isActive INTEGER DEFAULT 1,
		testStatus TEXT,
		data TEXT NOT NULL,
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	);`); err != nil {
		t.Fatalf("failed to create proxyPools table: %v", err)
	}

	router := setupTestRouter(repo)

	bodyBytes, _ := json.Marshal(map[string]any{
		"name":     "Vercel Relay",
		"proxyUrl": "https://relay.example:8443/.netlify/functions/relay",
		"type":     "vercel",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/proxy-pools", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("create pool expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var pool map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &pool); err != nil {
		t.Fatalf("failed to unmarshal pool: %v", err)
	}
	poolID, _ := pool["id"].(string)

	req = httptest.NewRequest(http.MethodPost, "/api/proxy-pools/"+poolID+"/test", nil)
	testRec := httptest.NewRecorder()
	router.ServeHTTP(testRec, req)
	if testRec.Code != http.StatusOK {
		t.Fatalf("test relay expected 200, got %d: %s", testRec.Code, testRec.Body.String())
	}
	var result map[string]any
	if err := json.Unmarshal(testRec.Body.Bytes(), &result); err != nil {
		t.Fatalf("failed to unmarshal result: %v", err)
	}
	if result["success"] != true {
		t.Fatalf("expected success=true, got %v", result)
	}
	if result["latency"] != float64(27) || result["latencyMethod"] != "icmp" {
		t.Fatalf("expected ICMP latency of 27 ms, got %v", result)
	}
	// A hostname rejected by the ping fixture can still pass via its configured TCP port.
	tcpServer := httptest.NewServer(http.NotFoundHandler())
	defer tcpServer.Close()
	bodyBytes, _ = json.Marshal(map[string]any{
		"name": "TCP Relay", "proxyUrl": tcpServer.URL, "type": "netlify",
	})
	req = httptest.NewRequest(http.MethodPost, "/api/proxy-pools", bytes.NewReader(bodyBytes))
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	var tcpPool map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &tcpPool); err != nil || tcpPool["id"] == nil {
		t.Fatalf("create TCP pool: %s", rec.Body.String())
	}
	req = httptest.NewRequest(http.MethodPost, "/api/proxy-pools/"+tcpPool["id"].(string)+"/test", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	var tcpResult map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &tcpResult); err != nil || tcpResult["success"] != true || tcpResult["latencyMethod"] != "tcp" {
		t.Fatalf("expected TCP fallback: %s", rec.Body.String())
	}
	// Failed ICMP and TCP probes must not disable the pool.
	bodyBytes, _ = json.Marshal(map[string]any{
		"name":     "Broken Relay",
		"proxyUrl": "https://127.0.0.1:0",
		"type":     "cloudflare",
	})
	req = httptest.NewRequest(http.MethodPost, "/api/proxy-pools", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	var badPool map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &badPool); err != nil {
		t.Fatalf("failed to unmarshal pool: %v", err)
	}
	badID, _ := badPool["id"].(string)

	req = httptest.NewRequest(http.MethodPost, "/api/proxy-pools/"+badID+"/test", nil)
	testRec = httptest.NewRecorder()
	router.ServeHTTP(testRec, req)
	var badResult map[string]any
	if err := json.Unmarshal(testRec.Body.Bytes(), &badResult); err != nil {
		t.Fatalf("failed to unmarshal result: %v", err)
	}
	if badResult["success"] != false {
		t.Fatalf("expected success=false, got %v", badResult)
	}
	if _, ok := badResult["error"].(string); !ok {
		t.Fatalf("expected error message, got %v", badResult)
	}
	storedPool, err := repo.GetProxyPool(badID)
	if err != nil || storedPool == nil || !storedPool.IsActive {
		t.Fatalf("failed ICMP probe must leave the pool enabled: pool=%v err=%v", storedPool, err)
	}
}
