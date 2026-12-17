# Encrypted Secrets Workflow (Mozilla SOPS + age)

Per [ADR-0006](../../docs/adr/0006-monorepo-cloudflare-tunnel-and-sops-secrets.md), plaintext Kubernetes `Secret` manifests are **never** committed to Git.

## Bootstrap Steps

1. Generate your local X25519 `age` keypair:
   ```bash
   ./infra/scripts/bootstrap-secrets.sh
   ```
2. Update `.sops.yaml` with the generated public key (`age1...`).
3. Create and encrypt the Cloudflare Tunnel secret (leaving keys readable for Git diffs while encrypting `data`/`stringData`):
   ```bash
   cat <<'EOF' > gitops/secrets/cloudflare-tunnel.enc.yaml
   apiVersion: v1
   kind: Secret
   metadata:
     name: cloudflare-tunnel-secret
     namespace: polymath-platform
   type: Opaque
   stringData:
     token: "PASTE_CLOUDFLARE_TUNNEL_TOKEN_HERE"
   EOF

   sops -e -i gitops/secrets/cloudflare-tunnel.enc.yaml
   ```
4. Apply decrypted secrets into the cluster (or wire KSOPS into Argo CD):
   ```bash
   sops -d gitops/secrets/cloudflare-tunnel.enc.yaml | kubectl apply -f -
   ```
