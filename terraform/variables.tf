variable "aws_region" {
  type        = string
  description = "Primary AWS region for deployment"
  default     = "us-east-1"
}

variable "gcp_region" {
  type        = string
  description = "Secondary GCP region for Disaster Recovery"
  default     = "us-central1"
}

variable "gcp_project_id" {
  type        = string
  description = "GCP Project ID"
  default     = "multi-cloud-dr-portfolio"
}

variable "environment" {
  type        = string
  description = "Deployment environment name"
  default     = "production"
}

variable "aws_instance_type" {
  type        = string
  description = "AWS EC2 instance type for the primary application"
  default     = "t3.micro"
}

variable "gcp_machine_type" {
  type        = string
  description = "GCP Compute Engine machine type for failover application"
  default     = "e2-micro"
}

variable "db_username" {
  type        = string
  description = "Database admin username"
  default     = "dbadmin"
}

variable "db_password" {
  type        = string
  description = "Database admin password"
  sensitive   = true
  default     = "SecurePass123!"
}
