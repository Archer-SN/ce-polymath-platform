package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
)

// Entry represents a single curated curriculum URL exported by the Astro build.
type Entry struct {
	URL          string `json:"url"`
	DisciplineID string `json:"discipline_id"`
	ModuleID     string `json:"module_id"`
	ModuleCode   string `json:"module_code"`
	Kind         string `json:"kind"`
	Title        string `json:"title"`
}

// Manifest matches the JSON generated at portal/dist/api/urls.json.
type Manifest struct {
	Count int     `json:"count"`
	URLs  []Entry `json:"urls"`
}

// Load reads the catalog from either an HTTP(S) URL or a local file path.
func Load(ctx context.Context, source string, client *http.Client) ([]Entry, error) {
	var r io.ReadCloser
	if strings.HasPrefix(source, "http://") || strings.HasPrefix(source, "https://") {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, source, nil)
		if err != nil {
			return nil, fmt.Errorf("create catalog request: %w", err)
		}
		resp, err := client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("fetch catalog %s: %w", source, err)
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			return nil, fmt.Errorf("fetch catalog %s: unexpected HTTP %d", source, resp.StatusCode)
		}
		r = resp.Body
	} else {
		f, err := os.Open(source)
		if err != nil {
			return nil, fmt.Errorf("open catalog file %s: %w", source, err)
		}
		r = f
	}
	defer r.Close()

	var m Manifest
	if err := json.NewDecoder(r).Decode(&m); err != nil {
		return nil, fmt.Errorf("decode catalog JSON: %w", err)
	}
	return m.URLs, nil
}
