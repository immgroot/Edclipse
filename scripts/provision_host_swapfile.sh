#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — HOST SWAPFILE PROVISIONING SCRIPT (Phase 2 Preparation)
# Target Host: Contabo Cloud VPS 169.58.74.10 (Ubuntu 24.04 LTS)
# Governance: Master Rules 17 & 18 (Founder Directive 78G)
# DO NOT EXECUTE WITHOUT EXPLICIT FOUNDER AUTHORIZATION (PHASE 2 GATE)
# ==============================================================================

set -euo pipefail

SWAP_FILE="/swapfile"
SWAP_SIZE="4G"

echo "=== EDCLIPSE HOST SWAPFILE PROVISIONING ==="

# 1. Root privilege assertion
if [ "$EUID" -ne 0 ]; then
  echo "ERROR: This script must be run as root (or via sudo)." >&2
  exit 1
fi

# 2. Check if swap is already active
CURRENT_SWAP=$(swapon --show | wc -l)
if [ "$CURRENT_SWAP" -gt 1 ]; then
  echo "WARNING: Active swap detected. Inspecting:"
  swapon --show
  echo "Refusing to overwrite existing active swap."
  exit 0
fi

# 3. Check existing file
if [ -f "$SWAP_FILE" ]; then
  echo "ERROR: Swapfile $SWAP_FILE already exists on filesystem. Aborting." >&2
  exit 1
fi

# 4. Check available disk space (> 20 GB required)
AVAIL_KB=$(df --output=avail "$SWAP_FILE" 2>/dev/null || df --output=avail / | tail -n 1)
AVAIL_GB=$(( AVAIL_KB / 1024 / 1024 ))
if [ "$AVAIL_GB" -lt 20 ]; then
  echo "ERROR: Insufficient disk space ($AVAIL_GB GB available, min 20 GB required)." >&2
  exit 1
fi

echo "Allocating $SWAP_SIZE swapfile at $SWAP_FILE..."
fallocate -l "$SWAP_SIZE" "$SWAP_FILE"
chmod 600 "$SWAP_FILE"
mkswap "$SWAP_FILE"
swapon "$SWAP_FILE"

# 5. Tune kernel parameters for server stability (vm.swappiness=15)
sysctl -w vm.swappiness=15
sysctl -w vm.vfs_cache_pressure=50

# Persist sysctl parameters
cat > /etc/sysctl.d/99-edclipse-swap.conf << 'EOF'
vm.swappiness=15
vm.vfs_cache_pressure=50
EOF

# 6. Persist in /etc/fstab if not already present
if ! grep -q "$SWAP_FILE" /etc/fstab; then
  echo "$SWAP_FILE none swap sw 0 0" >> /etc/fstab
fi

echo "Swap successfully provisioned:"
swapon --show
free -m
echo "=== PROVISIONING COMPLETE ==="
