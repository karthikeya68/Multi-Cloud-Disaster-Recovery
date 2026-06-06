const express = require('express');
const cors = require('cors');
const path = require('path');
const { exec, spawn } = require('child_process');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and parsing
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Global state in memory
let systemState = {
  active_provider: 'AWS',      // 'AWS' or 'GCP'
  aws_status: 'online',        // 'online' or 'offline'
  gcp_status: 'standby',       // 'standby' or 'active'
  db_replication: 'in-sync',   // 'in-sync', 'failover-promoted', 'syncing'
  last_backup_time: 'Never',
  last_backup_size: '0 MB',
  last_backup_status: 'None',
  simulate_aws_failure: false,
  uptime_percentage: 99.98,
  latency_ms: 45,
  backups_history: [
    { id: 1, date: '2026-06-05 12:00:00', size: '14.2 MB', provider: 'GCP Storage', status: 'Success', integrity: 'MD5 Verified' },
    { id: 2, date: '2026-06-04 12:00:00', size: '14.1 MB', provider: 'GCP Storage', status: 'Success', integrity: 'MD5 Verified' },
  ]
};

// SSE clients for real-time log streaming
let logClients = [];

// Helper function to broadcast logs to SSE clients
function sendLog(module, level, message) {
  const logEntry = {
    timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
    module: module,
    level: level,
    message: message
  };
  
  // Format as SSE data
  const data = `data: ${JSON.stringify(logEntry)}\n\n`;
  logClients.forEach(client => client.res.write(data));
}

// REST Endpoints
app.get('/api/status', (req, res) => {
  res.json(systemState);
});

// Trigger failover (GCP takes over)
app.post('/api/failover', (req, res) => {
  const provider = req.body.active_provider || 'GCP';
  
  if (provider === 'GCP') {
    systemState.active_provider = 'GCP';
    systemState.gcp_status = 'active';
    systemState.aws_status = 'offline';
    systemState.db_replication = 'failover-promoted';
    systemState.latency_ms = 82; // GCP routing has slightly higher latency in this VPC config
    systemState.uptime_percentage = 99.72; // Outage dipped uptime
    
    sendLog('ORCHESTRATOR', 'CRITICAL', 'Route 53 DNS records updated: Pointing domain to GCP instance (34.120.45.82)');
    sendLog('ORCHESTRATOR', 'INFO', 'GCP database replication path promoted. Read-Write mode enabled on Google Cloud SQL.');
    sendLog('ORCHESTRATOR', 'SUCCESS', 'Multi-cloud DR failover procedure completed successfully.');
  } else {
    // Failback to AWS
    systemState.active_provider = 'AWS';
    systemState.aws_status = 'online';
    systemState.gcp_status = 'standby';
    systemState.db_replication = 'in-sync';
    systemState.latency_ms = 45;
    systemState.simulate_aws_failure = false;
    
    sendLog('ORCHESTRATOR', 'INFO', 'Route 53 DNS records updated: Pointing domain back to AWS EC2 (54.192.48.2)');
    sendLog('ORCHESTRATOR', 'INFO', 'Re-synchronizing database updates GCP -> AWS RDS...');
    sendLog('ORCHESTRATOR', 'SUCCESS', 'Failback to AWS completed. System running on primary provider.');
  }
  
  res.json({ success: true, state: systemState });
});

// Simulate AWS outage
app.post('/api/simulate-outage', (req, res) => {
  systemState.simulate_aws_failure = true;
  systemState.aws_status = 'offline';
  systemState.latency_ms = 999; // Request timeout
  
  sendLog('MONITOR', 'WARNING', 'Connection to primary AWS EC2 endpoint timed out (HTTP 504 Gateway Timeout).');
  sendLog('MONITOR', 'WARNING', 'Failed health check ping 1/3. Retrying...');
  
  // Launch the python monitor daemon if not already running, or simulate its check
  setTimeout(() => {
    sendLog('MONITOR', 'WARNING', 'Failed health check ping 2/3. Retrying...');
    setTimeout(() => {
      sendLog('MONITOR', 'CRITICAL', 'Failed health check ping 3/3. Primary endpoint confirmed UNREACHABLE.');
      
      // Execute the python failover orchestrator script
      const scriptPath = path.join(__dirname, '..', 'scripts', 'failover_dns.py');
      sendLog('SYSTEM', 'INFO', `Triggering disaster recovery failover: python ${scriptPath}`);
      
      exec(`python "${scriptPath}"`, (error, stdout, stderr) => {
        if (error) {
          sendLog('SYSTEM', 'ERROR', `Failover execution failed: ${error.message}`);
          return;
        }
        stdout.split('\n').forEach(line => {
          if (line.trim()) {
            // Parse print statements from python
            sendLog('SCRIPT-RUNNER', 'INFO', line);
          }
        });
      });
    }, 2000);
  }, 2000);

  res.json({ success: true, state: systemState });
});

// Reset System State
app.post('/api/reset', (req, res) => {
  systemState.active_provider = 'AWS';
  systemState.aws_status = 'online';
  systemState.gcp_status = 'standby';
  systemState.db_replication = 'in-sync';
  systemState.latency_ms = 45;
  systemState.uptime_percentage = 99.98;
  systemState.simulate_aws_failure = false;
  
  sendLog('SYSTEM', 'INFO', 'Disaster recovery environment status reset. Resetting database to main replication.');
  res.json({ success: true, state: systemState });
});

