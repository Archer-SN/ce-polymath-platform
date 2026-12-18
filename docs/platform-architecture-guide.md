# Platform Architecture & Tool Reference Guide

> **Live Capstone of the Infrastructure Internals Discipline** — Every tool below is actively configured in this repository to build, scan, sign, deploy, and observe the **Curriculum Portal** within strict hardware and budget constraints (**4 vCPU / 8 GB RAM CloudStack Runtime Cluster** + **10,000 THB on-demand GCP Build Plane**).

---

## 1. Two-Tier Hybrid System Architecture

Running self-hosted GitLab CE (≈4–5 GB RAM), Harbor (≈2.5–3 GB RAM), Kubernetes, Argo CD, and Prometheus/Grafana/Loki (≈2.5–3.5 GB RAM) simultaneously requires **10–14 GB RAM minimum**—guaranteeing OOM kills on an 8 GB CloudStack instance. Conversely, leaving a 16–24 GB GCP cluster running 24/7 burns through 10,000 THB (≈ \$285 USD) of free credits in 4–8 weeks.

Our solution ([ADR-0002](https://github.com/Archer-SN/ce-polymath-platform/blob/main/docs/adr/0002-two-tier-hybrid-cloudstack-gcp-topology.md) & [ADR-0005](https://github.com/Archer-SN/ce-polymath-platform/blob/main/docs/adr/0005-release-mirror-and-split-gcp-build-plane.md)) separates the **Build Plane** from the **Runtime Cluster** across a **Release Mirror** boundary:

```mermaid
flowchart LR
    subgraph Dev["Engineer Workstation (Tailscale VPN)"]
        GIT["git push (YAML / Astro / Go / IaC)"]
    end

    subgraph GCP["GCP Build Plane (On-Demand, 10,000 THB Credits)"]
        subgraph BuildVM["Stoppable Persistent VM: e2-standard-4 (16 GB RAM)"]
            GL["GitLab CE + Runner<br/>1. Schema & DAG Gate<br/>2. Go Tests + Astro Build<br/>3. Container Build"]
            HB["Harbor Registry<br/>Trivy CVE Gate +<br/>Cosign Signing"]
        end
        GKE["Ephemeral Multi-Node GKE<br/>(Terraform apply/destroy)<br/>Cilium Dataplane v2 + Demos"]
    end

    subgraph Mirror["Public Release Mirror (Always On)"]
        GHCR["GHCR (Signed OCI Images)"]
        GH["GitHub Mirror (gitops/ + Public Source)"]
    end

    subgraph CS["CloudStack Runtime Cluster (4 vCPU / 8 GB RAM, Persistent)"]
        ARGO["Argo CD (GitOps Reconciler)"]
        KYV["Kyverno (Cosign Admission Check)"]
        PORTAL["Astro Portal Pod (nginx unprivileged)"]
        PROBER["Go Prober Microservice (/metrics, /api/status)"]
        OBS["Prometheus + Grafana (Tuned Retention)"]
        CF["cloudflared Tunnel (Zero Inbound Ports)"]
    end

    USER["Public Visitors & Recruiters (HTTPS)"]

    GIT -->|Tailscale VPN| GL
    GL -->|Push & Scan| HB
    HB -->|Harbor Replication| GHCR
    GL -->|Mirror gitops/ [skip ci]| GH
    GH -->|Watch| ARGO
    GHCR -->|Pull & Verify| KYV
    ARGO --> PORTAL
    ARGO --> PROBER
    KYV -.->|Enforce Signature| PORTAL
    KYV -.->|Enforce Signature| PROBER
    PROBER -->|Scrape /metrics| OBS
    PORTAL --> CF
    PROBER --> CF
    CF -->|Outbound QUIC| USER
    GH -.->|Ephemeral Demo Sync| GKE
```

### Resource & Cost Budget

| Tier | Infrastructure | Memory Budget | Active / Idle Cost |
| --- | --- | --- | --- |
| **Runtime Cluster** | CloudStack VM (4 vCPU / 8 GB RAM) running single-node `k3s` | ≈3.5–4.5 GB active (k3s + Portal + Go Prober + Argo CD + tuned Prometheus/Grafana + `cloudflared`) | Included in CloudStack allocation |
| **Build VM** | GCP `e2-standard-4` (4 vCPU / 16 GB RAM, 50 GB `pd-balanced`) | ≈8–11 GB active (GitLab CE + Runner + Harbor + Trivy) | ≈ \$0.13/hr (≈4.5 THB/hr) running; ≈ \$5/mo (≈175 THB/mo) stopped |
| **Ephemeral GKE** | GCP 2-node `e2-standard-2` GKE Standard (Cilium Dataplane v2) | 16 GB cluster total | ≈ \$0.24/hr running; **\$0** when destroyed via Terraform |
| **Release Mirror** | GHCR + Public GitHub Repo + Cloudflare Tunnel | Managed / Zero RAM | **\$0** (free tier for public repos/images) |

---

## 2. End-to-End Delivery Lifecycle

1. **Authoring & Merge Request**: Edit a Discipline YAML in `curriculum/disciplines/`, update the Astro UI in `portal/`, or change Go code in `services/prober/`, and push to self-hosted **GitLab CE** over Tailscale.
2. **Quality & Acyclicity Gates (GitLab CI)**:
   - `validate-curriculum` parses every Discipline against `curriculum/schema/discipline.schema.json`, runs topological cycle detection (Kahn's algorithm) over the entire prerequisite graph, verifies no dangling `module_id` references exist, and enforces the 2–3 primary course cap and STEM Lab requirement.
   - `test-prober` runs `go test -race ./...` on the Go operational microservice.
   - `build-portal` builds the Astro static bundle and exports `/api/urls.json` (the exact curated URL catalog consumed by the Go prober).
3. **Container Build, CVE Gate & Signing (Harbor + Trivy + cosign)**:
   - Multi-stage builds produce minimal unprivileged images (`nginx-unprivileged` for the Portal, `gcr.io/distroless/static-debian12:nonroot` for the Go Prober).
   - Images push to **Harbor**, where **Trivy** scans OS packages and Go/Node dependencies and fails the pipeline on `CRITICAL` vulnerabilities.
   - **cosign** signs the immutable SHA256 image digest and attaches the signature to the OCI registry.
4. **Release Mirroring & GitOps Tag Bump**:
   - **Harbor Replication** (or CI `skopeo`/`crane copy`) mirrors the signed image digest to **GHCR**.
   - GitLab CI updates the pinned image digest in `gitops/apps/*/deployment.yaml` with `[skip ci]` and mirrors the clean repository to GitHub.
5. **Reconciliation, Admission & Observability (CloudStack Runtime Cluster)**:
   - **Argo CD** detects the new commit in `gitops/`, applies the manifests to `k3s`, and **Kyverno** verifies the `cosign` signature before Kubernetes admits the Pod.
   - **Prometheus** scrapes the Go microservice's `/metrics` endpoint (HTTP latency histograms, curated link availability ratio, probe cycle duration) and evaluates SLO alerting rules.
   - **Grafana** renders internal dashboards over Tailscale, while `/status` on the public portal displays live sanitized telemetry from the Go microservice through **Cloudflare Tunnel**.

---

## 3. Tool-by-Tool Internals, Roles & Learning Resources

Every entry below explains **why the tool exists here**, **what happens under the hood**, **where it lives in this repo**, and **primary sources to master it deeply**.

### 3.1 GitLab CE & GitLab Runner (SCM & CI/CD Engine)
- **Role in this Platform**: Authoritative Git forge, Merge Request gatekeeper, and container-based CI/CD pipeline runner on the stoppable GCP Build VM.
- **Under the Hood**: Omnibus GitLab bundles Rails (Puma), Workhorse (Go reverse proxy handling large Git/LFS streams), Gitaly (gRPC service managing bare Git repositories on disk), Sidekiq (Redis-backed background jobs), and PostgreSQL. **GitLab Runner** long-polls GitLab over HTTPS, spawns isolated ephemeral build containers via the Docker/Kubernetes executor, mounts the job workspace volume, and streams structured job traces back.
- **Where in this Repo**: [`.gitlab-ci.yml`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/.gitlab-ci.yml), [`infra/terraform/gcp-build-vm/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/gcp-build-vm/).
- **Primary Resources**:
  - [GitLab Architecture Overview (Official Internals Docs)](https://docs.gitlab.com/ee/development/architecture.html)
  - [GitLab CI/CD Pipeline Reference](https://docs.gitlab.com/ee/ci/yaml/)
  - [Pro Git (Scott Chacon & Ben Straub — Ch. 10: Git Internals)](https://git-scm.com/book/en/v2/Git-Internals-Plumbing-and-Porcelain)

### 3.2 Harbor, Trivy & Sigstore `cosign` (OCI Registry & Supply-Chain Security)
- **Role in this Platform**: Self-hosted enterprise OCI registry storing build artifacts, blocking vulnerable images via Trivy CVE scanning, signing digests with `cosign`, and replicating verified releases to GHCR.
- **Under the Hood**: Implements the **OCI Distribution Specification**—images are content-addressed Merkle DAGs of JSON manifests referencing compressed layer tarballs by SHA256 digest. **Trivy** inspects layer filesystems (`dpkg`, `apk`, Go buildinfo, `package-lock.json`) against an offline CVE advisory database. **cosign** stores cryptographic signatures and SBOM attestations as OCI artifacts linked via digest tags or OCI Referrers API, preventing mutable-tag tampering.
- **Where in this Repo**: [`infra/terraform/gcp-build-vm/cloud-init.yaml`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/gcp-build-vm/cloud-init.yaml), [`.gitlab-ci.yml`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/.gitlab-ci.yml), [`gitops/platform/kyverno/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/platform/kyverno/).
- **Primary Resources**:
  - [OCI Image & Distribution Specifications](https://opencontainers.org/)
  - [Harbor Official Architecture & Replication Docs](https://goharbor.io/docs/)
  - [Trivy Documentation (Aqua Security)](https://aquasecurity.github.io/trivy/)
  - [Sigstore `cosign` Documentation](https://docs.sigstore.dev/cosign/overview/)

### 3.3 Kubernetes (`k3s` on CloudStack + `GKE` on GCP)
- **Role in this Platform**: Declarative container orchestrator running the persistent **Runtime Cluster** (`k3s` on 8 GB CloudStack) and the ephemeral multi-node **GKE** lab (with eBPF Dataplane v2).
- **Under the Hood**: All cluster state lives in a strongly consistent store (`etcd` via Raft on GKE; `kine` + SQLite on single-node `k3s` to save ≈600 MB RAM). Every component (`kube-scheduler`, `kube-controller-manager`, `kubelet`) communicates strictly through `kube-apiserver` using **list-watch** streams backed by in-memory informer caches, driving actual state toward desired state via level-triggered reconciliation loops. Pods isolate processes via Linux **namespaces** (`pid`, `net`, `mnt`, `uts`, `ipc`) and enforce CPU/RAM limits via **cgroups v2**.
- **Where in this Repo**: [`infra/terraform/cloudstack-runtime/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/cloudstack-runtime/), [`infra/terraform/gcp-ephemeral-gke/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/gcp-ephemeral-gke/), [`gitops/apps/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/apps/).
- **Primary Resources**:
  - [Kubernetes Official Concepts & Architecture](https://kubernetes.io/docs/concepts/architecture/)
  - [Kelsey Hightower — Kubernetes the Hard Way](https://github.com/kelseyhightower/kubernetes-the-hard-way)
  - [k3s Architecture Documentation](https://docs.k3s.io/architecture)
  - [Cilium & eBPF Architecture (GKE Dataplane v2 Foundation)](https://docs.cilium.io/en/stable/overview/intro/)
  - *Programming Kubernetes* (Michael Hausenblas & Stefan Schimanski, O'Reilly)

### 3.4 Argo CD (Declarative GitOps Controller)
- **Role in this Platform**: Pull-based deployment reconciler running inside Kubernetes that continuously compares live cluster resources against `gitops/` in the Release Mirror and auto-heals configuration drift.
- **Under the Hood**: Implemented as a set of Kubernetes Custom Resource Definitions (`Application`, `AppProject`) and controllers. `argocd-repo-server` clones Git and renders Kustomize/Helm manifests; `argocd-application-controller` diffs rendered manifests against live cluster state via Kubernetes informers and executes ordered sync waves. Because the cluster pulls from Git, CI runners never need cluster-admin `kubeconfig` credentials to push into production.
- **Where in this Repo**: [`gitops/argocd/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/argocd/).
- **Primary Resources**:
  - [Argo CD Architecture & Core Concepts](https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/)
  - [OpenGitOps Principles](https://opengitops.dev/)

### 3.5 Kyverno (Policy-as-Code & Admission Verification)
- **Role in this Platform**: Kubernetes Admission Controller that enforces `cosign` image signature verification, non-root containers, and resource limits on every Pod scheduled into the Runtime Cluster.
- **Under the Hood**: Registers a `ValidatingWebhookConfiguration` and `MutatingWebhookConfiguration` with `kube-apiserver`. Before `etcd` persists any new Pod or Deployment, `kube-apiserver` sends an `AdmissionReview` JSON payload over TLS to Kyverno, which fetches the image's OCI signature from GHCR and rejects unsigned or tampered images at admission time.
- **Where in this Repo**: [`gitops/platform/kyverno/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/platform/kyverno/).
- **Primary Resources**:
  - [Kyverno Image Verification Docs](https://kyverno.io/docs/writing-policies/verify-images/)
  - [Kubernetes Dynamic Admission Control](https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/)

### 3.6 Terraform (Multi-Cloud Infrastructure as Code)
- **Role in this Platform**: Declaratively provisions and tears down all three infrastructure environments—CloudStack Runtime VM, GCP Stoppable Build VM, and Ephemeral GKE Cluster—using modular HCL.
- **Under the Hood**: Builds a Directed Acyclic Graph (DAG) of resource dependencies from HCL, computes a three-way diff between desired HCL, recorded state (`terraform.tfstate`), and live cloud APIs via out-of-process gRPC provider plugins (`terraform-provider-google`, `terraform-provider-cloudstack`), and executes graph nodes concurrently in topological order.
- **Where in this Repo**: [`infra/terraform/cloudstack-runtime/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/cloudstack-runtime/), [`infra/terraform/gcp-build-vm/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/gcp-build-vm/), [`infra/terraform/gcp-ephemeral-gke/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/gcp-ephemeral-gke/).
- **Primary Resources**:
  - [Terraform Core Internals & Architecture](https://developer.hashicorp.com/terraform/internals)
  - [Terraform Google Provider Docs](https://registry.terraform.io/providers/hashicorp/google/latest/docs)
  - [Terraform Apache CloudStack Provider Docs](https://registry.terraform.io/providers/cloudstack/cloudstack/latest/docs)
  - *Terraform: Up & Running* (Yevgeniy Brikman, O'Reilly)

### 3.7 Prometheus, Grafana & Loki (Metrics, Alerting & Logs)
- **Role in this Platform**: Scrapes real HTTP latency histograms, Go runtime stats, Kubernetes node/pod saturation, and curated-link health probes from `services/prober`; evaluates SLO alerts; visualizes dashboards in Grafana.
- **Under the Hood**: **Prometheus** is a pull-based Time-Series Database (TSDB). Scraped samples append to an in-memory **Head Block** backed by a Write-Ahead Log (WAL) for crash recovery, then compact every 2 hours into immutable Gorilla/XOR-compressed disk blocks indexed by inverted label postings. **Loki** indexes only log stream labels (not full-text log lines) to stay memory-efficient on constrained clusters. **Grafana** queries PromQL/LogQL directly and supports static public snapshots without exposing admin credentials.
- **Where in this Repo**: [`gitops/platform/monitoring/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/platform/monitoring/), [`services/prober/internal/metrics/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/services/prober/internal/metrics/).
- **Primary Resources**:
  - [Prometheus Storage / TSDB Internals](https://prometheus.io/docs/prometheus/latest/storage/)
  - [Fabian Reinartz — Writing a Time Series Database from Scratch](https://fabxc.org/tsdb/)
  - [Google SRE Book — Monitoring Distributed Systems & Practical Alerting](https://sre.google/sre-book/monitoring-distributed-systems/)
  - [Grafana Provisioning & Dashboard-as-Code Docs](https://grafana.com/docs/grafana/latest/administration/provisioning/)

### 3.8 Cloudflare Tunnel (`cloudflared`), Ingress & `cert-manager`
- **Role in this Platform**: Exposes the public Curriculum Portal over HTTPS with **zero open inbound firewall ports** on CloudStack (surviving NAT/university firewalls), while `cert-manager` automates ACME TLS certificates for internal and GCP ingress endpoints.
- **Under the Hood**: `cloudflared` runs as an unprivileged Kubernetes Deployment that initiates outbound QUIC/HTTP2 connections to Cloudflare's nearest edge POPs, proxying public HTTPS requests into the cluster's `Ingress` / `Service` over an encrypted tunnel. **`cert-manager`** extends Kubernetes with `Certificate` and `ClusterIssuer` CRDs, solving Let's Encrypt ACME HTTP-01/DNS-01 challenges and rotating TLS `Secret`s automatically before expiration.
- **Where in this Repo**: [`gitops/platform/cloudflare-tunnel/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/platform/cloudflare-tunnel/), [`gitops/platform/cert-manager/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/platform/cert-manager/).
- **Primary Resources**:
  - [Cloudflare Tunnel Architecture Docs](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
  - [`cert-manager` Concepts & ACME Flow](https://cert-manager.io/docs/concepts/acme-orders-challenges/)

### 3.9 Tailscale / WireGuard (Private Management Plane)
- **Role in this Platform**: Zero-trust encrypted mesh VPN isolating SSH, `kube-apiserver`, GitLab admin, Harbor admin, Argo CD UI, and Grafana admin from the public internet.
- **Under the Hood**: Built on **WireGuard**—a minimal (≈4,000-line) cryptographic tunnel protocol using the Noise_IK handshake, ChaCha20-Poly1305 AEAD, and Curve25519 keys mapped directly to allowed IP prefixes (`Cryptokey Routing`). Tailscale adds an out-of-band coordination plane for key distribution, ACL enforcement, and UDP hole-punching (falling back to encrypted DERP relays behind symmetric NAT).
- **Where in this Repo**: [`infra/terraform/cloudstack-runtime/cloud-init.yaml`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/cloudstack-runtime/cloud-init.yaml), [`infra/terraform/gcp-build-vm/cloud-init.yaml`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/terraform/gcp-build-vm/cloud-init.yaml).
- **Primary Resources**:
  - [Jason A. Donenfeld — WireGuard Whitepaper (NDSS 2017)](https://www.wireguard.com/papers/wireguard.pdf)
  - [How Tailscale Works (NAT Traversal & DERP)](https://tailscale.com/blog/how-tailscale-works)

### 3.10 Mozilla SOPS + `age` (Git-Native Encrypted Secrets)
- **Role in this Platform**: Encrypts Kubernetes `Secret` values and Terraform credentials directly in Git without incurring the RAM overhead of running HashiCorp Vault on an 8 GB CloudStack node.
- **Under the Hood**: Uses **envelope encryption**—SOPS generates a random 256-bit AES-GCM data key per file, encrypts only the YAML *values* (leaving keys readable for clean Git diffs), computes a MAC over all keys+values to prevent tampering, and encrypts the data key with the operator's **X25519 `age` public key**.
- **Where in this Repo**: [`.sops.yaml`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/.sops.yaml), [`gitops/secrets/README.md`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/gitops/secrets/README.md), [`infra/scripts/bootstrap-secrets.sh`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/infra/scripts/bootstrap-secrets.sh).
- **Primary Resources**:
  - [Mozilla SOPS Documentation](https://getsops.io/docs/)
  - [Filippo Valsorda — `age` Encryption Specification](https://age-encryption.org/v1)

### 3.11 Astro SSG & Go Operational Microservice (`services/prober`)
- **Role in this Platform**: Astro compiles typed YAML curriculum files into zero-JS-by-default HTML/CSS with interactive Cytoscape.js DAG islands; the Go microservice runs concurrent link-health probes across all curated MIT/Stanford/ETH/CERN URLs and serves live `/metrics` and `/api/status`.
- **Under the Hood**: Go compiles to a statically linked ELF binary (`CGO_ENABLED=0`) placed into a **distroless** container with no shell, package manager, or libc—minimizing both CVE surface and RAM (<25 MB RSS). Bounded worker-pool goroutines probe curated URLs with per-request `context.WithTimeout`, exporting Prometheus `Histogram` and `Gauge` collectors safely under atomic/RWMutex snapshots.
- **Where in this Repo**: [`portal/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/portal/), [`services/prober/`](https://github.com/Archer-SN/ce-polymath-platform/blob/main/services/prober/).
- **Primary Resources**:
  - [Astro Islands Architecture](https://docs.astro.build/en/concepts/islands/)
  - [Go Memory Model & Effective Go](https://go.dev/doc/effective_go)
  - [Prometheus Go Client Instrumentation Best Practices](https://prometheus.io/docs/practices/instrumentation/)

---

## 4. Day-2 Operational Runbooks

### Stretching Your 10,000 THB GCP Credits (Start/Stop Workflow)
```bash
# Start GitLab CE + Harbor Build VM before a coding/release session
./infra/scripts/gcp-build-vm.sh start

# Push changes over Tailscale -> GitLab CI validates, scans in Harbor, signs, mirrors to GHCR/GitHub
git push gitlab main

# Stop Build VM immediately after session (idle disk cost ~ $5/mo; CloudStack stays online!)
./infra/scripts/gcp-build-vm.sh stop
```

### Spinning Up & Tearing Down the Ephemeral GKE Cluster
```bash
terraform -chdir=infra/terraform/gcp-ephemeral-gke init
terraform -chdir=infra/terraform/gcp-ephemeral-gke apply
# Run multi-node Cilium / HPA / chaos / Grafana demos...
terraform -chdir=infra/terraform/gcp-ephemeral-gke destroy
```
