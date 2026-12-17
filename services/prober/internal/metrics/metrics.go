package metrics

import (
	"fmt"
	"io"
	"math"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ce-polymath-platform/prober/internal/probe"
)

var defaultHTTPBuckets = []float64{0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5}
var defaultProbeBuckets = []float64{0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0}

type httpKey struct {
	method string
	route  string
	status string
}

type histogram struct {
	bounds []float64
	counts []uint64
	sum    float64
	total  uint64
}

func newHistogram(bounds []float64) *histogram {
	return &histogram{
		bounds: bounds,
		counts: make([]uint64, len(bounds)),
	}
}

func (h *histogram) observe(v float64) {
	h.sum += v
	h.total++
	for i, b := range h.bounds {
		if v <= b {
			h.counts[i]++
		}
	}
}

// Registry maintains Prometheus-compatible operational metrics with zero external deps.
type Registry struct {
	mu           sync.RWMutex
	startedAt    time.Time
	httpCounts   map[httpKey]uint64
	httpLatency  *histogram
	probeLatency *histogram
	probeCycles  uint64
	lastSnap     probe.Snapshot
}

// NewRegistry initializes a fresh metrics registry.
func NewRegistry() *Registry {
	return &Registry{
		startedAt:    time.Now().UTC(),
		httpCounts:   make(map[httpKey]uint64),
		httpLatency:  newHistogram(defaultHTTPBuckets),
		probeLatency: newHistogram(defaultProbeBuckets),
	}
}

// ObserveHTTP records one handled HTTP request.
func (r *Registry) ObserveHTTP(method, route string, status int, d time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k := httpKey{method: method, route: route, status: strconv.Itoa(status)}
	r.httpCounts[k]++
	r.httpLatency.observe(d.Seconds())
}

// RecordSnapshot updates link-health gauges and latency histograms from a probe cycle.
func (r *Registry) RecordSnapshot(s probe.Snapshot) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.probeCycles++
	r.lastSnap = s
	for _, res := range s.Results {
		r.probeLatency.observe(float64(res.LatencyMS) / 1000.0)
	}
}

