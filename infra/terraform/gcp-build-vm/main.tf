terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
  zone    = var.zone
}

# Stoppable persistent Build VM (ADR-0005):
# - 4 vCPU / 16 GB RAM (e2-standard-4) comfortably holds GitLab CE + Runner + Harbor + Trivy.
# - Stop when idle (`./infra/scripts/gcp-build-vm.sh stop`): compute drops to $0/hr,
#   persistent disk retains all repos/CI logs/Harbor artifacts for ~$5/month.
# - Zero public ingress firewall rules: managed strictly via Tailscale VPN (ADR-0004).
resource "google_compute_instance" "build_plane" {
  name                      = var.instance_name
  machine_type              = var.machine_type
  zone                      = var.zone
  allow_stopping_for_update = true

  boot_disk {
    auto_delete = false
    initialize_params {
      image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"
      size  = var.disk_size_gb
      type  = "pd-balanced"
    }
  }

  network_interface {
    network = "default"
    # Ephemeral external IP for outbound package pulls, GHCR replication, and Tailscale DERP;
    # zero inbound firewall ports are opened on GCP VPC.
    access_config {}
  }

  metadata = {
    user-data = templatefile("${path.module}/cloud-init.yaml", {
      tailscale_auth_key = var.tailscale_auth_key
      hostname           = var.instance_name
      gitlab_hostname    = var.gitlab_hostname
    })
  }

  labels = {
    role       = "build-plane"
    managed-by = "terraform"
    cost-mode  = "stoppable"
  }
}
