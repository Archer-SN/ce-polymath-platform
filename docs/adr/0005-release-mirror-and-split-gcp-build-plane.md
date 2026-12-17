# Release Mirror Boundary and Split GCP Build Plane

Status: accepted

The GCP **Build Plane** is split into two Terraform-managed lifecycles: a **stoppable persistent Build VM** (`e2-standard-4`, 4 vCPU / 16 GB RAM) hosting GitLab CE, GitLab Runner, and Harbor (retaining repos, CI history, and scan metadata on persistent disk across stop/start cycles), and an **ephemeral multi-node GKE cluster** created only for multi-node Kubernetes/Cilium/observability labs and demos. Passing, Trivy-scanned, cosign-signed releases replicate from Harbor and GitLab to a public **Release Mirror** (GHCR + GitHub GitOps mirror) which the CloudStack **Runtime Cluster** pulls from.

## Considered Options

- **CloudStack pulling directly from GCP Harbor/GitLab**: Fails with `ImagePullBackOff` and Argo CD `ComparisonError` whenever GCP is stopped to conserve credits.
- **Destroying and recreating GitLab + Harbor via Terraform every session**: Minimizes idle disk cost (~ \$5/month), but incurs 10–15 minutes of painful bootstrap and restore overhead on every working session.
- **Split stoppable Build VM + ephemeral GKE + Release Mirror (chosen)**: Keeps idle GCP cost near ~ \$5/month, gives instant start/stop for GitLab + Harbor, demonstrates both self-managed k3s (CloudStack) and managed GKE (GCP), keeps CloudStack 100% immune to GCP shutdowns, and gives recruiters public read access to the mirrored portfolio code.
