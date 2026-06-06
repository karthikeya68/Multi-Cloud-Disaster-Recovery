#!/usr/bin/env python3
"""
Multi-Cloud Disaster Recovery - Health Monitor Daemon
Periodically checks the health of the primary AWS EC2 application endpoint.
Triggers DNS/Infrastructure failover script if health checks fail.
"""

import os
import sys
import time
import requests
import logging
import subprocess

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='[%(asctime)s] %(levelname)s: %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("health_monitor.log")
    ]
)

# Configuration
PRIMARY_URL = os.getenv("PRIMARY_APP_URL", "http://localhost:3000/api/status")
CHECK_INTERVAL_SECONDS = int(os.getenv("CHECK_INTERVAL", "5"))
MAX_FAILURES = int(os.getenv("MAX_FAILURES", "3"))

def check_health():
    """Perform HTTP GET request on primary application server."""
    try:
        logging.info(f"Pinging primary server: {PRIMARY_URL} ...")
        # In mock mode, we look for a system-controlled mock state
        # (This allows the dashboard to simulate failures by setting an internal flag)
        response = requests.get(PRIMARY_URL, timeout=3)
        if response.status_code == 200:
            data = response.json()
            # If the server is artificially reporting mock failure
            if data.get("aws_status") == "offline" or data.get("simulate_aws_failure") == True:
                logging.warning("Health ping failed: Server returned simulated OFFLINE status.")
                return False
            logging.info("Health ping OK: Server is responding normally.")
            return True
        else:
            logging.warning(f"Health check warning: HTTP Status {response.status_code}")
            return False
    except requests.exceptions.RequestException as e:
        logging.warning(f"Health check warning: Connection failed. Reason: {str(e)}")
        return False

def run_failover():
    """Invoke the failover orchestration script."""
    logging.critical("CRITICAL: Health threshold breached! Starting Disaster Recovery failover sequence...")
    try:
        script_dir = os.path.dirname(os.path.realpath(__file__))
        failover_script = os.path.join(script_dir, "failover_dns.py")
        
        logging.info(f"Executing: python {failover_script}")
        result = subprocess.run([sys.executable, failover_script], capture_output=True, text=True)
        
        logging.info(result.stdout)
        if result.stderr:
            logging.error(result.stderr)
            
        logging.info("Disaster Recovery failover script execution completed.")
    except Exception as e:
        logging.error(f"Failed to invoke failover script: {str(e)}")

def main():
    logging.info("Health Monitor Service started. Active profile: AWS (Primary)")
    failure_count = 0
    
    while True:
        is_healthy = check_health()
        
        if is_healthy:
            failure_count = 0
        else:
            failure_count += 1
            logging.warning(f"Consecutive failure count: {failure_count} of {MAX_FAILURES}")
            
            if failure_count >= MAX_FAILURES:
                run_failover()
                logging.info("Monitoring paused. Traffic routed to DR (GCP). To reset, restart the services.")
                break
                
        time.sleep(CHECK_INTERVAL_SECONDS)

if __name__ == "__main__":
    main()
