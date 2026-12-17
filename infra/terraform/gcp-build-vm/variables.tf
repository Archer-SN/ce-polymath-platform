variable "project_id" {
  type        = string
  description = "GCP Project ID funded by your 10,000 THB credits."
}

variable "region" {
  type        = string
  default     = "asia-southeast1"
  description = "GCP region (Singapore — lowest latency to Thailand)."
}

variable "zone" {
  type        = string
  default     = "asia-southeast1-b"
  description = "GCP zone."
}

variable "instance_name" {
  type        = string
  default     = "polymath-build-vm"
  description = "Name of the stoppable GCP Build VM."
}

variable "machine_type" {
  type        = string
  default     = "e2-standard-4"
  description = "4 vCPU / 16 GB RAM (~$0.13/hr active, $0/hr stopped)."
}

variable "disk_size_gb" {
  type        = number
  default     = 50
  description = "Persistent disk size retaining GitLab CE and Harbor state across stop/start."
}

variable "gitlab_hostname" {
  type        = string
  default     = "polymath-build-vm.tailnet.ts.net"
  description = "Private Tailscale MagicDNS hostname for GitLab CE & Harbor."
}

variable "tailscale_auth_key" {
  type        = string
  sensitive   = true
  description = "Tailscale auth key for private Build Plane access."
}
