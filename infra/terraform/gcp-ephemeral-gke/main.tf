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
}

# Ephemeral multi-node GKE cluster (ADR-0005):
# Provision via `terraform apply` for multi-node Cilium eBPF / HPA / observability demos,
# then run `terraform destroy` immediately after to keep idle cost at $0.
resource "google_container_cluster" "demo_gke" {
  name                     = var.cluster_name
  location                 = var.zone
  remove_default_node_pool = true
  initial_node_count       = 1
  deletion_protection      = false

  # Enable GKE Dataplane v2 (Cilium eBPF CNI + built-in NetworkPolicy enforcement)
  datapath_provider = "ADVANCED_DATAPATH"

  ip_allocation_policy {}

  workload_identity_config {
    workload_pool = "${var.project_id}.svc.id.goog"
  }

  release_channel {
    channel = "REGULAR"
  }
}

resource "google_container_node_pool" "demo_nodes" {
  name       = "spot-demo-pool"
  location   = var.zone
  cluster    = google_container_cluster.demo_gke.name
  node_count = var.node_count

  node_config {
    machine_type = var.node_machine_type
    spot         = var.use_spot_nodes
    disk_size_gb = 30
    disk_type    = "pd-standard"

    oauth_scopes = [
      "https://www.googleapis.com/auth/cloud-platform"
    ]

    labels = {
      role       = "ephemeral-demo"
      managed-by = "terraform"
    }
  }
}
