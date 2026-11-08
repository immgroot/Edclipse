const { spawnSync } = require('child_process');
const fs = require('fs');

const content = fs.readFileSync('Caddyfile.staging', 'utf8').replace(/\r\n/g, '\n');

const testCmd = `
export STAGING_AUTH_USER="test_founder"
export STAGING_AUTH_HASH='$2a$14$zR1s9K0Xv7M6nQ2w8Y3uJe0F1L4A5B6C7D8E9F0G1H2I3J4K5L6M7'

cat << 'EOF' > /tmp/caddy_staging_test
${content}
EOF

docker cp /tmp/caddy_staging_test edclipse_caddy:/tmp/caddy_staging_test
rm -f /tmp/caddy_staging_test

docker exec -e STAGING_AUTH_USER="$STAGING_AUTH_USER" -e STAGING_AUTH_HASH="$STAGING_AUTH_HASH" edclipse_caddy caddy validate --adapter caddyfile --config /tmp/caddy_staging_test
VAL_STATUS=$?

docker exec edclipse_caddy rm -f /tmp/caddy_staging_test
exit $VAL_STATUS
`;

const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  'edclipse@169.58.74.10',
  'bash -s'
], { input: testCmd, encoding: 'utf-8', timeout: 15000 });

console.log('STDOUT:\n', res.stdout);
console.log('STDERR:\n', res.stderr);
console.log('EXIT CODE:', res.status);
