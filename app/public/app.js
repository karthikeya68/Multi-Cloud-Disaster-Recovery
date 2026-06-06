// State management and DOM interaction
let systemUptime = 99.98;
let systemLatency = 45;

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide Icons
  lucide.createIcons();

  // Elements
  const dnsBadge = document.getElementById('dns-badge');
  const dnsBadgeText = document.getElementById('dns-badge-text');
  const systemStatus = document.getElementById('system-status');
  const systemStatusText = document.getElementById('system-status-text');
  
  const awsCard = document.getElementById('aws-control-card');
  const gcpCard = document.getElementById('gcp-control-card');
  
  const awsNodeStatus = document.getElementById('aws-node-status');
  const gcpNodeStatus = document.getElementById('gcp-node-status');
  
  const awsCpuFill = document.getElementById('aws-cpu-fill');
  const awsCpuText = document.getElementById('aws-cpu-text');
  const gcpCpuFill = document.getElementById('gcp-cpu-fill');
  const gcpCpuText = document.getElementById('gcp-cpu-text');
  
  const repIndicator = document.getElementById('rep-indicator');
  const repText = document.getElementById('rep-text');
  
  // Paths
  const pathDnsAws = document.getElementById('path-dns-aws');
  const pathDnsGcp = document.getElementById('path-dns-gcp');
  const pathAwsGcpSync = document.getElementById('path-aws-gcp-sync');
  
  // Boundaries
  const awsBoundary = document.getElementById('aws-boundary');
  const gcpBoundary = document.getElementById('gcp-boundary');
  
  // Metrics
  const valUptime = document.getElementById('val-uptime');
  const valLatency = document.getElementById('val-latency');
  const valBackupSize = document.getElementById('val-backup-size');
  const valDbMode = document.getElementById('val-db-mode');
  
  // Buttons
  const btnBackup = document.getElementById('btn-backup');
  const btnOutage = document.getElementById('btn-outage');
  const btnReset = document.getElementById('btn-reset');
  const btnClearConsole = document.getElementById('btn-clear-console');
  const consoleLogs = document.getElementById('console-logs');
  const backupHistoryBody = document.getElementById('backup-history-body');

  // Load Initial Status
  fetchStatus();
  setInterval(fetchStatus, 4000); // Poll every 4 seconds for metrics updates
  
  // Jitter CPU metrics to simulate life
  setInterval(() => {
    if (awsNodeStatus.textContent === 'ONLINE') {
      const awsCpu = Math.floor(Math.random() * 15) + 15;
      awsCpuFill.style.width = `${awsCpu}%`;
      awsCpuText.textContent = `${awsCpu}%`;
    } else {
      awsCpuFill.style.width = `0%`;
      awsCpuText.textContent = `0%`;
    }

    if (gcpNodeStatus.textContent === 'ACTIVE') {
      const gcpCpu = Math.floor(Math.random() * 20) + 30;
      gcpCpuFill.style.width = `${gcpCpu}%`;
      gcpCpuText.textContent = `${gcpCpu}%`;
    } else {
      const gcpCpu = Math.floor(Math.random() * 3) + 1;
      gcpCpuFill.style.width = `${gcpCpu}%`;
      gcpCpuText.textContent = `${gcpCpu}%`;
    }
  }, 3000);

  // Connect to SSE Log stream
  const eventSource = new EventSource('/api/logs/stream');
  eventSource.onmessage = (event) => {
    const log = JSON.parse(event.data);
    appendConsoleLog(log);
    
    // Auto-update dashboard values if logs mention backup updates or state switches
    if (log.module === 'ORCHESTRATOR' || log.module === 'BACKUP-SERVICE') {
      fetchStatus();
    }
  };

  eventSource.onerror = () => {
    console.error("SSE Connection dropped. Retrying...");
  };

  // Button Handlers
  btnBackup.addEventListener('click', () => {
    btnBackup.disabled = true;
    fetch('/api/backup', { method: 'POST' })
      .then(res => res.json())
      .then(() => {
        setTimeout(() => { btnBackup.disabled = false; }, 8000);
      });
  });

  btnOutage.addEventListener('click', () => {
    btnOutage.disabled = true;
    awsCard.classList.add('shake-animation');
    setTimeout(() => { awsCard.classList.remove('shake-animation'); }, 500);
    
    fetch('/api/simulate-outage', { method: 'POST' })
      .then(res => res.json())
      .then(() => {
        setTimeout(() => { btnOutage.disabled = false; }, 5000);
      });
  });

  btnReset.addEventListener('click', () => {
    fetch('/api/reset', { method: 'POST' })
      .then(res => res.json())
      .then(() => {
        fetchStatus();
      });
  });

  btnClearConsole.addEventListener('click', () => {
    consoleLogs.innerHTML = '';
  });

  // Fetch state details
  function fetchStatus() {
    fetch('/api/status')
      .then(res => res.json())
      .then(state => {
        updateUI(state);
      })
      .catch(err => console.error("Error fetching status:", err));
  }

  // Update UI Elements based on state
  function updateUI(state) {
    // 1. Provider status text & classes
    if (state.aws_status === 'online') {
      awsNodeStatus.textContent = 'ONLINE';
      awsNodeStatus.className = 'pill-status online';
      awsCard.classList.add('active-card');
    } else {
      awsNodeStatus.textContent = 'OFFLINE';
      awsNodeStatus.className = 'pill-status offline';
      awsCard.classList.remove('active-card');
    }

    if (state.gcp_status === 'active') {
      gcpNodeStatus.textContent = 'ACTIVE';
      gcpNodeStatus.className = 'pill-status online';
      gcpCard.classList.add('active-card');
    } else {
      gcpNodeStatus.textContent = 'STANDBY';
      gcpNodeStatus.className = 'pill-status standby';
      gcpCard.classList.remove('active-card');
    }

    // 2. Active DNS Badges & Global status
    if (state.active_provider === 'AWS') {
      dnsBadge.className = 'badge aws-badge';
      dnsBadgeText.textContent = 'Route53 → AWS EC2';
      
      systemStatus.className = 'status-pill status-healthy';
      systemStatusText.textContent = 'AWS ACTIVE';
      
      // Update SVG path glows
      pathDnsAws.className.baseVal = 'net-path path-active';
      pathDnsGcp.className.baseVal = 'net-path';
      
      // Boundaries
      awsBoundary.className = 'cloud-boundary aws-boundary active-border';
      gcpBoundary.className = 'cloud-boundary gcp-boundary';
      
      valDbMode.textContent = 'Primary (Read/Write)';
    } else {
      dnsBadge.className = 'badge gcp-badge';
      dnsBadgeText.textContent = 'GCP DNS → Compute VM';
      
      systemStatus.className = 'status-pill status-failover';
      systemStatusText.textContent = 'GCP FAILOVER';
      
      // Update SVG path glows
      pathDnsAws.className.baseVal = 'net-path';
      pathDnsGcp.className.baseVal = 'net-path path-gcp-active';
      
      // Boundaries
      awsBoundary.className = 'cloud-boundary aws-boundary';
      gcpBoundary.className = 'cloud-boundary gcp-boundary active-border';
      
      valDbMode.textContent = 'Promoted (Read/Write)';
    }

    // 3. Database replication status
    if (state.db_replication === 'in-sync') {
      repIndicator.className = 'replication-indicator';
      repText.textContent = 'DB Sync: In-Sync';
      pathAwsGcpSync.className.baseVal = 'net-path path-dashed';
      // Stop spinning icon
      document.querySelector('#rep-indicator i').classList.remove('spin-icon');
    } else if (state.db_replication === 'syncing') {
      repIndicator.className = 'replication-indicator syncing';
      repText.textContent = 'Syncing...';
      pathAwsGcpSync.className.baseVal = 'net-path path-syncing';
      document.querySelector('#rep-indicator i').classList.add('spin-icon');
    } else if (state.db_replication === 'failover-promoted') {
      repIndicator.className = 'replication-indicator syncing';
      repIndicator.style.color = 'var(--gcp-blue)';
      repText.textContent = 'Standby DB Promoted';
      pathAwsGcpSync.className.baseVal = 'net-path path-dashed';
      document.querySelector('#rep-indicator i').classList.remove('spin-icon');
    }

    // 4. Metrics values
    valUptime.textContent = `${state.uptime_percentage.toFixed(2)}%`;
    valLatency.textContent = `${state.latency_ms} ms`;
    valBackupSize.textContent = state.last_backup_time === 'Never' ? '14.2 MB' : state.last_backup_size;

    // 5. Update backup history table
    updateHistoryTable(state.backups_history);
  }

  function updateHistoryTable(history) {
    backupHistoryBody.innerHTML = '';
    history.forEach(item => {
      const row = document.createElement('tr');
      row.innerHTML = `
        <td>${item.date}</td>
        <td class="font-mono">${item.size}</td>
        <td><span class="gcp-color">${item.provider}</span></td>
        <td><span class="online" style="color: var(--status-green); font-weight:600;"><i data-lucide="shield-check" class="icon-sm" style="display:inline-block; vertical-align:middle; margin-right:4px;"></i>${item.integrity}</span></td>
      `;
      backupHistoryBody.appendChild(row);
    });
    lucide.createIcons(); // refresh icons inside table
  }

  // Prepend console logs
  function appendConsoleLog(log) {
    const line = document.createElement('div');
    let levelClass = 'line-info';
    if (log.level === 'WARNING') levelClass = 'line-warning';
    if (log.level === 'CRITICAL' || log.level === 'ERROR') levelClass = 'line-critical';
    if (log.level === 'SUCCESS') levelClass = 'line-success';
    
    line.className = `console-line ${levelClass}`;
    
    // Shorten ISO time to [hh:mm:ss]
    const shortTime = log.timestamp.split(' ')[1] || log.timestamp;
    
    line.innerHTML = `
      <span class="c-time">[${shortTime}]</span>
      <span class="c-tag tag-${log.module.toLowerCase()}">${log.module}</span>
      <span class="c-msg">${log.message}</span>
    `;
    
    consoleLogs.appendChild(line);
    consoleLogs.scrollTop = consoleLogs.scrollHeight; // Auto-scroll
  }
});
