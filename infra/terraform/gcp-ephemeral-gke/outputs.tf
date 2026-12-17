output "cluster_name" {
  value = google_container_cluster.demo_gke.name
}

output "get_credentials_cmd" {
  value = "gcloud container clusters get-credentials ${google_container_cluster.demo_gke.name} --zone ${var.zone} --project ${var.project_id}"
}
