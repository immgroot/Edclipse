#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — HOST SWAPFILE PROVISIONING SCRIPT (Phase 2 Preparation)
# Target Host: Contabo Cloud VPS 169.58.74.10 (Ubuntu 24.04 LTS)
# Governance: Master Rules 17 & 18 (Founder Directives 78G & 78G.1)
# DO NOT EXECUTE WITHOUT EXPLICIT FOUNDER AUTHORIZATION (PHASE 2 GATE)
# ==============================================================================

set -euo pipefail

SWAP_FILE="/swapfile"
SWAP_SIZE="4G"
MIN_FREE_DISK_GB=20

echo "=== EDCLIPSE HOST SWAPFILE PROVISIONING ==="

# 1. Root privilege assertion
if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "ERROR: This script must be run as root (or via sudo)." >&2
  exit 1
fi

# 2. Existing swap detection & Idempotency check via /proc/swaps
if [ -s /proc/swaps ] && [ "$(awk 'NR>1 {print $1}' /proc/swaps | wc -l)" -gt 0 ]; then
  echo "[AUDIT] Active swap detected on host:"
  awk 'NR>1 {printf "  Device: %s | Type: %s | Size: %d MB | Used: %d MB\n", $1, $2, $3/1024, $4/1024}' /proc/swaps

  if grep -q "^$SWAP_FILE " /proc/swaps; then
    echo "[IDEMPOTENT SUCCESS] Swapfile '$SWAP_FILE' is already active. Zero changes required."
    exit 0
  else
    echo "ERROR: Other swap device is active. Multi-swap configurations not authorized without review." >&2
    exit 1
  fi
fi

# 3. Target filesystem free space verification (POSIX standard df -P)
TARGET_DIR=$(dirname "$SWAP_FILE")
FREE_KB=$(df -P "$TARGET_DIR" | awk 'NR==2 {print $4}')
FREE_GB=$(( FREE_KB / 1024 / 1024 ))

echo "[AUDIT] Filesystem at '$TARGET_DIR': ${FREE_GB} GB free available (Minimum required: ${MIN_FREE_DISK_GB} GB)."
if [ "$FREE_GB" -lt "$MIN_FREE_DISK_GB" ]; then
  echo "FATAL: Insufficient disk space! Found ${FREE_GB} GB, required >= ${MIN_FREE_DISK_GB} GB." >&2
  exit 1
fi

# 4. Failure recovery cleanup trap
cleanup_partial() {
  if [ -f "$SWAP_FILE" ] && ! grep -q "^$SWAP_FILE " /proc/swaps 2>/dev/null; then
    echo "Cleaning up incomplete swapfile after error..."
    rm -f "$SWAP_FILE" || true
  fi
}
trap cleanup_partial ERR

# 5. Handle pre-existing inactive file safely
if [ -f "$SWAP_FILE" ]; then
  echo "WARNING: '$SWAP_FILE' exists but is not active in /proc/swaps. Removing stale file before allocation..."
  rm -f "$SWAP_FILE"
fi

# 6. Allocate swapfile (fallocate with fallback to dd)
echo "[PROVISION] Allocating $SWAP_SIZE at $SWAP_FILE..."
if ! fallocate -l "$SWAP_SIZE" "$SWAP_FILE" 2>/dev/null; then
  echo "fallocate failed or unsupported; falling back to dd..."
  dd if=/dev/zero of="$SWAP_FILE" bs=1M count=4096 status=progress
fi

chmod 600 "$SWAP_FILE"
echo "[PROVISION] Initializing swap structure..."
mkswap "$SWAP_FILE" >/dev/null

echo "[PROVISION] Activating swapfile..."
swapon "$SWAP_FILE"

# Untrap on success
trap - ERR

# 7. Kernel parameter tuning (swappiness=15, vfs_cache_pressure=50)
echo "[PROVISION] Configuring kernel memory parameters..."
sysctl -w vm.swappiness=15 >/dev/null
sysctl -w vm.vfs_cache_pressure=50 >/dev/null

cat > /etc/sysctl.d/99-edclipse-swap.conf << 'EOF'
vm.swappiness=15
vm.vfs_cache_pressure=50
EOF

# 8. Persist in /etc/fstab if not present
if ! grep -q "^$SWAP_FILE " /etc/fstab 2>/dev/null; then
  echo "$SWAP_FILE none swap sw 0 0" >> /etc/fstab
  echo "[PROVISION] Appended '$SWAP_FILE' to /etc/fstab for boot persistence."
fi

# 9. Verification
echo "=== POST-PROVISIONING AUDIT ==="
swapon --show
free -m
echo "=== PROVISIONING SUCCESSFULLY COMPLETED ==="
