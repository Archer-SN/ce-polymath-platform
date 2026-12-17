#!/usr/bin/env bash
set -euo pipefail

# One-command lifecycle manager for the stoppable GCP Build VM (ADR-0005).
# Keeps GitLab CE + Harbor persistent on disk (~$5/mo idle) and burns ~$0.13/hr ONLY while running.

ACTION="${1:-status}"
INSTANCE="${GCP_BUILD_VM_NAME:-polymath-build-vm}"
ZONE="${GCP_BUILD_VM_ZONE:-asia-southeast1-b}"
PROJECT="${GCP_PROJECT_ID:?Set GCP_PROJECT_ID before running this script}"

case "$ACTION" in
  start)
    echo "Starting GCP Build VM ($INSTANCE in $ZONE)..."
    gcloud compute instances start "$INSTANCE" --zone="$ZONE" --project="$PROJECT"
    echo "VM started. Access GitLab CE & Harbor over Tailscale once boot completes (~45s)."
    ;;
  stop)
    echo "Stopping GCP Build VM ($INSTANCE in $ZONE) to conserve GCP credits..."
    gcloud compute instances stop "$INSTANCE" --zone="$ZONE" --project="$PROJECT"
    echo "VM stopped. CloudStack Runtime Cluster continues serving from Release Mirror."
    ;;
  status)
    gcloud compute instances describe "$INSTANCE" --zone="$ZONE" --project="$PROJECT" \
      --format="table(name,zone.basename(),machineType.basename(),status)"
    ;;
  *)
    echo "Usage: $0 {start|stop|status}"
    exit 1
    ;;
esac
