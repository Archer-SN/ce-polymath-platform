terraform {
  required_version = ">= 1.6.0"

  required_providers {
    cloudstack = {
      source  = "cloudstack/cloudstack"
      version = "~> 0.5"
    }
  }
}

provider "cloudstack" {
  api_url    = var.cloudstack_api_url
  api_key    = var.cloudstack_api_key
  secret_key = var.cloudstack_secret_key
}

resource "cloudstack_instance" "runtime_k3s" {
  name             = var.instance_name
  service_offering = var.service_offering # 4 vCPU / 8 GB RAM offering
  template         = var.os_template
  zone             = var.zone
  network_id       = var.network_id
  keypair          = var.ssh_keypair

  user_data = templatefile("${path.module}/cloud-init.yaml", {
    tailscale_auth_key = var.tailscale_auth_key
    hostname           = var.instance_name
  })
}
