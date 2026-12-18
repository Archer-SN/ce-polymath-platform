package probe

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/ce-polymath-platform/prober/internal/catalog"
)

// Result captures the outcome of probing one curated URL.
type Result struct {
	URL          string `json:"url"`
	DisciplineID string `json:"discipline_id"`
	ModuleID     string `json:"module_id"`
	ModuleCode   string `json:"module_code"`
	Kind         string `json:"kind"`
	Title        string `json:"title"`
	Healthy      bool   `json:"healthy"`
	StatusCode   int    `json:"status_code"`
	LatencyMS    int64  `json:"latency_ms"`
	Error        string `json:"error,omitempty"`
}

// Snapshot holds an immutable point-in-time probe run summary.
type Snapshot struct {
	LastProbeAt  time.Time `json:"last_probe_at"`
	TotalLinks   int       `json:"total_links"`
	HealthyLinks int       `json:"healthy_links"`
	DurationMS   int64     `json:"duration_ms"`
	Results      []Result  `json:"results"`
}

// Prober checks curated URLs concurrently with bounded worker concurrency.
type Prober struct {
	client      *http.Client
	concurrency int
	perReqTTL   time.Duration
}

// New creates a Prober with safe defaults.
func New(client *http.Client, concurrency int, perReqTimeout time.Duration) *Prober {
	if client == nil {
		client = &http.Client{Timeout: perReqTimeout}
	}
	if concurrency <= 0 {
		concurrency = 8
	}
	if perReqTimeout <= 0 {
		perReqTimeout = 8 * time.Second
	}
	return &Prober{
		client:      client,
		concurrency: concurrency,
		perReqTTL:   perReqTimeout,
	}
}

// ProbeAll checks every entry in parallel using a bounded worker pool,
// preserving the input ordering for deterministic output.
func (p *Prober) ProbeAll(ctx context.Context, entries []catalog.Entry) Snapshot {
	started := time.Now().UTC()
	results := make([]Result, len(entries))

	type job struct {
		idx   int
		entry catalog.Entry
	}

	jobs := make(chan job, len(entries))
	for i, e := range entries {
		jobs <- job{idx: i, entry: e}
	}
	close(jobs)

	workers := p.concurrency
	if len(entries) < workers {
		workers = len(entries)
	}
	if workers == 0 {
		return Snapshot{LastProbeAt: started, Results: results}
	}

	var wg sync.WaitGroup
	wg.Add(workers)
	for w := 0; w < workers; w++ {
		go func() {
			defer wg.Done()
			for j := range jobs {
				results[j.idx] = p.probeOne(ctx, j.entry)
			}
		}()
	}
	wg.Wait()

	healthy := 0
	for _, r := range results {
		if r.Healthy {
			healthy++
		}
	}

	return Snapshot{
		LastProbeAt:  time.Now().UTC(),
		TotalLinks:   len(entries),
		HealthyLinks: healthy,
		DurationMS:   time.Since(started).Milliseconds(),
		Results:      results,
	}
}

func (p *Prober) probeOne(ctx context.Context, entry catalog.Entry) Result {
	res := Result{
		URL:          entry.URL,
		DisciplineID: entry.DisciplineID,
		ModuleID:     entry.ModuleID,
		ModuleCode:   entry.ModuleCode,
		Kind:         entry.Kind,
		Title:        entry.Title,
	}

	reqCtx, cancel := context.WithTimeout(ctx, p.perReqTTL)
	defer cancel()

	start := time.Now()
	code, err := p.doRequest(reqCtx, http.MethodHead, entry.URL)
	// Many academic servers reject HEAD with 405 or 403; fall back cleanly to GET.
	if err == nil && (code == http.StatusMethodNotAllowed || code == http.StatusForbidden || code == http.StatusNotImplemented) {
		code, err = p.doRequest(reqCtx, http.MethodGet, entry.URL)
	}
	res.LatencyMS = time.Since(start).Milliseconds()

	if err != nil {
		res.Error = err.Error()
		return res
	}
	res.StatusCode = code
	res.Healthy = code >= 200 && code < 400
	if !res.Healthy {
		res.Error = fmt.Sprintf("HTTP %d", code)
	}
	return res
}

func (p *Prober) doRequest(ctx context.Context, method, rawURL string) (int, error) {
	req, err := http.NewRequestWithContext(ctx, method, rawURL, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("User-Agent", "CE-Polymath-Prober/1.0 (+https://github.com/Archer-SN/ce-polymath-platform)")
	req.Header.Set("Accept", "text/html,application/pdf,*/*;q=0.8")

	resp, err := p.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer func() {
		_, _ = io.CopyN(io.Discard, resp.Body, 2048)
		_ = resp.Body.Close()
	}()
	return resp.StatusCode, nil
}
