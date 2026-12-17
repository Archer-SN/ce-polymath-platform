output "instance_name" {
  value       = google_compute_instance.build_plane.name
  description = "Stoppable GCP Build VM name."
}

output "zone" {
  value       = google_compute_instance.build_plane.zone
  description = "GCP zone for start/stop commands."
}
