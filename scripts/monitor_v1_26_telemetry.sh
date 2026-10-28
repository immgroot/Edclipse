#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — v1.26.0 POST-DEPLOYMENT SOAK TELEMETRY COLLECTOR
# Non-destructive read-only telemetry collection across 7 dimensions.
# ==============================================================================
set -euo pipefail

echo "========================================================================"
echo "EDCLIPSE v1.26.0 POST-DEPLOYMENT SOAK TELEMETRY — $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "========================================================================"

# 1. Application & Container Health
echo "--- 1. APPLICATION & CONTAINER HEALTH ---"
docker ps --filter "name=edclipse_" --format "table {{.Names}}\t{{.Status}}\t{{.Image}}"

# 2. Public HTTPS Availability
echo "--- 2. PUBLIC HTTPS AVAILABILITY ---"
HEALTH_RESPONSE=$(curl -sI https://edclipse.com/api/health | head -n 1)
echo "Health Endpoint Status: $HEALTH_RESPONSE"
curl -sk https://edclipse.com/api/health
echo ""

# 3. PostgreSQL Connectivity & Transactions
echo "--- 3. POSTGRESQL CONNECTIVITY & TRANSACTIONS ---"
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT count(*) AS total_conn,
       count(*) FILTER (WHERE state = 'active') AS active,
       count(*) FILTER (WHERE state = 'idle') AS idle,
       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_xact
FROM pg_stat_activity WHERE datname = 'edclipse_prod';
SELECT numbackends, xact_commit, xact_rollback, blks_read, blks_hit
FROM pg_stat_database WHERE datname = 'edclipse_prod';
"

# 4. Container Restarts & Resource Utilization
echo "--- 4. RESTARTS & RESOURCE UTILIZATION ---"
docker inspect edclipse_web edclipse_postgres edclipse_caddy --format '{{.Name}}: restarts={{.RestartCount}} status={{.State.Status}} started={{.State.StartedAt}}'
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.NetIO}}"

# 5. Database Entity Integrity & Username Migration Status
echo "--- 5. DATABASE ENTITY INTEGRITY ---"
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
UNION ALL SELECT 'BunnyWebhookEvents', count(*) FROM \"BunnyWebhookEvent\";
"

# 6. Webhook Audit Record
echo "--- 6. RECENT BUNNY WEBHOOK EVENTS ---"
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "
SELECT id, \"videoGuid\", status, \"statusName\", \"receivedAt\" FROM \"BunnyWebhookEvent\" ORDER BY \"receivedAt\" DESC LIMIT 5;
"

# 7. Application Container Log Tail
echo "--- 7. RECENT APPLICATION LOGS (edclipse_web) ---"
docker logs --tail 20 edclipse_web

echo "========================================================================"
echo "END OF TELEMETRY COLLECTION"
echo "========================================================================"
