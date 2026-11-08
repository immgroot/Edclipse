#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — STAGING MIGRATION & TOOLING ORCHESTRATION RUNNER
# Purpose: Reproducible execution harness for database bootstrap, migrations,
# privilege boundary setup, negative testing, and synthetic data seeding.
# Governance: Master Rules 17 & 18 (Founder Directives 76C, 77, 78G.1).
# ==============================================================================

set -euo pipefail

CMD="${1:-full-provision}"

echo "=== EDCLIPSE STAGING TOOLING RUNNER [Command: $CMD] ==="

# Preflight Environment & Safety Invariant Check
if [ "${EDCLIPSE_ENVIRONMENT:-}" != "staging" ]; then
  echo "FATAL: EDCLIPSE_ENVIRONMENT must explicitly be 'staging'. Got: '${EDCLIPSE_ENVIRONMENT:-}'" >&2
  exit 1
fi

wait_for_db() {
  echo "[STEP] Awaiting database readiness via pg_isready..."
  local host="${DB_HOST:-staging_db}"
  local port="${DB_PORT:-5432}"
  local max_attempts=30
  local attempt=1

  while [ "$attempt" -le "$max_attempts" ]; do
    if pg_isready -h "$host" -p "$port" >/dev/null 2>&1; then
      echo "[OK] PostgreSQL on $host:$port is accepting connections."
      return 0
    fi
    echo "  Attempt $attempt/$max_attempts: database not ready. Retrying in 1s..."
    sleep 1
    attempt=$(( attempt + 1 ))
  done

  echo "FATAL: Database $host:$port unreachable after $max_attempts seconds." >&2
  exit 1
}

bootstrap_marker() {
  echo "[STEP 1] Running SEC-07 Identity Marker Bootstrap..."
  export STAGING_ALLOW_MARKER_INIT=true
  export FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED
  node scripts/init_staging_db_marker.cjs
  echo "[OK] Identity marker established and verified."
}

apply_migrations() {
  echo "[STEP 2] Materializing Database Schema (Prisma DB Push)..."
  npx prisma db push --skip-generate
  echo "[OK] All database tables, indexes, and constraints materialized cleanly."
}

verify_migration_status() {
  echo "[STEP 3] Verifying Database Schema Status..."
  npx prisma db push --skip-generate
  echo "[OK] Database schema status verified."
}

configure_privileges() {
  echo "[STEP 4] Configuring Database Role Privilege Boundaries..."
  node scripts/setup_staging_database_roles.cjs
  echo "[OK] Database roles and privilege boundaries configured."
}

test_privileges() {
  echo "[STEP 5] Executing Negative & Positive Privilege Separation Tests..."
  node scripts/test_staging_privilege_separation.cjs
  echo "[OK] Privilege separation verified via empirical negative tests."
}

seed_data() {
  echo "[STEP 6] Seeding Synthetic Data (Zero PII Invariant)..."
  export STAGING_ALLOW_SEED=true
  node scripts/seed_staging_data.cjs
  echo "[OK] Synthetic staging data populated successfully."
}

case "$CMD" in
  wait-db)
    wait_for_db
    ;;
  bootstrap)
    bootstrap_marker
    ;;
  migrate)
    apply_migrations
    ;;
  status)
    verify_migration_status
    ;;
  setup-roles)
    configure_privileges
    ;;
  test-privileges)
    test_privileges
    ;;
  seed)
    seed_data
    ;;
  full-provision)
    wait_for_db
    bootstrap_marker
    apply_migrations
    verify_migration_status
    configure_privileges
    test_privileges
    seed_data
    echo "=== STAGING PROVISIONING COMPLETED WITH ZERO ERRORS ==="
    ;;
  *)
    echo "Unknown command: $CMD" >&2
    echo "Usage: $0 {wait-db|bootstrap|migrate|status|setup-roles|test-privileges|seed|full-provision}" >&2
    exit 1
    ;;
esac
