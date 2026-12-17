package server

import (
	"encoding/json"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/ce-polymath-platform/prober/internal/catalog"
	"github.com/ce-polymath-platform/prober/internal/metrics"
	"github.com/ce-polymath-platform/prober/internal/probe"
)

// StatusPayload is returned to the public /status page via GET /api/status.
type StatusPayload struct {
	Version       string         `json:"version"`
	GoVersion     string         `json:"go_version"`
	UptimeSeconds float64        `json:"uptime_seconds"`
	LastProbeAt   string         `json:"last_probe_at"`
	TotalLinks    int            `json:"total_links"`
	HealthyLinks  int            `json:"healthy_links"`
	ProbeDurMS    int64          `json:"probe_duration_ms"`
	Results       []probe.Result `json:"results"`
}

// Server serves health, Prometheus metrics, status telemetry, and catalog search.
type Server struct {
	version   string
	startedAt time.Time
	reg       *metrics.Registry

	mu       sync.RWMutex
	ready    bool
	entries  []catalog.Entry
	snapshot probe.Snapshot
}

// New constructs an instrumented HTTP Server.
func New(version string, reg *metrics.Registry) *Server {
	if version == "" {
		version = "dev"
	}
	return &Server{
		version:   version,
		startedAt: time.Now().UTC(),
		reg:       reg,
	}
}

// UpdateCatalog sets the active curriculum URL catalog and marks the service ready.
func (s *Server) UpdateCatalog(entries []catalog.Entry) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.entries = entries
	s.ready = true
}

// UpdateSnapshot updates the latest probe results atomically for readers and Prometheus.
func (s *Server) UpdateSnapshot(snap probe.Snapshot) {
	s.mu.Lock()
	s.snapshot = snap
	s.mu.Unlock()
	s.reg.RecordSnapshot(snap)
}

// Handler returns the HTTP mux wrapped with latency and status code instrumentation.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.instrument("/healthz", s.handleHealthz))
	mux.HandleFunc("GET /readyz", s.instrument("/readyz", s.handleReadyz))
	mux.HandleFunc("GET /metrics", s.instrument("/metrics", s.handleMetrics))
	mux.HandleFunc("GET /api/status", s.instrument("/api/status", s.handleStatus))
	mux.HandleFunc("GET /api/search", s.instrument("/api/search", s.handleSearch))
	return mux
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (sr *statusRecorder) WriteHeader(code int) {
	sr.status = code
	sr.ResponseWriter.WriteHeader(code)
}

func (s *Server) instrument(route string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next(rec, r)
		s.reg.ObserveHTTP(r.Method, route, rec.status, time.Since(start))
	}
}

func (s *Server) handleHealthz(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("ok\n"))
}

func (s *Server) handleReadyz(w http.ResponseWriter, _ *http.Request) {
	s.mu.RLock()
	ready := s.ready
	s.mu.RUnlock()
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	if !ready {
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte("catalog not loaded\n"))
		return
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("ready\n"))
}

func (s *Server) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	s.reg.WritePrometheus(w)
}

func (s *Server) handleStatus(w http.ResponseWriter, _ *http.Request) {
	s.mu.RLock()
	snap := s.snapshot
	total := snap.TotalLinks
	if total == 0 {
		total = len(s.entries)
	}
	s.mu.RUnlock()

	last := ""
	if !snap.LastProbeAt.IsZero() {
		last = snap.LastProbeAt.Format(time.RFC3339)
	}

	payload := StatusPayload{
		Version:       s.version,
		GoVersion:     runtime.Version(),
		UptimeSeconds: time.Since(s.startedAt).Seconds(),
		LastProbeAt:   last,
		TotalLinks:    total,
		HealthyLinks:  snap.HealthyLinks,
		ProbeDurMS:    snap.DurationMS,
		Results:       snap.Results,
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	s.mu.RLock()
	entries := s.entries
	s.mu.RUnlock()

	matches := make([]catalog.Entry, 0)
	for _, e := range entries {
		if q == "" ||
			strings.Contains(strings.ToLower(e.Title), q) ||
			strings.Contains(strings.ToLower(e.DisciplineID), q) ||
			strings.Contains(strings.ToLower(e.ModuleCode), q) {
			matches = append(matches, e)
		}
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"query":   q,
		"count":   len(matches),
		"results": matches,
	})
}
