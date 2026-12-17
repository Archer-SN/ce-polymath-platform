#!/usr/bin/env bash
set -euo pipefail

# Generates a local X25519 age keypair for Mozilla SOPS (ADR-0006).
# NEVER commit ~/.config/sops/age/keys.txt to Git!

KEY_DIR="${HOME}/.config/sops/age"
KEY_FILE="${KEY_DIR}/keys.txt"

mkdir -p "$KEY_DIR"
if [[ -f "$KEY_FILE" ]]; then
  echo "age key already exists at $KEY_FILE"
else
  age-keygen -o "$KEY_FILE"
  chmod 600 "$KEY_FILE"
  echo "Generated new age keypair at $KEY_FILE"
fi

PUB_KEY=$(grep '^# public key:' "$KEY_FILE" | awk '{print $4}')
echo ""
echo "Paste this public key into .sops.yaml:"
echo "  $PUB_KEY"
echo ""
echo "Then encrypt a secret manifest with:"
echo "  sops -e -i gitops/secrets/cloudflare-tunnel.enc.yaml"
