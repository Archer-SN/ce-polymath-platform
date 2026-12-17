package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/ce-polymath-platform/prober/internal/catalog"
	"github.com/ce-polymath-platform/prober/internal/metrics"
	"github.com/ce-polymath-platform/prober/internal/probe"
	"github.com/ce-polymath-platform/prober/internal/server"
)

var version = "v1.0.0"

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envDuration(key string, fallback time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return fallback
}

func envInt(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			return n
		}
	}
	return fallback
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	addr := envOr("LISTEN_ADDR", ":8081")
	catalogSrc := envOr("CATALOG_SOURCE", "http://portal.polymath.svc.cluster.local:8080/api/urls.json")
	interval := envDuration("PROBE_INTERVAL", 15*time.Minute)
	concurrency := envInt("PROBE_CONCURRENCY", 8)
	reqTimeout := envDuration("PROBE_TIMEOUT", 8*time.Second)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	reg := metrics.NewRegistry()
	srv := server.New(version, reg)
	httpClient := &http.Client{Timeout: reqTimeout}
	prober := probe.New(httpClient, concurrency, reqTimeout)

	runCycle := func() {
		entries, err := catalog.Load(ctx, catalogSrc, httpClient)
		if err != nil {
			logger.Warn("failed to load curriculum URL catalog", "source", catalogSrc, "error", err)
			return
		}
		srv.UpdateCatalog(entries)
		snap := prober.ProbeAll(ctx, entries)
		srv.UpdateSnapshot(snap)
		logger.Info("completed link probe cycle",
			"total", snap.TotalLinks,
			"healthy", snap.HealthyLinks,
			"duration_ms", snap.DurationMS,
		)
	}

	// Background probe loop so HTTP server starts immediately for Kubernetes liveness probes.
	go func() {
		runCycle()
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				runCycle()
			}
		}
	}()

	httpServer := &http.Server{
		Addr:              addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		logger.Info("starting prober operational microservice", "addr", addr, "version", version, "catalog", catalogSrc)
		if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server exited unexpectedly", "error", err)
			stop()
		}
	}()

	<-ctx.Done()
	logger.Info("shutting down prober gracefully")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(shutdownCtx)
}
