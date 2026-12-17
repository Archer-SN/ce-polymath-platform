variable "project_id" {
  type        = string
  description = "GCP Project ID."
}

variable "region" {
  type        = string
  default     = "asia-southeast1"
  description = "GCP region."
}

variable "zone" {
  type        = string
  default     = "asia-southeast1-b"
  description = "Zonal GKE cluster avoids 3x regional control-plane / node duplication during demos."
}

variable "cluster_name" {
  type        = string
  default     = "polymath-ephemeral-gke"
  description = "Name of the ephemeral multi-node GKE demo cluster."
}

variable "node_count" {
  type        = number
  default     = 2
  description = "Number of worker nodes for multi-node scheduling & PDB demos."
}

variable "node_machine_type" {
  type        = string
  default     = "e2-standard-2"
  description = "2 vCPU / 8 GB RAM per worker node."
}

variable "use_spot_nodes" {
  type        = bool
  default     = true
  description = "Use GCP Spot VMs (~60-70% cheaper) to stretch 10,000 THB credits."
}