// WritePrometheus writes OpenMetrics / Prometheus text exposition format 0.0.4.
func (r *Registry) WritePrometheus(w io.Writer) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)

	fmt.Fprintln(w, "# HELP polymath_uptime_seconds Seconds since the prober microservice started.")
	fmt.Fprintln(w, "# TYPE polymath_uptime_seconds gauge")
	fmt.Fprintf(w, "polymath_uptime_seconds %.3f\n", time.Since(r.startedAt).Seconds())

	fmt.Fprintln(w, "# HELP polymath_probe_cycles_total Total number of completed curriculum link probe cycles.")
	fmt.Fprintln(w, "# TYPE polymath_probe_cycles_total counter")
	fmt.Fprintf(w, "polymath_probe_cycles_total %d\n", r.probeCycles)

	fmt.Fprintln(w, "# HELP polymath_links_total Total curated URLs tracked in the curriculum catalog.")
	fmt.Fprintln(w, "# TYPE polymath_links_total gauge")
	fmt.Fprintf(w, "polymath_links_total %d\n", r.lastSnap.TotalLinks)

	fmt.Fprintln(w, "# HELP polymath_links_healthy Curated URLs returning healthy HTTP 2xx/3xx responses.")
	fmt.Fprintln(w, "# TYPE polymath_links_healthy gauge")
	fmt.Fprintf(w, "polymath_links_healthy %d\n", r.lastSnap.HealthyLinks)

	ratio := 1.0
	if r.lastSnap.TotalLinks > 0 {
		ratio = float64(r.lastSnap.HealthyLinks) / float64(r.lastSnap.TotalLinks)
	}
	fmt.Fprintln(w, "# HELP polymath_link_availability_ratio Fraction of curated URLs currently reachable.")
	fmt.Fprintln(w, "# TYPE polymath_link_availability_ratio gauge")
	fmt.Fprintf(w, "polymath_link_availability_ratio %.6f\n", ratio)

	if !r.lastSnap.LastProbeAt.IsZero() {
		fmt.Fprintln(w, "# HELP polymath_probe_last_timestamp_seconds Unix timestamp of the last completed probe cycle.")
		fmt.Fprintln(w, "# TYPE polymath_probe_last_timestamp_seconds gauge")
		fmt.Fprintf(w, "polymath_probe_last_timestamp_seconds %d\n", r.lastSnap.LastProbeAt.Unix())
	}

	// Per-discipline aggregated link health (low cardinality, safe for Prometheus TSDB!)
	discTotal := map[string]int{}
	discHealthy := map[string]int{}
	for _, res := range r.lastSnap.Results {
		discTotal[res.DisciplineID]++
		if res.Healthy {
			discHealthy[res.DisciplineID]++
		}
	}
	if len(discTotal) > 0 {
		fmt.Fprintln(w, "# HELP polymath_discipline_links_healthy Healthy curated URLs per discipline.")
		fmt.Fprintln(w, "# TYPE polymath_discipline_links_healthy gauge")
		keys := make([]string, 0, len(discTotal))
		for k := range discTotal {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			fmt.Fprintf(w, "polymath_discipline_links_healthy{discipline=%q} %d\n", k, discHealthy[k])
		}
	}

	// HTTP requests counter
	fmt.Fprintln(w, "# HELP polymath_http_requests_total Total HTTP requests handled by the prober service.")
	fmt.Fprintln(w, "# TYPE polymath_http_requests_total counter")
	hKeys := make([]httpKey, 0, len(r.httpCounts))
	for k := range r.httpCounts {
		hKeys = append(hKeys, k)
	}
	sort.Slice(hKeys, func(i, j int) bool {
		if hKeys[i].route != hKeys[j].route {
			return hKeys[i].route < hKeys[j].route
		}
		if hKeys[i].method != hKeys[j].method {
			return hKeys[i].method < hKeys[j].method
		}
		return hKeys[i].status < hKeys[j].status
	})
	for _, k := range hKeys {
		fmt.Fprintf(w, "polymath_http_requests_total{method=%q,route=%q,status=%q} %d\n",
			k.method, k.route, k.status, r.httpCounts[k])
	}

	writeHistogram(w, "polymath_http_request_duration_seconds", "HTTP request latency distribution in seconds.", r.httpLatency)
	writeHistogram(w, "polymath_link_probe_duration_seconds", "Curated URL probe latency distribution in seconds.", r.probeLatency)

	fmt.Fprintln(w, "# HELP go_goroutines Number of goroutines that currently exist.")
	fmt.Fprintln(w, "# TYPE go_goroutines gauge")
	fmt.Fprintf(w, "go_goroutines %d\n", runtime.NumGoroutine())

	fmt.Fprintln(w, "# HELP go_memstats_alloc_bytes Number of bytes allocated and still in use.")
	fmt.Fprintln(w, "# TYPE go_memstats_alloc_bytes gauge")
	fmt.Fprintf(w, "go_memstats_alloc_bytes %d\n", mem.Alloc)
}

func writeHistogram(w io.Writer, name, help string, h *histogram) {
	fmt.Fprintf(w, "# HELP %s %s\n", name, help)
	fmt.Fprintf(w, "# TYPE %s histogram\n", name)
	for i, b := range h.bounds {
		le := strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.4f", b), "0"), ".")
		if math.IsInf(b, 1) {
			le = "+Inf"
		}
		fmt.Fprintf(w, "%s_bucket{le=%q} %d\n", name, le, h.counts[i])
	}
	fmt.Fprintf(w, "%s_bucket{le=\"+Inf\"} %d\n", name, h.total)
	fmt.Fprintf(w, "%s_sum %.6f\n", name, h.sum)
	fmt.Fprintf(w, "%s_count %d\n", name, h.total)
}
