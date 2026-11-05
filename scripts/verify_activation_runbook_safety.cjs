const { spawnSync } = require('child_process');

const script = `
set -euo pipefail

echo "=== Verifying Activation Pre-Flight Logic ==="
BUNDLE_PATH="/home/edclipse/Edclipse/scripts/dist/run_dlq_worker.cjs"
EXPECTED_HASH="c102c87576ea9e13eca1e5800cc487c1a5810a02a28e5c39274d376683b34fc1"

# 1. SHA-256 Check
ACTUAL_HASH=$(sha256sum "$BUNDLE_PATH" | awk '{print $1}')
if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
  echo "[FAIL] Hash mismatch!"
  exit 1
fi
echo "[OK] Bundle hash verified: $ACTUAL_HASH"

# 2. Permissions Check
PERMS=$(stat -c "%a" "$BUNDLE_PATH")
if [ "$PERMS" != "444" ] && [ "$PERMS" != "400" ]; then
  echo "[WARN] Permissions are $PERMS, enforcing 444..."
  chmod 444 "$BUNDLE_PATH"
fi
echo "[OK] Bundle permissions verified: $(stat -c "%a" "$BUNDLE_PATH") (read-only)"

# 3. Network Check
if docker network inspect edclipse_internal_net >/dev/null 2>&1; then
  echo "[OK] Docker network edclipse_internal_net exists"
else
  echo "[FAIL] Docker network edclipse_internal_net not found!"
  exit 1
fi

# 4. Image Check
IMAGE_DIGEST=$(docker inspect --format='{{index .RepoDigests 0}}' edclipse-web:candidate-v1.28.1-057a296 2>/dev/null || true)
EXPECTED_DIGEST="sha256:7b42c8256f90815b2283058fa9956e94fb57e7da71d22ca65e04a2236d008816"
if echo "$IMAGE_DIGEST" | grep -q "$EXPECTED_DIGEST"; then
  echo "[OK] Image digest verified: $EXPECTED_DIGEST"
else
  echo "[FAIL] Candidate image digest mismatch: got $IMAGE_DIGEST"
  exit 1
fi

echo "=== All Activation Pre-Flight Safety Checks Passed 100% ==="
`;

const res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'bash -s'
], { input: script, encoding: 'utf-8', timeout: 10000 });

console.log('STDOUT:\n', res.stdout);
console.log('STDERR:\n', res.stderr);
console.log('EXIT:', res.status);
