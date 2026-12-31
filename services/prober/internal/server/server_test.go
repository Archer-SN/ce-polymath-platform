package server_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ce-polymath-platform/prober/internal/catalog"
	"github.com/ce-polymath-platform/prober/internal/metrics"
	"github.com/ce-polymath-platform/prober/internal/probe"
	"github.com/ce-polymath-platform/prober/internal/server"
)

func TestServerEndpointsAndMetrics(t *testing.T) {
	reg := metrics.NewRegistry()
	srv := server.New("v1.0.0-test", reg)
	handler := srv.Handler()

	// Before catalog loads, /readyz must return 503 while /healthz returns 200
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 before catalog load, got %d", rec.Code)
	}

	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /healthz, got %d", rec.Code)
	}

	entries := []catalog.Entry{
		{URL: "https://pdos.csail.mit.edu/6.824/", DisciplineID: "distributed-systems", ModuleID: "dist-s0-foundations", ModuleCode: "DIST-0.1", Kind: "course", Title: "MIT 6.5840 Distributed Systems"},
		{URL: "https://ocw.mit.edu/courses/8-04-quantum-physics-i-spring-2016/", DisciplineID: "physics", ModuleID: "phys-s1-qm", ModuleCode: "PHYS-2.1", Kind: "course", Title: "MIT 8.04 Quantum Physics I"},
	}
	srv.UpdateCatalog(entries)
	srv.UpdateSnapshot(probe.Snapshot{
		LastProbeAt:  time.Now().UTC(),
		TotalLinks:   2,
		HealthyLinks: 2,
		DurationMS:   42,
		Results: []probe.Result{
			{URL: entries[0].URL, DisciplineID: "distributed-systems", ModuleCode: "DIST-0.1", Title: entries[0].Title, Healthy: true, StatusCode: 200, LatencyMS: 20},
			{URL: entries[1].URL, DisciplineID: "physics", ModuleCode: "PHYS-2.1", Title: entries[1].Title, Healthy: true, StatusCode: 200, LatencyMS: 22},
		},
	})

	// /readyz should now return 200
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /readyz after catalog load, got %d", rec.Code)
	}

	// /api/status JSON check
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/status", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /api/status, got %d", rec.Code)
	}
	var payload server.StatusPayload
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode /api/status JSON: %v", err)
	}
	if payload.HealthyLinks != 2 || payload.Version != "v1.0.0-test" {
		t.Fatalf("unexpected status payload: %+v", payload)
	}

	// /api/search check
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/search?q=distributed", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "MIT 6.5840") {
		t.Fatalf("unexpected /api/search response: code=%d body=%s", rec.Code, rec.Body.String())
	}

	// /metrics Prometheus exposition check
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	body := rec.Body.String()
	for _, want := range []string{
		"polymath_links_total 2",
		"polymath_links_healthy 2",
		"polymath_link_availability_ratio 1.000000",
		"polymath_http_request_duration_seconds_bucket",
		`polymath_discipline_links_healthy{discipline="physics"} 1`,
	} {
		if !strings.Contains(body, want) {
			t.Errorf("expected /metrics to contain %q, got:\n%s", want, body)
		}
	}
}
