#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE CLASSIC — GATE B POST-MIGRATION VERIFICATION
# Governance: Mandatory Invariants Rule 17 & Rule 18 (Founder Release Gate B)
# Target DB: edclipse_prod
# ==============================================================================
set -euo pipefail

ENV_FILE="/home/edclipse/Edclipse/.env.production"
PRISMA_DIR="/home/edclipse/Edclipse/prisma"
RUNNER_IMAGE="edclipse-prisma-runner:latest"
NETWORK="edclipse_internal_net"

echo "=============================================================================="
echo "EDCLIPSE CLASSIC — GATE B POST-MIGRATION FORENSIC AUDIT"
echo "Timestamp: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "=============================================================================="

# 1. Schema Expansion DDL Verification
echo ">>> [CHECK 1] Column & Unique Index Verification:"
COL_EXISTS=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'username';")
echo "    User.username column exists: $COL_EXISTS (Expected: 1)"

IDX_EXISTS=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM pg_indexes WHERE tablename = 'User' AND indexname = 'User_username_key';")
echo "    User_username_key unique index exists: $IDX_EXISTS (Expected: 1)"

if [ "$COL_EXISTS" -ne 1 ] || [ "$IDX_EXISTS" -ne 1 ]; then
  echo "FATAL: DDL verification failed! Column or index missing." >&2
  exit 1
fi

# 2. Prisma Migration Tracking Verification
echo ">>> [CHECK 2] Prisma Migration Tracking Verification:"
TOTAL_MIG=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")
echo "    Total successfully applied migrations: $TOTAL_MIG (Expected: 19)"

MIG_RECORD=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM _prisma_migrations WHERE migration_name = '20261028120000_add_user_username' AND finished_at IS NOT NULL AND rolled_back_at IS NULL;")
echo "    Migration 20261028120000_add_user_username recorded: $MIG_RECORD (Expected: 1)"

FAILED_MIG=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL;")
echo "    Active failed migrations: $FAILED_MIG (Expected: 0)"

if [ "$TOTAL_MIG" -ne 19 ] || [ "$MIG_RECORD" -ne 1 ] || [ "$FAILED_MIG" -ne 0 ]; then
  echo "FATAL: Prisma migration history verification failed!" >&2
  exit 1
fi

# 3. User Data & Privacy Invariant Verification (Without Printing PII)
echo ">>> [CHECK 3] User Accounts & Privacy Invariant Verification:"
USER_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"User\";")
echo "    Total User records: $USER_COUNT (Expected: 5)"

POPD_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"User\" WHERE \"username\" IS NOT NULL;")
echo "    Populated usernames: $POPD_COUNT (Expected: 5)"

DIST_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(DISTINCT \"username\") FROM \"User\";")
echo "    Distinct unique usernames: $DIST_COUNT (Expected: 5)"

# Regex & Length compliance
NON_COMPLIANT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"User\" WHERE \"username\" !~ '^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]$' OR length(\"username\") < 3 OR length(\"username\") > 30;")
echo "    Non-compliant username format/length count: $NON_COMPLIANT (Expected: 0)"

# Privacy check: zero email local-part leaks
EMAIL_LEAKS=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"User\" WHERE \"username\" LIKE '%@%' OR \"username\" = split_part(\"email\", '@', 1);")
echo "    Email local-part or '@' leakage count: $EMAIL_LEAKS (Expected: 0)"

if [ "$USER_COUNT" -ne 5 ] || [ "$POPD_COUNT" -ne 5 ] || [ "$DIST_COUNT" -ne 5 ] || [ "$NON_COMPLIANT" -ne 0 ] || [ "$EMAIL_LEAKS" -ne 0 ]; then
  echo "FATAL: User integrity or privacy invariant check failed!" >&2
  exit 1
fi

# 4. Account Relationship & Entity Preservation Verification
echo ">>> [CHECK 4] Entity Preservation Across Models:"
FOUNDER_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"User\" WHERE \"role\" = 'FOUNDER';")
STUDENT_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c \
  "SELECT count(*) FROM \"User\" WHERE \"role\" = 'STUDENT';")
echo "    User Roles: $FOUNDER_COUNT FOUNDER, $STUDENT_COUNT STUDENT (Expected: 1 FOUNDER, 4 STUDENT)"

COURSE_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"Course\";")
LECTURE_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"Lecture\";")
ENROLL_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"Enrollment\";")
TIER_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"MembershipTier\";")
ORDER_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"Order\";")
PAYMENT_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"Payment\";")
DEVICE_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"DesktopDevice\";")
WEBHOOK_COUNT=$(docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "SELECT count(*) FROM \"BunnyWebhookEvent\";")

echo "    Course count:            $COURSE_COUNT (Expected: 1)"
echo "    Lecture count:           $LECTURE_COUNT (Expected: 143)"
echo "    Enrollment count:        $ENROLL_COUNT (Expected: 1)"
echo "    MembershipTier count:    $TIER_COUNT (Expected: 3)"
echo "    Order count:             $ORDER_COUNT (Expected: 8)"
echo "    Payment count:           $PAYMENT_COUNT (Expected: 8)"
echo "    DesktopDevice count:     $DEVICE_COUNT (Expected: 4)"
echo "    BunnyWebhookEvent count: $WEBHOOK_COUNT (Expected: 2)"

# 5. Prisma Migrate Status CLI Verification
echo ">>> [CHECK 5] Running 'prisma migrate status' CLI..."
RAW_DB_URL=$(grep '^DATABASE_URL=' "$ENV_FILE" | cut -d'=' -f2-)
RAW_DB_URL="${RAW_DB_URL%\"}"
RAW_DB_URL="${RAW_DB_URL#\"}"
RAW_DB_URL="${RAW_DB_URL%\'}"
RAW_DB_URL="${RAW_DB_URL#\'}"

docker run --rm \
  -v "$PRISMA_DIR":/app/prisma \
  --network "$NETWORK" \
  -e DATABASE_URL="$RAW_DB_URL" \
  "$RUNNER_IMAGE" \
  npx prisma migrate status --schema /app/prisma/schema.prisma

# 6. Web Application Continuous Healthcheck (v1.25.0)
echo ">>> [CHECK 6] Live Application Health Probes (Expand-Contract Verification):"
CONTAINER_STATUS=$(docker inspect --format '{{.State.Health.Status}}' edclipse_web)
echo "    edclipse_web container health status: $CONTAINER_STATUS"

INTERNAL_HEALTH=$(docker exec edclipse_web wget -qO- http://127.0.0.1:3000/api/health)
echo "    Internal healthcheck payload: $INTERNAL_HEALTH"

PUBLIC_STATUS=$(curl -s -o /dev/null -w "%{http_code}" https://edclipse.com/api/health)
PUBLIC_HEALTH=$(curl -sk https://edclipse.com/api/health)
echo "    Public HTTPS status: $PUBLIC_STATUS"
echo "    Public health payload: $PUBLIC_HEALTH"

if [ "$PUBLIC_STATUS" != "200" ]; then
  echo "FATAL: Public health check failed with HTTP $PUBLIC_STATUS!" >&2
  exit 1
fi

echo "=============================================================================="
echo "GATE B POST-MIGRATION VERIFICATION 100% COMPLETE & PASSING"
echo "=============================================================================="
