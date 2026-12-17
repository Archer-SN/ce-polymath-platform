package probe_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/ce-polymath-platform/prober/internal/catalog"
	"github.com/ce-polymath-platform/prober/internal/probe"
)

func TestProbeAll_HeadGetFallbackAndErrors(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ok":
			w.WriteHeader(http.StatusOK)
		case "/head-rejected":
			if r.Method == http.MethodHead {
				w.WriteHeader(http.StatusMethodNotAllowed)
				return
			}
			w.WriteHeader(http.StatusOK)
		case "/broken":
			w.WriteHeader(http.StatusNotFound)
		default:
			w.WriteHeader(http.StatusInternalServerError)
		}
	}))
	defer ts.Close()

	entries := []catalog.Entry{
		{URL: ts.URL + "/ok", DisciplineID: "physics", ModuleID: "phys-s1-qm", ModuleCode: "PHYS-1.5", Kind: "course", Title: "MIT 8.04"},
		{URL: ts.URL + "/head-rejected", DisciplineID: "computer-engineering", ModuleID: "ce-s1-os", ModuleCode: "CE-1.1", Kind: "course", Title: "MIT 6.1810"},
		{URL: ts.URL + "/broken", DisciplineID: "infrastructure-internals", ModuleID: "infra-s2-k8s-internals", ModuleCode: "INFRA-2.1", Kind: "course", Title: "Broken Link"},
	}

	p := probe.New(ts.Client(), 4, 3*time.Second)
	snap := p.ProbeAll(context.Background(), entries)

	if snap.TotalLinks != 3 {
		t.Fatalf("expected 3 total links, got %d", snap.TotalLinks)
	}
	if snap.HealthyLinks != 2 {
		t.Fatalf("expected 2 healthy links, got %d", snap.HealthyLinks)
	}
	if !snap.Results[0].Healthy || snap.Results[0].StatusCode != 200 {
		t.Errorf("expected /ok to be healthy 200, got %+v", snap.Results[0])
	}
	if !snap.Results[1].Healthy || snap.Results[1].StatusCode != 200 {
		t.Errorf("expected /head-rejected to fall back to GET 200, got %+v", snap.Results[1])
	}
	if snap.Results[2].Healthy || snap.Results[2].StatusCode != 404 {
		t.Errorf("expected /broken to be unhealthy 404, got %+v", snap.Results[2])
	}
}
