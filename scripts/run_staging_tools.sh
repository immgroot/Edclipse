#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — STAGING MIGRATION & TOOLING ORCHESTRATION RUNNER
# Purpose: Reproducible execution harness for database baseline initialization,
# historical Prisma migrations (1..21), status verification, SEC-07 identity marker,
# privilege boundary setup, negative testing, and synthetic data seeding.
# Governance: Master Rules 17 & 18 (Founder Directives 76C, 77, 78G.1, 78G.2).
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
  echo "[STEP 1] Awaiting database readiness via pg_isready..."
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

audit_parity() {
  echo "[STEP 2] Auditing Historical Migration Lineage & Baseline Schema Parity..."
  node scripts/audit_migration_history_parity.cjs
  echo "[OK] Historical migration lineage and baseline parity verified."
}

init_baseline() {
  echo "[STEP 3] Asserting Target & Initializing Phase 0 Baseline Schema..."
  if [ "${FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH:-}" != "DIRECTIVE_77_APPROVED" ]; then
    echo "FATAL: Explicit FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED is required to initialize baseline schema." >&2
    exit 1
  fi
  node scripts/init_staging_baseline.cjs
  echo "[OK] Target verified and Phase 0 baseline schema materialized."
}

apply_migrations() {
  echo "[STEP 4] Applying Historical Prisma Migrations (1..21)..."
  npx prisma migrate deploy
  echo "[OK] All 21 Prisma migrations deployed cleanly."
}

verify_migration_status() {
  echo "[STEP 5] Verifying Prisma Migration Parity & Checksums..."
  npx prisma migrate status
  echo "[OK] Prisma migration status synchronized (0 pending, 0 failed)."
}

bootstrap_marker() {
  echo "[STEP 6] Running SEC-07 Identity Marker Bootstrap..."
  if [ "${STAGING_ALLOW_MARKER_INIT:-}" != "true" ]; then
    echo "FATAL: Explicit STAGING_ALLOW_MARKER_INIT=true is required to bootstrap identity marker." >&2
    exit 1
  fi
  if [ "${FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH:-}" != "DIRECTIVE_77_APPROVED" ]; then
    echo "FATAL: Explicit FOUNDER_DIRECTIVE_BOOTSTRAP_AUTH=DIRECTIVE_77_APPROVED is required to bootstrap identity marker." >&2
    exit 1
  fi
  node scripts/init_staging_db_marker.cjs
  echo "[OK] Identity marker established and verified."
}

configure_privileges() {
  echo "[STEP 7] Configuring Database Role Privilege Boundaries..."
  node scripts/setup_staging_database_roles.cjs
  echo "[OK] Database roles and privilege boundaries configured."
}

test_privileges() {
  echo "[STEP 8] Executing Negative & Positive Privilege Separation Tests..."
  node scripts/test_staging_privilege_separation.cjs
  echo "[OK] Privilege separation verified via empirical negative tests."
}

seed_data() {
  echo "[STEP 9] Seeding Synthetic Data (Zero PII Invariant)..."
  if [ "${STAGING_ALLOW_SEED:-}" != "true" ]; then
    echo "FATAL: Explicit STAGING_ALLOW_SEED=true is required to run synthetic data seeder." >&2
    exit 1
  fi
  node scripts/seed_staging_data.cjs
  echo "[OK] Synthetic staging data populated successfully."
}

case "$CMD" in
  wait-db)
    wait_for_db
    ;;
  audit-parity)
    audit_parity
    ;;
  init-baseline)
    init_baseline
    ;;
  migrate)
    apply_migrations
    ;;
  status)
    verify_migration_status
    ;;
  bootstrap)
    bootstrap_marker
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
    audit_parity
    init_baseline
    apply_migrations
    verify_migration_status
    bootstrap_marker
    configure_privileges
    test_privileges
    seed_data
    echo "=== STAGING PROVISIONING COMPLETED WITH ZERO ERRORS ==="
    ;;
  *)
    echo "Unknown command: $CMD" >&2
    echo "Usage: $0 {wait-db|audit-parity|init-baseline|migrate|status|bootstrap|setup-roles|test-privileges|seed|full-provision}" >&2
    exit 1
    ;;
esac
