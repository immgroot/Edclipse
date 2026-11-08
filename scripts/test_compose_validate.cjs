const { spawnSync } = require('child_process');
const fs = require('fs');

const composeContent = fs.readFileSync('docker-compose.staging.yml', 'utf8').replace(/\r\n/g, '\n');

const testCmd = `
mkdir -p /tmp/compose_test
cat << 'EOF' > /tmp/compose_test/docker-compose.staging.yml
${composeContent}
EOF

cat << 'EOF' > /tmp/compose_test/.env.staging
STAGING_POSTGRES_ADMIN_PASSWORD=staging_mock_admin_pass_987654321
STAGING_APP_PASSWORD=staging_mock_app_pass_123456789
STAGING_ADMIN_DATABASE_URL=postgresql://postgres:staging_mock_admin_pass_987654321@staging_db:5432/edclipse_staging_db
DATABASE_URL=postgresql://edclipse_staging_app:staging_mock_app_pass_123456789@staging_db:5432/edclipse_staging_db
STAGING_WEB_IMAGE=ghcr.io/immgroot/edclipse-web:staging-v1.29.0-rc.1-803c495
STAGING_TOOLS_IMAGE=ghcr.io/immgroot/edclipse-staging-tools:staging-v1.29.0-rc.1-803c495
EOF

docker compose -f /tmp/compose_test/docker-compose.staging.yml --env-file /tmp/compose_test/.env.staging config
STATUS=$?

rm -rf /tmp/compose_test
exit $STATUS
`;

const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  'edclipse@169.58.74.10',
  'bash -s'
], { input: testCmd, encoding: 'utf-8', timeout: 15000 });

console.log('STDOUT (Rendered Compose):\n', res.stdout);
console.log('STDERR:\n', res.stderr);
console.log('STATUS:', res.status);
