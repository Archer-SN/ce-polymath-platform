# CE Polymath Platform

A content-as-code curriculum portal and two-tier hybrid platform engineering stack built for advanced Computer Engineering students aiming for top graduate programs, research labs (CERN), and silicon/systems companies (NVIDIA, AMD).

## Architecture Overview

- **Domain Model & Terminology**: [GLOSSARY.md](./GLOSSARY.md)
- **Architectural Decisions**: [docs/adr/](./docs/adr/) (`ADR-0001` through `ADR-0006`)
- **Platform Architecture Guide** (tool-by-tool internals, pipeline roles, and deep-dive resources): [docs/platform-architecture-guide.md](./docs/platform-architecture-guide.md)

### Repository Layout

| Path | Responsibility |
| --- | --- |
| `curriculum/` | Typed YAML curriculum data across 6 Disciplines + strict JSON Schema & DAG cycle validator |
| `portal/` | Astro SSG Curriculum Portal (Catppuccin Mocha Mauve + Light/Print theme, interactive Cytoscape/dagre prerequisite DAG, KaTeX, `/architecture`, `/status`) |
| `services/prober/` | Lightweight Go operational microservice (scheduled curated-link health prober, search API, Prometheus `/metrics`, `/healthz`) |
| `infra/terraform/` | Modular Terraform IaC for CloudStack Runtime Cluster (4 vCPU / 8 GB k3s), GCP Stoppable Build VM (GitLab CE + Harbor), and Ephemeral GKE |
| `gitops/` | Argo CD App-of-Apps, Kubernetes manifests, Kyverno cosign verification, lightweight Prometheus/Grafana stack, Cloudflare Tunnel, cert-manager |
| `docs/` | Architecture Decision Records (`docs/adr/`) and the public Platform Architecture Guide |

## Quickstart (Local Verification)

```bash
# 1. Validate curriculum schema, prerequisite DAG acyclicity, and curation caps
make validate-curriculum

# 2. Build the Astro Curriculum Portal
make build-portal

# 3. Run Go operational microservice tests
make test-prober

# 4. Run all verification checks
make check
```
