output "instance_id" {
  value       = cloudstack_instance.runtime_k3s.id
  description = "CloudStack Runtime Cluster VM ID."
}

output "private_ip" {
  value       = cloudstack_instance.runtime_k3s.ip_address
  description = "Internal CloudStack IP address (manage strictly over Tailscale VPN)."
}
