# Multi-Cloud Disaster Recovery System (AWS + GCP)

An enterprise-grade, automated **Multi-Cloud Disaster Recovery (DR) Solution** designed to maximize application availability and secure data durability through cross-cloud redundancy and automated failover mechanics between **Amazon Web Services (AWS)** and **Google Cloud Platform (GCP)**.

This repository contains:
1. **Infrastructure as Code (IaC)**: Production-ready Terraform configurations deploying network topologies, server instances, databases, and buckets on both AWS and GCP.
2. **Disaster Recovery Automation**: Core scripts automating PostgreSQL backup compression/encryption, MD5 verification, S3-to-GCS asset sync, active health monitoring, and Route 53 DNS updates.
3. **DR Simulation Control Panel**: An interactive full-stack Node.js application displaying system topologies, performance metrics, real-time logging telemetry, and outage failure triggers.

---

## 🏗️ Multi-Cloud Architecture

The application is deployed on a primary active environment in AWS and leverages GCP as a warm standby site for recovery.

```mermaid
graph TD
    User([End User]) -->|1. Requests| DNS{Route 53 DNS / Resolver}
    
    subgraph AWS_Region [AWS Region - Active Primary]
        DNS -->|Active Path| EC2[EC2 Web Server]
        EC2 -->|Read / Write| RDS[(RDS PostgreSQL)]
        EC2 -->|Writes Uploads| S3[S3 Assets Bucket]
    end

    subgraph GCP_Region [GCP Region - Standby DR Site]
        DNS -.->|Failover Path| GCE[Compute Engine VM]
        GCE -.->|Restores Dump| CloudSQL[(Cloud SQL Standby)]
        GCS[GCP Cloud Storage Bucket]
    end

    %% Backup Sync pipelines
    RDS -->|2. Hourly pg_dump| SyncScript[DR Backup Agent]
    S3 -->|3. MD5 Asset Sync| SyncScript
    SyncScript -->|4. Push Backup| GCS
    
    %% Monitoring pipeline
    MonitorDaemon[Health Monitor Daemon] -->|5. Pings| EC2
    MonitorDaemon -->|6. If Fails 3x| DNS
    MonitorDaemon -->|7. Promotes Standby| GCE
```

### Key Performance Targets (SLA)
* **RTO (Recovery Time Objective)**: **< 2 minutes** (Automated health monitoring detects AWS outage, triggers Route 53 DNS update, promotes standby GCP SQL, and shifts customer traffic).
* **RPO (Recovery Point Objective)**: **< 1 hour** for S3 file storage (continuous replication) and **< 24 hours** for relational database records (nightly snapshots + write logs).

---

## 📂 Repository Structure

```
├── terraform/                # Infrastructure as Code
│   ├── providers.tf          # Terraform providers (AWS, Google)
│   ├── variables.tf          # Global variables and configuration inputs
│   ├── aws_infra.tf          # AWS: VPC, EC2, RDS PostgreSQL, S3, IAM, CloudWatch
│   ├── gcp_infra.tf          # GCP: VPC, Compute VM, GCS Buckets, IAM SA
│   └── outputs.tf            # Output parameters (public IPs, database endpoints)
├── scripts/                  # DR & Automation Scripts
│   ├── backup_db.sh          # PostgreSQL backup, compression (gzip) & hash validation
│   ├── sync_gcs.py           # S3-to-GCS asset sync (MD5 duplicate matching)
│   ├── health_monitor.py     # Daemon pinging active hosts to catch timeouts
│   └── failover_dns.py       # Orchestration script that re-routes Route 53 and promotes DB
└── app/                      # DR Control Panel (Full-Stack application)
    ├── server.js             # Express API server (simulated & live pipelines)
    ├── package.json          # Node dependencies
    ├── .env.example          # Environment variables template
    └── public/               # Frontend Assets (Glassmorphic control panel)
        ├── index.html        # Interactive network map, console logger & switches
        ├── styles.css        # Premium custom CSS animations and dark styles
        └── app.js            # Client-side web socket/SSE streams and states
```

---

## 🛠️ Disaster Recovery Workflows

### 1. Database Backup Pipeline (`backup_db.sh`)
- Dumps database tables from the active PostgreSQL instance.
- Compresses files using `gzip` to minimize network transfer costs.
- Generates an `MD5` checksum to verify file integrity.
- Leverages the Google Cloud Storage CLI or Python SDK to upload the bundle directly to a private GCS bucket.

### 2. Cross-Cloud Storage Synchronization (`sync_gcs.py`)
- Continuously scans files inside the active AWS S3 bucket.
- Compares metadata and ETags/MD5 checksums against objects stored in Google Cloud Storage.
- Synchronizes missing or updated assets while bypassing unmodified files to prevent redundant ingress/egress fees.

### 3. Failover Orchestration (`health_monitor.py` + `failover_dns.py`)
- Pings the active application endpoint. If the server fails to respond to 3 consecutive health checks:
  1. Issues high-severity alerts.
  2. Modifies Route 53 resource record sets to point the global domain name to the GCP Compute Engine IP.
  3. Promotes the database replication target or downloads the latest GCS backup to launch the warm-standby GCP application.

---

## 🚀 Getting Started

To run the project locally, you can use the **DR Simulation Dashboard**. It runs in a zero-credentials **Simulation Mode** out of the box, allowing you to trigger simulated outages and witness automated backups, checksum validations, and DNS redirection in real time.

### Prerequisites
- Node.js (v14 or higher)
- Python (v3 or higher)
- Bash-compliant shell (optional, for running production scripts directly)

### Installation & Run

1. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/multi-cloud-recovery.git
   cd multi-cloud-recovery
   ```

2. Install dependencies:
   ```bash
   cd app
   npm install
   ```

3. Start the application:
   ```bash
   npm start
   ```

4. Open [http://localhost:3000](http://localhost:3000) in your web browser.

---

## ⚙️ Running in Live Production Mode

To deploy and execute these actions against actual cloud infrastructure:

1. **Deploy Terraform**:
   - Install Terraform.
   - Configure your local AWS credentials (`aws configure`) and GCP credentials (`gcloud auth application-default login`).
   - Run deployment commands:
     ```bash
     cd terraform
     terraform init
     terraform plan
     terraform apply
     ```

2. **Configure App Environment Variables**:
   - Copy the environment template:
     ```bash
     cd ../app
     cp .env.example .env
     ```
   - Edit the `.env` file and replace variables with the outputs from your Terraform execution (public IPs, database endpoints, bucket names).

3. **Start the Live Dashboard & Monitors**:
   - Start the server:
     ```bash
     npm start
     ```
   - Start the background health monitor daemon:
     ```bash
     python ../scripts/health_monitor.py
     ```
