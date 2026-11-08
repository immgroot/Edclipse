#!/usr/bin/env bash
# ==============================================================================
# EDCLIPSE — HOST SWAPFILE ROLLBACK SCRIPT (Phase 2 Preparation)
# Target Host: Contabo Cloud VPS 169.58.74.10 (Ubuntu 24.04 LTS)
# Governance: Master Rules 17 & 18 (Founder Directive 78G)
# ==============================================================================

set -euo pipefail

SWAP_FILE="/swapfile"

echo "=== EDCLIPSE HOST SWAPFILE ROLLBACK ==="

if [ "$EUID" -ne 0 ]; then
  echo "ERROR: This script must be run as root (or via sudo)." >&2
  exit 1
fi

if swapon --show | grep -q "$SWAP_FILE"; then
  echo "Disabling swapfile $SWAP_FILE..."
  swapoff "$SWAP_FILE"
fi

if [ -f "$SWAP_FILE" ]; then
  echo "Removing $SWAP_FILE..."
  rm -f "$SWAP_FILE"
fi

# Remove from /etc/fstab
if grep -q "$SWAP_FILE" /etc/fstab; then
  echo "Cleaning /etc/fstab..."
  sed -i "\|$SWAP_FILE|d" /etc/fstab
fi

# Remove custom sysctl
if [ -f /etc/sysctl.d/99-edclipse-swap.conf ]; then
  rm -f /etc/sysctl.d/99-edclipse-swap.conf
fi

echo "=== SWAPFILE ROLLBACK COMPLETE ==="
swapon --show
free -m
