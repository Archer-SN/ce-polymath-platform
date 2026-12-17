# Two-Tier Hybrid Topology: CloudStack Runtime Cluster + On-Demand GCP Build Plane

Status: accepted

We split the Delivery Platform across two tiers: a lean, persistent single-node k3s **Runtime Cluster** on CloudStack (4 vCPU / 8 GB RAM) hosting the Curriculum Portal, operational microservice, Argo CD, and lightweight Prometheus/Grafana, paired with an on-demand, Terraform-managed **Build Plane** on GCP (funded by 10,000 THB credits) hosting GitLab CE, GitLab Runner, Harbor (with Trivy & cosign), and a multi-node Kubernetes lab.

## Considered Options

- **All-in on CloudStack (8 GB RAM)**: Running GitLab CE (~4–5 GB), Harbor (~2.5–3 GB), Kubernetes, and Prometheus/Grafana/Loki (~2.5–3.5 GB) simultaneously exceeds 8 GB RAM and causes chronic OOM kills. Replacing GitLab/Harbor with lighter substitutes (Forgejo/Zot) avoids OOMs but drops target resume tools.
- **All-in 24/7 on GCP**: A 16–24 GB RAM stack runs cleanly on GCP, but continuous uptime exhausts 10,000 THB (~ \$285) credits within weeks.
- **Two-tier hybrid (chosen)**: Keeps CloudStack comfortably under 4.5 GB RAM while stretching 10,000 THB of GCP credits across ~700–1,000 active hours by spinning up or stopping the Build Plane on demand.

## Consequences

- The Runtime Cluster must continue serving its last synced container images cleanly while the GCP Build Plane (GitLab + Harbor) is powered off.
- Infrastructure-as-Code must remain cleanly modularized across both CloudStack and GCP providers.
