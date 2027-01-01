# CE Polymath Platform

A content-as-code curriculum portal and two-tier hybrid platform engineering stack built for advanced Computer Engineering students targeting top graduate programs, systems/security/AI research labs, silicon companies (NVIDIA, AMD), quantitative trading firms, and deep polymathic mastery.

## Architecture Overview

- **Domain Model & Terminology**: [GLOSSARY.md](./GLOSSARY.md)
- **Architectural Decisions**: [docs/adr/](./docs/adr/) (`ADR-0001` through `ADR-0006`)
- **Platform Architecture Guide** (tool-by-tool internals, pipeline roles, and deep-dive resources): [docs/platform-architecture-guide.md](./docs/platform-architecture-guide.md)
- **Curated Anki Decks** (community-approved spaced-repetition decks & explicit gap log across all 119 modules): [docs/anki-decks.md](./docs/anki-decks.md)

### Repository Layout

| Path | Responsibility |
| --- | --- |
| `curriculum/` | Typed YAML curriculum data across 16 Disciplines (14 Flagship + 2 Secondary) + strict JSON Schema & DAG cycle validator |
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
