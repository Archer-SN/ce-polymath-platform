# Partitioned Monorepo, Cloudflare Tunnel Ingress, and SOPS/age Secrets

Status: accepted

All application, curriculum, infrastructure, and GitOps code lives in a single partitioned monorepo (`portal/`, `services/prober/`, `infra/terraform/`, `gitops/`, `docs/`) with GitLab CI path filters and `[skip ci]` tag bumps to avoid GitOps loops. Public HTTPS ingress to the CloudStack Runtime Cluster uses Cloudflare Tunnel (`cloudflared`) fronting an in-cluster Ingress (paired with `cert-manager` for internal/GCP ACME TLS), and encrypted secrets are committed via Mozilla SOPS + `age`.

## Considered Options

- **Multi-repo GitOps + HashiCorp Vault + Cloud LoadBalancer**: Mirrors large enterprise layouts, but adds significant RAM overhead (Vault on an 8 GB node), requires a public static IP/paid LoadBalancer on CloudStack, and fragments a solo portfolio across repositories.
- **Partitioned monorepo + Cloudflare Tunnel + SOPS/`age` (chosen)**: Requires zero open inbound firewall ports on CloudStack (working reliably even behind NAT), consumes near-zero secret-management RAM, keeps Git history cohesive for portfolio reviewers, and remains cleanly separable into multiple repos later.
