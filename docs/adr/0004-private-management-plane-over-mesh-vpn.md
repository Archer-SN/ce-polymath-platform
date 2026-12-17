# Private Management Plane Over Mesh VPN

Status: accepted

All administrative and control-plane endpoints—SSH, `kube-apiserver`, GitLab admin, Harbor admin, and Argo CD UI—are isolated behind a private mesh VPN (Tailscale or WireGuard) with zero direct exposure on public IPs. Only HTTPS traffic to the public Curriculum Portal (including the Platform Architecture Guide and sanitized read-only status/metrics views) is exposed publicly.

## Considered Options

- **Public subdomains with reverse-proxy auth**: Convenient browser access from anywhere, but exposes self-hosted GitLab and Harbor to continuous automated scanning, brute-force traffic, and zero-day CVE risk.
- **Private mesh VPN management plane (chosen)**: Minimizes public attack surface, simplifies secure cross-cloud connectivity between the CloudStack Runtime Cluster and the on-demand GCP Build Plane, and demonstrates zero-trust operational hygiene.
