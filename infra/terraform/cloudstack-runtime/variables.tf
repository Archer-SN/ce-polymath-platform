variable "cloudstack_api_url" {
  type        = string
  description = "Apache CloudStack API endpoint URL."
}

variable "cloudstack_api_key" {
  type        = string
  sensitive   = true
  description = "CloudStack API key."
}

variable "cloudstack_secret_key" {
  type        = string
  sensitive   = true
  description = "CloudStack secret key."
}

variable "instance_name" {
  type        = string
  default     = "polymath-runtime-k3s"
  description = "Hostname for the 4 vCPU / 8 GB CloudStack Runtime Cluster node."
}

variable "service_offering" {
  type        = string
  description = "CloudStack compute offering matching 4 vCPU / 8 GB RAM."
}

variable "os_template" {
  type        = string
  description = "Ubuntu 24.04 LTS / Debian 12 CloudStack template name or ID."
}

variable "zone" {
  type        = string
  description = "Target CloudStack zone name."
}

variable "network_id" {
  type        = string
  description = "Target CloudStack guest network UUID."
}

variable "ssh_keypair" {
  type        = string
  description = "Pre-registered SSH keypair name in CloudStack."
}

variable "tailscale_auth_key" {
  type        = string
  sensitive   = true
  description = "Reusable/ephemeral Tailscale auth key for private management plane access (ADR-0004)."
}
