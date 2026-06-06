# Google Cloud VPC Network
resource "google_compute_network" "vpc_network" {
  name                    = "${var.environment}-gcp-vpc"
  auto_create_subnetworks = false
}

# GCP Custom Subnet
resource "google_compute_subnetwork" "subnet" {
  name          = "${var.environment}-gcp-subnet"
  ip_cidr_range = "10.10.1.0/24"
  region        = var.gcp_region
  network       = google_compute_network.vpc_network.id
}

# Firewall rules for web traffic
resource "google_compute_firewall" "allow_web" {
  name    = "${var.environment}-allow-web-traffic"
  network = google_compute_network.vpc_network.name

  allow {
    protocol = "tcp"
    ports    = ["80", "443", "22", "3000"]
  }

  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["web-server"]
}

# Google Cloud Storage (GCS) Bucket for Database Backups & S3 Sync
resource "google_storage_bucket" "backup_bucket" {
  name          = "multi-cloud-dr-backups-${var.gcp_project_id}-gcs-bucket"
  location      = var.gcp_region
  force_destroy = true

  versioning {
    enabled = true
  }

  lifecycle_rule {
    condition {
      age = 30
    }
    action {
      type = "Delete"
    }
  }
}

# Service Account for VM instance to write backups to GCS
resource "google_service_account" "dr_sa" {
  account_id   = "multi-cloud-dr-sa"
  display_name = "Disaster Recovery VM Service Account"
}

# IAM Role bindings for the GCS backup bucket access
resource "google_storage_bucket_iam_member" "sa_storage_admin" {
  bucket = google_storage_bucket.backup_bucket.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.dr_sa.email}"
}

# Compute Engine DR Instance (Failover Node)
resource "google_compute_instance" "dr_web" {
  name         = "${var.environment}-dr-web-server"
  machine_type = var.gcp_machine_type
  zone         = "${var.gcp_region}-a"

  tags = ["web-server"]

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-11"
      size  = 20
    }
  }

  network_interface {
    subnetwork = google_compute_subnetwork.subnet.name

    access_config {
      // Allocate ephemeral external IP to allow connection
    }
  }

  metadata_startup_script = <<-EOF
    #!/bin/bash
    apt-get update
    apt-get install -y nodejs npm git postgresql-client
    
    # Create web folder
    mkdir -p /var/www/app
    cd /var/www/app
    # (Restore process from GCS will be pulled here in actual disaster scenario)
    EOF

  service_account {
    email  = google_service_account.dr_sa.email
    scopes = ["cloud-platform"]
  }

  labels = {
    environment = var.environment
    cloud       = "gcp"
  }
}
