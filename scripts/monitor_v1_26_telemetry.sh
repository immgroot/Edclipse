#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — v1.26.0 POST-DEPLOYMENT SOAK TELEMETRY COLLECTOR
# Non-destructive read-only telemetry collection across 9 operational dimensions.
# Governance: Mandatory Invariant Rule 18 (Founder Release Gate) & Rule 17 Living Docs
# Window: 2026-10-28 12:24:02 UTC to 2026-10-30 12:24:02 UTC (48 Hours)
# ==============================================================================
set -euo pipefail

echo "========================================================================"
echo "EDCLIPSE v1.26.0 POST-DEPLOYMENT SOAK TELEMETRY — $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "========================================================================"

# 1. Application & Container Health
echo "--- 1. APPLICATION & CONTAINER HEALTH ---"
docker ps --filter "name=edclipse_" --format "table {{.Names}}\t{{.Status}}\t{{.Image}}"

# 2. Public HTTPS Availability & Latency
echo "--- 2. PUBLIC HTTPS AVAILABILITY ---"
HEALTH_RESPONSE=$(curl -sI https://edclipse.com/api/health | head -n 1)
echo "Health Endpoint Status: $HEALTH_RESPONSE"
curl -sk https://edclipse.com/api/health
echo ""

# 3. PostgreSQL Connectivity, Transactions & Cache Hit Ratio
echo "--- 3. POSTGRESQL CONNECTIVITY & TRANSACTIONS ---"
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT count(*) AS total_conn,
       count(*) FILTER (WHERE state = 'active') AS active,
       count(*) FILTER (WHERE state = 'idle') AS idle,
       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_xact
FROM pg_stat_activity WHERE datname = 'edclipse_prod';
SELECT numbackends, xact_commit, xact_rollback, blks_read, blks_hit,
       round((blks_hit::numeric / NULLIF(blks_hit + blks_read, 0)) * 100, 3) AS hit_ratio_pct,
       round((xact_rollback::numeric / NULLIF(xact_commit + xact_rollback, 0)) * 100, 4) AS rollback_ratio_pct
FROM pg_stat_database WHERE datname = 'edclipse_prod';
"

# 4. Database Migration Status
echo "--- 4. PRISMA MIGRATION STATUS ---"
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT count(*) AS applied_migrations,
       max(migration_name) AS latest_migration,
       max(finished_at) AS latest_finished_at
FROM _prisma_migrations;
"

# 5. Container Restarts & Resource Utilization Trends
echo "--- 5. RESTARTS & RESOURCE UTILIZATION ---"
docker inspect edclipse_web edclipse_postgres edclipse_caddy --format '{{.Name}}: restarts={{.RestartCount}} status={{.State.Status}} started={{.State.StartedAt}}'
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.NetIO}}"

# 6. Disk Space Utilization
echo "--- 6. DISK SPACE UTILIZATION ---"
df -h / /var/lib/docker

# 7. Database Entity Integrity, Wallet & Financial Reconciliation
echo "--- 7. DATABASE ENTITY INTEGRITY & ENTITLEMENTS ---"
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT 'Users' AS entity, count(*) AS count FROM \"User\"
UNION ALL SELECT 'UsersWithUsername', count(*) FROM \"User\" WHERE \"username\" IS NOT NULL
UNION ALL SELECT 'Courses', count(*) FROM \"Course\"
UNION ALL SELECT 'Lectures', count(*) FROM \"Lecture\"
UNION ALL SELECT 'Enrollments', count(*) FROM \"Enrollment\"
UNION ALL SELECT 'Progress', count(*) FROM \"Progress\"
UNION ALL SELECT 'SubscriptionPeriods', count(*) FROM \"SubscriptionPeriod\"
UNION ALL SELECT 'MembershipTiers', count(*) FROM \"MembershipTier\"
UNION ALL SELECT 'Orders', count(*) FROM \"Order\"
UNION ALL SELECT 'Payments', count(*) FROM \"Payment\"
UNION ALL SELECT 'DesktopDevices', count(*) FROM \"DesktopDevice\"
UNION ALL SELECT 'BunnyWebhookEvents', count(*) FROM \"BunnyWebhookEvent\"
UNION ALL SELECT 'WalletTransactions', count(*) FROM \"WalletTransaction\"
UNION ALL SELECT 'WalletEras', count(*) FROM \"WalletEra\";
"

# 8. Webhook & Security Indicators
echo "--- 8. WEBHOOK & SECURITY AUDIT ---"
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT status, count(*) AS event_count FROM \"BunnyWebhookEvent\" GROUP BY status;
SELECT id, \"videoGuid\", status, \"statusName\", \"receivedAt\" FROM \"BunnyWebhookEvent\" ORDER BY \"receivedAt\" DESC LIMIT 3;
"

# 9. HTTP Status Distribution & Error Inspection
echo "--- 9. HTTP ERRORS & APPLICATION EXCEPTIONS ---"
echo "Caddy Production Access Log Audit (/var/log/caddy/access.log):"
if [ -f "/home/edclipse/Edclipse/scripts/audit_caddy_logs.py" ]; then
  python3 /home/edclipse/Edclipse/scripts/audit_caddy_logs.py
else
  docker exec edclipse_caddy tail -n 50 /var/log/caddy/access.log | grep -o '"status":[0-9]*' | sort | uniq -c || echo "No Caddy HTTP logs found."
fi
echo ""
echo "Recent Web Container Output (Last 15 Lines):"
docker logs --tail 15 edclipse_web
echo ""
echo "Web Container Error/Exception Scan:"
if docker logs edclipse_web 2>&1 | grep -E -i "error|exception|fatal|unhandledRejection|uncaughtException" | grep -v "Ready in"; then
  echo "WARNING: Detected error indicators in web log."
else
  echo "PASS: Zero unhandled errors, crash traces, or fatal exceptions in edclipse_web."
fi

# 10. Availability & Sampling Frequency Assessment
echo "--- 10. AVAILABILITY & SAMPLING FREQUENCY NOTE ---"
echo "Hourly synthetic probes represent point-in-time heartbeat snapshots (1 probe / hour)."
echo "Point-in-time sampling cannot mathematically prove a continuous 99.95% uptime SLO (which allows max 1.44m downtime over 48h)."
echo "Process continuity relies on Next.js container state (restarts=0, uptime monotonic) and Caddy 5xx error absence."

echo "========================================================================"
echo "END OF TELEMETRY COLLECTION"
echo "========================================================================"
