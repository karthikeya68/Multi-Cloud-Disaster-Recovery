output "aws_web_public_ip" {
  description = "Public IP of the primary AWS EC2 web server"
  value       = aws_instance.web.public_ip
}

output "gcp_web_public_ip" {
  description = "Public IP of the GCP DR Compute Engine web server"
  value       = google_compute_instance.dr_web.network_interface[0].access_config[0].nat_ip
}

output "aws_rds_endpoint" {
  description = "Database connection endpoint for primary RDS PostgreSQL instance"
  value       = aws_db_instance.postgres.endpoint
}

output "aws_s3_bucket_name" {
  description = "Name of the primary AWS S3 Assets bucket"
  value       = aws_s3_bucket.assets.id
}

output "gcp_gcs_bucket_name" {
  description = "Name of the GCP Cloud Storage backups bucket"
  value       = google_storage_bucket.backup_bucket.name
}
