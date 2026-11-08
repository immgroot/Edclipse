#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — HOST SWAPFILE SAFE ROLLBACK SCRIPT (Phase 2 Preparation)
# Target Host: Contabo Cloud VPS 169.58.74.10 (Ubuntu 24.04 LTS)
# Governance: Master Rules 17 & 18 (Founder Directives 78G & 78G.1)
# ==============================================================================

set -euo pipefail

SWAP_FILE="/swapfile"
SAFETY_BUFFER_MB=512

echo "=== EDCLIPSE HOST SWAPFILE SAFE ROLLBACK ==="

# 1. Root privilege assertion
if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "ERROR: This script must be run as root (or via sudo)." >&2
  exit 1
fi

# 2. Memory Pressure Preflight Audit (Prevents Kernel OOM Panic During Swapoff)
if grep -q "^$SWAP_FILE " /proc/swaps 2>/dev/null; then
  SWAP_USED_KB=$(awk -v sf="$SWAP_FILE" '$1 == sf {print $4}' /proc/swaps)
  if [ -z "$SWAP_USED_KB" ]; then
    SWAP_USED_KB=$(awk '/SwapTotal/ {t=$2} /SwapFree/ {f=$2} END {print t-f}' /proc/meminfo)
  fi

  MEM_AVAIL_KB=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
  BUFFER_KB=$(( SAFETY_BUFFER_MB * 1024 ))
  REQUIRED_RAM_KB=$(( SWAP_USED_KB + BUFFER_KB ))

  echo "[SAFETY AUDIT] Memory state prior to swapoff:"
  echo "  Active swap pages to migrate: $(( SWAP_USED_KB / 1024 )) MB"
  echo "  Available system RAM:        $(( MEM_AVAIL_KB / 1024 )) MB"
  echo "  Required RAM (incl buffer):  $(( REQUIRED_RAM_KB / 1024 )) MB"

  if [ "$REQUIRED_RAM_KB" -gt "$MEM_AVAIL_KB" ]; then
    echo "FATAL OOM PREVENTED: Used swap exceeds available RAM! Swapoff would trigger Linux kernel Out-Of-Memory panic." >&2
    echo "Aborting rollback to protect production services from termination." >&2
    exit 1
  fi

  echo "[ROLLBACK] Memory pressure check passed. Deactivating swapfile..."
  swapoff "$SWAP_FILE"
  echo "[OK] Swapfile deactivated."
else
  echo "[AUDIT] '$SWAP_FILE' is not active in /proc/swaps."
fi

# 3. Safely delete swapfile from filesystem
if [ -f "$SWAP_FILE" ]; then
  echo "[ROLLBACK] Removing file '$SWAP_FILE'..."
  rm -f "$SWAP_FILE"
  echo "[OK] File deleted."
fi

# 4. Clean boot persistence from /etc/fstab
if grep -q "^$SWAP_FILE " /etc/fstab 2>/dev/null; then
  echo "[ROLLBACK] Removing entry from /etc/fstab..."
  sed -i "\|^$SWAP_FILE |d" /etc/fstab
  echo "[OK] /etc/fstab cleaned."
fi

# 5. Clean custom sysctl configuration
if [ -f /etc/sysctl.d/99-edclipse-swap.conf ]; then
  echo "[ROLLBACK] Removing /etc/sysctl.d/99-edclipse-swap.conf..."
  rm -f /etc/sysctl.d/99-edclipse-swap.conf
  # Reset default kernel swappiness (60 on standard Ubuntu)
  sysctl -w vm.swappiness=60 >/dev/null || true
  sysctl -w vm.vfs_cache_pressure=100 >/dev/null || true
  echo "[OK] Sysctl parameters reverted to defaults."
fi

# 6. Post-rollback verification
echo "=== POST-ROLLBACK AUDIT ==="
swapon --show || true
free -m
echo "=== SWAPFILE ROLLBACK SUCCESSFULLY COMPLETED ==="