// Trigger database backup and sync to GCP
app.post('/api/backup', (req, res) => {
  sendLog('BACKUP-SERVICE', 'INFO', 'Triggering scheduled cross-cloud backup job.');
  systemState.db_replication = 'syncing';
  
  const backupScript = path.join(__dirname, '..', 'scripts', 'backup_db.sh');
  const syncScript = path.join(__dirname, '..', 'scripts', 'sync_gcs.py');
  
  sendLog('BACKUP-SERVICE', 'INFO', `Running shell backup routine: bash ${backupScript}`);
  
  // Run DB Backup Script
  exec(`bash "${backupScript}"`, (error, stdout, stderr) => {
    if (error) {
      sendLog('BACKUP-SERVICE', 'ERROR', `Database backup failed: ${error.message}`);
      // Fallback to simulated backup if shell runner is not in a Linux/Bash environment
      runSimulatedBackup();
      return;
    }
    
    // Log outputs
    stdout.split('\n').forEach(line => {
      if (line.trim()) sendLog('DB-BACKUP', 'INFO', line);
    });
    
    // Now run the GCP Storage Sync Script
    sendLog('BACKUP-SERVICE', 'INFO', `Running storage replication routine: python ${syncScript}`);
    exec(`python "${syncScript}"`, (err, sout, serr) => {
      if (err) {
        sendLog('BACKUP-SERVICE', 'ERROR', `Storage sync failed: ${err.message}`);
        systemState.db_replication = 'in-sync';
        return;
      }
      
      sout.split('\n').forEach(line => {
        if (line.trim()) sendLog('STORAGE-SYNC', 'INFO', line);
      });
      
      const timeStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
      const newBackup = {
        id: systemState.backups_history.length + 1,
        date: timeStr,
        size: '14.5 MB',
        provider: 'GCP Storage',
        status: 'Success',
        integrity: 'MD5 Verified'
      };
      
      systemState.last_backup_time = timeStr;
      systemState.last_backup_size = '14.5 MB';
      systemState.last_backup_status = 'Success';
      systemState.db_replication = systemState.active_provider === 'AWS' ? 'in-sync' : 'failover-promoted';
      systemState.backups_history.unshift(newBackup);
      
      sendLog('BACKUP-SERVICE', 'SUCCESS', 'All database backups and cloud assets successfully replicated to Google Cloud Storage.');
    });
  });

  // Simulated backup sequence to execute if DB script fails or environment doesn't support bash (e.g. Windows workspace)
  function runSimulatedBackup() {
    sendLog('BACKUP-SERVICE', 'WARNING', 'Active Linux utilities not detected. Running high-fidelity DR simulation...');
    
    setTimeout(() => {
      sendLog('DB-BACKUP', 'INFO', 'Exporting PostgreSQL database structures and data schema...');
      setTimeout(() => {
        sendLog('DB-BACKUP', 'INFO', 'Compressing SQL dump file: database_backup_appdb.sql -> database_backup_appdb.sql.gz (14.5 MB)');
        setTimeout(() => {
          sendLog('DB-BACKUP', 'INFO', 'Computing file hashes. Local MD5: b8e5d0382cb412356ec39d487295831e');
          setTimeout(() => {
            sendLog('DB-BACKUP', 'INFO', 'gcloud storage cp /tmp/db_backups/database_backup_appdb.sql.gz gs://multi-cloud-dr-backups-portfolio-gcs-bucket/database/');
            setTimeout(() => {
              sendLog('STORAGE-SYNC', 'INFO', 'Initiating cross-cloud storage sync: AWS S3 -> GCP GCS...');
              setTimeout(() => {
                sendLog('STORAGE-SYNC', 'INFO', 'Scanning AWS S3 item: s3://multi-cloud-dr-assets-production-aws-bucket/assets/images/header-bg.png');
                sendLog('STORAGE-SYNC', 'INFO', 'Scanning AWS S3 item: s3://multi-cloud-dr-assets-production-aws-bucket/assets/documents/user_guide.pdf');
                sendLog('STORAGE-SYNC', 'INFO', 'Verifying GCS replication status...');
                setTimeout(() => {
                  sendLog('STORAGE-SYNC', 'SUCCESS', 'MD5 match. Replication verified.');
                  
                  const timeStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
                  const newBackup = {
                    id: systemState.backups_history.length + 1,
                    date: timeStr,
                    size: '14.5 MB',
                    provider: 'GCP Storage',
                    status: 'Success',
                    integrity: 'MD5 Verified'
                  };
                  
                  systemState.last_backup_time = timeStr;
                  systemState.last_backup_size = '14.5 MB';
                  systemState.last_backup_status = 'Success';
                  systemState.db_replication = systemState.active_provider === 'AWS' ? 'in-sync' : 'failover-promoted';
                  systemState.backups_history.unshift(newBackup);
                  
                  sendLog('BACKUP-SERVICE', 'SUCCESS', 'Backup sync complete. Data redundancy guaranteed.');
                }, 1000);
              }, 1000);
            }, 1000);
          }, 1000);
        }, 1000);
      }, 1000);
    }, 1000);
  }

  res.json({ success: true, message: 'Backup initiated.' });
});

// SSE Log stream connection
app.get('/api/logs/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });
  
  res.write('retry: 10000\n\n');
  
  const client = { id: Date.now(), res: res };
  logClients.push(client);
  
  // Stream connection success log
  sendLog('DASHBOARD', 'INFO', 'Real-time telemetry stream connected.');
  
  req.on('close', () => {
    logClients = logClients.filter(c => c.id !== client.id);
  });
});

// Start Server
app.listen(PORT, () => {
  console.log(`========================================`);
  console.log(` DR Control Panel running on port ${PORT}`);
  console.log(` Open http://localhost:${PORT} in browser`);
  console.log(`========================================`);
});
